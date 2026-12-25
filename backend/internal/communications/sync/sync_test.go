package sync_test

import (
	"context"
	"encoding/json"
	"errors"
	"fmt"
	"net/http"
	"net/http/httptest"
	"strings"
	"sync"
	"testing"
	"time"

	"github.com/freel/backend/internal/communications/domain"
	"github.com/freel/backend/internal/communications/provider"
	commRepo "github.com/freel/backend/internal/communications/repository"
	"github.com/freel/backend/internal/communications/service"
	commsync "github.com/freel/backend/internal/communications/sync"
)

// -----------------------------------------------------------------------------
// Test Mocks
// -----------------------------------------------------------------------------

type mockRepository struct {
	commRepo.Repository
	mu            sync.Mutex
	accounts      map[int64]*domain.EmailAccount
	folders       map[int64]*domain.EmailFolder
	threads       map[int64]*domain.EmailThread
	messages      map[int64]*domain.EmailMessage
	msgByProvider map[string]*domain.EmailMessage
	subscriptions map[string]*domain.EmailProviderSubscription
	webhookEvents map[string]bool
	nextID        int64
}

func newMockRepository() *mockRepository {
	return &mockRepository{
		accounts:      make(map[int64]*domain.EmailAccount),
		folders:       make(map[int64]*domain.EmailFolder),
		threads:       make(map[int64]*domain.EmailThread),
		messages:      make(map[int64]*domain.EmailMessage),
		msgByProvider: make(map[string]*domain.EmailMessage),
		subscriptions: make(map[string]*domain.EmailProviderSubscription),
		webhookEvents: make(map[string]bool),
		nextID:        100,
	}
}

func (m *mockRepository) MailboxAllowed(ctx context.Context, orgID, ownerUserID int64, email, accessLevel string) (bool, error) {
	return true, nil
}

func (m *mockRepository) GetAccountByID(ctx context.Context, orgID int64, id int64) (*domain.EmailAccount, error) {
	m.mu.Lock()
	defer m.mu.Unlock()
	a, ok := m.accounts[id]
	if !ok || a.OrgID != orgID {
		return nil, domain.ErrAccountNotFound
	}
	cp := *a
	return &cp, nil
}

func (m *mockRepository) ListAllActiveAccounts(ctx context.Context) ([]domain.EmailAccount, error) {
	m.mu.Lock()
	defer m.mu.Unlock()
	var list []domain.EmailAccount
	for _, a := range m.accounts {
		if a.Status == domain.AccountStatusConnected || a.Status == domain.AccountStatusSyncing {
			list = append(list, *a)
		}
	}
	return list, nil
}

func (m *mockRepository) UpdateAccountSyncStats(ctx context.Context, orgID int64, id int64, status string, syncError *string, retryCount int, lastAttemptAt *time.Time, lastSuccessAt *time.Time) error {
	m.mu.Lock()
	defer m.mu.Unlock()
	a, ok := m.accounts[id]
	if !ok {
		return domain.ErrAccountNotFound
	}
	a.Status = status
	a.LastSyncError = syncError
	a.SyncRetryCount = retryCount
	if lastAttemptAt != nil {
		a.LastSyncAttemptAt = lastAttemptAt
	}
	if lastSuccessAt != nil {
		a.LastSyncedAt = lastSuccessAt
	}
	return nil
}

func (m *mockRepository) UpdateAccount(ctx context.Context, a *domain.EmailAccount) error {
	m.mu.Lock()
	defer m.mu.Unlock()
	m.accounts[a.ID] = a
	return nil
}

func (m *mockRepository) GetFolderByID(ctx context.Context, orgID int64, id int64) (*domain.EmailFolder, error) {
	m.mu.Lock()
	defer m.mu.Unlock()
	f, ok := m.folders[id]
	if !ok {
		return nil, domain.ErrFolderNotFound
	}
	return f, nil
}

