package transport_test

import (
	"bytes"
	"context"
	"encoding/json"
	"fmt"
	"io"
	"net/http"
	"net/http/httptest"
	"testing"

	"github.com/freel/backend/internal/communications/domain"
	"github.com/freel/backend/internal/communications/service"
	"github.com/freel/backend/internal/communications/transport"
	"github.com/freel/backend/internal/middleware"
	"github.com/go-chi/chi/v5"
	"github.com/stretchr/testify/assert"
	"github.com/stretchr/testify/require"
)

type mockService struct {
	accounts          []domain.EmailAccountSummary
	accountDetail     *domain.EmailAccountSummary
	folders           []domain.EmailFolder
	threads           []domain.EmailThread
	threadDetail      *service.ThreadDetailResponse
	crmContext        *service.CRMContextResponse
	disconnectedIDs   []int64
	associatedLeadIDs []int64
	associatedCustIDs []int64
	returnErr         error

	// Task 4 additions
	oauthConfigured bool
	authURL         string
	completeAccount *domain.EmailAccountSummary
	messages        []domain.EmailMessage
	messageDetail   *domain.EmailMessage
	nextPageToken   string
}

func (m *mockService) AuthorizeAccountAccess(ctx context.Context, accountID int64, action service.ActionType) (*domain.EmailAccount, error) {
	if m.returnErr != nil {
		return nil, m.returnErr
	}
	return &domain.EmailAccount{ID: accountID, OrgID: 1001}, nil
}

func (m *mockService) GetAccountsForUser(ctx context.Context) ([]domain.EmailAccountSummary, error) {
	if m.returnErr != nil {
		return nil, m.returnErr
	}
	return m.accounts, nil
}

func (m *mockService) GetAccountByID(ctx context.Context, accountID int64) (*domain.EmailAccountSummary, error) {
	if m.returnErr != nil {
		return nil, m.returnErr
	}
	if m.accountDetail != nil {
		return m.accountDetail, nil
	}
	return nil, domain.ErrAccountNotFound
}

func (m *mockService) DisconnectAccount(ctx context.Context, accountID int64) error {
	if m.returnErr != nil {
		return m.returnErr
	}
	m.disconnectedIDs = append(m.disconnectedIDs, accountID)
	return nil
}

func (m *mockService) GetFolders(ctx context.Context, accountID int64) ([]domain.EmailFolder, error) {
	if m.returnErr != nil {
		return nil, m.returnErr
	}
	return m.folders, nil
}

func (m *mockService) GetThreads(ctx context.Context, accountID int64, folderID *int64, limit int, offset int) ([]domain.EmailThread, error) {
	if m.returnErr != nil {
		return nil, m.returnErr
	}
	return m.threads, nil
}

func (m *mockService) FilterThreads(ctx context.Context, accountID int64, filter domain.ThreadFilter) ([]domain.EmailThread, error) {
	if m.returnErr != nil {
		return nil, m.returnErr
	}
	return m.threads, nil
}

func (m *mockService) ArchiveThread(ctx context.Context, accountID int64, threadID int64, isArchived bool) error {
	return m.returnErr
}

func (m *mockService) StarThread(ctx context.Context, accountID int64, threadID int64, isStarred bool) error {
	return m.returnErr
}

func (m *mockService) TrashThread(ctx context.Context, accountID int64, threadID int64, isTrashed bool) error {
	return m.returnErr
}

func (m *mockService) ListLabels(ctx context.Context, accountID int64) ([]domain.EmailLabel, error) {
	return []domain.EmailLabel{}, m.returnErr
}

func (m *mockService) CreateLabel(ctx context.Context, accountID int64, name string, color string) (*domain.EmailLabel, error) {
	return &domain.EmailLabel{ID: 1, AccountID: accountID, Name: name, Color: color}, m.returnErr
}

func (m *mockService) SetThreadLabels(ctx context.Context, accountID int64, threadID int64, labelIDs []int64) ([]int64, error) {
	return labelIDs, m.returnErr
}

func (m *mockService) MarkMessageRead(ctx context.Context, accountID int64, messageID int64, isRead bool) error {
	return m.returnErr
}

func (m *mockService) GetThreadDetail(ctx context.Context, accountID int64, threadID int64) (*service.ThreadDetailResponse, error) {
	if m.returnErr != nil {
		return nil, m.returnErr
	}
	if m.threadDetail != nil {
		return m.threadDetail, nil
	}
	return nil, domain.ErrThreadNotFound
}

func (m *mockService) AssociateLead(ctx context.Context, threadID int64, leadID int64, assocType string) error {
	if m.returnErr != nil {
		return m.returnErr
	}
	m.associatedLeadIDs = append(m.associatedLeadIDs, leadID)
	return nil
}

func (m *mockService) AssociateCustomer(ctx context.Context, threadID int64, customerID int64, assocType string) error {
	if m.returnErr != nil {
		return m.returnErr
	}
	m.associatedCustIDs = append(m.associatedCustIDs, customerID)
	return nil
}

