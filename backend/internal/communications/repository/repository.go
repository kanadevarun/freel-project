package repository

import (
	"context"
	"database/sql"
	"encoding/json"
	"errors"
	"fmt"
	"strings"
	"time"

	"github.com/freel/backend/internal/communications/domain"
	"github.com/jmoiron/sqlx"
)

// Repository defines all database interactions for the communications subsystem.
type Repository interface {
	// Account Operations
	CreateAccount(ctx context.Context, account *domain.EmailAccount) error
	GetAccountByID(ctx context.Context, orgID int64, id int64) (*domain.EmailAccount, error)
	GetAccountByEmail(ctx context.Context, orgID int64, email string) (*domain.EmailAccount, error)
	MailboxAllowed(ctx context.Context, orgID, ownerUserID int64, email, accessLevel string) (bool, error)
	ClearMessageContent(ctx context.Context, orgID int64, messageID int64) error
	GetAccountByEmailGlobal(ctx context.Context, email string) (*domain.EmailAccount, error)
	ListAccountsForOrg(ctx context.Context, orgID int64) ([]domain.EmailAccount, error)
	ListAccountsForUser(ctx context.Context, orgID int64, userID int64) ([]domain.EmailAccount, error)
	ListAllActiveAccounts(ctx context.Context) ([]domain.EmailAccount, error)
	UpdateAccount(ctx context.Context, account *domain.EmailAccount) error
	UpdateAccountStatus(ctx context.Context, orgID int64, id int64, status string, syncError *string) error
	UpdateAccountSyncStats(ctx context.Context, orgID int64, id int64, status string, syncError *string, retryCount int, lastAttemptAt *time.Time, lastSuccessAt *time.Time) error
	UpdateAccountTokens(ctx context.Context, orgID int64, id int64, accessTokenEnc *string, refreshTokenEnc *string, expiresAt *time.Time) error
	DeleteAccount(ctx context.Context, orgID int64, id int64) error

	// Folder Operations
	UpsertFolder(ctx context.Context, folder *domain.EmailFolder) error
	GetFolderByID(ctx context.Context, orgID int64, id int64) (*domain.EmailFolder, error)
	GetFolderByProviderID(ctx context.Context, orgID int64, accountID int64, providerFolderID string) (*domain.EmailFolder, error)
	ListFoldersByAccount(ctx context.Context, orgID int64, accountID int64) ([]domain.EmailFolder, error)
	UpdateFolderSyncCursor(ctx context.Context, orgID int64, folderID int64, cursor string, syncTime time.Time) error

	// Thread Operations
	UpsertThread(ctx context.Context, thread *domain.EmailThread) error
	GetThreadByID(ctx context.Context, orgID int64, id int64) (*domain.EmailThread, error)
	GetThreadByProviderID(ctx context.Context, orgID int64, accountID int64, providerThreadID string) (*domain.EmailThread, error)
	ListThreadsByAccount(ctx context.Context, orgID int64, accountID int64, folderID *int64, limit int, offset int) ([]domain.EmailThread, error)
	FilterThreadsByAccount(ctx context.Context, orgID int64, accountID int64, filter domain.ThreadFilter) ([]domain.EmailThread, error)
	UpdateThreadArchiveStatus(ctx context.Context, orgID int64, id int64, isArchived bool) error
	UpdateThreadStarStatus(ctx context.Context, orgID int64, id int64, isStarred bool) error
	UpdateThreadTrashStatus(ctx context.Context, orgID int64, id int64, isTrashed bool) error

	// Labels
	ListLabels(ctx context.Context, orgID int64, accountID int64) ([]domain.EmailLabel, error)
	CreateLabel(ctx context.Context, label *domain.EmailLabel) error
	SetThreadLabels(ctx context.Context, orgID int64, threadID int64, labelIDs []int64) error
	LabelsForThreads(ctx context.Context, orgID int64, threadIDs []int64) (map[int64][]int64, error)
	RecomputeThreadStats(ctx context.Context, orgID int64, threadID int64) error

	// Message Operations
	UpsertMessage(ctx context.Context, msg *domain.EmailMessage) error
	GetMessageByID(ctx context.Context, orgID int64, id int64) (*domain.EmailMessage, error)
	GetMessageByProviderID(ctx context.Context, orgID int64, accountID int64, providerMsgID string) (*domain.EmailMessage, error)
	ListMessagesByThread(ctx context.Context, orgID int64, threadID int64) ([]domain.EmailMessage, error)
	MarkMessageRead(ctx context.Context, orgID int64, messageID int64, isRead bool) error
	DeleteMessageByProviderID(ctx context.Context, orgID int64, accountID int64, providerMsgID string) error
	MoveMessageFolder(ctx context.Context, orgID int64, accountID int64, providerMsgID string, newFolderID *int64) error

	// Attachment Operations
	CreateAttachment(ctx context.Context, att *domain.EmailAttachment) error
	ListAttachmentsByMessage(ctx context.Context, orgID int64, messageID int64) ([]domain.EmailAttachment, error)
	GetAttachmentByID(ctx context.Context, orgID int64, id int64) (*domain.EmailAttachment, error)
	DeleteAttachmentByID(ctx context.Context, orgID int64, id int64) error

	// Draft Operations
	ListDraftsByAccount(ctx context.Context, orgID int64, accountID int64, limit int, offset int) ([]domain.EmailMessage, error)
	GetDraftByID(ctx context.Context, orgID int64, accountID int64, messageID int64) (*domain.EmailMessage, error)
	DeleteDraftMessage(ctx context.Context, orgID int64, accountID int64, messageID int64) error
	MarkDraftSent(ctx context.Context, orgID int64, accountID int64, messageID int64, sentFolderID *int64, sentAt time.Time) error

	// Outbound Operation Lifecycle & Idempotency
	CreateOutboundOperation(ctx context.Context, op *domain.EmailOutboundOperation) error
	GetOutboundOperation(ctx context.Context, orgID int64, accountID int64, idempotencyKey string) (*domain.EmailOutboundOperation, error)
	UpdateOutboundOperation(ctx context.Context, orgID int64, id int64, status string, providerMsgID *string, errMsg *string) error

	// Subscription Operations
	CreateSubscription(ctx context.Context, sub *domain.EmailProviderSubscription) error
	GetSubscriptionByProviderID(ctx context.Context, orgID int64, providerSubID string) (*domain.EmailProviderSubscription, error)
	GetSubscriptionByProviderSubscriptionID(ctx context.Context, providerSubID string) (*domain.EmailProviderSubscription, error)
	ListSubscriptionsForAccount(ctx context.Context, orgID int64, accountID int64) ([]domain.EmailProviderSubscription, error)
	ListExpiringSubscriptions(ctx context.Context, expiresBefore time.Time) ([]domain.EmailProviderSubscription, error)
	UpdateSubscriptionExpiration(ctx context.Context, orgID int64, providerSubID string, expiresAt time.Time) error
	DeleteSubscription(ctx context.Context, orgID int64, id int64) error

	// Webhook Telemetry & Deduplication Operations
	RecordWebhookEvent(ctx context.Context, orgID int64, accountID int64, subID string, eventID string, changeType string, resource string) (bool, error)
	MarkWebhookEventProcessed(ctx context.Context, orgID int64, accountID int64, subID string, eventID string, status string, errMsg *string) error

	// CRM Association Operations
	CreateLeadAssociation(ctx context.Context, assoc *domain.EmailLeadAssociation) error
	ListLeadAssociationsByThread(ctx context.Context, orgID int64, threadID int64) ([]domain.EmailLeadAssociation, error)
	ListThreadsByLead(ctx context.Context, orgID int64, leadID int64) ([]domain.EmailThread, error)
	DeleteLeadAssociation(ctx context.Context, orgID int64, threadID int64, leadID int64) error

	CreateCustomerAssociation(ctx context.Context, assoc *domain.EmailCustomerAssociation) error
	ListCustomerAssociationsByThread(ctx context.Context, orgID int64, threadID int64) ([]domain.EmailCustomerAssociation, error)
	ListThreadsByCustomer(ctx context.Context, orgID int64, customerID int64) ([]domain.EmailThread, error)
	DeleteCustomerAssociation(ctx context.Context, orgID int64, threadID int64, customerID int64) error

	CreateRFQAssociation(ctx context.Context, assoc *domain.EmailRFQAssociation) error
	ListRFQAssociationsByThread(ctx context.Context, orgID int64, threadID int64) ([]domain.EmailRFQAssociation, error)
	ListThreadsByRFQ(ctx context.Context, orgID int64, rfqID int64) ([]domain.EmailThread, error)
	DeleteRFQAssociation(ctx context.Context, orgID int64, threadID int64, rfqID int64) error

	// CRM Entity Ownership & Verification
	VerifyLeadOwnership(ctx context.Context, orgID int64, leadID int64) (bool, error)
	VerifyCustomerOwnership(ctx context.Context, orgID int64, customerID int64) (bool, error)
	VerifyRFQOwnership(ctx context.Context, orgID int64, rfqID int64) (bool, error)

	// CRM Search Operations
	SearchLeads(ctx context.Context, orgID int64, query string, limit int) ([]domain.CRMEntitySearchResult, error)
	SearchCustomers(ctx context.Context, orgID int64, query string, limit int) ([]domain.CRMEntitySearchResult, error)
	SearchRFQs(ctx context.Context, orgID int64, query string, limit int) ([]domain.CRMEntitySearchResult, error)

	// Automatic Suggestion Matching
	FindLeadSuggestionsByEmails(ctx context.Context, orgID int64, emails []string) ([]domain.CRMAssociationSuggestion, error)
	FindCustomerSuggestionsByEmails(ctx context.Context, orgID int64, emails []string) ([]domain.CRMAssociationSuggestion, error)
	FindCustomerSuggestionsByDomain(ctx context.Context, orgID int64, domain string) ([]domain.CRMAssociationSuggestion, error)
	FindRFQSuggestionsByReferences(ctx context.Context, orgID int64, refs []string, rfqIDs []int64) ([]domain.CRMAssociationSuggestion, error)
	FindRFQsByCorridorAndCustomer(ctx context.Context, orgID int64, customerID int64, origin string, destination string) ([]domain.CRMAssociationSuggestion, error)

	// Shipment Change Detection Operations (Task 13 Phase 5 & Task 14)
	CreateShipmentChange(ctx context.Context, sc *domain.ShipmentChange) error
	ListShipmentChangesByRFQ(ctx context.Context, orgID int64, rfqID int64) ([]domain.ShipmentChange, error)
	ListShipmentChangesByThread(ctx context.Context, orgID int64, threadID int64) ([]domain.ShipmentChange, error)
	GetShipmentChangeByID(ctx context.Context, orgID int64, id int64) (*domain.ShipmentChange, error)
	UpdateShipmentChangeStatus(ctx context.Context, orgID int64, id int64, status string, reviewerUserID int64, applied bool) error
	UpdateShipmentChangeValue(ctx context.Context, orgID int64, id int64, newValue string) error
	ApplyShipmentChangeToRFQ(ctx context.Context, orgID int64, rfqID int64, fieldName string, newValue string) error

	// RFQ Lifecycle & Quotation Operations (Task 14)
	GetRFQQuotationDetails(ctx context.Context, orgID int64, rfqID int64, quoteID int64) (*domain.PrepareQuotationDraftResponse, error)

	// AI Insights & RFQ Extraction Operations
	UpsertAIInsight(ctx context.Context, insight *domain.AIInsight) error
	GetAIInsightByMessageID(ctx context.Context, orgID int64, messageID int64) (*domain.AIInsight, error)
	GetAIInsightsByThreadID(ctx context.Context, orgID int64, threadID int64) ([]domain.AIInsight, error)
	UpdateAIInsightReviewStatus(ctx context.Context, orgID int64, insightID int64, reviewStatus string, createdRfqID *int32) error
	GetUnprocessedMessagesForAI(ctx context.Context, limit int) ([]domain.EmailMessage, error)
	GetDB() *sqlx.DB

	// Email Settings & Configuration Operations (Task 11)
	GetEmailSettings(ctx context.Context, orgID int64) (*domain.EmailSettings, error)
	UpsertEmailSettings(ctx context.Context, settings *domain.EmailSettings) error
	GetAIProcessingActivity(ctx context.Context, orgID int64) (*domain.AIProcessingActivity, error)
	UpdateAccountProcessingEnabled(ctx context.Context, orgID int64, accountID int64, enabled bool) error
	UpdateAccountConfiguration(ctx context.Context, orgID int64, accountID int64, displayName string, accessLevel string, roles []string, processingEnabled bool) error

	// Operational Analytics & Monitoring (Task 17)
	GetOperationalAnalytics(ctx context.Context, orgID int64) (*domain.OperationalAnalytics, error)
	ListRecentWebhookEvents(ctx context.Context, orgID int64, limit int) ([]domain.WebhookEventSummary, error)
	ListRecentOutboundOperations(ctx context.Context, orgID int64, limit int) ([]domain.OutboundOperationSummary, error)
}

type mysqlRepository struct {
	db *sqlx.DB
}

// NewRepository creates a new communications repository instance.
func NewRepository(db *sqlx.DB) Repository {
	return &mysqlRepository{db: db}
}

// -----------------------------------------------------------------------------
// Account Operations
// -----------------------------------------------------------------------------

func (r *mysqlRepository) CreateAccount(ctx context.Context, a *domain.EmailAccount) error {
	if err := a.Validate(); err != nil {
		return err
	}
	allowedRolesJSON, err := json.Marshal(a.AllowedRoles)
	if err != nil {
		allowedRolesJSON = []byte("[]")
	}

	query := `
		INSERT INTO comm_accounts (
			org_id, user_id, provider, email_address, display_name,
			access_level, allowed_roles, status, is_primary, processing_enabled,
			access_token_encrypted, refresh_token_encrypted, token_expires_at,
			oauth_scopes, provider_account_id, last_synced_at, last_sync_error,
			created_at, updated_at
		) VALUES (
			?, ?, ?, ?, ?,
			?, ?, ?, ?, ?,
			?, ?, ?,
			?, ?, ?, ?,
			NOW(), NOW()
		)
	`
	res, err := r.db.ExecContext(ctx, query,
		a.OrgID, a.UserID, a.Provider, a.EmailAddress, a.DisplayName,
		a.AccessLevel, string(allowedRolesJSON), a.Status, a.IsPrimary, a.ProcessingEnabled,
		a.AccessTokenEncrypted, a.RefreshTokenEncrypted, a.TokenExpiresAt,
		a.OAuthScopes, a.ProviderAccountID, a.LastSyncedAt, a.LastSyncError,
	)
	if err != nil {
		return err
	}
	id, err := res.LastInsertId()
	if err != nil {
		return err
	}
	a.ID = id
	return nil
}

func (r *mysqlRepository) GetAccountByID(ctx context.Context, orgID int64, id int64) (*domain.EmailAccount, error) {
	query := `
		SELECT id, org_id, user_id, provider, email_address, display_name,
		       access_level, allowed_roles, status, is_primary, processing_enabled,
		       access_token_encrypted, refresh_token_encrypted, token_expires_at,
		       oauth_scopes, provider_account_id, last_synced_at, last_sync_error,
		       created_at, updated_at
		FROM comm_accounts
		WHERE org_id = ? AND id = ?
	`
	var a domain.EmailAccount
	err := r.db.GetContext(ctx, &a, query, orgID, id)
	if err != nil {
		if errors.Is(err, sql.ErrNoRows) {
			return nil, domain.ErrAccountNotFound
		}
		return nil, err
	}
	return &a, nil
}

