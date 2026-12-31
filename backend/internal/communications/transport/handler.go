package transport

import (
	"context"
	"encoding/base64"
	"encoding/json"
	"errors"
	"fmt"
	"io"
	"log"
	"net/http"
	"net/url"
	"os"
	"strconv"
	"strings"

	"github.com/freel/backend/internal/communications/domain"
	"github.com/freel/backend/internal/communications/provider"
	"github.com/freel/backend/internal/communications/provider/graph"
	"github.com/freel/backend/internal/communications/service"
	"github.com/freel/backend/internal/middleware"
	"github.com/freel/backend/internal/utils"
	"github.com/go-chi/chi/v5"
)

// SyncTrigger provides an interface for requesting on-demand mailbox synchronization.
type SyncTrigger interface {
	TriggerSync(ctx context.Context, accountID int64, orgID int64, forceFull bool) error
}

// CommunicationsHandler handles HTTP requests for the communications workspace.
type CommunicationsHandler struct {
	svc         service.Service
	syncTrigger SyncTrigger
	aiTriage    service.AITriageService
	guards      RouteGuards
}

// RouteGuards are optional permission middlewares for the routes that go
// beyond a user's own email. A nil guard lets the request through, so tests and
// callers that don't set them keep working.
type RouteGuards struct {
	// Admin protects mailbox sync, AI processing settings, analytics and QA.
	Admin func(http.Handler) http.Handler
	// ShipmentsWrite protects approving or editing shipment changes found in email.
	ShipmentsWrite func(http.Handler) http.Handler
	// RFQsWrite protects creating RFQs from email insights.
	RFQsWrite func(http.Handler) http.Handler
	// QuotationsWrite protects preparing quotation drafts.
	QuotationsWrite func(http.Handler) http.Handler
}

// SetRouteGuards installs permission middlewares; call before RegisterRoutes.
func (h *CommunicationsHandler) SetRouteGuards(g RouteGuards) { h.guards = g }

func pass(next http.Handler) http.Handler { return next }

func orPass(mw func(http.Handler) http.Handler) func(http.Handler) http.Handler {
	if mw == nil {
		return pass
	}
	return mw
}

// NewCommunicationsHandler instantiates a new handler.
func NewCommunicationsHandler(svc service.Service) *CommunicationsHandler {
	return &CommunicationsHandler{svc: svc}
}

// SetSyncTrigger sets the synchronization engine trigger.
func (h *CommunicationsHandler) SetSyncTrigger(st SyncTrigger) {
	h.syncTrigger = st
}

// SetAITriage sets the AI triage & RFQ extraction service.
func (h *CommunicationsHandler) SetAITriage(t service.AITriageService) {
	h.aiTriage = t
}

// RegisterRoutes registers the communications endpoints under a Chi router.
func (h *CommunicationsHandler) RegisterRoutes(r chi.Router) {
	// Account Endpoints
	r.Get("/accounts", h.HandleGetAccounts)
	r.Get("/accounts/{id}", h.HandleGetAccountByID)
	r.With(orPass(h.guards.Admin)).Post("/accounts/{id}/disconnect", h.HandleDisconnectAccount)
	r.Get("/accounts/{id}/folders", h.HandleGetFolders)
	r.With(orPass(h.guards.Admin)).Post("/accounts/{id}/sync-folders", h.HandleSyncFolders)
	r.With(orPass(h.guards.Admin)).Post("/accounts/{id}/sync", h.HandleTriggerSync)
	r.Get("/accounts/{id}/messages", h.HandleGetAccountMessages)
	r.Get("/accounts/{id}/messages/{messageId}", h.HandleGetAccountMessageDetail)
	r.Get("/accounts/{id}/threads", h.HandleGetThreads)
	r.Get("/accounts/{id}/threads/{threadId}", h.HandleGetThreadDetail)
	r.Post("/accounts/{id}/threads/{threadId}/archive", h.HandleArchiveThread)
	r.Post("/accounts/{id}/threads/{threadId}/star", h.HandleStarThread)
	r.Post("/accounts/{id}/threads/{threadId}/trash", h.HandleTrashThread)
	r.Put("/accounts/{id}/threads/{threadId}/labels", h.HandleSetThreadLabels)
	r.Get("/accounts/{id}/labels", h.HandleListLabels)
	r.Post("/accounts/{id}/labels", h.HandleCreateLabel)
	r.Post("/accounts/{id}/messages/{messageId}/read", h.HandleMarkMessageRead)

	// Outbound Email, Drafts, Replies & Attachments (Task 6)
	r.Post("/accounts/{id}/send", h.HandleSendEmail)
	r.Get("/accounts/{id}/drafts", h.HandleListDrafts)
	r.Post("/accounts/{id}/drafts", h.HandleCreateDraft)
	r.Get("/accounts/{id}/drafts/{draftId}", h.HandleGetDraft)
	r.Put("/accounts/{id}/drafts/{draftId}", h.HandleUpdateDraft)
	r.Delete("/accounts/{id}/drafts/{draftId}", h.HandleDeleteDraft)
	r.Post("/accounts/{id}/drafts/{draftId}/send", h.HandleSendDraft)
	r.Post("/accounts/{id}/drafts/{draftId}/attachments", h.HandleAddDraftAttachment)
	r.Delete("/accounts/{id}/drafts/{draftId}/attachments/{attachmentId}", h.HandleDeleteDraftAttachment)
	r.Post("/accounts/{id}/messages/{messageId}/reply", h.HandleReply)
	r.Post("/accounts/{id}/messages/{messageId}/reply-all", h.HandleReplyAll)
	r.Post("/accounts/{id}/messages/{messageId}/forward", h.HandleForward)
	r.Get("/accounts/{id}/operations/{idempotencyKey}", h.HandleGetOutboundOperation)
	r.Get("/accounts/{id}/attachments/{attachmentId}/download", h.HandleDownloadAttachment)

	// CRM Associations & Search (Task 8)
	r.Post("/threads/{threadId}/lead-associations", h.HandleAssociateLead)
	r.Delete("/threads/{threadId}/lead-associations/{leadId}", h.HandleRemoveLeadAssociation)
	r.Post("/threads/{threadId}/customer-associations", h.HandleAssociateCustomer)
	r.Delete("/threads/{threadId}/customer-associations/{customerId}", h.HandleRemoveCustomerAssociation)
	r.Post("/threads/{threadId}/rfq-associations", h.HandleAssociateRFQ)
	r.Delete("/threads/{threadId}/rfq-associations/{rfqId}", h.HandleRemoveRFQAssociation)
	r.Get("/threads/{threadId}/crm-context", h.HandleGetCRMContext)
	r.Get("/accounts/{id}/threads/{threadId}/suggestions", h.HandleGetSuggestedAssociations)
	r.Get("/crm/search", h.HandleSearchCRMEntities)
	r.Get("/crm/leads/{leadId}/threads", h.HandleGetThreadsForLead)
	r.Get("/crm/customers/{customerId}/threads", h.HandleGetThreadsForCustomer)
	r.Get("/crm/rfqs/{rfqId}/threads", h.HandleGetThreadsForRFQ)

	// OAuth Endpoints (Task 4)
	r.Get("/oauth/{provider}/config", h.HandleGetOAuthStatus)
	r.Get("/oauth/{provider}/authorize", h.HandleInitiateOAuth)
	r.Post("/oauth/{provider}/callback", h.HandleCompleteOAuthJSON)
	r.Get("/oauth/{provider}/callback", h.HandleCompleteOAuthRedirect)

	// AI RFQ Intelligence & Insights (Task 10)
	r.Get("/threads/{threadId}/insights", h.HandleGetThreadInsights)
	r.Post("/threads/{threadId}/triage", h.HandleTriageThread)
	r.Post("/insights/{id}/generate-clarification", h.HandleGenerateClarificationDraft)
	r.With(orPass(h.guards.RFQsWrite)).Post("/insights/{id}/create-rfq", h.HandleCreateRFQFromInsight)

	// Email Settings & Configuration Management (Task 11)
	r.With(orPass(h.guards.Admin)).Get("/settings", h.HandleGetEmailSettings)
	r.With(orPass(h.guards.Admin)).Put("/settings", h.HandleUpdateEmailSettings)
	r.With(orPass(h.guards.Admin)).Get("/settings/activity", h.HandleGetAIProcessingActivity)
	r.With(orPass(h.guards.Admin)).Put("/accounts/{id}/configuration", h.HandleUpdateAccountConfiguration)
	r.With(orPass(h.guards.Admin)).Post("/accounts/{id}/toggle-processing", h.HandleToggleAccountProcessing)

	// Shipment Change Detection & Review (Task 13 Phase 5 & Task 14)
	r.Get("/threads/{threadId}/shipment-changes", h.HandleGetThreadShipmentChanges)
	r.Get("/rfqs/{rfqId}/shipment-changes", h.HandleGetRFQShipmentChanges)
	r.With(orPass(h.guards.ShipmentsWrite)).Post("/shipment-changes/{id}/approve", h.HandleApproveShipmentChange)
	r.With(orPass(h.guards.ShipmentsWrite)).Post("/shipment-changes/{id}/reject", h.HandleRejectShipmentChange)
	r.With(orPass(h.guards.ShipmentsWrite)).Put("/shipment-changes/{id}", h.HandleUpdateShipmentChange)
	r.With(orPass(h.guards.ShipmentsWrite)).Post("/shipment-changes/bulk-approve", h.HandleBulkApproveShipmentChanges)

	// RFQ Lifecycle & Quotation Communication (Task 14)
	r.With(orPass(h.guards.QuotationsWrite)).Post("/rfqs/{rfqId}/prepare-quotation-draft", h.HandlePrepareQuotationDraft)

	// Operational Analytics & Monitoring (Task 17)
	r.With(orPass(h.guards.Admin)).Get("/analytics/overview", h.HandleGetOperationalAnalytics)
	r.With(orPass(h.guards.Admin)).Get("/analytics/events", h.HandleListWebhookEvents)
	r.With(orPass(h.guards.Admin)).Get("/analytics/outbound", h.HandleListOutboundOperations)

	// QA Test Results & Production Verification Dashboard (Task 20)
	r.With(orPass(h.guards.Admin)).Get("/qa-results/summary", h.HandleGetQASummary)
	r.With(orPass(h.guards.Admin)).Get("/qa-results", h.HandleGetQAResults)
	r.With(orPass(h.guards.Admin)).Get("/qa-results/runs", h.HandleGetQARunHistory)
}

// HandleGetAccounts returns all accessible connected accounts for the current user's org.
// GET /api/v1/communications/accounts
func (h *CommunicationsHandler) HandleGetAccounts(w http.ResponseWriter, r *http.Request) {
	accounts, err := h.svc.GetAccountsForUser(r.Context())
	if err != nil {
		h.handleError(w, err)
		return
	}
	if accounts == nil {
		accounts = []domain.EmailAccountSummary{}
	}
	utils.Success(w, http.StatusOK, "Connected email accounts retrieved successfully", accounts)
}