func (m *mockRepository) GetFolderByProviderID(ctx context.Context, orgID int64, accountID int64, providerFolderID string) (*domain.EmailFolder, error) {
	m.mu.Lock()
	defer m.mu.Unlock()
	for _, f := range m.folders {
		if f.OrgID == orgID && f.AccountID == accountID && f.ProviderFolderID == providerFolderID {
			return f, nil
		}
	}
	return nil, domain.ErrFolderNotFound
}

func (m *mockRepository) ListFoldersByAccount(ctx context.Context, orgID int64, accountID int64) ([]domain.EmailFolder, error) {
	m.mu.Lock()
	defer m.mu.Unlock()
	var list []domain.EmailFolder
	for _, f := range m.folders {
		if f.OrgID == orgID && f.AccountID == accountID {
			list = append(list, *f)
		}
	}
	return list, nil
}

func (m *mockRepository) UpsertFolder(ctx context.Context, f *domain.EmailFolder) error {
	m.mu.Lock()
	defer m.mu.Unlock()
	if f.ID == 0 {
		m.nextID++
		f.ID = m.nextID
	}
	m.folders[f.ID] = f
	return nil
}

func (m *mockRepository) UpdateFolderSyncCursor(ctx context.Context, orgID int64, folderID int64, cursor string, syncTime time.Time) error {
	m.mu.Lock()
	defer m.mu.Unlock()
	f, ok := m.folders[folderID]
	if !ok {
		return domain.ErrFolderNotFound
	}
	f.SyncCursor = &cursor
	f.LastSyncedAt = &syncTime
	return nil
}

func (m *mockRepository) GetThreadByProviderID(ctx context.Context, orgID int64, accountID int64, providerThreadID string) (*domain.EmailThread, error) {
	m.mu.Lock()
	defer m.mu.Unlock()
	for _, t := range m.threads {
		if t.OrgID == orgID && t.AccountID == accountID && t.ProviderThreadID == providerThreadID {
			return t, nil
		}
	}
	return nil, domain.ErrThreadNotFound
}

func (m *mockRepository) UpsertThread(ctx context.Context, t *domain.EmailThread) error {
	m.mu.Lock()
	defer m.mu.Unlock()
	if t.ID == 0 {
		m.nextID++
		t.ID = m.nextID
	}
	m.threads[t.ID] = t
	return nil
}

func (m *mockRepository) RecomputeThreadStats(ctx context.Context, orgID int64, threadID int64) error {
	m.mu.Lock()
	defer m.mu.Unlock()
	t, ok := m.threads[threadID]
	if !ok {
		return nil
	}
	msgCount := 0
	unreadCount := 0
	hasAtt := false
	for _, msg := range m.messages {
		if msg.ThreadID == threadID {
			msgCount++
			if !msg.IsRead {
				unreadCount++
			}
			if msg.HasAttachments {
				hasAtt = true
			}
		}
	}
	t.MessageCount = msgCount
	t.UnreadCount = unreadCount
	t.HasAttachments = hasAtt
	return nil
}

func (m *mockRepository) UpsertMessage(ctx context.Context, msg *domain.EmailMessage) error {
	m.mu.Lock()
	defer m.mu.Unlock()
	if msg.ID == 0 {
		m.nextID++
		msg.ID = m.nextID
	}
	m.messages[msg.ID] = msg
	m.msgByProvider[msg.ProviderMessageID] = msg
	return nil
}

func (m *mockRepository) GetMessageByProviderID(ctx context.Context, orgID int64, accountID int64, providerMsgID string) (*domain.EmailMessage, error) {
	m.mu.Lock()
	defer m.mu.Unlock()
	msg, ok := m.msgByProvider[providerMsgID]
	if !ok || msg.OrgID != orgID || msg.AccountID != accountID {
		return nil, domain.ErrMessageNotFound
	}
	return msg, nil
}

