package service_test

import (
	"context"
	"fmt"
	"strings"
	"testing"
	"time"

	"github.com/freel/backend/internal/communications/domain"
	"github.com/freel/backend/internal/communications/provider"
	commRepo "github.com/freel/backend/internal/communications/repository"
	"github.com/freel/backend/internal/communications/service"
	"github.com/freel/backend/internal/middleware"
	"github.com/stretchr/testify/assert"
	"github.com/stretchr/testify/require"
)

// mockRepo is a lightweight in-memory repository mock for service tests.
type mockRepo struct {
	commRepo.Repository
	nonMemberEmails      []string
	accounts             map[int64]*domain.EmailAccount
	threads              map[int64]*domain.EmailThread
	folders              map[int64][]domain.EmailFolder
	messages             map[int64][]domain.EmailMessage
	leadAssociations     map[int64][]domain.EmailLeadAssociation
	customerAssociations map[int64][]domain.EmailCustomerAssociation
	lastUpdatedStatus    string
	tokensCleared        bool
	outboundOps          map[string]*domain.EmailOutboundOperation
	rawMessages          map[int64]*domain.EmailMessage
	attachments          map[int64]*domain.EmailAttachment
	settings             map[int64]*domain.EmailSettings
	labels               []domain.EmailLabel
	threadLabels         map[int64][]int64
}

func (m *mockRepo) UpdateThreadTrashStatus(ctx context.Context, orgID int64, id int64, isTrashed bool) error {
	if t, ok := m.threads[id]; ok && t.OrgID == orgID {
		t.IsTrashed = isTrashed
	}
	return nil
}

func (m *mockRepo) ListLabels(ctx context.Context, orgID int64, accountID int64) ([]domain.EmailLabel, error) {
	var out []domain.EmailLabel
	for _, l := range m.labels {
		if l.OrgID == orgID && l.AccountID == accountID {
			out = append(out, l)
		}
	}
	return out, nil
}

func (m *mockRepo) CreateLabel(ctx context.Context, l *domain.EmailLabel) error {
	for _, x := range m.labels {
		if x.AccountID == l.AccountID && x.Name == l.Name {
			*l = x
			return nil
		}
	}
	l.ID = int64(len(m.labels) + 1)
	m.labels = append(m.labels, *l)
	return nil
}

func (m *mockRepo) SetThreadLabels(ctx context.Context, orgID int64, threadID int64, labelIDs []int64) error {
	if m.threadLabels == nil {
		m.threadLabels = map[int64][]int64{}
	}
	m.threadLabels[threadID] = labelIDs
	return nil
}

func (m *mockRepo) LabelsForThreads(ctx context.Context, orgID int64, threadIDs []int64) (map[int64][]int64, error) {
	out := map[int64][]int64{}
	for _, id := range threadIDs {
		if ids, ok := m.threadLabels[id]; ok {
			out[id] = ids
		}
	}
	return out, nil
}

func newMockRepo() *mockRepo {
	return &mockRepo{
		accounts:             make(map[int64]*domain.EmailAccount),
		threads:              make(map[int64]*domain.EmailThread),
		folders:              make(map[int64][]domain.EmailFolder),
		messages:             make(map[int64][]domain.EmailMessage),
		leadAssociations:     make(map[int64][]domain.EmailLeadAssociation),
		customerAssociations: make(map[int64][]domain.EmailCustomerAssociation),
		outboundOps:          make(map[string]*domain.EmailOutboundOperation),
		rawMessages:          make(map[int64]*domain.EmailMessage),
		attachments:          make(map[int64]*domain.EmailAttachment),
		settings:             make(map[int64]*domain.EmailSettings),
	}
}

func (m *mockRepo) CreateAccount(ctx context.Context, account *domain.EmailAccount) error {
	if account.ID == 0 {
		account.ID = int64(len(m.accounts) + 100)
	}
	m.accounts[account.ID] = account
	return nil
}

func (m *mockRepo) MailboxAllowed(ctx context.Context, orgID, ownerUserID int64, email, accessLevel string) (bool, error) {
	for _, e := range m.nonMemberEmails {
		if e == email {
			return false, nil
		}
	}
	return true, nil
}

func (m *mockRepo) GetAccountByEmail(ctx context.Context, orgID int64, email string) (*domain.EmailAccount, error) {
	for _, a := range m.accounts {
		if a.OrgID == orgID && a.EmailAddress == email {
			return a, nil
		}
	}
	return nil, domain.ErrAccountNotFound
}

func (m *mockRepo) UpdateAccount(ctx context.Context, account *domain.EmailAccount) error {
	m.accounts[account.ID] = account
	return nil
}

func (m *mockRepo) UpsertFolder(ctx context.Context, folder *domain.EmailFolder) error {
	if folder.ID == 0 {
		folder.ID = int64(len(m.folders[folder.AccountID]) + 1)
	}
	m.folders[folder.AccountID] = append(m.folders[folder.AccountID], *folder)
	return nil
}

