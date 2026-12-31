package domain

import (
	"encoding/json"
	"net/mail"
	"path/filepath"
	"strings"
	"time"
)

// AccessLevel constants
const (
	AccessLevelPrivate      = "PRIVATE"
	AccessLevelSharedTeam   = "SHARED_TEAM"
	AccessLevelOrganization = "ORGANIZATION"
)

// Provider constants
const (
	ProviderOutlook = "OUTLOOK"
	ProviderGmail   = "GMAIL"
)

// AccountStatus constants
const (
	AccountStatusConnected    = "CONNECTED"
	AccountStatusSyncing      = "SYNCING"
	AccountStatusError        = "ERROR"
	AccountStatusDisconnected = "DISCONNECTED"
)

// FolderType constants
const (
	FolderTypeInbox   = "INBOX"
	FolderTypeSent    = "SENT"
	FolderTypeDrafts  = "DRAFTS"
	FolderTypeArchive = "ARCHIVE"
	FolderTypeTrash   = "TRASH"
	FolderTypeCustom  = "CUSTOM"
)

// AssociationType constants
const (
	AssocTypeManual = "MANUAL_LINK"
	AssocTypeAuto   = "AUTOMATIC_MATCH"
	AssocTypeAI     = "AI_CLASSIFIED"
)

// Outbound Operation Type constants
const (
	OpTypeSendNew   = "SEND_NEW"
	OpTypeSendDraft = "SEND_DRAFT"
	OpTypeReply     = "REPLY"
	OpTypeReplyAll  = "REPLY_ALL"
	OpTypeForward   = "FORWARD"

	OpStatusPending    = "PENDING"
	OpStatusProcessing = "PROCESSING"
	OpStatusSucceeded  = "SUCCEEDED"
	OpStatusFailed     = "FAILED"
)

// EmailAddressPair represents an email contact with an optional display name.
type EmailAddressPair struct {
	Name  string `json:"name"`
	Email string `json:"email"`
}

// AttachmentInput represents an outbound attachment uploaded with a message or draft.
type AttachmentInput struct {
	FileName      string  `json:"file_name"`
	ContentType   string  `json:"content_type"`
	ContentBase64 string  `json:"content_base64"`
	SizeBytes     int64   `json:"size_bytes"`
	IsInline      bool    `json:"is_inline"`
	ContentID     *string `json:"content_id,omitempty"`
}

// SendEmailRequest contains the payload for sending a new email or sending a draft.
type SendEmailRequest struct {
	ToRecipients  []EmailAddressPair `json:"to_recipients"`
	CCRecipients  []EmailAddressPair `json:"cc_recipients,omitempty"`
	BCCRecipients []EmailAddressPair `json:"bcc_recipients,omitempty"`
	Subject       string             `json:"subject"`
	BodyText      string             `json:"body_text,omitempty"`
	BodyHTML      string             `json:"body_html,omitempty"`
	Attachments   []AttachmentInput  `json:"attachments,omitempty"`
}

// DraftRequest contains fields to save or update an email draft.
type DraftRequest struct {
	ToRecipients  []EmailAddressPair `json:"to_recipients,omitempty"`
	CCRecipients  []EmailAddressPair `json:"cc_recipients,omitempty"`
	BCCRecipients []EmailAddressPair `json:"bcc_recipients,omitempty"`
	Subject       string             `json:"subject,omitempty"`
	BodyText      string             `json:"body_text,omitempty"`
	BodyHTML      string             `json:"body_html,omitempty"`
}

// ReplyRequest contains input for replying to an existing email thread.
type ReplyRequest struct {
	Comment      string             `json:"comment"`
	BodyHTML     string             `json:"body_html,omitempty"`
	ToRecipients []EmailAddressPair `json:"to_recipients,omitempty"`
	CCRecipients []EmailAddressPair `json:"cc_recipients,omitempty"`
	Attachments  []AttachmentInput  `json:"attachments,omitempty"`
}

// ForwardRequest contains input for forwarding an email to new recipients.
type ForwardRequest struct {
	Comment      string             `json:"comment"`
	BodyHTML     string             `json:"body_html,omitempty"`
	ToRecipients []EmailAddressPair `json:"to_recipients"`
	CCRecipients []EmailAddressPair `json:"cc_recipients,omitempty"`
	Attachments  []AttachmentInput  `json:"attachments,omitempty"`
}

// EmailOutboundOperation tracks outbound email lifecycle and idempotency.
type EmailOutboundOperation struct {
	ID                int64     `db:"id" json:"id"`
	OrgID             int64     `db:"org_id" json:"org_id"`
	AccountID         int64     `db:"account_id" json:"account_id"`
	UserID            int64     `db:"user_id" json:"user_id"`
	IdempotencyKey    string    `db:"idempotency_key" json:"idempotency_key"`
	OperationType     string    `db:"operation_type" json:"operation_type"`
	Status            string    `db:"status" json:"status"`
	TargetDraftID     *int64    `db:"target_draft_id" json:"target_draft_id,omitempty"`
	ProviderDraftID   *string   `db:"provider_draft_id" json:"provider_draft_id,omitempty"`
	ProviderMessageID *string   `db:"provider_message_id" json:"provider_message_id,omitempty"`
	ErrorMessage      *string   `db:"error_message" json:"error_message,omitempty"`
	PayloadHash       *string   `db:"payload_hash" json:"payload_hash,omitempty"`
	CreatedAt         time.Time `db:"created_at" json:"created_at"`
	UpdatedAt         time.Time `db:"updated_at" json:"updated_at"`
}