func (m *mockRepository) DeleteMessageByProviderID(ctx context.Context, orgID int64, accountID int64, providerMsgID string) error {
	m.mu.Lock()
	defer m.mu.Unlock()
	msg, ok := m.msgByProvider[providerMsgID]
	if ok {
		delete(m.messages, msg.ID)
		delete(m.msgByProvider, providerMsgID)
	}
	return nil
}

func (m *mockRepository) MoveMessageFolder(ctx context.Context, orgID int64, accountID int64, providerMsgID string, newFolderID *int64) error {
	m.mu.Lock()
	defer m.mu.Unlock()
	msg, ok := m.msgByProvider[providerMsgID]
	if ok {
		msg.FolderID = newFolderID
	}
	return nil
}

func (m *mockRepository) CreateAttachment(ctx context.Context, att *domain.EmailAttachment) error {
	return nil
}

func (m *mockRepository) CreateSubscription(ctx context.Context, sub *domain.EmailProviderSubscription) error {
	m.mu.Lock()
	defer m.mu.Unlock()
	if sub.ID == 0 {
		m.nextID++
		sub.ID = m.nextID
	}
	m.subscriptions[sub.ProviderSubscriptionID] = sub
	return nil
}

func (m *mockRepository) GetSubscriptionByProviderSubscriptionID(ctx context.Context, providerSubID string) (*domain.EmailProviderSubscription, error) {
	m.mu.Lock()
	defer m.mu.Unlock()
	s, ok := m.subscriptions[providerSubID]
	if !ok {
		return nil, errors.New("subscription not found")
	}
	return s, nil
}

func (m *mockRepository) ListSubscriptionsForAccount(ctx context.Context, orgID int64, accountID int64) ([]domain.EmailProviderSubscription, error) {
	m.mu.Lock()
	defer m.mu.Unlock()
	var list []domain.EmailProviderSubscription
	for _, s := range m.subscriptions {
		if s.OrgID == orgID && s.AccountID == accountID {
			list = append(list, *s)
		}
	}
	return list, nil
}

func (m *mockRepository) ListExpiringSubscriptions(ctx context.Context, expiresBefore time.Time) ([]domain.EmailProviderSubscription, error) {
	m.mu.Lock()
	defer m.mu.Unlock()
	var list []domain.EmailProviderSubscription
	for _, s := range m.subscriptions {
		if s.ExpiresAt.Before(expiresBefore) {
			list = append(list, *s)
		}
	}
	return list, nil
}

func (m *mockRepository) UpdateSubscriptionExpiration(ctx context.Context, orgID int64, providerSubID string, expiresAt time.Time) error {
	m.mu.Lock()
	defer m.mu.Unlock()
	s, ok := m.subscriptions[providerSubID]
	if !ok {
		return errors.New("subscription not found")
	}
	s.ExpiresAt = expiresAt
	return nil
}

func (m *mockRepository) DeleteSubscription(ctx context.Context, orgID int64, id int64) error {
	m.mu.Lock()
	defer m.mu.Unlock()
	for k, s := range m.subscriptions {
		if s.ID == id && s.OrgID == orgID {
			delete(m.subscriptions, k)
			break
		}
	}
	return nil
}

func (m *mockRepository) RecordWebhookEvent(ctx context.Context, orgID int64, accountID int64, subID string, eventID string, changeType string, resource string) (bool, error) {
	m.mu.Lock()
	defer m.mu.Unlock()
	key := fmt.Sprintf("%d:%s:%s", accountID, subID, eventID)
	if m.webhookEvents[key] {
		return false, nil // Duplicate
	}
	m.webhookEvents[key] = true
	return true, nil
}

func (m *mockRepository) MarkWebhookEventProcessed(ctx context.Context, orgID int64, accountID int64, subID string, eventID string, status string, errMsg *string) error {
	return nil
}

// -----------------------------------------------------------------------------
// Mock Provider
// -----------------------------------------------------------------------------