// ClearMessageContent drops the body of a message the triage skipped as not
// freight-related, so LogisticsHQ keeps no content of personal mail.
// shortcut: a later full re-sync of the same message stores its body again until it is re-triaged; add a check in UpsertMessage if that matters.
func (r *mysqlRepository) ClearMessageContent(ctx context.Context, orgID int64, messageID int64) error {
	if _, err := r.db.ExecContext(ctx, `UPDATE comm_messages SET body_text = NULL, body_html = NULL, body_snippet = '' WHERE org_id = ? AND id = ?`, orgID, messageID); err != nil {
		return err
	}
	// The thread keeps a preview copied from the body: blank it too unless the thread has freight mail.
	_, err := r.db.ExecContext(ctx, `
		UPDATE comm_threads SET snippet = ''
		WHERE org_id = ? AND id = (SELECT m.thread_id FROM comm_messages m WHERE m.org_id = ? AND m.id = ?)
		  AND NOT EXISTS (SELECT 1 FROM comm_ai_insights fi WHERE fi.org_id = comm_threads.org_id AND fi.thread_id = comm_threads.id AND fi.is_logistics_related = TRUE)`,
		orgID, orgID, messageID)
	return err
}

// MailboxAllowed reports whether LogisticsHQ may read this mailbox: it is the
// login email of an active team member, or it is a shared (non-private) mailbox
// connected by an active admin, such as rfq@company.
func (r *mysqlRepository) MailboxAllowed(ctx context.Context, orgID, ownerUserID int64, email, accessLevel string) (bool, error) {
	var ok bool
	err := r.db.GetContext(ctx, &ok, `
		SELECT EXISTS (
			SELECT 1 FROM org_members om JOIN users u ON u.id = om.user_id
			WHERE om.org_id = ? AND om.status = 'ACTIVE' AND LOWER(u.email) = LOWER(?)
		) OR (? <> ? AND EXISTS (
			SELECT 1 FROM org_members om JOIN roles ro ON ro.id = om.role_id
			WHERE om.org_id = ? AND om.user_id = ? AND om.status = 'ACTIVE' AND ro.name IN ('SUPER_ADMIN', 'ADMIN')
		))`, orgID, strings.TrimSpace(email), accessLevel, domain.AccessLevelPrivate, orgID, ownerUserID)
	return ok, err
}

func (r *mysqlRepository) GetAccountByEmail(ctx context.Context, orgID int64, email string) (*domain.EmailAccount, error) {
	query := `
		SELECT id, org_id, user_id, provider, email_address, display_name,
		       access_level, allowed_roles, status, is_primary, processing_enabled,
		       access_token_encrypted, refresh_token_encrypted, token_expires_at,
		       oauth_scopes, provider_account_id, last_synced_at, last_sync_error,
		       created_at, updated_at
		FROM comm_accounts
		WHERE org_id = ? AND email_address = ?
	`
	var a domain.EmailAccount
	err := r.db.GetContext(ctx, &a, query, orgID, email)
	if err != nil {
		if errors.Is(err, sql.ErrNoRows) {
			return nil, domain.ErrAccountNotFound
		}
		return nil, err
	}
	return &a, nil
}

func (r *mysqlRepository) GetAccountByEmailGlobal(ctx context.Context, email string) (*domain.EmailAccount, error) {
	query := `
		SELECT id, org_id, user_id, provider, email_address, display_name,
		       access_level, allowed_roles, status, is_primary, processing_enabled,
		       access_token_encrypted, refresh_token_encrypted, token_expires_at,
		       oauth_scopes, provider_account_id, last_synced_at, last_sync_error,
		       created_at, updated_at
		FROM comm_accounts
		WHERE email_address = ? AND status = 'ACTIVE'
		ORDER BY id ASC
		LIMIT 1
	`
	var a domain.EmailAccount
	err := r.db.GetContext(ctx, &a, query, email)
	if err != nil {
		if errors.Is(err, sql.ErrNoRows) {
			return nil, domain.ErrAccountNotFound
		}
		return nil, err
	}
	return &a, nil
}

func (r *mysqlRepository) ListAccountsForOrg(ctx context.Context, orgID int64) ([]domain.EmailAccount, error) {
	query := `
		SELECT id, org_id, user_id, provider, email_address, display_name,
		       access_level, allowed_roles, status, is_primary, processing_enabled,
		       access_token_encrypted, refresh_token_encrypted, token_expires_at,
		       oauth_scopes, provider_account_id, last_synced_at, last_sync_error,
		       created_at, updated_at
		FROM comm_accounts
		WHERE org_id = ?
		ORDER BY is_primary DESC, id ASC
	`
	var list []domain.EmailAccount
	err := r.db.SelectContext(ctx, &list, query, orgID)
	if err != nil {
		return nil, err
	}
	return list, nil
}

func (r *mysqlRepository) ListAccountsForUser(ctx context.Context, orgID int64, userID int64) ([]domain.EmailAccount, error) {
	query := `
		SELECT id, org_id, user_id, provider, email_address, display_name,
		       access_level, allowed_roles, status, is_primary, processing_enabled,
		       access_token_encrypted, refresh_token_encrypted, token_expires_at,
		       oauth_scopes, provider_account_id, last_synced_at, last_sync_error,
		       created_at, updated_at
		FROM comm_accounts
		WHERE org_id = ? AND (user_id = ? OR access_level IN ('SHARED_TEAM', 'ORGANIZATION'))
		ORDER BY is_primary DESC, id ASC
	`
	var list []domain.EmailAccount
	err := r.db.SelectContext(ctx, &list, query, orgID, userID)
	if err != nil {
		return nil, err
	}
	return list, nil
}

func (r *mysqlRepository) ListAllActiveAccounts(ctx context.Context) ([]domain.EmailAccount, error) {
	query := `
		SELECT id, org_id, user_id, provider, email_address, display_name,
		       access_level, allowed_roles, status, is_primary, processing_enabled,
		       access_token_encrypted, refresh_token_encrypted, token_expires_at,
		       oauth_scopes, provider_account_id, last_synced_at, last_sync_error,
		       created_at, updated_at
		FROM comm_accounts
		WHERE status IN ('CONNECTED', 'SYNCING')
		ORDER BY id ASC
	`
	var list []domain.EmailAccount
	err := r.db.SelectContext(ctx, &list, query)
	if err != nil {
		return nil, err
	}
	return list, nil
}

func (r *mysqlRepository) UpdateAccount(ctx context.Context, a *domain.EmailAccount) error {
	allowedRolesJSON, err := json.Marshal(a.AllowedRoles)
	if err != nil {
		allowedRolesJSON = []byte("[]")
	}

	query := `
		UPDATE comm_accounts
		SET display_name = ?,
		    access_level = ?,
		    allowed_roles = ?,
		    status = ?,
		    is_primary = ?,
		    provider_account_id = ?,
		    last_synced_at = ?,
		    last_sync_error = ?,
		    updated_at = NOW()
		WHERE org_id = ? AND id = ?
	`
	_, err = r.db.ExecContext(ctx, query,
		a.DisplayName, a.AccessLevel, string(allowedRolesJSON),
		a.Status, a.IsPrimary, a.ProviderAccountID,
		a.LastSyncedAt, a.LastSyncError, a.OrgID, a.ID,
	)
	return err
}

func (r *mysqlRepository) UpdateAccountStatus(ctx context.Context, orgID int64, id int64, status string, syncError *string) error {
	query := `
		UPDATE comm_accounts
		SET status = ?,
		    last_sync_error = ?,
		    updated_at = NOW()
		WHERE org_id = ? AND id = ?
	`
	_, err := r.db.ExecContext(ctx, query, status, syncError, orgID, id)
	return err
}

func (r *mysqlRepository) UpdateAccountSyncStats(ctx context.Context, orgID int64, id int64, status string, syncError *string, retryCount int, lastAttemptAt *time.Time, lastSuccessAt *time.Time) error {
	query := `
		UPDATE comm_accounts
		SET status = ?,
		    last_sync_error = ?,
		    sync_retry_count = ?,
		    last_sync_attempt_at = COALESCE(?, last_sync_attempt_at),
		    last_synced_at = COALESCE(?, last_synced_at),
		    updated_at = NOW()
		WHERE org_id = ? AND id = ?
	`
	_, err := r.db.ExecContext(ctx, query, status, syncError, retryCount, lastAttemptAt, lastSuccessAt, orgID, id)
	return err
}

func (r *mysqlRepository) UpdateAccountTokens(ctx context.Context, orgID int64, id int64, accessTokenEnc *string, refreshTokenEnc *string, expiresAt *time.Time) error {
	query := `
		UPDATE comm_accounts
		SET access_token_encrypted = ?,
		    refresh_token_encrypted = ?,
		    token_expires_at = ?,
		    updated_at = NOW()
		WHERE org_id = ? AND id = ?
	`
	_, err := r.db.ExecContext(ctx, query, accessTokenEnc, refreshTokenEnc, expiresAt, orgID, id)
	return err
}

func (r *mysqlRepository) DeleteAccount(ctx context.Context, orgID int64, id int64) error {
	query := `DELETE FROM comm_accounts WHERE org_id = ? AND id = ?`
	res, err := r.db.ExecContext(ctx, query, orgID, id)
	if err != nil {
		return err
	}
	rows, err := res.RowsAffected()
	if err != nil {
		return err
	}
	if rows == 0 {
		return domain.ErrAccountNotFound
	}
	return nil
}

// -----------------------------------------------------------------------------
// Folder Operations
// -----------------------------------------------------------------------------

func (r *mysqlRepository) UpsertFolder(ctx context.Context, f *domain.EmailFolder) error {
	query := `
		INSERT INTO comm_folders (
			account_id, org_id, provider_folder_id, display_name,
			folder_type, parent_folder_id, total_item_count, unread_item_count,
			sync_cursor, last_synced_at, created_at, updated_at
		) VALUES (
			?, ?, ?, ?,
			?, ?, ?, ?,
			?, ?, NOW(), NOW()
		)
		ON DUPLICATE KEY UPDATE
			display_name = VALUES(display_name),
			folder_type = VALUES(folder_type),
			parent_folder_id = VALUES(parent_folder_id),
			total_item_count = VALUES(total_item_count),
			unread_item_count = VALUES(unread_item_count),
			sync_cursor = COALESCE(VALUES(sync_cursor), sync_cursor),
			last_synced_at = COALESCE(VALUES(last_synced_at), last_synced_at),
			updated_at = NOW()
	`
	res, err := r.db.ExecContext(ctx, query,
		f.AccountID, f.OrgID, f.ProviderFolderID, f.DisplayName,
		f.FolderType, f.ParentFolderID, f.TotalItemCount, f.UnreadItemCount,
		f.SyncCursor, f.LastSyncedAt,
	)
	if err != nil {
		return err
	}
	if f.ID == 0 {
		id, _ := res.LastInsertId()
		if id > 0 {
			f.ID = id
		}
	}
	return nil
}

func (r *mysqlRepository) GetFolderByID(ctx context.Context, orgID int64, id int64) (*domain.EmailFolder, error) {
	query := `
		SELECT id, account_id, org_id, provider_folder_id, display_name,
		       folder_type, parent_folder_id, total_item_count, unread_item_count,
		       sync_cursor, last_synced_at, created_at, updated_at
		FROM comm_folders
		WHERE org_id = ? AND id = ?
	`
	var f domain.EmailFolder
	err := r.db.GetContext(ctx, &f, query, orgID, id)
	if err != nil {
		if errors.Is(err, sql.ErrNoRows) {
			return nil, domain.ErrFolderNotFound
		}
		return nil, err
	}
	return &f, nil
}

func (r *mysqlRepository) GetFolderByProviderID(ctx context.Context, orgID int64, accountID int64, providerFolderID string) (*domain.EmailFolder, error) {
	query := `
		SELECT id, account_id, org_id, provider_folder_id, display_name,
		       folder_type, parent_folder_id, total_item_count, unread_item_count,
		       sync_cursor, last_synced_at, created_at, updated_at
		FROM comm_folders
		WHERE org_id = ? AND account_id = ? AND provider_folder_id = ?
	`
	var f domain.EmailFolder
	err := r.db.GetContext(ctx, &f, query, orgID, accountID, providerFolderID)
	if err != nil {
		if errors.Is(err, sql.ErrNoRows) {
			return nil, domain.ErrFolderNotFound
		}
		return nil, err
	}
	return &f, nil
}

func (r *mysqlRepository) ListFoldersByAccount(ctx context.Context, orgID int64, accountID int64) ([]domain.EmailFolder, error) {
	query := `
		SELECT id, account_id, org_id, provider_folder_id, display_name,
		       folder_type, parent_folder_id, total_item_count, unread_item_count,
		       sync_cursor, last_synced_at, created_at, updated_at
		FROM comm_folders
		WHERE org_id = ? AND account_id = ?
		ORDER BY 
			CASE folder_type
				WHEN 'INBOX' THEN 1
				WHEN 'SENT' THEN 2
				WHEN 'DRAFTS' THEN 3
				WHEN 'ARCHIVE' THEN 4
				WHEN 'TRASH' THEN 5
				ELSE 6
			END, display_name ASC
	`
	var folders []domain.EmailFolder
	err := r.db.SelectContext(ctx, &folders, query, orgID, accountID)
	if err != nil {
		return nil, err
	}
	return folders, nil
}

func (r *mysqlRepository) UpdateFolderSyncCursor(ctx context.Context, orgID int64, folderID int64, cursor string, syncTime time.Time) error {
	query := `
		UPDATE comm_folders
		SET sync_cursor = ?,
		    last_synced_at = ?,
		    updated_at = NOW()
		WHERE org_id = ? AND id = ?
	`
	_, err := r.db.ExecContext(ctx, query, cursor, syncTime, orgID, folderID)
	return err
}

// -----------------------------------------------------------------------------
// Thread Operations
// -----------------------------------------------------------------------------

func (r *mysqlRepository) UpsertThread(ctx context.Context, t *domain.EmailThread) error {
	query := `
		INSERT INTO comm_threads (
			account_id, org_id, provider_thread_id, subject,
			snippet, first_message_at, last_message_at, message_count,
			unread_count, has_attachments, is_archived, is_starred,
			created_at, updated_at
		) VALUES (
			?, ?, ?, ?,
			?, ?, ?, ?,
			?, ?, ?, ?,
			NOW(), NOW()
		)
		ON DUPLICATE KEY UPDATE
			subject = VALUES(subject),
			snippet = VALUES(snippet),
			last_message_at = VALUES(last_message_at),
			message_count = VALUES(message_count),
			unread_count = VALUES(unread_count),
			has_attachments = VALUES(has_attachments),
			updated_at = NOW()
	`
	res, err := r.db.ExecContext(ctx, query,
		t.AccountID, t.OrgID, t.ProviderThreadID, t.Subject,
		t.Snippet, t.FirstMessageAt, t.LastMessageAt, t.MessageCount,
		t.UnreadCount, t.HasAttachments, t.IsArchived, t.IsStarred,
	)
	if err != nil {
		return err
	}
	if t.ID == 0 {
		id, _ := res.LastInsertId()
		if id > 0 {
			t.ID = id
		}
	}
	return nil
}

func (r *mysqlRepository) GetThreadByID(ctx context.Context, orgID int64, id int64) (*domain.EmailThread, error) {
	query := `
		SELECT id, account_id, org_id, provider_thread_id, subject,
		       snippet, first_message_at, last_message_at, message_count,
		       unread_count, has_attachments, is_archived, is_starred, is_trashed,
		       created_at, updated_at
		FROM comm_threads
		WHERE org_id = ? AND id = ?
	`
	var t domain.EmailThread
	err := r.db.GetContext(ctx, &t, query, orgID, id)
	if err != nil {
		if errors.Is(err, sql.ErrNoRows) {
			return nil, domain.ErrThreadNotFound
		}
		return nil, err
	}
	return &t, nil
}

