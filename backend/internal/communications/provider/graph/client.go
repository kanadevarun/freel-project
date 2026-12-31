package graph

import (
	"context"
	"encoding/json"
	"errors"
	"fmt"
	"io"
	"math/rand"
	"net/http"
	"net/url"
	"strconv"
	"strings"
	"time"

	"github.com/freel/backend/internal/communications/domain"
)

// Standard Graph header and constants
const (
	HeaderPrefer            = "Prefer"
	HeaderImmutableID       = "IdType=\"ImmutableId\""
	HeaderAuthorization     = "Authorization"
	HeaderRetryAfter        = "Retry-After"
	MaxDefaultRetries       = 3
	DefaultBackoff          = 500 * time.Millisecond
	DefaultClientTimeout    = 30 * time.Second
)

var (
	ErrGraphUnauthorized   = errors.New("microsoft graph: unauthorized or token expired (401)")
	ErrGraphForbidden      = errors.New("microsoft graph: access forbidden (403)")
	ErrGraphNotFound       = errors.New("microsoft graph: resource not found (404)")
	ErrGraphThrottled      = errors.New("microsoft graph: rate limit exceeded (429)")
	ErrGraphServerError    = errors.New("microsoft graph: remote server error")
	ErrGraphResyncRequired = errors.New("microsoft graph: delta token expired or invalid, full resync required (410)")
)

// GraphClient executes context-aware, resilient requests against Microsoft Graph v1.0.
type GraphClient struct {
	baseURL     string
	httpClient  *http.Client
	maxRetries  int
	baseBackoff time.Duration
}

// NewGraphClient instantiates a new client configured for Microsoft Graph.
func NewGraphClient(baseURL string, customHTTP *http.Client) *GraphClient {
	if baseURL == "" {
		baseURL = DefaultGraphURL
	}
	baseURL = strings.TrimRight(baseURL, "/")

	if customHTTP == nil {
		customHTTP = &http.Client{
			Timeout: DefaultClientTimeout,
		}
	}

	return &GraphClient{
		baseURL:     baseURL,
		httpClient:  customHTTP,
		maxRetries:  MaxDefaultRetries,
		baseBackoff: DefaultBackoff,
	}
}

// GraphProfile represents the Microsoft user profile from GET /v1.0/me.
type GraphProfile struct {
	ID                string `json:"id"`
	DisplayName       string `json:"displayName"`
	Mail              string `json:"mail"`
	UserPrincipalName string `json:"userPrincipalName"`
}

// EffectiveEmail returns the primary email address, falling back to UserPrincipalName.
func (p *GraphProfile) EffectiveEmail() string {
	if strings.TrimSpace(p.Mail) != "" {
		return strings.ToLower(strings.TrimSpace(p.Mail))
	}
	return strings.ToLower(strings.TrimSpace(p.UserPrincipalName))
}

// GraphFolder represents a mailbox folder from GET /v1.0/me/mailFolders.
type GraphFolder struct {
	ID               string `json:"id"`
	DisplayName      string `json:"displayName"`
	ParentFolderID   string `json:"parentFolderId"`
	ChildFolderCount int    `json:"childFolderCount"`
	UnreadItemCount  int    `json:"unreadItemCount"`
	TotalItemCount   int    `json:"totalItemCount"`
	WellKnownName    string `json:"wellKnownName"`
}

// NormalizeFolderType maps Microsoft Graph wellKnownName or displayName to domain FolderType.
func (f *GraphFolder) NormalizeFolderType() string {
	switch strings.ToLower(strings.TrimSpace(f.WellKnownName)) {
	case "inbox":
		return domain.FolderTypeInbox
	case "sentitems":
		return domain.FolderTypeSent
	case "drafts":
		return domain.FolderTypeDrafts
	case "archive":
		return domain.FolderTypeArchive
	case "deleteditems":
		return domain.FolderTypeTrash
	}

	// Fallback check on DisplayName
	switch strings.ToLower(strings.TrimSpace(f.DisplayName)) {
	case "inbox":
		return domain.FolderTypeInbox
	case "sent items", "sent":
		return domain.FolderTypeSent
	case "drafts", "draft":
		return domain.FolderTypeDrafts
	case "archive":
		return domain.FolderTypeArchive
	case "deleted items", "trash", "bin":
		return domain.FolderTypeTrash
	default:
		return domain.FolderTypeCustom
	}
}