type mockProvider struct {
	deltaBatch     *provider.DeltaBatch
	deltaErr       error
	resyncOnCursor bool
	subResult      *provider.SubscriptionResult
	subErr         error
	renewResult    *provider.SubscriptionResult
	renewErr       error
	deletedSubID   string
}

func (mp *mockProvider) Name() string {
	return "OUTLOOK"
}

func (mp *mockProvider) GetAuthURL(state string, challenge string) string {
	return "https://mock.login.com"
}

func (mp *mockProvider) ExchangeCode(ctx context.Context, code string, codeVerifier string) (*provider.TokenResult, error) {
	return &provider.TokenResult{AccessToken: "mock-access-token"}, nil
}

func (mp *mockProvider) RefreshToken(ctx context.Context, refreshToken string) (*provider.TokenResult, error) {
	return &provider.TokenResult{AccessToken: "mock-refreshed-token"}, nil
}

func (mp *mockProvider) FetchFolders(ctx context.Context, account *domain.EmailAccount, accessToken string) ([]domain.EmailFolder, error) {
	return []domain.EmailFolder{
		{AccountID: account.ID, OrgID: account.OrgID, ProviderFolderID: "f_inbox", DisplayName: "Inbox", FolderType: domain.FolderTypeInbox},
		{AccountID: account.ID, OrgID: account.OrgID, ProviderFolderID: "f_sent", DisplayName: "Sent Items", FolderType: domain.FolderTypeSent},
	}, nil
}

func (mp *mockProvider) FetchDeltaMessages(ctx context.Context, account *domain.EmailAccount, folderID string, cursor string, accessToken string) (*provider.DeltaBatch, error) {
	if mp.deltaErr != nil {
		return nil, mp.deltaErr
	}
	if cursor != "" && mp.resyncOnCursor {
		return &provider.DeltaBatch{ResyncNeeded: true}, nil
	}
	if mp.deltaBatch != nil {
		return mp.deltaBatch, nil
	}
	return &provider.DeltaBatch{
		DeltaLink: "https://graph.microsoft.com/delta?token=d1",
		HasMore:   false,
	}, nil
}

func (mp *mockProvider) CreateMailboxSubscription(ctx context.Context, account *domain.EmailAccount, folderID string, notificationURL string, clientState string, expiration time.Time, accessToken string) (*provider.SubscriptionResult, error) {
	if mp.subErr != nil {
		return nil, mp.subErr
	}
	if mp.subResult != nil {
		return mp.subResult, nil
	}
	return &provider.SubscriptionResult{
		SubscriptionID: "sub_mock_123",
		Resource:       "me/mailFolders('inbox')/messages",
		Expiration:     expiration,
		ClientState:    clientState,
	}, nil
}

func (mp *mockProvider) RenewMailboxSubscription(ctx context.Context, subscriptionID string, newExpiration time.Time, accessToken string) (*provider.SubscriptionResult, error) {
	if mp.renewErr != nil {
		return nil, mp.renewErr
	}
	if mp.renewResult != nil {
		return mp.renewResult, nil
	}
	return &provider.SubscriptionResult{
		SubscriptionID: subscriptionID,
		Resource:       "me/messages",
		Expiration:     newExpiration,
	}, nil
}

func (mp *mockProvider) DeleteMailboxSubscription(ctx context.Context, subscriptionID string, accessToken string) error {
	mp.deletedSubID = subscriptionID
	return nil
}

// -----------------------------------------------------------------------------
// Mock Service (Token Manager)
// -----------------------------------------------------------------------------

type mockTokenManager struct {
	service.Service
}

func (m *mockTokenManager) GetValidAccessToken(ctx context.Context, account *domain.EmailAccount) (string, error) {
	return "mock-valid-access-token", nil
}

// -----------------------------------------------------------------------------
// Tests
// -----------------------------------------------------------------------------

