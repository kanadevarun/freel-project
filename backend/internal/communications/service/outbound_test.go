package service_test

import (
	"context"
	"encoding/base64"
	"errors"
	"os"
	"strings"
	"testing"
	"time"

	"github.com/freel/backend/internal/communications/domain"
	"github.com/freel/backend/internal/communications/provider"
	"github.com/freel/backend/internal/communications/service"
	"github.com/freel/backend/internal/middleware"
)

// -----------------------------------------------------------------------------
// Mock Outbound Provider
// -----------------------------------------------------------------------------

type mockOutboundProvider struct {
	sendCalls    int
	lastInput    provider.OutboundMessageInput
	sendErr      error
	draftIDSeq   int64
	createdDraft *domain.EmailMessage
	draftErr     error
}

func (m *mockOutboundProvider) Name() string {
	return "OUTLOOK"
}
func (m *mockOutboundProvider) GetAuthURL(state string, challenge string) string {
	return "https://mock.auth"
}
func (m *mockOutboundProvider) ExchangeCode(ctx context.Context, code string, verifier string) (*provider.TokenResult, error) {
	return &provider.TokenResult{AccessToken: "token_abc"}, nil
}
func (m *mockOutboundProvider) RefreshToken(ctx context.Context, refresh string) (*provider.TokenResult, error) {
	return &provider.TokenResult{AccessToken: "token_refreshed"}, nil
}
func (m *mockOutboundProvider) FetchFolders(ctx context.Context, account *domain.EmailAccount, token string) ([]domain.EmailFolder, error) {
	return []domain.EmailFolder{
		{AccountID: account.ID, OrgID: account.OrgID, DisplayName: "Sent Items", FolderType: domain.FolderTypeSent},
		{AccountID: account.ID, OrgID: account.OrgID, DisplayName: "Drafts", FolderType: domain.FolderTypeDrafts},
	}, nil
}
func (m *mockOutboundProvider) FetchDeltaMessages(ctx context.Context, account *domain.EmailAccount, folderID string, cursor string, token string) (*provider.DeltaBatch, error) {
	return &provider.DeltaBatch{}, nil
}

func (m *mockOutboundProvider) SendEmail(ctx context.Context, account *domain.EmailAccount, input provider.OutboundMessageInput, accessToken string) (*domain.EmailMessage, error) {
	m.sendCalls++
	m.lastInput = input
	if m.sendErr != nil {
		return nil, m.sendErr
	}
	now := time.Now()
	return &domain.EmailMessage{
		AccountID:         account.ID,
		OrgID:             account.OrgID,
		ProviderMessageID: "graph_sent_msg_999",
		Subject:           input.Subject,
		SentAt:            &now,
	}, nil
}

func (m *mockOutboundProvider) CreateDraft(ctx context.Context, account *domain.EmailAccount, input provider.OutboundMessageInput, accessToken string) (*domain.EmailMessage, error) {
	if m.draftErr != nil {
		return nil, m.draftErr
	}
	m.draftIDSeq++
	provID := "graph_draft_100"
	return &domain.EmailMessage{
		AccountID:         account.ID,
		OrgID:             account.OrgID,
		ProviderMessageID: provID,
		Subject:           input.Subject,
		IsDraft:           true,
	}, nil
}

func (m *mockOutboundProvider) UpdateDraft(ctx context.Context, account *domain.EmailAccount, providerDraftID string, input provider.OutboundMessageInput, accessToken string) (*domain.EmailMessage, error) {
	if m.draftErr != nil {
		return nil, m.draftErr
	}
	m.lastInput = input
	return &domain.EmailMessage{
		AccountID:         account.ID,
		OrgID:             account.OrgID,
		ProviderMessageID: providerDraftID,
		Subject:           input.Subject,
		IsDraft:           true,
	}, nil
}

func (m *mockOutboundProvider) SendDraft(ctx context.Context, account *domain.EmailAccount, providerDraftID string, accessToken string) error {
	return m.sendErr
}

func (m *mockOutboundProvider) DeleteDraft(ctx context.Context, account *domain.EmailAccount, providerDraftID string, accessToken string) error {
	return nil
}