func (m *mockService) GetCRMContext(ctx context.Context, threadID int64) (*service.CRMContextResponse, error) {
	if m.returnErr != nil {
		return nil, m.returnErr
	}
	return m.crmContext, nil
}

func (m *mockService) GetOAuthStatus(providerName string) map[string]interface{} {
	return map[string]interface{}{
		"provider":   providerName,
		"configured": m.oauthConfigured,
	}
}

func (m *mockService) InitiateOAuth(ctx context.Context, providerName string, accessLevel string, allowedRoles []string) (string, error) {
	if m.returnErr != nil {
		return "", m.returnErr
	}
	if m.authURL != "" {
		return m.authURL, nil
	}
	return "https://login.microsoftonline.com/common/oauth2/v2.0/authorize?client_id=xyz", nil
}

func (m *mockService) CompleteOAuth(ctx context.Context, providerName string, code string, stateToken string) (*domain.EmailAccountSummary, error) {
	if m.returnErr != nil {
		return nil, m.returnErr
	}
	if m.completeAccount != nil {
		return m.completeAccount, nil
	}
	return &domain.EmailAccountSummary{
		ID:           123,
		EmailAddress: "connected@test.com",
		Provider:     providerName,
	}, nil
}

func (m *mockService) GetValidAccessToken(ctx context.Context, account *domain.EmailAccount) (string, error) {
	if m.returnErr != nil {
		return "", m.returnErr
	}
	return "mock-valid-access-token", nil
}

func (m *mockService) SyncMailboxFolders(ctx context.Context, accountID int64) ([]domain.EmailFolder, error) {
	if m.returnErr != nil {
		return nil, m.returnErr
	}
	return m.folders, nil
}

func (m *mockService) GetAccountMessages(ctx context.Context, accountID int64, folderID string, limit int, pageToken string) ([]domain.EmailMessage, string, error) {
	if m.returnErr != nil {
		return nil, "", m.returnErr
	}
	return m.messages, m.nextPageToken, nil
}

func (m *mockService) GetAccountMessageDetail(ctx context.Context, accountID int64, messageID string) (*domain.EmailMessage, error) {
	if m.returnErr != nil {
		return nil, m.returnErr
	}
	return m.messageDetail, nil
}

func (m *mockService) SendEmail(ctx context.Context, accountID int64, req domain.SendEmailRequest, idempotencyKey string) (*domain.EmailOutboundOperation, error) {
	if m.returnErr != nil {
		return nil, m.returnErr
	}
	return &domain.EmailOutboundOperation{
		ID:             1,
		AccountID:      accountID,
		IdempotencyKey: idempotencyKey,
		Status:         domain.OpStatusSucceeded,
	}, nil
}

func (m *mockService) CreateDraft(ctx context.Context, accountID int64, req domain.DraftRequest) (*domain.EmailMessage, error) {
	if m.returnErr != nil {
		return nil, m.returnErr
	}
	return &domain.EmailMessage{ID: 10, AccountID: accountID, Subject: req.Subject, IsDraft: true}, nil
}

func (m *mockService) GetDraft(ctx context.Context, accountID int64, draftID int64) (*domain.EmailMessage, error) {
	if m.returnErr != nil {
		return nil, m.returnErr
	}
	return &domain.EmailMessage{ID: draftID, AccountID: accountID, IsDraft: true}, nil
}

func (m *mockService) ListDrafts(ctx context.Context, accountID int64, limit int, offset int) ([]domain.EmailMessage, error) {
	if m.returnErr != nil {
		return nil, m.returnErr
	}
	return []domain.EmailMessage{{ID: 10, AccountID: accountID, IsDraft: true}}, nil
}

func (m *mockService) UpdateDraft(ctx context.Context, accountID int64, draftID int64, req domain.DraftRequest) (*domain.EmailMessage, error) {
	if m.returnErr != nil {
		return nil, m.returnErr
	}
	return &domain.EmailMessage{ID: draftID, AccountID: accountID, Subject: req.Subject, IsDraft: true}, nil
}

func (m *mockService) SendDraft(ctx context.Context, accountID int64, draftID int64, idempotencyKey string) (*domain.EmailOutboundOperation, error) {
	if m.returnErr != nil {
		return nil, m.returnErr
	}
	return &domain.EmailOutboundOperation{ID: 2, AccountID: accountID, TargetDraftID: &draftID, Status: domain.OpStatusSucceeded}, nil
}

func (m *mockService) DeleteDraft(ctx context.Context, accountID int64, draftID int64) error {
	return m.returnErr
}

func (m *mockService) AddDraftAttachment(ctx context.Context, accountID int64, draftID int64, att domain.AttachmentInput) (*domain.EmailAttachment, error) {
	if m.returnErr != nil {
		return nil, m.returnErr
	}
	return &domain.EmailAttachment{ID: 5, MessageID: draftID, FileName: att.FileName}, nil
}

func (m *mockService) DeleteDraftAttachment(ctx context.Context, accountID int64, draftID int64, attachmentID int64) error {
	return m.returnErr
}