func (m *mockRepo) GetAccountByID(ctx context.Context, orgID int64, id int64) (*domain.EmailAccount, error) {
	acc, ok := m.accounts[id]
	if !ok || acc.OrgID != orgID {
		return nil, domain.ErrAccountNotFound
	}
	return acc, nil
}

func (m *mockRepo) ListAccountsForOrg(ctx context.Context, orgID int64) ([]domain.EmailAccount, error) {
	var list []domain.EmailAccount
	for _, a := range m.accounts {
		if a.OrgID == orgID {
			list = append(list, *a)
		}
	}
	return list, nil
}

func (m *mockRepo) UpdateAccountTokens(ctx context.Context, orgID int64, id int64, access *string, refresh *string, exp *time.Time) error {
	acc, ok := m.accounts[id]
	if !ok || acc.OrgID != orgID {
		return domain.ErrAccountNotFound
	}
	acc.AccessTokenEncrypted = access
	acc.RefreshTokenEncrypted = refresh
	acc.TokenExpiresAt = exp
	m.tokensCleared = (access == nil && refresh == nil)
	return nil
}

func (m *mockRepo) UpdateAccountStatus(ctx context.Context, orgID int64, id int64, status string, syncError *string) error {
	acc, ok := m.accounts[id]
	if !ok || acc.OrgID != orgID {
		return domain.ErrAccountNotFound
	}
	acc.Status = status
	acc.LastSyncError = syncError
	m.lastUpdatedStatus = status
	return nil
}

func (m *mockRepo) GetThreadByID(ctx context.Context, orgID int64, id int64) (*domain.EmailThread, error) {
	th, ok := m.threads[id]
	if !ok || th.OrgID != orgID {
		return nil, domain.ErrThreadNotFound
	}
	return th, nil
}

func (m *mockRepo) CreateLeadAssociation(ctx context.Context, assoc *domain.EmailLeadAssociation) error {
	m.leadAssociations[assoc.ThreadID] = append(m.leadAssociations[assoc.ThreadID], *assoc)
	return nil
}

func (m *mockRepo) ListLeadAssociationsByThread(ctx context.Context, orgID int64, threadID int64) ([]domain.EmailLeadAssociation, error) {
	return m.leadAssociations[threadID], nil
}

func (m *mockRepo) CreateCustomerAssociation(ctx context.Context, assoc *domain.EmailCustomerAssociation) error {
	m.customerAssociations[assoc.ThreadID] = append(m.customerAssociations[assoc.ThreadID], *assoc)
	return nil
}

func (m *mockRepo) ListCustomerAssociationsByThread(ctx context.Context, orgID int64, threadID int64) ([]domain.EmailCustomerAssociation, error) {
	return m.customerAssociations[threadID], nil
}

func (m *mockRepo) VerifyLeadOwnership(ctx context.Context, orgID int64, leadID int64) (bool, error) {
	return leadID > 0 && leadID != 99999, nil
}

func (m *mockRepo) VerifyCustomerOwnership(ctx context.Context, orgID int64, customerID int64) (bool, error) {
	return customerID > 0 && customerID != 99999, nil
}

func (m *mockRepo) VerifyRFQOwnership(ctx context.Context, orgID int64, rfqID int64) (bool, error) {
	return rfqID > 0 && rfqID != 99999, nil
}

func (m *mockRepo) CreateRFQAssociation(ctx context.Context, assoc *domain.EmailRFQAssociation) error {
	return nil
}

func (m *mockRepo) ListRFQAssociationsByThread(ctx context.Context, orgID int64, threadID int64) ([]domain.EmailRFQAssociation, error) {
	return nil, nil
}

func (m *mockRepo) ListThreadsByRFQ(ctx context.Context, orgID int64, rfqID int64) ([]domain.EmailThread, error) {
	return nil, nil
}

func (m *mockRepo) DeleteRFQAssociation(ctx context.Context, orgID int64, threadID int64, rfqID int64) error {
	return nil
}

func (m *mockRepo) DeleteLeadAssociation(ctx context.Context, orgID int64, threadID int64, leadID int64) error {
	return nil
}

func (m *mockRepo) DeleteCustomerAssociation(ctx context.Context, orgID int64, threadID int64, customerID int64) error {
	return nil
}

func (m *mockRepo) ListThreadsByLead(ctx context.Context, orgID int64, leadID int64) ([]domain.EmailThread, error) {
	return nil, nil
}

func (m *mockRepo) ListThreadsByCustomer(ctx context.Context, orgID int64, customerID int64) ([]domain.EmailThread, error) {
	return nil, nil
}

func (m *mockRepo) SearchLeads(ctx context.Context, orgID int64, query string, limit int) ([]domain.CRMEntitySearchResult, error) {
	return []domain.CRMEntitySearchResult{{EntityType: "LEAD", EntityID: 104, Name: "Apex Global Trade"}}, nil
}

