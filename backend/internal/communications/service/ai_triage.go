package service

import (
	"context"
	"database/sql"
	"encoding/json"
	"fmt"
	"log"
	"regexp"
	"strings"
	"time"

	"github.com/freel/backend/internal/ai"
	"github.com/freel/backend/internal/communications/domain"
	"github.com/freel/backend/internal/communications/repository"
)

// AITriageService coordinates inbound email classification, logistics relevance checks,
// structured RFQ entity extraction, missing field validation, and RFQ creation.
type AITriageService interface {
	ProcessMessage(ctx context.Context, orgID int64, messageID int64) (*domain.AIInsight, error)
	ProcessThread(ctx context.Context, orgID int64, threadID int64) (*domain.AIInsight, error)
	ProcessUnprocessedBatch(ctx context.Context, limit int) (int, error)
	GetThreadInsights(ctx context.Context, orgID int64, threadID int64) ([]domain.AIInsight, error)
	GetMessageInsight(ctx context.Context, orgID int64, messageID int64) (*domain.AIInsight, error)
	GenerateClarificationDraft(ctx context.Context, orgID int64, insightID int64) (string, error)
	CreateRFQFromInsight(ctx context.Context, orgID int64, userID int64, insightID int64, input CreateRFQInput) (*CreatedRFQResult, error)
}

type aiTriageService struct {
	repo          repository.Repository
	sidecarClient ai.SidecarClient
	promptMgr     ai.PromptManager
}

// NewAITriageService instantiates the AI Triage & RFQ extraction service
func NewAITriageService(repo repository.Repository, sidecar ai.SidecarClient, pm ai.PromptManager) AITriageService {
	if sidecar == nil {
		sidecar = ai.NewSidecarClient("", "")
	}
	if pm == nil {
		pm = ai.NewPromptManager()
	}
	return &aiTriageService{
		repo:          repo,
		sidecarClient: sidecar,
		promptMgr:     pm,
	}
}