// EmailAccount represents a connected provider mailbox in LogisticsHQ.
type EmailAccount struct {
	ID                    int64      `db:"id" json:"id"`
	OrgID                 int64      `db:"org_id" json:"org_id"`
	UserID                int64      `db:"user_id" json:"user_id"`
	Provider              string     `db:"provider" json:"provider"` // OUTLOOK, GMAIL
	EmailAddress          string     `db:"email_address" json:"email_address"`
	DisplayName           string     `db:"display_name" json:"display_name"`
	AccessLevel           string     `db:"access_level" json:"access_level"` // PRIVATE, SHARED_TEAM, ORGANIZATION
	AllowedRoles          JSONRoles  `db:"allowed_roles" json:"allowed_roles"`
	Status                string     `db:"status" json:"status"` // CONNECTED, SYNCING, ERROR, DISCONNECTED
	IsPrimary             bool       `db:"is_primary" json:"is_primary"`
	ProcessingEnabled     bool       `db:"processing_enabled" json:"processing_enabled"`
	AccessTokenEncrypted  *string    `db:"access_token_encrypted" json:"-"`
	RefreshTokenEncrypted *string    `db:"refresh_token_encrypted" json:"-"`
	TokenExpiresAt        *time.Time `db:"token_expires_at" json:"token_expires_at,omitempty"`
	OAuthScopes           *string    `db:"oauth_scopes" json:"-"`
	ProviderAccountID     string     `db:"provider_account_id" json:"provider_account_id"`
	LastSyncedAt          *time.Time `db:"last_synced_at" json:"last_synced_at,omitempty"`
	LastSyncError         *string    `db:"last_sync_error" json:"last_sync_error,omitempty"`
	LastSyncAttemptAt     *time.Time `db:"last_sync_attempt_at" json:"last_sync_attempt_at,omitempty"`
	SyncRetryCount        int        `db:"sync_retry_count" json:"sync_retry_count"`
	CreatedAt             time.Time  `db:"created_at" json:"created_at"`
	UpdatedAt             time.Time  `db:"updated_at" json:"updated_at"`
}

// JSONRoles wraps []string for database JSON serialization.
type JSONRoles []string

func (r *JSONRoles) Scan(val interface{}) error {
	if val == nil {
		*r = []string{}
		return nil
	}
	switch v := val.(type) {
	case []byte:
		return json.Unmarshal(v, r)
	case string:
		return json.Unmarshal([]byte(v), r)
	default:
		*r = []string{}
		return nil
	}
}

// EmailAccountSummary is the public representation of an EmailAccount, omitting credentials.
type EmailAccountSummary struct {
	ID                int64      `json:"id"`
	OrgID             int64      `json:"org_id"`
	UserID            int64      `json:"user_id"`
	Provider          string     `json:"provider"`
	EmailAddress      string     `json:"email_address"`
	DisplayName       string     `json:"display_name"`
	AccessLevel       string     `json:"access_level"`
	AllowedRoles      []string   `json:"allowed_roles"`
	Status            string     `json:"status"`
	IsPrimary         bool       `json:"is_primary"`
	ProcessingEnabled bool       `json:"processing_enabled"`
	ProviderAccountID string     `json:"provider_account_id"`
	LastSyncedAt      *time.Time `json:"last_synced_at,omitempty"`
	LastSyncError     *string    `json:"last_sync_error,omitempty"`
	CreatedAt         time.Time  `json:"created_at"`
}

// ToSummary converts EmailAccount to EmailAccountSummary.
func (a *EmailAccount) ToSummary() EmailAccountSummary {
	roles := []string(a.AllowedRoles)
	if roles == nil {
		roles = []string{}
	}
	return EmailAccountSummary{
		ID:                a.ID,
		OrgID:             a.OrgID,
		UserID:            a.UserID,
		Provider:          a.Provider,
		EmailAddress:      a.EmailAddress,
		DisplayName:       a.DisplayName,
		AccessLevel:       a.AccessLevel,
		AllowedRoles:      roles,
		Status:            a.Status,
		IsPrimary:         a.IsPrimary,
		ProcessingEnabled: a.ProcessingEnabled,
		ProviderAccountID: a.ProviderAccountID,
		LastSyncedAt:      a.LastSyncedAt,
		LastSyncError:     a.LastSyncError,
		CreatedAt:         a.CreatedAt,
	}
}

// HasRole checks whether a specific role is present in AllowedRoles.
func (a *EmailAccount) HasRole(role string) bool {
	norm := strings.ToUpper(strings.TrimSpace(role))
	for _, r := range a.AllowedRoles {
		if strings.ToUpper(strings.TrimSpace(r)) == norm {
			return true
		}
	}
	return false
}