func (m *mockRepo) SearchCustomers(ctx context.Context, orgID int64, query string, limit int) ([]domain.CRMEntitySearchResult, error) {
	return []domain.CRMEntitySearchResult{{EntityType: "CUSTOMER", EntityID: 202, Name: "Trans-Atlantic Express BV"}}, nil
}

func (m *mockRepo) SearchRFQs(ctx context.Context, orgID int64, query string, limit int) ([]domain.CRMEntitySearchResult, error) {
	return []domain.CRMEntitySearchResult{{EntityType: "RFQ", EntityID: 303, Name: "RFQ-2026-001"}}, nil
}

func (m *mockRepo) FindLeadSuggestionsByEmails(ctx context.Context, orgID int64, emails []string) ([]domain.CRMAssociationSuggestion, error) {
	return []domain.CRMAssociationSuggestion{{EntityType: "LEAD", EntityID: 104, Name: "Apex Global Trade", Confidence: "HIGH"}}, nil
}

func (m *mockRepo) FindCustomerSuggestionsByEmails(ctx context.Context, orgID int64, emails []string) ([]domain.CRMAssociationSuggestion, error) {
	return nil, nil
}

func (m *mockRepo) FindCustomerSuggestionsByDomain(ctx context.Context, orgID int64, domainStr string) ([]domain.CRMAssociationSuggestion, error) {
	return nil, nil
}

func (m *mockRepo) FindRFQSuggestionsByReferences(ctx context.Context, orgID int64, refs []string, rfqIDs []int64) ([]domain.CRMAssociationSuggestion, error) {
	return nil, nil
}

func (m *mockRepo) FindRFQsByCorridorAndCustomer(ctx context.Context, orgID int64, customerID int64, origin string, destination string) ([]domain.CRMAssociationSuggestion, error) {
	return nil, nil
}

func (m *mockRepo) GetAIInsightsByThreadID(ctx context.Context, orgID int64, threadID int64) ([]domain.AIInsight, error) {
	return nil, nil
}

func (m *mockRepo) CreateShipmentChange(ctx context.Context, sc *domain.ShipmentChange) error {
	return nil
}

func (m *mockRepo) ListShipmentChangesByRFQ(ctx context.Context, orgID int64, rfqID int64) ([]domain.ShipmentChange, error) {
	return []domain.ShipmentChange{}, nil
}

func (m *mockRepo) ListShipmentChangesByThread(ctx context.Context, orgID int64, threadID int64) ([]domain.ShipmentChange, error) {
	return []domain.ShipmentChange{}, nil
}

func (m *mockRepo) GetShipmentChangeByID(ctx context.Context, orgID int64, id int64) (*domain.ShipmentChange, error) {
	return &domain.ShipmentChange{ID: id, OrgID: orgID, RFQID: 101, FieldName: "origin", NewValue: "Rotterdam"}, nil
}

func (m *mockRepo) UpdateShipmentChangeStatus(ctx context.Context, orgID int64, id int64, status string, reviewerUserID int64, applied bool) error {
	return nil
}

func (m *mockRepo) ApplyShipmentChangeToRFQ(ctx context.Context, orgID int64, rfqID int64, fieldName string, newValue string) error {
	return nil
}

func (m *mockRepo) GetEmailSettings(ctx context.Context, orgID int64) (*domain.EmailSettings, error) {
	if m.settings != nil {
		if s, ok := m.settings[orgID]; ok {
			return s, nil
		}
	}
	return nil, nil
}

func (m *mockRepo) UpsertEmailSettings(ctx context.Context, settings *domain.EmailSettings) error {
	if m.settings == nil {
		m.settings = make(map[int64]*domain.EmailSettings)
	}
	m.settings[settings.OrgID] = settings
	return nil
}

func (m *mockRepo) GetAIProcessingActivity(ctx context.Context, orgID int64) (*domain.AIProcessingActivity, error) {
	return &domain.AIProcessingActivity{
		TotalEmailsSynchronized:   50,
		LogisticsEmailsIdentified: 35,
		PotentialRFQsDetected:     20,
	}, nil
}

func (m *mockRepo) UpdateAccountProcessingEnabled(ctx context.Context, orgID int64, accountID int64, enabled bool) error {
	if a, ok := m.accounts[accountID]; ok && a.OrgID == orgID {
		a.ProcessingEnabled = enabled
		return nil
	}
	return domain.ErrAccountNotFound
}

func (m *mockRepo) UpdateAccountConfiguration(ctx context.Context, orgID int64, accountID int64, displayName string, accessLevel string, roles []string, processingEnabled bool) error {
	if a, ok := m.accounts[accountID]; ok && a.OrgID == orgID {
		a.DisplayName = displayName
		a.AccessLevel = accessLevel
		a.AllowedRoles = roles
		a.ProcessingEnabled = processingEnabled
		return nil
	}
	return domain.ErrAccountNotFound
}