func (m *mockService) ReplyToMessage(ctx context.Context, accountID int64, messageID int64, req domain.ReplyRequest, replyAll bool) (*domain.EmailMessage, error) {
	if m.returnErr != nil {
		return nil, m.returnErr
	}
	return &domain.EmailMessage{ID: 20, AccountID: accountID, Subject: "Re: Original", IsDraft: true}, nil
}

func (m *mockService) ForwardMessage(ctx context.Context, accountID int64, messageID int64, req domain.ForwardRequest) (*domain.EmailMessage, error) {
	if m.returnErr != nil {
		return nil, m.returnErr
	}
	return &domain.EmailMessage{ID: 30, AccountID: accountID, Subject: "Fwd: Original", IsDraft: true}, nil
}

func (m *mockService) GetOutboundOperation(ctx context.Context, accountID int64, idempotencyKey string) (*domain.EmailOutboundOperation, error) {
	if m.returnErr != nil {
		return nil, m.returnErr
	}
	return &domain.EmailOutboundOperation{ID: 1, AccountID: accountID, IdempotencyKey: idempotencyKey, Status: domain.OpStatusSucceeded}, nil
}

func (m *mockService) DownloadAttachment(ctx context.Context, accountID int64, attachmentID int64) (*domain.EmailAttachment, []byte, error) {
	if m.returnErr != nil {
		return nil, nil, m.returnErr
	}
	return &domain.EmailAttachment{ID: attachmentID, FileName: "test.pdf", ContentType: "application/pdf"}, []byte("dummy pdf content"), nil
}

func (m *mockService) DownloadAttachmentStream(ctx context.Context, accountID int64, attachmentID int64) (*domain.EmailAttachment, io.ReadCloser, int64, error) {
	if m.returnErr != nil {
		return nil, nil, 0, m.returnErr
	}
	content := []byte("dummy pdf content")
	return &domain.EmailAttachment{ID: attachmentID, FileName: "test.pdf", ContentType: "application/pdf"}, io.NopCloser(bytes.NewReader(content)), int64(len(content)), nil
}

func (m *mockService) AssociateRFQ(ctx context.Context, threadID int64, rfqID int64, assocType string) error {
	return m.returnErr
}

func (m *mockService) RemoveLeadAssociation(ctx context.Context, threadID int64, leadID int64) error {
	return m.returnErr
}

func (m *mockService) RemoveCustomerAssociation(ctx context.Context, threadID int64, customerID int64) error {
	return m.returnErr
}

func (m *mockService) RemoveRFQAssociation(ctx context.Context, threadID int64, rfqID int64) error {
	return m.returnErr
}

func (m *mockService) GetThreadsForLead(ctx context.Context, leadID int64) ([]domain.EmailThread, error) {
	if m.returnErr != nil {
		return nil, m.returnErr
	}
	return m.threads, nil
}

func (m *mockService) GetThreadsForCustomer(ctx context.Context, customerID int64) ([]domain.EmailThread, error) {
	if m.returnErr != nil {
		return nil, m.returnErr
	}
	return m.threads, nil
}

func (m *mockService) GetThreadsForRFQ(ctx context.Context, rfqID int64) ([]domain.EmailThread, error) {
	if m.returnErr != nil {
		return nil, m.returnErr
	}
	return m.threads, nil
}

func (m *mockService) SearchCRMEntities(ctx context.Context, entityType string, query string) ([]domain.CRMEntitySearchResult, error) {
	if m.returnErr != nil {
		return nil, m.returnErr
	}
	return []domain.CRMEntitySearchResult{
		{EntityType: entityType, EntityID: 104, Name: "Apex Global Trade"},
	}, nil
}

func (m *mockService) GetSuggestedAssociations(ctx context.Context, accountID int64, threadID int64) ([]domain.CRMAssociationSuggestion, error) {
	if m.returnErr != nil {
		return nil, m.returnErr
	}
	return []domain.CRMAssociationSuggestion{
		{EntityType: "LEAD", EntityID: 104, Name: "Apex Global Trade", Confidence: "HIGH"},
	}, nil
}

func (m *mockService) GetEmailSettings(ctx context.Context) (*domain.EmailSettings, error) {
	if m.returnErr != nil {
		return nil, m.returnErr
	}
	def := domain.DefaultEmailSettings(1001)
	return &def, nil
}

func (m *mockService) UpdateEmailSettings(ctx context.Context, settings domain.EmailSettings) (*domain.EmailSettings, error) {
	if m.returnErr != nil {
		return nil, m.returnErr
	}
	return &settings, nil
}

func (m *mockService) GetAIProcessingActivity(ctx context.Context) (*domain.AIProcessingActivity, error) {
	if m.returnErr != nil {
		return nil, m.returnErr
	}
	return &domain.AIProcessingActivity{
		TotalEmailsSynchronized:   120,
		LogisticsEmailsIdentified: 85,
		PotentialRFQsDetected:     40,
	}, nil
}