// ProcessMessage performs end-to-end classification and RFQ extraction for a single message
func (s *aiTriageService) ProcessMessage(ctx context.Context, orgID int64, messageID int64) (*domain.AIInsight, error) {
	// 1. Idempotency Guard: Check if message is already classified
	existing, err := s.repo.GetAIInsightByMessageID(ctx, orgID, messageID)
	if err == nil && existing != nil {
		return existing, nil
	}

	// 2. Fetch email settings for tenant organization
	settings, err := s.repo.GetEmailSettings(ctx, orgID)
	if err != nil || settings == nil {
		def := domain.DefaultEmailSettings(orgID)
		settings = &def
	}

	// 3. Fetch message details
	msg, err := s.repo.GetMessageByID(ctx, orgID, messageID)
	if err != nil {
		return nil, fmt.Errorf("failed to fetch message: %w", err)
	}

	// Mailbox-level processing toggle guard
	account, err := s.repo.GetAccountByID(ctx, orgID, msg.AccountID)
	if err == nil && account != nil && !account.ProcessingEnabled {
		return nil, nil // AI processing disabled for this specific mailbox
	}

	// Process customer logistics inquiries toggle guard
	if !settings.ProcessLogisticsInquiries {
		return nil, nil
	}

	bodyText := ""
	if msg.BodyText != nil && strings.TrimSpace(*msg.BodyText) != "" {
		bodyText = *msg.BodyText
	} else if msg.BodyHTML != nil {
		bodyText = stripHTML(*msg.BodyHTML)
	}

	fullText := fmt.Sprintf("Subject: %s\n\n%s", msg.Subject, bodyText)

	// 4. Classify email (via Sidecar or deterministic fallback)
	classifyReq := &ai.ClassifyEmailRequest{
		OrgID:         int32(orgID),
		FromEmail:     msg.SenderEmail,
		Subject:       msg.Subject,
		Body:          bodyText,
		CorrelationID: fmt.Sprintf("triage-msg-%d", messageID),
	}

	isLogistics := false
	intent := "GENERAL_INQUIRY"
	sentiment := "NEUTRAL"
	confidence := float32(0.85)

	resp, sidecarErr := s.sidecarClient.ClassifyEmail(ctx, classifyReq)
	if sidecarErr == nil && resp != nil {
		isLogistics = resp.IsLogisticsRelated
		intent = resp.Intent
		sentiment = resp.Sentiment
		confidence = float32(resp.Confidence)
	} else {
		// Fallback to deterministic regex heuristics
		isLogistics, intent, confidence = heuristicClassify(msg.Subject, bodyText)
	}

	// 5. If NOT logistics-related, handle via Smart Filtering policy
	if !isLogistics {
		processingStatus := domain.ProcessingStatusProcessed
		reviewStatus := domain.ReviewStatusDismissed
		if settings.SmartFiltering {
			// Exclude non-logistics from LogisticsHQ freight workspace and RFQ workflow
			processingStatus = domain.ProcessingStatusExcluded
		}
		insight := &domain.AIInsight{
			OrgID:              orgID,
			AccountID:          msg.AccountID,
			ThreadID:           msg.ThreadID,
			MessageID:          msg.ID,
			IsLogisticsRelated: false,
			Intent:             intent,
			Confidence:         confidence,
			Sentiment:          sentiment,
			ProcessingStatus:   processingStatus,
			ReviewStatus:       reviewStatus,
		}
		// Drop the content before saving the verdict: a saved verdict is never re-run,
		// so a failed clear after it would keep the mail forever.
		if processingStatus == domain.ProcessingStatusExcluded {
			if err := s.repo.ClearMessageContent(ctx, orgID, msg.ID); err != nil {
				return nil, fmt.Errorf("failed to drop skipped email content: %w", err)
			}
		}
		if err := s.repo.UpsertAIInsight(ctx, insight); err != nil {
			return nil, err
		}
		return insight, nil
	}

	// 5b. Detect quotation response intents if thread is linked to an RFQ or mentions quotation/rates (Task 14)
	rfqAssocs, _ := s.repo.ListRFQAssociationsByThread(ctx, orgID, msg.ThreadID)
	lowerCombined := strings.ToLower(msg.Subject + " " + bodyText)
	if len(rfqAssocs) > 0 || strings.Contains(strings.ToLower(msg.Subject), "quotation") || strings.Contains(strings.ToLower(msg.Subject), "rfq") {
		if strings.Contains(lowerCombined, "accept") || strings.Contains(lowerCombined, "approved") || strings.Contains(lowerCombined, "proceed with booking") || strings.Contains(lowerCombined, "confirm quote") || strings.Contains(lowerCombined, "good to go") || strings.Contains(lowerCombined, "rate is accepted") {
			intent = domain.IntentQuotationAccepted
			confidence = 0.94
		} else if strings.Contains(lowerCombined, "reject") || strings.Contains(lowerCombined, "decline") || strings.Contains(lowerCombined, "too high") || strings.Contains(lowerCombined, "too expensive") || strings.Contains(lowerCombined, "cancel rfq") {
			intent = domain.IntentQuotationRejected
			confidence = 0.93
		} else if strings.Contains(lowerCombined, "discount") || strings.Contains(lowerCombined, "target rate") || strings.Contains(lowerCombined, "counter offer") || strings.Contains(lowerCombined, "lower rate") || strings.Contains(lowerCombined, "can you offer") || strings.Contains(lowerCombined, "better rate") {
			intent = domain.IntentPriceNegotiation
			confidence = 0.91
		} else if strings.Contains(lowerCombined, "transit time") || strings.Contains(lowerCombined, "free days") || strings.Contains(lowerCombined, "more info") || strings.Contains(lowerCombined, "clarify") {
			intent = domain.IntentMoreInfoRequested
			confidence = 0.90
		} else if strings.Contains(lowerCombined, "booking confirmation") || strings.Contains(lowerCombined, "booking note") || strings.Contains(lowerCombined, "booking request") {
			intent = domain.IntentBookingConfirmation
			confidence = 0.92
		}
	}

	// 6. If Logistics-related and RFQ_REQUEST / negotiation: Extract structured freight parameters
	var extracted domain.ExtractedFreightDetails
	var missingFields []string
	var ambiguousFields []string
	var sourceEvidence []string

	if (intent == "RFQ_REQUEST" || intent == domain.IntentPriceNegotiation || intent == domain.IntentMoreInfoRequested) && settings.RFQDetectionEnabled {
		extracted, missingFields, ambiguousFields, sourceEvidence = extractFreightDetailsWithSettings(fullText, msg.SenderName, msg.SenderEmail, settings)
	}

	// Verify confidence against organization threshold
	if float64(confidence) < settings.ConfidenceThreshold {
		sourceEvidence = append(sourceEvidence, fmt.Sprintf("Classification confidence (%.2f) below organization threshold (%.2f)", confidence, settings.ConfidenceThreshold))
	}

	extractedJSON, _ := json.Marshal(extracted)
	missingJSON, _ := json.Marshal(missingFields)
	ambiguousJSON, _ := json.Marshal(ambiguousFields)
	evidenceJSON, _ := json.Marshal(sourceEvidence)

	// 7. Generate clarification draft if enabled
	clarificationDraft := ""
	if intent == "RFQ_REQUEST" && settings.ClarificationDraftsEnabled {
		clarificationDraft = generateClarificationText(msg.SenderName, extracted, missingFields)
	}

	insight := &domain.AIInsight{
		OrgID:                       orgID,
		AccountID:                   msg.AccountID,
		ThreadID:                    msg.ThreadID,
		MessageID:                   msg.ID,
		IsLogisticsRelated:          true,
		Intent:                      intent,
		Confidence:                  confidence,
		Sentiment:                   sentiment,
		ExtractedEntitiesJSON:       extractedJSON,
		MissingFieldsJSON:           missingJSON,
		AmbiguousFieldsJSON:         ambiguousJSON,
		SourceEvidenceJSON:          evidenceJSON,
		SuggestedClarificationDraft: clarificationDraft,
		ProcessingStatus:            domain.ProcessingStatusProcessed,
		ReviewStatus:                domain.ReviewStatusPending, // Mandatory human-in-the-loop review
	}

	if err := s.repo.UpsertAIInsight(ctx, insight); err != nil {
		return nil, fmt.Errorf("failed to save ai insight: %w", err)
	}

	// 5. Shipment change detection for RFQ-linked threads (Task 13 Phase 5)
	rfqAssocs, _ = s.repo.ListRFQAssociationsByThread(ctx, orgID, msg.ThreadID)
	if len(rfqAssocs) > 0 {
		for _, assoc := range rfqAssocs {
			s.detectShipmentChanges(ctx, orgID, assoc.RFQID, msg.ThreadID, msg.ID, extracted, msg.BodySnippet)
		}
	}

	return insight, nil
}