func (m *mockRepo) ListFoldersByAccount(ctx context.Context, orgID int64, accountID int64) ([]domain.EmailFolder, error) {
	return m.folders[accountID], nil
}

func (m *mockRepo) ListThreadsByAccount(ctx context.Context, orgID int64, accountID int64, folderID *int64, limit int, offset int) ([]domain.EmailThread, error) {
	var list []domain.EmailThread
	for _, t := range m.threads {
		if t.OrgID == orgID && t.AccountID == accountID {
			list = append(list, *t)
		}
	}
	return list, nil
}

func (m *mockRepo) FilterThreadsByAccount(ctx context.Context, orgID int64, accountID int64, filter domain.ThreadFilter) ([]domain.EmailThread, error) {
	var list []domain.EmailThread
	for _, t := range m.threads {
		if t.OrgID == orgID && t.AccountID == accountID {
			if filter.UnreadOnly && t.UnreadCount == 0 {
				continue
			}
			if filter.IsStarred != nil && t.IsStarred != *filter.IsStarred {
				continue
			}
			if filter.IsArchived != nil && t.IsArchived != *filter.IsArchived {
				continue
			}
			if filter.HasAttachments != nil && t.HasAttachments != *filter.HasAttachments {
				continue
			}
			if filter.SearchQuery != "" && !strings.Contains(strings.ToLower(t.Subject), strings.ToLower(filter.SearchQuery)) && !strings.Contains(strings.ToLower(t.Snippet), strings.ToLower(filter.SearchQuery)) {
				continue
			}
			list = append(list, *t)
		}
	}
	return list, nil
}

func (m *mockRepo) UpdateThreadArchiveStatus(ctx context.Context, orgID int64, id int64, isArchived bool) error {
	if t, ok := m.threads[id]; ok && t.OrgID == orgID {
		t.IsArchived = isArchived
	}
	return nil
}

func (m *mockRepo) UpdateThreadStarStatus(ctx context.Context, orgID int64, id int64, isStarred bool) error {
	if t, ok := m.threads[id]; ok && t.OrgID == orgID {
		t.IsStarred = isStarred
	}
	return nil
}

func (m *mockRepo) MarkMessageRead(ctx context.Context, orgID int64, messageID int64, isRead bool) error {
	if msg, ok := m.rawMessages[messageID]; ok && msg.OrgID == orgID {
		msg.IsRead = isRead
	}
	return nil
}

func (m *mockRepo) RecomputeThreadStats(ctx context.Context, orgID int64, threadID int64) error {
	return nil
}

func (m *mockRepo) ListMessagesByThread(ctx context.Context, orgID int64, threadID int64) ([]domain.EmailMessage, error) {
	return m.messages[threadID], nil
}

func (m *mockRepo) CreateOutboundOperation(ctx context.Context, op *domain.EmailOutboundOperation) error {
	if op.ID == 0 {
		op.ID = int64(len(m.outboundOps) + 1)
	}
	key := fmt.Sprintf("%d:%d:%s", op.OrgID, op.AccountID, op.IdempotencyKey)
	m.outboundOps[key] = op
	return nil
}

func (m *mockRepo) GetOutboundOperation(ctx context.Context, orgID int64, accountID int64, idempotencyKey string) (*domain.EmailOutboundOperation, error) {
	key := fmt.Sprintf("%d:%d:%s", orgID, accountID, idempotencyKey)
	op, ok := m.outboundOps[key]
	if !ok {
		return nil, nil
	}
	return op, nil
}

func (m *mockRepo) UpdateOutboundOperation(ctx context.Context, orgID int64, id int64, status string, providerMsgID *string, errMsg *string) error {
	for _, op := range m.outboundOps {
		if op.ID == id && op.OrgID == orgID {
			op.Status = status
			if providerMsgID != nil {
				op.ProviderMessageID = providerMsgID
			}
			if errMsg != nil {
				op.ErrorMessage = errMsg
			}
			return nil
		}
	}
	return nil
}

func (m *mockRepo) UpsertMessage(ctx context.Context, msg *domain.EmailMessage) error {
	if msg.ID == 0 {
		msg.ID = int64(len(m.rawMessages) + 1)
	}
	m.rawMessages[msg.ID] = msg
	return nil
}

func (m *mockRepo) GetMessageByID(ctx context.Context, orgID int64, id int64) (*domain.EmailMessage, error) {
	msg, ok := m.rawMessages[id]
	if !ok || msg.OrgID != orgID {
		return nil, domain.ErrMessageNotFound
	}
	return msg, nil
}

