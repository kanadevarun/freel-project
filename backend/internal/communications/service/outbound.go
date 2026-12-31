package service

import (
	"context"
	"crypto/sha256"
	"encoding/base64"
	"encoding/hex"
	"errors"
	"fmt"
	"io"
	"math/rand"
	"os"
	"path/filepath"
	"strings"
	"time"

	"github.com/freel/backend/internal/communications/domain"
	"github.com/freel/backend/internal/communications/provider"
	"github.com/freel/backend/internal/middleware"
)

const (
	MaxAttachmentSizeBytes = 26214400 // 25 MB max attachment size
)

var blockedExtensions = map[string]bool{
	".exe": true, ".bat": true, ".cmd": true, ".sh": true,
	".vbs": true, ".js": true, ".jse": true, ".scr": true,
	".msi": true, ".dll": true, ".com": true, ".pif": true,
	".hta": true, ".cpl": true, ".jar": true, ".ps1": true,
}

// computePayloadHash calculates a deterministic SHA-256 hash of outbound payload.
func computePayloadHash(subject string, to []domain.EmailAddressPair, bodyHTML string) string {
	toEmails := make([]string, len(to))
	for i, r := range to {
		toEmails[i] = strings.ToLower(strings.TrimSpace(r.Email))
	}
	raw := fmt.Sprintf("%s|%s|%s", strings.Join(toEmails, ","), strings.TrimSpace(subject), strings.TrimSpace(bodyHTML))
	h := sha256.Sum256([]byte(raw))
	return hex.EncodeToString(h[:])
}

// validateRecipients ensures all recipient addresses conform to RFC 5322 and contains no injection characters.
func validateRecipients(recipients []domain.EmailAddressPair, requireAtLeastOne bool) error {
	if requireAtLeastOne && len(recipients) == 0 {
		return domain.ErrInvalidRecipient
	}
	for _, r := range recipients {
		if !domain.ValidateEmailAddress(r.Email) {
			return domain.ErrInvalidRecipient
		}
	}
	return nil
}

// validateAttachment checks file size, extension, and sanitizes filename.
func validateAttachment(att *domain.AttachmentInput) error {
	if att.SizeBytes > MaxAttachmentSizeBytes {
		return domain.ErrAttachmentTooLarge
	}
	if att.ContentBase64 != "" && att.SizeBytes == 0 {
		decoded, err := base64.StdEncoding.DecodeString(att.ContentBase64)
		if err == nil {
			att.SizeBytes = int64(len(decoded))
			if att.SizeBytes > MaxAttachmentSizeBytes {
				return domain.ErrAttachmentTooLarge
			}
		}
	}

	att.FileName = domain.SanitizeFilename(att.FileName)
	ext := strings.ToLower(filepath.Ext(att.FileName))
	if blockedExtensions[ext] {
		return domain.ErrInvalidAttachmentType
	}
	if strings.Contains(strings.ToLower(att.ContentType), "javascript") || strings.Contains(strings.ToLower(att.ContentType), "msdownload") {
		return domain.ErrInvalidAttachmentType
	}
	return nil
}