// GraphRecipient maps email address recipients from Graph messages.
type GraphRecipient struct {
	EmailAddress struct {
		Name    string `json:"name"`
		Address string `json:"address"`
	} `json:"emailAddress"`
}

// GraphBody represents message body content.
type GraphBody struct {
	ContentType string `json:"contentType"` // "html" or "text"
	Content     string `json:"content"`
}

// GraphMessage represents an email message from Microsoft Graph.
type GraphMessage struct {
	ID                string           `json:"id"`
	ConversationID    string           `json:"conversationId"`
	Subject           string           `json:"subject"`
	BodyPreview       string           `json:"bodyPreview"`
	Body              GraphBody        `json:"body"`
	From              GraphRecipient   `json:"from"`
	ToRecipients      []GraphRecipient `json:"toRecipients"`
	CCRecipients      []GraphRecipient `json:"ccRecipients"`
	BCCRecipients     []GraphRecipient `json:"bccRecipients"`
	HasAttachments    bool             `json:"hasAttachments"`
	IsRead            bool             `json:"isRead"`
	IsDraft           bool             `json:"isDraft"`
	ReceivedDateTime  string           `json:"receivedDateTime"`
	SentDateTime      string           `json:"sentDateTime"`
	InternetMessageID string           `json:"internetMessageId"`
	WebLink           string           `json:"webLink"`
}

// GraphAttachment represents attachment metadata from Graph.
type GraphAttachment struct {
	ID          string `json:"id"`
	Name        string `json:"name"`
	ContentType string `json:"contentType"`
	Size        int64  `json:"size"`
	IsInline    bool   `json:"isInline"`
	ContentID   string `json:"contentId"`
}

// GraphODataList wraps a standard OData paginated collection.
type GraphODataList[T any] struct {
	Value    []T    `json:"value"`
	NextLink string `json:"@odata.nextLink"`
}

// GraphErrorResponse models an error payload returned by Microsoft Graph.
type GraphErrorResponse struct {
	Error struct {
		Code       string `json:"code"`
		Message    string `json:"message"`
		InnerError map[string]interface{} `json:"innerError"`
	} `json:"error"`
}

// executeRequest performs an HTTP request with retry logic, rate-limit handling, and ImmutableId header.
func (c *GraphClient) executeRequest(ctx context.Context, method, requestURL, accessToken string, body io.Reader) (*http.Response, error) {
	var resp *http.Response
	var err error

	for attempt := 0; attempt <= c.maxRetries; attempt++ {
		select {
		case <-ctx.Done():
			return nil, ctx.Err()
		default:
		}

		req, reqErr := http.NewRequestWithContext(ctx, method, requestURL, body)
		if reqErr != nil {
			return nil, fmt.Errorf("failed to build graph request: %w", reqErr)
		}

		// Inject mandatory headers
		req.Header.Set(HeaderPrefer, HeaderImmutableID)
		req.Header.Set(HeaderAuthorization, "Bearer "+accessToken)
		req.Header.Set("Accept", "application/json")
		if body != nil {
			req.Header.Set("Content-Type", "application/json")
		}

		resp, err = c.httpClient.Do(req)
		if err != nil {
			// Network error — back off and retry if attempts remain
			if attempt == c.maxRetries {
				return nil, fmt.Errorf("graph request failed after %d attempts: %w", attempt+1, err)
			}
			c.sleepWithJitter(ctx, attempt, c.baseBackoff)
			continue
		}

		// Handle HTTP 429 Throttling
		if resp.StatusCode == http.StatusTooManyRequests {
			_ = resp.Body.Close()
			if attempt == c.maxRetries {
				return nil, ErrGraphThrottled
			}
			retryDuration := c.parseRetryAfter(resp.Header.Get(HeaderRetryAfter))
			select {
			case <-time.After(retryDuration):
			case <-ctx.Done():
				return nil, ctx.Err()
			}
			continue
		}

		// Handle Transient 5xx Errors (500, 502, 503, 504)
		if resp.StatusCode >= 500 && resp.StatusCode <= 504 {
			_ = resp.Body.Close()
			if attempt == c.maxRetries {
				return nil, fmt.Errorf("%w: status %d", ErrGraphServerError, resp.StatusCode)
			}
			c.sleepWithJitter(ctx, attempt, c.baseBackoff)
			continue
		}

		// Non-retryable status codes or success
		break
	}

	return resp, nil
}