// CanAccess evaluates if a given user with role can access this mailbox.
func (a *EmailAccount) CanAccess(userID int64, userRole string) bool {
	switch a.AccessLevel {
	case AccessLevelPrivate:
		return a.UserID == userID
	case AccessLevelSharedTeam:
		if strings.ToUpper(strings.TrimSpace(userRole)) == "SUPER_ADMIN" {
			return true
		}
		return a.HasRole(userRole)
	case AccessLevelOrganization:
		return true
	default:
		return false
	}
}

// Validate checks account fields before persistence.
func (a *EmailAccount) Validate() error {
	if a.OrgID <= 0 {
		return ErrInvalidAccountData
	}
	if a.UserID <= 0 {
		return ErrInvalidAccountData
	}
	if strings.TrimSpace(a.EmailAddress) == "" || !strings.Contains(a.EmailAddress, "@") {
		return ErrInvalidAccountData
	}
	switch a.Provider {
	case ProviderOutlook, ProviderGmail:
	default:
		return ErrInvalidAccountData
	}
	switch a.AccessLevel {
	case AccessLevelPrivate, AccessLevelSharedTeam, AccessLevelOrganization:
	default:
		return ErrInvalidAccountData
	}
	return nil
}

// EmailFolder represents a folder within an email account.
type EmailFolder struct {
	ID               int64      `db:"id" json:"id"`
	AccountID        int64      `db:"account_id" json:"account_id"`
	OrgID            int64      `db:"org_id" json:"org_id"`
	ProviderFolderID string     `db:"provider_folder_id" json:"provider_folder_id"`
	DisplayName      string     `db:"display_name" json:"display_name"`
	FolderType       string     `db:"folder_type" json:"folder_type"`
	ParentFolderID   *int64     `db:"parent_folder_id" json:"parent_folder_id,omitempty"`
	TotalItemCount   int        `db:"total_item_count" json:"total_item_count"`
	UnreadItemCount  int        `db:"unread_item_count" json:"unread_item_count"`
	SyncCursor       *string    `db:"sync_cursor" json:"-"`
	LastSyncedAt     *time.Time `db:"last_synced_at" json:"last_synced_at,omitempty"`
	CreatedAt        time.Time  `db:"created_at" json:"created_at"`
	UpdatedAt        time.Time  `db:"updated_at" json:"updated_at"`
}

// EmailThread represents a consolidated conversation thread across messages.
type EmailThread struct {
	ID               int64     `db:"id" json:"id"`
	AccountID        int64     `db:"account_id" json:"account_id"`
	OrgID            int64     `db:"org_id" json:"org_id"`
	ProviderThreadID string    `db:"provider_thread_id" json:"provider_thread_id"`
	Subject          string    `db:"subject" json:"subject"`
	Snippet          string    `db:"snippet" json:"snippet"`
	FirstMessageAt   time.Time `db:"first_message_at" json:"first_message_at"`
	LastMessageAt    time.Time `db:"last_message_at" json:"last_message_at"`
	MessageCount     int       `db:"message_count" json:"message_count"`
	UnreadCount      int       `db:"unread_count" json:"unread_count"`
	HasAttachments   bool      `db:"has_attachments" json:"has_attachments"`
	IsArchived       bool      `db:"is_archived" json:"is_archived"`
	IsStarred        bool      `db:"is_starred" json:"is_starred"`
	IsTrashed        bool      `db:"is_trashed" json:"is_trashed"`
	Labels           []int64   `db:"-" json:"labels"` // ids of this mailbox's labels on the thread
	IsRestricted     bool      `db:"-" json:"is_restricted"`
	SenderName       string    `db:"sender_name" json:"sender_name,omitempty"` // latest message's sender (list views)
	SenderEmail      string    `db:"sender_email" json:"sender_email,omitempty"`
	CreatedAt        time.Time `db:"created_at" json:"created_at"`
	UpdatedAt        time.Time `db:"updated_at" json:"updated_at"`
}

// ThreadFilter specifies criteria for filtering and searching conversation threads.
type ThreadFilter struct {
	FolderID       *int64 `json:"folder_id,omitempty"`
	SearchQuery    string `json:"search_query,omitempty"`
	UnreadOnly     bool   `json:"unread_only,omitempty"`
	IsStarred      *bool  `json:"is_starred,omitempty"`
	IsArchived     *bool  `json:"is_archived,omitempty"`
	HasAttachments *bool  `json:"has_attachments,omitempty"`
	LabelID        *int64 `json:"label_id,omitempty"`
	FolderType     string `json:"-"` // set by the service from FolderID: Inbox hides archived mail, Archive and Trash add flagged threads
	SortBy         string `json:"sort_by,omitempty"` // "date_desc", "date_asc", "unread_desc"
	Limit          int    `json:"limit,omitempty"`
	Offset         int    `json:"offset,omitempty"`
}

// EmailLabel is a mailbox's own label, kept in LogisticsHQ.
type EmailLabel struct {
	ID          int64     `db:"id" json:"id"`
	OrgID       int64     `db:"org_id" json:"-"`
	AccountID   int64     `db:"account_id" json:"account_id"`
	Name        string    `db:"name" json:"name"`
	Color       string    `db:"color" json:"color"`
	ThreadCount int       `db:"thread_count" json:"thread_count"`
	CreatedAt   time.Time `db:"created_at" json:"created_at"`
}

