package provider

import (
	"context"
	"errors"
	"sync"
	"time"

	"github.com/freel/backend/internal/communications/domain"
)

var (
	ErrProviderNotConfigured = errors.New("communications provider: provider not configured")
	ErrProviderNotFound      = errors.New("communications provider: provider not registered")
)

// TokenResult holds the tokens returned from OAuth code exchange or token refresh.
type TokenResult struct {
	AccessToken  string    `json:"access_token"`
	RefreshToken string    `json:"refresh_token"`
	TokenType    string    `json:"token_type"`
	ExpiresIn    int       `json:"expires_in"`
	ExpiresAt    time.Time `json:"expires_at"`
	Scopes       []string  `json:"scopes"`
	AccountEmail string    `json:"account_email"`
	AccountName  string    `json:"account_name"`
	ProviderID   string    `json:"provider_id"`
}

// DeltaBatch represents an incremental batch of messages retrieved via delta sync.
type DeltaBatch struct {
	Messages     []domain.EmailMessage `json:"messages"`
	DeletedIDs   []string              `json:"deleted_ids,omitempty"` // Provider message IDs marked for removal
	MovedIDs     map[string]string     `json:"moved_ids,omitempty"`   // Provider message ID -> new Provider folder ID
	DeltaLink    string                `json:"delta_link"`
	NextLink     string                `json:"next_link"`
	HasMore      bool                  `json:"has_more"`
	ResyncNeeded bool                  `json:"resync_needed"` // Set when HTTP 410 Gone / resyncRequired
}

// SubscriptionResult holds metadata returned from registering or renewing a webhook subscription.
type SubscriptionResult struct {
	SubscriptionID string    `json:"subscription_id"`
	Resource       string    `json:"resource"`
	Expiration     time.Time `json:"expiration"`
	ClientState    string    `json:"client_state"`
}

// EmailProvider defines the abstract contract required for any mailbox provider (Outlook, Gmail, IMAP).
type EmailProvider interface {
	// Name returns the provider identifier (e.g. "OUTLOOK", "GMAIL").
	Name() string

	// GetAuthURL generates the OAuth authorization URL with PKCE parameters.
	GetAuthURL(state string, codeChallenge string) string

	// ExchangeCode exchanges an authorization code for access and refresh tokens.
	ExchangeCode(ctx context.Context, code string, codeVerifier string) (*TokenResult, error)

	// RefreshToken exchanges an existing refresh token for a fresh access token.
	RefreshToken(ctx context.Context, refreshToken string) (*TokenResult, error)

	// FetchFolders queries the provider for mailbox folders.
	FetchFolders(ctx context.Context, account *domain.EmailAccount, accessToken string) ([]domain.EmailFolder, error)

	// FetchDeltaMessages executes an incremental sync against a folder using a cursor (delta link).
	FetchDeltaMessages(ctx context.Context, account *domain.EmailAccount, folderID string, cursor string, accessToken string) (*DeltaBatch, error)
}

// WebhookCapableProvider is an optional extension for providers supporting push notifications / webhooks.
type WebhookCapableProvider interface {
	EmailProvider
	CreateMailboxSubscription(ctx context.Context, account *domain.EmailAccount, folderID string, notificationURL string, clientState string, expiration time.Time, accessToken string) (*SubscriptionResult, error)
	RenewMailboxSubscription(ctx context.Context, subscriptionID string, newExpiration time.Time, accessToken string) (*SubscriptionResult, error)
	DeleteMailboxSubscription(ctx context.Context, subscriptionID string, accessToken string) error
}

// OutboundMessageInput represents message payload for outbound sending or drafting.
type OutboundMessageInput struct {
	Subject       string
	BodyHTML      string
	BodyText      string
	ToRecipients  []domain.EmailAddressPair
	CCRecipients  []domain.EmailAddressPair
	BCCRecipients []domain.EmailAddressPair
	Attachments   []domain.AttachmentInput
	// Set on replies so the email lands in the customer's original conversation.
	InReplyTo        string // Message-ID of the email being answered
	References       string // its References header plus its Message-ID
	ProviderThreadID string // Gmail thread id; Outlook threads through createReply
}

// AttachmentContentProvider downloads a received attachment's file on demand.
// Files are not stored at sync; they are fetched from the mailbox when someone opens them.
type AttachmentContentProvider interface {
	GetAttachmentContent(ctx context.Context, account *domain.EmailAccount, providerMessageID, providerAttachmentID, accessToken string) ([]byte, error)
}

// OutboundEmailProvider defines capabilities for drafts, outbound sending, replies, and forwards.
type OutboundEmailProvider interface {
	EmailProvider
	SendEmail(ctx context.Context, account *domain.EmailAccount, input OutboundMessageInput, accessToken string) (*domain.EmailMessage, error)
	CreateDraft(ctx context.Context, account *domain.EmailAccount, input OutboundMessageInput, accessToken string) (*domain.EmailMessage, error)
	UpdateDraft(ctx context.Context, account *domain.EmailAccount, providerDraftID string, input OutboundMessageInput, accessToken string) (*domain.EmailMessage, error)
	SendDraft(ctx context.Context, account *domain.EmailAccount, providerDraftID string, accessToken string) error
	DeleteDraft(ctx context.Context, account *domain.EmailAccount, providerDraftID string, accessToken string) error
	AddAttachmentToDraft(ctx context.Context, account *domain.EmailAccount, providerDraftID string, att domain.AttachmentInput, accessToken string) (*domain.EmailAttachment, error)
	DeleteAttachmentFromDraft(ctx context.Context, account *domain.EmailAccount, providerDraftID string, providerAttachmentID string, accessToken string) error
	CreateReplyDraft(ctx context.Context, account *domain.EmailAccount, originalProviderMsgID string, replyAll bool, comment string, accessToken string) (*domain.EmailMessage, error)
	CreateForwardDraft(ctx context.Context, account *domain.EmailAccount, originalProviderMsgID string, comment string, toRecipients []domain.EmailAddressPair, accessToken string) (*domain.EmailMessage, error)
}

// Registry manages registered email providers.
type Registry struct {
	mu        sync.RWMutex
	providers map[string]EmailProvider
}

// NewRegistry instantiates a new EmailProvider registry.
func NewRegistry() *Registry {
	return &Registry{
		providers: make(map[string]EmailProvider),
	}
}

// Register adds an EmailProvider to the registry.
func (r *Registry) Register(p EmailProvider) {
	r.mu.Lock()
	defer r.mu.Unlock()
	r.providers[p.Name()] = p
}

// Get retrieves an EmailProvider by provider name.
func (r *Registry) Get(name string) (EmailProvider, error) {
	r.mu.RLock()
	defer r.mu.RUnlock()
	p, ok := r.providers[name]
	if !ok {
		return nil, ErrProviderNotFound
	}
	return p, nil
}

