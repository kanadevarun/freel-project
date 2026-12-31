package service

import (
	"context"
	"database/sql"
	"encoding/json"
	"errors"
	"fmt"
	"io"
	"os"
	"regexp"
	"strings"
	"sync"
	"time"
	"unicode/utf8"

	"github.com/freel/backend/internal/communications/domain"
	"github.com/freel/backend/internal/communications/provider"
	"github.com/freel/backend/internal/communications/provider/graph"
	"github.com/freel/backend/internal/communications/repository"
	"github.com/freel/backend/internal/middleware"
	"github.com/freel/backend/internal/rbac"
)

// ActionType defines distinct authorization actions on communications resources.
type ActionType string

const (
	ActionRead       ActionType = "READ"
	ActionWrite      ActionType = "WRITE"
	ActionDisconnect ActionType = "DISCONNECT"
	ActionDelete     ActionType = "DELETE"
)

// ThreadDetailResponse encapsulates an email thread along with its messages and CRM associations.
type ThreadDetailResponse struct {
	Thread               domain.EmailThread                 `json:"thread"`
	Messages             []domain.EmailMessage              `json:"messages"`
	LeadAssociations     []domain.EmailLeadAssociation     `json:"lead_associations"`
	CustomerAssociations []domain.EmailCustomerAssociation `json:"customer_associations"`
	RFQAssociations      []domain.EmailRFQAssociation      `json:"rfq_associations"`
}

// CRMContextResponse encapsulates CRM links for a thread.
type CRMContextResponse struct {
	ThreadID             int64                              `json:"thread_id"`
	LeadAssociations     []domain.EmailLeadAssociation     `json:"lead_associations"`
	CustomerAssociations []domain.EmailCustomerAssociation `json:"customer_associations"`
	RFQAssociations      []domain.EmailRFQAssociation      `json:"rfq_associations"`
}

// Service defines the business logic and authorization boundary for communications.
type Service interface {
	AuthorizeAccountAccess(ctx context.Context, accountID int64, action ActionType) (*domain.EmailAccount, error)
	GetAccountsForUser(ctx context.Context) ([]domain.EmailAccountSummary, error)
	GetAccountByID(ctx context.Context, accountID int64) (*domain.EmailAccountSummary, error)
	DisconnectAccount(ctx context.Context, accountID int64) error
	GetFolders(ctx context.Context, accountID int64) ([]domain.EmailFolder, error)
	GetThreads(ctx context.Context, accountID int64, folderID *int64, limit int, offset int) ([]domain.EmailThread, error)
	FilterThreads(ctx context.Context, accountID int64, filter domain.ThreadFilter) ([]domain.EmailThread, error)
	ArchiveThread(ctx context.Context, accountID int64, threadID int64, isArchived bool) error
	StarThread(ctx context.Context, accountID int64, threadID int64, isStarred bool) error
	TrashThread(ctx context.Context, accountID int64, threadID int64, isTrashed bool) error
	ListLabels(ctx context.Context, accountID int64) ([]domain.EmailLabel, error)
	CreateLabel(ctx context.Context, accountID int64, name string, color string) (*domain.EmailLabel, error)
	SetThreadLabels(ctx context.Context, accountID int64, threadID int64, labelIDs []int64) ([]int64, error)
	MarkMessageRead(ctx context.Context, accountID int64, messageID int64, isRead bool) error
	GetThreadDetail(ctx context.Context, accountID int64, threadID int64) (*ThreadDetailResponse, error)
	AssociateLead(ctx context.Context, threadID int64, leadID int64, assocType string) error
	AssociateCustomer(ctx context.Context, threadID int64, customerID int64, assocType string) error
	AssociateRFQ(ctx context.Context, threadID int64, rfqID int64, assocType string) error
	RemoveLeadAssociation(ctx context.Context, threadID int64, leadID int64) error
	RemoveCustomerAssociation(ctx context.Context, threadID int64, customerID int64) error
	RemoveRFQAssociation(ctx context.Context, threadID int64, rfqID int64) error
	GetThreadsForLead(ctx context.Context, leadID int64) ([]domain.EmailThread, error)
	GetThreadsForCustomer(ctx context.Context, customerID int64) ([]domain.EmailThread, error)
	GetThreadsForRFQ(ctx context.Context, rfqID int64) ([]domain.EmailThread, error)
	SearchCRMEntities(ctx context.Context, entityType string, query string) ([]domain.CRMEntitySearchResult, error)
	GetSuggestedAssociations(ctx context.Context, accountID int64, threadID int64) ([]domain.CRMAssociationSuggestion, error)
	GetCRMContext(ctx context.Context, threadID int64) (*CRMContextResponse, error)

	// Shipment Change Detection & Review (Task 13 Phase 5)
	GetThreadShipmentChanges(ctx context.Context, threadID int64) ([]domain.ShipmentChange, error)
	GetRFQShipmentChanges(ctx context.Context, rfqID int64) ([]domain.ShipmentChange, error)
	ApproveShipmentChange(ctx context.Context, changeID int64) error
	RejectShipmentChange(ctx context.Context, changeID int64) error
	UpdateShipmentChangeValue(ctx context.Context, changeID int64, newValue string) error
	BulkApproveShipmentChanges(ctx context.Context, changeIDs []int64) ([]int64, error)
	DetectShipmentChanges(ctx context.Context, rfqID int64, threadID int64, messageID int64, details domain.ExtractedFreightDetails, snippet string) ([]domain.ShipmentChange, error)
	PrepareQuotationDraft(ctx context.Context, rfqID int64, quoteID int64) (*domain.PrepareQuotationDraftResponse, error)

	// OAuth Lifecycle (Task 4)
	GetOAuthStatus(providerName string) map[string]interface{}
	InitiateOAuth(ctx context.Context, providerName string, accessLevel string, allowedRoles []string) (string, error)
	CompleteOAuth(ctx context.Context, providerName string, code string, stateToken string) (*domain.EmailAccountSummary, error)

	// Token Management
	GetValidAccessToken(ctx context.Context, account *domain.EmailAccount) (string, error)

	// Mailbox Provider Operations (Task 4)
	SyncMailboxFolders(ctx context.Context, accountID int64) ([]domain.EmailFolder, error)
	GetAccountMessages(ctx context.Context, accountID int64, folderID string, limit int, pageToken string) ([]domain.EmailMessage, string, error)
	GetAccountMessageDetail(ctx context.Context, accountID int64, messageID string) (*domain.EmailMessage, error)

	// Outbound Operations, Drafts, Replies & Attachments (Task 6)
	SendEmail(ctx context.Context, accountID int64, req domain.SendEmailRequest, idempotencyKey string) (*domain.EmailOutboundOperation, error)
	CreateDraft(ctx context.Context, accountID int64, req domain.DraftRequest) (*domain.EmailMessage, error)
	GetDraft(ctx context.Context, accountID int64, draftID int64) (*domain.EmailMessage, error)
	ListDrafts(ctx context.Context, accountID int64, limit int, offset int) ([]domain.EmailMessage, error)
	UpdateDraft(ctx context.Context, accountID int64, draftID int64, req domain.DraftRequest) (*domain.EmailMessage, error)
	SendDraft(ctx context.Context, accountID int64, draftID int64, idempotencyKey string) (*domain.EmailOutboundOperation, error)
	DeleteDraft(ctx context.Context, accountID int64, draftID int64) error
	AddDraftAttachment(ctx context.Context, accountID int64, draftID int64, att domain.AttachmentInput) (*domain.EmailAttachment, error)
	DeleteDraftAttachment(ctx context.Context, accountID int64, draftID int64, attachmentID int64) error
	ReplyToMessage(ctx context.Context, accountID int64, messageID int64, req domain.ReplyRequest, replyAll bool) (*domain.EmailMessage, error)
	ForwardMessage(ctx context.Context, accountID int64, messageID int64, req domain.ForwardRequest) (*domain.EmailMessage, error)
	GetOutboundOperation(ctx context.Context, accountID int64, idempotencyKey string) (*domain.EmailOutboundOperation, error)
	DownloadAttachment(ctx context.Context, accountID int64, attachmentID int64) (*domain.EmailAttachment, []byte, error)
	DownloadAttachmentStream(ctx context.Context, accountID int64, attachmentID int64) (*domain.EmailAttachment, io.ReadCloser, int64, error)

	// Email Settings & Configuration (Task 11)
	GetEmailSettings(ctx context.Context) (*domain.EmailSettings, error)
	UpdateEmailSettings(ctx context.Context, settings domain.EmailSettings) (*domain.EmailSettings, error)
	GetAIProcessingActivity(ctx context.Context) (*domain.AIProcessingActivity, error)
	UpdateAccountConfiguration(ctx context.Context, accountID int64, displayName, accessLevel string, roles []string, processingEnabled bool) (*domain.EmailAccountSummary, error)
	ToggleAccountProcessing(ctx context.Context, accountID int64) (bool, error)

	// Operational Analytics & Monitoring (Task 17)
	GetOperationalAnalytics(ctx context.Context) (*domain.OperationalAnalytics, error)
	ListRecentWebhookEvents(ctx context.Context, limit int) ([]domain.WebhookEventSummary, error)
	ListRecentOutboundOperations(ctx context.Context, limit int) ([]domain.OutboundOperationSummary, error)
}