// EmailMessage represents a single email within a thread.
type EmailMessage struct {
	ID                int64              `db:"id" json:"id"`
	AccountID         int64              `db:"account_id" json:"account_id"`
	ThreadID          int64              `db:"thread_id" json:"thread_id"`
	FolderID          *int64             `db:"folder_id" json:"folder_id,omitempty"`
	OrgID             int64              `db:"org_id" json:"org_id"`
	ProviderMessageID string             `db:"provider_message_id" json:"provider_message_id"`
	ProviderThreadID  string             `db:"-" json:"provider_thread_id,omitempty"`
	InternetMessageID *string            `db:"internet_message_id" json:"internet_message_id,omitempty"`
	ConversationIndex *string            `db:"conversation_index" json:"conversation_index,omitempty"`
	SenderName        string             `db:"sender_name" json:"sender_name"`
	SenderEmail       string             `db:"sender_email" json:"sender_email"`
	RecipientsRaw     string             `db:"recipients" json:"-"`
	Recipients        []EmailAddressPair `json:"recipients"`
	CCRecipientsRaw   *string            `db:"cc_recipients" json:"-"`
	CCRecipients      []EmailAddressPair `json:"cc_recipients,omitempty"`
	BCCRecipientsRaw  *string            `db:"bcc_recipients" json:"-"`
	BCCRecipients     []EmailAddressPair `json:"bcc_recipients,omitempty"`
	Subject           string             `db:"subject" json:"subject"`
	BodySnippet       string             `db:"body_snippet" json:"body_snippet"`
	BodyText          *string            `db:"body_text" json:"body_text,omitempty"`
	BodyHTML          *string            `db:"body_html" json:"body_html,omitempty"`
	HasAttachments    bool               `db:"has_attachments" json:"has_attachments"`
	IsRead            bool               `db:"is_read" json:"is_read"`
	IsDraft           bool               `db:"is_draft" json:"is_draft"`
	IsRestricted      bool               `db:"-" json:"is_restricted"`
	SentAt            *time.Time         `db:"sent_at" json:"sent_at,omitempty"`
	ReceivedAt        time.Time          `db:"received_at" json:"received_at"`
	InReplyTo         *string            `db:"in_reply_to" json:"in_reply_to,omitempty"`
	ReferencesHeader  *string            `db:"references_header" json:"references_header,omitempty"`
	CreatedAt         time.Time          `db:"created_at" json:"created_at"`
	Attachments       []EmailAttachment  `json:"attachments,omitempty"`
}

// EmailAttachment represents an attached file or inline asset.
type EmailAttachment struct {
	ID                   int64     `db:"id" json:"id"`
	MessageID            int64     `db:"message_id" json:"message_id"`
	OrgID                int64     `db:"org_id" json:"org_id"`
	ProviderAttachmentID string    `db:"provider_attachment_id" json:"provider_attachment_id"`
	FileName             string    `db:"file_name" json:"file_name"`
	ContentType          string    `db:"content_type" json:"content_type"`
	SizeBytes            int64     `db:"size_bytes" json:"size_bytes"`
	IsInline             bool      `db:"is_inline" json:"is_inline"`
	ContentID            *string   `db:"content_id" json:"content_id,omitempty"`
	StoragePath          string    `db:"storage_path" json:"-"`
	CreatedAt            time.Time `db:"created_at" json:"created_at"`
}

// EmailProviderSubscription represents a webhook change notification subscription.
type EmailProviderSubscription struct {
	ID                     int64      `db:"id" json:"id"`
	AccountID              int64      `db:"account_id" json:"account_id"`
	OrgID                  int64      `db:"org_id" json:"org_id"`
	ProviderSubscriptionID string     `db:"provider_subscription_id" json:"provider_subscription_id"`
	ResourcePath           string     `db:"resource_path" json:"resource_path"`
	ChangeType             string     `db:"change_type" json:"change_type"`
	NotificationURL        string     `db:"notification_url" json:"notification_url"`
	ClientStateEncrypted   string     `db:"client_state_encrypted" json:"-"`
	ExpiresAt              time.Time  `db:"expires_at" json:"expires_at"`
	CreatedAt              time.Time  `db:"created_at" json:"created_at"`
	RenewedAt              *time.Time `db:"renewed_at" json:"renewed_at,omitempty"`
}

// EmailLeadAssociation associates a conversation thread or message with a CRM Lead.
type EmailLeadAssociation struct {
	ID                 int64     `db:"id" json:"id"`
	OrgID              int64     `db:"org_id" json:"org_id"`
	ThreadID           int64     `db:"thread_id" json:"thread_id"`
	MessageID          *int64    `db:"message_id" json:"message_id,omitempty"`
	LeadID             int64     `db:"lead_id" json:"lead_id"`
	AssociatedByUserID int64     `db:"associated_by_user_id" json:"associated_by_user_id"`
	AssociationType    string    `db:"association_type" json:"association_type"` // MANUAL_LINK, AUTOMATIC_MATCH, AI_CLASSIFIED
	CreatedAt          time.Time `db:"created_at" json:"created_at"`
}