func (m *mockOutboundProvider) AddAttachmentToDraft(ctx context.Context, account *domain.EmailAccount, providerDraftID string, att domain.AttachmentInput, accessToken string) (*domain.EmailAttachment, error) {
	return &domain.EmailAttachment{
		OrgID:                account.OrgID,
		ProviderAttachmentID: "graph_att_55",
		FileName:             att.FileName,
		ContentType:          att.ContentType,
		SizeBytes:            att.SizeBytes,
	}, nil
}

func (m *mockOutboundProvider) DeleteAttachmentFromDraft(ctx context.Context, account *domain.EmailAccount, providerDraftID string, providerAttachmentID string, accessToken string) error {
	return nil
}

func (m *mockOutboundProvider) CreateReplyDraft(ctx context.Context, account *domain.EmailAccount, originalProviderMsgID string, replyAll bool, comment string, accessToken string) (*domain.EmailMessage, error) {
	return &domain.EmailMessage{
		AccountID:         account.ID,
		OrgID:             account.OrgID,
		ProviderMessageID: "graph_reply_draft_200",
		Subject:           "Re: Quotation #502",
		IsDraft:           true,
	}, nil
}

func (m *mockOutboundProvider) CreateForwardDraft(ctx context.Context, account *domain.EmailAccount, originalProviderMsgID string, comment string, toRecipients []domain.EmailAddressPair, accessToken string) (*domain.EmailMessage, error) {
	return &domain.EmailMessage{
		AccountID:         account.ID,
		OrgID:             account.OrgID,
		ProviderMessageID: "graph_fwd_draft_300",
		Subject:           "Fwd: Quotation #502",
		IsDraft:           true,
	}, nil
}

// -----------------------------------------------------------------------------
// Helper to initialize service with outbound provider
// -----------------------------------------------------------------------------

func setupOutboundService(t *testing.T) (service.Service, *mockRepo, *mockOutboundProvider, *domain.EmailAccount, context.Context) {
	repo := newMockRepo()
	reg := provider.NewRegistry()
	mockP := &mockOutboundProvider{}
	reg.Register(mockP)

	cipher := service.NewTokenCipher("test-outbound-cipher-secret-32b!!")
	svc := service.NewService(repo, reg, cipher)

	account := &domain.EmailAccount{
		ID:           1,
		OrgID:        1001,
		UserID:       2001,
		Provider:     "OUTLOOK",
		EmailAddress: "dispatcher@logistics.com",
		DisplayName:  "Logistics Dispatcher",
		AccessLevel:  domain.AccessLevelPrivate,
		Status:       domain.AccountStatusConnected,
	}
	encToken, _ := cipher.Encrypt("valid_ms_access_token")
	account.AccessTokenEncrypted = &encToken
	validUntil := time.Now().Add(1 * time.Hour)
	account.TokenExpiresAt = &validUntil

	_ = repo.CreateAccount(context.Background(), account)

	ctx := context.WithValue(context.Background(), middleware.UserContextKey, &middleware.UserContext{
		OrgID:  1001,
		UserID: 2001,
		Role:   "DISPATCHER",
	})

	return svc, repo, mockP, account, ctx
}

// -----------------------------------------------------------------------------
// Test Cases
// -----------------------------------------------------------------------------