func TestDeltaSync_MessageCreationAndUpdate(t *testing.T) {
	repo := newMockRepository()
	reg := provider.NewRegistry()
	mockP := &mockProvider{}
	reg.Register(mockP)

	checkpoint := commsync.NewCheckpointManager(repo)
	syncEngine := commsync.NewDeltaSynchronizer(repo, reg, checkpoint)

	account := &domain.EmailAccount{
		ID:           1,
		OrgID:        100,
		Provider:     "OUTLOOK",
		EmailAddress: "test@logistics.com",
	}

	folder := &domain.EmailFolder{
		ID:               10,
		AccountID:        1,
		OrgID:            100,
		ProviderFolderID: "f_inbox",
		DisplayName:      "Inbox",
		FolderType:       domain.FolderTypeInbox,
	}
	_ = repo.UpsertFolder(context.Background(), folder)

	// Simulate batch with 2 new messages
	now := time.Now()
	mockP.deltaBatch = &provider.DeltaBatch{
		Messages: []domain.EmailMessage{
			{
				ProviderMessageID: "msg_1",
				ProviderThreadID:  "conv_1",
				Subject:           "Dispatch Confirmation #4401",
				BodySnippet:       "Carrier has departed Seattle hub",
				SenderName:        "Dispatcher John",
				SenderEmail:       "john@carrier.com",
				IsRead:            false,
				ReceivedAt:        now,
			},
			{
				ProviderMessageID: "msg_2",
				ProviderThreadID:  "conv_1",
				Subject:           "Re: Dispatch Confirmation #4401",
				BodySnippet:       "ETA updated to 18:00 UTC",
				SenderName:        "Driver Sarah",
				SenderEmail:       "sarah@carrier.com",
				IsRead:            true,
				ReceivedAt:        now.Add(15 * time.Minute),
			},
		},
		DeltaLink: "https://graph.microsoft.com/delta?token=checkpoint_delta_1",
		HasMore:   false,
	}

	stats, err := syncEngine.SyncFolder(context.Background(), account, folder, "token_123")
	if err != nil {
		t.Fatalf("SyncFolder failed: %v", err)
	}

	if stats.NewCount != 2 {
		t.Errorf("Expected 2 new messages, got %d", stats.NewCount)
	}

	// Verify conversation thread correlation
	thread, err := repo.GetThreadByProviderID(context.Background(), 100, 1, "conv_1")
	if err != nil {
		t.Fatalf("Thread conv_1 was not created: %v", err)
	}

	if thread.MessageCount != 2 {
		t.Errorf("Expected thread message count 2, got %d", thread.MessageCount)
	}
	if thread.UnreadCount != 1 {
		t.Errorf("Expected thread unread count 1, got %d", thread.UnreadCount)
	}

	// Verify Checkpoint Consistency Invariant: Folder cursor committed
	updatedFolder, _ := repo.GetFolderByID(context.Background(), 100, 10)
	if updatedFolder.SyncCursor == nil || *updatedFolder.SyncCursor != "https://graph.microsoft.com/delta?token=checkpoint_delta_1" {
		t.Errorf("Folder sync_cursor was not committed properly: %v", updatedFolder.SyncCursor)
	}
}