// HandleGetAccountByID returns details for a specific email account.
// GET /api/v1/communications/accounts/{id}
func (h *CommunicationsHandler) HandleGetAccountByID(w http.ResponseWriter, r *http.Request) {
	idStr := chi.URLParam(r, "id")
	accountID, err := strconv.ParseInt(idStr, 10, 64)
	if err != nil || accountID <= 0 {
		utils.Error(w, http.StatusBadRequest, "Invalid account ID", "INVALID_INPUT")
		return
	}

	account, err := h.svc.GetAccountByID(r.Context(), accountID)
	if err != nil {
		h.handleError(w, err)
		return
	}
	utils.Success(w, http.StatusOK, "Email account retrieved successfully", account)
}

// HandleDisconnectAccount securely purges credentials and marks mailbox as disconnected.
// POST /api/v1/communications/accounts/{id}/disconnect
func (h *CommunicationsHandler) HandleDisconnectAccount(w http.ResponseWriter, r *http.Request) {
	idStr := chi.URLParam(r, "id")
	accountID, err := strconv.ParseInt(idStr, 10, 64)
	if err != nil || accountID <= 0 {
		utils.Error(w, http.StatusBadRequest, "Invalid account ID", "INVALID_INPUT")
		return
	}

	err = h.svc.DisconnectAccount(r.Context(), accountID)
	if err != nil {
		h.handleError(w, err)
		return
	}
	utils.Success(w, http.StatusOK, "Email account disconnected successfully", map[string]interface{}{
		"account_id": accountID,
		"status":     domain.AccountStatusDisconnected,
	})
}

// HandleGetFolders returns folders for a connected account.
// GET /api/v1/communications/accounts/{id}/folders
func (h *CommunicationsHandler) HandleGetFolders(w http.ResponseWriter, r *http.Request) {
	idStr := chi.URLParam(r, "id")
	accountID, err := strconv.ParseInt(idStr, 10, 64)
	if err != nil || accountID <= 0 {
		utils.Error(w, http.StatusBadRequest, "Invalid account ID", "INVALID_INPUT")
		return
	}

	folders, err := h.svc.GetFolders(r.Context(), accountID)
	if err != nil {
		h.handleError(w, err)
		return
	}
	if folders == nil {
		folders = []domain.EmailFolder{}
	}
	utils.Success(w, http.StatusOK, "Folders retrieved successfully", folders)
}

// HandleSyncFolders contacts the email provider to synchronize folders.
// POST /api/v1/communications/accounts/{id}/sync-folders
func (h *CommunicationsHandler) HandleSyncFolders(w http.ResponseWriter, r *http.Request) {
	idStr := chi.URLParam(r, "id")
	accountID, err := strconv.ParseInt(idStr, 10, 64)
	if err != nil || accountID <= 0 {
		utils.Error(w, http.StatusBadRequest, "Invalid account ID", "INVALID_INPUT")
		return
	}

	folders, err := h.svc.SyncMailboxFolders(r.Context(), accountID)
	if err != nil {
		h.handleError(w, err)
		return
	}
	if folders == nil {
		folders = []domain.EmailFolder{}
	}
	utils.Success(w, http.StatusOK, "Mailbox folders synchronized successfully", folders)
}

// HandleTriggerSync enqueues an asynchronous mailbox synchronization run.
// POST /api/v1/communications/accounts/{id}/sync
func (h *CommunicationsHandler) HandleTriggerSync(w http.ResponseWriter, r *http.Request) {
	idStr := chi.URLParam(r, "id")
	accountID, err := strconv.ParseInt(idStr, 10, 64)
	if err != nil || accountID <= 0 {
		utils.Error(w, http.StatusBadRequest, "Invalid account ID", "INVALID_INPUT")
		return
	}

	account, err := h.svc.AuthorizeAccountAccess(r.Context(), accountID, service.ActionRead)
	if err != nil {
		h.handleError(w, err)
		return
	}

	forceFull := r.URL.Query().Get("force") == "true"

	if h.syncTrigger != nil {
		if err := h.syncTrigger.TriggerSync(r.Context(), account.ID, account.OrgID, forceFull); err != nil {
			utils.Error(w, http.StatusConflict, err.Error(), "SYNC_BUSY")
			return
		}
	}

	utils.Success(w, http.StatusAccepted, "Mailbox synchronization enqueued successfully", nil)
}

// HandleGetAccountMessages retrieves paginated messages directly from the provider.
// GET /api/v1/communications/accounts/{id}/messages
func (h *CommunicationsHandler) HandleGetAccountMessages(w http.ResponseWriter, r *http.Request) {
	idStr := chi.URLParam(r, "id")
	accountID, err := strconv.ParseInt(idStr, 10, 64)
	if err != nil || accountID <= 0 {
		utils.Error(w, http.StatusBadRequest, "Invalid account ID", "INVALID_INPUT")
		return
	}

	folderID := r.URL.Query().Get("folder_id")
	limitStr := r.URL.Query().Get("limit")
	limit := 50
	if limitStr != "" {
		if parsed, err := strconv.Atoi(limitStr); err == nil && parsed > 0 && parsed <= 100 {
			limit = parsed
		}
	}
	pageToken := r.URL.Query().Get("page_token")

	messages, nextToken, err := h.svc.GetAccountMessages(r.Context(), accountID, folderID, limit, pageToken)
	if err != nil {
		h.handleError(w, err)
		return
	}
	if messages == nil {
		messages = []domain.EmailMessage{}
	}

	utils.Success(w, http.StatusOK, "Messages retrieved successfully", map[string]interface{}{
		"messages":        messages,
		"next_page_token": nextToken,
	})
}

// HandleGetAccountMessageDetail retrieves details for a single message from the provider.
// GET /api/v1/communications/accounts/{id}/messages/{messageId}
func (h *CommunicationsHandler) HandleGetAccountMessageDetail(w http.ResponseWriter, r *http.Request) {
	idStr := chi.URLParam(r, "id")
	accountID, err := strconv.ParseInt(idStr, 10, 64)
	if err != nil || accountID <= 0 {
		utils.Error(w, http.StatusBadRequest, "Invalid account ID", "INVALID_INPUT")
		return
	}

	messageID := chi.URLParam(r, "messageId")
	if strings.TrimSpace(messageID) == "" {
		utils.Error(w, http.StatusBadRequest, "Message ID is required", "INVALID_INPUT")
		return
	}

	msg, err := h.svc.GetAccountMessageDetail(r.Context(), accountID, messageID)
	if err != nil {
		h.handleError(w, err)
		return
	}

	utils.Success(w, http.StatusOK, "Message detail retrieved successfully", msg)
}

// HandleGetThreads returns conversations for an account, supporting search and filtering.
// GET /api/v1/communications/accounts/{id}/threads
func (h *CommunicationsHandler) HandleGetThreads(w http.ResponseWriter, r *http.Request) {
	idStr := chi.URLParam(r, "id")
	accountID, err := strconv.ParseInt(idStr, 10, 64)
	if err != nil || accountID <= 0 {
		utils.Error(w, http.StatusBadRequest, "Invalid account ID", "INVALID_INPUT")
		return
	}

	filter := domain.ThreadFilter{
		Limit:  50,
		Offset: 0,
	}

	if fStr := r.URL.Query().Get("folder_id"); fStr != "" {
		if fid, err := strconv.ParseInt(fStr, 10, 64); err == nil && fid > 0 {
			filter.FolderID = &fid
		}
	}

	if lStr := r.URL.Query().Get("limit"); lStr != "" {
		if l, err := strconv.Atoi(lStr); err == nil && l > 0 && l <= 100 {
			filter.Limit = l
		}
	}

	if oStr := r.URL.Query().Get("offset"); oStr != "" {
		if o, err := strconv.Atoi(oStr); err == nil && o >= 0 {
			filter.Offset = o
		}
	}

	if q := r.URL.Query().Get("q"); q != "" {
		filter.SearchQuery = q
	} else if q := r.URL.Query().Get("search"); q != "" {
		filter.SearchQuery = q
	}

	if unread := r.URL.Query().Get("unread"); unread == "true" || unread == "1" {
		filter.UnreadOnly = true
	}

	if starred := r.URL.Query().Get("starred"); starred != "" {
		st := starred == "true" || starred == "1"
		filter.IsStarred = &st
	}

	if archived := r.URL.Query().Get("archived"); archived != "" {
		ar := archived == "true" || archived == "1"
		filter.IsArchived = &ar
	}

	if lid, err := strconv.ParseInt(r.URL.Query().Get("label_id"), 10, 64); err == nil && lid > 0 {
		filter.LabelID = &lid
	}

	if att := r.URL.Query().Get("has_attachments"); att != "" {
		ha := att == "true" || att == "1"
		filter.HasAttachments = &ha
	}

	if sort := r.URL.Query().Get("sort"); sort != "" {
		filter.SortBy = sort
	}

	threads, err := h.svc.FilterThreads(r.Context(), accountID, filter)
	if err != nil {
		h.handleError(w, err)
		return
	}
	if threads == nil {
		threads = []domain.EmailThread{}
	}
	utils.Success(w, http.StatusOK, "Conversation threads retrieved successfully", threads)
}

// HandleArchiveThread updates archived state for a thread.
// POST /api/v1/communications/accounts/{id}/threads/{threadId}/archive
func (h *CommunicationsHandler) HandleArchiveThread(w http.ResponseWriter, r *http.Request) {
	accountID, err := strconv.ParseInt(chi.URLParam(r, "id"), 10, 64)
	if err != nil || accountID <= 0 {
		utils.Error(w, http.StatusBadRequest, "Invalid account ID", "INVALID_INPUT")
		return
	}
	threadID, err := strconv.ParseInt(chi.URLParam(r, "threadId"), 10, 64)
	if err != nil || threadID <= 0 {
		utils.Error(w, http.StatusBadRequest, "Invalid thread ID", "INVALID_INPUT")
		return
	}

	var req struct {
		IsArchived bool `json:"is_archived"`
	}
	if err := json.NewDecoder(r.Body).Decode(&req); err != nil {
		req.IsArchived = true
	}

	if err := h.svc.ArchiveThread(r.Context(), accountID, threadID, req.IsArchived); err != nil {
		h.handleError(w, err)
		return
	}
	utils.Success(w, http.StatusOK, "Thread archive status updated", map[string]interface{}{
		"thread_id":   threadID,
		"is_archived": req.IsArchived,
	})
}

// HandleStarThread updates starred state for a thread.
// POST /api/v1/communications/accounts/{id}/threads/{threadId}/star
func (h *CommunicationsHandler) HandleStarThread(w http.ResponseWriter, r *http.Request) {
	accountID, err := strconv.ParseInt(chi.URLParam(r, "id"), 10, 64)
	if err != nil || accountID <= 0 {
		utils.Error(w, http.StatusBadRequest, "Invalid account ID", "INVALID_INPUT")
		return
	}
	threadID, err := strconv.ParseInt(chi.URLParam(r, "threadId"), 10, 64)
	if err != nil || threadID <= 0 {
		utils.Error(w, http.StatusBadRequest, "Invalid thread ID", "INVALID_INPUT")
		return
	}

	var req struct {
		IsStarred bool `json:"is_starred"`
	}
	if err := json.NewDecoder(r.Body).Decode(&req); err != nil {
		req.IsStarred = true
	}

	if err := h.svc.StarThread(r.Context(), accountID, threadID, req.IsStarred); err != nil {
		h.handleError(w, err)
		return
	}
	utils.Success(w, http.StatusOK, "Thread star status updated", map[string]interface{}{
		"thread_id":  threadID,
		"is_starred": req.IsStarred,
	})
}