func (r *mysqlRepository) GetThreadByProviderID(ctx context.Context, orgID int64, accountID int64, providerThreadID string) (*domain.EmailThread, error) {
	query := `
		SELECT id, account_id, org_id, provider_thread_id, subject,
		       snippet, first_message_at, last_message_at, message_count,
		       unread_count, has_attachments, is_archived, is_starred,
		       created_at, updated_at
		FROM comm_threads
		WHERE org_id = ? AND account_id = ? AND provider_thread_id = ?
	`
	var t domain.EmailThread
	err := r.db.GetContext(ctx, &t, query, orgID, accountID, providerThreadID)
	if err != nil {
		if errors.Is(err, sql.ErrNoRows) {
			return nil, domain.ErrThreadNotFound
		}
		return nil, err
	}
	return &t, nil
}

func (r *mysqlRepository) ListThreadsByAccount(ctx context.Context, orgID int64, accountID int64, folderID *int64, limit int, offset int) ([]domain.EmailThread, error) {
	if limit <= 0 {
		limit = 50
	}
	if offset < 0 {
		offset = 0
	}

	var query string
	var args []interface{}

	if folderID != nil {
		query = `
			SELECT t.id, t.account_id, t.org_id, t.provider_thread_id, t.subject,
			       t.snippet, t.first_message_at, t.last_message_at, t.message_count,
			       t.unread_count, t.has_attachments, t.is_archived, t.is_starred,
			       t.created_at, t.updated_at,
			       COALESCE((SELECT sm.sender_name FROM comm_messages sm WHERE sm.thread_id = t.id ORDER BY sm.received_at DESC LIMIT 1), '') AS sender_name,
			       COALESCE((SELECT sm.sender_email FROM comm_messages sm WHERE sm.thread_id = t.id ORDER BY sm.received_at DESC LIMIT 1), '') AS sender_email
			FROM comm_threads t
			WHERE t.org_id = ? AND t.account_id = ?
			  AND EXISTS (
			      SELECT 1 FROM comm_messages m 
			      WHERE m.folder_id = ? AND m.thread_id = t.id
			  )
			  AND (NOT EXISTS (SELECT 1 FROM comm_ai_insights nf WHERE nf.org_id = t.org_id AND nf.thread_id = t.id AND nf.processing_status = 'EXCLUDED') OR EXISTS (SELECT 1 FROM comm_ai_insights fi WHERE fi.org_id = t.org_id AND fi.thread_id = t.id AND fi.is_logistics_related = TRUE))
			ORDER BY t.last_message_at DESC
			LIMIT ? OFFSET ?
		`
		args = []interface{}{orgID, accountID, *folderID, limit, offset}
	} else {
		query = `
			SELECT t.id, t.account_id, t.org_id, t.provider_thread_id, t.subject,
			       t.snippet, t.first_message_at, t.last_message_at, t.message_count,
			       t.unread_count, t.has_attachments, t.is_archived, t.is_starred,
			       t.created_at, t.updated_at,
			       COALESCE((SELECT sm.sender_name FROM comm_messages sm WHERE sm.thread_id = t.id ORDER BY sm.received_at DESC LIMIT 1), '') AS sender_name,
			       COALESCE((SELECT sm.sender_email FROM comm_messages sm WHERE sm.thread_id = t.id ORDER BY sm.received_at DESC LIMIT 1), '') AS sender_email
			FROM comm_threads t
			WHERE t.org_id = ? AND t.account_id = ?
			  AND (NOT EXISTS (SELECT 1 FROM comm_ai_insights nf WHERE nf.org_id = t.org_id AND nf.thread_id = t.id AND nf.processing_status = 'EXCLUDED') OR EXISTS (SELECT 1 FROM comm_ai_insights fi WHERE fi.org_id = t.org_id AND fi.thread_id = t.id AND fi.is_logistics_related = TRUE))
			ORDER BY t.last_message_at DESC
			LIMIT ? OFFSET ?
		`
		args = []interface{}{orgID, accountID, limit, offset}
	}

	var threads []domain.EmailThread
	err := r.db.SelectContext(ctx, &threads, query, args...)
	if err != nil {
		return nil, err
	}
	return threads, nil
}

func (r *mysqlRepository) FilterThreadsByAccount(ctx context.Context, orgID int64, accountID int64, filter domain.ThreadFilter) ([]domain.EmailThread, error) {
	limit := filter.Limit
	if limit <= 0 {
		limit = 50
	}
	if limit > 100 {
		limit = 100
	}
	offset := filter.Offset
	if offset < 0 {
		offset = 0
	}

	// Threads the triage marked as not freight (personal, newsletters) are hidden;
	// mail not sorted yet still shows, so a stalled or switched-off triage hides nothing.
	whereClauses := []string{"t.org_id = ?", "t.account_id = ?", "(NOT EXISTS (SELECT 1 FROM comm_ai_insights nf WHERE nf.org_id = t.org_id AND nf.thread_id = t.id AND nf.processing_status = 'EXCLUDED') OR EXISTS (SELECT 1 FROM comm_ai_insights fi WHERE fi.org_id = t.org_id AND fi.thread_id = t.id AND fi.is_logistics_related = TRUE))"}
	args := []interface{}{orgID, accountID}

	useJoinMessage := false
	if filter.FolderID != nil {
		useJoinMessage = true
		switch filter.FolderType {
		case domain.FolderTypeArchive:
			whereClauses = append(whereClauses, "(m.folder_id = ? OR t.is_archived = TRUE)")
		case domain.FolderTypeTrash:
			whereClauses = append(whereClauses, "(m.folder_id = ? OR t.is_trashed = TRUE)")
		default:
			whereClauses = append(whereClauses, "m.folder_id = ?")
		}
		args = append(args, *filter.FolderID)
	}
	// Trashed mail shows only in Trash; archived mail leaves the Inbox.
	if filter.FolderType != domain.FolderTypeTrash {
		whereClauses = append(whereClauses, "t.is_trashed = FALSE")
	}
	if filter.FolderType == domain.FolderTypeInbox {
		whereClauses = append(whereClauses, "t.is_archived = FALSE")
	}
	if filter.LabelID != nil {
		whereClauses = append(whereClauses, "EXISTS (SELECT 1 FROM comm_thread_labels tl WHERE tl.thread_id = t.id AND tl.label_id = ?)")
		args = append(args, *filter.LabelID)
	}

	if strings.TrimSpace(filter.SearchQuery) != "" {
		useJoinMessage = true
		likePattern := "%" + strings.TrimSpace(filter.SearchQuery) + "%"
		whereClauses = append(whereClauses, "(t.subject LIKE ? OR t.snippet LIKE ? OR m.sender_name LIKE ? OR m.sender_email LIKE ?)")
		args = append(args, likePattern, likePattern, likePattern, likePattern)
	}

	if filter.UnreadOnly {
		whereClauses = append(whereClauses, "t.unread_count > 0")
	}

	if filter.IsStarred != nil {
		whereClauses = append(whereClauses, "t.is_starred = ?")
		args = append(args, *filter.IsStarred)
	}

	if filter.IsArchived != nil {
		whereClauses = append(whereClauses, "t.is_archived = ?")
		args = append(args, *filter.IsArchived)
	}

	if filter.HasAttachments != nil {
		whereClauses = append(whereClauses, "t.has_attachments = ?")
		args = append(args, *filter.HasAttachments)
	}

	sortOrder := "t.last_message_at DESC"
	switch filter.SortBy {
	case "date_asc":
		sortOrder = "t.last_message_at ASC"
	case "unread_desc":
		sortOrder = "t.unread_count DESC, t.last_message_at DESC"
	}

	var query string
	if useJoinMessage {
		query = fmt.Sprintf(`
			SELECT DISTINCT t.id, t.account_id, t.org_id, t.provider_thread_id, t.subject,
			       t.snippet, t.first_message_at, t.last_message_at, t.message_count,
			       t.unread_count, t.has_attachments, t.is_archived, t.is_starred, t.is_trashed,
			       t.created_at, t.updated_at,
			       COALESCE((SELECT sm.sender_name FROM comm_messages sm WHERE sm.thread_id = t.id ORDER BY sm.received_at DESC LIMIT 1), '') AS sender_name,
			       COALESCE((SELECT sm.sender_email FROM comm_messages sm WHERE sm.thread_id = t.id ORDER BY sm.received_at DESC LIMIT 1), '') AS sender_email
			FROM comm_threads t
			JOIN comm_messages m ON m.thread_id = t.id
			WHERE %s
			ORDER BY %s
			LIMIT ? OFFSET ?
		`, strings.Join(whereClauses, " AND "), sortOrder)
	} else {
		query = fmt.Sprintf(`
			SELECT t.id, t.account_id, t.org_id, t.provider_thread_id, t.subject,
			       t.snippet, t.first_message_at, t.last_message_at, t.message_count,
			       t.unread_count, t.has_attachments, t.is_archived, t.is_starred, t.is_trashed,
			       t.created_at, t.updated_at,
			       COALESCE((SELECT sm.sender_name FROM comm_messages sm WHERE sm.thread_id = t.id ORDER BY sm.received_at DESC LIMIT 1), '') AS sender_name,
			       COALESCE((SELECT sm.sender_email FROM comm_messages sm WHERE sm.thread_id = t.id ORDER BY sm.received_at DESC LIMIT 1), '') AS sender_email
			FROM comm_threads t
			WHERE %s
			ORDER BY %s
			LIMIT ? OFFSET ?
		`, strings.Join(whereClauses, " AND "), sortOrder)
	}

	args = append(args, limit, offset)

	var threads []domain.EmailThread
	err := r.db.SelectContext(ctx, &threads, query, args...)
	if err != nil {
		return nil, err
	}
	return threads, nil
}

func (r *mysqlRepository) UpdateThreadArchiveStatus(ctx context.Context, orgID int64, id int64, isArchived bool) error {
	query := `UPDATE comm_threads SET is_archived = ?, updated_at = NOW() WHERE org_id = ? AND id = ?`
	_, err := r.db.ExecContext(ctx, query, isArchived, orgID, id)
	return err
}

func (r *mysqlRepository) UpdateThreadTrashStatus(ctx context.Context, orgID int64, id int64, isTrashed bool) error {
	_, err := r.db.ExecContext(ctx, `UPDATE comm_threads SET is_trashed = ?, updated_at = NOW() WHERE org_id = ? AND id = ?`, isTrashed, orgID, id)
	return err
}

// ListLabels returns the mailbox's labels with how many threads outside Trash carry each.
func (r *mysqlRepository) ListLabels(ctx context.Context, orgID int64, accountID int64) ([]domain.EmailLabel, error) {
	var labels []domain.EmailLabel
	err := r.db.SelectContext(ctx, &labels, `
		SELECT l.id, l.org_id, l.account_id, l.name, l.color, l.created_at,
		       (SELECT COUNT(*) FROM comm_thread_labels tl JOIN comm_threads t ON t.id = tl.thread_id
		         WHERE tl.label_id = l.id AND t.is_trashed = FALSE) AS thread_count
		FROM comm_labels l
		WHERE l.org_id = ? AND l.account_id = ?
		ORDER BY l.created_at, l.id`, orgID, accountID)
	return labels, err
}

// CreateLabel adds a label; a name the mailbox already has returns that label instead.
func (r *mysqlRepository) CreateLabel(ctx context.Context, l *domain.EmailLabel) error {
	_, err := r.db.ExecContext(ctx, `INSERT INTO comm_labels (org_id, account_id, name, color) VALUES (?, ?, ?, ?)
		ON DUPLICATE KEY UPDATE id = id`, l.OrgID, l.AccountID, l.Name, l.Color)
	if err != nil {
		return err
	}
	return r.db.GetContext(ctx, l, `SELECT id, org_id, account_id, name, color, created_at, 0 AS thread_count
		FROM comm_labels WHERE org_id = ? AND account_id = ? AND name = ?`, l.OrgID, l.AccountID, l.Name)
}

// SetThreadLabels replaces the thread's labels in one transaction.
func (r *mysqlRepository) SetThreadLabels(ctx context.Context, orgID int64, threadID int64, labelIDs []int64) error {
	tx, err := r.db.BeginTxx(ctx, nil)
	if err != nil {
		return err
	}
	defer tx.Rollback()
	if _, err := tx.ExecContext(ctx, `DELETE FROM comm_thread_labels WHERE org_id = ? AND thread_id = ?`, orgID, threadID); err != nil {
		return err
	}
	for _, id := range labelIDs {
		if _, err := tx.ExecContext(ctx, `INSERT IGNORE INTO comm_thread_labels (thread_id, label_id, org_id) VALUES (?, ?, ?)`, threadID, id, orgID); err != nil {
			return err
		}
	}
	return tx.Commit()
}

// LabelsForThreads returns label ids per thread in one query, for list views.
func (r *mysqlRepository) LabelsForThreads(ctx context.Context, orgID int64, threadIDs []int64) (map[int64][]int64, error) {
	out := map[int64][]int64{}
	if len(threadIDs) == 0 {
		return out, nil
	}
	query, args, err := sqlx.In(`SELECT thread_id, label_id FROM comm_thread_labels WHERE org_id = ? AND thread_id IN (?) ORDER BY label_id`, orgID, threadIDs)
	if err != nil {
		return nil, err
	}
	var rows []struct {
		ThreadID int64 `db:"thread_id"`
		LabelID  int64 `db:"label_id"`
	}
	if err := r.db.SelectContext(ctx, &rows, r.db.Rebind(query), args...); err != nil {
		return nil, err
	}
	for _, row := range rows {
		out[row.ThreadID] = append(out[row.ThreadID], row.LabelID)
	}
	return out, nil
}

func (r *mysqlRepository) UpdateThreadStarStatus(ctx context.Context, orgID int64, id int64, isStarred bool) error {
	query := `UPDATE comm_threads SET is_starred = ?, updated_at = NOW() WHERE org_id = ? AND id = ?`
	_, err := r.db.ExecContext(ctx, query, isStarred, orgID, id)
	return err
}

func (r *mysqlRepository) RecomputeThreadStats(ctx context.Context, orgID int64, threadID int64) error {
	query := `
		UPDATE comm_threads t
		SET message_count = (
				SELECT COUNT(*) FROM comm_messages m WHERE m.org_id = ? AND m.thread_id = ?
			),
			unread_count = (
				SELECT COUNT(*) FROM comm_messages m WHERE m.org_id = ? AND m.thread_id = ? AND m.is_read = FALSE
			),
			has_attachments = (
				SELECT COALESCE(MAX(m.has_attachments), FALSE) FROM comm_messages m WHERE m.org_id = ? AND m.thread_id = ?
			),
			last_message_at = (
				SELECT COALESCE(MAX(m.received_at), t.last_message_at) FROM comm_messages m WHERE m.org_id = ? AND m.thread_id = ?
			),
			updated_at = NOW()
		WHERE t.org_id = ? AND t.id = ?
	`
	_, err := r.db.ExecContext(ctx, query,
		orgID, threadID,
		orgID, threadID,
		orgID, threadID,
		orgID, threadID,
		orgID, threadID,
	)
	return err
}

// -----------------------------------------------------------------------------
// Message Operations
// -----------------------------------------------------------------------------