// EmailCustomerAssociation associates a conversation thread or message with a CRM Customer.
type EmailCustomerAssociation struct {
	ID                 int64     `db:"id" json:"id"`
	OrgID              int64     `db:"org_id" json:"org_id"`
	ThreadID           int64     `db:"thread_id" json:"thread_id"`
	MessageID          *int64    `db:"message_id" json:"message_id,omitempty"`
	CustomerID         int64     `db:"customer_id" json:"customer_id"`
	AssociatedByUserID int64     `db:"associated_by_user_id" json:"associated_by_user_id"`
	AssociationType    string    `db:"association_type" json:"association_type"`
	CreatedAt          time.Time `db:"created_at" json:"created_at"`
}

// EmailRFQAssociation associates a conversation thread or message with a CRM RFQ.
type EmailRFQAssociation struct {
	ID                 int64     `db:"id" json:"id"`
	OrgID              int64     `db:"org_id" json:"org_id"`
	ThreadID           int64     `db:"thread_id" json:"thread_id"`
	MessageID          *int64    `db:"message_id" json:"message_id,omitempty"`
	RFQID              int64     `db:"rfq_id" json:"rfq_id"`
	AssociatedByUserID int64     `db:"associated_by_user_id" json:"associated_by_user_id"`
	AssociationType    string    `db:"association_type" json:"association_type"` // MANUAL_LINK, REFERENCE_MATCH, AUTOMATIC_MATCH
	CreatedAt          time.Time `db:"created_at" json:"created_at"`
}

// CRMEntitySearchResult represents a normalized search result for linking conversations.
type CRMEntitySearchResult struct {
	EntityType string `json:"entity_type"` // LEAD, CUSTOMER, RFQ
	EntityID   int64  `json:"entity_id"`
	Name       string `json:"name"`
	Subtitle   string `json:"subtitle,omitempty"`
	Email      string `json:"email,omitempty"`
	Status     string `json:"status,omitempty"`
	ExtraInfo  string `json:"extra_info,omitempty"`
}

// CRMAssociationSuggestion represents a safe, explainable recommendation for linking.
type CRMAssociationSuggestion struct {
	EntityType      string  `json:"entity_type"` // LEAD, CUSTOMER, RFQ
	EntityID        int64   `json:"entity_id"`
	Name            string  `json:"name"`
	ContactEmail    string  `json:"contact_email,omitempty"`
	Confidence      string  `json:"confidence"`     // HIGH, MEDIUM, LOW
	MatchedSignal   string  `json:"matched_signal"` // CONTACT_EMAIL, CUSTOMER_DOMAIN, RFQ_REFERENCE, CORRIDOR_MATCH, THREAD_CONTINUITY
	Reason          string  `json:"reason"`
	IsAlreadyLinked bool    `json:"is_already_linked"`
	MatchOutcome    string  `json:"match_outcome,omitempty"` // EXACT_MATCH, HIGH_CONFIDENCE_MATCH, etc.
	OriginPort      string  `json:"origin_port,omitempty"`
	DestinationPort string  `json:"destination_port,omitempty"`
	CandidateIDs    []int64 `json:"candidate_ids,omitempty"`
}

// Customer Matching Outcome Constants (Task 13 Phase 2)
const (
	CustomerMatchExactMatch      = "EXACT_MATCH"
	CustomerMatchExact           = CustomerMatchExactMatch
	CustomerMatchHighConfidence  = "HIGH_CONFIDENCE_MATCH"
	CustomerMatchMultipleMatches = "MULTIPLE_MATCHES"
	CustomerMatchMultiple        = CustomerMatchMultipleMatches
	CustomerMatchNoMatch         = "NO_MATCH"
	CustomerMatchNeedsReview     = "NEEDS_REVIEW"
)

// RFQ Matching Outcome Constants (Task 13 Phase 3)
const (
	RFQMatchExactExisting     = "EXACT_EXISTING_RFQ"
	RFQMatchLikelyExisting    = "LIKELY_EXISTING_RFQ"
	RFQMatchMultiplePossible  = "MULTIPLE_POSSIBLE_RFQS"
	RFQMatchNewCandidate      = "NEW_RFQ_CANDIDATE"
	RFQMatchNeedsManualReview = "NEEDS_MANUAL_REVIEW"
)

// ShipmentChange Status Constants (Task 13 Phase 5)
const (
	ShipmentChangeStatusPendingApproval = "PENDING_APPROVAL"
	ShipmentChangeStatusPending         = ShipmentChangeStatusPendingApproval
	ShipmentChangeStatusApproved        = "APPROVED"
	ShipmentChangeStatusRejected        = "REJECTED"
)