// accountAndThread reads the {id} and {threadId} path values; ok is false after a 400 was written.
func accountAndThread(w http.ResponseWriter, r *http.Request) (int64, int64, bool) {
	accountID, err := strconv.ParseInt(chi.URLParam(r, "id"), 10, 64)
	if err != nil || accountID <= 0 {
		utils.Error(w, http.StatusBadRequest, "Invalid account ID", "INVALID_INPUT")
		return 0, 0, false
	}
	threadID, err := strconv.ParseInt(chi.URLParam(r, "threadId"), 10, 64)
	if err != nil || threadID <= 0 {
		utils.Error(w, http.StatusBadRequest, "Invalid thread ID", "INVALID_INPUT")
		return 0, 0, false
	}
	return accountID, threadID, true
}

// HandleTrashThread moves a thread to Trash, or restores it with {"is_trashed": false}.
// POST /api/v1/communications/accounts/{id}/threads/{threadId}/trash
func (h *CommunicationsHandler) HandleTrashThread(w http.ResponseWriter, r *http.Request) {
	accountID, threadID, ok := accountAndThread(w, r)
	if !ok {
		return
	}
	req := struct {
		IsTrashed bool `json:"is_trashed"`
	}{IsTrashed: true}
	_ = json.NewDecoder(r.Body).Decode(&req)
	if err := h.svc.TrashThread(r.Context(), accountID, threadID, req.IsTrashed); err != nil {
		h.handleError(w, err)
		return
	}
	utils.Success(w, http.StatusOK, "Thread trash status updated", map[string]interface{}{"thread_id": threadID, "is_trashed": req.IsTrashed})
}

// HandleSetThreadLabels replaces a thread's labels.
// PUT /api/v1/communications/accounts/{id}/threads/{threadId}/labels  {"label_ids": [1, 2]}
func (h *CommunicationsHandler) HandleSetThreadLabels(w http.ResponseWriter, r *http.Request) {
	accountID, threadID, ok := accountAndThread(w, r)
	if !ok {
		return
	}
	var req struct {
		LabelIDs []int64 `json:"label_ids"`
	}
	if err := json.NewDecoder(r.Body).Decode(&req); err != nil {
		utils.Error(w, http.StatusBadRequest, "Send label_ids as a list of label ids", "INVALID_INPUT")
		return
	}
	ids, err := h.svc.SetThreadLabels(r.Context(), accountID, threadID, req.LabelIDs)
	if err != nil {
		h.handleError(w, err)
		return
	}
	utils.Success(w, http.StatusOK, "Labels updated", map[string]interface{}{"thread_id": threadID, "labels": ids})
}

// HandleListLabels returns the mailbox's labels with thread counts.
// GET /api/v1/communications/accounts/{id}/labels
func (h *CommunicationsHandler) HandleListLabels(w http.ResponseWriter, r *http.Request) {
	accountID, err := strconv.ParseInt(chi.URLParam(r, "id"), 10, 64)
	if err != nil || accountID <= 0 {
		utils.Error(w, http.StatusBadRequest, "Invalid account ID", "INVALID_INPUT")
		return
	}
	labels, err := h.svc.ListLabels(r.Context(), accountID)
	if err != nil {
		h.handleError(w, err)
		return
	}
	utils.Success(w, http.StatusOK, "Labels retrieved", labels)
}

// HandleCreateLabel adds a label to the mailbox.
// POST /api/v1/communications/accounts/{id}/labels  {"name": "Pharma", "color": "#2563eb"}
func (h *CommunicationsHandler) HandleCreateLabel(w http.ResponseWriter, r *http.Request) {
	accountID, err := strconv.ParseInt(chi.URLParam(r, "id"), 10, 64)
	if err != nil || accountID <= 0 {
		utils.Error(w, http.StatusBadRequest, "Invalid account ID", "INVALID_INPUT")
		return
	}
	var req struct {
		Name  string `json:"name"`
		Color string `json:"color"`
	}
	_ = json.NewDecoder(r.Body).Decode(&req)
	label, err := h.svc.CreateLabel(r.Context(), accountID, req.Name, req.Color)
	if err != nil {
		h.handleError(w, err)
		return
	}
	utils.Success(w, http.StatusCreated, "Label created", label)
}

// HandleMarkMessageRead updates read status for a message.
// POST /api/v1/communications/accounts/{id}/messages/{messageId}/read
func (h *CommunicationsHandler) HandleMarkMessageRead(w http.ResponseWriter, r *http.Request) {
	accountID, err := strconv.ParseInt(chi.URLParam(r, "id"), 10, 64)
	if err != nil || accountID <= 0 {
		utils.Error(w, http.StatusBadRequest, "Invalid account ID", "INVALID_INPUT")
		return
	}
	messageID, err := strconv.ParseInt(chi.URLParam(r, "messageId"), 10, 64)
	if err != nil || messageID <= 0 {
		utils.Error(w, http.StatusBadRequest, "Invalid message ID", "INVALID_INPUT")
		return
	}

	var req struct {
		IsRead bool `json:"is_read"`
	}
	if err := json.NewDecoder(r.Body).Decode(&req); err != nil {
		req.IsRead = true
	}

	if err := h.svc.MarkMessageRead(r.Context(), accountID, messageID, req.IsRead); err != nil {
		h.handleError(w, err)
		return
	}
	utils.Success(w, http.StatusOK, "Message read status updated", map[string]interface{}{
		"message_id": messageID,
		"is_read":    req.IsRead,
	})
}

// HandleGetThreadDetail returns a thread and its messages.
// GET /api/v1/communications/accounts/{id}/threads/{threadId}
func (h *CommunicationsHandler) HandleGetThreadDetail(w http.ResponseWriter, r *http.Request) {
	idStr := chi.URLParam(r, "id")
	accountID, err := strconv.ParseInt(idStr, 10, 64)
	if err != nil || accountID <= 0 {
		utils.Error(w, http.StatusBadRequest, "Invalid account ID", "INVALID_INPUT")
		return
	}

	threadStr := chi.URLParam(r, "threadId")
	threadID, err := strconv.ParseInt(threadStr, 10, 64)
	if err != nil || threadID <= 0 {
		utils.Error(w, http.StatusBadRequest, "Invalid thread ID", "INVALID_INPUT")
		return
	}

	detail, err := h.svc.GetThreadDetail(r.Context(), accountID, threadID)
	if err != nil {
		h.handleError(w, err)
		return
	}
	utils.Success(w, http.StatusOK, "Thread details retrieved successfully", detail)
}

// HandleAssociateLead links a conversation thread to a CRM Lead.
// POST /api/v1/communications/threads/{threadId}/lead-associations
func (h *CommunicationsHandler) HandleAssociateLead(w http.ResponseWriter, r *http.Request) {
	threadStr := chi.URLParam(r, "threadId")
	threadID, err := strconv.ParseInt(threadStr, 10, 64)
	if err != nil || threadID <= 0 {
		utils.Error(w, http.StatusBadRequest, "Invalid thread ID", "INVALID_INPUT")
		return
	}

	var req struct {
		LeadID          int64  `json:"lead_id"`
		AssociationType string `json:"association_type"`
	}
	if err := json.NewDecoder(r.Body).Decode(&req); err != nil || req.LeadID <= 0 {
		utils.Error(w, http.StatusBadRequest, "Invalid association payload", "INVALID_INPUT")
		return
	}

	err = h.svc.AssociateLead(r.Context(), threadID, req.LeadID, req.AssociationType)
	if err != nil {
		h.handleError(w, err)
		return
	}
	utils.Success(w, http.StatusCreated, "Conversation linked to CRM Lead successfully", map[string]interface{}{
		"thread_id": threadID,
		"lead_id":   req.LeadID,
	})
}

// HandleAssociateCustomer links a conversation thread to a CRM Customer.
// POST /api/v1/communications/threads/{threadId}/customer-associations
func (h *CommunicationsHandler) HandleAssociateCustomer(w http.ResponseWriter, r *http.Request) {
	threadStr := chi.URLParam(r, "threadId")
	threadID, err := strconv.ParseInt(threadStr, 10, 64)
	if err != nil || threadID <= 0 {
		utils.Error(w, http.StatusBadRequest, "Invalid thread ID", "INVALID_INPUT")
		return
	}

	var req struct {
		CustomerID      int64  `json:"customer_id"`
		AssociationType string `json:"association_type"`
	}
	if err := json.NewDecoder(r.Body).Decode(&req); err != nil || req.CustomerID <= 0 {
		utils.Error(w, http.StatusBadRequest, "Invalid association payload", "INVALID_INPUT")
		return
	}

	err = h.svc.AssociateCustomer(r.Context(), threadID, req.CustomerID, req.AssociationType)
	if err != nil {
		h.handleError(w, err)
		return
	}
	utils.Success(w, http.StatusCreated, "Conversation linked to CRM Customer successfully", map[string]interface{}{
		"thread_id":   threadID,
		"customer_id": req.CustomerID,
	})
}

// HandleGetCRMContext returns CRM links for a thread.
// GET /api/v1/communications/threads/{threadId}/crm-context
func (h *CommunicationsHandler) HandleGetCRMContext(w http.ResponseWriter, r *http.Request) {
	threadStr := chi.URLParam(r, "threadId")
	threadID, err := strconv.ParseInt(threadStr, 10, 64)
	if err != nil || threadID <= 0 {
		utils.Error(w, http.StatusBadRequest, "Invalid thread ID", "INVALID_INPUT")
		return
	}

	ctxResp, err := h.svc.GetCRMContext(r.Context(), threadID)
	if err != nil {
		h.handleError(w, err)
		return
	}
	utils.Success(w, http.StatusOK, "CRM context retrieved successfully", ctxResp)
}

// HandleRemoveLeadAssociation disassociates a thread from a CRM Lead.
// DELETE /api/v1/communications/threads/{threadId}/lead-associations/{leadId}
func (h *CommunicationsHandler) HandleRemoveLeadAssociation(w http.ResponseWriter, r *http.Request) {
	threadStr := chi.URLParam(r, "threadId")
	threadID, err := strconv.ParseInt(threadStr, 10, 64)
	if err != nil || threadID <= 0 {
		utils.Error(w, http.StatusBadRequest, "Invalid thread ID", "INVALID_INPUT")
		return
	}

	leadStr := chi.URLParam(r, "leadId")
	leadID, err := strconv.ParseInt(leadStr, 10, 64)
	if err != nil || leadID <= 0 {
		utils.Error(w, http.StatusBadRequest, "Invalid lead ID", "INVALID_INPUT")
		return
	}

	err = h.svc.RemoveLeadAssociation(r.Context(), threadID, leadID)
	if err != nil {
		h.handleError(w, err)
		return
	}
	utils.Success(w, http.StatusOK, "Lead association removed successfully", map[string]interface{}{
		"thread_id": threadID,
		"lead_id":   leadID,
	})
}