// ProcessThread processes the latest incoming message in a thread
func (s *aiTriageService) ProcessThread(ctx context.Context, orgID int64, threadID int64) (*domain.AIInsight, error) {
	msgs, err := s.repo.ListMessagesByThread(ctx, orgID, threadID)
	if err != nil || len(msgs) == 0 {
		return nil, fmt.Errorf("no messages found for thread %d", threadID)
	}
	latestMsg := msgs[len(msgs)-1]
	return s.ProcessMessage(ctx, orgID, latestMsg.ID)
}

// ProcessUnprocessedBatch finds unprocessed messages across all mailboxes and classifies them
func (s *aiTriageService) ProcessUnprocessedBatch(ctx context.Context, limit int) (int, error) {
	unprocessed, err := s.repo.GetUnprocessedMessagesForAI(ctx, limit)
	if err != nil {
		return 0, err
	}
	processedCount := 0
	for _, msg := range unprocessed {
		_, err := s.ProcessMessage(ctx, msg.OrgID, msg.ID)
		if err == nil {
			processedCount++
		} else {
			log.Printf("[AI Triage] Error processing msg %d: %v", msg.ID, err)
		}
	}
	return processedCount, nil
}

func (s *aiTriageService) GetThreadInsights(ctx context.Context, orgID int64, threadID int64) ([]domain.AIInsight, error) {
	return s.repo.GetAIInsightsByThreadID(ctx, orgID, threadID)
}