// SendEmail transmits a new email message using Microsoft Graph.
// Idempotency: Duplicate calls with the same key return the prior operation result without resending.
func (s *communicationsService) SendEmail(ctx context.Context, accountID int64, req domain.SendEmailRequest, idempotencyKey string) (*domain.EmailOutboundOperation, error) {
	account, err := s.AuthorizeAccountAccess(ctx, accountID, ActionWrite)
	if err != nil {
		return nil, err
	}

	userCtx, _ := middleware.GetUserContext(ctx)

	// 1. Recipient Validation
	if err := validateRecipients(req.ToRecipients, true); err != nil {
		return nil, err
	}
	if err := validateRecipients(req.CCRecipients, false); err != nil {
		return nil, err
	}
	if err := validateRecipients(req.BCCRecipients, false); err != nil {
		return nil, err
	}

	// 2. Subject & Body Validation
	if strings.TrimSpace(req.Subject) == "" && strings.TrimSpace(req.BodyHTML) == "" && strings.TrimSpace(req.BodyText) == "" {
		return nil, domain.ErrEmptyBody
	}

	// 3. HTML Sanitization
	req.BodyHTML = SanitizeHTML(req.BodyHTML)

	// 4. Attachments Validation
	for i := range req.Attachments {
		if err := validateAttachment(&req.Attachments[i]); err != nil {
			return nil, err
		}
	}

	// 5. Idempotency Key Handling
	if strings.TrimSpace(idempotencyKey) == "" {
		idempotencyKey = fmt.Sprintf("auto-%d-%d", time.Now().UnixNano(), rand.Int63())
	}
	payloadHash := computePayloadHash(req.Subject, req.ToRecipients, req.BodyHTML)

	existingOp, err := s.repo.GetOutboundOperation(ctx, account.OrgID, account.ID, idempotencyKey)
	if err == nil && existingOp != nil {
		if existingOp.PayloadHash != nil && *existingOp.PayloadHash != payloadHash {
			return nil, domain.ErrIdempotencyConflict
		}
		// If already succeeded with matching payload, return existing operation record without re-sending
		if existingOp.Status == domain.OpStatusSucceeded {
			return existingOp, nil
		}
		if existingOp.Status == domain.OpStatusProcessing {
			return nil, domain.ErrIdempotencyConflict
		}
	}

	op := &domain.EmailOutboundOperation{
		OrgID:          account.OrgID,
		AccountID:      account.ID,
		UserID:         userCtx.UserID,
		IdempotencyKey: idempotencyKey,
		OperationType:  domain.OpTypeSendNew,
		Status:         domain.OpStatusProcessing,
		PayloadHash:    &payloadHash,
	}
	if err := s.repo.CreateOutboundOperation(ctx, op); err != nil {
		return nil, fmt.Errorf("failed to create outbound operation record: %w", err)
	}

	// 6. Token Acquisition & Provider Execution
	accessToken, err := s.GetValidAccessToken(ctx, account)
	if err != nil {
		errMsg := fmt.Sprintf("token acquisition failed: %v", err)
		_ = s.repo.UpdateOutboundOperation(ctx, account.OrgID, op.ID, domain.OpStatusFailed, nil, &errMsg)
		return nil, err
	}

	p, err := s.providerRegistry.Get(account.Provider)
	if err != nil {
		errMsg := fmt.Sprintf("provider not found: %v", err)
		_ = s.repo.UpdateOutboundOperation(ctx, account.OrgID, op.ID, domain.OpStatusFailed, nil, &errMsg)
		return nil, err
	}

	outboundP, ok := p.(provider.OutboundEmailProvider)
	if !ok {
		errMsg := "provider does not support outbound email transmission"
		_ = s.repo.UpdateOutboundOperation(ctx, account.OrgID, op.ID, domain.OpStatusFailed, nil, &errMsg)
		return nil, errors.New(errMsg)
	}

	input := provider.OutboundMessageInput{
		Subject:       req.Subject,
		BodyHTML:      req.BodyHTML,
		BodyText:      req.BodyText,
		ToRecipients:  req.ToRecipients,
		CCRecipients:  req.CCRecipients,
		BCCRecipients: req.BCCRecipients,
		Attachments:   req.Attachments,
	}

	sentMsg, err := outboundP.SendEmail(ctx, account, input, accessToken)
	if err != nil {
		errMsg := fmt.Sprintf("provider send failed: %v", err)
		_ = s.repo.UpdateOutboundOperation(ctx, account.OrgID, op.ID, domain.OpStatusFailed, nil, &errMsg)
		return nil, fmt.Errorf("%w: %s", domain.ErrProviderSendFailed, err.Error())
	}

	// 7. Success: Mark operation succeeded
	provMsgID := sentMsg.ProviderMessageID
	if provMsgID == "" {
		provMsgID = fmt.Sprintf("sent-%s", idempotencyKey)
	}
	_ = s.repo.UpdateOutboundOperation(ctx, account.OrgID, op.ID, domain.OpStatusSucceeded, &provMsgID, nil)
	op.Status = domain.OpStatusSucceeded
	op.ProviderMessageID = &provMsgID

	return op, nil
}

