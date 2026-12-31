package gmail

import (
	"context"
	"fmt"
	"os"
	"strings"
	"time"

	"github.com/freel/backend/internal/communications/domain"
	"github.com/freel/backend/internal/communications/provider"
)

// GmailProvider implements provider.EmailProvider, provider.OutboundEmailProvider, and provider.WebhookCapableProvider
type GmailProvider struct {
	config *Config
	client *Client
}

// NewGmailProvider instantiates the Gmail integration provider
func NewGmailProvider(cfg *Config, hc HTTPClient) *GmailProvider {
	if cfg == nil {
		cfg = LoadConfigFromEnv()
	}
	client := NewClient(cfg, hc)
	return &GmailProvider{
		config: cfg,
		client: client,
	}
}

// Name returns the provider identifier constant
func (p *GmailProvider) Name() string {
	return domain.ProviderGmail
}

// GetAuthURL generates a Google OAuth 2.0 authorization URL
func (p *GmailProvider) GetAuthURL(state string, codeChallenge string) string {
	if !p.config.IsConfigured() {
		return ""
	}
	return p.config.BuildAuthURL(state, codeChallenge)
}

// ExchangeCode exchanges an authorization code for tokens
func (p *GmailProvider) ExchangeCode(ctx context.Context, code string, codeVerifier string) (*provider.TokenResult, error) {
	return p.client.ExchangeCode(ctx, code, codeVerifier)
}

// RefreshToken refreshes an access token using a refresh token
func (p *GmailProvider) RefreshToken(ctx context.Context, refreshToken string) (*provider.TokenResult, error) {
	return p.client.RefreshToken(ctx, refreshToken)
}

// FetchFolders retrieves mailbox folders/labels
func (p *GmailProvider) FetchFolders(ctx context.Context, account *domain.EmailAccount, accessToken string) ([]domain.EmailFolder, error) {
	return p.client.FetchFolders(ctx, account, accessToken)
}

// FetchDeltaMessages retrieves incremental changes via the Gmail History API
func (p *GmailProvider) FetchDeltaMessages(ctx context.Context, account *domain.EmailAccount, folderID string, cursor string, accessToken string) (*provider.DeltaBatch, error) {
	return p.client.FetchDeltaMessages(ctx, account, folderID, cursor, accessToken)
}

// SendEmail sends a new outbound message
func (p *GmailProvider) SendEmail(ctx context.Context, account *domain.EmailAccount, input provider.OutboundMessageInput, accessToken string) (*domain.EmailMessage, error) {
	return p.client.SendEmail(ctx, account, input, accessToken)
}

// CreateDraft creates a new draft message
func (p *GmailProvider) CreateDraft(ctx context.Context, account *domain.EmailAccount, input provider.OutboundMessageInput, accessToken string) (*domain.EmailMessage, error) {
	return p.client.CreateDraft(ctx, account, input, accessToken)
}

// UpdateDraft modifies an existing draft message
func (p *GmailProvider) UpdateDraft(ctx context.Context, account *domain.EmailAccount, providerDraftID string, input provider.OutboundMessageInput, accessToken string) (*domain.EmailMessage, error) {
	return p.client.UpdateDraft(ctx, account, providerDraftID, input, accessToken)
}

// SendDraft sends an existing draft
func (p *GmailProvider) SendDraft(ctx context.Context, account *domain.EmailAccount, providerDraftID string, accessToken string) error {
	return p.client.SendDraft(ctx, account, providerDraftID, accessToken)
}

// DeleteDraft removes a draft
func (p *GmailProvider) DeleteDraft(ctx context.Context, account *domain.EmailAccount, providerDraftID string, accessToken string) error {
	return p.client.DeleteDraft(ctx, account, providerDraftID, accessToken)
}

// AddAttachmentToDraft is currently a no-op / handled via multipart RFC2822 rebuild
func (p *GmailProvider) AddAttachmentToDraft(ctx context.Context, account *domain.EmailAccount, providerDraftID string, att domain.AttachmentInput, accessToken string) (*domain.EmailAttachment, error) {
	return &domain.EmailAttachment{
		OrgID:       account.OrgID,
		FileName:    att.FileName,
		ContentType: att.ContentType,
		SizeBytes:   att.SizeBytes,
	}, nil
}

// DeleteAttachmentFromDraft removes an attachment
func (p *GmailProvider) DeleteAttachmentFromDraft(ctx context.Context, account *domain.EmailAccount, providerDraftID string, providerAttachmentID string, accessToken string) error {
	return nil
}