func (s *aiTriageService) GetMessageInsight(ctx context.Context, orgID int64, messageID int64) (*domain.AIInsight, error) {
	return s.repo.GetAIInsightByMessageID(ctx, orgID, messageID)
}

func (s *aiTriageService) GenerateClarificationDraft(ctx context.Context, orgID int64, insightID int64) (string, error) {
	insights, err := s.repo.GetAIInsightsByThreadID(ctx, orgID, insightID)
	if err != nil || len(insights) == 0 {
		return "", fmt.Errorf("insight not found")
	}
	return insights[0].SuggestedClarificationDraft, nil
}

// CreateRFQInput represents user-confirmed parameters for RFQ creation
type CreateRFQInput struct {
	CustomerID       int32   `json:"customer_id"`
	Origin           string  `json:"origin"`
	Destination      string  `json:"destination"`
	Incoterms        string  `json:"incoterms"`
	CargoDescription string  `json:"cargo_description"`
	ContainerType    string  `json:"container_type"`
	Quantity         int     `json:"quantity"`
	WeightKg         float64 `json:"weight_kg"`
	VolumeCbm        float64 `json:"volume_cbm"`
	TargetDate       string  `json:"target_date"`
}

// CreatedRFQResult returns creation telemetry
type CreatedRFQResult struct {
	RFQID     int32  `json:"rfq_id"`
	RFQNumber string `json:"rfq_number"`
}

// CreateRFQFromInsight creates a verified RFQ record from an AI insight after human review
func (s *aiTriageService) CreateRFQFromInsight(ctx context.Context, orgID int64, userID int64, insightID int64, input CreateRFQInput) (*CreatedRFQResult, error) {
	if input.CustomerID <= 0 {
		return nil, fmt.Errorf("customer_id is required")
	}
	if strings.TrimSpace(input.Origin) == "" || strings.TrimSpace(input.Destination) == "" {
		return nil, fmt.Errorf("origin and destination are mandatory")
	}

	rfqNumber := fmt.Sprintf("RFQ-%s-%03d", time.Now().Format("20060102-150405"), time.Now().Nanosecond()/1000000)

	// Insert RFQ into database
	res, err := s.repo.GetDB().ExecContext(ctx, `
		INSERT INTO rfqs (
			org_id, rfq_number, customer_id, stage, origin, destination,
			incoterms, health_score, agent_status, status, created_at, updated_at
		) VALUES (?, ?, ?, 'DRAFT', ?, ?, ?, 85, 'MANUAL_REVIEWED', 'ACTIVE', NOW(), NOW())
	`, orgID, rfqNumber, input.CustomerID, input.Origin, input.Destination, input.Incoterms)
	if err != nil {
		return nil, fmt.Errorf("failed to create rfq: %w", err)
	}

	rfqID64, _ := res.LastInsertId()
	rfqID := int32(rfqID64)

	// Insert RFQ Item if cargo description or quantity provided
	if input.Quantity <= 0 {
		input.Quantity = 1
	}
	desc := input.CargoDescription
	if desc == "" {
		desc = fmt.Sprintf("%dx %s General Freight", input.Quantity, input.ContainerType)
	}
	_, _ = s.repo.GetDB().ExecContext(ctx, `
		INSERT INTO rfq_items (
			rfq_id, description, quantity, weight_kg, volume_cbm, created_at, updated_at
		) VALUES (?, ?, ?, ?, ?, NOW(), NOW())
	`, rfqID, desc, input.Quantity, input.WeightKg, input.VolumeCbm)

	// Update insight review status
	_ = s.repo.UpdateAIInsightReviewStatus(ctx, orgID, insightID, domain.ReviewStatusRfqCreated, &rfqID)

	return &CreatedRFQResult{
		RFQID:     rfqID,
		RFQNumber: rfqNumber,
	}, nil
}

// ── Deterministic Heuristic Classifiers & Extractors ──