func (m *mockRepo) GetDraftByID(ctx context.Context, orgID int64, accountID int64, messageID int64) (*domain.EmailMessage, error) {
	msg, ok := m.rawMessages[messageID]
	if !ok || msg.OrgID != orgID || msg.AccountID != accountID || !msg.IsDraft {
		return nil, domain.ErrDraftNotFound
	}
	return msg, nil
}

func (m *mockRepo) ListDraftsByAccount(ctx context.Context, orgID int64, accountID int64, limit int, offset int) ([]domain.EmailMessage, error) {
	var list []domain.EmailMessage
	for _, msg := range m.rawMessages {
		if msg.OrgID == orgID && msg.AccountID == accountID && msg.IsDraft {
			list = append(list, *msg)
		}
	}
	return list, nil
}

func (m *mockRepo) DeleteDraftMessage(ctx context.Context, orgID int64, accountID int64, messageID int64) error {
	msg, ok := m.rawMessages[messageID]
	if !ok || msg.OrgID != orgID || msg.AccountID != accountID {
		return domain.ErrDraftNotFound
	}
	delete(m.rawMessages, messageID)
	return nil
}

func (m *mockRepo) MarkDraftSent(ctx context.Context, orgID int64, accountID int64, messageID int64, sentFolderID *int64, sentAt time.Time) error {
	msg, ok := m.rawMessages[messageID]
	if !ok || msg.OrgID != orgID || msg.AccountID != accountID {
		return domain.ErrDraftNotFound
	}
	msg.IsDraft = false
	msg.SentAt = &sentAt
	msg.FolderID = sentFolderID
	return nil
}

func (m *mockRepo) CreateAttachment(ctx context.Context, att *domain.EmailAttachment) error {
	if att.ID == 0 {
		att.ID = int64(len(m.attachments) + 1)
	}
	m.attachments[att.ID] = att
	return nil
}

func (m *mockRepo) GetAttachmentByID(ctx context.Context, orgID int64, id int64) (*domain.EmailAttachment, error) {
	att, ok := m.attachments[id]
	if !ok || att.OrgID != orgID {
		return nil, domain.ErrAttachmentNotFound
	}
	return att, nil
}

func (m *mockRepo) ListAttachmentsByMessage(ctx context.Context, orgID int64, messageID int64) ([]domain.EmailAttachment, error) {
	var list []domain.EmailAttachment
	for _, a := range m.attachments {
		if a.OrgID == orgID && a.MessageID == messageID {
			list = append(list, *a)
		}
	}
	return list, nil
}

func (m *mockRepo) DeleteAttachmentByID(ctx context.Context, orgID int64, id int64) error {
	att, ok := m.attachments[id]
	if !ok || att.OrgID != orgID {
		return domain.ErrAttachmentNotFound
	}
	delete(m.attachments, id)
	return nil
}

func withUserContext(orgID int64, userID int64, role string) context.Context {
	ctx := context.Background()
	userCtx := &middleware.UserContext{
		OrgID:  orgID,
		UserID: userID,
		Role:   role,
	}
	return context.WithValue(ctx, middleware.UserContextKey, userCtx)
}