func (m *mockService) UpdateAccountConfiguration(ctx context.Context, accountID int64, displayName, accessLevel string, roles []string, processingEnabled bool) (*domain.EmailAccountSummary, error) {
	if m.returnErr != nil {
		return nil, m.returnErr
	}
	return &domain.EmailAccountSummary{
		ID:                accountID,
		DisplayName:       displayName,
		AccessLevel:       accessLevel,
		ProcessingEnabled: processingEnabled,
	}, nil
}

func (m *mockService) ToggleAccountProcessing(ctx context.Context, accountID int64) (bool, error) {
	if m.returnErr != nil {
		return false, m.returnErr
	}
	return true, nil
}

func (m *mockService) GetThreadShipmentChanges(ctx context.Context, threadID int64) ([]domain.ShipmentChange, error) {
	if m.returnErr != nil {
		return nil, m.returnErr
	}
	return []domain.ShipmentChange{}, nil
}

func (m *mockService) GetRFQShipmentChanges(ctx context.Context, rfqID int64) ([]domain.ShipmentChange, error) {
	if m.returnErr != nil {
		return nil, m.returnErr
	}
	return []domain.ShipmentChange{}, nil
}

func (m *mockService) ApproveShipmentChange(ctx context.Context, changeID int64) error {
	if m.returnErr != nil {
		return m.returnErr
	}
	return nil
}

func (m *mockService) RejectShipmentChange(ctx context.Context, changeID int64) error {
	if m.returnErr != nil {
		return m.returnErr
	}
	return nil
}

func (m *mockService) BulkApproveShipmentChanges(ctx context.Context, changeIDs []int64) ([]int64, error) {
	if m.returnErr != nil {
		return nil, m.returnErr
	}
	return changeIDs, nil
}

func (m *mockService) UpdateShipmentChangeValue(ctx context.Context, changeID int64, newValue string) error {
	if m.returnErr != nil {
		return m.returnErr
	}
	return nil
}

func (m *mockService) PrepareQuotationDraft(ctx context.Context, rfqID int64, quoteID int64) (*domain.PrepareQuotationDraftResponse, error) {
	if m.returnErr != nil {
		return nil, m.returnErr
	}
	return &domain.PrepareQuotationDraftResponse{
		RFQID:     rfqID,
		RFQNumber: fmt.Sprintf("RFQ-%d", rfqID),
		Carrier:   "MSC",
		Subject:   "Freight Quotation Proposal",
	}, nil
}

func (m *mockService) DetectShipmentChanges(ctx context.Context, rfqID int64, threadID int64, messageID int64, details domain.ExtractedFreightDetails, snippet string) ([]domain.ShipmentChange, error) {
	if m.returnErr != nil {
		return nil, m.returnErr
	}
	return []domain.ShipmentChange{}, nil
}

func (m *mockService) GetOperationalAnalytics(ctx context.Context) (*domain.OperationalAnalytics, error) {
	if m.returnErr != nil {
		return nil, m.returnErr
	}
	return &domain.OperationalAnalytics{TotalMailboxes: 1, ActiveMailboxes: 1}, nil
}

func (m *mockService) ListRecentWebhookEvents(ctx context.Context, limit int) ([]domain.WebhookEventSummary, error) {
	if m.returnErr != nil {
		return nil, m.returnErr
	}
	return []domain.WebhookEventSummary{}, nil
}

func (m *mockService) ListRecentOutboundOperations(ctx context.Context, limit int) ([]domain.OutboundOperationSummary, error) {
	if m.returnErr != nil {
		return nil, m.returnErr
	}
	return []domain.OutboundOperationSummary{}, nil
}

func setupRouter(svc service.Service) *chi.Mux {
	r := chi.NewRouter()
	r.Use(func(next http.Handler) http.Handler {
		return http.HandlerFunc(func(w http.ResponseWriter, req *http.Request) {
			ctx := context.WithValue(req.Context(), middleware.UserContextKey, &middleware.UserContext{
				OrgID:  1001,
				UserID: 2001,
				Role:   "OPERATIONS",
			})
			next.ServeHTTP(w, req.WithContext(ctx))
		})
	})
	handler := transport.NewCommunicationsHandler(svc)
	handler.RegisterRoutes(r)
	return r
}

func TestHandler_GetAccounts_Success(t *testing.T) {
	mockSvc := &mockService{
		accounts: []domain.EmailAccountSummary{
			{ID: 1, EmailAddress: "ops@test.com", Provider: "OUTLOOK"},
		},
	}
	r := setupRouter(mockSvc)

	req := httptest.NewRequest("GET", "/accounts", nil)
	rec := httptest.NewRecorder()

	r.ServeHTTP(rec, req)

	assert.Equal(t, http.StatusOK, rec.Code)
	var resp struct {
		Success bool                         `json:"success"`
		Data    []domain.EmailAccountSummary `json:"data"`
	}
	err := json.Unmarshal(rec.Body.Bytes(), &resp)
	require.NoError(t, err)
	assert.True(t, resp.Success)
	assert.Len(t, resp.Data, 1)
	assert.Equal(t, "ops@test.com", resp.Data[0].EmailAddress)
}

