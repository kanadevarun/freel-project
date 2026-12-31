package graph

import (
	"context"
	"encoding/json"
	"errors"
	"fmt"
	"io"
	"net/http"
	"net/url"
	"strings"
	"time"

	"github.com/freel/backend/internal/communications/domain"
	"github.com/freel/backend/internal/communications/provider"
)

const ProviderNameOutlook = "OUTLOOK"

// MicrosoftGraphProvider implements provider.EmailProvider for Microsoft 365 / Exchange Online via Graph v1.0.
type MicrosoftGraphProvider struct {
	cfg         *Config
	client      *GraphClient
	httpClient  *http.Client
}

// NewMicrosoftGraphProvider creates a new provider instance.
func NewMicrosoftGraphProvider(cfg *Config, client *GraphClient) *MicrosoftGraphProvider {
	if cfg == nil {
		cfg = LoadConfigFromEnv()
	}
	if client == nil {
		client = NewGraphClient(cfg.GraphURL, nil)
	}

	return &MicrosoftGraphProvider{
		cfg:        cfg,
		client:     client,
		httpClient: &http.Client{Timeout: 30 * time.Second},
	}
}

// Name returns the provider identifier.
func (p *MicrosoftGraphProvider) Name() string {
	return ProviderNameOutlook
}

// GetAuthURL builds the OAuth 2.0 authorization URL with PKCE.
func (p *MicrosoftGraphProvider) GetAuthURL(state string, codeChallenge string) string {
	if !p.cfg.IsConfigured() {
		return ""
	}
	return p.cfg.BuildAuthURL(state, codeChallenge)
}

// TokenResponse represents the JSON payload from Microsoft Entra token endpoint.
type TokenResponse struct {
	TokenType    string `json:"token_type"`
	Scope        string `json:"scope"`
	ExpiresIn    int    `json:"expires_in"`
	AccessToken  string `json:"access_token"`
	RefreshToken string `json:"refresh_token"`
	Error        string `json:"error"`
	ErrorDesc    string `json:"error_description"`
}

// ExchangeCode executes the authorization code grant with PKCE (RFC 7636).
func (p *MicrosoftGraphProvider) ExchangeCode(ctx context.Context, code string, codeVerifier string) (*provider.TokenResult, error) {
	if !p.cfg.IsConfigured() {
		return nil, provider.ErrProviderNotConfigured
	}
	if strings.TrimSpace(code) == "" {
		return nil, errors.New("authorization code cannot be empty")
	}

	data := url.Values{}
	data.Set("client_id", p.cfg.ClientID)
	if p.cfg.ClientSecret != "" {
		data.Set("client_secret", p.cfg.ClientSecret)
	}
	data.Set("grant_type", "authorization_code")
	data.Set("code", code)
	data.Set("redirect_uri", p.cfg.RedirectURI)
	data.Set("code_verifier", codeVerifier)

	tokenResp, err := p.postTokenRequest(ctx, p.cfg.TokenEndpoint(), data)
	if err != nil {
		return nil, err
	}

	// Retrieve user profile to establish account identity
	profile, err := p.client.GetMe(ctx, tokenResp.AccessToken)
	if err != nil {
		return nil, fmt.Errorf("failed to retrieve microsoft user profile during oauth exchange: %w", err)
	}

	return &provider.TokenResult{
		AccessToken:  tokenResp.AccessToken,
		RefreshToken: tokenResp.RefreshToken,
		TokenType:    tokenResp.TokenType,
		ExpiresIn:    tokenResp.ExpiresIn,
		ExpiresAt:    time.Now().Add(time.Duration(tokenResp.ExpiresIn) * time.Second),
		Scopes:       strings.Fields(tokenResp.Scope),
		AccountEmail: profile.EffectiveEmail(),
		AccountName:  profile.DisplayName,
		ProviderID:   profile.ID,
	}, nil
}