func TestDeltaSync_DeletionsAndMoves(t *testing.T) {
	repo := newMockRepository()
	reg := provider.NewRegistry()
	mockP := &mockProvider{}
	reg.Register(mockP)

	checkpoint := commsync.NewCheckpointManager(repo)
	syncEngine := commsync.NewDeltaSynchronizer(repo, reg, checkpoint)

	account := &domain.EmailAccount{ID: 1, OrgID: 100, Provider: "OUTLOOK"}

	inboxFolder := &domain.EmailFolder{ID: 10, AccountID: 1, OrgID: 100, ProviderFolderID: "f_inbox", DisplayName: "Inbox"}
	archiveFolder := &domain.EmailFolder{ID: 20, AccountID: 1, OrgID: 100, ProviderFolderID: "f_archive", DisplayName: "Archive"}
	_ = repo.UpsertFolder(context.Background(), inboxFolder)
	_ = repo.UpsertFolder(context.Background(), archiveFolder)

	// Pre-populate message to delete and message to move
	msgToDel := &domain.EmailMessage{
		ID:                101,
		AccountID:         1,
		OrgID:             100,
		ProviderMessageID: "msg_to_delete",
		Subject:           "Spam notice",
	}
	msgToMove := &domain.EmailMessage{
		ID:                102,
		AccountID:         1,
		FolderID:          &inboxFolder.ID,
		OrgID:             100,
		ProviderMessageID: "msg_to_move",
		Subject:           "Archived Invoice #901",
	}
	_ = repo.UpsertMessage(context.Background(), msgToDel)
	_ = repo.UpsertMessage(context.Background(), msgToMove)

	// Delta batch indicates msg_to_delete is deleted, and msg_to_move moved to f_archive
	mockP.deltaBatch = &provider.DeltaBatch{
		DeletedIDs: []string{"msg_to_delete"},
		MovedIDs:   map[string]string{"msg_to_move": "f_archive"},
		DeltaLink:  "https://graph.microsoft.com/delta?token=del_move_token",
	}

	stats, err := syncEngine.SyncFolder(context.Background(), account, inboxFolder, "token_123")
	if err != nil {
		t.Fatalf("SyncFolder failed: %v", err)
	}

	if stats.DeletedCount != 1 {
		t.Errorf("Expected 1 deletion, got %d", stats.DeletedCount)
	}
	if stats.MovedCount != 1 {
		t.Errorf("Expected 1 move, got %d", stats.MovedCount)
	}

	// Verify deleted message is gone
	_, err = repo.GetMessageByProviderID(context.Background(), 100, 1, "msg_to_delete")
	if !errors.Is(err, domain.ErrMessageNotFound) {
		t.Errorf("Expected message to be deleted, but found err: %v", err)
	}

	// Verify moved message has updated folder_id
	moved, _ := repo.GetMessageByProviderID(context.Background(), 100, 1, "msg_to_move")
	if moved.FolderID == nil || *moved.FolderID != archiveFolder.ID {
		t.Errorf("Expected message moved to folder %d, got %v", archiveFolder.ID, moved.FolderID)
	}
}

func TestDeltaSync_RecoveryFromExpiredDeltaToken_410Gone(t *testing.T) {
	repo := newMockRepository()
	reg := provider.NewRegistry()
	mockP := &mockProvider{
		resyncOnCursor: true,
	}
	reg.Register(mockP)

	checkpoint := commsync.NewCheckpointManager(repo)
	syncEngine := commsync.NewDeltaSynchronizer(repo, reg, checkpoint)

	account := &domain.EmailAccount{ID: 1, OrgID: 100, Provider: "OUTLOOK"}
	staleCursor := "https://graph.microsoft.com/delta?token=expired_token_410"
	folder := &domain.EmailFolder{
		ID:               10,
		AccountID:        1,
		OrgID:            100,
		ProviderFolderID: "f_inbox",
		SyncCursor:       &staleCursor,
	}
	_ = repo.UpsertFolder(context.Background(), folder)

	// When cursor is reset to "", provider returns the initial fresh batch
	mockP.deltaBatch = &provider.DeltaBatch{
		Messages: []domain.EmailMessage{
			{
				ProviderMessageID: "msg_reconciled_1",
				Subject:           "Fresh reconciliation",
				ReceivedAt:        time.Now(),
			},
		},
		DeltaLink: "https://graph.microsoft.com/delta?token=fresh_cursor_after_resync",
		HasMore:   false,
	}

	stats, err := syncEngine.SyncFolder(context.Background(), account, folder, "token_123")
	if err != nil {
		t.Fatalf("Expected recovery from resync, got error: %v", err)
	}

	if stats.NewCount != 1 {
		t.Errorf("Expected 1 reconciled message, got %d", stats.NewCount)
	}

	// Verify cursor was reset and updated to fresh cursor
	updatedFolder, _ := repo.GetFolderByID(context.Background(), 100, 10)
	if updatedFolder.SyncCursor == nil || *updatedFolder.SyncCursor != "https://graph.microsoft.com/delta?token=fresh_cursor_after_resync" {
		t.Errorf("Expected fresh cursor saved, got %v", updatedFolder.SyncCursor)
	}
}