func (r *mysqlRepository) UpsertMessage(ctx context.Context, m *domain.EmailMessage) error {
	recipientsJSON, err := json.Marshal(m.Recipients)
	if err != nil {
		recipientsJSON = []byte("[]")
	}

	var ccJSON *string
	if len(m.CCRecipients) > 0 {
		b, err := json.Marshal(m.CCRecipients)
		if err == nil {
			s := string(b)
			ccJSON = &s
		}
	}

	var bccJSON *string
	if len(m.BCCRecipients) > 0 {
		b, err := json.Marshal(m.BCCRecipients)
		if err == nil {
			s := string(b)
			bccJSON = &s
		}
	}

	query := `
		INSERT INTO comm_messages (
			account_id, thread_id, folder_id, org_id, provider_message_id,
			internet_message_id, conversation_index, sender_name, sender_email,
			recipients, cc_recipients, bcc_recipients, subject, body_snippet,
			body_text, body_html, has_attachments, is_read, is_draft,
			sent_at, received_at, in_reply_to, references_header, created_at
		) VALUES (
			?, ?, ?, ?, ?,
			?, ?, ?, ?,
			?, ?, ?, ?, ?,
			?, ?, ?, ?, ?,
			?, ?, ?, ?, NOW()
		)
		ON DUPLICATE KEY UPDATE
			folder_id = VALUES(folder_id),
			is_read = VALUES(is_read),
			is_draft = VALUES(is_draft),
			body_snippet = VALUES(body_snippet),
			body_text = VALUES(body_text),
			body_html = VALUES(body_html)
	`
	res, err := r.db.ExecContext(ctx, query,
		m.AccountID, m.ThreadID, m.FolderID, m.OrgID, m.ProviderMessageID,
		m.InternetMessageID, m.ConversationIndex, m.SenderName, m.SenderEmail,
		string(recipientsJSON), ccJSON, bccJSON, m.Subject, m.BodySnippet,
		m.BodyText, m.BodyHTML, m.HasAttachments, m.IsRead, m.IsDraft,
		m.SentAt, m.ReceivedAt, m.InReplyTo, m.ReferencesHeader,
	)
	if err != nil {
		return err
	}
	if m.ID == 0 {
		id, _ := res.LastInsertId()
		if id > 0 {
			m.ID = id
		}
	}
	return nil
}

func (r *mysqlRepository) GetMessageByID(ctx context.Context, orgID int64, id int64) (*domain.EmailMessage, error) {
	query := `
		SELECT id, account_id, thread_id, folder_id, org_id, provider_message_id,
		       internet_message_id, conversation_index, sender_name, sender_email,
		       recipients, cc_recipients, bcc_recipients, subject, body_snippet,
		       body_text, body_html, has_attachments, is_read, is_draft,
		       sent_at, received_at, in_reply_to, references_header, created_at
		FROM comm_messages
		WHERE org_id = ? AND id = ?
	`
	var m domain.EmailMessage
	err := r.db.GetContext(ctx, &m, query, orgID, id)
	if err != nil {
		if errors.Is(err, sql.ErrNoRows) {
			return nil, domain.ErrMessageNotFound
		}
		return nil, err
	}
	r.hydrateMessageRecipients(&m)
	return &m, nil
}

func (r *mysqlRepository) GetMessageByProviderID(ctx context.Context, orgID int64, accountID int64, providerMsgID string) (*domain.EmailMessage, error) {
	query := `
		SELECT id, account_id, thread_id, folder_id, org_id, provider_message_id,
		       internet_message_id, conversation_index, sender_name, sender_email,
		       recipients, cc_recipients, bcc_recipients, subject, body_snippet,
		       body_text, body_html, has_attachments, is_read, is_draft,
		       sent_at, received_at, in_reply_to, references_header, created_at
		FROM comm_messages
		WHERE org_id = ? AND account_id = ? AND provider_message_id = ?
	`
	var m domain.EmailMessage
	err := r.db.GetContext(ctx, &m, query, orgID, accountID, providerMsgID)
	if err != nil {
		if errors.Is(err, sql.ErrNoRows) {
			return nil, domain.ErrMessageNotFound
		}
		return nil, err
	}
	r.hydrateMessageRecipients(&m)
	return &m, nil
}

func (r *mysqlRepository) ListMessagesByThread(ctx context.Context, orgID int64, threadID int64) ([]domain.EmailMessage, error) {
	query := `
		SELECT id, account_id, thread_id, folder_id, org_id, provider_message_id,
		       internet_message_id, conversation_index, sender_name, sender_email,
		       recipients, cc_recipients, bcc_recipients, subject, body_snippet,
		       body_text, body_html, has_attachments, is_read, is_draft,
		       sent_at, received_at, in_reply_to, references_header, created_at
		FROM comm_messages
		WHERE org_id = ? AND thread_id = ?
		ORDER BY received_at ASC
	`
	var messages []domain.EmailMessage
	err := r.db.SelectContext(ctx, &messages, query, orgID, threadID)
	if err != nil {
		return nil, err
	}
	for i := range messages {
		r.hydrateMessageRecipients(&messages[i])
	}
	return messages, nil
}

func (r *mysqlRepository) MarkMessageRead(ctx context.Context, orgID int64, messageID int64, isRead bool) error {
	query := `UPDATE comm_messages SET is_read = ? WHERE org_id = ? AND id = ?`
	_, err := r.db.ExecContext(ctx, query, isRead, orgID, messageID)
	return err
}

func (r *mysqlRepository) DeleteMessageByProviderID(ctx context.Context, orgID int64, accountID int64, providerMsgID string) error {
	query := `DELETE FROM comm_messages WHERE org_id = ? AND account_id = ? AND provider_message_id = ?`
	_, err := r.db.ExecContext(ctx, query, orgID, accountID, providerMsgID)
	return err
}

func (r *mysqlRepository) MoveMessageFolder(ctx context.Context, orgID int64, accountID int64, providerMsgID string, newFolderID *int64) error {
	query := `UPDATE comm_messages SET folder_id = ?, updated_at = NOW() WHERE org_id = ? AND account_id = ? AND provider_message_id = ?`
	_, err := r.db.ExecContext(ctx, query, newFolderID, orgID, accountID, providerMsgID)
	return err
}

func (r *mysqlRepository) hydrateMessageRecipients(m *domain.EmailMessage) {
	if m.RecipientsRaw != "" {
		_ = json.Unmarshal([]byte(m.RecipientsRaw), &m.Recipients)
	}
	if m.CCRecipientsRaw != nil && *m.CCRecipientsRaw != "" {
		_ = json.Unmarshal([]byte(*m.CCRecipientsRaw), &m.CCRecipients)
	}
	if m.BCCRecipientsRaw != nil && *m.BCCRecipientsRaw != "" {
		_ = json.Unmarshal([]byte(*m.BCCRecipientsRaw), &m.BCCRecipients)
	}
}

// -----------------------------------------------------------------------------
// Attachment Operations
// -----------------------------------------------------------------------------

func (r *mysqlRepository) CreateAttachment(ctx context.Context, att *domain.EmailAttachment) error {
	query := `
		INSERT INTO comm_attachments (
			message_id, org_id, provider_attachment_id, file_name,
			content_type, size_bytes, is_inline, content_id,
			storage_path, created_at
		) VALUES (
			?, ?, ?, ?,
			?, ?, ?, ?,
			?, NOW()
		)
	`
	res, err := r.db.ExecContext(ctx, query,
		att.MessageID, att.OrgID, att.ProviderAttachmentID, att.FileName,
		att.ContentType, att.SizeBytes, att.IsInline, att.ContentID,
		att.StoragePath,
	)
	if err != nil {
		return err
	}
	id, err := res.LastInsertId()
	if err != nil {
		return err
	}
	att.ID = id
	return nil
}

func (r *mysqlRepository) ListAttachmentsByMessage(ctx context.Context, orgID int64, messageID int64) ([]domain.EmailAttachment, error) {
	query := `
		SELECT id, message_id, org_id, provider_attachment_id, file_name,
		       content_type, size_bytes, is_inline, content_id, storage_path, created_at
		FROM comm_attachments
		WHERE org_id = ? AND message_id = ?
		ORDER BY id ASC
	`
	var atts []domain.EmailAttachment
	err := r.db.SelectContext(ctx, &atts, query, orgID, messageID)
	if err != nil {
		return nil, err
	}
	return atts, nil
}

func (r *mysqlRepository) GetAttachmentByID(ctx context.Context, orgID int64, id int64) (*domain.EmailAttachment, error) {
	query := `
		SELECT id, message_id, org_id, provider_attachment_id, file_name,
		       content_type, size_bytes, is_inline, content_id, storage_path, created_at
		FROM comm_attachments
		WHERE org_id = ? AND id = ?
	`
	var att domain.EmailAttachment
	err := r.db.GetContext(ctx, &att, query, orgID, id)
	if err != nil {
		if errors.Is(err, sql.ErrNoRows) {
			return nil, domain.ErrAttachmentNotFound
		}
		return nil, err
	}
	return &att, nil
}

func (r *mysqlRepository) DeleteAttachmentByID(ctx context.Context, orgID int64, id int64) error {
	query := `DELETE FROM comm_attachments WHERE org_id = ? AND id = ?`
	_, err := r.db.ExecContext(ctx, query, orgID, id)
	return err
}

func (r *mysqlRepository) ListDraftsByAccount(ctx context.Context, orgID int64, accountID int64, limit int, offset int) ([]domain.EmailMessage, error) {
	if limit <= 0 {
		limit = 50
	}
	if offset < 0 {
		offset = 0
	}

	query := `
		SELECT id, account_id, thread_id, folder_id, org_id, provider_message_id,
		       internet_message_id, conversation_index, sender_name, sender_email,
		       recipients, cc_recipients, bcc_recipients, subject, body_snippet,
		       body_text, body_html, has_attachments, is_read, is_draft,
		       sent_at, received_at, in_reply_to, references_header, created_at
		FROM comm_messages
		WHERE org_id = ? AND account_id = ? AND is_draft = TRUE
		ORDER BY created_at DESC
		LIMIT ? OFFSET ?
	`
	var messages []domain.EmailMessage
	err := r.db.SelectContext(ctx, &messages, query, orgID, accountID, limit, offset)
	if err != nil {
		return nil, err
	}
	for i := range messages {
		r.hydrateMessageRecipients(&messages[i])
	}
	return messages, nil
}

func (r *mysqlRepository) GetDraftByID(ctx context.Context, orgID int64, accountID int64, messageID int64) (*domain.EmailMessage, error) {
	query := `
		SELECT id, account_id, thread_id, folder_id, org_id, provider_message_id,
		       internet_message_id, conversation_index, sender_name, sender_email,
		       recipients, cc_recipients, bcc_recipients, subject, body_snippet,
		       body_text, body_html, has_attachments, is_read, is_draft,
		       sent_at, received_at, in_reply_to, references_header, created_at
		FROM comm_messages
		WHERE org_id = ? AND account_id = ? AND id = ? AND is_draft = TRUE
	`
	var m domain.EmailMessage
	err := r.db.GetContext(ctx, &m, query, orgID, accountID, messageID)
	if err != nil {
		if errors.Is(err, sql.ErrNoRows) {
			return nil, domain.ErrDraftNotFound
		}
		return nil, err
	}
	r.hydrateMessageRecipients(&m)
	return &m, nil
}

func (r *mysqlRepository) DeleteDraftMessage(ctx context.Context, orgID int64, accountID int64, messageID int64) error {
	query := `DELETE FROM comm_messages WHERE org_id = ? AND account_id = ? AND id = ? AND is_draft = TRUE`
	_, err := r.db.ExecContext(ctx, query, orgID, accountID, messageID)
	return err
}

func (r *mysqlRepository) MarkDraftSent(ctx context.Context, orgID int64, accountID int64, messageID int64, sentFolderID *int64, sentAt time.Time) error {
	query := `
		UPDATE comm_messages
		SET is_draft = FALSE,
		    folder_id = ?,
		    sent_at = ?,
		    updated_at = NOW()
		WHERE org_id = ? AND account_id = ? AND id = ?
	`
	_, err := r.db.ExecContext(ctx, query, sentFolderID, sentAt, orgID, accountID, messageID)
	return err
}

func (r *mysqlRepository) CreateOutboundOperation(ctx context.Context, op *domain.EmailOutboundOperation) error {
	query := `
		INSERT INTO comm_outbound_operations (
			org_id, account_id, user_id, idempotency_key, operation_type,
			status, target_draft_id, provider_draft_id, provider_message_id,
			error_message, payload_hash, created_at, updated_at
		) VALUES (
			?, ?, ?, ?, ?,
			?, ?, ?, ?,
			?, ?, NOW(), NOW()
		)
	`
	res, err := r.db.ExecContext(ctx, query,
		op.OrgID, op.AccountID, op.UserID, op.IdempotencyKey, op.OperationType,
		op.Status, op.TargetDraftID, op.ProviderDraftID, op.ProviderMessageID,
		op.ErrorMessage, op.PayloadHash,
	)
	if err != nil {
		return err
	}
	id, err := res.LastInsertId()
	if err == nil {
		op.ID = id
	}
	return nil
}

func (r *mysqlRepository) GetOutboundOperation(ctx context.Context, orgID int64, accountID int64, idempotencyKey string) (*domain.EmailOutboundOperation, error) {
	query := `
		SELECT id, org_id, account_id, user_id, idempotency_key, operation_type,
		       status, target_draft_id, provider_draft_id, provider_message_id,
		       error_message, payload_hash, created_at, updated_at
		FROM comm_outbound_operations
		WHERE org_id = ? AND account_id = ? AND idempotency_key = ?
	`
	var op domain.EmailOutboundOperation
	err := r.db.GetContext(ctx, &op, query, orgID, accountID, idempotencyKey)
	if err != nil {
		if errors.Is(err, sql.ErrNoRows) {
			return nil, nil
		}
		return nil, err
	}
	return &op, nil
}

func (r *mysqlRepository) UpdateOutboundOperation(ctx context.Context, orgID int64, id int64, status string, providerMsgID *string, errMsg *string) error {
	query := `
		UPDATE comm_outbound_operations
		SET status = ?,
		    provider_message_id = COALESCE(?, provider_message_id),
		    error_message = ?,
		    updated_at = NOW()
		WHERE org_id = ? AND id = ?
	`
	_, err := r.db.ExecContext(ctx, query, status, providerMsgID, errMsg, orgID, id)
	return err
}

// -----------------------------------------------------------------------------
// Subscription Operations
// -----------------------------------------------------------------------------

func (r *mysqlRepository) CreateSubscription(ctx context.Context, s *domain.EmailProviderSubscription) error {
	query := `
		INSERT INTO comm_subscriptions (
			account_id, org_id, provider_subscription_id, resource_path,
			change_type, notification_url, client_state_encrypted,
			expires_at, created_at, renewed_at
		) VALUES (
			?, ?, ?, ?,
			?, ?, ?,
			?, NOW(), NULL
		)
	`
	res, err := r.db.ExecContext(ctx, query,
		s.AccountID, s.OrgID, s.ProviderSubscriptionID, s.ResourcePath,
		s.ChangeType, s.NotificationURL, s.ClientStateEncrypted, s.ExpiresAt,
	)
	if err != nil {
		return err
	}
	id, err := res.LastInsertId()
	if err != nil {
		return err
	}
	s.ID = id
	return nil
}

func (r *mysqlRepository) GetSubscriptionByProviderID(ctx context.Context, orgID int64, providerSubID string) (*domain.EmailProviderSubscription, error) {
	query := `
		SELECT id, account_id, org_id, provider_subscription_id, resource_path,
		       change_type, notification_url, client_state_encrypted,
		       expires_at, created_at, renewed_at
		FROM comm_subscriptions
		WHERE org_id = ? AND provider_subscription_id = ?
	`
	var s domain.EmailProviderSubscription
	err := r.db.GetContext(ctx, &s, query, orgID, providerSubID)
	if err != nil {
		return nil, err
	}
	return &s, nil
}