// CreateDraft creates a new draft message in the Drafts folder.
func (s *communicationsService) CreateDraft(ctx context.Context, accountID int64, req domain.DraftRequest) (*domain.EmailMessage, error) {
	account, err := s.AuthorizeAccountAccess(ctx, accountID, ActionWrite)
	if err != nil {
		return nil, err
	}

	// Validate any provided recipients
	if err := validateRecipients(req.ToRecipients, false); err != nil {
		return nil, err
	}
	if err := validateRecipients(req.CCRecipients, false); err != nil {
		return nil, err
	}
	if err := validateRecipients(req.BCCRecipients, false); err != nil {
		return nil, err
	}

	req.BodyHTML = SanitizeHTML(req.BodyHTML)

	accessToken, err := s.GetValidAccessToken(ctx, account)
	if err != nil {
		return nil, err
	}

	p, err := s.providerRegistry.Get(account.Provider)
	if err != nil {
		return nil, err
	}

	outboundP, ok := p.(provider.OutboundEmailProvider)
	if !ok {
		return nil, errors.New("provider does not support draft creation")
	}

	input := provider.OutboundMessageInput{
		Subject:       req.Subject,
		BodyHTML:      req.BodyHTML,
		BodyText:      req.BodyText,
		ToRecipients:  req.ToRecipients,
		CCRecipients:  req.CCRecipients,
		BCCRecipients: req.BCCRecipients,
	}

	draftMsg, err := outboundP.CreateDraft(ctx, account, input, accessToken)
	if err != nil {
		return nil, fmt.Errorf("failed to create draft on provider: %w", err)
	}

	// Persist draft message in local repository
	draftMsg.AccountID = account.ID
	draftMsg.OrgID = account.OrgID
	draftMsg.IsDraft = true

	// Ensure local Drafts folder ID is linked
	folders, _ := s.repo.ListFoldersByAccount(ctx, account.OrgID, account.ID)
	for _, f := range folders {
		if f.FolderType == domain.FolderTypeDrafts {
			draftMsg.FolderID = &f.ID
			break
		}
	}

	if err := s.repo.UpsertMessage(ctx, draftMsg); err != nil {
		return nil, fmt.Errorf("failed to persist local draft message: %w", err)
	}

	return draftMsg, nil
}

// GetDraft retrieves an email draft by local message ID.
func (s *communicationsService) GetDraft(ctx context.Context, accountID int64, draftID int64) (*domain.EmailMessage, error) {
	account, err := s.AuthorizeAccountAccess(ctx, accountID, ActionRead)
	if err != nil {
		return nil, err
	}

	draft, err := s.repo.GetDraftByID(ctx, account.OrgID, account.ID, draftID)
	if err != nil {
		return nil, err
	}

	atts, _ := s.repo.ListAttachmentsByMessage(ctx, account.OrgID, draft.ID)
	draft.Attachments = atts
	return draft, nil
}

// ListDrafts returns all drafts for a mailbox.
func (s *communicationsService) ListDrafts(ctx context.Context, accountID int64, limit int, offset int) ([]domain.EmailMessage, error) {
	account, err := s.AuthorizeAccountAccess(ctx, accountID, ActionRead)
	if err != nil {
		return nil, err
	}

	return s.repo.ListDraftsByAccount(ctx, account.OrgID, account.ID, limit, offset)
}

// UpdateDraft modifies an existing draft message.
// keepReplyThreading copies a reply draft's In-Reply-To, References and Gmail thread id
// into the rewritten draft, so editing the reply does not split it from its conversation.
func (s *communicationsService) keepReplyThreading(ctx context.Context, orgID int64, draft *domain.EmailMessage, input *provider.OutboundMessageInput) {
	if draft.InReplyTo == nil || *draft.InReplyTo == "" {
		return
	}
	input.InReplyTo = *draft.InReplyTo
	input.References = derefStr(draft.ReferencesHeader)
	if draft.ThreadID > 0 {
		if t, err := s.repo.GetThreadByID(ctx, orgID, draft.ThreadID); err == nil && t != nil {
			input.ProviderThreadID = t.ProviderThreadID
		}
	}
}

func derefStr(p *string) string {
	if p == nil {
		return ""
	}
	return *p
}