var (
	rfqKeywords = []string{
		"quote", "quotation", "rate", "rates", "rfq", "pricing", "inquiry", "freight request",
		"shipping request", "fcl", "lcl", "20gp", "40gp", "40hc", "container", "sea freight", "ocean freight",
	}
	logisticsKeywords = []string{
		"port", "vessel", "bill of lading", "b/l", "shipment", "cargo", "customs",
		"etd", "eta", "departure", "arrival", "booking", "terminal", "demurrage",
		"detention", "carrier", "maersk", "msc", "cma cgm", "cosco", "one", "hapag",
	}
	incotermsRegex   = regexp.MustCompile(`(?i)\b(FOB|CIF|EXW|DDP|DAP|CFR|FCA|CPT|CIP)\b`)
	containerRegex   = regexp.MustCompile(`(?i)(\d+)\s*(?:x\s*)?(20(?:GP|DC|FT)?|40(?:GP|DC|HC|HQ|FT)?)`)
	weightRegex      = regexp.MustCompile(`(?i)(\d+(?:\.\d+)?)\s*(kgs?|kg|tons?|mt|metric tons?)`)
	volumeRegex      = regexp.MustCompile(`(?i)(\d+(?:\.\d+)?)\s*(cbm|cubic meters?)`)
	originDestRegex  = regexp.MustCompile(`(?i)(?:from|origin|pol|port of loading)[\s:]+([A-Za-z\s,]+?)(?:\s+(?:to|destination|pod|port of discharge)|\n|$)`)
	destRegex        = regexp.MustCompile(`(?i)(?:to|destination|pod|port of discharge)[\s:]+([A-Za-z\s,]+?)(?:\.|\n|$)`)
)

func heuristicClassify(subject string, body string) (isLogistics bool, intent string, confidence float32) {
	combined := strings.ToLower(subject + " " + body)

	logisticsMatches := 0
	for _, kw := range logisticsKeywords {
		if strings.Contains(combined, kw) {
			logisticsMatches++
		}
	}
	for _, kw := range rfqKeywords {
		if strings.Contains(combined, kw) {
			logisticsMatches++
		}
	}

	if logisticsMatches == 0 {
		return false, "NON_LOGISTICS", 0.95
	}

	isLogistics = true
	rfqScore := 0
	for _, kw := range rfqKeywords {
		if strings.Contains(combined, kw) {
			rfqScore++
		}
	}

	if rfqScore >= 2 || strings.Contains(strings.ToLower(subject), "rfq") || strings.Contains(strings.ToLower(subject), "quote") {
		return true, "RFQ_REQUEST", 0.92
	}
	if strings.Contains(combined, "booking") {
		return true, "BOOKING_REQUEST", 0.88
	}
	if strings.Contains(combined, "tracking") || strings.Contains(combined, "status") || strings.Contains(combined, "eta") {
		return true, "TRACKING_INQUIRY", 0.85
	}

	return true, "GENERAL_INQUIRY", 0.80
}

func extractFreightDetails(text string, senderName string, senderEmail string) (
	domain.ExtractedFreightDetails,
	[]string,
	[]string,
	[]string,
) {
	return extractFreightDetailsWithSettings(text, senderName, senderEmail, nil)
}