func (r *mysqlRepository) GetSubscriptionByProviderSubscriptionID(ctx context.Context, providerSubID string) (*domain.EmailProviderSubscription, error) {
	query := `
		SELECT id, account_id, org_id, provider_subscription_id, resource_path,
		       change_type, notification_url, client_state_encrypted,
		       expires_at, created_at, renewed_at
		FROM comm_subscriptions
		WHERE provider_subscription_id = ?
	`
	var s domain.EmailProviderSubscription
	err := r.db.GetContext(ctx, &s, query, providerSubID)
	if err != nil {
		return nil, err
	}
	return &s, nil
}

func (r *mysqlRepository) ListExpiringSubscriptions(ctx context.Context, expiresBefore time.Time) ([]domain.EmailProviderSubscription, error) {
	query := `
		SELECT id, account_id, org_id, provider_subscription_id, resource_path,
		       change_type, notification_url, client_state_encrypted,
		       expires_at, created_at, renewed_at
		FROM comm_subscriptions
		WHERE expires_at <= ?
	`
	var subs []domain.EmailProviderSubscription
	err := r.db.SelectContext(ctx, &subs, query, expiresBefore)
	if err != nil {
		return nil, err
	}
	return subs, nil
}

func (r *mysqlRepository) DeleteSubscription(ctx context.Context, orgID int64, id int64) error {
	query := `DELETE FROM comm_subscriptions WHERE org_id = ? AND id = ?`
	_, err := r.db.ExecContext(ctx, query, orgID, id)
	return err
}

func (r *mysqlRepository) ListSubscriptionsForAccount(ctx context.Context, orgID int64, accountID int64) ([]domain.EmailProviderSubscription, error) {
	query := `
		SELECT id, account_id, org_id, provider_subscription_id, resource_path,
		       change_type, notification_url, client_state_encrypted,
		       expires_at, created_at, renewed_at
		FROM comm_subscriptions
		WHERE org_id = ? AND account_id = ?
		ORDER BY created_at DESC
	`
	var subs []domain.EmailProviderSubscription
	err := r.db.SelectContext(ctx, &subs, query, orgID, accountID)
	if err != nil {
		return nil, err
	}
	return subs, nil
}

func (r *mysqlRepository) UpdateSubscriptionExpiration(ctx context.Context, orgID int64, providerSubID string, expiresAt time.Time) error {
	query := `
		UPDATE comm_subscriptions
		SET expires_at = ?, renewed_at = NOW()
		WHERE org_id = ? AND provider_subscription_id = ?
	`
	_, err := r.db.ExecContext(ctx, query, expiresAt, orgID, providerSubID)
	return err
}

func (r *mysqlRepository) RecordWebhookEvent(ctx context.Context, orgID int64, accountID int64, subID string, eventID string, changeType string, resource string) (bool, error) {
	query := `
		INSERT INTO comm_webhook_events (
			org_id, account_id, subscription_id, event_id, change_type, resource, status, received_at
		) VALUES (
			?, ?, ?, ?, ?, ?, 'RECEIVED', NOW()
		)
	`
	_, err := r.db.ExecContext(ctx, query, orgID, accountID, subID, eventID, changeType, resource)
	if err != nil {
		if strings.Contains(err.Error(), "Duplicate entry") || strings.Contains(err.Error(), "1062") {
			return false, nil // Duplicate event safely ignored
		}
		return false, err
	}
	return true, nil
}

func (r *mysqlRepository) MarkWebhookEventProcessed(ctx context.Context, orgID int64, accountID int64, subID string, eventID string, status string, errMsg *string) error {
	query := `
		UPDATE comm_webhook_events
		SET status = ?, error_message = ?, processed_at = NOW()
		WHERE org_id = ? AND account_id = ? AND subscription_id = ? AND event_id = ?
	`
	_, err := r.db.ExecContext(ctx, query, status, errMsg, orgID, accountID, subID, eventID)
	return err
}

// -----------------------------------------------------------------------------
// CRM Association Operations
// -----------------------------------------------------------------------------

func (r *mysqlRepository) CreateLeadAssociation(ctx context.Context, assoc *domain.EmailLeadAssociation) error {
	query := `
		INSERT INTO comm_lead_associations (
			org_id, thread_id, message_id, lead_id,
			associated_by_user_id, association_type, created_at
		) VALUES (
			?, ?, ?, ?,
			?, ?, NOW()
		)
		ON DUPLICATE KEY UPDATE association_type = VALUES(association_type)
	`
	res, err := r.db.ExecContext(ctx, query,
		assoc.OrgID, assoc.ThreadID, assoc.MessageID, assoc.LeadID,
		assoc.AssociatedByUserID, assoc.AssociationType,
	)
	if err != nil {
		return err
	}
	id, err := res.LastInsertId()
	if err != nil {
		return err
	}
	assoc.ID = id
	return nil
}

func (r *mysqlRepository) ListLeadAssociationsByThread(ctx context.Context, orgID int64, threadID int64) ([]domain.EmailLeadAssociation, error) {
	query := `
		SELECT id, org_id, thread_id, message_id, lead_id,
		       associated_by_user_id, association_type, created_at
		FROM comm_lead_associations
		WHERE org_id = ? AND thread_id = ?
		ORDER BY created_at DESC
	`
	var list []domain.EmailLeadAssociation
	err := r.db.SelectContext(ctx, &list, query, orgID, threadID)
	if err != nil {
		return nil, err
	}
	return list, nil
}

func (r *mysqlRepository) ListThreadsByLead(ctx context.Context, orgID int64, leadID int64) ([]domain.EmailThread, error) {
	query := `
		SELECT t.id, t.account_id, t.org_id, t.provider_thread_id, t.subject,
		       t.snippet, t.first_message_at, t.last_message_at, t.message_count,
		       t.unread_count, t.has_attachments, t.is_archived, t.is_starred,
		       t.created_at, t.updated_at
		FROM comm_threads t
		JOIN comm_lead_associations la ON la.thread_id = t.id
		WHERE la.org_id = ? AND la.lead_id = ?
		ORDER BY t.last_message_at DESC
	`
	var list []domain.EmailThread
	err := r.db.SelectContext(ctx, &list, query, orgID, leadID)
	if err != nil {
		return nil, err
	}
	return list, nil
}

func (r *mysqlRepository) CreateCustomerAssociation(ctx context.Context, assoc *domain.EmailCustomerAssociation) error {
	query := `
		INSERT INTO comm_customer_associations (
			org_id, thread_id, message_id, customer_id,
			associated_by_user_id, association_type, created_at
		) VALUES (
			?, ?, ?, ?,
			?, ?, NOW()
		)
		ON DUPLICATE KEY UPDATE association_type = VALUES(association_type)
	`
	res, err := r.db.ExecContext(ctx, query,
		assoc.OrgID, assoc.ThreadID, assoc.MessageID, assoc.CustomerID,
		assoc.AssociatedByUserID, assoc.AssociationType,
	)
	if err != nil {
		return err
	}
	id, err := res.LastInsertId()
	if err != nil {
		return err
	}
	assoc.ID = id
	return nil
}

func (r *mysqlRepository) ListCustomerAssociationsByThread(ctx context.Context, orgID int64, threadID int64) ([]domain.EmailCustomerAssociation, error) {
	query := `
		SELECT id, org_id, thread_id, message_id, customer_id,
		       associated_by_user_id, association_type, created_at
		FROM comm_customer_associations
		WHERE org_id = ? AND thread_id = ?
		ORDER BY created_at DESC
	`
	var list []domain.EmailCustomerAssociation
	err := r.db.SelectContext(ctx, &list, query, orgID, threadID)
	if err != nil {
		return nil, err
	}
	return list, nil
}

func (r *mysqlRepository) DeleteLeadAssociation(ctx context.Context, orgID int64, threadID int64, leadID int64) error {
	query := `DELETE FROM comm_lead_associations WHERE org_id = ? AND thread_id = ? AND lead_id = ?`
	_, err := r.db.ExecContext(ctx, query, orgID, threadID, leadID)
	return err
}

func (r *mysqlRepository) ListThreadsByCustomer(ctx context.Context, orgID int64, customerID int64) ([]domain.EmailThread, error) {
	query := `
		SELECT t.id, t.account_id, t.org_id, t.provider_thread_id, t.subject,
		       t.snippet, t.first_message_at, t.last_message_at, t.message_count,
		       t.unread_count, t.has_attachments, t.is_archived, t.is_starred,
		       t.created_at, t.updated_at
		FROM comm_threads t
		JOIN comm_customer_associations ca ON ca.thread_id = t.id
		WHERE ca.org_id = ? AND ca.customer_id = ?
		ORDER BY t.last_message_at DESC
	`
	var list []domain.EmailThread
	err := r.db.SelectContext(ctx, &list, query, orgID, customerID)
	if err != nil {
		return nil, err
	}
	return list, nil
}

func (r *mysqlRepository) DeleteCustomerAssociation(ctx context.Context, orgID int64, threadID int64, customerID int64) error {
	query := `DELETE FROM comm_customer_associations WHERE org_id = ? AND thread_id = ? AND customer_id = ?`
	_, err := r.db.ExecContext(ctx, query, orgID, threadID, customerID)
	return err
}

func (r *mysqlRepository) CreateRFQAssociation(ctx context.Context, assoc *domain.EmailRFQAssociation) error {
	query := `
		INSERT INTO comm_rfq_associations (
			org_id, thread_id, message_id, rfq_id,
			associated_by_user_id, association_type, created_at
		) VALUES (
			?, ?, ?, ?,
			?, ?, NOW()
		)
		ON DUPLICATE KEY UPDATE association_type = VALUES(association_type)
	`
	res, err := r.db.ExecContext(ctx, query,
		assoc.OrgID, assoc.ThreadID, assoc.MessageID, assoc.RFQID,
		assoc.AssociatedByUserID, assoc.AssociationType,
	)
	if err != nil {
		return err
	}
	id, err := res.LastInsertId()
	if err != nil {
		return err
	}
	assoc.ID = id
	return nil
}

func (r *mysqlRepository) ListRFQAssociationsByThread(ctx context.Context, orgID int64, threadID int64) ([]domain.EmailRFQAssociation, error) {
	query := `
		SELECT id, org_id, thread_id, message_id, rfq_id,
		       associated_by_user_id, association_type, created_at
		FROM comm_rfq_associations
		WHERE org_id = ? AND thread_id = ?
		ORDER BY created_at DESC
	`
	var list []domain.EmailRFQAssociation
	err := r.db.SelectContext(ctx, &list, query, orgID, threadID)
	if err != nil {
		return nil, err
	}
	return list, nil
}

func (r *mysqlRepository) ListThreadsByRFQ(ctx context.Context, orgID int64, rfqID int64) ([]domain.EmailThread, error) {
	query := `
		SELECT t.id, t.account_id, t.org_id, t.provider_thread_id, t.subject,
		       t.snippet, t.first_message_at, t.last_message_at, t.message_count,
		       t.unread_count, t.has_attachments, t.is_archived, t.is_starred,
		       t.created_at, t.updated_at
		FROM comm_threads t
		JOIN comm_rfq_associations ra ON ra.thread_id = t.id
		WHERE ra.org_id = ? AND ra.rfq_id = ?
		ORDER BY t.last_message_at DESC
	`
	var list []domain.EmailThread
	err := r.db.SelectContext(ctx, &list, query, orgID, rfqID)
	if err != nil {
		return nil, err
	}
	return list, nil
}

func (r *mysqlRepository) DeleteRFQAssociation(ctx context.Context, orgID int64, threadID int64, rfqID int64) error {
	query := `DELETE FROM comm_rfq_associations WHERE org_id = ? AND thread_id = ? AND rfq_id = ?`
	_, err := r.db.ExecContext(ctx, query, orgID, threadID, rfqID)
	return err
}

func (r *mysqlRepository) VerifyLeadOwnership(ctx context.Context, orgID int64, leadID int64) (bool, error) {
	var count int
	err := r.db.GetContext(ctx, &count, "SELECT COUNT(*) FROM leads WHERE org_id = ? AND id = ?", orgID, leadID)
	if err != nil {
		return false, err
	}
	return count > 0, nil
}

func (r *mysqlRepository) VerifyCustomerOwnership(ctx context.Context, orgID int64, customerID int64) (bool, error) {
	var count int
	err := r.db.GetContext(ctx, &count, "SELECT COUNT(*) FROM customers WHERE org_id = ? AND id = ?", orgID, customerID)
	if err != nil {
		return false, err
	}
	return count > 0, nil
}

func (r *mysqlRepository) VerifyRFQOwnership(ctx context.Context, orgID int64, rfqID int64) (bool, error) {
	var count int
	err := r.db.GetContext(ctx, &count, "SELECT COUNT(*) FROM rfqs WHERE org_id = ? AND id = ?", orgID, rfqID)
	if err != nil {
		return false, err
	}
	return count > 0, nil
}

func (r *mysqlRepository) SearchLeads(ctx context.Context, orgID int64, query string, limit int) ([]domain.CRMEntitySearchResult, error) {
	if limit <= 0 || limit > 50 {
		limit = 10
	}
	likeQ := "%" + query + "%"
	sqlQuery := `
		SELECT id, company_name, contact_name, email, status
		FROM leads
		WHERE org_id = ? AND (company_name LIKE ? OR contact_name LIKE ? OR email LIKE ?)
		ORDER BY id DESC
		LIMIT ?
	`
	rows, err := r.db.QueryContext(ctx, sqlQuery, orgID, likeQ, likeQ, likeQ, limit)
	if err != nil {
		return nil, err
	}
	defer rows.Close()

	var results []domain.CRMEntitySearchResult
	for rows.Next() {
		var id int64
		var companyName string
		var contactName, email, status sql.NullString
		if err := rows.Scan(&id, &companyName, &contactName, &email, &status); err != nil {
			return nil, err
		}
		subtitle := ""
		if contactName.Valid && contactName.String != "" {
			subtitle = contactName.String
		}
		results = append(results, domain.CRMEntitySearchResult{
			EntityType: "LEAD",
			EntityID:   id,
			Name:       companyName,
			Subtitle:   subtitle,
			Email:      email.String,
			Status:     status.String,
		})
	}
	return results, nil
}

func (r *mysqlRepository) SearchCustomers(ctx context.Context, orgID int64, query string, limit int) ([]domain.CRMEntitySearchResult, error) {
	if limit <= 0 || limit > 50 {
		limit = 10
	}
	likeQ := "%" + query + "%"
	sqlQuery := `
		SELECT c.id, c.name, COALESCE(c.status, 'ACTIVE')
		FROM customers c
		WHERE c.org_id = ? AND c.name LIKE ?
		ORDER BY c.id DESC
		LIMIT ?
	`
	rows, err := r.db.QueryContext(ctx, sqlQuery, orgID, likeQ, limit)
	if err != nil {
		return nil, err
	}
	defer rows.Close()

	var results []domain.CRMEntitySearchResult
	for rows.Next() {
		var id int64
		var name string
		var status sql.NullString
		if err := rows.Scan(&id, &name, &status); err != nil {
			return nil, err
		}
		results = append(results, domain.CRMEntitySearchResult{
			EntityType: "CUSTOMER",
			EntityID:   id,
			Name:       name,
			Status:     status.String,
		})
	}
	return results, nil
}