func TestSendEmail_RecipientAndBodyValidation(t *testing.T) {
	svc, _, _, _, ctx := setupOutboundService(t)

	// 1. Empty To recipients fails
	req1 := domain.SendEmailRequest{
		Subject:  "Notice",
		BodyText: "Hello",
	}
	_, err := svc.SendEmail(ctx, 1, req1, "key-1")
	if !errors.Is(err, domain.ErrInvalidRecipient) {
		t.Errorf("Expected ErrInvalidRecipient for empty To, got: %v", err)
	}

	// 2. Invalid email format fails
	req2 := domain.SendEmailRequest{
		ToRecipients: []domain.EmailAddressPair{{Email: "invalid-email-address"}},
		Subject:      "Notice",
		BodyText:     "Hello",
	}
	_, err = svc.SendEmail(ctx, 1, req2, "key-2")
	if !errors.Is(err, domain.ErrInvalidRecipient) {
		t.Errorf("Expected ErrInvalidRecipient for bad email, got: %v", err)
	}

	// 3. Header injection with CRLF fails
	req3 := domain.SendEmailRequest{
		ToRecipients: []domain.EmailAddressPair{{Email: "victim@test.com\r\nBcc: evil@test.com"}},
		Subject:      "Notice",
		BodyText:     "Hello",
	}
	_, err = svc.SendEmail(ctx, 1, req3, "key-3")
	if !errors.Is(err, domain.ErrInvalidRecipient) {
		t.Errorf("Expected ErrInvalidRecipient for CRLF injection, got: %v", err)
	}

	// 4. Empty subject and body fails
	req4 := domain.SendEmailRequest{
		ToRecipients: []domain.EmailAddressPair{{Email: "customer@freight.com"}},
		Subject:      "",
		BodyText:     "",
		BodyHTML:     "",
	}
	_, err = svc.SendEmail(ctx, 1, req4, "key-4")
	if !errors.Is(err, domain.ErrEmptyBody) {
		t.Errorf("Expected ErrEmptyBody for empty message, got: %v", err)
	}
}

func TestSendEmail_IdempotencyAndDuplicatePrevention(t *testing.T) {
	svc, _, mockP, _, ctx := setupOutboundService(t)

	req := domain.SendEmailRequest{
		ToRecipients: []domain.EmailAddressPair{{Name: "Carrier Ops", Email: "ops@carrier.com"}},
		CCRecipients: []domain.EmailAddressPair{{Name: "Supervisor", Email: "sup@logistics.com"}},
		Subject:      "Urgent: Rate Confirmation #9901",
		BodyHTML:     "<p>Please confirm booking assignment.</p>",
	}

	idempotencyKey := "unique-idemp-key-12345"

	// 1. Initial Send: Succeeded
	op1, err := svc.SendEmail(ctx, 1, req, idempotencyKey)
	if err != nil {
		t.Fatalf("SendEmail failed: %v", err)
	}
	if op1.Status != domain.OpStatusSucceeded {
		t.Errorf("Expected status SUCCEEDED, got %s", op1.Status)
	}
	if mockP.sendCalls != 1 {
		t.Errorf("Expected exactly 1 call to provider SendEmail, got %d", mockP.sendCalls)
	}

	// 2. Duplicate Submission (e.g. user double-clicked or network retried):
	// Must return existing operation record without calling provider again!
	op2, err := svc.SendEmail(ctx, 1, req, idempotencyKey)
	if err != nil {
		t.Fatalf("Duplicate SendEmail should not fail: %v", err)
	}
	if op2.ID != op1.ID {
		t.Errorf("Expected same operation ID %d, got %d", op1.ID, op2.ID)
	}
	if mockP.sendCalls != 1 {
		t.Errorf("Provider SendEmail called %d times; idempotency violated!", mockP.sendCalls)
	}

	// 3. Reused Idempotency Key with DIFFERENT Payload:
	// Must be rejected with ErrIdempotencyConflict
	mutatedReq := req
	mutatedReq.Subject = "Completely different subject"
	_, err = svc.SendEmail(ctx, 1, mutatedReq, idempotencyKey)
	if !errors.Is(err, domain.ErrIdempotencyConflict) {
		t.Errorf("Expected ErrIdempotencyConflict for payload mismatch, got: %v", err)
	}
}