// HandleAssociateRFQ links a conversation thread to a CRM RFQ.
// POST /api/v1/communications/threads/{threadId}/rfq-associations
func (h *CommunicationsHandler) HandleAssociateRFQ(w http.ResponseWriter, r *http.Request) {
	threadStr := chi.URLParam(r, "threadId")
	threadID, err := strconv.ParseInt(threadStr, 10, 64)
	if err != nil || threadID <= 0 {
		utils.Error(w, http.StatusBadRequest, "Invalid thread ID", "INVALID_INPUT")
		return
	}

	var req struct {
		RFQID           int64  `json:"rfq_id"`
		AssociationType string `json:"association_type"`
	}
	if err := json.NewDecoder(r.Body).Decode(&req); err != nil || req.RFQID <= 0 {
		utils.Error(w, http.StatusBadRequest, "Invalid association payload", "INVALID_INPUT")
		return
	}

	err = h.svc.AssociateRFQ(r.Context(), threadID, req.RFQID, req.AssociationType)
	if err != nil {
		h.handleError(w, err)
		return
	}
	utils.Success(w, http.StatusCreated, "Conversation linked to CRM RFQ successfully", map[string]interface{}{
		"thread_id": threadID,
		"rfq_id":    req.RFQID,
	})
}

// HandleRemoveCustomerAssociation disassociates a thread from a CRM Customer.
// DELETE /api/v1/communications/threads/{threadId}/customer-associations/{customerId}
func (h *CommunicationsHandler) HandleRemoveCustomerAssociation(w http.ResponseWriter, r *http.Request) {
	threadStr := chi.URLParam(r, "threadId")
	threadID, err := strconv.ParseInt(threadStr, 10, 64)
	if err != nil || threadID <= 0 {
		utils.Error(w, http.StatusBadRequest, "Invalid thread ID", "INVALID_INPUT")
		return
	}

	custStr := chi.URLParam(r, "customerId")
	customerID, err := strconv.ParseInt(custStr, 10, 64)
	if err != nil || customerID <= 0 {
		utils.Error(w, http.StatusBadRequest, "Invalid customer ID", "INVALID_INPUT")
		return
	}

	err = h.svc.RemoveCustomerAssociation(r.Context(), threadID, customerID)
	if err != nil {
		h.handleError(w, err)
		return
	}
	utils.Success(w, http.StatusOK, "Customer association removed successfully", map[string]interface{}{
		"thread_id":   threadID,
		"customer_id": customerID,
	})
}

// HandleRemoveRFQAssociation disassociates a thread from a CRM RFQ.
// DELETE /api/v1/communications/threads/{threadId}/rfq-associations/{rfqId}
func (h *CommunicationsHandler) HandleRemoveRFQAssociation(w http.ResponseWriter, r *http.Request) {
	threadStr := chi.URLParam(r, "threadId")
	threadID, err := strconv.ParseInt(threadStr, 10, 64)
	if err != nil || threadID <= 0 {
		utils.Error(w, http.StatusBadRequest, "Invalid thread ID", "INVALID_INPUT")
		return
	}

	rfqStr := chi.URLParam(r, "rfqId")
	rfqID, err := strconv.ParseInt(rfqStr, 10, 64)
	if err != nil || rfqID <= 0 {
		utils.Error(w, http.StatusBadRequest, "Invalid RFQ ID", "INVALID_INPUT")
		return
	}

	err = h.svc.RemoveRFQAssociation(r.Context(), threadID, rfqID)
	if err != nil {
		h.handleError(w, err)
		return
	}
	utils.Success(w, http.StatusOK, "RFQ association removed successfully", map[string]interface{}{
		"thread_id": threadID,
		"rfq_id":    rfqID,
	})
}

// HandleGetThreadsForLead returns all email conversations associated with a CRM Lead.
// GET /api/v1/communications/crm/leads/{leadId}/threads
func (h *CommunicationsHandler) HandleGetThreadsForLead(w http.ResponseWriter, r *http.Request) {
	leadStr := chi.URLParam(r, "leadId")
	leadID, err := strconv.ParseInt(leadStr, 10, 64)
	if err != nil || leadID <= 0 {
		utils.Error(w, http.StatusBadRequest, "Invalid lead ID", "INVALID_INPUT")
		return
	}

	threads, err := h.svc.GetThreadsForLead(r.Context(), leadID)
	if err != nil {
		h.handleError(w, err)
		return
	}
	if threads == nil {
		threads = []domain.EmailThread{}
	}
	utils.Success(w, http.StatusOK, "Lead email threads retrieved successfully", threads)
}

// HandleGetThreadsForCustomer returns all email conversations associated with a CRM Customer.
// GET /api/v1/communications/crm/customers/{customerId}/threads
func (h *CommunicationsHandler) HandleGetThreadsForCustomer(w http.ResponseWriter, r *http.Request) {
	custStr := chi.URLParam(r, "customerId")
	customerID, err := strconv.ParseInt(custStr, 10, 64)
	if err != nil || customerID <= 0 {
		utils.Error(w, http.StatusBadRequest, "Invalid customer ID", "INVALID_INPUT")
		return
	}

	threads, err := h.svc.GetThreadsForCustomer(r.Context(), customerID)
	if err != nil {
		h.handleError(w, err)
		return
	}
	if threads == nil {
		threads = []domain.EmailThread{}
	}
	utils.Success(w, http.StatusOK, "Customer email threads retrieved successfully", threads)
}

// HandleGetThreadsForRFQ returns all email conversations associated with a CRM RFQ.
// GET /api/v1/communications/crm/rfqs/{rfqId}/threads
func (h *CommunicationsHandler) HandleGetThreadsForRFQ(w http.ResponseWriter, r *http.Request) {
	rfqStr := chi.URLParam(r, "rfqId")
	rfqID, err := strconv.ParseInt(rfqStr, 10, 64)
	if err != nil || rfqID <= 0 {
		utils.Error(w, http.StatusBadRequest, "Invalid RFQ ID", "INVALID_INPUT")
		return
	}

	threads, err := h.svc.GetThreadsForRFQ(r.Context(), rfqID)
	if err != nil {
		h.handleError(w, err)
		return
	}
	if threads == nil {
		threads = []domain.EmailThread{}
	}
	utils.Success(w, http.StatusOK, "RFQ email threads retrieved successfully", threads)
}

// HandleSearchCRMEntities returns matching Leads, Customers, or RFQs for manual linking.
// GET /api/v1/communications/crm/search?type=LEAD&q=query
func (h *CommunicationsHandler) HandleSearchCRMEntities(w http.ResponseWriter, r *http.Request) {
	entityType := r.URL.Query().Get("type")
	query := r.URL.Query().Get("q")

	results, err := h.svc.SearchCRMEntities(r.Context(), entityType, query)
	if err != nil {
		h.handleError(w, err)
		return
	}
	if results == nil {
		results = []domain.CRMEntitySearchResult{}
	}
	utils.Success(w, http.StatusOK, "CRM search results retrieved", results)
}

// HandleGetSuggestedAssociations analyzes conversation participants and references for recommendations.
// GET /api/v1/communications/accounts/{id}/threads/{threadId}/suggestions
func (h *CommunicationsHandler) HandleGetSuggestedAssociations(w http.ResponseWriter, r *http.Request) {
	idStr := chi.URLParam(r, "id")
	accountID, err := strconv.ParseInt(idStr, 10, 64)
	if err != nil || accountID <= 0 {
		utils.Error(w, http.StatusBadRequest, "Invalid account ID", "INVALID_INPUT")
		return
	}

	threadStr := chi.URLParam(r, "threadId")
	threadID, err := strconv.ParseInt(threadStr, 10, 64)
	if err != nil || threadID <= 0 {
		utils.Error(w, http.StatusBadRequest, "Invalid thread ID", "INVALID_INPUT")
		return
	}

	suggestions, err := h.svc.GetSuggestedAssociations(r.Context(), accountID, threadID)
	if err != nil {
		h.handleError(w, err)
		return
	}
	if suggestions == nil {
		suggestions = []domain.CRMAssociationSuggestion{}
	}
	utils.Success(w, http.StatusOK, "Suggested CRM associations retrieved", suggestions)
}

// -----------------------------------------------------------------------------
// Outbound Email, Drafts, Replies & Attachments (Task 6)
// -----------------------------------------------------------------------------

// HandleSendEmail transmits a new email message via Microsoft Graph.
// POST /api/v1/communications/accounts/{id}/send
func (h *CommunicationsHandler) HandleSendEmail(w http.ResponseWriter, r *http.Request) {
	idStr := chi.URLParam(r, "id")
	accountID, err := strconv.ParseInt(idStr, 10, 64)
	if err != nil || accountID <= 0 {
		utils.Error(w, http.StatusBadRequest, "Invalid account ID", "INVALID_INPUT")
		return
	}

	idempotencyKey := r.Header.Get("Idempotency-Key")
	if idempotencyKey == "" {
		idempotencyKey = r.Header.Get("X-Idempotency-Key")
	}

	var req domain.SendEmailRequest
	if err := json.NewDecoder(r.Body).Decode(&req); err != nil {
		utils.Error(w, http.StatusBadRequest, "Invalid email payload", "INVALID_INPUT")
		return
	}

	op, err := h.svc.SendEmail(r.Context(), accountID, req, idempotencyKey)
	if err != nil {
		h.handleError(w, err)
		return
	}

	utils.Success(w, http.StatusAccepted, "Email transmitted successfully", op)
}

// HandleListDrafts lists all draft messages for an account.
// GET /api/v1/communications/accounts/{id}/drafts
func (h *CommunicationsHandler) HandleListDrafts(w http.ResponseWriter, r *http.Request) {
	idStr := chi.URLParam(r, "id")
	accountID, err := strconv.ParseInt(idStr, 10, 64)
	if err != nil || accountID <= 0 {
		utils.Error(w, http.StatusBadRequest, "Invalid account ID", "INVALID_INPUT")
		return
	}

	limit := 50
	if lStr := r.URL.Query().Get("limit"); lStr != "" {
		if l, err := strconv.Atoi(lStr); err == nil && l > 0 && l <= 100 {
			limit = l
		}
	}
	offset := 0
	if oStr := r.URL.Query().Get("offset"); oStr != "" {
		if o, err := strconv.Atoi(oStr); err == nil && o >= 0 {
			offset = o
		}
	}

	drafts, err := h.svc.ListDrafts(r.Context(), accountID, limit, offset)
	if err != nil {
		h.handleError(w, err)
		return
	}
	if drafts == nil {
		drafts = []domain.EmailMessage{}
	}

	utils.Success(w, http.StatusOK, "Draft messages retrieved successfully", drafts)
}