// ShipmentChange records a detected change between follow-up email and an active RFQ.
type ShipmentChange struct {
	ID               int64      `db:"id" json:"id"`
	OrgID            int64      `db:"org_id" json:"org_id"`
	RFQID            int64      `db:"rfq_id" json:"rfq_id"`
	ThreadID         int64      `db:"thread_id" json:"thread_id"`
	MessageID        int64      `db:"message_id" json:"message_id"`
	FieldName        string     `db:"field_name" json:"field_name"` // 'origin', 'destination', 'container_type', 'container_count', 'weight_kg', 'volume_cbm', 'incoterms', 'target_date'
	PreviousValue    *string    `db:"previous_value" json:"previous_value"`
	NewValue         string     `db:"new_value" json:"new_value"`
	Confidence       float64    `db:"confidence" json:"confidence"`
	SourceSnippet    *string    `db:"source_snippet" json:"source_snippet"`
	Status           string     `db:"status" json:"status"` // PENDING_APPROVAL, APPROVED, REJECTED
	ReviewedByUserID *int64     `db:"reviewed_by_user_id" json:"reviewed_by_user_id,omitempty"`
	ReviewedAt       *time.Time `db:"reviewed_at" json:"reviewed_at,omitempty"`
	AppliedAt        *time.Time `db:"applied_at" json:"applied_at,omitempty"`
	CreatedAt        time.Time  `db:"created_at" json:"created_at"`
	UpdatedAt        time.Time  `db:"updated_at" json:"updated_at"`
}

// ValidateEmailAddress verifies standard RFC 5322 compliance and protects against header injection attacks.
func ValidateEmailAddress(email string) bool {
	email = strings.TrimSpace(email)
	if email == "" || len(email) > 254 {
		return false
	}
	if strings.ContainsAny(email, "\r\n\x00") {
		return false
	}
	addr, err := mail.ParseAddress(email)
	if err != nil || addr.Address == "" {
		return false
	}
	// Verify domain part has at least one period and no trailing/leading hyphens
	parts := strings.Split(addr.Address, "@")
	if len(parts) != 2 || parts[0] == "" || parts[1] == "" {
		return false
	}
	if !strings.Contains(parts[1], ".") || strings.HasPrefix(parts[1], ".") || strings.HasSuffix(parts[1], ".") {
		return false
	}
	return true
}

// SanitizeFilename cleans an attachment filename, preventing path traversal and illegal characters.
func SanitizeFilename(raw string) string {
	normalized := strings.ReplaceAll(raw, "\\", "/")
	cleaned := filepath.Base(normalized)
	cleaned = strings.ReplaceAll(cleaned, "\x00", "")
	cleaned = strings.TrimSpace(cleaned)
	if cleaned == "" || cleaned == "." || cleaned == "/" || cleaned == "\\" {
		return "attachment.bin"
	}
	return cleaned
}

// Processing Status and AI constants
const (
	ProcessingStatusPending   = "PENDING"
	ProcessingStatusProcessed = "PROCESSED"
	ProcessingStatusFailed    = "FAILED"
	ProcessingStatusExcluded  = "EXCLUDED"

	ReviewStatusPending    = "PENDING_REVIEW"
	ReviewStatusApproved   = "APPROVED"
	ReviewStatusDismissed  = "DISMISSED"
	ReviewStatusRfqCreated = "RFQ_CREATED"

	FieldStatePresent       = "PRESENT"
	FieldStateMissing       = "MISSING"
	FieldStateAmbiguous     = "AMBIGUOUS"
	FieldStateInvalid       = "INVALID"
	FieldStateNotApplicable = "NOT_APPLICABLE"
)

// ExtractedFreightDetails represents structured RFQ entities extracted by AI/heuristics
type ExtractedFreightDetails struct {
	Origin              string  `json:"origin"`
	Destination         string  `json:"destination"`
	OriginPortCode      string  `json:"origin_port_code,omitempty"`
	DestinationPortCode string  `json:"destination_port_code,omitempty"`
	TransportMode       string  `json:"transport_mode,omitempty"` // OCEAN, AIR, ROAD
	CargoDescription    string  `json:"cargo_description,omitempty"`
	Commodity           string  `json:"commodity,omitempty"`
	ContainerType       string  `json:"container_type,omitempty"` // 20GP, 40GP, 40HC, etc.
	ContainerCount      int     `json:"container_count,omitempty"`
	PackageCount        int     `json:"package_count,omitempty"`
	WeightKg            float64 `json:"weight_kg,omitempty"`
	VolumeCbm           float64 `json:"volume_cbm,omitempty"`
	Incoterms           string  `json:"incoterms,omitempty"`
	CargoReadyDate      string  `json:"cargo_ready_date,omitempty"`
	IsDangerousGoods    bool    `json:"is_dangerous_goods,omitempty"`
	SpecialHandling     string  `json:"special_handling,omitempty"`
	CustomerID          *int32  `json:"customer_id,omitempty"`
	CustomerName        string  `json:"customer_name,omitempty"`
}