type communicationsService struct {
	repo             repository.Repository
	providerRegistry *provider.Registry
	cipher           *TokenCipher
	stateStore       graph.StateStore
	accountRefreshMu sync.Map // protects concurrent refresh per accountID
	storageDir       string
}

// NewService instantiates the communications service layer.
func NewService(repo repository.Repository, registry *provider.Registry, cipher *TokenCipher, stateStores ...graph.StateStore) Service {
	if cipher == nil {
		cipher = NewTokenCipher("")
	}
	var store graph.StateStore
	if len(stateStores) > 0 && stateStores[0] != nil {
		store = stateStores[0]
	} else {
		store = graph.NewMemoryStateStore()
	}

	storageDir := os.Getenv("ATTACHMENT_STORAGE_DIR")
	if storageDir == "" {
		storageDir = "data/attachments"
	}

	return &communicationsService{
		repo:             repo,
		providerRegistry: registry,
		cipher:           cipher,
		stateStore:       store,
		storageDir:       storageDir,
	}
}

// AuthorizeAccountAccess enforces multi-tenant organization isolation and mailbox ownership policies.
func (s *communicationsService) AuthorizeAccountAccess(ctx context.Context, accountID int64, action ActionType) (*domain.EmailAccount, error) {
	userCtx, ok := middleware.GetUserContext(ctx)
	if !ok || userCtx.OrgID <= 0 {
		return nil, domain.ErrUnauthorized
	}

	account, err := s.repo.GetAccountByID(ctx, userCtx.OrgID, accountID)
	if err != nil {
		return nil, err
	}

	// Multi-tenant OrgID guard
	if account.OrgID != userCtx.OrgID {
		return nil, domain.ErrAccountNotFound // Return 404 to avoid leaking cross-tenant account existence
	}

	// Policy evaluation
	switch account.AccessLevel {
	case domain.AccessLevelPrivate:
		// Administrator can disconnect or delete an orphaned mailbox, but cannot read or send private mail
		if (action == ActionDisconnect || action == ActionDelete) && strings.ToUpper(userCtx.Role) == rbac.RoleSuperAdmin {
			return account, nil
		}
		if account.UserID != userCtx.UserID {
			return nil, domain.ErrForbiddenPrivateMailbox
		}

	case domain.AccessLevelSharedTeam:
		if strings.ToUpper(userCtx.Role) == rbac.RoleSuperAdmin {
			return account, nil
		}
		if !account.HasRole(userCtx.Role) {
			return nil, domain.ErrForbiddenTeamMailbox
		}

	case domain.AccessLevelOrganization:
		// Any member of the authenticated organization can access
		return account, nil

	default:
		return nil, domain.ErrForbiddenPrivateMailbox
	}

	return account, nil
}

// GetAccountsForUser retrieves accessible email accounts for the authenticated user, omitting credentials.
func (s *communicationsService) GetAccountsForUser(ctx context.Context) ([]domain.EmailAccountSummary, error) {
	userCtx, ok := middleware.GetUserContext(ctx)
	if !ok || userCtx.OrgID <= 0 {
		return nil, domain.ErrUnauthorized
	}

	accounts, err := s.repo.ListAccountsForOrg(ctx, userCtx.OrgID)
	if err != nil {
		return nil, err
	}

	var visible []domain.EmailAccountSummary
	for _, a := range accounts {
		if a.CanAccess(userCtx.UserID, userCtx.Role) {
			visible = append(visible, a.ToSummary())
		}
	}
	return visible, nil
}

// GetAccountByID retrieves a single accessible account summary.
func (s *communicationsService) GetAccountByID(ctx context.Context, accountID int64) (*domain.EmailAccountSummary, error) {
	account, err := s.AuthorizeAccountAccess(ctx, accountID, ActionRead)
	if err != nil {
		return nil, err
	}
	summary := account.ToSummary()
	return &summary, nil
}

// DisconnectAccount securely purges tokens and marks mailbox status as DISCONNECTED.
func (s *communicationsService) DisconnectAccount(ctx context.Context, accountID int64) error {
	account, err := s.AuthorizeAccountAccess(ctx, accountID, ActionDisconnect)
	if err != nil {
		return err
	}

	// Purge OAuth credentials and update status
	if err := s.repo.UpdateAccountTokens(ctx, account.OrgID, account.ID, nil, nil, nil); err != nil {
		return err
	}

	statusDesc := "Disconnected by user"
	return s.repo.UpdateAccountStatus(ctx, account.OrgID, account.ID, domain.AccountStatusDisconnected, &statusDesc)
}

// GetFolders lists mailbox folders for an authorized account.
func (s *communicationsService) GetFolders(ctx context.Context, accountID int64) ([]domain.EmailFolder, error) {
	account, err := s.AuthorizeAccountAccess(ctx, accountID, ActionRead)
	if err != nil {
		return nil, err
	}
	return s.repo.ListFoldersByAccount(ctx, account.OrgID, account.ID)
}

// GetThreads lists conversations for an authorized account, with optional folder filtering and pagination.
func (s *communicationsService) GetThreads(ctx context.Context, accountID int64, folderID *int64, limit int, offset int) ([]domain.EmailThread, error) {
	account, err := s.AuthorizeAccountAccess(ctx, accountID, ActionRead)
	if err != nil {
		return nil, err
	}
	return s.repo.ListThreadsByAccount(ctx, account.OrgID, account.ID, folderID, limit, offset)
}

// FilterThreads returns filtered and searched conversation threads for an account.
func (s *communicationsService) FilterThreads(ctx context.Context, accountID int64, filter domain.ThreadFilter) ([]domain.EmailThread, error) {
	account, err := s.AuthorizeAccountAccess(ctx, accountID, ActionRead)
	if err != nil {
		return nil, err
	}
	if filter.FolderID != nil {
		folder, err := s.repo.GetFolderByID(ctx, account.OrgID, *filter.FolderID)
		if err != nil || folder == nil || folder.AccountID != account.ID {
			return nil, domain.ErrFolderNotFound
		}
		filter.FolderType = folder.FolderType
	}
	threads, err := s.repo.FilterThreadsByAccount(ctx, account.OrgID, account.ID, filter)
	if err != nil {
		return nil, err
	}
	return threads, s.attachLabels(ctx, account.OrgID, threads)
}

// attachLabels fills each thread's label ids with one query for the whole list.
func (s *communicationsService) attachLabels(ctx context.Context, orgID int64, threads []domain.EmailThread) error {
	ids := make([]int64, len(threads))
	for i, t := range threads {
		ids[i] = t.ID
	}
	byThread, err := s.repo.LabelsForThreads(ctx, orgID, ids)
	if err != nil {
		return err
	}
	for i := range threads {
		threads[i].Labels = byThread[threads[i].ID]
		if threads[i].Labels == nil {
			threads[i].Labels = []int64{}
		}
	}
	return nil
}

// ownThread returns the thread when it belongs to this mailbox.
func (s *communicationsService) ownThread(ctx context.Context, account *domain.EmailAccount, threadID int64) error {
	thread, err := s.repo.GetThreadByID(ctx, account.OrgID, threadID)
	if err != nil || thread == nil || thread.AccountID != account.ID {
		return domain.ErrThreadNotFound
	}
	return nil
}

// TrashThread moves a thread to Trash, or back out of it.
func (s *communicationsService) TrashThread(ctx context.Context, accountID int64, threadID int64, isTrashed bool) error {
	account, err := s.AuthorizeAccountAccess(ctx, accountID, ActionWrite)
	if err != nil {
		return err
	}
	if err := s.ownThread(ctx, account, threadID); err != nil {
		return err
	}
	return s.repo.UpdateThreadTrashStatus(ctx, account.OrgID, threadID, isTrashed)
}

// ListLabels returns the mailbox's labels with their thread counts.
func (s *communicationsService) ListLabels(ctx context.Context, accountID int64) ([]domain.EmailLabel, error) {
	account, err := s.AuthorizeAccountAccess(ctx, accountID, ActionRead)
	if err != nil {
		return nil, err
	}
	labels, err := s.repo.ListLabels(ctx, account.OrgID, account.ID)
	if labels == nil {
		labels = []domain.EmailLabel{}
	}
	return labels, err
}