func extractFreightDetailsWithSettings(text string, senderName string, senderEmail string, settings *domain.EmailSettings) (
	extracted domain.ExtractedFreightDetails,
	missingFields []string,
	ambiguousFields []string,
	sourceEvidence []string,
) {
	extracted = domain.ExtractedFreightDetails{
		TransportMode: "OCEAN",
		CustomerName:  senderName,
	}

	if settings == nil {
		def := domain.DefaultEmailSettings(0)
		settings = &def
	}

	// 1. Incoterms
	if settings.ExtractIncoterms {
		if m := incotermsRegex.FindStringSubmatch(text); len(m) > 1 {
			extracted.Incoterms = strings.ToUpper(m[1])
			sourceEvidence = append(sourceEvidence, fmt.Sprintf("Incoterms '%s' found in text", extracted.Incoterms))
		} else if settings.FlagMissingFields {
			missingFields = append(missingFields, "Incoterms (e.g. FOB, CIF, EXW)")
		}
	}

	// 2. Containers / Equipment
	if settings.ExtractEquipment {
		if m := containerRegex.FindStringSubmatch(text); len(m) > 2 {
			qty := 1
			fmt.Sscanf(m[1], "%d", &qty)
			extracted.ContainerCount = qty
			extracted.ContainerType = strings.ToUpper(m[2])
			extracted.CargoDescription = fmt.Sprintf("%d x %s Container", qty, extracted.ContainerType)
			sourceEvidence = append(sourceEvidence, fmt.Sprintf("Equipment '%d x %s' matched", qty, extracted.ContainerType))
		}
	}

	// 3. Weight
	if settings.ExtractWeights {
		if m := weightRegex.FindStringSubmatch(text); len(m) > 1 {
			var w float64
			fmt.Sscanf(m[1], "%f", &w)
			if strings.Contains(strings.ToLower(m[2]), "ton") {
				w *= 1000
			}
			extracted.WeightKg = w
			sourceEvidence = append(sourceEvidence, fmt.Sprintf("Weight '%.1f kg' matched", w))
		}
	}

	// 4. Volume
	if settings.ExtractVolumes {
		if m := volumeRegex.FindStringSubmatch(text); len(m) > 1 {
			var v float64
			fmt.Sscanf(m[1], "%f", &v)
			extracted.VolumeCbm = v
			sourceEvidence = append(sourceEvidence, fmt.Sprintf("Volume '%.1f CBM' matched", v))
		}
	}

	// 5. Origin / Destination
	if settings.ExtractRoutes {
		knownPorts := []string{
			"Shanghai", "Ningbo", "Shenzhen", "Qingdao", "Rotterdam", "Hamburg",
			"Antwerp", "Singapore", "Nhava Sheva", "Jebel Ali", "Los Angeles", "Long Beach",
		}
		for _, p := range knownPorts {
			if strings.Contains(strings.ToLower(text), strings.ToLower(p)) {
				if extracted.Origin == "" {
					extracted.Origin = p
					sourceEvidence = append(sourceEvidence, fmt.Sprintf("Port '%s' detected as corridor point", p))
				} else if extracted.Destination == "" && !strings.EqualFold(extracted.Origin, p) {
					extracted.Destination = p
					sourceEvidence = append(sourceEvidence, fmt.Sprintf("Port '%s' detected as corridor point", p))
				}
			}
		}

		if extracted.Origin == "" {
			if m := originDestRegex.FindStringSubmatch(text); len(m) > 1 {
				extracted.Origin = strings.TrimSpace(m[1])
			} else if settings.FlagMissingFields {
				missingFields = append(missingFields, "Place of Receipt / Origin Port")
			}
		}

		if extracted.Destination == "" {
			if m := destRegex.FindStringSubmatch(text); len(m) > 1 {
				extracted.Destination = strings.TrimSpace(m[1])
			} else if settings.FlagMissingFields {
				missingFields = append(missingFields, "Place of Delivery / Destination Port")
			}
		}
	}

	if settings.FlagMissingFields {
		if extracted.WeightKg == 0 && extracted.VolumeCbm == 0 && extracted.ContainerCount == 0 {
			missingFields = append(missingFields, "Cargo Weight / Container Breakdown")
		}

		if extracted.CargoReadyDate == "" {
			missingFields = append(missingFields, "Cargo Ready Date / Target Departure Date")
		}
	}

	// 6. Ambiguities
	if settings.FlagAmbiguousFields {
		if extracted.Origin != "" && strings.Contains(strings.ToLower(extracted.Origin), " or ") {
			ambiguousFields = append(ambiguousFields, "Origin port contains multiple options: "+extracted.Origin)
		}
		if extracted.Destination != "" && strings.Contains(strings.ToLower(extracted.Destination), " or ") {
			ambiguousFields = append(ambiguousFields, "Destination port contains multiple options: "+extracted.Destination)
		}
	}

	return extracted, missingFields, ambiguousFields, sourceEvidence
}