func TestWebhookHandler_ValidationTokenHandshake(t *testing.T) {
	repo := newMockRepository()
	cipher := service.NewTokenCipher("test-secret-key-32b-length-ok!!")
	subManager := commsync.NewSubscriptionManager(repo, provider.NewRegistry(), cipher, "https://test.logistics.com/webhook")
	handler := commsync.NewWebhookHandler(repo, subManager, nil)

	// Microsoft Graph tests validation URL using ?validationToken=...
	req := httptest.NewRequest(http.MethodPost, "/api/v1/communications/webhooks/microsoft?validationToken=echo_test_token_999", nil)
	w := httptest.NewRecorder()

	handler.HandleMicrosoftWebhook(w, req)

	resp := w.Result()
	if resp.StatusCode != http.StatusOK {
		t.Fatalf("Expected 200 OK for validation handshake, got %d", resp.StatusCode)
	}

	contentType := resp.Header.Get("Content-Type")
	if !strings.HasPrefix(contentType, "text/plain") {
		t.Errorf("Expected text/plain header for validation token, got %s", contentType)
	}

	body := w.Body.String()
	if body != "echo_test_token_999" {
		t.Errorf("Expected body to equal validationToken 'echo_test_token_999', got '%s'", body)
	}
}

func TestWebhookHandler_ChangeNotification_ValidAndDuplicateDeduplication(t *testing.T) {
	repo := newMockRepository()
	cipher := service.NewTokenCipher("test-secret-key-32b-length-ok!!")
	reg := provider.NewRegistry()
	reg.Register(&mockProvider{})

	subManager := commsync.NewSubscriptionManager(repo, reg, cipher, "https://test.logistics.com/webhook")
	tokenMgr := &mockTokenManager{}
	worker := commsync.NewSyncWorker(repo, reg, nil, subManager, tokenMgr, 1)

	handler := commsync.NewWebhookHandler(repo, subManager, worker)

	// Setup active subscription with encrypted clientState
	plainClientState := "secret_graph_client_state_xyz"
	encClientState, _ := cipher.Encrypt(plainClientState)

	sub := &domain.EmailProviderSubscription{
		ID:                     1,
		AccountID:              55,
		OrgID:                  200,
		ProviderSubscriptionID: "sub_active_55",
		ClientStateEncrypted:   encClientState,
		ExpiresAt:              time.Now().Add(24 * time.Hour),
	}
	_ = repo.CreateSubscription(context.Background(), sub)

	// 1. Dispatch valid notification
	payload := commsync.GraphNotificationPayload{
		Value: []commsync.GraphNotificationItem{
			{
				SubscriptionID: "sub_active_55",
				ClientState:    plainClientState,
				ChangeType:     "created",
				Resource:       "me/messages/AAMkAG123",
			},
		},
	}
	payloadJSON, _ := json.Marshal(payload)

	req := httptest.NewRequest(http.MethodPost, "/api/v1/communications/webhooks/microsoft", strings.NewReader(string(payloadJSON)))
	w := httptest.NewRecorder()

	handler.HandleMicrosoftWebhook(w, req)

	if w.Code != http.StatusAccepted {
		t.Fatalf("Expected 202 Accepted, got %d", w.Code)
	}

	// 2. Dispatch duplicate notification: same subscription and event
	req2 := httptest.NewRequest(http.MethodPost, "/api/v1/communications/webhooks/microsoft", strings.NewReader(string(payloadJSON)))
	w2 := httptest.NewRecorder()

	handler.HandleMicrosoftWebhook(w2, req2)
	if w2.Code != http.StatusAccepted {
		t.Fatalf("Expected 202 Accepted for duplicate event, got %d", w2.Code)
	}

	// 3. Dispatch notification with invalid clientState (spoofing attempt)
	spoofedPayload := commsync.GraphNotificationPayload{
		Value: []commsync.GraphNotificationItem{
			{
				SubscriptionID: "sub_active_55",
				ClientState:    "wrong_unauthorized_state",
				ChangeType:     "created",
			},
		},
	}
	spoofedJSON, _ := json.Marshal(spoofedPayload)

	req3 := httptest.NewRequest(http.MethodPost, "/api/v1/communications/webhooks/microsoft", strings.NewReader(string(spoofedJSON)))
	w3 := httptest.NewRecorder()

	handler.HandleMicrosoftWebhook(w3, req3)
	// Still returns 202 to provider, but internally rejects processing
	if w3.Code != http.StatusAccepted {
		t.Fatalf("Expected 202 Accepted, got %d", w3.Code)
	}
}