var labelColor = regexp.MustCompile(`^#[0-9a-fA-F]{6}$`)
var labelPalette = []string{"#7c3aed", "#0891b2", "#d97706", "#16a34a", "#dc2626", "#2563eb", "#db2777", "#0d9488"}

// CreateLabel adds a label to the mailbox; an existing name returns that label.
func (s *communicationsService) CreateLabel(ctx context.Context, accountID int64, name string, color string) (*domain.EmailLabel, error) {
	account, err := s.AuthorizeAccountAccess(ctx, accountID, ActionWrite)
	if err != nil {
		return nil, err
	}
	name = strings.Join(strings.Fields(name), " ")
	if name == "" || utf8.RuneCountInString(name) > 30 {
		return nil, domain.ErrInvalidLabel
	}
	if !labelColor.MatchString(color) {
		existing, _ := s.repo.ListLabels(ctx, account.OrgID, account.ID)
		color = labelPalette[len(existing)%len(labelPalette)]
	}
	label := &domain.EmailLabel{OrgID: account.OrgID, AccountID: account.ID, Name: name, Color: color}
	if err := s.repo.CreateLabel(ctx, label); err != nil {
		return nil, err
	}
	return label, nil
}

// SetThreadLabels replaces a thread's labels; every label must be this mailbox's own.
func (s *communicationsService) SetThreadLabels(ctx context.Context, accountID int64, threadID int64, labelIDs []int64) ([]int64, error) {
	account, err := s.AuthorizeAccountAccess(ctx, accountID, ActionWrite)
	if err != nil {
		return nil, err
	}
	if err := s.ownThread(ctx, account, threadID); err != nil {
		return nil, err
	}
	own, err := s.repo.ListLabels(ctx, account.OrgID, account.ID)
	if err != nil {
		return nil, err
	}
	mine := map[int64]bool{}
	for _, l := range own {
		mine[l.ID] = true
	}
	ids := []int64{}
	seen := map[int64]bool{}
	for _, id := range labelIDs {
		if !mine[id] {
			return nil, domain.ErrLabelNotFound
		}
		if !seen[id] {
			seen[id] = true
			ids = append(ids, id)
		}
	}
	return ids, s.repo.SetThreadLabels(ctx, account.OrgID, threadID, ids)
}

// ArchiveThread modifies a conversation thread's archived state.
func (s *communicationsService) ArchiveThread(ctx context.Context, accountID int64, threadID int64, isArchived bool) error {
	account, err := s.AuthorizeAccountAccess(ctx, accountID, ActionWrite)
	if err != nil {
		return err
	}
	thread, err := s.repo.GetThreadByID(ctx, account.OrgID, threadID)
	if err != nil || thread == nil || thread.AccountID != account.ID {
		return domain.ErrThreadNotFound
	}
	return s.repo.UpdateThreadArchiveStatus(ctx, account.OrgID, threadID, isArchived)
}

// StarThread modifies a conversation thread's starred state.
func (s *communicationsService) StarThread(ctx context.Context, accountID int64, threadID int64, isStarred bool) error {
	account, err := s.AuthorizeAccountAccess(ctx, accountID, ActionWrite)
	if err != nil {
		return err
	}
	thread, err := s.repo.GetThreadByID(ctx, account.OrgID, threadID)
	if err != nil || thread == nil || thread.AccountID != account.ID {
		return domain.ErrThreadNotFound
	}
	return s.repo.UpdateThreadStarStatus(ctx, account.OrgID, threadID, isStarred)
}

// MarkMessageRead marks an individual message as read or unread, updating thread unread counts.
func (s *communicationsService) MarkMessageRead(ctx context.Context, accountID int64, messageID int64, isRead bool) error {
	account, err := s.AuthorizeAccountAccess(ctx, accountID, ActionWrite)
	if err != nil {
		return err
	}
	msg, err := s.repo.GetMessageByID(ctx, account.OrgID, messageID)
	if err != nil || msg == nil || msg.AccountID != account.ID {
		return domain.ErrMessageNotFound
	}
	if err := s.repo.MarkMessageRead(ctx, account.OrgID, messageID, isRead); err != nil {
		return err
	}
	_ = s.repo.RecomputeThreadStats(ctx, account.OrgID, msg.ThreadID)
	return nil
}

// GetThreadDetail retrieves thread metadata, child messages, attachments, and CRM associations.
func (s *communicationsService) GetThreadDetail(ctx context.Context, accountID int64, threadID int64) (*ThreadDetailResponse, error) {
	account, err := s.AuthorizeAccountAccess(ctx, accountID, ActionRead)
	if err != nil {
		return nil, err
	}

	thread, err := s.repo.GetThreadByID(ctx, account.OrgID, threadID)
	if err != nil {
		return nil, err
	}
	if thread.AccountID != account.ID {
		return nil, domain.ErrThreadNotFound
	}

	messages, err := s.repo.ListMessagesByThread(ctx, account.OrgID, threadID)
	if err != nil {
		return nil, err
	}
	// Files sent with each message; inline images (signatures, logos) stay out of the list.
	// shortcut: one query per message with files; threads are short, batch it if they grow.
	for i := range messages {
		if !messages[i].HasAttachments {
			continue
		}
		atts, err := s.repo.ListAttachmentsByMessage(ctx, account.OrgID, messages[i].ID)
		if err != nil {
			continue
		}
		for _, a := range atts {
			if !a.IsInline {
				messages[i].Attachments = append(messages[i].Attachments, a)
			}
		}
	}

	leadAssocs, err := s.repo.ListLeadAssociationsByThread(ctx, account.OrgID, threadID)
	if err != nil {
		leadAssocs = []domain.EmailLeadAssociation{}
	}

	customerAssocs, err := s.repo.ListCustomerAssociationsByThread(ctx, account.OrgID, threadID)
	if err != nil {
		customerAssocs = []domain.EmailCustomerAssociation{}
	}

	rfqAssocs, err := s.repo.ListRFQAssociationsByThread(ctx, account.OrgID, threadID)
	if err != nil {
		rfqAssocs = []domain.EmailRFQAssociation{}
	}

	withLabels := []domain.EmailThread{*thread}
	if err := s.attachLabels(ctx, account.OrgID, withLabels); err != nil {
		return nil, err
	}

	return &ThreadDetailResponse{
		Thread:               withLabels[0],
		Messages:             messages,
		LeadAssociations:     leadAssocs,
		CustomerAssociations: customerAssocs,
		RFQAssociations:      rfqAssocs,
	}, nil
}

// AssociateLead links an email conversation to a CRM Lead after validating ownership.
func (s *communicationsService) AssociateLead(ctx context.Context, threadID int64, leadID int64, assocType string) error {
	userCtx, ok := middleware.GetUserContext(ctx)
	if !ok || userCtx.OrgID <= 0 {
		return domain.ErrUnauthorized
	}

	// Verify thread existence and organization isolation
	thread, err := s.repo.GetThreadByID(ctx, userCtx.OrgID, threadID)
	if err != nil || thread == nil || thread.OrgID != userCtx.OrgID {
		return domain.ErrThreadNotFound
	}

	// Strict organization ownership verification on CRM entity
	exists, err := s.repo.VerifyLeadOwnership(ctx, userCtx.OrgID, leadID)
	if err != nil || !exists {
		return domain.ErrCRMRecordNotFound
	}

	if assocType == "" {
		assocType = domain.AssocTypeManual
	}

	assoc := &domain.EmailLeadAssociation{
		ThreadID:           threadID,
		LeadID:             leadID,
		OrgID:              userCtx.OrgID,
		AssociationType:    assocType,
		AssociatedByUserID: userCtx.UserID,
	}
	return s.repo.CreateLeadAssociation(ctx, assoc)
}

// AssociateCustomer links an email conversation to a CRM Customer after validating ownership.
func (s *communicationsService) AssociateCustomer(ctx context.Context, threadID int64, customerID int64, assocType string) error {
	userCtx, ok := middleware.GetUserContext(ctx)
	if !ok || userCtx.OrgID <= 0 {
		return domain.ErrUnauthorized
	}

	// Verify thread existence and organization isolation
	thread, err := s.repo.GetThreadByID(ctx, userCtx.OrgID, threadID)
	if err != nil || thread == nil || thread.OrgID != userCtx.OrgID {
		return domain.ErrThreadNotFound
	}

	// Strict organization ownership verification on CRM entity
	exists, err := s.repo.VerifyCustomerOwnership(ctx, userCtx.OrgID, customerID)
	if err != nil || !exists {
		return domain.ErrCRMRecordNotFound
	}

	if assocType == "" {
		assocType = domain.AssocTypeManual
	}

	assoc := &domain.EmailCustomerAssociation{
		ThreadID:           threadID,
		CustomerID:         customerID,
		OrgID:              userCtx.OrgID,
		AssociationType:    assocType,
		AssociatedByUserID: userCtx.UserID,
	}
	return s.repo.CreateCustomerAssociation(ctx, assoc)
}