func generateClarificationText(senderName string, extracted domain.ExtractedFreightDetails, missingFields []string) string {
	greeting := "Dear Customer,"
	if senderName != "" {
		greeting = fmt.Sprintf("Dear %s,", senderName)
	}

	route := ""
	if extracted.Origin != "" && extracted.Destination != "" {
		route = fmt.Sprintf(" from %s to %s", extracted.Origin, extracted.Destination)
	}

	if len(missingFields) == 0 {
		return fmt.Sprintf(`%s

Thank you for contacting LogisticsHQ regarding your ocean freight shipment%s.

Our commercial pricing desk has received your freight requirements and is verifying valid carrier contract rates, upcoming vessel schedules, and equipment availability. We will revert with our formal quotation shortly.

Best regards,
LogisticsHQ Commercial Desk`, greeting, route)
	}

	var bullets []string
	for _, f := range missingFields {
		bullets = append(bullets, "• "+f)
	}

	return fmt.Sprintf(`%s

Thank you for contacting LogisticsHQ regarding your ocean freight shipment%s.

To prepare an accurate and competitive quotation, could you please provide the following additional details:

%s

Once received, our commercial pricing desk will promptly confirm valid contract rates, available vessel departures, and estimated transit times.

Best regards,
LogisticsHQ Commercial Desk`, greeting, route, strings.Join(bullets, "\n"))
}

func stripHTML(html string) string {
	re := regexp.MustCompile(`<[^>]*>`)
	cleaned := re.ReplaceAllString(html, " ")
	return strings.Join(strings.Fields(cleaned), " ")
}