// RefreshToken executes a refresh token grant against Microsoft Entra ID.
func (p *MicrosoftGraphProvider) RefreshToken(ctx context.Context, refreshToken string) (*provider.TokenResult, error) {
	if !p.cfg.IsConfigured() {
		return nil, provider.ErrProviderNotConfigured
	}
	if strings.TrimSpace(refreshToken) == "" {
		return nil, errors.New("refresh token cannot be empty")
	}

	data := url.Values{}
	data.Set("client_id", p.cfg.ClientID)
	if p.cfg.ClientSecret != "" {
		data.Set("client_secret", p.cfg.ClientSecret)
	}
	data.Set("grant_type", "refresh_token")
	data.Set("refresh_token", refreshToken)
	data.Set("scope", strings.Join(p.cfg.Scopes, " "))

	tokenResp, err := p.postTokenRequest(ctx, p.cfg.TokenEndpoint(), data)
	if err != nil {
		return nil, err
	}

	// Microsoft Entra ID returns a new refresh token (token rotation)
	newRefreshToken := tokenResp.RefreshToken
	if newRefreshToken == "" {
		newRefreshToken = refreshToken // Retain existing if not rotated
	}

	return &provider.TokenResult{
		AccessToken:  tokenResp.AccessToken,
		RefreshToken: newRefreshToken,
		TokenType:    tokenResp.TokenType,
		ExpiresIn:    tokenResp.ExpiresIn,
		ExpiresAt:    time.Now().Add(time.Duration(tokenResp.ExpiresIn) * time.Second),
		Scopes:       strings.Fields(tokenResp.Scope),
	}, nil
}

// postTokenRequest securely posts form data to the token endpoint and decodes the response.
func (p *MicrosoftGraphProvider) postTokenRequest(ctx context.Context, endpoint string, data url.Values) (*TokenResponse, error) {
	req, err := http.NewRequestWithContext(ctx, http.MethodPost, endpoint, strings.NewReader(data.Encode()))
	if err != nil {
		return nil, fmt.Errorf("failed to create token request: %w", err)
	}
	req.Header.Set("Content-Type", "application/x-www-form-urlencoded")
	req.Header.Set("Accept", "application/json")

	resp, err := p.httpClient.Do(req)
	if err != nil {
		return nil, fmt.Errorf("token endpoint request failed: %w", err)
	}
	defer resp.Body.Close()

	bodyBytes, err := io.ReadAll(io.LimitReader(resp.Body, 16384))
	if err != nil {
		return nil, fmt.Errorf("failed to read token endpoint response: %w", err)
	}

	var tokenResp TokenResponse
	if err := json.Unmarshal(bodyBytes, &tokenResp); err != nil {
		return nil, fmt.Errorf("failed to decode token response JSON: %w", err)
	}

	if resp.StatusCode != http.StatusOK {
		errMsg := tokenResp.ErrorDesc
		if errMsg == "" {
			errMsg = tokenResp.Error
		}
		if errMsg == "" {
			errMsg = fmt.Sprintf("HTTP %d", resp.StatusCode)
		}
		return nil, fmt.Errorf("microsoft oauth token error (%s): %s", tokenResp.Error, errMsg)
	}

	if tokenResp.AccessToken == "" {
		return nil, errors.New("token endpoint returned empty access token")
	}

	return &tokenResp, nil
}

// FetchFolders retrieves mailbox folders from Microsoft Graph and normalizes them into domain.EmailFolder.
func (p *MicrosoftGraphProvider) FetchFolders(ctx context.Context, account *domain.EmailAccount, accessToken string) ([]domain.EmailFolder, error) {
	if account == nil {
		return nil, errors.New("account cannot be nil")
	}

	graphFolders, err := p.client.GetMailFolders(ctx, accessToken)
	if err != nil {
		return nil, fmt.Errorf("failed to fetch folders from graph: %w", err)
	}

	folders := make([]domain.EmailFolder, len(graphFolders))
	now := time.Now()
	for i, gf := range graphFolders {
		folders[i] = domain.EmailFolder{
			AccountID:        account.ID,
			OrgID:            account.OrgID,
			ProviderFolderID: gf.ID,
			DisplayName:      gf.DisplayName,
			FolderType:       gf.NormalizeFolderType(),
			TotalItemCount:   gf.TotalItemCount,
			UnreadItemCount:  gf.UnreadItemCount,
			LastSyncedAt:     &now,
		}
	}

	return folders, nil
}