// HandleCreateDraft creates a new draft message.
// POST /api/v1/communications/accounts/{id}/drafts
func (h *CommunicationsHandler) HandleCreateDraft(w http.ResponseWriter, r *http.Request) {
	idStr := chi.URLParam(r, "id")
	accountID, err := strconv.ParseInt(idStr, 10, 64)
	if err != nil || accountID <= 0 {
		utils.Error(w, http.StatusBadRequest, "Invalid account ID", "INVALID_INPUT")
		return
	}

	var req domain.DraftRequest
	if err := json.NewDecoder(r.Body).Decode(&req); err != nil {
		utils.Error(w, http.StatusBadRequest, "Invalid draft payload", "INVALID_INPUT")
		return
	}

	draft, err := h.svc.CreateDraft(r.Context(), accountID, req)
	if err != nil {
		h.handleError(w, err)
		return
	}

	utils.Success(w, http.StatusCreated, "Draft created successfully", draft)
}

// HandleGetDraft retrieves a specific draft message.
// GET /api/v1/communications/accounts/{id}/drafts/{draftId}
func (h *CommunicationsHandler) HandleGetDraft(w http.ResponseWriter, r *http.Request) {
	idStr := chi.URLParam(r, "id")
	accountID, err := strconv.ParseInt(idStr, 10, 64)
	if err != nil || accountID <= 0 {
		utils.Error(w, http.StatusBadRequest, "Invalid account ID", "INVALID_INPUT")
		return
	}

	draftStr := chi.URLParam(r, "draftId")
	draftID, err := strconv.ParseInt(draftStr, 10, 64)
	if err != nil || draftID <= 0 {
		utils.Error(w, http.StatusBadRequest, "Invalid draft ID", "INVALID_INPUT")
		return
	}

	draft, err := h.svc.GetDraft(r.Context(), accountID, draftID)
	if err != nil {
		h.handleError(w, err)
		return
	}

	utils.Success(w, http.StatusOK, "Draft retrieved successfully", draft)
}

// HandleUpdateDraft modifies an existing draft message.
// PUT /api/v1/communications/accounts/{id}/drafts/{draftId}
func (h *CommunicationsHandler) HandleUpdateDraft(w http.ResponseWriter, r *http.Request) {
	idStr := chi.URLParam(r, "id")
	accountID, err := strconv.ParseInt(idStr, 10, 64)
	if err != nil || accountID <= 0 {
		utils.Error(w, http.StatusBadRequest, "Invalid account ID", "INVALID_INPUT")
		return
	}

	draftStr := chi.URLParam(r, "draftId")
	draftID, err := strconv.ParseInt(draftStr, 10, 64)
	if err != nil || draftID <= 0 {
		utils.Error(w, http.StatusBadRequest, "Invalid draft ID", "INVALID_INPUT")
		return
	}

	var req domain.DraftRequest
	if err := json.NewDecoder(r.Body).Decode(&req); err != nil {
		utils.Error(w, http.StatusBadRequest, "Invalid draft payload", "INVALID_INPUT")
		return
	}

	updated, err := h.svc.UpdateDraft(r.Context(), accountID, draftID, req)
	if err != nil {
		h.handleError(w, err)
		return
	}

	utils.Success(w, http.StatusOK, "Draft updated successfully", updated)
}

// HandleDeleteDraft removes a draft message from the provider and database.
// DELETE /api/v1/communications/accounts/{id}/drafts/{draftId}
func (h *CommunicationsHandler) HandleDeleteDraft(w http.ResponseWriter, r *http.Request) {
	idStr := chi.URLParam(r, "id")
	accountID, err := strconv.ParseInt(idStr, 10, 64)
	if err != nil || accountID <= 0 {
		utils.Error(w, http.StatusBadRequest, "Invalid account ID", "INVALID_INPUT")
		return
	}

	draftStr := chi.URLParam(r, "draftId")
	draftID, err := strconv.ParseInt(draftStr, 10, 64)
	if err != nil || draftID <= 0 {
		utils.Error(w, http.StatusBadRequest, "Invalid draft ID", "INVALID_INPUT")
		return
	}

	if err := h.svc.DeleteDraft(r.Context(), accountID, draftID); err != nil {
		h.handleError(w, err)
		return
	}

	utils.Success(w, http.StatusOK, "Draft deleted successfully", nil)
}

// HandleSendDraft sends an existing draft message.
// POST /api/v1/communications/accounts/{id}/drafts/{draftId}/send
func (h *CommunicationsHandler) HandleSendDraft(w http.ResponseWriter, r *http.Request) {
	idStr := chi.URLParam(r, "id")
	accountID, err := strconv.ParseInt(idStr, 10, 64)
	if err != nil || accountID <= 0 {
		utils.Error(w, http.StatusBadRequest, "Invalid account ID", "INVALID_INPUT")
		return
	}

	draftStr := chi.URLParam(r, "draftId")
	draftID, err := strconv.ParseInt(draftStr, 10, 64)
	if err != nil || draftID <= 0 {
		utils.Error(w, http.StatusBadRequest, "Invalid draft ID", "INVALID_INPUT")
		return
	}

	idempotencyKey := r.Header.Get("Idempotency-Key")
	if idempotencyKey == "" {
		idempotencyKey = r.Header.Get("X-Idempotency-Key")
	}

	op, err := h.svc.SendDraft(r.Context(), accountID, draftID, idempotencyKey)
	if err != nil {
		h.handleError(w, err)
		return
	}

	utils.Success(w, http.StatusAccepted, "Draft sent successfully", op)
}

// HandleAddDraftAttachment uploads an attachment to an existing draft.
// POST /api/v1/communications/accounts/{id}/drafts/{draftId}/attachments
func (h *CommunicationsHandler) HandleAddDraftAttachment(w http.ResponseWriter, r *http.Request) {
	idStr := chi.URLParam(r, "id")
	accountID, err := strconv.ParseInt(idStr, 10, 64)
	if err != nil || accountID <= 0 {
		utils.Error(w, http.StatusBadRequest, "Invalid account ID", "INVALID_INPUT")
		return
	}

	draftStr := chi.URLParam(r, "draftId")
	draftID, err := strconv.ParseInt(draftStr, 10, 64)
	if err != nil || draftID <= 0 {
		utils.Error(w, http.StatusBadRequest, "Invalid draft ID", "INVALID_INPUT")
		return
	}

	var attInput domain.AttachmentInput

	if strings.HasPrefix(r.Header.Get("Content-Type"), "multipart/form-data") {
		// Parse multipart form up to 30MB
		if err := r.ParseMultipartForm(30 * 1024 * 1024); err != nil {
			utils.Error(w, http.StatusBadRequest, "Failed to parse multipart attachment", "INVALID_INPUT")
			return
		}
		file, header, err := r.FormFile("file")
		if err != nil {
			utils.Error(w, http.StatusBadRequest, "Missing file part in multipart upload", "INVALID_INPUT")
			return
		}
		defer file.Close()

		fileBytes, err := io.ReadAll(file)
		if err != nil {
			utils.Error(w, http.StatusBadRequest, "Failed to read uploaded file", "INVALID_INPUT")
			return
		}

		attInput = domain.AttachmentInput{
			FileName:      header.Filename,
			ContentType:   header.Header.Get("Content-Type"),
			ContentBase64: base64.StdEncoding.EncodeToString(fileBytes),
			SizeBytes:     int64(len(fileBytes)),
		}
	} else {
		if err := json.NewDecoder(r.Body).Decode(&attInput); err != nil {
			utils.Error(w, http.StatusBadRequest, "Invalid attachment JSON payload", "INVALID_INPUT")
			return
		}
	}

	createdAtt, err := h.svc.AddDraftAttachment(r.Context(), accountID, draftID, attInput)
	if err != nil {
		h.handleError(w, err)
		return
	}

	utils.Success(w, http.StatusCreated, "Attachment uploaded successfully", createdAtt)
}

// HandleDeleteDraftAttachment removes an attachment from a draft.
// DELETE /api/v1/communications/accounts/{id}/drafts/{draftId}/attachments/{attachmentId}
func (h *CommunicationsHandler) HandleDeleteDraftAttachment(w http.ResponseWriter, r *http.Request) {
	idStr := chi.URLParam(r, "id")
	accountID, err := strconv.ParseInt(idStr, 10, 64)
	if err != nil || accountID <= 0 {
		utils.Error(w, http.StatusBadRequest, "Invalid account ID", "INVALID_INPUT")
		return
	}

	draftStr := chi.URLParam(r, "draftId")
	draftID, err := strconv.ParseInt(draftStr, 10, 64)
	if err != nil || draftID <= 0 {
		utils.Error(w, http.StatusBadRequest, "Invalid draft ID", "INVALID_INPUT")
		return
	}

	attStr := chi.URLParam(r, "attachmentId")
	attID, err := strconv.ParseInt(attStr, 10, 64)
	if err != nil || attID <= 0 {
		utils.Error(w, http.StatusBadRequest, "Invalid attachment ID", "INVALID_INPUT")
		return
	}

	if err := h.svc.DeleteDraftAttachment(r.Context(), accountID, draftID, attID); err != nil {
		h.handleError(w, err)
		return
	}

	utils.Success(w, http.StatusOK, "Attachment deleted successfully", nil)
}

// HandleReply creates a draft reply to a message.
// POST /api/v1/communications/accounts/{id}/messages/{messageId}/reply
func (h *CommunicationsHandler) HandleReply(w http.ResponseWriter, r *http.Request) {
	idStr := chi.URLParam(r, "id")
	accountID, err := strconv.ParseInt(idStr, 10, 64)
	if err != nil || accountID <= 0 {
		utils.Error(w, http.StatusBadRequest, "Invalid account ID", "INVALID_INPUT")
		return
	}

	msgStr := chi.URLParam(r, "messageId")
	msgID, err := strconv.ParseInt(msgStr, 10, 64)
	if err != nil || msgID <= 0 {
		utils.Error(w, http.StatusBadRequest, "Invalid message ID", "INVALID_INPUT")
		return
	}

	var req domain.ReplyRequest
	if err := json.NewDecoder(r.Body).Decode(&req); err != nil {
		utils.Error(w, http.StatusBadRequest, "Invalid reply payload", "INVALID_INPUT")
		return
	}

	draft, err := h.svc.ReplyToMessage(r.Context(), accountID, msgID, req, false)
	if err != nil {
		h.handleError(w, err)
		return
	}

	utils.Success(w, http.StatusCreated, "Reply draft created successfully", draft)
}

// HandleReplyAll creates a draft reply-all referencing all previous participants.
// POST /api/v1/communications/accounts/{id}/messages/{messageId}/reply-all
func (h *CommunicationsHandler) HandleReplyAll(w http.ResponseWriter, r *http.Request) {
	idStr := chi.URLParam(r, "id")
	accountID, err := strconv.ParseInt(idStr, 10, 64)
	if err != nil || accountID <= 0 {
		utils.Error(w, http.StatusBadRequest, "Invalid account ID", "INVALID_INPUT")
		return
	}

	msgStr := chi.URLParam(r, "messageId")
	msgID, err := strconv.ParseInt(msgStr, 10, 64)
	if err != nil || msgID <= 0 {
		utils.Error(w, http.StatusBadRequest, "Invalid message ID", "INVALID_INPUT")
		return
	}

	var req domain.ReplyRequest
	if err := json.NewDecoder(r.Body).Decode(&req); err != nil {
		utils.Error(w, http.StatusBadRequest, "Invalid reply-all payload", "INVALID_INPUT")
		return
	}

	draft, err := h.svc.ReplyToMessage(r.Context(), accountID, msgID, req, true)
	if err != nil {
		h.handleError(w, err)
		return
	}

	utils.Success(w, http.StatusCreated, "Reply-all draft created successfully", draft)
}