// AIInsight represents the AI classification and RFQ extraction metadata for an incoming email
type AIInsight struct {
	ID                          int64           `json:"id" db:"id"`
	OrgID                       int64           `json:"org_id" db:"org_id"`
	AccountID                   int64           `json:"account_id" db:"account_id"`
	ThreadID                    int64           `json:"thread_id" db:"thread_id"`
	MessageID                   int64           `json:"message_id" db:"message_id"`
	IsLogisticsRelated          bool            `json:"is_logistics_related" db:"is_logistics_related"`
	Intent                      string          `json:"intent" db:"intent"`
	Confidence                  float32         `json:"confidence" db:"confidence"`
	Sentiment                   string          `json:"sentiment" db:"sentiment"`
	ExtractedEntitiesJSON       json.RawMessage `json:"extracted_entities" db:"extracted_entities_json"`
	MissingFieldsJSON           json.RawMessage `json:"missing_fields" db:"missing_fields_json"`
	AmbiguousFieldsJSON         json.RawMessage `json:"ambiguous_fields" db:"ambiguous_fields_json"`
	SourceEvidenceJSON          json.RawMessage `json:"source_evidence" db:"source_evidence_json"`
	SuggestedClarificationDraft string          `json:"suggested_clarification_draft" db:"suggested_clarification_draft"`
	ProcessingStatus            string          `json:"processing_status" db:"processing_status"`
	ProcessingError             *string         `json:"processing_error,omitempty" db:"processing_error"`
	ReviewStatus                string          `json:"review_status" db:"review_status"`
	CreatedRfqID                *int32          `json:"created_rfq_id,omitempty" db:"created_rfq_id"`
	CreatedAt                   time.Time       `json:"created_at" db:"created_at"`
	UpdatedAt                   time.Time       `json:"updated_at" db:"updated_at"`
}

// EmailSettings models organization-level email and AI processing configuration (Task 11).
type EmailSettings struct {
	OrgID                       int64     `db:"org_id" json:"org_id"`
	ProcessLogisticsInquiries   bool      `db:"process_logistics_inquiries" json:"process_logistics_inquiries"`
	TrackEmailThreads           bool      `db:"track_email_threads" json:"track_email_threads"`
	SmartFiltering              bool      `db:"smart_filtering" json:"smart_filtering"`
	RFQDetectionEnabled         bool      `db:"rfq_detection_enabled" json:"rfq_detection_enabled"`
	ExtractRoutes               bool      `db:"extract_routes" json:"extract_routes"`
	ExtractEquipment            bool      `db:"extract_equipment" json:"extract_equipment"`
	ExtractWeights              bool      `db:"extract_weights" json:"extract_weights"`
	ExtractVolumes              bool      `db:"extract_volumes" json:"extract_volumes"`
	ExtractIncoterms            bool      `db:"extract_incoterms" json:"extract_incoterms"`
	ExtractReadyDates           bool      `db:"extract_ready_dates" json:"extract_ready_dates"`
	ExtractAttachments          bool      `db:"extract_attachments" json:"extract_attachments"`
	ConfidenceThreshold         float64   `db:"confidence_threshold" json:"confidence_threshold"`
	RequireManualReview         bool      `db:"require_manual_review" json:"require_manual_review"`
	FlagMissingFields           bool      `db:"flag_missing_fields" json:"flag_missing_fields"`
	FlagAmbiguousFields         bool      `db:"flag_ambiguous_fields" json:"flag_ambiguous_fields"`
	ClarificationDraftsEnabled  bool      `db:"clarification_drafts_enabled" json:"clarification_drafts_enabled"`
	FailureNotificationsEnabled bool      `db:"failure_notifications_enabled" json:"failure_notifications_enabled"`
	RequireRFQApproval          bool      `json:"require_rfq_approval"`   // Always true (safety constraint)
	RequireReplyApproval        bool      `json:"require_reply_approval"` // Always true (safety constraint)
	CreatedAt                   time.Time `db:"created_at" json:"created_at"`
	UpdatedAt                   time.Time `db:"updated_at" json:"updated_at"`
}

// DefaultEmailSettings generates initial enterprise defaults for an organization.
func DefaultEmailSettings(orgID int64) EmailSettings {
	return EmailSettings{
		OrgID:                       orgID,
		ProcessLogisticsInquiries:   true,
		TrackEmailThreads:           true,
		SmartFiltering:              true,
		RFQDetectionEnabled:         true,
		ExtractRoutes:               true,
		ExtractEquipment:            true,
		ExtractWeights:              true,
		ExtractVolumes:              true,
		ExtractIncoterms:            true,
		ExtractReadyDates:           true,
		ExtractAttachments:          true,
		ConfidenceThreshold:         0.80,
		RequireManualReview:         true,
		FlagMissingFields:           true,
		FlagAmbiguousFields:         true,
		ClarificationDraftsEnabled:  true,
		FailureNotificationsEnabled: true,
		RequireRFQApproval:          true,
		RequireReplyApproval:        true,
		CreatedAt:                   time.Now(),
		UpdatedAt:                   time.Now(),
	}
}

// AIProcessingActivity captures actual organization statistics across emails and AI triage.
type AIProcessingActivity struct {
	TotalEmailsSynchronized      int        `json:"total_emails_synchronized"`
	EmailsAwaitingClassification int        `json:"emails_awaiting_classification"`
	LogisticsEmailsIdentified    int        `json:"logistics_emails_identified"`
	NonLogisticsExcluded         int        `json:"non_logistics_excluded"`
	PotentialRFQsDetected        int        `json:"potential_rfqs_detected"`
	RFQsAwaitingReview           int        `json:"rfqs_awaiting_review"`
	FailedProcessingJobs         int        `json:"failed_processing_jobs"`
	LastSuccessfulProcessingAt   *time.Time `json:"last_successful_processing_at,omitempty"`
}