func (s *communicationsService) UpdateDraft(ctx context.Context, accountID int64, draftID int64, req domain.DraftRequest) (*domain.EmailMessage, error) {
	account, err := s.AuthorizeAccountAccess(ctx, accountID, ActionWrite)
	if err != nil {
		return nil, err
	}

	existingDraft, err := s.repo.GetDraftByID(ctx, account.OrgID, account.ID, draftID)
	if err != nil {
		return nil, err
	}

	if err := validateRecipients(req.ToRecipients, false); err != nil {
		return nil, err
	}
	if err := validateRecipients(req.CCRecipients, false); err != nil {
		return nil, err
	}
	if err := validateRecipients(req.BCCRecipients, false); err != nil {
		return nil, err
	}

	req.BodyHTML = SanitizeHTML(req.BodyHTML)

	// Update on provider
	if existingDraft.ProviderMessageID != "" {
		accessToken, err := s.GetValidAccessToken(ctx, account)
		if err == nil {
			if p, err := s.providerRegistry.Get(account.Provider); err == nil {
				if outboundP, ok := p.(provider.OutboundEmailProvider); ok {
					input := provider.OutboundMessageInput{
						Subject:       req.Subject,
						BodyHTML:      req.BodyHTML,
						BodyText:      req.BodyText,
						ToRecipients:  req.ToRecipients,
						CCRecipients:  req.CCRecipients,
						BCCRecipients: req.BCCRecipients,
					}
					s.keepReplyThreading(ctx, account.OrgID, existingDraft, &input)
					_, _ = outboundP.UpdateDraft(ctx, account, existingDraft.ProviderMessageID, input, accessToken)
				}
			}
		}
	}

	// Update in local database
	existingDraft.Subject = req.Subject
	existingDraft.BodyHTML = &req.BodyHTML
	existingDraft.BodyText = &req.BodyText
	existingDraft.Recipients = req.ToRecipients
	existingDraft.CCRecipients = req.CCRecipients
	existingDraft.BCCRecipients = req.BCCRecipients

	if err := s.repo.UpsertMessage(ctx, existingDraft); err != nil {
		return nil, fmt.Errorf("failed to update draft message locally: %w", err)
	}

	return existingDraft, nil
}

// SendDraft sends an existing draft and marks it as sent.
func (s *communicationsService) SendDraft(ctx context.Context, accountID int64, draftID int64, idempotencyKey string) (*domain.EmailOutboundOperation, error) {
	account, err := s.AuthorizeAccountAccess(ctx, accountID, ActionWrite)
	if err != nil {
		return nil, err
	}

	userCtx, _ := middleware.GetUserContext(ctx)

	draft, err := s.repo.GetDraftByID(ctx, account.OrgID, account.ID, draftID)
	if err != nil {
		return nil, err
	}

	if strings.TrimSpace(idempotencyKey) == "" {
		idempotencyKey = fmt.Sprintf("draft-send-%d-%d", draftID, time.Now().UnixNano())
	}

	existingOp, err := s.repo.GetOutboundOperation(ctx, account.OrgID, account.ID, idempotencyKey)
	if err == nil && existingOp != nil {
		if existingOp.Status == domain.OpStatusSucceeded {
			return existingOp, nil
		}
		if existingOp.Status == domain.OpStatusProcessing {
			return nil, domain.ErrIdempotencyConflict
		}
	}

	op := &domain.EmailOutboundOperation{
		OrgID:           account.OrgID,
		AccountID:       account.ID,
		UserID:          userCtx.UserID,
		IdempotencyKey:  idempotencyKey,
		OperationType:   domain.OpTypeSendDraft,
		Status:          domain.OpStatusProcessing,
		TargetDraftID:   &draft.ID,
		ProviderDraftID: &draft.ProviderMessageID,
	}
	if err := s.repo.CreateOutboundOperation(ctx, op); err != nil {
		return nil, err
	}

	accessToken, err := s.GetValidAccessToken(ctx, account)
	if err != nil {
		errMsg := err.Error()
		_ = s.repo.UpdateOutboundOperation(ctx, account.OrgID, op.ID, domain.OpStatusFailed, nil, &errMsg)
		return nil, err
	}

	p, err := s.providerRegistry.Get(account.Provider)
	if err != nil {
		errMsg := err.Error()
		_ = s.repo.UpdateOutboundOperation(ctx, account.OrgID, op.ID, domain.OpStatusFailed, nil, &errMsg)
		return nil, err
	}

	outboundP, ok := p.(provider.OutboundEmailProvider)
	if !ok {
		errMsg := "provider does not support sending drafts"
		_ = s.repo.UpdateOutboundOperation(ctx, account.OrgID, op.ID, domain.OpStatusFailed, nil, &errMsg)
		return nil, errors.New(errMsg)
	}

	if err := outboundP.SendDraft(ctx, account, draft.ProviderMessageID, accessToken); err != nil {
		errMsg := err.Error()
		_ = s.repo.UpdateOutboundOperation(ctx, account.OrgID, op.ID, domain.OpStatusFailed, nil, &errMsg)
		return nil, fmt.Errorf("provider send draft failed: %w", err)
	}

	// Find Sent folder to move local message
	var sentFolderID *int64
	folders, _ := s.repo.ListFoldersByAccount(ctx, account.OrgID, account.ID)
	for _, f := range folders {
		if f.FolderType == domain.FolderTypeSent {
			sentFolderID = &f.ID
			break
		}
	}

	_ = s.repo.MarkDraftSent(ctx, account.OrgID, account.ID, draft.ID, sentFolderID, time.Now())
	_ = s.repo.UpdateOutboundOperation(ctx, account.OrgID, op.ID, domain.OpStatusSucceeded, &draft.ProviderMessageID, nil)
	op.Status = domain.OpStatusSucceeded
	op.ProviderMessageID = &draft.ProviderMessageID

	return op, nil
}