func TestService_AuthorizeAccountAccess(t *testing.T) {
	repo := newMockRepo()
	svc := service.NewService(repo, provider.NewRegistry(), nil)

	orgID := int64(1001)
	ownerID := int64(2001)
	otherUserID := int64(2002)

	// Seed accounts
	repo.accounts[1] = &domain.EmailAccount{
		ID:          1,
		OrgID:       orgID,
		UserID:      ownerID,
		AccessLevel: domain.AccessLevelPrivate,
		Status:      domain.AccountStatusConnected,
	}
	repo.accounts[2] = &domain.EmailAccount{
		ID:           2,
		OrgID:        orgID,
		UserID:       ownerID,
		AccessLevel:  domain.AccessLevelSharedTeam,
		AllowedRoles: domain.JSONRoles{"OPERATIONS", "PRICING"},
		Status:       domain.AccountStatusConnected,
	}
	repo.accounts[3] = &domain.EmailAccount{
		ID:          3,
		OrgID:       orgID,
		UserID:      ownerID,
		AccessLevel: domain.AccessLevelOrganization,
		Status:      domain.AccountStatusConnected,
	}

	t.Run("Unauthenticated caller returns ErrUnauthorized", func(t *testing.T) {
		_, err := svc.AuthorizeAccountAccess(context.Background(), 1, service.ActionRead)
		assert.ErrorIs(t, err, domain.ErrUnauthorized)
	})

	t.Run("Caller from different org returns ErrAccountNotFound (tenant isolation)", func(t *testing.T) {
		diffOrgCtx := withUserContext(9999, ownerID, "OPERATIONS")
		_, err := svc.AuthorizeAccountAccess(diffOrgCtx, 1, service.ActionRead)
		assert.ErrorIs(t, err, domain.ErrAccountNotFound)
	})

	t.Run("PRIVATE mailbox: Owner has read/write access", func(t *testing.T) {
		ownerCtx := withUserContext(orgID, ownerID, "SALES")
		acc, err := svc.AuthorizeAccountAccess(ownerCtx, 1, service.ActionRead)
		require.NoError(t, err)
		assert.Equal(t, int64(1), acc.ID)
	})

	t.Run("PRIVATE mailbox: Non-owner is denied", func(t *testing.T) {
		nonOwnerCtx := withUserContext(orgID, otherUserID, "SALES")
		_, err := svc.AuthorizeAccountAccess(nonOwnerCtx, 1, service.ActionRead)
		assert.ErrorIs(t, err, domain.ErrForbiddenPrivateMailbox)
	})

	t.Run("PRIVATE mailbox: SuperAdmin cannot read private messages", func(t *testing.T) {
		adminCtx := withUserContext(orgID, otherUserID, "SUPER_ADMIN")
		_, err := svc.AuthorizeAccountAccess(adminCtx, 1, service.ActionRead)
		assert.ErrorIs(t, err, domain.ErrForbiddenPrivateMailbox)
	})

	t.Run("PRIVATE mailbox: SuperAdmin CAN disconnect orphaned private mailbox", func(t *testing.T) {
		adminCtx := withUserContext(orgID, otherUserID, "SUPER_ADMIN")
		acc, err := svc.AuthorizeAccountAccess(adminCtx, 1, service.ActionDisconnect)
		require.NoError(t, err)
		assert.Equal(t, int64(1), acc.ID)
	})

	t.Run("SHARED_TEAM mailbox: Permitted role has access", func(t *testing.T) {
		opsCtx := withUserContext(orgID, otherUserID, "OPERATIONS")
		acc, err := svc.AuthorizeAccountAccess(opsCtx, 2, service.ActionRead)
		require.NoError(t, err)
		assert.Equal(t, int64(2), acc.ID)
	})

	t.Run("SHARED_TEAM mailbox: Unpermitted role is denied", func(t *testing.T) {
		salesCtx := withUserContext(orgID, otherUserID, "SALES")
		_, err := svc.AuthorizeAccountAccess(salesCtx, 2, service.ActionRead)
		assert.ErrorIs(t, err, domain.ErrForbiddenTeamMailbox)
	})

	t.Run("SHARED_TEAM mailbox: SuperAdmin has access", func(t *testing.T) {
		adminCtx := withUserContext(orgID, otherUserID, "SUPER_ADMIN")
		acc, err := svc.AuthorizeAccountAccess(adminCtx, 2, service.ActionRead)
		require.NoError(t, err)
		assert.Equal(t, int64(2), acc.ID)
	})

	t.Run("ORGANIZATION mailbox: Any org member has access", func(t *testing.T) {
		memberCtx := withUserContext(orgID, otherUserID, "CUSTOMER_SERVICE")
		acc, err := svc.AuthorizeAccountAccess(memberCtx, 3, service.ActionRead)
		require.NoError(t, err)
		assert.Equal(t, int64(3), acc.ID)
	})
}

func TestService_DisconnectAccount(t *testing.T) {
	repo := newMockRepo()
	svc := service.NewService(repo, provider.NewRegistry(), nil)

	orgID := int64(1001)
	ownerID := int64(2001)
	token := "encrypted-token"

	repo.accounts[1] = &domain.EmailAccount{
		ID:                   1,
		OrgID:                orgID,
		UserID:               ownerID,
		AccessLevel:          domain.AccessLevelPrivate,
		Status:               domain.AccountStatusConnected,
		AccessTokenEncrypted: &token,
	}

	ownerCtx := withUserContext(orgID, ownerID, "OPERATIONS")
	err := svc.DisconnectAccount(ownerCtx, 1)
	require.NoError(t, err)

	assert.True(t, repo.tokensCleared, "Tokens must be cleared on disconnect")
	assert.Equal(t, domain.AccountStatusDisconnected, repo.lastUpdatedStatus)
}

func TestService_GetAccountsForUser_TokenStripping(t *testing.T) {
	repo := newMockRepo()
	svc := service.NewService(repo, provider.NewRegistry(), nil)

	orgID := int64(1001)
	ownerID := int64(2001)
	otherUserID := int64(2002)
	token := "sensitive-token"

	repo.accounts[1] = &domain.EmailAccount{
		ID:                   1,
		OrgID:                orgID,
		UserID:               ownerID,
		AccessLevel:          domain.AccessLevelPrivate,
		Status:               domain.AccountStatusConnected,
		AccessTokenEncrypted: &token,
	}
	repo.accounts[2] = &domain.EmailAccount{
		ID:           2,
		OrgID:        orgID,
		UserID:       ownerID,
		AccessLevel:  domain.AccessLevelSharedTeam,
		AllowedRoles: domain.JSONRoles{"OPERATIONS"},
		Status:       domain.AccountStatusConnected,
	}

	// User 2002 with role "SALES" should only see 0 accounts (private 1 belongs to 2001, team 2 requires OPERATIONS)
	salesCtx := withUserContext(orgID, otherUserID, "SALES")
	accounts, err := svc.GetAccountsForUser(salesCtx)
	require.NoError(t, err)
	assert.Empty(t, accounts)

	// User 2002 with role "OPERATIONS" should see account 2
	opsCtx := withUserContext(orgID, otherUserID, "OPERATIONS")
	accounts, err = svc.GetAccountsForUser(opsCtx)
	require.NoError(t, err)
	require.Len(t, accounts, 1)
	assert.Equal(t, int64(2), accounts[0].ID)
}