func TestHandler_DisconnectAccount(t *testing.T) {
	mockSvc := &mockService{}
	r := setupRouter(mockSvc)

	req := httptest.NewRequest("POST", "/accounts/42/disconnect", nil)
	rec := httptest.NewRecorder()

	r.ServeHTTP(rec, req)

	assert.Equal(t, http.StatusOK, rec.Code)
	require.Len(t, mockSvc.disconnectedIDs, 1)
	assert.Equal(t, int64(42), mockSvc.disconnectedIDs[0])
}

func TestHandler_AssociateLead(t *testing.T) {
	mockSvc := &mockService{}
	r := setupRouter(mockSvc)

	payload := []byte(`{"lead_id": 999, "association_type": "MANUAL_LINK"}`)
	req := httptest.NewRequest("POST", "/threads/100/lead-associations", bytes.NewReader(payload))
	req.Header.Set("Content-Type", "application/json")
	rec := httptest.NewRecorder()

	r.ServeHTTP(rec, req)

	assert.Equal(t, http.StatusCreated, rec.Code)
	require.Len(t, mockSvc.associatedLeadIDs, 1)
	assert.Equal(t, int64(999), mockSvc.associatedLeadIDs[0])
}

func TestHandler_ForbiddenErrorHandling(t *testing.T) {
	mockSvc := &mockService{
		returnErr: domain.ErrForbiddenPrivateMailbox,
	}
	r := setupRouter(mockSvc)

	req := httptest.NewRequest("GET", "/accounts/99/threads", nil)
	rec := httptest.NewRecorder()

	r.ServeHTTP(rec, req)

	assert.Equal(t, http.StatusForbidden, rec.Code)
	var resp struct {
		Success bool `json:"success"`
		Error   struct {
			Code string `json:"code"`
		} `json:"error"`
	}
	err := json.Unmarshal(rec.Body.Bytes(), &resp)
	require.NoError(t, err)
	assert.False(t, resp.Success)
	assert.Equal(t, "FORBIDDEN_PRIVATE_MAILBOX", resp.Error.Code)
}

// -----------------------------------------------------------------------------
// Task 4 Transport Unit Tests
// -----------------------------------------------------------------------------

func TestHandler_GetOAuthStatus(t *testing.T) {
	mockSvc := &mockService{oauthConfigured: true}
	r := setupRouter(mockSvc)

	req := httptest.NewRequest("GET", "/oauth/microsoft/config", nil)
	rec := httptest.NewRecorder()

	r.ServeHTTP(rec, req)

	assert.Equal(t, http.StatusOK, rec.Code)
	var resp struct {
		Success bool `json:"success"`
		Data    struct {
			Configured bool   `json:"configured"`
			Provider   string `json:"provider"`
		} `json:"data"`
	}
	err := json.Unmarshal(rec.Body.Bytes(), &resp)
	require.NoError(t, err)
	assert.True(t, resp.Success)
	assert.True(t, resp.Data.Configured)
}

func TestHandler_InitiateOAuth(t *testing.T) {
	mockSvc := &mockService{
		authURL: "https://login.microsoftonline.com/common/oauth2/v2.0/authorize?client_id=123",
	}
	r := setupRouter(mockSvc)

	req := httptest.NewRequest("GET", "/oauth/microsoft/authorize?access_level=PRIVATE", nil)
	rec := httptest.NewRecorder()

	r.ServeHTTP(rec, req)

	assert.Equal(t, http.StatusOK, rec.Code)
	var resp struct {
		Success bool `json:"success"`
		Data    struct {
			AuthURL string `json:"auth_url"`
		} `json:"data"`
	}
	err := json.Unmarshal(rec.Body.Bytes(), &resp)
	require.NoError(t, err)
	assert.True(t, resp.Success)
	assert.Equal(t, "https://login.microsoftonline.com/common/oauth2/v2.0/authorize?client_id=123", resp.Data.AuthURL)
}

func TestHandler_CompleteOAuthJSON(t *testing.T) {
	mockSvc := &mockService{
		completeAccount: &domain.EmailAccountSummary{
			ID:           555,
			EmailAddress: "authorized@freel-logistics.com",
			Provider:     "OUTLOOK",
		},
	}
	r := setupRouter(mockSvc)

	payload := []byte(`{"code": "auth-code-777", "state": "state-xyz"}`)
	req := httptest.NewRequest("POST", "/oauth/microsoft/callback", bytes.NewReader(payload))
	req.Header.Set("Content-Type", "application/json")
	rec := httptest.NewRecorder()

	r.ServeHTTP(rec, req)

	assert.Equal(t, http.StatusOK, rec.Code)
	var resp struct {
		Success bool                       `json:"success"`
		Data    domain.EmailAccountSummary `json:"data"`
	}
	err := json.Unmarshal(rec.Body.Bytes(), &resp)
	require.NoError(t, err)
	assert.True(t, resp.Success)
	assert.Equal(t, "authorized@freel-logistics.com", resp.Data.EmailAddress)
}