// parseRetryAfter parses a Retry-After header string into a time.Duration.
func (c *GraphClient) parseRetryAfter(headerVal string) time.Duration {
	if headerVal == "" {
		return 2 * time.Second
	}
	if secs, err := strconv.Atoi(headerVal); err == nil && secs > 0 {
		return time.Duration(secs) * time.Second
	}
	if parsedDate, err := time.Parse(time.RFC1123, headerVal); err == nil {
		duration := time.Until(parsedDate)
		if duration > 0 {
			return duration
		}
	}
	return 2 * time.Second
}

func (c *GraphClient) sleepWithJitter(ctx context.Context, attempt int, base time.Duration) {
	backoff := base * (1 << attempt)
	jitter := time.Duration(rand.Int63n(int64(backoff / 2)))
	total := backoff + jitter

	select {
	case <-time.After(total):
	case <-ctx.Done():
	}
}

// normalizeError decodes error bodies and maps HTTP status codes into typed domain errors.
func (c *GraphClient) normalizeError(resp *http.Response) error {
	defer resp.Body.Close()
	bodyBytes, _ := io.ReadAll(io.LimitReader(resp.Body, 8192))

	var graphErr GraphErrorResponse
	_ = json.Unmarshal(bodyBytes, &graphErr)

	errMsg := graphErr.Error.Message
	if errMsg == "" {
		errMsg = string(bodyBytes)
	}

	switch resp.StatusCode {
	case http.StatusUnauthorized:
		return fmt.Errorf("%w: %s", ErrGraphUnauthorized, errMsg)
	case http.StatusForbidden:
		return fmt.Errorf("%w: %s", ErrGraphForbidden, errMsg)
	case http.StatusNotFound:
		return fmt.Errorf("%w: %s", ErrGraphNotFound, errMsg)
	case http.StatusTooManyRequests:
		return fmt.Errorf("%w: %s", ErrGraphThrottled, errMsg)
	default:
		return fmt.Errorf("microsoft graph request failed with status %d: %s", resp.StatusCode, errMsg)
	}
}

// GetMe retrieves the authenticated user's profile from GET /v1.0/me.
func (c *GraphClient) GetMe(ctx context.Context, accessToken string) (*GraphProfile, error) {
	url := c.baseURL + "/me"
	resp, err := c.executeRequest(ctx, http.MethodGet, url, accessToken, nil)
	if err != nil {
		return nil, err
	}

	if resp.StatusCode != http.StatusOK {
		return nil, c.normalizeError(resp)
	}
	defer resp.Body.Close()

	var profile GraphProfile
	if err := json.NewDecoder(resp.Body).Decode(&profile); err != nil {
		return nil, fmt.Errorf("failed to decode graph profile response: %w", err)
	}

	if profile.EffectiveEmail() == "" {
		return nil, errors.New("retrieved empty email address from microsoft profile")
	}

	return &profile, nil
}

// GetMailFolders lists all folders in the user's primary mailbox, automatically handling pagination.
func (c *GraphClient) GetMailFolders(ctx context.Context, accessToken string) ([]GraphFolder, error) {
	requestURL := fmt.Sprintf("%s/me/mailFolders?$top=100", c.baseURL)
	var allFolders []GraphFolder

	for requestURL != "" {
		resp, err := c.executeRequest(ctx, http.MethodGet, requestURL, accessToken, nil)
		if err != nil {
			return nil, err
		}

		if resp.StatusCode != http.StatusOK {
			return nil, c.normalizeError(resp)
		}

		var list GraphODataList[GraphFolder]
		err = json.NewDecoder(resp.Body).Decode(&list)
		_ = resp.Body.Close()
		if err != nil {
			return nil, fmt.Errorf("failed to decode graph folders response: %w", err)
		}

		allFolders = append(allFolders, list.Value...)
		requestURL = list.NextLink
	}

	return allFolders, nil
}