// HandleForward creates a forward draft containing original thread context and attachments.
// POST /api/v1/communications/accounts/{id}/messages/{messageId}/forward
func (h *CommunicationsHandler) HandleForward(w http.ResponseWriter, r *http.Request) {
	idStr := chi.URLParam(r, "id")
	accountID, err := strconv.ParseInt(idStr, 10, 64)
	if err != nil || accountID <= 0 {
		utils.Error(w, http.StatusBadRequest, "Invalid account ID", "INVALID_INPUT")
		return
	}

	msgStr := chi.URLParam(r, "messageId")
	msgID, err := strconv.ParseInt(msgStr, 10, 64)
	if err != nil || msgID <= 0 {
		utils.Error(w, http.StatusBadRequest, "Invalid message ID", "INVALID_INPUT")
		return
	}

	var req domain.ForwardRequest
	if err := json.NewDecoder(r.Body).Decode(&req); err != nil {
		utils.Error(w, http.StatusBadRequest, "Invalid forward payload", "INVALID_INPUT")
		return
	}

	draft, err := h.svc.ForwardMessage(r.Context(), accountID, msgID, req)
	if err != nil {
		h.handleError(w, err)
		return
	}

	utils.Success(w, http.StatusCreated, "Forward draft created successfully", draft)
}

// HandleGetOutboundOperation returns the processing status of an outbound operation.
// GET /api/v1/communications/accounts/{id}/operations/{idempotencyKey}
func (h *CommunicationsHandler) HandleGetOutboundOperation(w http.ResponseWriter, r *http.Request) {
	idStr := chi.URLParam(r, "id")
	accountID, err := strconv.ParseInt(idStr, 10, 64)
	if err != nil || accountID <= 0 {
		utils.Error(w, http.StatusBadRequest, "Invalid account ID", "INVALID_INPUT")
		return
	}

	idempotencyKey := chi.URLParam(r, "idempotencyKey")
	if idempotencyKey == "" {
		utils.Error(w, http.StatusBadRequest, "Missing idempotency key", "INVALID_INPUT")
		return
	}

	op, err := h.svc.GetOutboundOperation(r.Context(), accountID, idempotencyKey)
	if err != nil {
		h.handleError(w, err)
		return
	}

	utils.Success(w, http.StatusOK, "Outbound operation status retrieved", op)
}

// HandleDownloadAttachment streams the file content of an authorized attachment.
// GET /api/v1/communications/accounts/{id}/attachments/{attachmentId}/download
func (h *CommunicationsHandler) HandleDownloadAttachment(w http.ResponseWriter, r *http.Request) {
	idStr := chi.URLParam(r, "id")
	accountID, err := strconv.ParseInt(idStr, 10, 64)
	if err != nil || accountID <= 0 {
		utils.Error(w, http.StatusBadRequest, "Invalid account ID", "INVALID_INPUT")
		return
	}

	attStr := chi.URLParam(r, "attachmentId")
	attID, err := strconv.ParseInt(attStr, 10, 64)
	if err != nil || attID <= 0 {
		utils.Error(w, http.StatusBadRequest, "Invalid attachment ID", "INVALID_INPUT")
		return
	}

	att, reader, size, streamErr := h.svc.DownloadAttachmentStream(r.Context(), accountID, attID)
	if streamErr == nil && reader != nil {
		defer reader.Close()
		w.Header().Set("Content-Type", att.ContentType)
		w.Header().Set("Content-Disposition", fmt.Sprintf("attachment; filename=%q", att.FileName))
		if size > 0 {
			w.Header().Set("Content-Length", strconv.FormatInt(size, 10))
		}
		w.WriteHeader(http.StatusOK)
		_, _ = io.Copy(w, reader)
		return
	}

	att, data, err := h.svc.DownloadAttachment(r.Context(), accountID, attID)
	if err != nil {
		h.handleError(w, err)
		return
	}

	if att.ContentType == "" {
		att.ContentType = "application/octet-stream"
	}
	// A file from a customer's email is never shown as a page on our domain.
	w.Header().Set("X-Content-Type-Options", "nosniff")
	w.Header().Set("Content-Type", att.ContentType)
	w.Header().Set("Content-Disposition", fmt.Sprintf("attachment; filename=%q", att.FileName))
	w.Header().Set("Content-Length", strconv.Itoa(len(data)))
	w.WriteHeader(http.StatusOK)
	_, _ = w.Write(data)
}

// -----------------------------------------------------------------------------
// OAuth Handlers (Task 4)
// -----------------------------------------------------------------------------

// HandleGetOAuthStatus checks whether a provider's credentials are configured on the server.
// GET /api/v1/communications/oauth/{provider}/config
func (h *CommunicationsHandler) HandleGetOAuthStatus(w http.ResponseWriter, r *http.Request) {
	providerParam := chi.URLParam(r, "provider")
	status := h.svc.GetOAuthStatus(providerParam)
	utils.Success(w, http.StatusOK, "OAuth configuration status retrieved", status)
}

// HandleInitiateOAuth initiates authorization code flow with PKCE, returning the auth URL.
// GET /api/v1/communications/oauth/{provider}/authorize
func (h *CommunicationsHandler) HandleInitiateOAuth(w http.ResponseWriter, r *http.Request) {
	providerParam := chi.URLParam(r, "provider")
	accessLevel := r.URL.Query().Get("access_level")
	rolesParam := r.URL.Query().Get("allowed_roles")
	var roles []string
	if rolesParam != "" {
		for _, part := range strings.Split(rolesParam, ",") {
			trimmed := strings.TrimSpace(part)
			if trimmed != "" {
				roles = append(roles, trimmed)
			}
		}
	}

	authURL, err := h.svc.InitiateOAuth(r.Context(), providerParam, accessLevel, roles)
	if err != nil {
		h.handleError(w, err)
		return
	}

	utils.Success(w, http.StatusOK, "OAuth authorization URL generated successfully", map[string]string{
		"auth_url": authURL,
	})
}

// HandleCompleteOAuthJSON handles programmatic token exchange via POST request.
// POST /api/v1/communications/oauth/{provider}/callback
func (h *CommunicationsHandler) HandleCompleteOAuthJSON(w http.ResponseWriter, r *http.Request) {
	providerParam := chi.URLParam(r, "provider")

	var req struct {
		Code  string `json:"code"`
		State string `json:"state"`
	}
	if err := json.NewDecoder(r.Body).Decode(&req); err != nil || req.Code == "" || req.State == "" {
		utils.Error(w, http.StatusBadRequest, "Missing authorization code or state token", "INVALID_INPUT")
		return
	}

	account, err := h.svc.CompleteOAuth(r.Context(), providerParam, req.Code, req.State)
	if err != nil {
		h.handleError(w, err)
		return
	}

	utils.Success(w, http.StatusOK, "Mailbox connected successfully", account)
}

// HandleCompleteOAuthRedirect handles browser redirect callbacks from Microsoft Entra ID.
// GET /api/v1/communications/oauth/{provider}/callback
func (h *CommunicationsHandler) HandleCompleteOAuthRedirect(w http.ResponseWriter, r *http.Request) {
	providerParam := chi.URLParam(r, "provider")
	frontendURL := os.Getenv("FRONTEND_URL")
	if frontendURL == "" {
		frontendURL = "http://localhost:5173"
	}
	frontendURL = strings.TrimRight(frontendURL, "/")

	// Check if Microsoft Entra returned an error parameter
	if errParam := r.URL.Query().Get("error"); errParam != "" {
		errDesc := r.URL.Query().Get("error_description")
		if errDesc == "" {
			errDesc = errParam
		}
		redirectURL := fmt.Sprintf("%s/dashboard/communications/accounts?connection=error&message=%s", frontendURL, url.QueryEscape(errDesc))
		http.Redirect(w, r, redirectURL, http.StatusTemporaryRedirect)
		return
	}

	code := r.URL.Query().Get("code")
	state := r.URL.Query().Get("state")
	if code == "" || state == "" {
		redirectURL := fmt.Sprintf("%s/dashboard/communications/accounts?connection=error&message=%s", frontendURL, url.QueryEscape("Missing authorization code or state from provider redirect"))
		http.Redirect(w, r, redirectURL, http.StatusTemporaryRedirect)
		return
	}

	account, err := h.svc.CompleteOAuth(r.Context(), providerParam, code, state)
	if err != nil {
		log.Printf("[communications] completing %s sign-in failed: %v", providerParam, err)
		userMsg := "The mailbox could not be connected. Please try again."
		if errors.Is(err, domain.ErrMailboxNotTeamMember) {
			userMsg = mailboxNotMemberMsg
		}
		redirectURL := fmt.Sprintf("%s/dashboard/communications/accounts?connection=error&message=%s", frontendURL, url.QueryEscape(userMsg))
		http.Redirect(w, r, redirectURL, http.StatusTemporaryRedirect)
		return
	}

	redirectURL := fmt.Sprintf("%s/dashboard/communications/accounts?connection=success&email=%s", frontendURL, url.QueryEscape(account.EmailAddress))
	http.Redirect(w, r, redirectURL, http.StatusTemporaryRedirect)
}

// -----------------------------------------------------------------------------
// AI RFQ Intelligence & Insights Handlers (Task 10)
// -----------------------------------------------------------------------------

// HandleGetThreadInsights returns AI classification and RFQ insights for a conversation thread.
// GET /api/v1/communications/threads/{threadId}/insights
func (h *CommunicationsHandler) HandleGetThreadInsights(w http.ResponseWriter, r *http.Request) {
	userCtx, ok := middleware.GetUserContext(r.Context())
	if !ok || userCtx.OrgID <= 0 {
		utils.Error(w, http.StatusUnauthorized, "Authentication required", "UNAUTHORIZED")
		return
	}
	threadIDStr := chi.URLParam(r, "threadId")
	threadID, err := strconv.ParseInt(threadIDStr, 10, 64)
	if err != nil || threadID <= 0 {
		utils.Error(w, http.StatusBadRequest, "Invalid thread ID", "INVALID_INPUT")
		return
	}

	if h.aiTriage == nil {
		utils.Success(w, http.StatusOK, "AI insights retrieved", []domain.AIInsight{})
		return
	}

	insights, err := h.aiTriage.GetThreadInsights(r.Context(), userCtx.OrgID, threadID)
	if err != nil {
		h.handleError(w, err)
		return
	}
	if insights == nil {
		insights = []domain.AIInsight{}
	}
	utils.Success(w, http.StatusOK, "AI insights retrieved", insights)
}