// FetchDeltaMessages executes an incremental delta sync query against a folder using Microsoft Graph delta tokens.
func (p *MicrosoftGraphProvider) FetchDeltaMessages(ctx context.Context, account *domain.EmailAccount, folderID string, cursor string, accessToken string) (*provider.DeltaBatch, error) {
	if account == nil {
		return nil, errors.New("account cannot be nil")
	}

	deltaResp, err := p.client.FetchDeltaPage(ctx, folderID, cursor, accessToken)
	if err != nil {
		if errors.Is(err, ErrGraphResyncRequired) {
			return &provider.DeltaBatch{
				ResyncNeeded: true,
			}, nil
		}
		return nil, err
	}

	batch := &provider.DeltaBatch{
		Messages:   make([]domain.EmailMessage, 0, len(deltaResp.Value)),
		DeletedIDs: make([]string, 0),
		MovedIDs:   make(map[string]string),
		NextLink:   deltaResp.NextLink,
		DeltaLink:  deltaResp.DeltaLink,
		HasMore:    deltaResp.NextLink != "",
	}

	for _, item := range deltaResp.Value {
		if item.Removed != nil {
			if item.Removed.Reason == "deleted" || item.Removed.Reason == "" {
				batch.DeletedIDs = append(batch.DeletedIDs, item.ID)
			} else if item.Removed.Reason == "changed" {
				if item.ParentFolderID != "" {
					batch.MovedIDs[item.ID] = item.ParentFolderID
				} else {
					batch.DeletedIDs = append(batch.DeletedIDs, item.ID)
				}
			}
			continue
		}

		// Added or updated message
		msg := p.mapGraphMessageToDomain(account, item.GraphMessage)
		if item.ParentFolderID != "" {
			batch.MovedIDs[item.ID] = item.ParentFolderID
		}
		batch.Messages = append(batch.Messages, msg)
	}

	return batch, nil
}

// CreateMailboxSubscription registers a change notification subscription with Microsoft Graph for the account mailbox.
func (p *MicrosoftGraphProvider) CreateMailboxSubscription(ctx context.Context, account *domain.EmailAccount, folderID string, notificationURL string, clientState string, expiration time.Time, accessToken string) (*provider.SubscriptionResult, error) {
	if account == nil {
		return nil, errors.New("account cannot be nil")
	}

	resource := "me/messages"
	if folderID != "" && folderID != "all" {
		resource = fmt.Sprintf("me/mailFolders('%s')/messages", folderID)
	}
	changeType := "created,updated,deleted"

	sub, err := p.client.CreateSubscription(ctx, resource, changeType, notificationURL, clientState, expiration, accessToken)
	if err != nil {
		return nil, err
	}

	exp, _ := time.Parse(time.RFC3339Nano, sub.ExpirationDateTime)
	if exp.IsZero() {
		exp, _ = time.Parse(time.RFC3339, sub.ExpirationDateTime)
	}

	return &provider.SubscriptionResult{
		SubscriptionID: sub.ID,
		Resource:       sub.Resource,
		Expiration:     exp,
		ClientState:    sub.ClientState,
	}, nil
}

// RenewMailboxSubscription extends the expiration time of an existing Microsoft Graph subscription.
func (p *MicrosoftGraphProvider) RenewMailboxSubscription(ctx context.Context, subscriptionID string, newExpiration time.Time, accessToken string) (*provider.SubscriptionResult, error) {
	sub, err := p.client.RenewSubscription(ctx, subscriptionID, newExpiration, accessToken)
	if err != nil {
		return nil, err
	}

	exp, _ := time.Parse(time.RFC3339Nano, sub.ExpirationDateTime)
	if exp.IsZero() {
		exp, _ = time.Parse(time.RFC3339, sub.ExpirationDateTime)
	}

	return &provider.SubscriptionResult{
		SubscriptionID: sub.ID,
		Resource:       sub.Resource,
		Expiration:     exp,
		ClientState:    sub.ClientState,
	}, nil
}

// DeleteMailboxSubscription removes an existing Microsoft Graph subscription.
func (p *MicrosoftGraphProvider) DeleteMailboxSubscription(ctx context.Context, subscriptionID string, accessToken string) error {
	return p.client.DeleteSubscription(ctx, subscriptionID, accessToken)
}

// -----------------------------------------------------------------------------
// Outbound Email & Drafts Operations (Task 6)
// -----------------------------------------------------------------------------

func (p *MicrosoftGraphProvider) mapDomainRecipientsToGraph(pairs []domain.EmailAddressPair) []map[string]interface{} {
	recipients := make([]map[string]interface{}, len(pairs))
	for i, r := range pairs {
		recipients[i] = map[string]interface{}{
			"emailAddress": map[string]string{
				"name":    r.Name,
				"address": r.Email,
			},
		}
	}
	return recipients
}