// GetMessages retrieves a paginated set of messages from a folder (or all messages if folderID is empty).
func (c *GraphClient) GetMessages(ctx context.Context, folderID string, top int, skipToken string, accessToken string) ([]GraphMessage, string, error) {
	if top <= 0 || top > 100 {
		top = 50
	}

	var endpoint string
	if folderID != "" {
		endpoint = fmt.Sprintf("%s/me/mailFolders/%s/messages", c.baseURL, url.PathEscape(folderID))
	} else {
		endpoint = fmt.Sprintf("%s/me/messages", c.baseURL)
	}

	params := url.Values{}
	params.Set("$top", strconv.Itoa(top))
	params.Set("$select", "id,conversationId,subject,bodyPreview,from,toRecipients,ccRecipients,hasAttachments,isRead,isDraft,receivedDateTime,sentDateTime,webLink")
	if skipToken != "" {
		params.Set("$skiptoken", skipToken)
	}

	requestURL := fmt.Sprintf("%s?%s", endpoint, params.Encode())

	resp, err := c.executeRequest(ctx, http.MethodGet, requestURL, accessToken, nil)
	if err != nil {
		return nil, "", err
	}

	if resp.StatusCode != http.StatusOK {
		return nil, "", c.normalizeError(resp)
	}
	defer resp.Body.Close()

	var list GraphODataList[GraphMessage]
	if err := json.NewDecoder(resp.Body).Decode(&list); err != nil {
		return nil, "", fmt.Errorf("failed to decode graph messages response: %w", err)
	}

	var nextSkipToken string
	if list.NextLink != "" {
		if u, err := url.Parse(list.NextLink); err == nil {
			nextSkipToken = u.Query().Get("$skiptoken")
		}
	}

	return list.Value, nextSkipToken, nil
}

// GetMessageDetail retrieves full details for a single message including HTML body.
func (c *GraphClient) GetMessageDetail(ctx context.Context, messageID string, accessToken string) (*GraphMessage, error) {
	if messageID == "" {
		return nil, errors.New("messageID is required")
	}

	endpoint := fmt.Sprintf("%s/me/messages/%s", c.baseURL, url.PathEscape(messageID))
	params := url.Values{}
	params.Set("$select", "id,conversationId,subject,bodyPreview,body,from,toRecipients,ccRecipients,bccRecipients,hasAttachments,isRead,isDraft,receivedDateTime,sentDateTime,internetMessageId")

	requestURL := fmt.Sprintf("%s?%s", endpoint, params.Encode())

	resp, err := c.executeRequest(ctx, http.MethodGet, requestURL, accessToken, nil)
	if err != nil {
		return nil, err
	}

	if resp.StatusCode != http.StatusOK {
		return nil, c.normalizeError(resp)
	}
	defer resp.Body.Close()

	var msg GraphMessage
	if err := json.NewDecoder(resp.Body).Decode(&msg); err != nil {
		return nil, fmt.Errorf("failed to decode graph message detail: %w", err)
	}

	return &msg, nil
}

// GetMessageAttachments retrieves attachment metadata for a message.
func (c *GraphClient) GetMessageAttachments(ctx context.Context, messageID string, accessToken string) ([]GraphAttachment, error) {
	if messageID == "" {
		return nil, errors.New("messageID is required")
	}

	endpoint := fmt.Sprintf("%s/me/messages/%s/attachments", c.baseURL, url.PathEscape(messageID))
	params := url.Values{}
	params.Set("$select", "id,name,contentType,size,isInline,contentId")

	requestURL := fmt.Sprintf("%s?%s", endpoint, params.Encode())

	resp, err := c.executeRequest(ctx, http.MethodGet, requestURL, accessToken, nil)
	if err != nil {
		return nil, err
	}

	if resp.StatusCode != http.StatusOK {
		return nil, c.normalizeError(resp)
	}
	defer resp.Body.Close()

	var list GraphODataList[GraphAttachment]
	if err := json.NewDecoder(resp.Body).Decode(&list); err != nil {
		return nil, fmt.Errorf("failed to decode graph attachments response: %w", err)
	}

	return list.Value, nil
}

// maxAttachmentBytes: Outlook's own limit for a message is 150 MB, but email files are small;
// anything past this is refused rather than held in memory.
const maxAttachmentBytes = 35 << 20

// GetAttachmentContent returns a file attachment's raw bytes ($value).
func (c *GraphClient) GetAttachmentContent(ctx context.Context, messageID, attachmentID, accessToken string) ([]byte, error) {
	if messageID == "" || attachmentID == "" {
		return nil, errors.New("messageID and attachmentID are required")
	}
	requestURL := fmt.Sprintf("%s/me/messages/%s/attachments/%s/$value", c.baseURL, url.PathEscape(messageID), url.PathEscape(attachmentID))
	resp, err := c.executeRequest(ctx, http.MethodGet, requestURL, accessToken, nil)
	if err != nil {
		return nil, err
	}
	if resp.StatusCode != http.StatusOK {
		return nil, c.normalizeError(resp)
	}
	defer resp.Body.Close()
	data, err := io.ReadAll(io.LimitReader(resp.Body, maxAttachmentBytes+1))
	if err != nil {
		return nil, err
	}
	if len(data) > maxAttachmentBytes {
		return nil, errors.New("attachment is too large to download")
	}
	return data, nil
}