// HandleTriageThread forces on-demand AI triage and RFQ extraction for a conversation thread.
// POST /api/v1/communications/threads/{threadId}/triage
func (h *CommunicationsHandler) HandleTriageThread(w http.ResponseWriter, r *http.Request) {
	userCtx, ok := middleware.GetUserContext(r.Context())
	if !ok || userCtx.OrgID <= 0 {
		utils.Error(w, http.StatusUnauthorized, "Authentication required", "UNAUTHORIZED")
		return
	}
	threadIDStr := chi.URLParam(r, "threadId")
	threadID, err := strconv.ParseInt(threadIDStr, 10, 64)
	if err != nil || threadID <= 0 {
		utils.Error(w, http.StatusBadRequest, "Invalid thread ID", "INVALID_INPUT")
		return
	}

	if h.aiTriage == nil {
		utils.Error(w, http.StatusServiceUnavailable, "AI Triage service is not configured", "AI_NOT_CONFIGURED")
		return
	}

	insight, err := h.aiTriage.ProcessThread(r.Context(), userCtx.OrgID, threadID)
	if err != nil {
		h.handleError(w, err)
		return
	}
	utils.Success(w, http.StatusOK, "Thread triaged successfully", insight)
}

// HandleGenerateClarificationDraft retrieves a suggested customer clarification email draft.
// POST /api/v1/communications/insights/{id}/generate-clarification
func (h *CommunicationsHandler) HandleGenerateClarificationDraft(w http.ResponseWriter, r *http.Request) {
	userCtx, ok := middleware.GetUserContext(r.Context())
	if !ok || userCtx.OrgID <= 0 {
		utils.Error(w, http.StatusUnauthorized, "Authentication required", "UNAUTHORIZED")
		return
	}
	idStr := chi.URLParam(r, "id")
	insightID, err := strconv.ParseInt(idStr, 10, 64)
	if err != nil || insightID <= 0 {
		utils.Error(w, http.StatusBadRequest, "Invalid insight ID", "INVALID_INPUT")
		return
	}

	if h.aiTriage == nil {
		utils.Error(w, http.StatusServiceUnavailable, "AI Triage service is not configured", "AI_NOT_CONFIGURED")
		return
	}

	draft, err := h.aiTriage.GenerateClarificationDraft(r.Context(), userCtx.OrgID, insightID)
	if err != nil {
		h.handleError(w, err)
		return
	}
	utils.Success(w, http.StatusOK, "Clarification draft generated", map[string]string{"draft_body": draft})
}

// HandleCreateRFQFromInsight creates a verified RFQ record from an AI insight after human operator review.
// POST /api/v1/communications/insights/{id}/create-rfq
func (h *CommunicationsHandler) HandleCreateRFQFromInsight(w http.ResponseWriter, r *http.Request) {
	userCtx, ok := middleware.GetUserContext(r.Context())
	if !ok || userCtx.OrgID <= 0 {
		utils.Error(w, http.StatusUnauthorized, "Authentication required", "UNAUTHORIZED")
		return
	}
	idStr := chi.URLParam(r, "id")
	insightID, err := strconv.ParseInt(idStr, 10, 64)
	if err != nil || insightID <= 0 {
		utils.Error(w, http.StatusBadRequest, "Invalid insight ID", "INVALID_INPUT")
		return
	}

	var req service.CreateRFQInput
	if err := json.NewDecoder(r.Body).Decode(&req); err != nil {
		utils.Error(w, http.StatusBadRequest, "Invalid JSON body", "INVALID_INPUT")
		return
	}

	if h.aiTriage == nil {
		utils.Error(w, http.StatusServiceUnavailable, "AI Triage service is not configured", "AI_NOT_CONFIGURED")
		return
	}

	result, err := h.aiTriage.CreateRFQFromInsight(r.Context(), userCtx.OrgID, userCtx.UserID, insightID, req)
	if err != nil {
		h.handleError(w, err)
		return
	}
	utils.Success(w, http.StatusCreated, "RFQ created from insight successfully", result)
}

// HandleGetEmailSettings retrieves organization-wide email and AI processing settings.
// GET /api/v1/communications/settings
func (h *CommunicationsHandler) HandleGetEmailSettings(w http.ResponseWriter, r *http.Request) {
	settings, err := h.svc.GetEmailSettings(r.Context())
	if err != nil {
		h.handleError(w, err)
		return
	}
	utils.Success(w, http.StatusOK, "Email settings retrieved successfully", settings)
}

// HandleUpdateEmailSettings updates organization-wide email and AI processing settings.
// PUT /api/v1/communications/settings
func (h *CommunicationsHandler) HandleUpdateEmailSettings(w http.ResponseWriter, r *http.Request) {
	var req domain.EmailSettings
	if err := json.NewDecoder(r.Body).Decode(&req); err != nil {
		utils.Error(w, http.StatusBadRequest, "Invalid JSON payload", "INVALID_INPUT")
		return
	}

	updated, err := h.svc.UpdateEmailSettings(r.Context(), req)
	if err != nil {
		h.handleError(w, err)
		return
	}
	utils.Success(w, http.StatusOK, "Email settings updated successfully", updated)
}

// HandleGetAIProcessingActivity returns aggregated email triage metrics.
// GET /api/v1/communications/settings/activity
func (h *CommunicationsHandler) HandleGetAIProcessingActivity(w http.ResponseWriter, r *http.Request) {
	activity, err := h.svc.GetAIProcessingActivity(r.Context())
	if err != nil {
		h.handleError(w, err)
		return
	}
	utils.Success(w, http.StatusOK, "AI processing activity retrieved successfully", activity)
}

// UpdateAccountConfigRequest models the update payload for mailbox configuration.
type UpdateAccountConfigRequest struct {
	DisplayName       string   `json:"display_name"`
	AccessLevel       string   `json:"access_level"`
	AllowedRoles      []string `json:"allowed_roles"`
	ProcessingEnabled *bool    `json:"processing_enabled"`
}

// HandleUpdateAccountConfiguration updates display name, access level, and processing toggle for a mailbox.
// PUT /api/v1/communications/accounts/{id}/configuration
func (h *CommunicationsHandler) HandleUpdateAccountConfiguration(w http.ResponseWriter, r *http.Request) {
	idStr := chi.URLParam(r, "id")
	accountID, err := strconv.ParseInt(idStr, 10, 64)
	if err != nil || accountID <= 0 {
		utils.Error(w, http.StatusBadRequest, "Invalid account ID", "INVALID_INPUT")
		return
	}

	var req UpdateAccountConfigRequest
	if err := json.NewDecoder(r.Body).Decode(&req); err != nil {
		utils.Error(w, http.StatusBadRequest, "Invalid JSON payload", "INVALID_INPUT")
		return
	}

	processingEnabled := true
	if req.ProcessingEnabled != nil {
		processingEnabled = *req.ProcessingEnabled
	}

	updated, err := h.svc.UpdateAccountConfiguration(r.Context(), accountID, req.DisplayName, req.AccessLevel, req.AllowedRoles, processingEnabled)
	if err != nil {
		h.handleError(w, err)
		return
	}
	utils.Success(w, http.StatusOK, "Mailbox configuration updated successfully", updated)
}

// HandleToggleAccountProcessing toggles AI classification on or off for a specific mailbox.
// POST /api/v1/communications/accounts/{id}/toggle-processing
func (h *CommunicationsHandler) HandleToggleAccountProcessing(w http.ResponseWriter, r *http.Request) {
	idStr := chi.URLParam(r, "id")
	accountID, err := strconv.ParseInt(idStr, 10, 64)
	if err != nil || accountID <= 0 {
		utils.Error(w, http.StatusBadRequest, "Invalid account ID", "INVALID_INPUT")
		return
	}

	newState, err := h.svc.ToggleAccountProcessing(r.Context(), accountID)
	if err != nil {
		h.handleError(w, err)
		return
	}
	utils.Success(w, http.StatusOK, "Mailbox processing state toggled successfully", map[string]interface{}{
		"account_id":         accountID,
		"processing_enabled": newState,
	})
}

// HandleGetThreadShipmentChanges retrieves all detected shipment parameter changes for a thread.
// GET /api/v1/communications/threads/{threadId}/shipment-changes
func (h *CommunicationsHandler) HandleGetThreadShipmentChanges(w http.ResponseWriter, r *http.Request) {
	threadStr := chi.URLParam(r, "threadId")
	threadID, err := strconv.ParseInt(threadStr, 10, 64)
	if err != nil || threadID <= 0 {
		utils.Error(w, http.StatusBadRequest, "Invalid thread ID", "INVALID_INPUT")
		return
	}

	changes, err := h.svc.GetThreadShipmentChanges(r.Context(), threadID)
	if err != nil {
		h.handleError(w, err)
		return
	}
	if changes == nil {
		changes = []domain.ShipmentChange{}
	}
	utils.Success(w, http.StatusOK, "Thread shipment changes retrieved successfully", changes)
}

// HandleGetRFQShipmentChanges retrieves all detected shipment parameter changes for an RFQ.
// GET /api/v1/communications/rfqs/{rfqId}/shipment-changes
func (h *CommunicationsHandler) HandleGetRFQShipmentChanges(w http.ResponseWriter, r *http.Request) {
	rfqStr := chi.URLParam(r, "rfqId")
	rfqID, err := strconv.ParseInt(rfqStr, 10, 64)
	if err != nil || rfqID <= 0 {
		utils.Error(w, http.StatusBadRequest, "Invalid RFQ ID", "INVALID_INPUT")
		return
	}

	changes, err := h.svc.GetRFQShipmentChanges(r.Context(), rfqID)
	if err != nil {
		h.handleError(w, err)
		return
	}
	if changes == nil {
		changes = []domain.ShipmentChange{}
	}
	utils.Success(w, http.StatusOK, "RFQ shipment changes retrieved successfully", changes)
}

// HandleApproveShipmentChange approves and applies a detected shipment change to the RFQ.
// POST /api/v1/communications/shipment-changes/{id}/approve
func (h *CommunicationsHandler) HandleApproveShipmentChange(w http.ResponseWriter, r *http.Request) {
	idStr := chi.URLParam(r, "id")
	changeID, err := strconv.ParseInt(idStr, 10, 64)
	if err != nil || changeID <= 0 {
		utils.Error(w, http.StatusBadRequest, "Invalid shipment change ID", "INVALID_INPUT")
		return
	}

	if err := h.svc.ApproveShipmentChange(r.Context(), changeID); err != nil {
		h.handleError(w, err)
		return
	}
	utils.Success(w, http.StatusOK, "Shipment change approved and applied to RFQ", map[string]interface{}{
		"id":     changeID,
		"status": domain.ShipmentChangeStatusApproved,
	})
}

// HandleRejectShipmentChange rejects a detected shipment change.
// POST /api/v1/communications/shipment-changes/{id}/reject
func (h *CommunicationsHandler) HandleRejectShipmentChange(w http.ResponseWriter, r *http.Request) {
	idStr := chi.URLParam(r, "id")
	changeID, err := strconv.ParseInt(idStr, 10, 64)
	if err != nil || changeID <= 0 {
		utils.Error(w, http.StatusBadRequest, "Invalid shipment change ID", "INVALID_INPUT")
		return
	}

	if err := h.svc.RejectShipmentChange(r.Context(), changeID); err != nil {
		h.handleError(w, err)
		return
	}
	utils.Success(w, http.StatusOK, "Shipment change rejected", map[string]interface{}{
		"id":     changeID,
		"status": domain.ShipmentChangeStatusRejected,
	})
}