// DeleteDraft removes a draft from Microsoft Graph and the local database.
func (s *communicationsService) DeleteDraft(ctx context.Context, accountID int64, draftID int64) error {
	account, err := s.AuthorizeAccountAccess(ctx, accountID, ActionWrite)
	if err != nil {
		return err
	}

	draft, err := s.repo.GetDraftByID(ctx, account.OrgID, account.ID, draftID)
	if err != nil {
		return err
	}

	if draft.ProviderMessageID != "" {
		accessToken, err := s.GetValidAccessToken(ctx, account)
		if err == nil {
			if p, err := s.providerRegistry.Get(account.Provider); err == nil {
				if outboundP, ok := p.(provider.OutboundEmailProvider); ok {
					_ = outboundP.DeleteDraft(ctx, account, draft.ProviderMessageID, accessToken)
				}
			}
		}
	}

	return s.repo.DeleteDraftMessage(ctx, account.OrgID, account.ID, draft.ID)
}

// AddDraftAttachment uploads an attachment to a draft and stores a secure local copy.
func (s *communicationsService) AddDraftAttachment(ctx context.Context, accountID int64, draftID int64, att domain.AttachmentInput) (*domain.EmailAttachment, error) {
	account, err := s.AuthorizeAccountAccess(ctx, accountID, ActionWrite)
	if err != nil {
		return nil, err
	}

	draft, err := s.repo.GetDraftByID(ctx, account.OrgID, account.ID, draftID)
	if err != nil {
		return nil, err
	}

	if err := validateAttachment(&att); err != nil {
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

	outboundP, ok := p.(provider.OutboundEmailProvider)
	if !ok {
		return nil, errors.New("provider does not support draft attachments")
	}

	createdAtt, err := outboundP.AddAttachmentToDraft(ctx, account, draft.ProviderMessageID, att, accessToken)
	if err != nil {
		return nil, fmt.Errorf("provider attachment upload failed: %w", err)
	}

	// Save file locally to private storage directory
	storageDir := filepath.Join(s.storageDir, fmt.Sprintf("org_%d", account.OrgID), fmt.Sprintf("acc_%d", account.ID))
	_ = os.MkdirAll(storageDir, 0750)

	filePath := filepath.Join(storageDir, fmt.Sprintf("att_%s_%s", createdAtt.ProviderAttachmentID, att.FileName))
	if att.ContentBase64 != "" {
		fileBytes, err := base64.StdEncoding.DecodeString(att.ContentBase64)
		if err == nil {
			_ = os.WriteFile(filePath, fileBytes, 0600)
		}
	}

	createdAtt.MessageID = draft.ID
	createdAtt.OrgID = account.OrgID
	createdAtt.StoragePath = filePath

	if err := s.repo.CreateAttachment(ctx, createdAtt); err != nil {
		return nil, fmt.Errorf("failed to persist local attachment metadata: %w", err)
	}

	return createdAtt, nil
}

// DeleteDraftAttachment deletes an attachment from a draft.
func (s *communicationsService) DeleteDraftAttachment(ctx context.Context, accountID int64, draftID int64, attachmentID int64) error {
	account, err := s.AuthorizeAccountAccess(ctx, accountID, ActionWrite)
	if err != nil {
		return err
	}

	draft, err := s.repo.GetDraftByID(ctx, account.OrgID, account.ID, draftID)
	if err != nil {
		return err
	}

	att, err := s.repo.GetAttachmentByID(ctx, account.OrgID, attachmentID)
	if err != nil {
		return err
	}
	if att.MessageID != draft.ID {
		return domain.ErrAttachmentNotFound
	}

	if draft.ProviderMessageID != "" && att.ProviderAttachmentID != "" {
		accessToken, err := s.GetValidAccessToken(ctx, account)
		if err == nil {
			if p, err := s.providerRegistry.Get(account.Provider); err == nil {
				if outboundP, ok := p.(provider.OutboundEmailProvider); ok {
					_ = outboundP.DeleteAttachmentFromDraft(ctx, account, draft.ProviderMessageID, att.ProviderAttachmentID, accessToken)
				}
			}
		}
	}

	if att.StoragePath != "" {
		_ = os.Remove(att.StoragePath)
	}

	return s.repo.DeleteAttachmentByID(ctx, account.OrgID, att.ID)
}

// ReplyToMessage creates a draft reply or reply-all linked to an existing email conversation.
func (s *communicationsService) ReplyToMessage(ctx context.Context, accountID int64, messageID int64, req domain.ReplyRequest, replyAll bool) (*domain.EmailMessage, error) {
	account, err := s.AuthorizeAccountAccess(ctx, accountID, ActionWrite)
	if err != nil {
		return nil, err
	}

	origMsg, err := s.repo.GetMessageByID(ctx, account.OrgID, messageID)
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

	outboundP, ok := p.(provider.OutboundEmailProvider)
	if !ok {
		return nil, errors.New("provider does not support reply drafting")
	}

	sanitizedComment := SanitizeHTML(req.Comment)
	if req.BodyHTML != "" {
		sanitizedComment = SanitizeHTML(req.BodyHTML)
	}

	replyDraft, err := outboundP.CreateReplyDraft(ctx, account, origMsg.ProviderMessageID, replyAll, sanitizedComment, accessToken)
	if err != nil {
		return nil, fmt.Errorf("failed to create reply draft on provider: %w", err)
	}

	replyDraft.AccountID = account.ID
	replyDraft.OrgID = account.OrgID
	replyDraft.ThreadID = origMsg.ThreadID
	replyDraft.InReplyTo = origMsg.InternetMessageID
	if origMsg.InternetMessageID != nil {
		refs := strings.TrimSpace(derefStr(origMsg.ReferencesHeader) + " " + *origMsg.InternetMessageID)
		replyDraft.ReferencesHeader = &refs
	}
	replyDraft.IsDraft = true

	// Link folder to local Drafts
	folders, _ := s.repo.ListFoldersByAccount(ctx, account.OrgID, account.ID)
	for _, f := range folders {
		if f.FolderType == domain.FolderTypeDrafts {
			replyDraft.FolderID = &f.ID
			break
		}
	}

	if err := s.repo.UpsertMessage(ctx, replyDraft); err != nil {
		return nil, fmt.Errorf("failed to persist local reply draft: %w", err)
	}

	return replyDraft, nil
}

// ForwardMessage creates a forward draft containing original thread context and attachments.
func (s *communicationsService) ForwardMessage(ctx context.Context, accountID int64, messageID int64, req domain.ForwardRequest) (*domain.EmailMessage, error) {
	account, err := s.AuthorizeAccountAccess(ctx, accountID, ActionWrite)
	if err != nil {
		return nil, err
	}

	if err := validateRecipients(req.ToRecipients, true); err != nil {
		return nil, err
	}

	origMsg, err := s.repo.GetMessageByID(ctx, account.OrgID, messageID)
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

	outboundP, ok := p.(provider.OutboundEmailProvider)
	if !ok {
		return nil, errors.New("provider does not support forward drafting")
	}

	sanitizedComment := SanitizeHTML(req.Comment)
	if req.BodyHTML != "" {
		sanitizedComment = SanitizeHTML(req.BodyHTML)
	}

	fwdDraft, err := outboundP.CreateForwardDraft(ctx, account, origMsg.ProviderMessageID, sanitizedComment, req.ToRecipients, accessToken)
	if err != nil {
		return nil, fmt.Errorf("failed to create forward draft on provider: %w", err)
	}

	fwdDraft.AccountID = account.ID
	fwdDraft.OrgID = account.OrgID
	fwdDraft.ThreadID = origMsg.ThreadID
	fwdDraft.IsDraft = true

	folders, _ := s.repo.ListFoldersByAccount(ctx, account.OrgID, account.ID)
	for _, f := range folders {
		if f.FolderType == domain.FolderTypeDrafts {
			fwdDraft.FolderID = &f.ID
			break
		}
	}

	if err := s.repo.UpsertMessage(ctx, fwdDraft); err != nil {
		return nil, fmt.Errorf("failed to persist local forward draft: %w", err)
	}

	return fwdDraft, nil
}

// GetOutboundOperation retrieves the status of an asynchronous outbound email operation.
func (s *communicationsService) GetOutboundOperation(ctx context.Context, accountID int64, idempotencyKey string) (*domain.EmailOutboundOperation, error) {
	account, err := s.AuthorizeAccountAccess(ctx, accountID, ActionRead)
	if err != nil {
		return nil, err
	}

	op, err := s.repo.GetOutboundOperation(ctx, account.OrgID, account.ID, idempotencyKey)
	if err != nil {
		return nil, err
	}
	if op == nil {
		return nil, errors.New("communications: outbound operation not found")
	}
	return op, nil
}

// DownloadAttachment retrieves and streams the binary content of an authorized attachment.
func (s *communicationsService) DownloadAttachment(ctx context.Context, accountID int64, attachmentID int64) (*domain.EmailAttachment, []byte, error) {
	account, err := s.AuthorizeAccountAccess(ctx, accountID, ActionRead)
	if err != nil {
		return nil, nil, err
	}

	att, err := s.repo.GetAttachmentByID(ctx, account.OrgID, attachmentID)
	if err != nil {
		return nil, nil, err
	}

	// Verify message belongs to the authorized account
	msg, err := s.repo.GetMessageByID(ctx, account.OrgID, att.MessageID)
	if err != nil || msg.AccountID != account.ID {
		return nil, nil, domain.ErrAttachmentNotFound
	}

	// Read from local storage if available with path traversal defense
	if att.StoragePath != "" {
		cleanPath := filepath.Clean(att.StoragePath)
		if !strings.Contains(cleanPath, "..") {
			if data, err := os.ReadFile(cleanPath); err == nil && len(data) > 0 {
				return att, data, nil
			}
		}
	}

	// Received files are not stored at sync: fetch this one from the mailbox now.
	// shortcut: fetched on every download; cache to storage if downloads get heavy.
	if att.ProviderAttachmentID == "" || msg.ProviderMessageID == "" {
		return nil, nil, domain.ErrAttachmentNotFound
	}
	p, err := s.providerRegistry.Get(account.Provider)
	if err != nil {
		return nil, nil, err
	}
	fetcher, ok := p.(provider.AttachmentContentProvider)
	if !ok {
		return nil, nil, domain.ErrAttachmentNotFound
	}
	accessToken, err := s.GetValidAccessToken(ctx, account)
	if err != nil {
		return nil, nil, err
	}
	data, err := fetcher.GetAttachmentContent(ctx, account, msg.ProviderMessageID, att.ProviderAttachmentID, accessToken)
	if err != nil {
		return nil, nil, err
	}
	return att, data, nil
}

// DownloadAttachmentStream retrieves an attachment file handle for high-efficiency streaming.
func (s *communicationsService) DownloadAttachmentStream(ctx context.Context, accountID int64, attachmentID int64) (*domain.EmailAttachment, io.ReadCloser, int64, error) {
	account, err := s.AuthorizeAccountAccess(ctx, accountID, ActionRead)
	if err != nil {
		return nil, nil, 0, err
	}

	att, err := s.repo.GetAttachmentByID(ctx, account.OrgID, attachmentID)
	if err != nil {
		return nil, nil, 0, err
	}

	// Verify message belongs to the authorized account
	msg, err := s.repo.GetMessageByID(ctx, account.OrgID, att.MessageID)
	if err != nil || msg.AccountID != account.ID {
		return nil, nil, 0, domain.ErrAttachmentNotFound
	}

	if att.StoragePath != "" {
		cleanPath := filepath.Clean(att.StoragePath)
		if !strings.Contains(cleanPath, "..") {
			file, err := os.Open(cleanPath)
			if err == nil {
				info, statErr := file.Stat()
				if statErr == nil {
					return att, file, info.Size(), nil
				}
				_ = file.Close()
			}
		}
	}

	return nil, nil, 0, domain.ErrAttachmentNotFound
}