func (r *mysqlRepository) SearchRFQs(ctx context.Context, orgID int64, query string, limit int) ([]domain.CRMEntitySearchResult, error) {
	if limit <= 0 || limit > 50 {
		limit = 10
	}
	likeQ := "%" + query + "%"
	sqlQuery := `
		SELECT id, rfq_number, origin, destination, stage
		FROM rfqs
		WHERE org_id = ? AND (rfq_number LIKE ? OR origin LIKE ? OR destination LIKE ?)
		ORDER BY id DESC
		LIMIT ?
	`
	rows, err := r.db.QueryContext(ctx, sqlQuery, orgID, likeQ, likeQ, likeQ, limit)
	if err != nil {
		return nil, err
	}
	defer rows.Close()

	var results []domain.CRMEntitySearchResult
	for rows.Next() {
		var id int64
		var rfqNumber string
		var origin, destination, stage sql.NullString
		if err := rows.Scan(&id, &rfqNumber, &origin, &destination, &stage); err != nil {
			return nil, err
		}
		subtitle := ""
		if origin.Valid && destination.Valid && origin.String != "" && destination.String != "" {
			subtitle = origin.String + " -> " + destination.String
		}
		results = append(results, domain.CRMEntitySearchResult{
			EntityType: "RFQ",
			EntityID:   id,
			Name:       rfqNumber,
			Subtitle:   subtitle,
			Status:     stage.String,
		})
	}
	return results, nil
}

func (r *mysqlRepository) FindLeadSuggestionsByEmails(ctx context.Context, orgID int64, emails []string) ([]domain.CRMAssociationSuggestion, error) {
	if len(emails) == 0 {
		return nil, nil
	}
	query, args, err := sqlx.In("SELECT id, company_name, email FROM leads WHERE org_id = ? AND email IN (?)", orgID, emails)
	if err != nil {
		return nil, err
	}
	query = r.db.Rebind(query)

	rows, err := r.db.QueryContext(ctx, query, args...)
	if err != nil {
		return nil, err
	}
	defer rows.Close()

	var suggestions []domain.CRMAssociationSuggestion
	for rows.Next() {
		var id int64
		var name string
		var email sql.NullString
		if err := rows.Scan(&id, &name, &email); err != nil {
			return nil, err
		}
		suggestions = append(suggestions, domain.CRMAssociationSuggestion{
			EntityType:    "LEAD",
			EntityID:      id,
			Name:          name,
			ContactEmail:  email.String,
			Confidence:    "HIGH",
			MatchedSignal: "CONTACT_EMAIL",
			Reason:        fmt.Sprintf("Email '%s' matches Lead #%d (%s)", email.String, id, name),
		})
	}
	return suggestions, nil
}

func (r *mysqlRepository) FindCustomerSuggestionsByEmails(ctx context.Context, orgID int64, emails []string) ([]domain.CRMAssociationSuggestion, error) {
	if len(emails) == 0 {
		return nil, nil
	}
	query, args, err := sqlx.In(`
		SELECT id, name, COALESCE(contact_email, '')
		FROM customers
		WHERE org_id = ? AND contact_email IN (?)
	`, orgID, emails)
	if err != nil {
		return nil, err
	}
	query = r.db.Rebind(query)

	rows, err := r.db.QueryContext(ctx, query, args...)
	if err != nil {
		return nil, err
	}
	defer rows.Close()

	var suggestions []domain.CRMAssociationSuggestion
	for rows.Next() {
		var id int64
		var name, email string
		if err := rows.Scan(&id, &name, &email); err != nil {
			return nil, err
		}
		suggestions = append(suggestions, domain.CRMAssociationSuggestion{
			EntityType:    "CUSTOMER",
			EntityID:      id,
			Name:          name,
			ContactEmail:  email,
			Confidence:    "HIGH",
			MatchedSignal: "CONTACT_EMAIL",
			Reason:        fmt.Sprintf("Contact email '%s' matches Customer Account #%d (%s)", email, id, name),
		})
	}
	return suggestions, nil
}

func (r *mysqlRepository) FindRFQSuggestionsByReferences(ctx context.Context, orgID int64, refs []string, rfqIDs []int64) ([]domain.CRMAssociationSuggestion, error) {
	if len(refs) == 0 && len(rfqIDs) == 0 {
		return nil, nil
	}

	var clauses []string
	var args []interface{}
	args = append(args, orgID)

	if len(refs) > 0 {
		qRefs, aRefs, err := sqlx.In("rfq_number IN (?)", refs)
		if err == nil {
			clauses = append(clauses, qRefs)
			args = append(args, aRefs...)
		}
	}
	if len(rfqIDs) > 0 {
		qIDs, aIDs, err := sqlx.In("id IN (?)", rfqIDs)
		if err == nil {
			clauses = append(clauses, qIDs)
			args = append(args, aIDs...)
		}
	}

	if len(clauses) == 0 {
		return nil, nil
	}

	query := fmt.Sprintf("SELECT id, rfq_number, origin, destination FROM rfqs WHERE org_id = ? AND (%s)", strings.Join(clauses, " OR "))
	query = r.db.Rebind(query)

	rows, err := r.db.QueryContext(ctx, query, args...)
	if err != nil {
		return nil, err
	}
	defer rows.Close()

	var suggestions []domain.CRMAssociationSuggestion
	for rows.Next() {
		var id int64
		var rfqNumber string
		var origin, destination sql.NullString
		if err := rows.Scan(&id, &rfqNumber, &origin, &destination); err != nil {
			return nil, err
		}
		route := ""
		if origin.Valid && destination.Valid && origin.String != "" && destination.String != "" {
			route = fmt.Sprintf(" (%s -> %s)", origin.String, destination.String)
		}
		suggestions = append(suggestions, domain.CRMAssociationSuggestion{
			EntityType:    "RFQ",
			EntityID:      id,
			Name:          rfqNumber,
			Confidence:    "HIGH",
			MatchedSignal: "RFQ_REFERENCE",
			Reason:        fmt.Sprintf("Reference matches Quotation Request %s%s", rfqNumber, route),
		})
	}
	return suggestions, nil
}

// ── AI Insights Implementation ──

func (r *mysqlRepository) UpsertAIInsight(ctx context.Context, insight *domain.AIInsight) error {
	query := `
		INSERT INTO comm_ai_insights (
			org_id, account_id, thread_id, message_id,
			is_logistics_related, intent, confidence, sentiment,
			extracted_entities_json, missing_fields_json, ambiguous_fields_json, source_evidence_json,
			suggested_clarification_draft, processing_status, processing_error, review_status, created_rfq_id,
			created_at, updated_at
		) VALUES (
			:org_id, :account_id, :thread_id, :message_id,
			:is_logistics_related, :intent, :confidence, :sentiment,
			:extracted_entities_json, :missing_fields_json, :ambiguous_fields_json, :source_evidence_json,
			:suggested_clarification_draft, :processing_status, :processing_error, :review_status, :created_rfq_id,
			NOW(), NOW()
		) ON DUPLICATE KEY UPDATE
			is_logistics_related = VALUES(is_logistics_related),
			intent = VALUES(intent),
			confidence = VALUES(confidence),
			sentiment = VALUES(sentiment),
			extracted_entities_json = VALUES(extracted_entities_json),
			missing_fields_json = VALUES(missing_fields_json),
			ambiguous_fields_json = VALUES(ambiguous_fields_json),
			source_evidence_json = VALUES(source_evidence_json),
			suggested_clarification_draft = VALUES(suggested_clarification_draft),
			processing_status = VALUES(processing_status),
			processing_error = VALUES(processing_error),
			review_status = VALUES(review_status),
			created_rfq_id = VALUES(created_rfq_id),
			updated_at = NOW()
	`
	res, err := r.db.NamedExecContext(ctx, query, insight)
	if err != nil {
		return err
	}
	id, err := res.LastInsertId()
	if err == nil && id > 0 {
		insight.ID = id
	}
	return nil
}

func (r *mysqlRepository) GetAIInsightByMessageID(ctx context.Context, orgID int64, messageID int64) (*domain.AIInsight, error) {
	query := `
		SELECT id, org_id, account_id, thread_id, message_id,
		       is_logistics_related, intent, confidence, sentiment,
		       COALESCE(extracted_entities_json, '{}') AS extracted_entities_json,
		       COALESCE(missing_fields_json, '[]') AS missing_fields_json,
		       COALESCE(ambiguous_fields_json, '[]') AS ambiguous_fields_json,
		       COALESCE(source_evidence_json, '[]') AS source_evidence_json,
		       COALESCE(suggested_clarification_draft, '') AS suggested_clarification_draft,
		       processing_status, processing_error, review_status, created_rfq_id,
		       created_at, updated_at
		FROM comm_ai_insights
		WHERE org_id = ? AND message_id = ?
		LIMIT 1
	`
	var insight domain.AIInsight
	err := r.db.GetContext(ctx, &insight, query, orgID, messageID)
	if err != nil {
		if errors.Is(err, sql.ErrNoRows) {
			return nil, nil
		}
		return nil, err
	}
	return &insight, nil
}

func (r *mysqlRepository) GetAIInsightsByThreadID(ctx context.Context, orgID int64, threadID int64) ([]domain.AIInsight, error) {
	query := `
		SELECT id, org_id, account_id, thread_id, message_id,
		       is_logistics_related, intent, confidence, sentiment,
		       COALESCE(extracted_entities_json, '{}') AS extracted_entities_json,
		       COALESCE(missing_fields_json, '[]') AS missing_fields_json,
		       COALESCE(ambiguous_fields_json, '[]') AS ambiguous_fields_json,
		       COALESCE(source_evidence_json, '[]') AS source_evidence_json,
		       COALESCE(suggested_clarification_draft, '') AS suggested_clarification_draft,
		       processing_status, processing_error, review_status, created_rfq_id,
		       created_at, updated_at
		FROM comm_ai_insights
		WHERE org_id = ? AND thread_id = ?
		ORDER BY id DESC
	`
	var list []domain.AIInsight
	err := r.db.SelectContext(ctx, &list, query, orgID, threadID)
	if err != nil {
		return nil, err
	}
	return list, nil
}

func (r *mysqlRepository) UpdateAIInsightReviewStatus(ctx context.Context, orgID int64, insightID int64, reviewStatus string, createdRfqID *int32) error {
	query := `
		UPDATE comm_ai_insights
		SET review_status = ?, created_rfq_id = ?, updated_at = NOW()
		WHERE org_id = ? AND id = ?
	`
	_, err := r.db.ExecContext(ctx, query, reviewStatus, createdRfqID, orgID, insightID)
	return err
}

func (r *mysqlRepository) GetUnprocessedMessagesForAI(ctx context.Context, limit int) ([]domain.EmailMessage, error) {
	if limit <= 0 || limit > 100 {
		limit = 20
	}
	query := `
		SELECT m.id, m.account_id, m.thread_id, m.org_id, m.provider_message_id,
		       m.sender_name, m.sender_email, m.subject, m.body_text, m.body_html,
		       m.is_read, m.is_starred, m.has_attachments, m.sent_at, m.received_at,
		       m.created_at, m.updated_at
		FROM comm_messages m
		LEFT JOIN comm_ai_insights i ON i.org_id = m.org_id AND i.message_id = m.id
		WHERE i.id IS NULL
		ORDER BY m.id DESC
		LIMIT ?
	`
	var msgs []domain.EmailMessage
	err := r.db.SelectContext(ctx, &msgs, query, limit)
	if err != nil {
		return nil, err
	}
	return msgs, nil
}

func (r *mysqlRepository) GetDB() *sqlx.DB {
	return r.db
}

// -----------------------------------------------------------------------------
// Email Settings & Configuration Operations (Task 11)
// -----------------------------------------------------------------------------

func (r *mysqlRepository) GetEmailSettings(ctx context.Context, orgID int64) (*domain.EmailSettings, error) {
	query := `
		SELECT org_id, process_logistics_inquiries, track_email_threads, smart_filtering,
		       rfq_detection_enabled, extract_routes, extract_equipment, extract_weights,
		       extract_volumes, extract_incoterms, extract_ready_dates, extract_attachments,
		       confidence_threshold, require_manual_review, flag_missing_fields, flag_ambiguous_fields,
		       clarification_drafts_enabled, failure_notifications_enabled, created_at, updated_at
		FROM org_email_settings
		WHERE org_id = ?
	`
	var s domain.EmailSettings
	err := r.db.GetContext(ctx, &s, query, orgID)
	if err != nil {
		if errors.Is(err, sql.ErrNoRows) {
			defaults := domain.DefaultEmailSettings(orgID)
			return &defaults, nil
		}
		return nil, err
	}
	s.RequireRFQApproval = true
	s.RequireReplyApproval = true
	return &s, nil
}

func (r *mysqlRepository) UpsertEmailSettings(ctx context.Context, s *domain.EmailSettings) error {
	query := `
		INSERT INTO org_email_settings (
			org_id, process_logistics_inquiries, track_email_threads, smart_filtering,
			rfq_detection_enabled, extract_routes, extract_equipment, extract_weights,
			extract_volumes, extract_incoterms, extract_ready_dates, extract_attachments,
			confidence_threshold, require_manual_review, flag_missing_fields, flag_ambiguous_fields,
			clarification_drafts_enabled, failure_notifications_enabled, created_at, updated_at
		) VALUES (
			?, ?, ?, ?,
			?, ?, ?, ?,
			?, ?, ?, ?,
			?, ?, ?, ?,
			?, ?, NOW(), NOW()
		)
		ON DUPLICATE KEY UPDATE
			process_logistics_inquiries = VALUES(process_logistics_inquiries),
			track_email_threads = VALUES(track_email_threads),
			smart_filtering = VALUES(smart_filtering),
			rfq_detection_enabled = VALUES(rfq_detection_enabled),
			extract_routes = VALUES(extract_routes),
			extract_equipment = VALUES(extract_equipment),
			extract_weights = VALUES(extract_weights),
			extract_volumes = VALUES(extract_volumes),
			extract_incoterms = VALUES(extract_incoterms),
			extract_ready_dates = VALUES(extract_ready_dates),
			extract_attachments = VALUES(extract_attachments),
			confidence_threshold = VALUES(confidence_threshold),
			require_manual_review = VALUES(require_manual_review),
			flag_missing_fields = VALUES(flag_missing_fields),
			flag_ambiguous_fields = VALUES(flag_ambiguous_fields),
			clarification_drafts_enabled = VALUES(clarification_drafts_enabled),
			failure_notifications_enabled = VALUES(failure_notifications_enabled),
			updated_at = NOW()
	`
	_, err := r.db.ExecContext(ctx, query,
		s.OrgID, s.ProcessLogisticsInquiries, s.TrackEmailThreads, s.SmartFiltering,
		s.RFQDetectionEnabled, s.ExtractRoutes, s.ExtractEquipment, s.ExtractWeights,
		s.ExtractVolumes, s.ExtractIncoterms, s.ExtractReadyDates, s.ExtractAttachments,
		s.ConfidenceThreshold, s.RequireManualReview, s.FlagMissingFields, s.FlagAmbiguousFields,
		s.ClarificationDraftsEnabled, s.FailureNotificationsEnabled,
	)
	return err
}