func TestHandler_CompleteOAuthRedirect_Success(t *testing.T) {
	mockSvc := &mockService{
		completeAccount: &domain.EmailAccountSummary{
			ID:           555,
			EmailAddress: "alex.morgan@outlook.com",
			Provider:     "OUTLOOK",
		},
	}
	r := setupRouter(mockSvc)

	req := httptest.NewRequest("GET", "/oauth/microsoft/callback?code=good-code&state=good-state", nil)
	rec := httptest.NewRecorder()

	r.ServeHTTP(rec, req)

	assert.Equal(t, http.StatusTemporaryRedirect, rec.Code)
	loc := rec.Header().Get("Location")
	assert.Contains(t, loc, "/dashboard/communications/accounts?connection=success")
	assert.Contains(t, loc, "alex.morgan%40outlook.com")
}

func TestHandler_CompleteOAuthRedirect_ErrorFromEntra(t *testing.T) {
	mockSvc := &mockService{}
	r := setupRouter(mockSvc)

	req := httptest.NewRequest("GET", "/oauth/microsoft/callback?error=access_denied&error_description=User+cancelled+consent", nil)
	rec := httptest.NewRecorder()

	r.ServeHTTP(rec, req)

	assert.Equal(t, http.StatusTemporaryRedirect, rec.Code)
	loc := rec.Header().Get("Location")
	assert.Contains(t, loc, "/dashboard/communications/accounts?connection=error")
	assert.Contains(t, loc, "User+cancelled+consent")
}

func TestHandler_SyncFolders(t *testing.T) {
	mockSvc := &mockService{
		folders: []domain.EmailFolder{
			{ID: 1, DisplayName: "Inbox", FolderType: domain.FolderTypeInbox},
		},
	}
	r := setupRouter(mockSvc)

	req := httptest.NewRequest("POST", "/accounts/1/sync-folders", nil)
	rec := httptest.NewRecorder()

	r.ServeHTTP(rec, req)

	assert.Equal(t, http.StatusOK, rec.Code)
	var resp struct {
		Success bool                 `json:"success"`
		Data    []domain.EmailFolder `json:"data"`
	}
	err := json.Unmarshal(rec.Body.Bytes(), &resp)
	require.NoError(t, err)
	assert.Len(t, resp.Data, 1)
	assert.Equal(t, "Inbox", resp.Data[0].DisplayName)
}

type mockAITriageSvc struct {
	insights []domain.AIInsight
	insight  *domain.AIInsight
	draft    string
	rfqRes   *service.CreatedRFQResult
	err      error
}

func (m *mockAITriageSvc) ProcessMessage(ctx context.Context, orgID int64, messageID int64) (*domain.AIInsight, error) {
	if m.err != nil {
		return nil, m.err
	}
	return m.insight, nil
}

func (m *mockAITriageSvc) ProcessThread(ctx context.Context, orgID int64, threadID int64) (*domain.AIInsight, error) {
	if m.err != nil {
		return nil, m.err
	}
	return m.insight, nil
}

func (m *mockAITriageSvc) ProcessUnprocessedBatch(ctx context.Context, limit int) (int, error) {
	return 0, nil
}

func (m *mockAITriageSvc) GetThreadInsights(ctx context.Context, orgID int64, threadID int64) ([]domain.AIInsight, error) {
	if m.err != nil {
		return nil, m.err
	}
	return m.insights, nil
}

func (m *mockAITriageSvc) GetMessageInsight(ctx context.Context, orgID int64, messageID int64) (*domain.AIInsight, error) {
	if m.err != nil {
		return nil, m.err
	}
	return m.insight, nil
}

func (m *mockAITriageSvc) GenerateClarificationDraft(ctx context.Context, orgID int64, insightID int64) (string, error) {
	if m.err != nil {
		return "", m.err
	}
	return m.draft, nil
}

func (m *mockAITriageSvc) CreateRFQFromInsight(ctx context.Context, orgID int64, userID int64, insightID int64, input service.CreateRFQInput) (*service.CreatedRFQResult, error) {
	if m.err != nil {
		return nil, m.err
	}
	return m.rfqRes, nil
}

func setupRouterWithAI(svc service.Service, aiSvc service.AITriageService) *chi.Mux {
	r := chi.NewRouter()
	r.Use(func(next http.Handler) http.Handler {
		return http.HandlerFunc(func(w http.ResponseWriter, req *http.Request) {
			ctx := context.WithValue(req.Context(), middleware.UserContextKey, &middleware.UserContext{
				OrgID:  1001,
				UserID: 2001,
				Role:   "OPERATIONS",
			})
			next.ServeHTTP(w, req.WithContext(ctx))
		})
	})
	handler := transport.NewCommunicationsHandler(svc)
	if aiSvc != nil {
		handler.SetAITriage(aiSvc)
	}
	handler.RegisterRoutes(r)
	return r
}