// AssociateRFQ links an email conversation to a CRM RFQ after validating ownership.
func (s *communicationsService) AssociateRFQ(ctx context.Context, threadID int64, rfqID int64, assocType string) error {
	userCtx, ok := middleware.GetUserContext(ctx)
	if !ok || userCtx.OrgID <= 0 {
		return domain.ErrUnauthorized
	}

	// Verify thread existence and organization isolation
	thread, err := s.repo.GetThreadByID(ctx, userCtx.OrgID, threadID)
	if err != nil || thread == nil || thread.OrgID != userCtx.OrgID {
		return domain.ErrThreadNotFound
	}

	// Strict organization ownership verification on CRM entity
	exists, err := s.repo.VerifyRFQOwnership(ctx, userCtx.OrgID, rfqID)
	if err != nil || !exists {
		return domain.ErrCRMRecordNotFound
	}

	if assocType == "" {
		assocType = domain.AssocTypeManual
	}

	assoc := &domain.EmailRFQAssociation{
		ThreadID:           threadID,
		RFQID:              rfqID,
		OrgID:              userCtx.OrgID,
		AssociationType:    assocType,
		AssociatedByUserID: userCtx.UserID,
	}
	return s.repo.CreateRFQAssociation(ctx, assoc)
}

// RemoveLeadAssociation disassociates a conversation thread from a CRM Lead.
func (s *communicationsService) RemoveLeadAssociation(ctx context.Context, threadID int64, leadID int64) error {
	userCtx, ok := middleware.GetUserContext(ctx)
	if !ok || userCtx.OrgID <= 0 {
		return domain.ErrUnauthorized
	}

	thread, err := s.repo.GetThreadByID(ctx, userCtx.OrgID, threadID)
	if err != nil || thread == nil || thread.OrgID != userCtx.OrgID {
		return domain.ErrThreadNotFound
	}

	return s.repo.DeleteLeadAssociation(ctx, userCtx.OrgID, threadID, leadID)
}

// RemoveCustomerAssociation disassociates a conversation thread from a CRM Customer.
func (s *communicationsService) RemoveCustomerAssociation(ctx context.Context, threadID int64, customerID int64) error {
	userCtx, ok := middleware.GetUserContext(ctx)
	if !ok || userCtx.OrgID <= 0 {
		return domain.ErrUnauthorized
	}

	thread, err := s.repo.GetThreadByID(ctx, userCtx.OrgID, threadID)
	if err != nil || thread == nil || thread.OrgID != userCtx.OrgID {
		return domain.ErrThreadNotFound
	}

	return s.repo.DeleteCustomerAssociation(ctx, userCtx.OrgID, threadID, customerID)
}

// RemoveRFQAssociation disassociates a conversation thread from a CRM RFQ.
func (s *communicationsService) RemoveRFQAssociation(ctx context.Context, threadID int64, rfqID int64) error {
	userCtx, ok := middleware.GetUserContext(ctx)
	if !ok || userCtx.OrgID <= 0 {
		return domain.ErrUnauthorized
	}

	thread, err := s.repo.GetThreadByID(ctx, userCtx.OrgID, threadID)
	if err != nil || thread == nil || thread.OrgID != userCtx.OrgID {
		return domain.ErrThreadNotFound
	}

	return s.repo.DeleteRFQAssociation(ctx, userCtx.OrgID, threadID, rfqID)
}

func (s *communicationsService) redactRestrictedThreads(ctx context.Context, orgID int64, userID int64, threads []domain.EmailThread) ([]domain.EmailThread, error) {
	if len(threads) == 0 {
		return threads, nil
	}
	accountPrivacy := make(map[int64]bool)
	for i := range threads {
		t := &threads[i]
		restricted, known := accountPrivacy[t.AccountID]
		if !known {
			account, err := s.repo.GetAccountByID(ctx, orgID, t.AccountID)
			if err != nil || account == nil {
				restricted = true
			} else {
				if account.AccessLevel == domain.AccessLevelPrivate && account.UserID != userID {
					restricted = true
				} else {
					restricted = false
				}
			}
			accountPrivacy[t.AccountID] = restricted
		}

		if restricted {
			t.IsRestricted = true
			t.Snippet = "[Private Mailbox — Access Restricted]"
		}
	}
	return threads, nil
}

// GetThreadsForLead retrieves all email conversations associated with a CRM Lead.
func (s *communicationsService) GetThreadsForLead(ctx context.Context, leadID int64) ([]domain.EmailThread, error) {
	userCtx, ok := middleware.GetUserContext(ctx)
	if !ok || userCtx.OrgID <= 0 {
		return nil, domain.ErrUnauthorized
	}

	exists, err := s.repo.VerifyLeadOwnership(ctx, userCtx.OrgID, leadID)
	if err != nil || !exists {
		return nil, domain.ErrCRMRecordNotFound
	}

	threads, err := s.repo.ListThreadsByLead(ctx, userCtx.OrgID, leadID)
	if err != nil {
		return nil, err
	}
	return s.redactRestrictedThreads(ctx, userCtx.OrgID, userCtx.UserID, threads)
}

// GetThreadsForCustomer retrieves all email conversations associated with a CRM Customer.
func (s *communicationsService) GetThreadsForCustomer(ctx context.Context, customerID int64) ([]domain.EmailThread, error) {
	userCtx, ok := middleware.GetUserContext(ctx)
	if !ok || userCtx.OrgID <= 0 {
		return nil, domain.ErrUnauthorized
	}

	exists, err := s.repo.VerifyCustomerOwnership(ctx, userCtx.OrgID, customerID)
	if err != nil || !exists {
		return nil, domain.ErrCRMRecordNotFound
	}

	threads, err := s.repo.ListThreadsByCustomer(ctx, userCtx.OrgID, customerID)
	if err != nil {
		return nil, err
	}
	return s.redactRestrictedThreads(ctx, userCtx.OrgID, userCtx.UserID, threads)
}

// GetThreadsForRFQ retrieves all email conversations associated with a CRM RFQ.
func (s *communicationsService) GetThreadsForRFQ(ctx context.Context, rfqID int64) ([]domain.EmailThread, error) {
	userCtx, ok := middleware.GetUserContext(ctx)
	if !ok || userCtx.OrgID <= 0 {
		return nil, domain.ErrUnauthorized
	}

	exists, err := s.repo.VerifyRFQOwnership(ctx, userCtx.OrgID, rfqID)
	if err != nil || !exists {
		return nil, domain.ErrCRMRecordNotFound
	}

	threads, err := s.repo.ListThreadsByRFQ(ctx, userCtx.OrgID, rfqID)
	if err != nil {
		return nil, err
	}
	return s.redactRestrictedThreads(ctx, userCtx.OrgID, userCtx.UserID, threads)
}

// SearchCRMEntities searches for Leads, Customers, or RFQs for manual linking.
func (s *communicationsService) SearchCRMEntities(ctx context.Context, entityType string, query string) ([]domain.CRMEntitySearchResult, error) {
	userCtx, ok := middleware.GetUserContext(ctx)
	if !ok || userCtx.OrgID <= 0 {
		return nil, domain.ErrUnauthorized
	}

	normType := strings.ToUpper(strings.TrimSpace(entityType))
	switch normType {
	case "LEAD":
		return s.repo.SearchLeads(ctx, userCtx.OrgID, query, 15)
	case "CUSTOMER":
		return s.repo.SearchCustomers(ctx, userCtx.OrgID, query, 15)
	case "RFQ":
		return s.repo.SearchRFQs(ctx, userCtx.OrgID, query, 15)
	default:
		return nil, domain.ErrInvalidCRMEntityType
	}
}

var rfqRefRegex = regexp.MustCompile(`(?i)\b(?:RFQ|QUOTATION|QUOTE)[-_#\s]*([A-Z0-9_-]+)`)