func (r *mysqlRepository) GetAIProcessingActivity(ctx context.Context, orgID int64) (*domain.AIProcessingActivity, error) {
	activity := &domain.AIProcessingActivity{}

	// 1. Total emails synchronized
	_ = r.db.GetContext(ctx, &activity.TotalEmailsSynchronized, `
		SELECT COUNT(*) FROM comm_messages WHERE org_id = ?
	`, orgID)

	// 2. Emails awaiting classification
	_ = r.db.GetContext(ctx, &activity.EmailsAwaitingClassification, `
		SELECT COUNT(*) FROM comm_messages m
		LEFT JOIN comm_ai_insights i ON m.id = i.message_id AND m.org_id = i.org_id
		WHERE m.org_id = ? AND i.id IS NULL
	`, orgID)

	// 3-8. Consolidated conditional aggregation for insights telemetry in a single database round trip
	var agg struct {
		LogisticsIdentified int        `db:"logistics_identified"`
		NonLogistics        int        `db:"non_logistics_excluded"`
		PotentialRFQs       int        `db:"potential_rfqs"`
		RFQsAwaitingReview  int        `db:"rfqs_awaiting_review"`
		FailedJobs          int        `db:"failed_processing_jobs"`
		LastSuccessAt       *time.Time `db:"last_successful_processing_at"`
	}
	err := r.db.GetContext(ctx, &agg, `
		SELECT 
			COALESCE(SUM(CASE WHEN is_logistics_related = TRUE THEN 1 ELSE 0 END), 0) AS logistics_identified,
			COALESCE(SUM(CASE WHEN is_logistics_related = FALSE OR processing_status = 'EXCLUDED' THEN 1 ELSE 0 END), 0) AS non_logistics_excluded,
			COALESCE(SUM(CASE WHEN intent = 'RFQ_REQUEST' THEN 1 ELSE 0 END), 0) AS potential_rfqs,
			COALESCE(SUM(CASE WHEN intent = 'RFQ_REQUEST' AND review_status = 'PENDING' THEN 1 ELSE 0 END), 0) AS rfqs_awaiting_review,
			COALESCE(SUM(CASE WHEN processing_status = 'FAILED' THEN 1 ELSE 0 END), 0) AS failed_processing_jobs,
			MAX(CASE WHEN processing_status = 'PROCESSED' THEN updated_at END) AS last_successful_processing_at
		FROM comm_ai_insights
		WHERE org_id = ?
	`, orgID)
	if err == nil {
		activity.LogisticsEmailsIdentified = agg.LogisticsIdentified
		activity.NonLogisticsExcluded = agg.NonLogistics
		activity.PotentialRFQsDetected = agg.PotentialRFQs
		activity.RFQsAwaitingReview = agg.RFQsAwaitingReview
		activity.FailedProcessingJobs = agg.FailedJobs
		activity.LastSuccessfulProcessingAt = agg.LastSuccessAt
	}

	return activity, nil
}

func (r *mysqlRepository) UpdateAccountProcessingEnabled(ctx context.Context, orgID int64, accountID int64, enabled bool) error {
	query := `UPDATE comm_accounts SET processing_enabled = ?, updated_at = NOW() WHERE org_id = ? AND id = ?`
	res, err := r.db.ExecContext(ctx, query, enabled, orgID, accountID)
	if err != nil {
		return err
	}
	rows, _ := res.RowsAffected()
	if rows == 0 {
		return domain.ErrAccountNotFound
	}
	return nil
}

func (r *mysqlRepository) UpdateAccountConfiguration(ctx context.Context, orgID int64, accountID int64, displayName string, accessLevel string, roles []string, processingEnabled bool) error {
	rolesJSON, err := json.Marshal(roles)
	if err != nil {
		rolesJSON = []byte("[]")
	}
	query := `
		UPDATE comm_accounts 
		SET display_name = ?, access_level = ?, allowed_roles = ?, processing_enabled = ?, updated_at = NOW()
		WHERE org_id = ? AND id = ?
	`
	res, err := r.db.ExecContext(ctx, query, displayName, accessLevel, string(rolesJSON), processingEnabled, orgID, accountID)
	if err != nil {
		return err
	}
	rows, _ := res.RowsAffected()
	if rows == 0 {
		return domain.ErrAccountNotFound
	}
	return nil
}

// -----------------------------------------------------------------------------
// CRM Association Matching & Corridor Suggestions (Task 13)
// -----------------------------------------------------------------------------

func (r *mysqlRepository) FindCustomerSuggestionsByDomain(ctx context.Context, orgID int64, domainStr string) ([]domain.CRMAssociationSuggestion, error) {
	if domainStr == "" {
		return nil, nil
	}
	domainLike := "%@" + domainStr
	websiteLike := "%" + domainStr + "%"
	query := `
		SELECT id, name, COALESCE(contact_email, ''), COALESCE(domain, '')
		FROM customers
		WHERE org_id = ? AND (domain = ? OR contact_email LIKE ? OR website LIKE ?)
		LIMIT 10
	`
	rows, err := r.db.QueryContext(ctx, query, orgID, domainStr, domainLike, websiteLike)
	if err != nil {
		return nil, err
	}
	defer rows.Close()

	var suggestions []domain.CRMAssociationSuggestion
	for rows.Next() {
		var id int64
		var name, email, dom string
		if err := rows.Scan(&id, &name, &email, &dom); err != nil {
			return nil, err
		}
		suggestions = append(suggestions, domain.CRMAssociationSuggestion{
			EntityType:    "CUSTOMER",
			EntityID:      id,
			Name:          name,
			ContactEmail:  email,
			Confidence:    "HIGH",
			MatchedSignal: "DOMAIN",
			Reason:        fmt.Sprintf("Domain '%s' matches Customer Account #%d (%s)", domainStr, id, name),
		})
	}
	return suggestions, nil
}

func (r *mysqlRepository) FindRFQsByCorridorAndCustomer(ctx context.Context, orgID int64, customerID int64, origin string, destination string) ([]domain.CRMAssociationSuggestion, error) {
	var whereClauses []string
	var args []interface{}
	whereClauses = append(whereClauses, "org_id = ?")
	args = append(args, orgID)

	if customerID > 0 {
		whereClauses = append(whereClauses, "customer_id = ?")
		args = append(args, customerID)
	}

	if origin != "" && destination != "" {
		whereClauses = append(whereClauses, "(origin LIKE ? AND destination LIKE ?)")
		args = append(args, "%"+origin+"%", "%"+destination+"%")
	} else if origin != "" {
		whereClauses = append(whereClauses, "origin LIKE ?")
		args = append(args, "%"+origin+"%")
	} else if destination != "" {
		whereClauses = append(whereClauses, "destination LIKE ?")
		args = append(args, "%"+destination+"%")
	}

	query := fmt.Sprintf(`
		SELECT id, rfq_number, COALESCE(origin, ''), COALESCE(destination, ''), COALESCE(stage, '')
		FROM rfqs
		WHERE %s
		ORDER BY id DESC
		LIMIT 10
	`, strings.Join(whereClauses, " AND "))

	rows, err := r.db.QueryContext(ctx, query, args...)
	if err != nil {
		return nil, err
	}
	defer rows.Close()

	var suggestions []domain.CRMAssociationSuggestion
	for rows.Next() {
		var id int64
		var rfqNumber, orig, dest, stage string
		if err := rows.Scan(&id, &rfqNumber, &orig, &dest, &stage); err != nil {
			return nil, err
		}
		confidence := "MEDIUM"
		signal := "CORRIDOR"
		if customerID > 0 && orig != "" && dest != "" {
			confidence = "HIGH"
			signal = "CUSTOMER_AND_CORRIDOR"
		}
		suggestions = append(suggestions, domain.CRMAssociationSuggestion{
			EntityType:    "RFQ",
			EntityID:      id,
			Name:          rfqNumber,
			Confidence:    confidence,
			MatchedSignal: signal,
			Reason:        fmt.Sprintf("Corridor %s -> %s matches RFQ #%s (%s)", orig, dest, rfqNumber, stage),
		})
	}
	return suggestions, nil
}

// -----------------------------------------------------------------------------
// Shipment Change Detection Operations (Task 13 Phase 5)
// -----------------------------------------------------------------------------

func (r *mysqlRepository) CreateShipmentChange(ctx context.Context, sc *domain.ShipmentChange) error {
	query := `
		INSERT INTO comm_shipment_changes (
			org_id, rfq_id, thread_id, message_id, field_name, previous_value,
			new_value, confidence, source_snippet, status, created_at, updated_at
		) VALUES (
			?, ?, ?, ?, ?, ?,
			?, ?, ?, ?, NOW(), NOW()
		)
	`
	res, err := r.db.ExecContext(ctx, query,
		sc.OrgID, sc.RFQID, sc.ThreadID, sc.MessageID, sc.FieldName, sc.PreviousValue,
		sc.NewValue, sc.Confidence, sc.SourceSnippet, sc.Status,
	)
	if err != nil {
		return err
	}
	id, err := res.LastInsertId()
	if err == nil {
		sc.ID = id
	}
	return nil
}

func (r *mysqlRepository) ListShipmentChangesByRFQ(ctx context.Context, orgID int64, rfqID int64) ([]domain.ShipmentChange, error) {
	query := `
		SELECT id, org_id, rfq_id, thread_id, message_id, field_name,
		       previous_value, new_value, confidence, source_snippet, status,
		       reviewed_by_user_id, reviewed_at, applied_at, created_at, updated_at
		FROM comm_shipment_changes
		WHERE org_id = ? AND rfq_id = ?
		ORDER BY id DESC
	`
	var changes []domain.ShipmentChange
	err := r.db.SelectContext(ctx, &changes, query, orgID, rfqID)
	if err != nil {
		return nil, err
	}
	return changes, nil
}

func (r *mysqlRepository) ListShipmentChangesByThread(ctx context.Context, orgID int64, threadID int64) ([]domain.ShipmentChange, error) {
	query := `
		SELECT id, org_id, rfq_id, thread_id, message_id, field_name,
		       previous_value, new_value, confidence, source_snippet, status,
		       reviewed_by_user_id, reviewed_at, applied_at, created_at, updated_at
		FROM comm_shipment_changes
		WHERE org_id = ? AND thread_id = ?
		ORDER BY id DESC
	`
	var changes []domain.ShipmentChange
	err := r.db.SelectContext(ctx, &changes, query, orgID, threadID)
	if err != nil {
		return nil, err
	}
	return changes, nil
}

func (r *mysqlRepository) GetShipmentChangeByID(ctx context.Context, orgID int64, id int64) (*domain.ShipmentChange, error) {
	query := `
		SELECT id, org_id, rfq_id, thread_id, message_id, field_name,
		       previous_value, new_value, confidence, source_snippet, status,
		       reviewed_by_user_id, reviewed_at, applied_at, created_at, updated_at
		FROM comm_shipment_changes
		WHERE org_id = ? AND id = ?
	`
	var change domain.ShipmentChange
	err := r.db.GetContext(ctx, &change, query, orgID, id)
	if err != nil {
		if errors.Is(err, sql.ErrNoRows) {
			return nil, domain.ErrNotFound
		}
		return nil, err
	}
	return &change, nil
}

func (r *mysqlRepository) UpdateShipmentChangeStatus(ctx context.Context, orgID int64, id int64, status string, reviewerUserID int64, applied bool) error {
	var appliedSQL string
	if applied {
		appliedSQL = ", applied_at = NOW()"
	}
	query := fmt.Sprintf(`
		UPDATE comm_shipment_changes
		SET status = ?, reviewed_by_user_id = ?, reviewed_at = NOW(), updated_at = NOW() %s
		WHERE org_id = ? AND id = ?
	`, appliedSQL)
	res, err := r.db.ExecContext(ctx, query, status, reviewerUserID, orgID, id)
	if err != nil {
		return err
	}
	rows, _ := res.RowsAffected()
	if rows == 0 {
		return domain.ErrNotFound
	}
	return nil
}

func (r *mysqlRepository) ApplyShipmentChangeToRFQ(ctx context.Context, orgID int64, rfqID int64, fieldName string, newValue string) error {
	switch fieldName {
	case "origin":
		_, err := r.db.ExecContext(ctx, "UPDATE rfqs SET origin = ?, updated_at = NOW() WHERE org_id = ? AND id = ?", newValue, orgID, rfqID)
		return err
	case "destination":
		_, err := r.db.ExecContext(ctx, "UPDATE rfqs SET destination = ?, updated_at = NOW() WHERE org_id = ? AND id = ?", newValue, orgID, rfqID)
		return err
	case "incoterms":
		_, err := r.db.ExecContext(ctx, "UPDATE rfqs SET incoterms = ?, updated_at = NOW() WHERE org_id = ? AND id = ?", newValue, orgID, rfqID)
		return err
	case "target_date":
		_, err := r.db.ExecContext(ctx, "UPDATE rfqs SET target_date = ?, updated_at = NOW() WHERE org_id = ? AND id = ?", newValue, orgID, rfqID)
		return err
	case "container_count", "quantity":
		_, err := r.db.ExecContext(ctx, "UPDATE rfq_items SET quantity = ?, updated_at = NOW() WHERE rfq_id = ? LIMIT 1", newValue, rfqID)
		return err
	case "weight_kg":
		_, err := r.db.ExecContext(ctx, "UPDATE rfq_items SET weight_kg = ?, updated_at = NOW() WHERE rfq_id = ? LIMIT 1", newValue, rfqID)
		return err
	case "volume_cbm":
		_, err := r.db.ExecContext(ctx, "UPDATE rfq_items SET volume_cbm = ?, updated_at = NOW() WHERE rfq_id = ? LIMIT 1", newValue, rfqID)
		return err
	case "container_type":
		_, err := r.db.ExecContext(ctx, "UPDATE rfq_items SET description = CONCAT(COALESCE(description, ''), ' [Container: ', ?, ']'), updated_at = NOW() WHERE rfq_id = ? LIMIT 1", newValue, rfqID)
		return err
	default:
		return fmt.Errorf("unsupported field name for RFQ update: %s", fieldName)
	}
}

func (r *mysqlRepository) UpdateShipmentChangeValue(ctx context.Context, orgID int64, id int64, newValue string) error {
	res, err := r.db.ExecContext(ctx, `
		UPDATE comm_shipment_changes
		SET new_value = ?, updated_at = NOW()
		WHERE org_id = ? AND id = ? AND status = 'PENDING_APPROVAL'
	`, newValue, orgID, id)
	if err != nil {
		return err
	}
	rows, _ := res.RowsAffected()
	if rows == 0 {
		return domain.ErrShipmentChangeNotFound
	}
	return nil
}