// OperationalAnalytics captures end-to-end operational health, sync status, and error telemetry.
type OperationalAnalytics struct {
	TotalMailboxes            int        `json:"total_mailboxes"`
	ActiveMailboxes           int        `json:"active_mailboxes"`
	SyncingMailboxes          int        `json:"syncing_mailboxes"`
	ErrorMailboxes            int        `json:"error_mailboxes"`
	TotalEmailsSynchronized   int        `json:"total_emails_synchronized"`
	TotalAIProcessed          int        `json:"total_ai_processed"`
	AwaitingClassification    int        `json:"awaiting_classification"`
	LogisticsEmailsIdentified int        `json:"logistics_emails_identified"`
	PotentialRFQsDetected     int        `json:"potential_rfqs_detected"`
	RFQsAwaitingReview        int        `json:"rfqs_awaiting_review"`
	AIFailedJobs              int        `json:"ai_failed_jobs"`
	OutboundTotal             int        `json:"outbound_total"`
	OutboundFailed            int        `json:"outbound_failed"`
	LastSuccessfulSyncAt      *time.Time `json:"last_successful_sync_at,omitempty"`
	LastSuccessfulAIAt        *time.Time `json:"last_successful_ai_at,omitempty"`
}

// WebhookEventSummary models an operational record of an incoming webhook event.
type WebhookEventSummary struct {
	ID             int64      `json:"id" db:"id"`
	AccountID      int64      `json:"account_id" db:"account_id"`
	EmailAddress   string     `json:"email_address" db:"email_address"`
	Provider       string     `json:"provider" db:"provider"`
	SubscriptionID string     `json:"subscription_id" db:"subscription_id"`
	EventID        string     `json:"event_id" db:"event_id"`
	ChangeType     string     `json:"change_type" db:"change_type"`
	Status         string     `json:"status" db:"status"`
	ErrorMessage   *string    `json:"error_message,omitempty" db:"error_message"`
	ReceivedAt     time.Time  `json:"received_at" db:"received_at"`
	ProcessedAt    *time.Time `json:"processed_at,omitempty" db:"processed_at"`
}

// OutboundOperationSummary models an operational audit entry for an outbound message dispatch.
type OutboundOperationSummary struct {
	ID             int64     `json:"id" db:"id"`
	AccountID      int64     `json:"account_id" db:"account_id"`
	EmailAddress   string    `json:"email_address" db:"email_address"`
	UserID         int64     `json:"user_id" db:"user_id"`
	IdempotencyKey string    `json:"idempotency_key" db:"idempotency_key"`
	OperationType  string    `json:"operation_type" db:"operation_type"`
	Status         string    `json:"status" db:"status"`
	ErrorMessage   *string   `json:"error_message,omitempty" db:"error_message"`
	CreatedAt      time.Time `json:"created_at" db:"created_at"`
	UpdatedAt      time.Time `json:"updated_at" db:"updated_at"`
}

// Intent Constants (Quotation & Follow-up Lifecycle)
const (
	IntentQuotationAccepted   = "QUOTATION_ACCEPTED"
	IntentQuotationRejected   = "QUOTATION_REJECTED"
	IntentPriceNegotiation    = "PRICE_NEGOTIATION"
	IntentMoreInfoRequested   = "MORE_INFO_REQUESTED"
	IntentBookingConfirmation = "BOOKING_CONFIRMATION"
)

// PrepareQuotationDraftRequest defines payload for generating a customer quote email draft.
type PrepareQuotationDraftRequest struct {
	QuoteID int64 `json:"quote_id"`
}

// UpdateShipmentChangeRequest modifies the proposed value of a pending shipment change prior to approval.
type UpdateShipmentChangeRequest struct {
	NewValue string `json:"new_value"`
}

// BulkApproveShipmentChangesRequest defines batch approval payload for multiple shipment changes.
type BulkApproveShipmentChangesRequest struct {
	ChangeIDs []int64 `json:"change_ids"`
}

// PrepareQuotationDraftResponse returns structured commercial details for customer quotation drafts.
type PrepareQuotationDraftResponse struct {
	RFQID           int64   `json:"rfq_id"`
	RFQNumber       string  `json:"rfq_number"`
	QuoteID         int64   `json:"quote_id"`
	Carrier         string  `json:"carrier"`
	Origin          string  `json:"origin"`
	Destination     string  `json:"destination"`
	Incoterms       string  `json:"incoterms"`
	Currency        string  `json:"currency"`
	TotalBuyPrice   float64 `json:"total_buy_price"`
	TotalSellPrice  float64 `json:"total_sell_price"`
	OceanFreight    float64 `json:"ocean_freight"`
	OriginCharges   float64 `json:"origin_charges"`
	DestCharges     float64 `json:"dest_charges"`
	TransitTimeDays int     `json:"transit_time_days"`
	FreeDays        int     `json:"free_days"`
	ValidUntil      string  `json:"valid_until"`
	Subject         string  `json:"subject"`
	RecipientEmail  string  `json:"recipient_email"`
	RecipientName   string  `json:"recipient_name"`
	BodyHTML        string  `json:"body_html"`
	BodyText        string  `json:"body_text"`
}