// GetSuggestedAssociations extracts candidate signals from a thread and queries matching CRM entities.
func (s *communicationsService) GetSuggestedAssociations(ctx context.Context, accountID int64, threadID int64) ([]domain.CRMAssociationSuggestion, error) {
	account, err := s.AuthorizeAccountAccess(ctx, accountID, ActionRead)
	if err != nil {
		return nil, err
	}

	thread, err := s.repo.GetThreadByID(ctx, account.OrgID, threadID)
	if err != nil || thread == nil {
		return nil, domain.ErrThreadNotFound
	}

	messages, err := s.repo.ListMessagesByThread(ctx, account.OrgID, threadID)
	if err != nil {
		return nil, err
	}

	// 1. Gather existing associations so we can flag them as already linked
	leadAssocs, _ := s.repo.ListLeadAssociationsByThread(ctx, account.OrgID, threadID)
	linkedLeads := make(map[int64]bool)
	for _, a := range leadAssocs {
		linkedLeads[a.LeadID] = true
	}

	custAssocs, _ := s.repo.ListCustomerAssociationsByThread(ctx, account.OrgID, threadID)
	linkedCusts := make(map[int64]bool)
	for _, a := range custAssocs {
		linkedCusts[a.CustomerID] = true
	}

	rfqAssocs, _ := s.repo.ListRFQAssociationsByThread(ctx, account.OrgID, threadID)
	linkedRFQs := make(map[int64]bool)
	for _, a := range rfqAssocs {
		linkedRFQs[a.RFQID] = true
	}

	// 2. Extract unique candidate emails and RFQ references
	emailMap := make(map[string]bool)
	refMap := make(map[string]bool)

	if thread.Subject != "" {
		for _, m := range rfqRefRegex.FindAllStringSubmatch(thread.Subject, -1) {
			if len(m) > 1 && len(m[1]) >= 2 {
				refMap[m[1]] = true
				refMap["RFQ-"+m[1]] = true
			}
		}
	}

	for _, msg := range messages {
		if msg.SenderEmail != "" {
			emailMap[strings.ToLower(strings.TrimSpace(msg.SenderEmail))] = true
		}
		for _, r := range msg.Recipients {
			if r.Email != "" {
				emailMap[strings.ToLower(strings.TrimSpace(r.Email))] = true
			}
		}
		for _, m := range rfqRefRegex.FindAllStringSubmatch(msg.Subject, -1) {
			if len(m) > 1 && len(m[1]) >= 2 {
				refMap[m[1]] = true
				refMap["RFQ-"+m[1]] = true
			}
		}
	}

	var emailList []string
	for em := range emailMap {
		emailList = append(emailList, em)
	}

	var refList []string
	for rf := range refMap {
		refList = append(refList, rf)
	}

	var suggestions []domain.CRMAssociationSuggestion

	// 3. Find Leads matching candidate emails
	if len(emailList) > 0 {
		leadSugg, err := s.repo.FindLeadSuggestionsByEmails(ctx, account.OrgID, emailList)
		if err == nil {
			for _, sg := range leadSugg {
				sg.IsAlreadyLinked = linkedLeads[sg.EntityID]
				suggestions = append(suggestions, sg)
			}
		}

		// 4. Find Customers matching candidate emails
		custSugg, err := s.repo.FindCustomerSuggestionsByEmails(ctx, account.OrgID, emailList)
		if err == nil {
			for _, sg := range custSugg {
				sg.IsAlreadyLinked = linkedCusts[sg.EntityID]
				sg.MatchOutcome = domain.CustomerMatchExact
				suggestions = append(suggestions, sg)
			}
		}

		// 4b. Find Customers matching email domain (fallback/enrichment)
		domainMap := make(map[string]bool)
		for _, em := range emailList {
			parts := strings.Split(em, "@")
			if len(parts) == 2 {
				dom := strings.ToLower(strings.TrimSpace(parts[1]))
				if dom != "" && !strings.Contains(dom, "gmail.com") && !strings.Contains(dom, "yahoo.com") && !strings.Contains(dom, "outlook.com") && !strings.Contains(dom, "hotmail.com") {
					domainMap[dom] = true
				}
			}
		}
		for dom := range domainMap {
			domSugg, err := s.repo.FindCustomerSuggestionsByDomain(ctx, account.OrgID, dom)
			if err == nil {
				for _, sg := range domSugg {
					sg.IsAlreadyLinked = linkedCusts[sg.EntityID]
					sg.MatchOutcome = domain.CustomerMatchHighConfidence
					alreadyAdded := false
					for _, existing := range suggestions {
						if existing.EntityType == "CUSTOMER" && existing.EntityID == sg.EntityID {
							alreadyAdded = true
							break
						}
					}
					if !alreadyAdded {
						suggestions = append(suggestions, sg)
					}
				}
			}
		}
	}

	// 5. Find RFQs matching references
	if len(refList) > 0 {
		rfqSugg, err := s.repo.FindRFQSuggestionsByReferences(ctx, account.OrgID, refList, nil)
		if err == nil {
			for _, sg := range rfqSugg {
				sg.IsAlreadyLinked = linkedRFQs[sg.EntityID]
				sg.MatchOutcome = domain.RFQMatchExactExisting
				suggestions = append(suggestions, sg)
			}
		}
	}

	// 5b. Find RFQs matching corridor & customer (corridor continuity)
	insights, _ := s.repo.GetAIInsightsByThreadID(ctx, account.OrgID, threadID)
	var origin, destination string
	if len(insights) > 0 && len(insights[0].ExtractedEntitiesJSON) > 0 {
		var details domain.ExtractedFreightDetails
		if err := json.Unmarshal(insights[0].ExtractedEntitiesJSON, &details); err == nil {
			origin = details.Origin
			destination = details.Destination
		}
	}
	var customerID int64
	for custID := range linkedCusts {
		customerID = custID
		break
	}
	if origin != "" || destination != "" || customerID > 0 {
		corridorSugg, err := s.repo.FindRFQsByCorridorAndCustomer(ctx, account.OrgID, customerID, origin, destination)
		if err == nil {
			for _, sg := range corridorSugg {
				sg.IsAlreadyLinked = linkedRFQs[sg.EntityID]
				sg.MatchOutcome = domain.RFQMatchLikelyExisting
				alreadyAdded := false
				for _, existing := range suggestions {
					if existing.EntityType == "RFQ" && existing.EntityID == sg.EntityID {
						alreadyAdded = true
						break
					}
				}
				if !alreadyAdded {
					suggestions = append(suggestions, sg)
				}
			}
		}
	}

	// Determine aggregate customer match outcomes if multiple were returned
	custMatches := 0
	for _, sg := range suggestions {
		if sg.EntityType == "CUSTOMER" {
			custMatches++
		}
	}
	if custMatches > 1 {
		for i := range suggestions {
			if suggestions[i].EntityType == "CUSTOMER" {
				suggestions[i].MatchOutcome = domain.CustomerMatchMultiple
			}
		}
	}

	// Determine aggregate RFQ match outcomes
	rfqMatches := 0
	for _, sg := range suggestions {
		if sg.EntityType == "RFQ" {
			rfqMatches++
		}
	}
	if rfqMatches > 1 {
		for i := range suggestions {
			if suggestions[i].EntityType == "RFQ" && suggestions[i].MatchOutcome != domain.RFQMatchExactExisting {
				suggestions[i].MatchOutcome = domain.RFQMatchMultiplePossible
			}
		}
	}

	if suggestions == nil {
		suggestions = []domain.CRMAssociationSuggestion{}
	}

	return suggestions, nil
}

// GetCRMContext returns all CRM leads, customers, and RFQs associated with a thread.
func (s *communicationsService) GetCRMContext(ctx context.Context, threadID int64) (*CRMContextResponse, error) {
	userCtx, ok := middleware.GetUserContext(ctx)
	if !ok || userCtx.OrgID <= 0 {
		return nil, domain.ErrUnauthorized
	}

	// Verify thread existence and organization isolation
	thread, err := s.repo.GetThreadByID(ctx, userCtx.OrgID, threadID)
	if err != nil || thread == nil || thread.OrgID != userCtx.OrgID {
		return nil, domain.ErrThreadNotFound
	}

	leadAssocs, err := s.repo.ListLeadAssociationsByThread(ctx, userCtx.OrgID, threadID)
	if err != nil {
		leadAssocs = []domain.EmailLeadAssociation{}
	}

	customerAssocs, err := s.repo.ListCustomerAssociationsByThread(ctx, userCtx.OrgID, threadID)
	if err != nil {
		customerAssocs = []domain.EmailCustomerAssociation{}
	}

	rfqAssocs, err := s.repo.ListRFQAssociationsByThread(ctx, userCtx.OrgID, threadID)
	if err != nil {
		rfqAssocs = []domain.EmailRFQAssociation{}
	}

	return &CRMContextResponse{
		ThreadID:             threadID,
		LeadAssociations:     leadAssocs,
		CustomerAssociations: customerAssocs,
		RFQAssociations:      rfqAssocs,
	}, nil
}

// -----------------------------------------------------------------------------
// Shipment Change Detection & Review (Task 13 Phase 5)
// -----------------------------------------------------------------------------

func (s *communicationsService) GetThreadShipmentChanges(ctx context.Context, threadID int64) ([]domain.ShipmentChange, error) {
	userCtx, ok := middleware.GetUserContext(ctx)
	if !ok || userCtx.OrgID <= 0 {
		return nil, domain.ErrUnauthorized
	}
	changes, err := s.repo.ListShipmentChangesByThread(ctx, userCtx.OrgID, threadID)
	if err != nil {
		return nil, err
	}
	if changes == nil {
		changes = []domain.ShipmentChange{}
	}
	return changes, nil
}