func TestHandler_AIRFQIntelligenceEndpoints(t *testing.T) {
	mockSvc := &mockService{}
	mockAI := &mockAITriageSvc{
		insights: []domain.AIInsight{
			{
				ID:                 101,
				OrgID:              1001,
				ThreadID:           50,
				MessageID:          201,
				IsLogisticsRelated: true,
				Intent:             "RFQ_REQUEST",
				Confidence:         0.94,
			},
		},
		insight: &domain.AIInsight{
			ID:                 101,
			OrgID:              1001,
			ThreadID:           50,
			MessageID:          201,
			IsLogisticsRelated: true,
			Intent:             "RFQ_REQUEST",
			Confidence:         0.94,
		},
		draft: "Dear Customer, Thank you for contacting LogisticsHQ...",
		rfqRes: &service.CreatedRFQResult{
			RFQID:     901,
			RFQNumber: "RFQ-20261113-001",
		},
	}
	r := setupRouterWithAI(mockSvc, mockAI)

	t.Run("GET /threads/{id}/insights returns insights", func(t *testing.T) {
		req := httptest.NewRequest("GET", "/threads/50/insights", nil)
		rec := httptest.NewRecorder()
		r.ServeHTTP(rec, req)

		assert.Equal(t, http.StatusOK, rec.Code)
		var resp struct {
			Success bool               `json:"success"`
			Data    []domain.AIInsight `json:"data"`
		}
		err := json.Unmarshal(rec.Body.Bytes(), &resp)
		require.NoError(t, err)
		assert.Len(t, resp.Data, 1)
		assert.Equal(t, "RFQ_REQUEST", resp.Data[0].Intent)
	})

	t.Run("POST /threads/{id}/triage forces triage", func(t *testing.T) {
		req := httptest.NewRequest("POST", "/threads/50/triage", nil)
		rec := httptest.NewRecorder()
		r.ServeHTTP(rec, req)

		assert.Equal(t, http.StatusOK, rec.Code)
		var resp struct {
			Success bool              `json:"success"`
			Data    *domain.AIInsight `json:"data"`
		}
		err := json.Unmarshal(rec.Body.Bytes(), &resp)
		require.NoError(t, err)
		assert.Equal(t, float32(0.94), resp.Data.Confidence)
	})

	t.Run("POST /insights/{id}/generate-clarification returns draft", func(t *testing.T) {
		req := httptest.NewRequest("POST", "/insights/101/generate-clarification", nil)
		rec := httptest.NewRecorder()
		r.ServeHTTP(rec, req)

		assert.Equal(t, http.StatusOK, rec.Code)
		var resp struct {
			Success bool              `json:"success"`
			Data    map[string]string `json:"data"`
		}
		err := json.Unmarshal(rec.Body.Bytes(), &resp)
		require.NoError(t, err)
		assert.Contains(t, resp.Data["draft_body"], "Dear Customer")
	})

	t.Run("POST /insights/{id}/create-rfq creates human-confirmed RFQ", func(t *testing.T) {
		payload := service.CreateRFQInput{
			CustomerID:  12,
			Origin:      "Shanghai",
			Destination: "Rotterdam",
			Incoterms:   "FOB",
		}
		bodyBytes, _ := json.Marshal(payload)
		req := httptest.NewRequest("POST", "/insights/101/create-rfq", bytes.NewReader(bodyBytes))
		rec := httptest.NewRecorder()
		r.ServeHTTP(rec, req)

		assert.Equal(t, http.StatusCreated, rec.Code)
		var resp struct {
			Success bool                    `json:"success"`
			Data    *service.CreatedRFQResult `json:"data"`
		}
		err := json.Unmarshal(rec.Body.Bytes(), &resp)
		require.NoError(t, err)
		assert.Equal(t, int32(901), resp.Data.RFQID)
		assert.Equal(t, "RFQ-20261113-001", resp.Data.RFQNumber)
	})
}