func TestService_CRMAssociations(t *testing.T) {
	repo := newMockRepo()
	svc := service.NewService(repo, provider.NewRegistry(), nil)

	orgID := int64(1001)
	userID := int64(2001)

	repo.threads[50] = &domain.EmailThread{
		ID:        50,
		OrgID:     orgID,
		AccountID: 1,
		Subject:   "RFQ Inquiry Container 40ft",
	}

	userCtx := withUserContext(orgID, userID, "SALES")

	t.Run("AssociateLead success", func(t *testing.T) {
		err := svc.AssociateLead(userCtx, 50, 777, domain.AssocTypeManual)
		require.NoError(t, err)

		crmCtx, err := svc.GetCRMContext(userCtx, 50)
		require.NoError(t, err)
		require.Len(t, crmCtx.LeadAssociations, 1)
		assert.Equal(t, int64(777), crmCtx.LeadAssociations[0].LeadID)
		assert.Equal(t, orgID, crmCtx.LeadAssociations[0].OrgID)
		assert.Equal(t, userID, crmCtx.LeadAssociations[0].AssociatedByUserID)
	})

	t.Run("AssociateCustomer success", func(t *testing.T) {
		err := svc.AssociateCustomer(userCtx, 50, 888, domain.AssocTypeManual)
		require.NoError(t, err)

		crmCtx, err := svc.GetCRMContext(userCtx, 50)
		require.NoError(t, err)
		require.Len(t, crmCtx.CustomerAssociations, 1)
		assert.Equal(t, int64(888), crmCtx.CustomerAssociations[0].CustomerID)
	})

	t.Run("Cross-tenant thread association blocked", func(t *testing.T) {
		diffOrgCtx := withUserContext(9999, userID, "SALES")
		err := svc.AssociateLead(diffOrgCtx, 50, 777, domain.AssocTypeManual)
		assert.ErrorIs(t, err, domain.ErrThreadNotFound)
	})

	t.Run("Cross-tenant or missing Lead rejected", func(t *testing.T) {
		err := svc.AssociateLead(userCtx, 50, 99999, domain.AssocTypeManual)
		assert.ErrorIs(t, err, domain.ErrCRMRecordNotFound)
	})

	t.Run("AssociateRFQ success and cross-tenant rejected", func(t *testing.T) {
		err := svc.AssociateRFQ(userCtx, 50, 501, domain.AssocTypeManual)
		require.NoError(t, err)

		err = svc.AssociateRFQ(userCtx, 50, 99999, domain.AssocTypeManual)
		assert.ErrorIs(t, err, domain.ErrCRMRecordNotFound)
	})

	t.Run("Remove associations", func(t *testing.T) {
		err := svc.RemoveLeadAssociation(userCtx, 50, 777)
		assert.NoError(t, err)

		err = svc.RemoveCustomerAssociation(userCtx, 50, 888)
		assert.NoError(t, err)

		err = svc.RemoveRFQAssociation(userCtx, 50, 501)
		assert.NoError(t, err)
	})

	t.Run("GetThreadsForCRM entities", func(t *testing.T) {
		threads, err := svc.GetThreadsForLead(userCtx, 777)
		assert.NoError(t, err)
		assert.Empty(t, threads)

		_, err = svc.GetThreadsForLead(userCtx, 99999)
		assert.ErrorIs(t, err, domain.ErrCRMRecordNotFound)
	})

	t.Run("SearchCRMEntities", func(t *testing.T) {
		res, err := svc.SearchCRMEntities(userCtx, "LEAD", "Apex")
		assert.NoError(t, err)
		assert.Len(t, res, 1)

		_, err = svc.SearchCRMEntities(userCtx, "INVALID", "Apex")
		assert.ErrorIs(t, err, domain.ErrInvalidCRMEntityType)
	})

	t.Run("GetSuggestedAssociations", func(t *testing.T) {
		repo.accounts[1] = &domain.EmailAccount{
			ID:          1,
			OrgID:       orgID,
			UserID:      userID,
			AccessLevel: domain.AccessLevelPrivate,
			Status:      domain.AccountStatusConnected,
		}
		repo.messages[50] = []domain.EmailMessage{
			{
				ID:          901,
				AccountID:   1,
				ThreadID:    50,
				SenderEmail: "markus@apex-trade.com",
				Subject:     "RFQ-8849201 quotation query",
			},
		}

		suggs, err := svc.GetSuggestedAssociations(userCtx, 1, 50)
		assert.NoError(t, err)
		assert.NotEmpty(t, suggs)
		assert.Equal(t, "LEAD", suggs[0].EntityType)
	})
}