func TestDraftLifecycle_CreateUpdateSendDelete(t *testing.T) {
	svc, repo, _, _, ctx := setupOutboundService(t)

	// Ensure local Drafts and Sent folders exist
	_ = repo.UpsertFolder(ctx, &domain.EmailFolder{AccountID: 1, OrgID: 1001, DisplayName: "Drafts", FolderType: domain.FolderTypeDrafts})
	_ = repo.UpsertFolder(ctx, &domain.EmailFolder{AccountID: 1, OrgID: 1001, DisplayName: "Sent Items", FolderType: domain.FolderTypeSent})

	// 1. Create Draft
	draftReq := domain.DraftRequest{
		ToRecipients: []domain.EmailAddressPair{{Email: "quote@broker.com"}},
		Subject:      "Draft Quote #401",
		BodyHTML:     "<p>Initial draft notes</p>",
	}
	createdDraft, err := svc.CreateDraft(ctx, 1, draftReq)
	if err != nil {
		t.Fatalf("CreateDraft failed: %v", err)
	}
	if !createdDraft.IsDraft {
		t.Error("Created message must have is_draft = true")
	}

	// 2. Get Draft
	retrieved, err := svc.GetDraft(ctx, 1, createdDraft.ID)
	if err != nil {
		t.Fatalf("GetDraft failed: %v", err)
	}
	if retrieved.Subject != "Draft Quote #401" {
		t.Errorf("Expected subject 'Draft Quote #401', got %s", retrieved.Subject)
	}

	// 3. Update Draft
	updateReq := domain.DraftRequest{
		ToRecipients: []domain.EmailAddressPair{{Email: "quote@broker.com"}, {Email: "billing@broker.com"}},
		Subject:      "Draft Quote #401 (Revised)",
		BodyHTML:     "<p>Revised pricing attached</p>",
	}
	updated, err := svc.UpdateDraft(ctx, 1, createdDraft.ID, updateReq)
	if err != nil {
		t.Fatalf("UpdateDraft failed: %v", err)
	}
	if updated.Subject != "Draft Quote #401 (Revised)" {
		t.Errorf("Expected revised subject, got %s", updated.Subject)
	}

	// 4. Send Draft
	op, err := svc.SendDraft(ctx, 1, createdDraft.ID, "draft-send-idemp-1")
	if err != nil {
		t.Fatalf("SendDraft failed: %v", err)
	}
	if op.Status != domain.OpStatusSucceeded {
		t.Errorf("Expected send draft status SUCCEEDED, got %s", op.Status)
	}

	// Verify message in database is no longer a draft
	sentMsg, err := repo.GetMessageByID(ctx, 1001, createdDraft.ID)
	if err != nil {
		t.Fatalf("Failed to fetch sent draft message: %v", err)
	}
	if sentMsg.IsDraft {
		t.Error("Sent message must not have is_draft = true")
	}

	// 5. Delete Draft
	newDraft, _ := svc.CreateDraft(ctx, 1, domain.DraftRequest{Subject: "To be discarded"})
	err = svc.DeleteDraft(ctx, 1, newDraft.ID)
	if err != nil {
		t.Fatalf("DeleteDraft failed: %v", err)
	}
	_, err = svc.GetDraft(ctx, 1, newDraft.ID)
	if !errors.Is(err, domain.ErrDraftNotFound) {
		t.Errorf("Expected ErrDraftNotFound after delete, got %v", err)
	}
}

func TestReplyAndForwardDrafts(t *testing.T) {
	svc, repo, _, _, ctx := setupOutboundService(t)

	// Pre-populate an inbound message to reply to
	origMsg := &domain.EmailMessage{
		ID:                77,
		AccountID:         1,
		OrgID:             1001,
		ThreadID:          500,
		ProviderMessageID: "graph_orig_msg_77",
		Subject:           "Quotation #502 Inquiry",
		SenderEmail:       "client@shipper.com",
		Recipients:        []domain.EmailAddressPair{{Email: "dispatcher@logistics.com"}},
		ReceivedAt:        time.Now(),
	}
	_ = repo.UpsertMessage(ctx, origMsg)

	// 1. Reply
	replyReq := domain.ReplyRequest{
		Comment: "Confirmed, freight rate is $2,400.",
	}
	replyDraft, err := svc.ReplyToMessage(ctx, 1, 77, replyReq, false)
	if err != nil {
		t.Fatalf("ReplyToMessage failed: %v", err)
	}
	if replyDraft.ThreadID != origMsg.ThreadID {
		t.Errorf("Reply must preserve thread ID %d, got %d", origMsg.ThreadID, replyDraft.ThreadID)
	}
	if !replyDraft.IsDraft {
		t.Error("Reply draft must have is_draft = true")
	}

	// 2. Forward
	fwdReq := domain.ForwardRequest{
		Comment:      "Please check with warehouse team.",
		ToRecipients: []domain.EmailAddressPair{{Email: "warehouse@logistics.com"}},
	}
	fwdDraft, err := svc.ForwardMessage(ctx, 1, 77, fwdReq)
	if err != nil {
		t.Fatalf("ForwardMessage failed: %v", err)
	}
	if fwdDraft.ThreadID != origMsg.ThreadID {
		t.Errorf("Forward draft must preserve thread ID %d, got %d", origMsg.ThreadID, fwdDraft.ThreadID)
	}
}