// -----------------------------------------------------------------------------
// Delta Synchronization & Webhooks (Task 5)
// -----------------------------------------------------------------------------

// GraphDeltaRemoved indicates an item was deleted or moved out of the folder.
type GraphDeltaRemoved struct {
	Reason string `json:"reason"` // "deleted" or "changed"
}

// GraphDeltaItem represents a created, updated, or removed message from a delta query.
type GraphDeltaItem struct {
	GraphMessage
	ParentFolderID string             `json:"parentFolderId"`
	Removed        *GraphDeltaRemoved `json:"@removed,omitempty"`
}

// GraphDeltaResponse represents one page of delta query results.
type GraphDeltaResponse struct {
	Value     []GraphDeltaItem `json:"value"`
	NextLink  string           `json:"@odata.nextLink"`
	DeltaLink string           `json:"@odata.deltaLink"`
}

// FetchDeltaPage queries Microsoft Graph for incremental changes in a folder.
// If deltaOrNextLink is empty, it constructs the initial delta endpoint.
func (c *GraphClient) FetchDeltaPage(ctx context.Context, folderID string, deltaOrNextLink string, accessToken string) (*GraphDeltaResponse, error) {
	var requestURL string
	if deltaOrNextLink != "" {
		requestURL = deltaOrNextLink
	} else {
		if folderID == "" {
			return nil, errors.New("folderID is required for initial delta query")
		}
		endpoint := fmt.Sprintf("%s/me/mailFolders/%s/messages/delta", c.baseURL, url.PathEscape(folderID))
		params := url.Values{}
		params.Set("$top", "50")
		params.Set("$select", "id,conversationId,subject,bodyPreview,from,toRecipients,ccRecipients,hasAttachments,isRead,isDraft,receivedDateTime,sentDateTime,parentFolderId")
		requestURL = fmt.Sprintf("%s?%s", endpoint, params.Encode())
	}

	resp, err := c.executeRequest(ctx, http.MethodGet, requestURL, accessToken, nil)
	if err != nil {
		return nil, err
	}

	// Handle 410 Gone: Graph delta token expired / resyncRequired
	if resp.StatusCode == http.StatusGone {
		_ = resp.Body.Close()
		return nil, ErrGraphResyncRequired
	}

	if resp.StatusCode != http.StatusOK {
		err := c.normalizeError(resp)
		if strings.Contains(err.Error(), "resyncRequired") || strings.Contains(err.Error(), "SyncStateNotFound") {
			return nil, ErrGraphResyncRequired
		}
		return nil, err
	}
	defer resp.Body.Close()

	var deltaResp GraphDeltaResponse
	if err := json.NewDecoder(resp.Body).Decode(&deltaResp); err != nil {
		return nil, fmt.Errorf("failed to decode graph delta response: %w", err)
	}

	return &deltaResp, nil
}

// GraphSubscription models an active Microsoft Graph webhook subscription.
type GraphSubscription struct {
	ID                 string `json:"id"`
	Resource           string `json:"resource"`
	ChangeType         string `json:"changeType"`
	NotificationURL    string `json:"notificationUrl"`
	ExpirationDateTime string `json:"expirationDateTime"`
	ClientState        string `json:"clientState"`
}

// CreateSubscription registers a change notification webhook with Microsoft Graph.
// Notice: Graph requires the notificationURL to respond to a validationToken handshake upon creation!
func (c *GraphClient) CreateSubscription(ctx context.Context, resource, changeType, notificationURL, clientState string, expiration time.Time, accessToken string) (*GraphSubscription, error) {
	requestURL := c.baseURL + "/subscriptions"

	payload := map[string]interface{}{
		"changeType":         changeType,
		"notificationUrl":    notificationURL,
		"resource":           resource,
		"expirationDateTime": expiration.UTC().Format(time.RFC3339Nano),
		"clientState":        clientState,
	}

	bodyBytes, err := json.Marshal(payload)
	if err != nil {
		return nil, fmt.Errorf("failed to marshal subscription request: %w", err)
	}

	resp, err := c.executeRequest(ctx, http.MethodPost, requestURL, accessToken, strings.NewReader(string(bodyBytes)))
	if err != nil {
		return nil, err
	}

	if resp.StatusCode != http.StatusCreated && resp.StatusCode != http.StatusOK {
		return nil, c.normalizeError(resp)
	}
	defer resp.Body.Close()

	var sub GraphSubscription
	if err := json.NewDecoder(resp.Body).Decode(&sub); err != nil {
		return nil, fmt.Errorf("failed to decode subscription response: %w", err)
	}

	return &sub, nil
}