func (r *mysqlRepository) GetRFQQuotationDetails(ctx context.Context, orgID int64, rfqID int64, quoteID int64) (*domain.PrepareQuotationDraftResponse, error) {
	// 1. Fetch RFQ & Customer details
	var rfqRow struct {
		ID            int64   `db:"id"`
		RFQNumber     *string `db:"rfq_number"`
		Origin        *string `db:"origin"`
		Destination   *string `db:"destination"`
		Incoterms     *string `db:"incoterms"`
		CustomerEmail *string `db:"customer_email"`
		CustomerName  *string `db:"customer_name"`
	}

	rfqQuery := `
		SELECT 
			r.id,
			r.rfq_number,
			r.origin,
			r.destination,
			r.incoterms,
			COALESCE(c.email, '') as customer_email,
			COALESCE(c.company_name, c.name, '') as customer_name
		FROM rfqs r
		LEFT JOIN customers c ON r.customer_id = c.id
		WHERE r.org_id = ? AND r.id = ?
		LIMIT 1
	`
	if err := r.db.GetContext(ctx, &rfqRow, rfqQuery, orgID, rfqID); err != nil {
		return nil, fmt.Errorf("failed to retrieve RFQ #%d: %w", rfqID, err)
	}

	// 2. Fetch Quote details (either explicit quoteID or recommended/approved quote)
	var quoteRow struct {
		ID              int64      `db:"id"`
		CarrierName     *string    `db:"carrier_name"`
		Currency        *string    `db:"currency"`
		BuyPrice        *float64   `db:"buy_price"`
		SellPrice       *float64   `db:"sell_price"`
		OceanFreight    *float64   `db:"ocean_freight"`
		OriginCharges   *float64   `db:"origin_charges"`
		DestCharges     *float64   `db:"dest_charges"`
		TransitTimeDays *int       `db:"transit_time_days"`
		FreeDays        *int       `db:"free_days"`
		ValidUntil      *time.Time `db:"valid_until"`
	}

	var quoteQuery string
	var args []interface{}
	if quoteID > 0 {
		quoteQuery = `
			SELECT id, carrier_name, currency, buy_price, sell_price, ocean_freight, origin_charges, destination_charges as dest_charges, transit_time_days, free_days, valid_until
			FROM rfq_quotes
			WHERE rfq_id = ? AND id = ?
			LIMIT 1
		`
		args = []interface{}{rfqID, quoteID}
	} else {
		quoteQuery = `
			SELECT id, carrier_name, currency, buy_price, sell_price, ocean_freight, origin_charges, destination_charges as dest_charges, transit_time_days, free_days, valid_until
			FROM rfq_quotes
			WHERE rfq_id = ?
			ORDER BY 
				CASE 
					WHEN status = 'ACCEPTED' THEN 1
					WHEN status = 'APPROVED' THEN 2
					WHEN status = 'RECOMMENDED' THEN 3
					WHEN status = 'RECEIVED' THEN 4
					ELSE 5
				END ASC,
				is_recommended DESC,
				id DESC
			LIMIT 1
		`
		args = []interface{}{rfqID}
	}

	if err := r.db.GetContext(ctx, &quoteRow, quoteQuery, args...); err != nil {
		return nil, fmt.Errorf("no suitable quotation found for RFQ #%d: %w", rfqID, err)
	}

	carrier := "Standard Ocean Carrier"
	if quoteRow.CarrierName != nil && *quoteRow.CarrierName != "" {
		carrier = *quoteRow.CarrierName
	}
	currency := "USD"
	if quoteRow.Currency != nil && *quoteRow.Currency != "" {
		currency = *quoteRow.Currency
	}
	rfqNumber := fmt.Sprintf("RFQ-%d", rfqID)
	if rfqRow.RFQNumber != nil && *rfqRow.RFQNumber != "" {
		rfqNumber = *rfqRow.RFQNumber
	}
	origin := "Origin Port"
	if rfqRow.Origin != nil && *rfqRow.Origin != "" {
		origin = *rfqRow.Origin
	}
	destination := "Destination Port"
	if rfqRow.Destination != nil && *rfqRow.Destination != "" {
		destination = *rfqRow.Destination
	}
	incoterms := "FOB"
	if rfqRow.Incoterms != nil && *rfqRow.Incoterms != "" {
		incoterms = *rfqRow.Incoterms
	}
	recipientEmail := ""
	if rfqRow.CustomerEmail != nil {
		recipientEmail = *rfqRow.CustomerEmail
	}
	recipientName := "Valued Customer"
	if rfqRow.CustomerName != nil && *rfqRow.CustomerName != "" {
		recipientName = *rfqRow.CustomerName
	}

	buyPrice := 0.0
	if quoteRow.BuyPrice != nil {
		buyPrice = *quoteRow.BuyPrice
	}
	sellPrice := buyPrice * 1.15 // default 15% margin if sell price unset
	if quoteRow.SellPrice != nil && *quoteRow.SellPrice > 0 {
		sellPrice = *quoteRow.SellPrice
	}
	oceanFreight := sellPrice * 0.8
	if quoteRow.OceanFreight != nil && *quoteRow.OceanFreight > 0 {
		oceanFreight = *quoteRow.OceanFreight
	}
	originCharges := 150.0
	if quoteRow.OriginCharges != nil && *quoteRow.OriginCharges > 0 {
		originCharges = *quoteRow.OriginCharges
	}
	destCharges := 120.0
	if quoteRow.DestCharges != nil && *quoteRow.DestCharges > 0 {
		destCharges = *quoteRow.DestCharges
	}
	transitTime := 18
	if quoteRow.TransitTimeDays != nil && *quoteRow.TransitTimeDays > 0 {
		transitTime = *quoteRow.TransitTimeDays
	}
	freeDays := 7
	if quoteRow.FreeDays != nil && *quoteRow.FreeDays > 0 {
		freeDays = *quoteRow.FreeDays
	}
	validUntilStr := time.Now().AddDate(0, 0, 14).Format("2006-01-02")
	if quoteRow.ValidUntil != nil && !quoteRow.ValidUntil.IsZero() {
		validUntilStr = quoteRow.ValidUntil.Format("2006-01-02")
	}

	subject := fmt.Sprintf("Freight Quotation Proposal — %s (%s to %s)", rfqNumber, origin, destination)

	bodyText := fmt.Sprintf(`Dear %s,

Thank you for your freight inquiry. We are pleased to present our official quotation proposal based on your shipment requirements.

Quotation Reference: %s
Routing: %s -> %s
Incoterms: %s
Carrier: %s
Estimated Transit Time: %d days
Port Free Days: %d days
Quotation Validity: %s

Rate Breakdown:
- Ocean Freight: %s %.2f
- Origin Handling Charges: %s %.2f
- Destination Charges: %s %.2f
-----------------------------------------
Total Rate: %s %.2f

To confirm and accept this quotation or if you have any questions, please reply directly to this email.

Best regards,
Logistics Commercial Pricing Desk
`, recipientName, rfqNumber, origin, destination, incoterms, carrier, transitTime, freeDays, validUntilStr,
		currency, oceanFreight, currency, originCharges, currency, destCharges, currency, sellPrice)

	bodyHTML := fmt.Sprintf(`
<div style="font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, Helvetica, Arial, sans-serif; max-width: 600px; color: #1e293b; line-height: 1.5;">
  <div style="border-bottom: 2px solid #2563eb; padding-bottom: 12px; margin-bottom: 20px;">
    <h2 style="color: #0f172a; margin: 0 0 4px 0; font-size: 20px;">Freight Quotation Proposal</h2>
    <span style="color: #64748b; font-size: 13px; font-weight: 500;">Reference: %s</span>
  </div>

  <p>Dear <strong>%s</strong>,</p>
  <p>Thank you for contacting us. We are pleased to provide the official freight quotation proposal for your upcoming shipment:</p>

  <div style="background-color: #f8fafc; border: 1px solid #e2e8f0; border-radius: 8px; padding: 16px; margin: 20px 0;">
    <table style="width: 100%%; border-collapse: collapse; font-size: 14px;">
      <tr>
        <td style="padding: 6px 0; color: #64748b;">Route:</td>
        <td style="padding: 6px 0; font-weight: 600; color: #0f172a;">%s &rarr; %s</td>
      </tr>
      <tr>
        <td style="padding: 6px 0; color: #64748b;">Carrier:</td>
        <td style="padding: 6px 0; font-weight: 600; color: #0f172a;">%s</td>
      </tr>
      <tr>
        <td style="padding: 6px 0; color: #64748b;">Incoterms:</td>
        <td style="padding: 6px 0; font-weight: 600; color: #0f172a;">%s</td>
      </tr>
      <tr>
        <td style="padding: 6px 0; color: #64748b;">Transit Time:</td>
        <td style="padding: 6px 0; font-weight: 600; color: #0f172a;">%d days (approx.)</td>
      </tr>
      <tr>
        <td style="padding: 6px 0; color: #64748b;">Free Time:</td>
        <td style="padding: 6px 0; font-weight: 600; color: #0f172a;">%d days demurrage/detention</td>
      </tr>
      <tr>
        <td style="padding: 6px 0; color: #64748b;">Rate Validity:</td>
        <td style="padding: 6px 0; font-weight: 600; color: #dc2626;">Valid until %s</td>
      </tr>
    </table>
  </div>

  <h3 style="font-size: 15px; color: #0f172a; margin-bottom: 8px;">Itemized Pricing Breakdown</h3>
  <table style="width: 100%%; border-collapse: collapse; font-size: 14px; margin-bottom: 20px;">
    <tr style="border-bottom: 1px solid #e2e8f0;">
      <td style="padding: 8px 0; color: #475569;">Base Ocean Freight</td>
      <td style="padding: 8px 0; text-align: right; font-weight: 500;">%s %.2f</td>
    </tr>
    <tr style="border-bottom: 1px solid #e2e8f0;">
      <td style="padding: 8px 0; color: #475569;">Origin Port & Documentation</td>
      <td style="padding: 8px 0; text-align: right; font-weight: 500;">%s %.2f</td>
    </tr>
    <tr style="border-bottom: 1px solid #e2e8f0;">
      <td style="padding: 8px 0; color: #475569;">Destination Terminal Handling</td>
      <td style="padding: 8px 0; text-align: right; font-weight: 500;">%s %.2f</td>
    </tr>
    <tr style="border-top: 2px solid #cbd5e1; font-weight: 700; font-size: 16px;">
      <td style="padding: 12px 0; color: #0f172a;">Total Customer Rate</td>
      <td style="padding: 12px 0; text-align: right; color: #2563eb;">%s %.2f</td>
    </tr>
  </table>

  <p style="font-size: 13px; color: #64748b;">
    To accept this proposal and reserve vessel space, reply directly to this email. All rates subject to carrier space confirmation and standard commercial conditions.
  </p>
</div>
`, rfqNumber, recipientName, origin, destination, carrier, incoterms, transitTime, freeDays, validUntilStr,
		currency, oceanFreight, currency, originCharges, currency, destCharges, currency, sellPrice)

	return &domain.PrepareQuotationDraftResponse{
		RFQID:           rfqID,
		RFQNumber:       rfqNumber,
		QuoteID:         quoteRow.ID,
		Carrier:         carrier,
		Origin:          origin,
		Destination:     destination,
		Incoterms:       incoterms,
		Currency:        currency,
		TotalBuyPrice:   buyPrice,
		TotalSellPrice:  sellPrice,
		OceanFreight:    oceanFreight,
		OriginCharges:   originCharges,
		DestCharges:     destCharges,
		TransitTimeDays: transitTime,
		FreeDays:        freeDays,
		ValidUntil:      validUntilStr,
		Subject:         subject,
		BodyHTML:        bodyHTML,
		BodyText:        bodyText,
		RecipientEmail:  recipientEmail,
		RecipientName:   recipientName,
	}, nil
}

func (r *mysqlRepository) GetOperationalAnalytics(ctx context.Context, orgID int64) (*domain.OperationalAnalytics, error) {
	analytics := &domain.OperationalAnalytics{}

	// 1. Mailbox summary
	_ = r.db.GetContext(ctx, analytics, `
		SELECT 
			COUNT(*) AS total_mailboxes,
			COALESCE(SUM(CASE WHEN status = 'CONNECTED' THEN 1 ELSE 0 END), 0) AS active_mailboxes,
			COALESCE(SUM(CASE WHEN status = 'SYNCING' THEN 1 ELSE 0 END), 0) AS syncing_mailboxes,
			COALESCE(SUM(CASE WHEN status = 'ERROR' THEN 1 ELSE 0 END), 0) AS error_mailboxes,
			MAX(last_synced_at) AS last_successful_sync_at
		FROM comm_accounts
		WHERE org_id = ?
	`, orgID)

	// 2. Email total
	_ = r.db.GetContext(ctx, &analytics.TotalEmailsSynchronized, `
		SELECT COUNT(*) FROM comm_messages WHERE org_id = ?
	`, orgID)

	// 3. AI Triage Metrics
	var aiAgg struct {
		TotalProcessed      int        `db:"total_processed"`
		LogisticsIdentified int        `db:"logistics_identified"`
		PotentialRFQs       int        `db:"potential_rfqs"`
		RFQsAwaitingReview  int        `db:"rfqs_awaiting_review"`
		FailedJobs          int        `db:"failed_jobs"`
		LastSuccessAt       *time.Time `db:"last_success_at"`
	}
	_ = r.db.GetContext(ctx, &aiAgg, `
		SELECT 
			COUNT(*) AS total_processed,
			COALESCE(SUM(CASE WHEN is_logistics_related = TRUE THEN 1 ELSE 0 END), 0) AS logistics_identified,
			COALESCE(SUM(CASE WHEN intent = 'RFQ_REQUEST' THEN 1 ELSE 0 END), 0) AS potential_rfqs,
			COALESCE(SUM(CASE WHEN intent = 'RFQ_REQUEST' AND review_status = 'PENDING' THEN 1 ELSE 0 END), 0) AS rfqs_awaiting_review,
			COALESCE(SUM(CASE WHEN processing_status = 'FAILED' THEN 1 ELSE 0 END), 0) AS failed_jobs,
			MAX(CASE WHEN processing_status = 'PROCESSED' THEN updated_at END) AS last_success_at
		FROM comm_ai_insights
		WHERE org_id = ?
	`, orgID)
	analytics.TotalAIProcessed = aiAgg.TotalProcessed
	analytics.LogisticsEmailsIdentified = aiAgg.LogisticsIdentified
	analytics.PotentialRFQsDetected = aiAgg.PotentialRFQs
	analytics.RFQsAwaitingReview = aiAgg.RFQsAwaitingReview
	analytics.AIFailedJobs = aiAgg.FailedJobs
	analytics.LastSuccessfulAIAt = aiAgg.LastSuccessAt

	// 4. Awaiting classification
	_ = r.db.GetContext(ctx, &analytics.AwaitingClassification, `
		SELECT COUNT(*) FROM comm_messages m
		LEFT JOIN comm_ai_insights i ON m.id = i.message_id AND m.org_id = i.org_id
		WHERE m.org_id = ? AND i.id IS NULL
	`, orgID)

	// 5. Outbound operations metrics
	var outAgg struct {
		Total  int `db:"outbound_total"`
		Failed int `db:"outbound_failed"`
	}
	_ = r.db.GetContext(ctx, &outAgg, `
		SELECT 
			COUNT(*) AS outbound_total,
			COALESCE(SUM(CASE WHEN status = 'FAILED' THEN 1 ELSE 0 END), 0) AS outbound_failed
		FROM comm_outbound_operations
		WHERE org_id = ?
	`, orgID)
	analytics.OutboundTotal = outAgg.Total
	analytics.OutboundFailed = outAgg.Failed

	return analytics, nil
}

func (r *mysqlRepository) ListRecentWebhookEvents(ctx context.Context, orgID int64, limit int) ([]domain.WebhookEventSummary, error) {
	if limit <= 0 || limit > 100 {
		limit = 50
	}
	query := `
		SELECT e.id, e.account_id, COALESCE(a.email_address, '') AS email_address,
		       COALESCE(a.provider, 'UNKNOWN') AS provider, e.subscription_id,
		       e.event_id, e.change_type, e.status, e.error_message,
		       e.received_at, e.processed_at
		FROM comm_webhook_events e
		LEFT JOIN comm_accounts a ON a.id = e.account_id AND a.org_id = e.org_id
		WHERE e.org_id = ?
		ORDER BY e.received_at DESC
		LIMIT ?
	`
	var events []domain.WebhookEventSummary
	err := r.db.SelectContext(ctx, &events, query, orgID, limit)
	if err != nil {
		return nil, err
	}
	return events, nil
}

func (r *mysqlRepository) ListRecentOutboundOperations(ctx context.Context, orgID int64, limit int) ([]domain.OutboundOperationSummary, error) {
	if limit <= 0 || limit > 100 {
		limit = 50
	}
	query := `
		SELECT o.id, o.account_id, COALESCE(a.email_address, '') AS email_address,
		       o.user_id, o.idempotency_key, o.operation_type, o.status,
		       o.error_message, o.created_at, o.updated_at
		FROM comm_outbound_operations o
		LEFT JOIN comm_accounts a ON a.id = o.account_id AND a.org_id = o.org_id
		WHERE o.org_id = ?
		ORDER BY o.created_at DESC
		LIMIT ?
	`
	var ops []domain.OutboundOperationSummary
	err := r.db.SelectContext(ctx, &ops, query, orgID, limit)
	if err != nil {
		return nil, err
	}
	return ops, nil
}