func TestAttachmentValidation_SecurityAndLimits(t *testing.T) {
	svc, repo, _, _, ctx := setupOutboundService(t)

	draft, _ := svc.CreateDraft(ctx, 1, domain.DraftRequest{Subject: "Test Attachments"})

	// 1. Dangerous executable extension rejected (.exe)
	badAtt := domain.AttachmentInput{
		FileName:      "malware.exe",
		ContentType:   "application/x-msdownload",
		ContentBase64: base64.StdEncoding.EncodeToString([]byte("binary payload")),
	}
	_, err := svc.AddDraftAttachment(ctx, 1, draft.ID, badAtt)
	if !errors.Is(err, domain.ErrInvalidAttachmentType) {
		t.Errorf("Expected ErrInvalidAttachmentType for .exe, got: %v", err)
	}

	// 2. Script extension rejected (.sh)
	badScript := domain.AttachmentInput{
		FileName:      "run.sh",
		ContentType:   "text/x-shellscript",
		ContentBase64: base64.StdEncoding.EncodeToString([]byte("#!/bin/sh")),
	}
	_, err = svc.AddDraftAttachment(ctx, 1, draft.ID, badScript)
	if !errors.Is(err, domain.ErrInvalidAttachmentType) {
		t.Errorf("Expected ErrInvalidAttachmentType for .sh, got: %v", err)
	}

	// 3. Oversized file rejected (> 25MB)
	oversized := domain.AttachmentInput{
		FileName:    "large.pdf",
		ContentType: "application/pdf",
		SizeBytes:   27000000, // 27 MB
	}
	_, err = svc.AddDraftAttachment(ctx, 1, draft.ID, oversized)
	if !errors.Is(err, domain.ErrAttachmentTooLarge) {
		t.Errorf("Expected ErrAttachmentTooLarge, got: %v", err)
	}

	// 4. Valid PDF attachment accepted and stored in private path
	pdfData := []byte("%PDF-1.4 sample bill of lading document")
	validAtt := domain.AttachmentInput{
		FileName:      "BillOfLading_BOL-881.pdf",
		ContentType:   "application/pdf",
		ContentBase64: base64.StdEncoding.EncodeToString(pdfData),
	}
	createdAtt, err := svc.AddDraftAttachment(ctx, 1, draft.ID, validAtt)
	if err != nil {
		t.Fatalf("AddDraftAttachment failed: %v", err)
	}
	if createdAtt.FileName != "BillOfLading_BOL-881.pdf" {
		t.Errorf("Expected filename 'BillOfLading_BOL-881.pdf', got %s", createdAtt.FileName)
	}

	// Verify local file exists on disk
	if createdAtt.StoragePath != "" {
		defer os.Remove(createdAtt.StoragePath)
		fileData, err := os.ReadFile(createdAtt.StoragePath)
		if err != nil || string(fileData) != string(pdfData) {
			t.Errorf("Attachment file was not written to disk properly: %v", err)
		}
	}

	// 5. Download Attachment
	downloadedAtt, bytes, err := svc.DownloadAttachment(ctx, 1, createdAtt.ID)
	if err != nil {
		t.Fatalf("DownloadAttachment failed: %v", err)
	}
	if downloadedAtt.FileName != "BillOfLading_BOL-881.pdf" {
		t.Errorf("Expected matching filename, got %s", downloadedAtt.FileName)
	}
	if string(bytes) != string(pdfData) {
		t.Errorf("Downloaded content mismatch")
	}

	// 6. Cross-tenant download rejected
	diffOrgCtx := context.WithValue(context.Background(), middleware.UserContextKey, &middleware.UserContext{
		OrgID:  9999, // Different org
		UserID: 2001,
	})
	_, _, err = svc.DownloadAttachment(diffOrgCtx, 1, createdAtt.ID)
	if !errors.Is(err, domain.ErrAccountNotFound) && !errors.Is(err, domain.ErrAttachmentNotFound) {
		t.Errorf("Expected cross-tenant access denied, got: %v", err)
	}

	_ = repo
}