func TestService_EmailSettingsAndMailboxConfig(t *testing.T) {
	repo := newMockRepo()
	svc := service.NewService(repo, provider.NewRegistry(), nil)
	orgID := int64(10)
	userID := int64(42)

	adminCtx := context.WithValue(context.Background(), middleware.UserContextKey, &middleware.UserContext{
		OrgID:  orgID,
		UserID: userID,
		Role:   "SUPER_ADMIN",
	})

	opsCtx := context.WithValue(context.Background(), middleware.UserContextKey, &middleware.UserContext{
		OrgID:  orgID,
		UserID: 43,
		Role:   "OPERATIONS",
	})

	t.Run("GetEmailSettings returns enterprise defaults when unconfigured", func(t *testing.T) {
		settings, err := svc.GetEmailSettings(adminCtx)
		require.NoError(t, err)
		assert.True(t, settings.ProcessLogisticsInquiries)
		assert.True(t, settings.SmartFiltering)
		assert.True(t, settings.RFQDetectionEnabled)
		assert.True(t, settings.RequireRFQApproval)
		assert.True(t, settings.RequireReplyApproval)
		assert.Equal(t, 0.80, settings.ConfidenceThreshold)
	})

	t.Run("UpdateEmailSettings rejects non-administrative caller", func(t *testing.T) {
		payload := domain.EmailSettings{
			ConfidenceThreshold: 0.90,
		}
		_, err := svc.UpdateEmailSettings(opsCtx, payload)
		assert.ErrorIs(t, err, domain.ErrForbidden)
	})

	t.Run("UpdateEmailSettings persists changes and locks mandatory human approvals", func(t *testing.T) {
		payload := domain.EmailSettings{
			ConfidenceThreshold:         0.75,
			ClarificationDraftsEnabled:  true,
			RequireRFQApproval:          false, // Attempt to bypass mandatory approval
			RequireReplyApproval:        false, // Attempt to bypass mandatory approval
		}
		updated, err := svc.UpdateEmailSettings(adminCtx, payload)
		require.NoError(t, err)
		assert.Equal(t, 0.75, updated.ConfidenceThreshold)
		// Non-negotiable safety guard: backend forces approvals to remain true
		assert.True(t, updated.RequireRFQApproval, "Mandatory safety rule: RequireRFQApproval must be enforced")
		assert.True(t, updated.RequireReplyApproval, "Mandatory safety rule: RequireReplyApproval must be enforced")
	})

	t.Run("GetAIProcessingActivity returns activity statistics", func(t *testing.T) {
		activity, err := svc.GetAIProcessingActivity(adminCtx)
		require.NoError(t, err)
		assert.Equal(t, 50, activity.TotalEmailsSynchronized)
		assert.Equal(t, 35, activity.LogisticsEmailsIdentified)
	})

	t.Run("UpdateAccountConfiguration updates metadata and processing toggle", func(t *testing.T) {
		repo.accounts[1] = &domain.EmailAccount{
			ID:                1,
			OrgID:             orgID,
			UserID:            userID,
			DisplayName:       "Initial Name",
			AccessLevel:       domain.AccessLevelOrganization,
			ProcessingEnabled: true,
			Status:            domain.AccountStatusConnected,
		}

		updated, err := svc.UpdateAccountConfiguration(adminCtx, 1, "Updated Freight Inbox", domain.AccessLevelSharedTeam, []string{"OPERATIONS"}, false)
		require.NoError(t, err)
		assert.Equal(t, "Updated Freight Inbox", updated.DisplayName)
		assert.Equal(t, domain.AccessLevelSharedTeam, updated.AccessLevel)
		assert.False(t, updated.ProcessingEnabled)
	})

	t.Run("ToggleAccountProcessing flips processing state", func(t *testing.T) {
		repo.accounts[2] = &domain.EmailAccount{
			ID:                2,
			OrgID:             orgID,
			UserID:            userID,
			AccessLevel:       domain.AccessLevelOrganization,
			ProcessingEnabled: false,
			Status:            domain.AccountStatusConnected,
		}

		newState, err := svc.ToggleAccountProcessing(adminCtx, 2)
		require.NoError(t, err)
		assert.True(t, newState)
		assert.True(t, repo.accounts[2].ProcessingEnabled)

		// Toggle back
		newState, err = svc.ToggleAccountProcessing(adminCtx, 2)
		require.NoError(t, err)
		assert.False(t, newState)
		assert.False(t, repo.accounts[2].ProcessingEnabled)
	})
}