func (p *MicrosoftGraphProvider) buildGraphMessagePayload(input provider.OutboundMessageInput) map[string]interface{} {
	payload := map[string]interface{}{
		"subject":      input.Subject,
		"toRecipients": p.mapDomainRecipientsToGraph(input.ToRecipients),
	}

	if len(input.CCRecipients) > 0 {
		payload["ccRecipients"] = p.mapDomainRecipientsToGraph(input.CCRecipients)
	}
	if len(input.BCCRecipients) > 0 {
		payload["bccRecipients"] = p.mapDomainRecipientsToGraph(input.BCCRecipients)
	}

	if input.BodyHTML != "" {
		payload["body"] = map[string]string{
			"contentType": "HTML",
			"content":     input.BodyHTML,
		}
	} else {
		payload["body"] = map[string]string{
			"contentType": "Text",
			"content":     input.BodyText,
		}
	}

	if len(input.Attachments) > 0 {
		atts := make([]map[string]interface{}, len(input.Attachments))
		for i, a := range input.Attachments {
			item := map[string]interface{}{
				"@odata.type":  "#microsoft.graph.fileAttachment",
				"name":         domain.SanitizeFilename(a.FileName),
				"contentType":  a.ContentType,
				"contentBytes": a.ContentBase64,
				"isInline":     a.IsInline,
			}
			if a.ContentID != nil && *a.ContentID != "" {
				item["contentId"] = *a.ContentID
			}
			atts[i] = item
		}
		payload["attachments"] = atts
	}

	return payload
}

// SendEmail transmits a new message directly via Microsoft Graph POST /me/sendMail.
func (p *MicrosoftGraphProvider) SendEmail(ctx context.Context, account *domain.EmailAccount, input provider.OutboundMessageInput, accessToken string) (*domain.EmailMessage, error) {
	if account == nil {
		return nil, errors.New("account cannot be nil")
	}

	payload := p.buildGraphMessagePayload(input)
	if err := p.client.SendMail(ctx, payload, true, accessToken); err != nil {
		return nil, fmt.Errorf("graph sendMail failed: %w", err)
	}

	now := time.Now()
	msg := &domain.EmailMessage{
		AccountID:     account.ID,
		OrgID:         account.OrgID,
		SenderName:    account.DisplayName,
		SenderEmail:   account.EmailAddress,
		Recipients:    input.ToRecipients,
		CCRecipients:  input.CCRecipients,
		BCCRecipients: input.BCCRecipients,
		Subject:       input.Subject,
		BodyHTML:      &input.BodyHTML,
		BodyText:      &input.BodyText,
		IsRead:        true,
		IsDraft:       false,
		SentAt:        &now,
		ReceivedAt:    now,
	}
	return msg, nil
}

// CreateDraft creates a provider draft in the user's Drafts folder.
func (p *MicrosoftGraphProvider) CreateDraft(ctx context.Context, account *domain.EmailAccount, input provider.OutboundMessageInput, accessToken string) (*domain.EmailMessage, error) {
	if account == nil {
		return nil, errors.New("account cannot be nil")
	}

	payload := p.buildGraphMessagePayload(input)
	draft, err := p.client.CreateDraft(ctx, payload, accessToken)
	if err != nil {
		return nil, fmt.Errorf("graph create draft failed: %w", err)
	}

	domainMsg := p.mapGraphMessageToDomain(account, *draft)
	domainMsg.IsDraft = true
	return &domainMsg, nil
}

// UpdateDraft modifies an existing draft on Microsoft Graph.
func (p *MicrosoftGraphProvider) UpdateDraft(ctx context.Context, account *domain.EmailAccount, providerDraftID string, input provider.OutboundMessageInput, accessToken string) (*domain.EmailMessage, error) {
	if account == nil {
		return nil, errors.New("account cannot be nil")
	}

	payload := p.buildGraphMessagePayload(input)
	updated, err := p.client.UpdateDraft(ctx, providerDraftID, payload, accessToken)
	if err != nil {
		return nil, fmt.Errorf("graph update draft failed: %w", err)
	}

	domainMsg := p.mapGraphMessageToDomain(account, *updated)
	domainMsg.IsDraft = true
	return &domainMsg, nil
}