func TestSanitizeHTML_XSSPrevention(t *testing.T) {
	// 1. Script tag stripped
	dirty1 := `<p>Hello</p><script>alert('xss')</script><b>World</b>`
	clean1 := service.SanitizeHTML(dirty1)
	if strings.Contains(clean1, "script") || strings.Contains(clean1, "alert") {
		t.Errorf("Script tag was not stripped: %s", clean1)
	}
	if !strings.Contains(clean1, "<p>Hello</p>") || !strings.Contains(clean1, "<b>World</b>") {
		t.Errorf("Safe formatting was corrupted: %s", clean1)
	}

	// 2. Onload / Onclick event handlers stripped
	dirty2 := `<img src="cargo.png" onerror="alert(document.cookie)" onclick="evil()"/>`
	clean2 := service.SanitizeHTML(dirty2)
	if strings.Contains(clean2, "onerror") || strings.Contains(clean2, "onclick") {
		t.Errorf("Event handlers were not stripped: %s", clean2)
	}

	// 3. Iframe and object tags stripped
	dirty3 := `<div>Container tracking: <iframe src="http://attacker.com"></iframe></div>`
	clean3 := service.SanitizeHTML(dirty3)
	if strings.Contains(clean3, "iframe") {
		t.Errorf("Iframe was not stripped: %s", clean3)
	}

	// 4. Javascript: pseudo-protocol stripped
	dirty4 := `<a href="javascript:stealTokens()">Click for BOL</a>`
	clean4 := service.SanitizeHTML(dirty4)
	if strings.Contains(clean4, "javascript:") {
		t.Errorf("javascript: protocol was not stripped: %s", clean4)
	}
}

func TestSanitizeFilename_PathTraversal(t *testing.T) {
	tests := []struct {
		input    string
		expected string
	}{
		{"invoice.pdf", "invoice.pdf"},
		{"../../../../etc/passwd", "passwd"},
		{"..\\..\\windows\\system32\\cmd.exe", "cmd.exe"},
		{"", "attachment.bin"},
		{".", "attachment.bin"},
		{"/", "attachment.bin"},
	}

	for _, tc := range tests {
		actual := domain.SanitizeFilename(tc.input)
		if actual != tc.expected {
			t.Errorf("SanitizeFilename(%q) = %q; expected %q", tc.input, actual, tc.expected)
		}
	}
}