func (s *aiTriageService) detectShipmentChanges(ctx context.Context, orgID int64, rfqID int64, threadID int64, messageID int64, details domain.ExtractedFreightDetails, snippet string) {
	db := s.repo.GetDB()
	if db == nil {
		return
	}

	var rfq struct {
		Origin      sql.NullString `db:"origin"`
		Destination sql.NullString `db:"destination"`
		Incoterms   sql.NullString `db:"incoterms"`
	}
	err := db.GetContext(ctx, &rfq, "SELECT origin, destination, incoterms FROM rfqs WHERE org_id = ? AND id = ?", orgID, rfqID)
	if err != nil {
		return
	}

	var rfqItem struct {
		Quantity    sql.NullInt64   `db:"quantity"`
		WeightKg    sql.NullFloat64 `db:"weight_kg"`
		VolumeCbm   sql.NullFloat64 `db:"volume_cbm"`
		Description sql.NullString  `db:"description"`
	}
	_ = db.GetContext(ctx, &rfqItem, "SELECT quantity, weight_kg, volume_cbm, description FROM rfq_items WHERE rfq_id = ? LIMIT 1", rfqID)

	// 1. Origin
	if details.Origin != "" && (!rfq.Origin.Valid || !strings.EqualFold(strings.TrimSpace(details.Origin), strings.TrimSpace(rfq.Origin.String))) {
		prev := rfq.Origin.String
		sc := domain.ShipmentChange{
			OrgID:         orgID,
			RFQID:         rfqID,
			ThreadID:      threadID,
			MessageID:     messageID,
			FieldName:     "origin",
			PreviousValue: &prev,
			NewValue:      details.Origin,
			Confidence:    0.95,
			SourceSnippet: &snippet,
			Status:        domain.ShipmentChangeStatusPending,
		}
		_ = s.repo.CreateShipmentChange(ctx, &sc)
	}

	// 2. Destination
	if details.Destination != "" && (!rfq.Destination.Valid || !strings.EqualFold(strings.TrimSpace(details.Destination), strings.TrimSpace(rfq.Destination.String))) {
		prev := rfq.Destination.String
		sc := domain.ShipmentChange{
			OrgID:         orgID,
			RFQID:         rfqID,
			ThreadID:      threadID,
			MessageID:     messageID,
			FieldName:     "destination",
			PreviousValue: &prev,
			NewValue:      details.Destination,
			Confidence:    0.95,
			SourceSnippet: &snippet,
			Status:        domain.ShipmentChangeStatusPending,
		}
		_ = s.repo.CreateShipmentChange(ctx, &sc)
	}

	// 3. Incoterms
	if details.Incoterms != "" && (!rfq.Incoterms.Valid || !strings.EqualFold(strings.TrimSpace(details.Incoterms), strings.TrimSpace(rfq.Incoterms.String))) {
		prev := rfq.Incoterms.String
		sc := domain.ShipmentChange{
			OrgID:         orgID,
			RFQID:         rfqID,
			ThreadID:      threadID,
			MessageID:     messageID,
			FieldName:     "incoterms",
			PreviousValue: &prev,
			NewValue:      details.Incoterms,
			Confidence:    0.90,
			SourceSnippet: &snippet,
			Status:        domain.ShipmentChangeStatusPending,
		}
		_ = s.repo.CreateShipmentChange(ctx, &sc)
	}

	// 4. Quantity / container count
	if details.ContainerCount > 0 && (!rfqItem.Quantity.Valid || rfqItem.Quantity.Int64 != int64(details.ContainerCount)) {
		prev := fmt.Sprintf("%d", rfqItem.Quantity.Int64)
		sc := domain.ShipmentChange{
			OrgID:         orgID,
			RFQID:         rfqID,
			ThreadID:      threadID,
			MessageID:     messageID,
			FieldName:     "container_count",
			PreviousValue: &prev,
			NewValue:      fmt.Sprintf("%d", details.ContainerCount),
			Confidence:    0.92,
			SourceSnippet: &snippet,
			Status:        domain.ShipmentChangeStatusPending,
		}
		_ = s.repo.CreateShipmentChange(ctx, &sc)
	}

	// 5. Container type
	if details.ContainerType != "" && (!rfqItem.Description.Valid || !strings.Contains(strings.ToUpper(rfqItem.Description.String), strings.ToUpper(details.ContainerType))) {
		prev := rfqItem.Description.String
		sc := domain.ShipmentChange{
			OrgID:         orgID,
			RFQID:         rfqID,
			ThreadID:      threadID,
			MessageID:     messageID,
			FieldName:     "container_type",
			PreviousValue: &prev,
			NewValue:      details.ContainerType,
			Confidence:    0.90,
			SourceSnippet: &snippet,
			Status:        domain.ShipmentChangeStatusPending,
		}
		_ = s.repo.CreateShipmentChange(ctx, &sc)
	}

	// 6. Weight
	if details.WeightKg > 0 && (!rfqItem.WeightKg.Valid || rfqItem.WeightKg.Float64 != details.WeightKg) {
		prev := fmt.Sprintf("%.2f", rfqItem.WeightKg.Float64)
		sc := domain.ShipmentChange{
			OrgID:         orgID,
			RFQID:         rfqID,
			ThreadID:      threadID,
			MessageID:     messageID,
			FieldName:     "weight_kg",
			PreviousValue: &prev,
			NewValue:      fmt.Sprintf("%.2f", details.WeightKg),
			Confidence:    0.91,
			SourceSnippet: &snippet,
			Status:        domain.ShipmentChangeStatusPending,
		}
		_ = s.repo.CreateShipmentChange(ctx, &sc)
	}

	// 7. Volume
	if details.VolumeCbm > 0 && (!rfqItem.VolumeCbm.Valid || rfqItem.VolumeCbm.Float64 != details.VolumeCbm) {
		prev := fmt.Sprintf("%.2f", rfqItem.VolumeCbm.Float64)
		sc := domain.ShipmentChange{
			OrgID:         orgID,
			RFQID:         rfqID,
			ThreadID:      threadID,
			MessageID:     messageID,
			FieldName:     "volume_cbm",
			PreviousValue: &prev,
			NewValue:      fmt.Sprintf("%.2f", details.VolumeCbm),
			Confidence:    0.91,
			SourceSnippet: &snippet,
			Status:        domain.ShipmentChangeStatusPending,
		}
		_ = s.repo.CreateShipmentChange(ctx, &sc)
	}
}