func TestHandler_EmailSettingsEndpoints(t *testing.T) {
	mockSvc := &mockService{}
	r := setupRouter(mockSvc)

	t.Run("GET /settings returns active email settings", func(t *testing.T) {
		req := httptest.NewRequest("GET", "/settings", nil)
		rec := httptest.NewRecorder()
		r.ServeHTTP(rec, req)

		assert.Equal(t, http.StatusOK, rec.Code)
		var resp struct {
			Success bool                 `json:"success"`
			Data    domain.EmailSettings `json:"data"`
		}
		err := json.Unmarshal(rec.Body.Bytes(), &resp)
		require.NoError(t, err)
		assert.True(t, resp.Data.ProcessLogisticsInquiries)
		assert.True(t, resp.Data.RequireRFQApproval)
		assert.True(t, resp.Data.RequireReplyApproval)
	})

	t.Run("PUT /settings updates email settings", func(t *testing.T) {
		payload := domain.EmailSettings{
			ProcessLogisticsInquiries:   true,
			SmartFiltering:              true,
			RFQDetectionEnabled:         true,
			ConfidenceThreshold:         0.85,
			RequireManualReview:         true,
			ClarificationDraftsEnabled:  true,
			RequireRFQApproval:          true,
			RequireReplyApproval:        true,
		}
		bodyBytes, _ := json.Marshal(payload)
		req := httptest.NewRequest("PUT", "/settings", bytes.NewReader(bodyBytes))
		rec := httptest.NewRecorder()
		r.ServeHTTP(rec, req)

		assert.Equal(t, http.StatusOK, rec.Code)
		var resp struct {
			Success bool                 `json:"success"`
			Data    domain.EmailSettings `json:"data"`
		}
		err := json.Unmarshal(rec.Body.Bytes(), &resp)
		require.NoError(t, err)
		assert.Equal(t, 0.85, resp.Data.ConfidenceThreshold)
	})

	t.Run("GET /settings/activity returns AI processing metrics", func(t *testing.T) {
		req := httptest.NewRequest("GET", "/settings/activity", nil)
		rec := httptest.NewRecorder()
		r.ServeHTTP(rec, req)

		assert.Equal(t, http.StatusOK, rec.Code)
		var resp struct {
			Success bool                         `json:"success"`
			Data    domain.AIProcessingActivity `json:"data"`
		}
		err := json.Unmarshal(rec.Body.Bytes(), &resp)
		require.NoError(t, err)
		assert.Equal(t, 120, resp.Data.TotalEmailsSynchronized)
		assert.Equal(t, 85, resp.Data.LogisticsEmailsIdentified)
	})

	t.Run("PUT /accounts/{id}/configuration updates mailbox metadata", func(t *testing.T) {
		enabled := false
		payload := transport.UpdateAccountConfigRequest{
			DisplayName:       "Updated Team Mailbox",
			AccessLevel:       "SHARED_TEAM",
			ProcessingEnabled: &enabled,
		}
		bodyBytes, _ := json.Marshal(payload)
		req := httptest.NewRequest("PUT", "/accounts/1/configuration", bytes.NewReader(bodyBytes))
		rec := httptest.NewRecorder()
		r.ServeHTTP(rec, req)

		assert.Equal(t, http.StatusOK, rec.Code)
		var resp struct {
			Success bool                       `json:"success"`
			Data    domain.EmailAccountSummary `json:"data"`
		}
		err := json.Unmarshal(rec.Body.Bytes(), &resp)
		require.NoError(t, err)
		assert.Equal(t, "Updated Team Mailbox", resp.Data.DisplayName)
		assert.Equal(t, "SHARED_TEAM", resp.Data.AccessLevel)
		assert.False(t, resp.Data.ProcessingEnabled)
	})

	t.Run("POST /accounts/{id}/toggle-processing toggles processing state", func(t *testing.T) {
		req := httptest.NewRequest("POST", "/accounts/1/toggle-processing", nil)
		rec := httptest.NewRecorder()
		r.ServeHTTP(rec, req)

		assert.Equal(t, http.StatusOK, rec.Code)
		var resp struct {
			Success bool                   `json:"success"`
			Data    map[string]interface{} `json:"data"`
		}
		err := json.Unmarshal(rec.Body.Bytes(), &resp)
		require.NoError(t, err)
		assert.Equal(t, true, resp.Data["processing_enabled"])
	})
}

func TestHandler_OperationalAnalyticsEndpoints(t *testing.T) {
	mockSvc := &mockService{}
	r := setupRouter(mockSvc)

	t.Run("GET /analytics/overview returns holistic metrics", func(t *testing.T) {
		req := httptest.NewRequest("GET", "/analytics/overview", nil)
		rec := httptest.NewRecorder()
		r.ServeHTTP(rec, req)

		assert.Equal(t, http.StatusOK, rec.Code)
		var resp struct {
			Success bool                        `json:"success"`
			Data    domain.OperationalAnalytics `json:"data"`
		}
		err := json.Unmarshal(rec.Body.Bytes(), &resp)
		require.NoError(t, err)
		assert.True(t, resp.Success)
		assert.Equal(t, 1, resp.Data.TotalMailboxes)
	})

	t.Run("GET /analytics/events returns recent webhook events", func(t *testing.T) {
		req := httptest.NewRequest("GET", "/analytics/events?limit=20", nil)
		rec := httptest.NewRecorder()
		r.ServeHTTP(rec, req)

		assert.Equal(t, http.StatusOK, rec.Code)
		var resp struct {
			Success bool                         `json:"success"`
			Data    []domain.WebhookEventSummary `json:"data"`
		}
		err := json.Unmarshal(rec.Body.Bytes(), &resp)
		require.NoError(t, err)
		assert.True(t, resp.Success)
		assert.Empty(t, resp.Data)
	})

	t.Run("GET /analytics/outbound returns recent outbound dispatches", func(t *testing.T) {
		req := httptest.NewRequest("GET", "/analytics/outbound?limit=20", nil)
		rec := httptest.NewRecorder()
		r.ServeHTTP(rec, req)

		assert.Equal(t, http.StatusOK, rec.Code)
		var resp struct {
			Success bool                              `json:"success"`
			Data    []domain.OutboundOperationSummary `json:"data"`
		}
		err := json.Unmarshal(rec.Body.Bytes(), &resp)
		require.NoError(t, err)
		assert.True(t, resp.Success)
		assert.Empty(t, resp.Data)
	})
}