// Editing a reply before sending must keep it in the customer's conversation:
// the rewritten draft carries In-Reply-To, References and the provider thread id.
func TestEditedReplyStaysInTheConversation(t *testing.T) {
	svc, repo, mockP, _, ctx := setupOutboundService(t)
	repo.threads[500] = &domain.EmailThread{ID: 500, OrgID: 1001, AccountID: 1, ProviderThreadID: "prov-thread-500"}
	msgID, refs := "<orig-77@mail.example.com>", "<first@mail.example.com>"
	_ = repo.UpsertMessage(ctx, &domain.EmailMessage{
		ID: 77, AccountID: 1, OrgID: 1001, ThreadID: 500, ProviderMessageID: "graph_orig_msg_77",
		Subject: "Air freight quote", SenderEmail: "priya@example.com", InternetMessageID: &msgID, ReferencesHeader: &refs,
	})

	draft, err := svc.ReplyToMessage(ctx, 1, 77, domain.ReplyRequest{Comment: "Our offers"}, false)
	if err != nil {
		t.Fatalf("ReplyToMessage: %v", err)
	}
	if draft.InReplyTo == nil || *draft.InReplyTo != msgID {
		t.Fatalf("reply draft In-Reply-To = %v, want %s", draft.InReplyTo, msgID)
	}
	if draft.ReferencesHeader == nil || *draft.ReferencesHeader != refs+" "+msgID {
		t.Fatalf("reply draft References = %v, want %q", draft.ReferencesHeader, refs+" "+msgID)
	}

	_, err = svc.UpdateDraft(ctx, 1, draft.ID, domain.DraftRequest{
		Subject: "Re: Air freight quote", BodyText: "Edited offers",
		ToRecipients: []domain.EmailAddressPair{{Name: "Priya", Email: "priya@example.com"}},
	})
	if err != nil {
		t.Fatalf("UpdateDraft: %v", err)
	}
	got := mockP.lastInput
	if got.InReplyTo != msgID || got.References != refs+" "+msgID || got.ProviderThreadID != "prov-thread-500" {
		t.Fatalf("edited reply lost its conversation: InReplyTo=%q References=%q Thread=%q", got.InReplyTo, got.References, got.ProviderThreadID)
	}

	// A plain new draft names no conversation.
	plain, _ := svc.CreateDraft(ctx, 1, domain.DraftRequest{Subject: "New", ToRecipients: []domain.EmailAddressPair{{Email: "a@example.com"}}})
	_, _ = svc.UpdateDraft(ctx, 1, plain.ID, domain.DraftRequest{Subject: "New", BodyText: "x", ToRecipients: []domain.EmailAddressPair{{Email: "a@example.com"}}})
	if mockP.lastInput.InReplyTo != "" || mockP.lastInput.ProviderThreadID != "" {
		t.Fatalf("a new email was attached to a conversation: %+v", mockP.lastInput)
	}
}

// fetchingProvider is an Outlook-like provider that also serves received files.
type fetchingProvider struct {
	mockOutboundProvider
	gotMessage, gotAttachment string
}

func (f *fetchingProvider) GetAttachmentContent(ctx context.Context, account *domain.EmailAccount, providerMessageID, providerAttachmentID, accessToken string) ([]byte, error) {
	f.gotMessage, f.gotAttachment = providerMessageID, providerAttachmentID
	return []byte("%PDF-1.4 packing list"), nil
}

// A file saved at sync has no local copy: the download fetches it from the mailbox.
func TestDownloadAttachment_FetchesReceivedFileFromMailbox(t *testing.T) {
	_, repo, _, account, ctx := setupOutboundService(t)
	reg := provider.NewRegistry()
	fp := &fetchingProvider{}
	reg.Register(fp)
	svc := service.NewService(repo, reg, service.NewTokenCipher("test-outbound-cipher-secret-32b!!"))

	msg := &domain.EmailMessage{AccountID: account.ID, OrgID: account.OrgID, ProviderMessageID: "AAMk-msg-1", HasAttachments: true}
	_ = repo.UpsertMessage(ctx, msg)
	att := &domain.EmailAttachment{MessageID: msg.ID, OrgID: account.OrgID, ProviderAttachmentID: "att-7", FileName: "Packing_List.pdf", ContentType: "application/pdf"}
	_ = repo.CreateAttachment(ctx, att)

	got, data, err := svc.DownloadAttachment(ctx, account.ID, att.ID)
	if err != nil {
		t.Fatalf("DownloadAttachment failed: %v", err)
	}
	if string(data) != "%PDF-1.4 packing list" || got.FileName != "Packing_List.pdf" {
		t.Errorf("unexpected download: %q %q", got.FileName, data)
	}
	if fp.gotMessage != "AAMk-msg-1" || fp.gotAttachment != "att-7" {
		t.Errorf("fetched the wrong file: message %q attachment %q", fp.gotMessage, fp.gotAttachment)
	}

	// Another company cannot reach it.
	other := context.WithValue(context.Background(), middleware.UserContextKey, &middleware.UserContext{OrgID: 9999, UserID: 2001})
	if _, _, err := svc.DownloadAttachment(other, account.ID, att.ID); err == nil {
		t.Error("expected another company's download to be refused")
	}
}