// RenewSubscription extends the expiration date of an existing Microsoft Graph subscription.
func (c *GraphClient) RenewSubscription(ctx context.Context, subscriptionID string, newExpiration time.Time, accessToken string) (*GraphSubscription, error) {
	requestURL := fmt.Sprintf("%s/subscriptions/%s", c.baseURL, url.PathEscape(subscriptionID))

	payload := map[string]interface{}{
		"expirationDateTime": newExpiration.UTC().Format(time.RFC3339Nano),
	}

	bodyBytes, err := json.Marshal(payload)
	if err != nil {
		return nil, fmt.Errorf("failed to marshal subscription renewal request: %w", err)
	}

	req, err := http.NewRequestWithContext(ctx, http.MethodPatch, requestURL, strings.NewReader(string(bodyBytes)))
	if err != nil {
		return nil, err
	}
	req.Header.Set(HeaderAuthorization, "Bearer "+accessToken)
	req.Header.Set("Content-Type", "application/json")
	req.Header.Set("Accept", "application/json")

	resp, err := c.httpClient.Do(req)
	if err != nil {
		return nil, fmt.Errorf("failed to execute subscription renewal: %w", err)
	}

	if resp.StatusCode != http.StatusOK {
		return nil, c.normalizeError(resp)
	}
	defer resp.Body.Close()

	var sub GraphSubscription
	if err := json.NewDecoder(resp.Body).Decode(&sub); err != nil {
		return nil, fmt.Errorf("failed to decode subscription renewal response: %w", err)
	}

	return &sub, nil
}

// DeleteSubscription removes an active Microsoft Graph webhook subscription.
func (c *GraphClient) DeleteSubscription(ctx context.Context, subscriptionID string, accessToken string) error {
	requestURL := fmt.Sprintf("%s/subscriptions/%s", c.baseURL, url.PathEscape(subscriptionID))

	req, err := http.NewRequestWithContext(ctx, http.MethodDelete, requestURL, nil)
	if err != nil {
		return err
	}
	req.Header.Set(HeaderAuthorization, "Bearer "+accessToken)

	resp, err := c.httpClient.Do(req)
	if err != nil {
		return fmt.Errorf("failed to execute subscription deletion: %w", err)
	}
	defer resp.Body.Close()

	// 204 No Content is standard success; 404 is considered already deleted
	if resp.StatusCode != http.StatusNoContent && resp.StatusCode != http.StatusOK && resp.StatusCode != http.StatusNotFound {
		return c.normalizeError(resp)
	}

	return nil
}

// GraphAttachmentInput represents attachment parameters for Graph upload.
type GraphAttachmentInput struct {
	ODataType    string `json:"@odata.type"`
	Name         string `json:"name"`
	ContentType  string `json:"contentType"`
	ContentBytes string `json:"contentBytes"`
	IsInline     bool   `json:"isInline"`
	ContentID    string `json:"contentId,omitempty"`
}

// SendMail sends a new message directly via Microsoft Graph POST /me/sendMail.
func (c *GraphClient) SendMail(ctx context.Context, messagePayload map[string]interface{}, saveToSentItems bool, accessToken string) error {
	requestURL := c.baseURL + "/me/sendMail"
	payload := map[string]interface{}{
		"message":         messagePayload,
		"saveToSentItems": saveToSentItems,
	}

	bodyBytes, err := json.Marshal(payload)
	if err != nil {
		return fmt.Errorf("failed to marshal sendMail payload: %w", err)
	}

	resp, err := c.executeRequest(ctx, http.MethodPost, requestURL, accessToken, strings.NewReader(string(bodyBytes)))
	if err != nil {
		return err
	}
	defer resp.Body.Close()

	if resp.StatusCode != http.StatusAccepted && resp.StatusCode != http.StatusOK {
		return c.normalizeError(resp)
	}

	return nil
}