// SendDraft sends an existing draft via POST /me/messages/{id}/send.
func (p *MicrosoftGraphProvider) SendDraft(ctx context.Context, account *domain.EmailAccount, providerDraftID string, accessToken string) error {
	return p.client.SendDraft(ctx, providerDraftID, accessToken)
}

// DeleteDraft deletes a draft from Microsoft Graph.
func (p *MicrosoftGraphProvider) DeleteDraft(ctx context.Context, account *domain.EmailAccount, providerDraftID string, accessToken string) error {
	return p.client.DeleteMessage(ctx, providerDraftID, accessToken)
}

// AddAttachmentToDraft uploads an attachment to an existing draft.
func (p *MicrosoftGraphProvider) AddAttachmentToDraft(ctx context.Context, account *domain.EmailAccount, providerDraftID string, att domain.AttachmentInput, accessToken string) (*domain.EmailAttachment, error) {
	graphAttInput := GraphAttachmentInput{
		Name:         domain.SanitizeFilename(att.FileName),
		ContentType:  att.ContentType,
		ContentBytes: att.ContentBase64,
		IsInline:     att.IsInline,
	}
	if att.ContentID != nil {
		graphAttInput.ContentID = *att.ContentID
	}

	created, err := p.client.AddAttachment(ctx, providerDraftID, graphAttInput, accessToken)
	if err != nil {
		return nil, fmt.Errorf("graph add attachment failed: %w", err)
	}

	return &domain.EmailAttachment{
		OrgID:                account.OrgID,
		ProviderAttachmentID: created.ID,
		FileName:             created.Name,
		ContentType:          created.ContentType,
		SizeBytes:            created.Size,
		IsInline:             created.IsInline,
	}, nil
}

// DeleteAttachmentFromDraft removes an attachment from a draft.
func (p *MicrosoftGraphProvider) DeleteAttachmentFromDraft(ctx context.Context, account *domain.EmailAccount, providerDraftID string, providerAttachmentID string, accessToken string) error {
	return p.client.DeleteAttachment(ctx, providerDraftID, providerAttachmentID, accessToken)
}

// CreateReplyDraft creates a draft reply or reply-all referencing the original message.
func (p *MicrosoftGraphProvider) CreateReplyDraft(ctx context.Context, account *domain.EmailAccount, originalProviderMsgID string, replyAll bool, comment string, accessToken string) (*domain.EmailMessage, error) {
	replyDraft, err := p.client.CreateReply(ctx, originalProviderMsgID, replyAll, comment, accessToken)
	if err != nil {
		return nil, fmt.Errorf("graph create reply draft failed: %w", err)
	}

	domainMsg := p.mapGraphMessageToDomain(account, *replyDraft)
	domainMsg.IsDraft = true
	return &domainMsg, nil
}

// CreateForwardDraft creates a forward draft message with attachments and quoted thread.
func (p *MicrosoftGraphProvider) CreateForwardDraft(ctx context.Context, account *domain.EmailAccount, originalProviderMsgID string, comment string, toRecipients []domain.EmailAddressPair, accessToken string) (*domain.EmailMessage, error) {
	var graphRecipients []GraphRecipient
	for _, r := range toRecipients {
		graphRecipients = append(graphRecipients, GraphRecipient{
			EmailAddress: struct {
				Name    string `json:"name"`
				Address string `json:"address"`
			}{
				Name:    r.Name,
				Address: r.Email,
			},
		})
	}

	fwdDraft, err := p.client.CreateForward(ctx, originalProviderMsgID, comment, graphRecipients, accessToken)
	if err != nil {
		return nil, fmt.Errorf("graph create forward draft failed: %w", err)
	}

	domainMsg := p.mapGraphMessageToDomain(account, *fwdDraft)
	domainMsg.IsDraft = true
	return &domainMsg, nil
}

// FetchMessages retrieves paginated messages from a folder and maps them to domain.EmailMessage.
func (p *MicrosoftGraphProvider) FetchMessages(ctx context.Context, account *domain.EmailAccount, folderID string, top int, skipToken string, accessToken string) ([]domain.EmailMessage, string, error) {
	if account == nil {
		return nil, "", errors.New("account cannot be nil")
	}

	graphMsgs, nextSkipToken, err := p.client.GetMessages(ctx, folderID, top, skipToken, accessToken)
	if err != nil {
		return nil, "", err
	}

	domainMsgs := make([]domain.EmailMessage, len(graphMsgs))
	for i, gm := range graphMsgs {
		domainMsgs[i] = p.mapGraphMessageToDomain(account, gm)
	}

	return domainMsgs, nextSkipToken, nil
}