func (s *communicationsService) GetRFQShipmentChanges(ctx context.Context, rfqID int64) ([]domain.ShipmentChange, error) {
	userCtx, ok := middleware.GetUserContext(ctx)
	if !ok || userCtx.OrgID <= 0 {
		return nil, domain.ErrUnauthorized
	}
	changes, err := s.repo.ListShipmentChangesByRFQ(ctx, userCtx.OrgID, rfqID)
	if err != nil {
		return nil, err
	}
	if changes == nil {
		changes = []domain.ShipmentChange{}
	}
	return changes, nil
}

func (s *communicationsService) ApproveShipmentChange(ctx context.Context, changeID int64) error {
	userCtx, ok := middleware.GetUserContext(ctx)
	if !ok || userCtx.OrgID <= 0 {
		return domain.ErrUnauthorized
	}
	change, err := s.repo.GetShipmentChangeByID(ctx, userCtx.OrgID, changeID)
	if err != nil || change == nil {
		return domain.ErrShipmentChangeNotFound
	}
	if err := s.repo.ApplyShipmentChangeToRFQ(ctx, userCtx.OrgID, change.RFQID, change.FieldName, change.NewValue); err != nil {
		return fmt.Errorf("failed to apply shipment change to RFQ: %w", err)
	}
	return s.repo.UpdateShipmentChangeStatus(ctx, userCtx.OrgID, changeID, domain.ShipmentChangeStatusApproved, userCtx.UserID, true)
}

func (s *communicationsService) RejectShipmentChange(ctx context.Context, changeID int64) error {
	userCtx, ok := middleware.GetUserContext(ctx)
	if !ok || userCtx.OrgID <= 0 {
		return domain.ErrUnauthorized
	}
	change, err := s.repo.GetShipmentChangeByID(ctx, userCtx.OrgID, changeID)
	if err != nil || change == nil {
		return domain.ErrShipmentChangeNotFound
	}
	return s.repo.UpdateShipmentChangeStatus(ctx, userCtx.OrgID, changeID, domain.ShipmentChangeStatusRejected, userCtx.UserID, false)
}

func (s *communicationsService) UpdateShipmentChangeValue(ctx context.Context, changeID int64, newValue string) error {
	userCtx, ok := middleware.GetUserContext(ctx)
	if !ok || userCtx.OrgID <= 0 {
		return domain.ErrUnauthorized
	}
	return s.repo.UpdateShipmentChangeValue(ctx, userCtx.OrgID, changeID, newValue)
}

func (s *communicationsService) BulkApproveShipmentChanges(ctx context.Context, changeIDs []int64) ([]int64, error) {
	var approved []int64
	for _, id := range changeIDs {
		if err := s.ApproveShipmentChange(ctx, id); err == nil {
			approved = append(approved, id)
		}
	}
	return approved, nil
}

func (s *communicationsService) PrepareQuotationDraft(ctx context.Context, rfqID int64, quoteID int64) (*domain.PrepareQuotationDraftResponse, error) {
	userCtx, ok := middleware.GetUserContext(ctx)
	if !ok || userCtx.OrgID <= 0 {
		return nil, domain.ErrUnauthorized
	}
	return s.repo.GetRFQQuotationDetails(ctx, userCtx.OrgID, rfqID, quoteID)
}