// CreateDraft creates a new draft message in the Drafts folder via POST /me/messages.
func (c *GraphClient) CreateDraft(ctx context.Context, messagePayload map[string]interface{}, accessToken string) (*GraphMessage, error) {
	requestURL := c.baseURL + "/me/messages"

	bodyBytes, err := json.Marshal(messagePayload)
	if err != nil {
		return nil, fmt.Errorf("failed to marshal create draft payload: %w", err)
	}

	resp, err := c.executeRequest(ctx, http.MethodPost, requestURL, accessToken, strings.NewReader(string(bodyBytes)))
	if err != nil {
		return nil, err
	}
	defer resp.Body.Close()

	if resp.StatusCode != http.StatusCreated && resp.StatusCode != http.StatusOK {
		return nil, c.normalizeError(resp)
	}

	var draft GraphMessage
	if err := json.NewDecoder(resp.Body).Decode(&draft); err != nil {
		return nil, fmt.Errorf("failed to decode created draft response: %w", err)
	}

	return &draft, nil
}

// UpdateDraft updates an existing draft message via PATCH /me/messages/{id}.
func (c *GraphClient) UpdateDraft(ctx context.Context, providerDraftID string, messagePayload map[string]interface{}, accessToken string) (*GraphMessage, error) {
	requestURL := fmt.Sprintf("%s/me/messages/%s", c.baseURL, url.PathEscape(providerDraftID))

	bodyBytes, err := json.Marshal(messagePayload)
	if err != nil {
		return nil, fmt.Errorf("failed to marshal update draft payload: %w", err)
	}

	req, err := http.NewRequestWithContext(ctx, http.MethodPatch, requestURL, strings.NewReader(string(bodyBytes)))
	if err != nil {
		return nil, err
	}
	req.Header.Set(HeaderPrefer, HeaderImmutableID)
	req.Header.Set(HeaderAuthorization, "Bearer "+accessToken)
	req.Header.Set("Content-Type", "application/json")
	req.Header.Set("Accept", "application/json")

	resp, err := c.httpClient.Do(req)
	if err != nil {
		return nil, fmt.Errorf("failed to execute draft update: %w", err)
	}
	defer resp.Body.Close()

	if resp.StatusCode != http.StatusOK {
		return nil, c.normalizeError(resp)
	}

	var updated GraphMessage
	if err := json.NewDecoder(resp.Body).Decode(&updated); err != nil {
		return nil, fmt.Errorf("failed to decode updated draft response: %w", err)
	}

	return &updated, nil
}

// SendDraft sends an existing draft via POST /me/messages/{id}/send.
func (c *GraphClient) SendDraft(ctx context.Context, providerDraftID string, accessToken string) error {
	requestURL := fmt.Sprintf("%s/me/messages/%s/send", c.baseURL, url.PathEscape(providerDraftID))

	resp, err := c.executeRequest(ctx, http.MethodPost, requestURL, accessToken, nil)
	if err != nil {
		return err
	}
	defer resp.Body.Close()

	if resp.StatusCode != http.StatusAccepted && resp.StatusCode != http.StatusOK && resp.StatusCode != http.StatusNoContent {
		return c.normalizeError(resp)
	}

	return nil
}

// DeleteMessage deletes a message or draft via DELETE /me/messages/{id}.
func (c *GraphClient) DeleteMessage(ctx context.Context, providerMsgID string, accessToken string) error {
	requestURL := fmt.Sprintf("%s/me/messages/%s", c.baseURL, url.PathEscape(providerMsgID))

	req, err := http.NewRequestWithContext(ctx, http.MethodDelete, requestURL, nil)
	if err != nil {
		return err
	}
	req.Header.Set(HeaderAuthorization, "Bearer "+accessToken)

	resp, err := c.httpClient.Do(req)
	if err != nil {
		return fmt.Errorf("failed to execute message deletion: %w", err)
	}
	defer resp.Body.Close()

	if resp.StatusCode != http.StatusNoContent && resp.StatusCode != http.StatusOK && resp.StatusCode != http.StatusNotFound {
		return c.normalizeError(resp)
	}

	return nil
}