// FetchMessageDetail retrieves complete message details including body and attachments.
func (p *MicrosoftGraphProvider) FetchMessageDetail(ctx context.Context, account *domain.EmailAccount, messageID string, accessToken string) (*domain.EmailMessage, error) {
	if account == nil {
		return nil, errors.New("account cannot be nil")
	}

	gm, err := p.client.GetMessageDetail(ctx, messageID, accessToken)
	if err != nil {
		return nil, err
	}

	msg := p.mapGraphMessageToDomain(account, *gm)

	// Fetch attachments if present
	if gm.HasAttachments {
		atts, err := p.client.GetMessageAttachments(ctx, messageID, accessToken)
		if err == nil && len(atts) > 0 {
			msg.Attachments = make([]domain.EmailAttachment, len(atts))
			for i, a := range atts {
				msg.Attachments[i] = domain.EmailAttachment{
					OrgID:                account.OrgID,
					ProviderAttachmentID: a.ID,
					FileName:             a.Name,
					ContentType:          a.ContentType,
					SizeBytes:            a.Size,
					IsInline:             a.IsInline,
				}
				if a.ContentID != "" {
					cid := a.ContentID
					msg.Attachments[i].ContentID = &cid
				}
			}
		}
	}

	return &msg, nil
}

// mapGraphMessageToDomain converts a GraphMessage to domain.EmailMessage.
func (p *MicrosoftGraphProvider) mapGraphMessageToDomain(account *domain.EmailAccount, gm GraphMessage) domain.EmailMessage {
	toRecipients := make([]domain.EmailAddressPair, len(gm.ToRecipients))
	for i, r := range gm.ToRecipients {
		toRecipients[i] = domain.EmailAddressPair{
			Name:  r.EmailAddress.Name,
			Email: r.EmailAddress.Address,
		}
	}

	ccRecipients := make([]domain.EmailAddressPair, len(gm.CCRecipients))
	for i, r := range gm.CCRecipients {
		ccRecipients[i] = domain.EmailAddressPair{
			Name:  r.EmailAddress.Name,
			Email: r.EmailAddress.Address,
		}
	}

	receivedAt, _ := time.Parse(time.RFC3339, gm.ReceivedDateTime)
	if receivedAt.IsZero() {
		receivedAt = time.Now()
	}

	var sentAt *time.Time
	if t, err := time.Parse(time.RFC3339, gm.SentDateTime); err == nil {
		sentAt = &t
	}

	var bodyHTML *string
	var bodyText *string
	if strings.EqualFold(gm.Body.ContentType, "html") {
		bodyHTML = &gm.Body.Content
	} else if gm.Body.Content != "" {
		bodyText = &gm.Body.Content
	}

	var internetMsgID *string
	if gm.InternetMessageID != "" {
		internetMsgID = &gm.InternetMessageID
	}

	return domain.EmailMessage{
		AccountID:         account.ID,
		OrgID:             account.OrgID,
		ProviderMessageID: gm.ID,
		ProviderThreadID:  gm.ConversationID,
		InternetMessageID: internetMsgID,
		SenderName:        gm.From.EmailAddress.Name,
		SenderEmail:       gm.From.EmailAddress.Address,
		Recipients:        toRecipients,
		CCRecipients:      ccRecipients,
		Subject:           gm.Subject,
		BodySnippet:       gm.BodyPreview,
		BodyHTML:          bodyHTML,
		BodyText:          bodyText,
		HasAttachments:    gm.HasAttachments,
		IsRead:            gm.IsRead,
		IsDraft:           gm.IsDraft,
		ReceivedAt:        receivedAt,
		SentAt:            sentAt,
	}
}


// GetAttachmentContent downloads a received file from Outlook.
func (p *MicrosoftGraphProvider) GetAttachmentContent(ctx context.Context, account *domain.EmailAccount, providerMessageID, providerAttachmentID, accessToken string) ([]byte, error) {
	return p.client.GetAttachmentContent(ctx, providerMessageID, providerAttachmentID, accessToken)
}