func (s *communicationsService) DetectShipmentChanges(ctx context.Context, rfqID int64, threadID int64, messageID int64, details domain.ExtractedFreightDetails, snippet string) ([]domain.ShipmentChange, error) {
	userCtx, ok := middleware.GetUserContext(ctx)
	if !ok || userCtx.OrgID <= 0 {
		return nil, domain.ErrUnauthorized
	}

	var rfq struct {
		Origin      sql.NullString `db:"origin"`
		Destination sql.NullString `db:"destination"`
		Incoterms   sql.NullString `db:"incoterms"`
		TargetDate  sql.NullTime   `db:"target_date"`
	}
	db := s.repo.GetDB()
	err := db.GetContext(ctx, &rfq, "SELECT origin, destination, incoterms, target_date FROM rfqs WHERE org_id = ? AND id = ?", userCtx.OrgID, rfqID)
	if err != nil {
		return nil, err
	}

	var rfqItem struct {
		Quantity    sql.NullInt64   `db:"quantity"`
		WeightKg    sql.NullFloat64 `db:"weight_kg"`
		VolumeCbm   sql.NullFloat64 `db:"volume_cbm"`
		Description sql.NullString  `db:"description"`
	}
	_ = db.GetContext(ctx, &rfqItem, "SELECT quantity, weight_kg, volume_cbm, description FROM rfq_items WHERE rfq_id = ? LIMIT 1", rfqID)

	var detected []domain.ShipmentChange

	// 1. Origin
	if details.Origin != "" && (!rfq.Origin.Valid || !strings.EqualFold(strings.TrimSpace(details.Origin), strings.TrimSpace(rfq.Origin.String))) {
		prev := rfq.Origin.String
		sc := domain.ShipmentChange{
			OrgID:         userCtx.OrgID,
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
		detected = append(detected, sc)
	}

	// 2. Destination
	if details.Destination != "" && (!rfq.Destination.Valid || !strings.EqualFold(strings.TrimSpace(details.Destination), strings.TrimSpace(rfq.Destination.String))) {
		prev := rfq.Destination.String
		sc := domain.ShipmentChange{
			OrgID:         userCtx.OrgID,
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
		detected = append(detected, sc)
	}

	// 3. Incoterms
	if details.Incoterms != "" && (!rfq.Incoterms.Valid || !strings.EqualFold(strings.TrimSpace(details.Incoterms), strings.TrimSpace(rfq.Incoterms.String))) {
		prev := rfq.Incoterms.String
		sc := domain.ShipmentChange{
			OrgID:         userCtx.OrgID,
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
		detected = append(detected, sc)
	}

	// 4. Container count / quantity
	if details.ContainerCount > 0 && (!rfqItem.Quantity.Valid || rfqItem.Quantity.Int64 != int64(details.ContainerCount)) {
		prev := fmt.Sprintf("%d", rfqItem.Quantity.Int64)
		sc := domain.ShipmentChange{
			OrgID:         userCtx.OrgID,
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
		detected = append(detected, sc)
	}

	// 5. Container type
	if details.ContainerType != "" && (!rfqItem.Description.Valid || !strings.Contains(strings.ToUpper(rfqItem.Description.String), strings.ToUpper(details.ContainerType))) {
		prev := rfqItem.Description.String
		sc := domain.ShipmentChange{
			OrgID:         userCtx.OrgID,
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
		detected = append(detected, sc)
	}

	// 6. Weight
	if details.WeightKg > 0 && (!rfqItem.WeightKg.Valid || rfqItem.WeightKg.Float64 != details.WeightKg) {
		prev := fmt.Sprintf("%.2f", rfqItem.WeightKg.Float64)
		sc := domain.ShipmentChange{
			OrgID:         userCtx.OrgID,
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
		detected = append(detected, sc)
	}

	// 7. Volume
	if details.VolumeCbm > 0 && (!rfqItem.VolumeCbm.Valid || rfqItem.VolumeCbm.Float64 != details.VolumeCbm) {
		prev := fmt.Sprintf("%.2f", rfqItem.VolumeCbm.Float64)
		sc := domain.ShipmentChange{
			OrgID:         userCtx.OrgID,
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
		detected = append(detected, sc)
	}

	return detected, nil
}

// -----------------------------------------------------------------------------
// OAuth Lifecycle (Task 4)
// -----------------------------------------------------------------------------

// GetOAuthStatus reports whether the specified provider is configured on the server.
func (s *communicationsService) GetOAuthStatus(providerName string) map[string]interface{} {
	norm := strings.ToUpper(strings.TrimSpace(providerName))
	p, err := s.providerRegistry.Get(norm)
	if err != nil {
		return map[string]interface{}{
			"provider":   norm,
			"configured": false,
			"error":      "Provider not registered in system",
		}
	}

	authURL := p.GetAuthURL("check_state", "check_challenge")
	return map[string]interface{}{
		"provider":   norm,
		"configured": authURL != "",
	}
}

// InitiateOAuth generates a cryptographic state and PKCE challenge, storing state for one-time verification.
func (s *communicationsService) InitiateOAuth(ctx context.Context, providerName string, accessLevel string, allowedRoles []string) (string, error) {
	userCtx, ok := middleware.GetUserContext(ctx)
	if !ok || userCtx.OrgID <= 0 || userCtx.UserID <= 0 {
		return "", domain.ErrUnauthorized
	}

	normProvider := strings.ToUpper(strings.TrimSpace(providerName))
	p, err := s.providerRegistry.Get(normProvider)
	if err != nil {
		return "", err
	}

	if accessLevel == "" {
		accessLevel = domain.AccessLevelPrivate
	}
	switch accessLevel {
	case domain.AccessLevelPrivate, domain.AccessLevelSharedTeam, domain.AccessLevelOrganization:
	default:
		return "", domain.ErrInvalidAccountData
	}

	verifier, err := graph.GenerateCodeVerifier()
	if err != nil {
		return "", fmt.Errorf("failed to generate PKCE verifier: %w", err)
	}
	challenge := graph.GenerateCodeChallenge(verifier)

	stateToken, err := graph.GenerateStateToken()
	if err != nil {
		return "", fmt.Errorf("failed to generate secure oauth state token: %w", err)
	}

	state := &graph.OAuthState{
		Token:        stateToken,
		OrgID:        userCtx.OrgID,
		UserID:       userCtx.UserID,
		Provider:     normProvider,
		AccessLevel:  accessLevel,
		AllowedRoles: allowedRoles,
		CodeVerifier: verifier,
		ExpiresAt:    time.Now().Add(10 * time.Minute),
	}

	if err := s.stateStore.Save(state); err != nil {
		return "", fmt.Errorf("failed to save oauth state: %w", err)
	}

	authURL := p.GetAuthURL(stateToken, challenge)
	if authURL == "" {
		return "", provider.ErrProviderNotConfigured
	}

	return authURL, nil
}

// CompleteOAuth validates the state, exchanges authorization code with PKCE, encrypts credentials, and updates or registers the account.
func (s *communicationsService) CompleteOAuth(ctx context.Context, providerName string, code string, stateToken string) (*domain.EmailAccountSummary, error) {
	if strings.TrimSpace(stateToken) == "" || strings.TrimSpace(code) == "" {
		return nil, errors.New("missing authorization code or state token")
	}

	// Atomically consume state token (one-time use, prevents CSRF and code replay)
	state, err := s.stateStore.Consume(stateToken)
	if err != nil {
		return nil, fmt.Errorf("invalid or expired oauth state: %w", err)
	}

	normProvider := strings.ToUpper(strings.TrimSpace(providerName))
	if state.Provider != "" && state.Provider != normProvider {
		return nil, fmt.Errorf("oauth provider mismatch: state provider %s != %s", state.Provider, normProvider)
	}

	p, err := s.providerRegistry.Get(normProvider)
	if err != nil {
		return nil, err
	}

	// Exchange code for tokens via Microsoft Graph provider
	tokenResult, err := p.ExchangeCode(ctx, code, state.CodeVerifier)
	if err != nil {
		return nil, fmt.Errorf("oauth code exchange failed: %w", err)
	}

	// Encrypt tokens using AES-256-GCM cipher
	encAccess, err := s.cipher.Encrypt(tokenResult.AccessToken)
	if err != nil {
		return nil, fmt.Errorf("failed to encrypt access token: %w", err)
	}

	var encRefresh *string
	if tokenResult.RefreshToken != "" {
		encR, err := s.cipher.Encrypt(tokenResult.RefreshToken)
		if err != nil {
			return nil, fmt.Errorf("failed to encrypt refresh token: %w", err)
		}
		encRefresh = &encR
	}

	scopesJoined := strings.Join(tokenResult.Scopes, " ")

	// Only a team member's own mailbox, or a shared mailbox an admin connects,
	// may be read, so no outside inbox is ever synced.
	allowed, err := s.repo.MailboxAllowed(ctx, state.OrgID, state.UserID, tokenResult.AccountEmail, state.AccessLevel)
	if err != nil {
		return nil, fmt.Errorf("failed to check team membership: %w", err)
	}
	if !allowed {
		return nil, domain.ErrMailboxNotTeamMember
	}

	// Check if this mailbox is already connected in this organization
	existing, err := s.repo.GetAccountByEmail(ctx, state.OrgID, tokenResult.AccountEmail)
	var account *domain.EmailAccount

	if err == nil && existing != nil {
		// Update existing account credentials and mark connected
		existing.AccessTokenEncrypted = &encAccess
		existing.RefreshTokenEncrypted = encRefresh
		existing.TokenExpiresAt = &tokenResult.ExpiresAt
		existing.OAuthScopes = &scopesJoined
		existing.Status = domain.AccountStatusConnected
		existing.ProviderAccountID = tokenResult.ProviderID
		if tokenResult.AccountName != "" {
			existing.DisplayName = tokenResult.AccountName
		}
		lastSyncErr := ""
		existing.LastSyncError = &lastSyncErr

		if err := s.repo.UpdateAccount(ctx, existing); err != nil {
			return nil, fmt.Errorf("failed to update existing connected account: %w", err)
		}
		account = existing
	} else {
		// Create new account record
		account = &domain.EmailAccount{
			OrgID:                 state.OrgID,
			UserID:                state.UserID,
			Provider:              normProvider,
			EmailAddress:          tokenResult.AccountEmail,
			DisplayName:           tokenResult.AccountName,
			AccessLevel:           state.AccessLevel,
			AllowedRoles:          state.AllowedRoles,
			Status:                domain.AccountStatusConnected,
			IsPrimary:             false,
			AccessTokenEncrypted:  &encAccess,
			RefreshTokenEncrypted: encRefresh,
			TokenExpiresAt:        &tokenResult.ExpiresAt,
			OAuthScopes:           &scopesJoined,
			ProviderAccountID:     tokenResult.ProviderID,
		}
		if account.DisplayName == "" {
			account.DisplayName = account.EmailAddress
		}

		if err := s.repo.CreateAccount(ctx, account); err != nil {
			return nil, fmt.Errorf("failed to persist connected account: %w", err)
		}
	}

	// Fetch initial mailbox folders from Microsoft Graph so folder tree is immediately populated
	if folders, err := p.FetchFolders(ctx, account, tokenResult.AccessToken); err == nil && len(folders) > 0 {
		for _, f := range folders {
			f.AccountID = account.ID
			f.OrgID = account.OrgID
			_ = s.repo.UpsertFolder(ctx, &f)
		}
	}

	summary := account.ToSummary()
	return &summary, nil
}

// GetValidAccessToken retrieves and decrypts the access token, refreshing it if expired or near expiry.
func (s *communicationsService) GetValidAccessToken(ctx context.Context, account *domain.EmailAccount) (string, error) {
	if account == nil || account.AccessTokenEncrypted == nil {
		return "", domain.ErrMailboxNotSignedIn
	}

	// Check if token is still valid with 5-minute safety margin
	needsRefresh := account.TokenExpiresAt != nil && time.Now().Add(5*time.Minute).After(*account.TokenExpiresAt)

	if !needsRefresh {
		return s.cipher.Decrypt(*account.AccessTokenEncrypted)
	}

	// Token expired: serialize per accountID to prevent race conditions and token rotation collisions
	muVal, _ := s.accountRefreshMu.LoadOrStore(account.ID, &sync.Mutex{})
	mu := muVal.(*sync.Mutex)
	mu.Lock()
	defer mu.Unlock()

	// Re-check under lock in case another goroutine just refreshed it
	freshAcc, err := s.repo.GetAccountByID(ctx, account.OrgID, account.ID)
	if err == nil && freshAcc.TokenExpiresAt != nil && time.Now().Add(5*time.Minute).Before(*freshAcc.TokenExpiresAt) {
		*account = *freshAcc
		return s.cipher.Decrypt(*account.AccessTokenEncrypted)
	}

	if account.RefreshTokenEncrypted == nil {
		return "", fmt.Errorf("cannot refresh token, no refresh token stored: %w", domain.ErrMailboxNotSignedIn)
	}

	decryptedRefreshToken, err := s.cipher.Decrypt(*account.RefreshTokenEncrypted)
	if err != nil {
		return "", fmt.Errorf("failed to decrypt refresh token: %w", err)
	}

	p, err := s.providerRegistry.Get(account.Provider)
	if err != nil {
		return "", err
	}

	refreshed, err := p.RefreshToken(ctx, decryptedRefreshToken)
	if err != nil {
		errMsg := fmt.Sprintf("token refresh failed: %v", err)
		_ = s.repo.UpdateAccountStatus(ctx, account.OrgID, account.ID, domain.AccountStatusError, &errMsg)
		return "", fmt.Errorf("failed to refresh oauth token: %w", err)
	}

	newEncAccess, err := s.cipher.Encrypt(refreshed.AccessToken)
	if err != nil {
		return "", err
	}
	var newEncRefresh *string
	if refreshed.RefreshToken != "" {
		encR, err := s.cipher.Encrypt(refreshed.RefreshToken)
		if err != nil {
			return "", err
		}
		newEncRefresh = &encR
	}

	if err := s.repo.UpdateAccountTokens(ctx, account.OrgID, account.ID, &newEncAccess, newEncRefresh, &refreshed.ExpiresAt); err != nil {
		return "", fmt.Errorf("failed to persist refreshed tokens: %w", err)
	}

	account.AccessTokenEncrypted = &newEncAccess
	if newEncRefresh != nil {
		account.RefreshTokenEncrypted = newEncRefresh
	}
	account.TokenExpiresAt = &refreshed.ExpiresAt

	return refreshed.AccessToken, nil
}

// -----------------------------------------------------------------------------
// Mailbox Initial Operations (Task 4)
// -----------------------------------------------------------------------------

// SyncMailboxFolders contacts Microsoft Graph to synchronize mailbox folders.
func (s *communicationsService) SyncMailboxFolders(ctx context.Context, accountID int64) ([]domain.EmailFolder, error) {
	account, err := s.AuthorizeAccountAccess(ctx, accountID, ActionRead)
	if err != nil {
		return nil, err
	}

	accessToken, err := s.GetValidAccessToken(ctx, account)
	if err != nil {
		return nil, err
	}

	p, err := s.providerRegistry.Get(account.Provider)
	if err != nil {
		return nil, err
	}

	folders, err := p.FetchFolders(ctx, account, accessToken)
	if err != nil {
		return nil, err
	}

	for _, f := range folders {
		f.AccountID = account.ID
		f.OrgID = account.OrgID
		_ = s.repo.UpsertFolder(ctx, &f)
	}

	return s.repo.ListFoldersByAccount(ctx, account.OrgID, account.ID)
}

// GetAccountMessages retrieves paginated messages directly from the provider.
func (s *communicationsService) GetAccountMessages(ctx context.Context, accountID int64, folderID string, limit int, pageToken string) ([]domain.EmailMessage, string, error) {
	account, err := s.AuthorizeAccountAccess(ctx, accountID, ActionRead)
	if err != nil {
		return nil, "", err
	}

	accessToken, err := s.GetValidAccessToken(ctx, account)
	if err != nil {
		return nil, "", err
	}

	p, err := s.providerRegistry.Get(account.Provider)
	if err != nil {
		return nil, "", err
	}

	if graphP, ok := p.(*graph.MicrosoftGraphProvider); ok {
		return graphP.FetchMessages(ctx, account, folderID, limit, pageToken, accessToken)
	}

	return nil, "", errors.New("provider does not support live message retrieval")
}

// GetAccountMessageDetail retrieves full message details including HTML body and attachments from the provider.
func (s *communicationsService) GetAccountMessageDetail(ctx context.Context, accountID int64, messageID string) (*domain.EmailMessage, error) {
	account, err := s.AuthorizeAccountAccess(ctx, accountID, ActionRead)
	if err != nil {
		return nil, err
	}

	accessToken, err := s.GetValidAccessToken(ctx, account)
	if err != nil {
		return nil, err
	}

	p, err := s.providerRegistry.Get(account.Provider)
	if err != nil {
		return nil, err
	}

	if graphP, ok := p.(*graph.MicrosoftGraphProvider); ok {
		return graphP.FetchMessageDetail(ctx, account, messageID, accessToken)
	}

	return nil, errors.New("provider does not support live message detail retrieval")
}

// GetEmailSettings returns the active email settings for the authenticated organization.
func (s *communicationsService) GetEmailSettings(ctx context.Context) (*domain.EmailSettings, error) {
	userCtx, ok := middleware.GetUserContext(ctx)
	if !ok || userCtx.OrgID <= 0 {
		return nil, domain.ErrUnauthorized
	}

	settings, err := s.repo.GetEmailSettings(ctx, userCtx.OrgID)
	if err != nil {
		return nil, err
	}
	if settings == nil {
		def := domain.DefaultEmailSettings(userCtx.OrgID)
		settings = &def
	}
	return settings, nil
}

// UpdateEmailSettings updates organization-wide email settings. Requires SuperAdmin or Admin role.
func (s *communicationsService) UpdateEmailSettings(ctx context.Context, settings domain.EmailSettings) (*domain.EmailSettings, error) {
	userCtx, ok := middleware.GetUserContext(ctx)
	if !ok || userCtx.OrgID <= 0 {
		return nil, domain.ErrUnauthorized
	}

	role := strings.ToUpper(userCtx.Role)
	if role != rbac.RoleSuperAdmin && role != "ADMIN" {
		return nil, domain.ErrForbidden
	}

	// Mandatory Safety Rules: approvals are non-negotiable and cannot be bypassed
	settings.OrgID = userCtx.OrgID
	settings.RequireRFQApproval = true
	settings.RequireReplyApproval = true

	// Validate ConfidenceThreshold (must be between 0.10 and 1.00)
	if settings.ConfidenceThreshold < 0.10 || settings.ConfidenceThreshold > 1.00 {
		settings.ConfidenceThreshold = 0.80
	}

	if err := s.repo.UpsertEmailSettings(ctx, &settings); err != nil {
		return nil, err
	}

	return &settings, nil
}

// GetAIProcessingActivity returns aggregated email triage activity metrics.
func (s *communicationsService) GetAIProcessingActivity(ctx context.Context) (*domain.AIProcessingActivity, error) {
	userCtx, ok := middleware.GetUserContext(ctx)
	if !ok || userCtx.OrgID <= 0 {
		return nil, domain.ErrUnauthorized
	}

	return s.repo.GetAIProcessingActivity(ctx, userCtx.OrgID)
}

// UpdateAccountConfiguration modifies mailbox metadata (display name, access level, allowed roles, processing_enabled).
func (s *communicationsService) UpdateAccountConfiguration(ctx context.Context, accountID int64, displayName, accessLevel string, roles []string, processingEnabled bool) (*domain.EmailAccountSummary, error) {
	account, err := s.AuthorizeAccountAccess(ctx, accountID, ActionWrite)
	if err != nil {
		return nil, err
	}

	userCtx, _ := middleware.GetUserContext(ctx)

	// Validate access level
	accessLevel = strings.ToUpper(strings.TrimSpace(accessLevel))
	switch accessLevel {
	case domain.AccessLevelPrivate, domain.AccessLevelSharedTeam, domain.AccessLevelOrganization:
		// Valid
	default:
		accessLevel = account.AccessLevel
	}

	if strings.TrimSpace(displayName) == "" {
		displayName = account.DisplayName
	}

	if roles == nil {
		roles = account.AllowedRoles
	}

	if err := s.repo.UpdateAccountConfiguration(ctx, userCtx.OrgID, accountID, displayName, accessLevel, roles, processingEnabled); err != nil {
		return nil, err
	}

	updated, err := s.repo.GetAccountByID(ctx, userCtx.OrgID, accountID)
	if err != nil {
		return nil, err
	}
	summary := updated.ToSummary()
	return &summary, nil
}

// ToggleAccountProcessing toggles AI processing for a mailbox.
func (s *communicationsService) ToggleAccountProcessing(ctx context.Context, accountID int64) (bool, error) {
	account, err := s.AuthorizeAccountAccess(ctx, accountID, ActionWrite)
	if err != nil {
		return false, err
	}

	userCtx, _ := middleware.GetUserContext(ctx)
	newState := !account.ProcessingEnabled
	if err := s.repo.UpdateAccountProcessingEnabled(ctx, userCtx.OrgID, accountID, newState); err != nil {
		return false, err
	}

	return newState, nil
}

// GetOperationalAnalytics returns holistic operational, queue, and error metrics.
func (s *communicationsService) GetOperationalAnalytics(ctx context.Context) (*domain.OperationalAnalytics, error) {
	userCtx, ok := middleware.GetUserContext(ctx)
	if !ok || userCtx.OrgID <= 0 {
		return nil, domain.ErrUnauthorized
	}
	return s.repo.GetOperationalAnalytics(ctx, userCtx.OrgID)
}

// ListRecentWebhookEvents returns operational sync and webhook event history.
func (s *communicationsService) ListRecentWebhookEvents(ctx context.Context, limit int) ([]domain.WebhookEventSummary, error) {
	userCtx, ok := middleware.GetUserContext(ctx)
	if !ok || userCtx.OrgID <= 0 {
		return nil, domain.ErrUnauthorized
	}
	return s.repo.ListRecentWebhookEvents(ctx, userCtx.OrgID, limit)
}

// ListRecentOutboundOperations returns recent outbound dispatch audit entries.
func (s *communicationsService) ListRecentOutboundOperations(ctx context.Context, limit int) ([]domain.OutboundOperationSummary, error) {
	userCtx, ok := middleware.GetUserContext(ctx)
	if !ok || userCtx.OrgID <= 0 {
		return nil, domain.ErrUnauthorized
	}
	return s.repo.ListRecentOutboundOperations(ctx, userCtx.OrgID, limit)
}