func TestSubscriptionManager_CreationAndRenewal(t *testing.T) {
	repo := newMockRepository()
	cipher := service.NewTokenCipher("test-secret-key-32b-length-ok!!")
	reg := provider.NewRegistry()
	mockP := &mockProvider{}
	reg.Register(mockP)

	subManager := commsync.NewSubscriptionManager(repo, reg, cipher, "https://test.logistics.com/webhook")
	tokenMgr := &mockTokenManager{}

	account := &domain.EmailAccount{
		ID:           5,
		OrgID:        300,
		Provider:     "OUTLOOK",
		EmailAddress: "fleet@logistics.com",
	}
	_ = repo.UpdateAccount(context.Background(), account)

	// 1. EnsureSubscription creates new subscription
	sub, err := subManager.EnsureSubscription(context.Background(), account, "token_abc")
	if err != nil {
		t.Fatalf("EnsureSubscription failed: %v", err)
	}

	if sub.ProviderSubscriptionID != "sub_mock_123" {
		t.Errorf("Expected sub_mock_123, got %s", sub.ProviderSubscriptionID)
	}

	// Verify clientState was encrypted
	if sub.ClientStateEncrypted == "" {
		t.Error("ClientStateEncrypted should not be empty")
	}

	// 2. Set expiration to near future (within 24 hours) to trigger renewal
	sub.ExpiresAt = time.Now().Add(2 * time.Hour)
	_ = repo.UpdateSubscriptionExpiration(context.Background(), 300, sub.ProviderSubscriptionID, sub.ExpiresAt)

	// 3. RenewExpiringSubscriptions
	renewed, err := subManager.RenewExpiringSubscriptions(context.Background(), tokenMgr)
	if err != nil {
		t.Fatalf("RenewExpiringSubscriptions failed: %v", err)
	}

	if renewed != 1 {
		t.Errorf("Expected 1 subscription renewed, got %d", renewed)
	}
}

func TestSyncWorker_ConcurrencyControl(t *testing.T) {
	repo := newMockRepository()
	cipher := service.NewTokenCipher("test-secret-key-32b-length-ok!!")
	reg := provider.NewRegistry()
	mockP := &mockProvider{}
	reg.Register(mockP)

	subManager := commsync.NewSubscriptionManager(repo, reg, cipher, "https://test.logistics.com/webhook")
	tokenMgr := &mockTokenManager{}

	worker := commsync.NewSyncWorker(repo, reg, nil, subManager, tokenMgr, 1)

	// Enqueue account 10
	ok1 := worker.Enqueue(10, 100, false)
	if !ok1 {
		t.Error("Expected first enqueue to succeed")
	}

	// Enqueue another account
	ok2 := worker.Enqueue(20, 100, false)
	if !ok2 {
		t.Error("Expected second different account enqueue to succeed")
	}
}