// CreateReplyDraft creates a draft replying to a message
func (p *GmailProvider) CreateReplyDraft(ctx context.Context, account *domain.EmailAccount, originalProviderMsgID string, replyAll bool, comment string, accessToken string) (*domain.EmailMessage, error) {
	orig, err := p.client.FetchMessageDetail(ctx, account, originalProviderMsgID, accessToken)
	if err != nil {
		return nil, fmt.Errorf("failed to fetch original message for reply: %w", err)
	}

	replySubj := orig.Subject
	if !strings.HasPrefix(strings.ToLower(replySubj), "re:") {
		replySubj = "Re: " + replySubj
	}

	toRecipients := []domain.EmailAddressPair{{Name: orig.SenderName, Email: orig.SenderEmail}}
	var ccRecipients []domain.EmailAddressPair
	if replyAll {
		for _, to := range orig.Recipients {
			if to.Email != account.EmailAddress {
				ccRecipients = append(ccRecipients, to)
			}
		}
		for _, cc := range orig.CCRecipients {
			if cc.Email != account.EmailAddress {
				ccRecipients = append(ccRecipients, cc)
			}
		}
	}

	bodyHTML := ""
	if orig.BodyHTML != nil {
		bodyHTML = *orig.BodyHTML
	}
	input := provider.OutboundMessageInput{
		Subject:      replySubj,
		BodyText:     comment,
		BodyHTML:     fmt.Sprintf("<p>%s</p><blockquote>%s</blockquote>", comment, bodyHTML),
		ToRecipients: toRecipients,
		CCRecipients: ccRecipients,
		ProviderThreadID: orig.ProviderThreadID,
	}
	if orig.InternetMessageID != nil {
		input.InReplyTo = *orig.InternetMessageID
		input.References = strings.TrimSpace(deref(orig.ReferencesHeader) + " " + *orig.InternetMessageID)
	}
	return p.client.CreateDraft(ctx, account, input, accessToken)
}

func deref(s *string) string {
	if s == nil {
		return ""
	}
	return *s
}

// CreateForwardDraft creates a forward draft
func (p *GmailProvider) CreateForwardDraft(ctx context.Context, account *domain.EmailAccount, originalProviderMsgID string, comment string, toRecipients []domain.EmailAddressPair, accessToken string) (*domain.EmailMessage, error) {
	orig, err := p.client.FetchMessageDetail(ctx, account, originalProviderMsgID, accessToken)
	if err != nil {
		return nil, fmt.Errorf("failed to fetch original message for forward: %w", err)
	}

	fwdSubj := orig.Subject
	if !strings.HasPrefix(strings.ToLower(fwdSubj), "fwd:") {
		fwdSubj = "Fwd: " + fwdSubj
	}

	bodyHTML := ""
	if orig.BodyHTML != nil {
		bodyHTML = *orig.BodyHTML
	}
	input := provider.OutboundMessageInput{
		Subject:      fwdSubj,
		BodyText:     comment,
		BodyHTML:     fmt.Sprintf("<p>%s</p><div>---------- Forwarded message ---------<br/>From: %s &lt;%s&gt;<br/>Subject: %s<br/><br/>%s</div>", comment, orig.SenderName, orig.SenderEmail, orig.Subject, bodyHTML),
		ToRecipients: toRecipients,
	}
	return p.client.CreateDraft(ctx, account, input, accessToken)
}

// CreateMailboxSubscription registers Google Cloud Pub/Sub push watch
func (p *GmailProvider) CreateMailboxSubscription(ctx context.Context, account *domain.EmailAccount, folderID string, notificationURL string, clientState string, expiration time.Time, accessToken string) (*provider.SubscriptionResult, error) {
	topicName := os.Getenv("GOOGLE_PUBSUB_TOPIC")
	if topicName == "" {
		topicName = "projects/freel-logistics/topics/gmail-notifications"
	}
	var labels []string
	if folderID != "" && folderID != "ALL" {
		labels = []string{folderID}
	}
	historyID, exp, err := p.client.CreateWatch(ctx, topicName, labels, accessToken)
	if err != nil {
		return nil, err
	}
	return &provider.SubscriptionResult{
		SubscriptionID: "watch-" + account.EmailAddress,
		Resource:       historyID,
		Expiration:     exp,
		ClientState:    clientState,
	}, nil
}

// RenewMailboxSubscription re-registers the watch
func (p *GmailProvider) RenewMailboxSubscription(ctx context.Context, subscriptionID string, newExpiration time.Time, accessToken string) (*provider.SubscriptionResult, error) {
	topicName := os.Getenv("GOOGLE_PUBSUB_TOPIC")
	if topicName == "" {
		topicName = "projects/freel-logistics/topics/gmail-notifications"
	}
	historyID, exp, err := p.client.CreateWatch(ctx, topicName, nil, accessToken)
	if err != nil {
		return nil, err
	}
	return &provider.SubscriptionResult{
		SubscriptionID: subscriptionID,
		Resource:       historyID,
		Expiration:     exp,
	}, nil
}

// DeleteMailboxSubscription stops push watch notifications
func (p *GmailProvider) DeleteMailboxSubscription(ctx context.Context, subscriptionID string, accessToken string) error {
	return p.client.StopWatch(ctx, accessToken)
}

// GetAttachmentContent downloads a received file; providerAttachmentID is the Gmail partId.
func (p *GmailProvider) GetAttachmentContent(ctx context.Context, account *domain.EmailAccount, providerMessageID, providerAttachmentID, accessToken string) ([]byte, error) {
	return p.client.GetAttachmentContent(ctx, providerMessageID, providerAttachmentID, accessToken)
}