// HandlePrepareQuotationDraft generates a structured customer quotation email draft from approved quotes.
// POST /api/v1/communications/rfqs/{rfqId}/prepare-quotation-draft
func (h *CommunicationsHandler) HandlePrepareQuotationDraft(w http.ResponseWriter, r *http.Request) {
	rfqIDStr := chi.URLParam(r, "rfqId")
	rfqID, err := strconv.ParseInt(rfqIDStr, 10, 64)
	if err != nil || rfqID <= 0 {
		utils.Error(w, http.StatusBadRequest, "Invalid RFQ ID", "INVALID_INPUT")
		return
	}

	var req domain.PrepareQuotationDraftRequest
	_ = json.NewDecoder(r.Body).Decode(&req)

	draftResp, err := h.svc.PrepareQuotationDraft(r.Context(), rfqID, req.QuoteID)
	if err != nil {
		h.handleError(w, err)
		return
	}

	utils.Success(w, http.StatusOK, "Quotation email draft prepared successfully", draftResp)
}

// HandleUpdateShipmentChange modifies the proposed value of a pending shipment change prior to approval.
// PUT /api/v1/communications/shipment-changes/{id}
func (h *CommunicationsHandler) HandleUpdateShipmentChange(w http.ResponseWriter, r *http.Request) {
	idStr := chi.URLParam(r, "id")
	changeID, err := strconv.ParseInt(idStr, 10, 64)
	if err != nil || changeID <= 0 {
		utils.Error(w, http.StatusBadRequest, "Invalid shipment change ID", "INVALID_INPUT")
		return
	}

	var req domain.UpdateShipmentChangeRequest
	if err := json.NewDecoder(r.Body).Decode(&req); err != nil || strings.TrimSpace(req.NewValue) == "" {
		utils.Error(w, http.StatusBadRequest, "new_value is required", "INVALID_INPUT")
		return
	}

	if err := h.svc.UpdateShipmentChangeValue(r.Context(), changeID, req.NewValue); err != nil {
		h.handleError(w, err)
		return
	}

	utils.Success(w, http.StatusOK, "Shipment change updated successfully", map[string]interface{}{
		"id":        changeID,
		"new_value": req.NewValue,
	})
}

// HandleBulkApproveShipmentChanges approves multiple pending shipment changes in batch.
// POST /api/v1/communications/shipment-changes/bulk-approve
func (h *CommunicationsHandler) HandleBulkApproveShipmentChanges(w http.ResponseWriter, r *http.Request) {
	var req domain.BulkApproveShipmentChangesRequest
	if err := json.NewDecoder(r.Body).Decode(&req); err != nil || len(req.ChangeIDs) == 0 {
		utils.Error(w, http.StatusBadRequest, "change_ids array is required", "INVALID_INPUT")
		return
	}

	approvedIDs, err := h.svc.BulkApproveShipmentChanges(r.Context(), req.ChangeIDs)
	if err != nil {
		h.handleError(w, err)
		return
	}

	utils.Success(w, http.StatusOK, "Shipment changes bulk-approved successfully", map[string]interface{}{
		"approved_count": len(approvedIDs),
		"approved_ids":   approvedIDs,
	})
}

// handleError maps domain and provider errors to appropriate HTTP responses.
const mailboxNotMemberMsg = "This mailbox is not a team member's email. Add the person under Team members first, or connect it as a shared mailbox while signed in as an admin."

func (h *CommunicationsHandler) handleError(w http.ResponseWriter, err error) {
	switch {
	case errors.Is(err, domain.ErrUnauthorized):
		utils.Error(w, http.StatusUnauthorized, "Authentication required", "UNAUTHORIZED")
	case errors.Is(err, domain.ErrForbidden):
		utils.Error(w, http.StatusForbidden, "Administrative privileges required", "FORBIDDEN")
	case errors.Is(err, domain.ErrForbiddenPrivateMailbox):
		utils.Error(w, http.StatusForbidden, "Access to private employee mailbox is forbidden", "FORBIDDEN_PRIVATE_MAILBOX")
	case errors.Is(err, domain.ErrForbiddenTeamMailbox):
		utils.Error(w, http.StatusForbidden, "Your role is not authorized for this team mailbox", "FORBIDDEN_TEAM_MAILBOX")
	case errors.Is(err, domain.ErrMailboxNotTeamMember):
		utils.Error(w, http.StatusForbidden, mailboxNotMemberMsg, "MAILBOX_NOT_TEAM_MEMBER")
	case errors.Is(err, domain.ErrAccountNotFound):
		utils.Error(w, http.StatusNotFound, "Email account not found", "ACCOUNT_NOT_FOUND")
	case errors.Is(err, domain.ErrLabelNotFound):
		utils.Error(w, http.StatusNotFound, "Label not found in this mailbox", "LABEL_NOT_FOUND")
	case errors.Is(err, domain.ErrInvalidLabel):
		utils.Error(w, http.StatusBadRequest, "Label names need 1 to 30 characters", "INVALID_INPUT")
	case errors.Is(err, domain.ErrFolderNotFound):
		utils.Error(w, http.StatusNotFound, "Folder not found", "FOLDER_NOT_FOUND")
	case errors.Is(err, domain.ErrThreadNotFound):
		utils.Error(w, http.StatusNotFound, "Conversation thread not found", "THREAD_NOT_FOUND")
	case errors.Is(err, domain.ErrShipmentChangeNotFound):
		utils.Error(w, http.StatusNotFound, "Shipment change not found", "SHIPMENT_CHANGE_NOT_FOUND")
	case errors.Is(err, domain.ErrInvalidAccountData):
		utils.Error(w, http.StatusBadRequest, "Invalid account configuration", "INVALID_INPUT")
	case errors.Is(err, domain.ErrMailboxNotSignedIn):
		utils.Error(w, http.StatusConflict, "This mailbox is not signed in. Reconnect it in Connected Accounts, then send again.", "MAILBOX_NOT_SIGNED_IN")
	case errors.Is(err, domain.ErrInvalidRecipient):
		utils.Error(w, http.StatusBadRequest, err.Error(), "INVALID_RECIPIENT")
	case errors.Is(err, domain.ErrEmptySubject), errors.Is(err, domain.ErrEmptyBody):
		utils.Error(w, http.StatusBadRequest, err.Error(), "EMPTY_MESSAGE")
	case errors.Is(err, domain.ErrDraftNotFound):
		utils.Error(w, http.StatusNotFound, "Draft not found", "DRAFT_NOT_FOUND")
	case errors.Is(err, domain.ErrAttachmentNotFound):
		utils.Error(w, http.StatusNotFound, "Attachment not found", "ATTACHMENT_NOT_FOUND")
	case errors.Is(err, domain.ErrAttachmentTooLarge):
		utils.Error(w, http.StatusBadRequest, "Attachment exceeds maximum size of 25MB", "ATTACHMENT_TOO_LARGE")
	case errors.Is(err, domain.ErrInvalidAttachmentType):
		utils.Error(w, http.StatusBadRequest, "Attachment file type is blocked for security reasons", "INVALID_ATTACHMENT_TYPE")
	case errors.Is(err, domain.ErrIdempotencyConflict):
		utils.Error(w, http.StatusConflict, err.Error(), "IDEMPOTENCY_CONFLICT")
	case errors.Is(err, domain.ErrProviderSendFailed):
		log.Printf("[communications] provider send failed: %v", err)
		utils.Error(w, http.StatusBadGateway, "Your mail provider did not accept the email. Please try again.", "PROVIDER_SEND_FAILED")
	case errors.Is(err, domain.ErrCRMRecordNotFound):
		utils.Error(w, http.StatusNotFound, "CRM record not found in your organization", "CRM_RECORD_NOT_FOUND")
	case errors.Is(err, domain.ErrDuplicateAssociation):
		utils.Error(w, http.StatusConflict, "Conversation is already associated with this CRM record", "DUPLICATE_ASSOCIATION")
	case errors.Is(err, domain.ErrInvalidCRMEntityType):
		utils.Error(w, http.StatusBadRequest, "Invalid CRM entity type (must be LEAD, CUSTOMER, or RFQ)", "INVALID_ENTITY_TYPE")
	case errors.Is(err, provider.ErrProviderNotConfigured):
		utils.Error(w, http.StatusServiceUnavailable, "This mail provider isn't available for your workspace yet.", "PROVIDER_NOT_CONFIGURED")
	case errors.Is(err, provider.ErrProviderNotFound):
		utils.Error(w, http.StatusBadRequest, "Unsupported or unregistered communications provider", "PROVIDER_NOT_FOUND")
	case errors.Is(err, graph.ErrStateExpired):
		utils.Error(w, http.StatusBadRequest, "The sign-in took too long. Please connect the mailbox again.", "OAUTH_STATE_EXPIRED")
	case errors.Is(err, graph.ErrStateNotFound):
		utils.Error(w, http.StatusBadRequest, "This sign-in link has already been used or is not valid. Please connect the mailbox again.", "OAUTH_STATE_INVALID")
	default:
		// Internal details (SQL, provider replies) stay in the log.
		log.Printf("[communications] internal error: %v", err)
		utils.Error(w, http.StatusInternalServerError, "Something went wrong. Please try again.", "INTERNAL_SERVER_ERROR")
	}
}

// HandleGetOperationalAnalytics returns holistic operational, queue, and error metrics.
// GET /api/v1/communications/analytics/overview
func (h *CommunicationsHandler) HandleGetOperationalAnalytics(w http.ResponseWriter, r *http.Request) {
	analytics, err := h.svc.GetOperationalAnalytics(r.Context())
	if err != nil {
		h.handleError(w, err)
		return
	}
	utils.Success(w, http.StatusOK, "Operational analytics retrieved", analytics)
}

// HandleListWebhookEvents returns recent sync and webhook events.
// GET /api/v1/communications/analytics/events
func (h *CommunicationsHandler) HandleListWebhookEvents(w http.ResponseWriter, r *http.Request) {
	limitStr := r.URL.Query().Get("limit")
	limit := 50
	if limitStr != "" {
		if l, err := strconv.Atoi(limitStr); err == nil && l > 0 {
			limit = l
		}
	}
	events, err := h.svc.ListRecentWebhookEvents(r.Context(), limit)
	if err != nil {
		h.handleError(w, err)
		return
	}
	if events == nil {
		events = []domain.WebhookEventSummary{}
	}
	utils.Success(w, http.StatusOK, "Recent webhook events retrieved", events)
}

// HandleListOutboundOperations returns recent outbound dispatch events.
// GET /api/v1/communications/analytics/outbound
func (h *CommunicationsHandler) HandleListOutboundOperations(w http.ResponseWriter, r *http.Request) {
	limitStr := r.URL.Query().Get("limit")
	limit := 50
	if limitStr != "" {
		if l, err := strconv.Atoi(limitStr); err == nil && l > 0 {
			limit = l
		}
	}
	ops, err := h.svc.ListRecentOutboundOperations(r.Context(), limit)
	if err != nil {
		h.handleError(w, err)
		return
	}
	if ops == nil {
		ops = []domain.OutboundOperationSummary{}
	}
	utils.Success(w, http.StatusOK, "Recent outbound operations retrieved", ops)
}