// AddAttachment uploads a file attachment to a draft via POST /me/messages/{id}/attachments.
func (c *GraphClient) AddAttachment(ctx context.Context, providerMsgID string, att GraphAttachmentInput, accessToken string) (*GraphAttachment, error) {
	requestURL := fmt.Sprintf("%s/me/messages/%s/attachments", c.baseURL, url.PathEscape(providerMsgID))
	if att.ODataType == "" {
		att.ODataType = "#microsoft.graph.fileAttachment"
	}

	bodyBytes, err := json.Marshal(att)
	if err != nil {
		return nil, fmt.Errorf("failed to marshal attachment payload: %w", err)
	}

	resp, err := c.executeRequest(ctx, http.MethodPost, requestURL, accessToken, strings.NewReader(string(bodyBytes)))
	if err != nil {
		return nil, err
	}
	defer resp.Body.Close()

	if resp.StatusCode != http.StatusCreated && resp.StatusCode != http.StatusOK {
		return nil, c.normalizeError(resp)
	}

	var result GraphAttachment
	if err := json.NewDecoder(resp.Body).Decode(&result); err != nil {
		return nil, fmt.Errorf("failed to decode attachment response: %w", err)
	}

	return &result, nil
}

// DeleteAttachment removes an attachment from a draft via DELETE /me/messages/{msgId}/attachments/{attId}.
func (c *GraphClient) DeleteAttachment(ctx context.Context, providerMsgID string, attachmentID string, accessToken string) error {
	requestURL := fmt.Sprintf("%s/me/messages/%s/attachments/%s", c.baseURL, url.PathEscape(providerMsgID), url.PathEscape(attachmentID))

	req, err := http.NewRequestWithContext(ctx, http.MethodDelete, requestURL, nil)
	if err != nil {
		return err
	}
	req.Header.Set(HeaderAuthorization, "Bearer "+accessToken)

	resp, err := c.httpClient.Do(req)
	if err != nil {
		return fmt.Errorf("failed to execute attachment deletion: %w", err)
	}
	defer resp.Body.Close()

	if resp.StatusCode != http.StatusNoContent && resp.StatusCode != http.StatusOK && resp.StatusCode != http.StatusNotFound {
		return c.normalizeError(resp)
	}

	return nil
}

// CreateReply creates a draft reply or reply-all to an existing message.
func (c *GraphClient) CreateReply(ctx context.Context, originalMsgID string, replyAll bool, comment string, accessToken string) (*GraphMessage, error) {
	action := "createReply"
	if replyAll {
		action = "createReplyAll"
	}
	requestURL := fmt.Sprintf("%s/me/messages/%s/%s", c.baseURL, url.PathEscape(originalMsgID), action)

	var body io.Reader
	if comment != "" {
		payload := map[string]string{"comment": comment}
		b, _ := json.Marshal(payload)
		body = strings.NewReader(string(b))
	}

	resp, err := c.executeRequest(ctx, http.MethodPost, requestURL, accessToken, body)
	if err != nil {
		return nil, err
	}
	defer resp.Body.Close()

	if resp.StatusCode != http.StatusCreated && resp.StatusCode != http.StatusOK {
		return nil, c.normalizeError(resp)
	}

	var replyDraft GraphMessage
	if err := json.NewDecoder(resp.Body).Decode(&replyDraft); err != nil {
		return nil, fmt.Errorf("failed to decode reply draft response: %w", err)
	}

	return &replyDraft, nil
}

// CreateForward creates a forward draft message with original content and attachments.
func (c *GraphClient) CreateForward(ctx context.Context, originalMsgID string, comment string, toRecipients []GraphRecipient, accessToken string) (*GraphMessage, error) {
	requestURL := fmt.Sprintf("%s/me/messages/%s/createForward", c.baseURL, url.PathEscape(originalMsgID))

	payload := map[string]interface{}{}
	if comment != "" {
		payload["comment"] = comment
	}
	if len(toRecipients) > 0 {
		payload["toRecipients"] = toRecipients
	}

	bodyBytes, _ := json.Marshal(payload)
	resp, err := c.executeRequest(ctx, http.MethodPost, requestURL, accessToken, strings.NewReader(string(bodyBytes)))
	if err != nil {
		return nil, err
	}
	defer resp.Body.Close()

	if resp.StatusCode != http.StatusCreated && resp.StatusCode != http.StatusOK {
		return nil, c.normalizeError(resp)
	}

	var fwdDraft GraphMessage
	if err := json.NewDecoder(resp.Body).Decode(&fwdDraft); err != nil {
		return nil, fmt.Errorf("failed to decode forward draft response: %w", err)
	}

	return &fwdDraft, nil
}

