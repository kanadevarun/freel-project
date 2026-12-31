package gmail

import (
	"bytes"
	"context"
	"encoding/base64"
	"encoding/json"
	"fmt"
	"io"
	"mime"
	"net/http"
	"net/mail"
	"net/url"
	"strconv"
	"strings"
	"time"

	"github.com/freel/backend/internal/communications/domain"
	"github.com/freel/backend/internal/communications/provider"
)

// HTTPClient interface for test mocking
type HTTPClient interface {
	Do(req *http.Request) (*http.Response, error)
}

// Client interacts with Google OAuth and Gmail REST API v1
type Client struct {
	config     *Config
	httpClient HTTPClient
}

// NewClient instantiates a new Gmail API client
func NewClient(cfg *Config, hc HTTPClient) *Client {
	if hc == nil {
		hc = &http.Client{Timeout: 30 * time.Second}
	}
	return &Client{
		config:     cfg,
		httpClient: hc,
	}
}

// ExchangeCode exchanges an authorization code and PKCE verifier for OAuth tokens
func (c *Client) ExchangeCode(ctx context.Context, code string, codeVerifier string) (*provider.TokenResult, error) {
	data := url.Values{}
	data.Set("client_id", c.config.ClientID)
	data.Set("client_secret", c.config.ClientSecret)
	data.Set("code", code)
	data.Set("redirect_uri", c.config.RedirectURI)
	data.Set("grant_type", "authorization_code")
	if codeVerifier != "" {
		data.Set("code_verifier", codeVerifier)
	}

	req, err := http.NewRequestWithContext(ctx, http.MethodPost, c.config.TokenURL, strings.NewReader(data.Encode()))
	if err != nil {
		return nil, fmt.Errorf("gmail: failed to create token exchange request: %w", err)
	}
	req.Header.Set("Content-Type", "application/x-www-form-urlencoded")

	resp, err := c.httpClient.Do(req)
	if err != nil {
		return nil, fmt.Errorf("gmail: token exchange network error: %w", err)
	}
	defer resp.Body.Close()

	bodyBytes, err := io.ReadAll(resp.Body)
	if err != nil {
		return nil, fmt.Errorf("gmail: failed to read token response: %w", err)
	}

	if resp.StatusCode != http.StatusOK {
		return nil, fmt.Errorf("gmail: token exchange rejected (HTTP %d): %s", resp.StatusCode, string(bodyBytes))
	}

	var raw struct {
		AccessToken  string `json:"access_token"`
		RefreshToken string `json:"refresh_token"`
		TokenType    string `json:"token_type"`
		ExpiresIn    int    `json:"expires_in"`
		Scope        string `json:"scope"`
	}
	if err := json.Unmarshal(bodyBytes, &raw); err != nil {
		return nil, fmt.Errorf("gmail: failed to unmarshal token response: %w", err)
	}

	userInfo, err := c.GetUserInfo(ctx, raw.AccessToken)
	if err != nil {
		return nil, fmt.Errorf("gmail: failed to fetch user identity: %w", err)
	}

	return &provider.TokenResult{
		AccessToken:  raw.AccessToken,
		RefreshToken: raw.RefreshToken,
		TokenType:    raw.TokenType,
		ExpiresIn:    raw.ExpiresIn,
		ExpiresAt:    time.Now().Add(time.Duration(raw.ExpiresIn) * time.Second),
		Scopes:       strings.Fields(raw.Scope),
		AccountEmail: userInfo.Email,
		AccountName:  userInfo.Name,
		ProviderID:   userInfo.ID,
	}, nil
}

// RefreshToken exchanges an existing refresh token for a fresh access token
func (c *Client) RefreshToken(ctx context.Context, refreshToken string) (*provider.TokenResult, error) {
	data := url.Values{}
	data.Set("client_id", c.config.ClientID)
	data.Set("client_secret", c.config.ClientSecret)
	data.Set("refresh_token", refreshToken)
	data.Set("grant_type", "refresh_token")

	req, err := http.NewRequestWithContext(ctx, http.MethodPost, c.config.TokenURL, strings.NewReader(data.Encode()))
	if err != nil {
		return nil, fmt.Errorf("gmail: failed to create refresh request: %w", err)
	}
	req.Header.Set("Content-Type", "application/x-www-form-urlencoded")

	resp, err := c.httpClient.Do(req)
	if err != nil {
		return nil, fmt.Errorf("gmail: token refresh network error: %w", err)
	}
	defer resp.Body.Close()

	bodyBytes, err := io.ReadAll(resp.Body)
	if err != nil {
		return nil, fmt.Errorf("gmail: failed to read refresh response: %w", err)
	}

	if resp.StatusCode != http.StatusOK {
		return nil, fmt.Errorf("gmail: token refresh rejected (HTTP %d): %s", resp.StatusCode, string(bodyBytes))
	}

	var raw struct {
		AccessToken string `json:"access_token"`
		ExpiresIn   int    `json:"expires_in"`
		Scope       string `json:"scope"`
	}
	if err := json.Unmarshal(bodyBytes, &raw); err != nil {
		return nil, fmt.Errorf("gmail: failed to unmarshal refresh response: %w", err)
	}

	return &provider.TokenResult{
		AccessToken:  raw.AccessToken,
		RefreshToken: refreshToken,
		TokenType:    "Bearer",
		ExpiresIn:    raw.ExpiresIn,
		ExpiresAt:    time.Now().Add(time.Duration(raw.ExpiresIn) * time.Second),
		Scopes:       strings.Fields(raw.Scope),
	}, nil
}

// UserInfo represents identity information returned from Google UserInfo endpoint
type UserInfo struct {
	ID    string `json:"id"`
	Email string `json:"email"`
	Name  string `json:"name"`
}

// GetUserInfo queries Google's userinfo endpoint using an active access token
func (c *Client) GetUserInfo(ctx context.Context, accessToken string) (*UserInfo, error) {
	req, err := http.NewRequestWithContext(ctx, http.MethodGet, DefaultUserInfoURL, nil)
	if err != nil {
		return nil, err
	}
	req.Header.Set("Authorization", "Bearer "+accessToken)

	resp, err := c.httpClient.Do(req)
	if err != nil {
		return nil, err
	}
	defer resp.Body.Close()

	if resp.StatusCode != http.StatusOK {
		b, _ := io.ReadAll(resp.Body)
		return nil, fmt.Errorf("userinfo error (HTTP %d): %s", resp.StatusCode, string(b))
	}

	var u UserInfo
	if err := json.NewDecoder(resp.Body).Decode(&u); err != nil {
		return nil, err
	}
	return &u, nil
}

// FetchFolders retrieves Gmail labels and converts them into standard domain.EmailFolder objects
func (c *Client) FetchFolders(ctx context.Context, account *domain.EmailAccount, accessToken string) ([]domain.EmailFolder, error) {
	urlStr := fmt.Sprintf("%s/me/labels", c.config.GmailBaseURL)
	req, err := http.NewRequestWithContext(ctx, http.MethodGet, urlStr, nil)
	if err != nil {
		return nil, err
	}
	req.Header.Set("Authorization", "Bearer "+accessToken)

	resp, err := c.httpClient.Do(req)
	if err != nil {
		return nil, err
	}
	defer resp.Body.Close()

	if resp.StatusCode != http.StatusOK {
		b, _ := io.ReadAll(resp.Body)
		return nil, fmt.Errorf("gmail: fetch labels error (HTTP %d): %s", resp.StatusCode, string(b))
	}

	var raw struct {
		Labels []struct {
			ID                  string `json:"id"`
			Name                string `json:"name"`
			Type                string `json:"type"` // "system" or "user"
			MessagesTotal       int    `json:"messagesTotal"`
			MessagesUnread      int    `json:"messagesUnread"`
			ThreadsTotal        int    `json:"threadsTotal"`
			ThreadsUnread       int    `json:"threadsUnread"`
		} `json:"labels"`
	}

	if err := json.NewDecoder(resp.Body).Decode(&raw); err != nil {
		return nil, err
	}

	folders := make([]domain.EmailFolder, 0, len(raw.Labels))
	for _, l := range raw.Labels {
		folderType := domain.FolderTypeCustom
		displayName := l.Name

		switch l.ID {
		case "INBOX":
			folderType = domain.FolderTypeInbox
			displayName = "Inbox"
		case "SENT":
			folderType = domain.FolderTypeSent
			displayName = "Sent Items"
		case "DRAFT":
			folderType = domain.FolderTypeDrafts
			displayName = "Drafts"
		case "TRASH":
			folderType = domain.FolderTypeTrash
			displayName = "Trash"
		case "SPAM":
			displayName = "Spam"
		case "STARRED":
			displayName = "Starred"
		case "UNREAD":
			continue // Skip virtual filter label
		}

		folders = append(folders, domain.EmailFolder{
			AccountID:        account.ID,
			OrgID:            account.OrgID,
			ProviderFolderID: l.ID,
			DisplayName:      displayName,
			FolderType:       folderType,
			TotalItemCount:   l.MessagesTotal,
			UnreadItemCount:  l.MessagesUnread,
		})
	}
	return folders, nil
}

// FetchDeltaMessages uses the Gmail History API to incrementally retrieve added, moved, and deleted messages
func (c *Client) FetchDeltaMessages(ctx context.Context, account *domain.EmailAccount, folderID string, cursor string, accessToken string) (*provider.DeltaBatch, error) {
	// If cursor is empty, perform initial full message sync
	if cursor == "" {
		return c.initialSync(ctx, account, folderID, accessToken)
	}

	// Incremental history sync
	historyURL := fmt.Sprintf("%s/me/history?startHistoryId=%s&maxResults=50", c.config.GmailBaseURL, url.QueryEscape(cursor))
	if folderID != "" && folderID != "ALL" {
		historyURL += "&labelId=" + url.QueryEscape(folderID)
	}

	req, err := http.NewRequestWithContext(ctx, http.MethodGet, historyURL, nil)
	if err != nil {
		return nil, err
	}
	req.Header.Set("Authorization", "Bearer "+accessToken)

	resp, err := c.httpClient.Do(req)
	if err != nil {
		return nil, err
	}
	defer resp.Body.Close()

	if resp.StatusCode == http.StatusNotFound || resp.StatusCode == 410 {
		// History cursor expired or out of date -> trigger full resynchronization
		return &provider.DeltaBatch{ResyncNeeded: true}, nil
	}

	if resp.StatusCode != http.StatusOK {
		b, _ := io.ReadAll(resp.Body)
		return nil, fmt.Errorf("gmail: history sync error (HTTP %d): %s", resp.StatusCode, string(b))
	}

	var historyResp struct {
		History []struct {
			ID            string `json:"id"`
			Messages      []struct {
				ID       string `json:"id"`
				ThreadID string `json:"threadId"`
			} `json:"messages"`
			MessagesAdded []struct {
				Message struct {
					ID       string `json:"id"`
					ThreadID string `json:"threadId"`
				} `json:"message"`
			} `json:"messagesAdded"`
			MessagesDeleted []struct {
				Message struct {
					ID string `json:"id"`
				} `json:"message"`
			} `json:"messagesDeleted"`
		} `json:"history"`
		NextPageToken string `json:"nextPageToken"`
		HistoryID     string `json:"historyId"`
	}

	if err := json.NewDecoder(resp.Body).Decode(&historyResp); err != nil {
		return nil, err
	}

	var messages []domain.EmailMessage
	var deletedIDs []string
	seenMsgIDs := make(map[string]bool)

	for _, h := range historyResp.History {
		for _, added := range h.MessagesAdded {
			msgID := added.Message.ID
			if !seenMsgIDs[msgID] {
				seenMsgIDs[msgID] = true
				msg, err := c.FetchMessageDetail(ctx, account, msgID, accessToken)
				if err == nil && msg != nil {
					messages = append(messages, *msg)
				}
			}
		}
		for _, del := range h.MessagesDeleted {
			deletedIDs = append(deletedIDs, del.Message.ID)
		}
	}

	newCursor := historyResp.HistoryID
	if newCursor == "" {
		newCursor = cursor
	}

	return &provider.DeltaBatch{
		Messages:   messages,
		DeletedIDs: deletedIDs,
		DeltaLink:  newCursor,
		HasMore:    historyResp.NextPageToken != "",
	}, nil
}

// initialSync lists recent messages when no historyId cursor is yet established
func (c *Client) initialSync(ctx context.Context, account *domain.EmailAccount, folderID string, accessToken string) (*provider.DeltaBatch, error) {
	listURL := fmt.Sprintf("%s/me/messages?maxResults=25", c.config.GmailBaseURL)
	if folderID != "" && folderID != "ALL" {
		listURL += "&labelIds=" + url.QueryEscape(folderID)
	}

	req, err := http.NewRequestWithContext(ctx, http.MethodGet, listURL, nil)
	if err != nil {
		return nil, err
	}
	req.Header.Set("Authorization", "Bearer "+accessToken)

	resp, err := c.httpClient.Do(req)
	if err != nil {
		return nil, err
	}
	defer resp.Body.Close()

	if resp.StatusCode != http.StatusOK {
		b, _ := io.ReadAll(resp.Body)
		return nil, fmt.Errorf("gmail: initial messages list error (HTTP %d): %s", resp.StatusCode, string(b))
	}

	var listResp struct {
		Messages []struct {
			ID       string `json:"id"`
			ThreadID string `json:"threadId"`
		} `json:"messages"`
		NextPageToken string `json:"nextPageToken"`
	}

	if err := json.NewDecoder(resp.Body).Decode(&listResp); err != nil {
		return nil, err
	}

	var messages []domain.EmailMessage
	for _, m := range listResp.Messages {
		msg, err := c.FetchMessageDetail(ctx, account, m.ID, accessToken)
		if err == nil && msg != nil {
			messages = append(messages, *msg)
		}
	}

	// Fetch current profile to get latest historyId
	profile, _ := c.GetProfile(ctx, accessToken)
	cursor := ""
	if profile != nil {
		cursor = profile.HistoryID
	}

	return &provider.DeltaBatch{
		Messages:  messages,
		DeltaLink: cursor,
		HasMore:   listResp.NextPageToken != "",
	}, nil
}

// Profile represents user profile metadata including current historyId
type Profile struct {
	EmailAddress  string `json:"emailAddress"`
	MessagesTotal int    `json:"messagesTotal"`
	ThreadsTotal  int    `json:"threadsTotal"`
	HistoryID     string `json:"historyId"`
}

// GetProfile retrieves user profile info from Gmail API
func (c *Client) GetProfile(ctx context.Context, accessToken string) (*Profile, error) {
	req, err := http.NewRequestWithContext(ctx, http.MethodGet, fmt.Sprintf("%s/me/profile", c.config.GmailBaseURL), nil)
	if err != nil {
		return nil, err
	}
	req.Header.Set("Authorization", "Bearer "+accessToken)

	resp, err := c.httpClient.Do(req)
	if err != nil {
		return nil, err
	}
	defer resp.Body.Close()

	if resp.StatusCode != http.StatusOK {
		b, _ := io.ReadAll(resp.Body)
		return nil, fmt.Errorf("profile error (HTTP %d): %s", resp.StatusCode, string(b))
	}

	var p Profile
	if err := json.NewDecoder(resp.Body).Decode(&p); err != nil {
		return nil, err
	}
	return &p, nil
}

// FetchMessageDetail retrieves the full MIME details of a single Gmail message
func (c *Client) FetchMessageDetail(ctx context.Context, account *domain.EmailAccount, msgID string, accessToken string) (*domain.EmailMessage, error) {
	urlStr := fmt.Sprintf("%s/me/messages/%s?format=full", c.config.GmailBaseURL, msgID)
	req, err := http.NewRequestWithContext(ctx, http.MethodGet, urlStr, nil)
	if err != nil {
		return nil, err
	}
	req.Header.Set("Authorization", "Bearer "+accessToken)

	resp, err := c.httpClient.Do(req)
	if err != nil {
		return nil, err
	}
	defer resp.Body.Close()

	if resp.StatusCode != http.StatusOK {
		b, _ := io.ReadAll(resp.Body)
		return nil, fmt.Errorf("fetch message error (HTTP %d): %s", resp.StatusCode, string(b))
	}

	var raw struct {
		ID           string   `json:"id"`
		ThreadID     string   `json:"threadId"`
		LabelIDs     []string `json:"labelIds"`
		Snippet      string   `json:"snippet"`
		HistoryID    string   `json:"historyId"`
		InternalDate string   `json:"internalDate"`
		Payload      gmailPart `json:"payload"`
	}

	if err := json.NewDecoder(resp.Body).Decode(&raw); err != nil {
		return nil, err
	}

	headers := make(map[string]string)
	for _, h := range raw.Payload.Headers {
		headers[strings.ToLower(h.Name)] = h.Value
	}

	subject := headers["subject"]
	from := headers["from"]
	senderName, senderEmail := parseAddress(from)

	toAddresses := parseAddressList(headers["to"])
	ccAddresses := parseAddressList(headers["cc"])
	bccAddresses := parseAddressList(headers["bcc"])

	var bodyText, bodyHTML string
	var attachments []domain.EmailAttachment
	walkParts(raw.Payload, &bodyText, &bodyHTML, &attachments)
	for i := range attachments {
		attachments[i].OrgID = account.OrgID
	}

	var receivedAt time.Time
	if ms, err := strconv.ParseInt(raw.InternalDate, 10, 64); err == nil && ms > 0 {
		receivedAt = time.UnixMilli(ms)
	} else {
		receivedAt = time.Now()
	}

	isRead := true
	for _, l := range raw.LabelIDs {
		if l == "UNREAD" {
			isRead = false
		}
	}

	hasAttachments := false
	for _, a := range attachments {
		if !a.IsInline {
			hasAttachments = true
		}
	}
	var sentAt *time.Time = &receivedAt

	return &domain.EmailMessage{
		AccountID:         account.ID,
		OrgID:             account.OrgID,
		ProviderMessageID: raw.ID,
		ProviderThreadID:  raw.ThreadID,
		SenderName:        senderName,
		SenderEmail:       senderEmail,
		Recipients:        toAddresses,
		CCRecipients:      ccAddresses,
		BCCRecipients:     bccAddresses,
		Subject:           subject,
		BodyText:          &bodyText,
		BodyHTML:          &bodyHTML,
		BodySnippet:       raw.Snippet,
		IsRead:            isRead,
		IsDraft:           false,
		HasAttachments:    hasAttachments,
		Attachments:       attachments,
		SentAt:            sentAt,
		ReceivedAt:        receivedAt,
		CreatedAt:         receivedAt,
	}, nil
}

// SendEmail constructs an RFC 2822 MIME message and dispatches it via Gmail messages.send
func (c *Client) SendEmail(ctx context.Context, account *domain.EmailAccount, input provider.OutboundMessageInput, accessToken string) (*domain.EmailMessage, error) {
	mimeBytes, err := buildRFC2822Message(account.EmailAddress, input)
	if err != nil {
		return nil, fmt.Errorf("failed to build MIME message: %w", err)
	}

	encoded := base64.URLEncoding.EncodeToString(mimeBytes)
	reqBody, _ := json.Marshal(gmailMessage(encoded, input))

	urlStr := fmt.Sprintf("%s/me/messages/send", c.config.GmailBaseURL)
	req, err := http.NewRequestWithContext(ctx, http.MethodPost, urlStr, bytes.NewReader(reqBody))
	if err != nil {
		return nil, err
	}
	req.Header.Set("Authorization", "Bearer "+accessToken)
	req.Header.Set("Content-Type", "application/json")

	resp, err := c.httpClient.Do(req)
	if err != nil {
		return nil, err
	}
	defer resp.Body.Close()

	if resp.StatusCode != http.StatusOK {
		b, _ := io.ReadAll(resp.Body)
		return nil, fmt.Errorf("gmail: send error (HTTP %d): %s", resp.StatusCode, string(b))
	}

	var res struct {
		ID       string `json:"id"`
		ThreadID string `json:"threadId"`
	}
	if err := json.NewDecoder(resp.Body).Decode(&res); err != nil {
		return nil, err
	}

	now := time.Now()
	return &domain.EmailMessage{
		AccountID:         account.ID,
		OrgID:             account.OrgID,
		ProviderMessageID: res.ID,
		ProviderThreadID:  res.ThreadID,
		SenderEmail:       account.EmailAddress,
		Subject:           input.Subject,
		BodyText:          &input.BodyText,
		BodyHTML:          &input.BodyHTML,
		Recipients:        input.ToRecipients,
		CCRecipients:      input.CCRecipients,
		BCCRecipients:     input.BCCRecipients,
		IsRead:            true,
		SentAt:            &now,
		ReceivedAt:        now,
	}, nil
}

// CreateDraft creates a new draft in Gmail
func (c *Client) CreateDraft(ctx context.Context, account *domain.EmailAccount, input provider.OutboundMessageInput, accessToken string) (*domain.EmailMessage, error) {
	mimeBytes, err := buildRFC2822Message(account.EmailAddress, input)
	if err != nil {
		return nil, err
	}

	encoded := base64.URLEncoding.EncodeToString(mimeBytes)
	reqBody, _ := json.Marshal(map[string]interface{}{
		"message": gmailMessage(encoded, input),
	})

	urlStr := fmt.Sprintf("%s/me/drafts", c.config.GmailBaseURL)
	req, err := http.NewRequestWithContext(ctx, http.MethodPost, urlStr, bytes.NewReader(reqBody))
	if err != nil {
		return nil, err
	}
	req.Header.Set("Authorization", "Bearer "+accessToken)
	req.Header.Set("Content-Type", "application/json")

	resp, err := c.httpClient.Do(req)
	if err != nil {
		return nil, err
	}
	defer resp.Body.Close()

	if resp.StatusCode != http.StatusOK {
		b, _ := io.ReadAll(resp.Body)
		return nil, fmt.Errorf("gmail: create draft error (HTTP %d): %s", resp.StatusCode, string(b))
	}

	var res struct {
		ID      string `json:"id"`
		Message struct {
			ID       string `json:"id"`
			ThreadID string `json:"threadId"`
		} `json:"message"`
	}
	if err := json.NewDecoder(resp.Body).Decode(&res); err != nil {
		return nil, err
	}

	now := time.Now()
	return &domain.EmailMessage{
		AccountID:         account.ID,
		OrgID:             account.OrgID,
		ProviderMessageID: res.Message.ID,
		ProviderThreadID:  res.Message.ThreadID,
		Subject:           input.Subject,
		BodyText:          &input.BodyText,
		BodyHTML:          &input.BodyHTML,
		Recipients:        input.ToRecipients,
		CCRecipients:      input.CCRecipients,
		IsRead:            true,
		IsDraft:           true,
		SentAt:            &now,
		ReceivedAt:        now,
	}, nil
}

// UpdateDraft updates an existing draft in Gmail
func (c *Client) UpdateDraft(ctx context.Context, account *domain.EmailAccount, draftID string, input provider.OutboundMessageInput, accessToken string) (*domain.EmailMessage, error) {
	mimeBytes, err := buildRFC2822Message(account.EmailAddress, input)
	if err != nil {
		return nil, err
	}

	encoded := base64.URLEncoding.EncodeToString(mimeBytes)
	reqBody, _ := json.Marshal(map[string]interface{}{
		"message": gmailMessage(encoded, input),
	})

	urlStr := fmt.Sprintf("%s/me/drafts/%s", c.config.GmailBaseURL, draftID)
	req, err := http.NewRequestWithContext(ctx, http.MethodPut, urlStr, bytes.NewReader(reqBody))
	if err != nil {
		return nil, err
	}
	req.Header.Set("Authorization", "Bearer "+accessToken)
	req.Header.Set("Content-Type", "application/json")

	resp, err := c.httpClient.Do(req)
	if err != nil {
		return nil, err
	}
	defer resp.Body.Close()

	if resp.StatusCode != http.StatusOK {
		b, _ := io.ReadAll(resp.Body)
		return nil, fmt.Errorf("gmail: update draft error (HTTP %d): %s", resp.StatusCode, string(b))
	}

	return &domain.EmailMessage{
		AccountID: account.ID,
		OrgID:     account.OrgID,
		Subject:   input.Subject,
		BodyText:  &input.BodyText,
		BodyHTML:  &input.BodyHTML,
		IsDraft:   true,
	}, nil
}

// SendDraft sends an existing draft
func (c *Client) SendDraft(ctx context.Context, account *domain.EmailAccount, draftID string, accessToken string) error {
	reqBody, _ := json.Marshal(map[string]string{"id": draftID})
	urlStr := fmt.Sprintf("%s/me/drafts/send", c.config.GmailBaseURL)
	req, err := http.NewRequestWithContext(ctx, http.MethodPost, urlStr, bytes.NewReader(reqBody))
	if err != nil {
		return err
	}
	req.Header.Set("Authorization", "Bearer "+accessToken)
	req.Header.Set("Content-Type", "application/json")

	resp, err := c.httpClient.Do(req)
	if err != nil {
		return err
	}
	defer resp.Body.Close()

	if resp.StatusCode != http.StatusOK {
		b, _ := io.ReadAll(resp.Body)
		return fmt.Errorf("gmail: send draft error (HTTP %d): %s", resp.StatusCode, string(b))
	}
	return nil
}

// DeleteDraft removes a draft from Gmail
func (c *Client) DeleteDraft(ctx context.Context, account *domain.EmailAccount, draftID string, accessToken string) error {
	urlStr := fmt.Sprintf("%s/me/drafts/%s", c.config.GmailBaseURL, draftID)
	req, err := http.NewRequestWithContext(ctx, http.MethodDelete, urlStr, nil)
	if err != nil {
		return err
	}
	req.Header.Set("Authorization", "Bearer "+accessToken)

	resp, err := c.httpClient.Do(req)
	if err != nil {
		return err
	}
	defer resp.Body.Close()

	if resp.StatusCode != http.StatusNoContent && resp.StatusCode != http.StatusOK {
		b, _ := io.ReadAll(resp.Body)
		return fmt.Errorf("gmail: delete draft error (HTTP %d): %s", resp.StatusCode, string(b))
	}
	return nil
}

// CreateWatch registers a Google Cloud Pub/Sub topic subscription via Gmail users.watch
func (c *Client) CreateWatch(ctx context.Context, topicName string, labelIDs []string, accessToken string) (string, time.Time, error) {
	reqData := map[string]interface{}{
		"topicName": topicName,
	}
	if len(labelIDs) > 0 {
		reqData["labelIds"] = labelIDs
	}
	body, _ := json.Marshal(reqData)

	urlStr := fmt.Sprintf("%s/me/watch", c.config.GmailBaseURL)
	req, err := http.NewRequestWithContext(ctx, http.MethodPost, urlStr, bytes.NewReader(body))
	if err != nil {
		return "", time.Time{}, err
	}
	req.Header.Set("Authorization", "Bearer "+accessToken)
	req.Header.Set("Content-Type", "application/json")

	resp, err := c.httpClient.Do(req)
	if err != nil {
		return "", time.Time{}, err
	}
	defer resp.Body.Close()

	if resp.StatusCode != http.StatusOK {
		b, _ := io.ReadAll(resp.Body)
		return "", time.Time{}, fmt.Errorf("gmail: watch error (HTTP %d): %s", resp.StatusCode, string(b))
	}

	var res struct {
		HistoryID  string `json:"historyId"`
		Expiration string `json:"expiration"`
	}
	if err := json.NewDecoder(resp.Body).Decode(&res); err != nil {
		return "", time.Time{}, err
	}

	expMs, _ := strconv.ParseInt(res.Expiration, 10, 64)
	var expTime time.Time
	if expMs > 0 {
		expTime = time.UnixMilli(expMs)
	} else {
		expTime = time.Now().Add(7 * 24 * time.Hour) // Gmail watch default is 7 days
	}

	return res.HistoryID, expTime, nil
}

// StopWatch stops push notifications on a mailbox
func (c *Client) StopWatch(ctx context.Context, accessToken string) error {
	urlStr := fmt.Sprintf("%s/me/stop", c.config.GmailBaseURL)
	req, err := http.NewRequestWithContext(ctx, http.MethodPost, urlStr, nil)
	if err != nil {
		return err
	}
	req.Header.Set("Authorization", "Bearer "+accessToken)

	resp, err := c.httpClient.Do(req)
	if err != nil {
		return err
	}
	defer resp.Body.Close()

	if resp.StatusCode != http.StatusNoContent && resp.StatusCode != http.StatusOK {
		b, _ := io.ReadAll(resp.Body)
		return fmt.Errorf("gmail: stop watch error (HTTP %d): %s", resp.StatusCode, string(b))
	}
	return nil
}

// ── Helper Utilities ──

func parseAddress(raw string) (name string, email string) {
	if raw == "" {
		return "", ""
	}
	addr, err := mail.ParseAddress(raw)
	if err != nil {
		return "", raw
	}
	return addr.Name, addr.Address
}

func parseAddressList(raw string) []domain.EmailAddressPair {
	if raw == "" {
		return nil
	}
	addrs, err := mail.ParseAddressList(raw)
	if err != nil {
		return []domain.EmailAddressPair{{Email: raw}}
	}
	res := make([]domain.EmailAddressPair, 0, len(addrs))
	for _, a := range addrs {
		res = append(res, domain.EmailAddressPair{Name: a.Name, Email: a.Address})
	}
	return res
}

// gmailPart is one MIME part of a Gmail message. Parts nest: an email with a file is
// multipart/mixed holding a multipart/alternative (text + HTML) and the file.
type gmailPart struct {
	PartID   string `json:"partId"`
	MimeType string `json:"mimeType"`
	Filename string `json:"filename"`
	Headers  []struct {
		Name  string `json:"name"`
		Value string `json:"value"`
	} `json:"headers"`
	Body struct {
		AttachmentID string `json:"attachmentId"`
		Size         int    `json:"size"`
		Data         string `json:"data"`
	} `json:"body"`
	Parts []gmailPart `json:"parts"`
}

func (p gmailPart) header(name string) string {
	for _, h := range p.Headers {
		if strings.EqualFold(h.Name, name) {
			return h.Value
		}
	}
	return ""
}

// decodeGmailData reads Gmail's base64url body data, padded or not.
func decodeGmailData(data string) []byte {
	if b, err := base64.URLEncoding.DecodeString(data); err == nil {
		return b
	}
	b, _ := base64.RawURLEncoding.DecodeString(data)
	return b
}

// walkParts collects the first plain-text and HTML bodies and every file part.
// A file's provider id is its partId: Gmail's attachmentId changes between fetches.
func walkParts(p gmailPart, text, html *string, atts *[]domain.EmailAttachment) {
	if p.Filename != "" && (p.Body.AttachmentID != "" || p.Body.Data != "") {
		cid := strings.Trim(p.header("Content-ID"), "<> ")
		att := domain.EmailAttachment{
			ProviderAttachmentID: p.PartID,
			FileName:             p.Filename,
			ContentType:          p.MimeType,
			SizeBytes:            int64(p.Body.Size),
			IsInline:             cid != "" && strings.HasPrefix(strings.ToLower(p.header("Content-Disposition")), "inline"),
		}
		if cid != "" {
			att.ContentID = &cid
		}
		*atts = append(*atts, att)
		return
	}
	if p.Body.Data != "" {
		switch {
		case strings.HasPrefix(p.MimeType, "text/html") && *html == "":
			*html = string(decodeGmailData(p.Body.Data))
		case strings.HasPrefix(p.MimeType, "text/plain") && *text == "":
			*text = string(decodeGmailData(p.Body.Data))
		}
	}
	for _, child := range p.Parts {
		walkParts(child, text, html, atts)
	}
}

// findPart returns the part with the given partId.
func findPart(p gmailPart, partID string) (gmailPart, bool) {
	if p.PartID == partID {
		return p, true
	}
	for _, child := range p.Parts {
		if found, ok := findPart(child, partID); ok {
			return found, true
		}
	}
	return gmailPart{}, false
}

// maxAttachmentBytes: Gmail's own limit is 25 MB; anything bigger is refused.
const maxAttachmentBytes = 35 << 20

// GetAttachmentContent downloads one received file. It re-reads the message to find the
// part's current attachmentId, then fetches the file itself.
func (c *Client) GetAttachmentContent(ctx context.Context, msgID, partID, accessToken string) ([]byte, error) {
	var msg struct {
		Payload gmailPart `json:"payload"`
	}
	if err := c.getJSON(ctx, fmt.Sprintf("%s/me/messages/%s?format=full", c.config.GmailBaseURL, url.PathEscape(msgID)), accessToken, &msg); err != nil {
		return nil, err
	}
	part, ok := findPart(msg.Payload, partID)
	if !ok {
		return nil, domain.ErrAttachmentNotFound
	}
	if part.Body.AttachmentID == "" {
		return decodeGmailData(part.Body.Data), nil
	}
	var body struct {
		Data string `json:"data"`
	}
	if err := c.getJSON(ctx, fmt.Sprintf("%s/me/messages/%s/attachments/%s", c.config.GmailBaseURL, url.PathEscape(msgID), url.PathEscape(part.Body.AttachmentID)), accessToken, &body); err != nil {
		return nil, err
	}
	return decodeGmailData(body.Data), nil
}

func (c *Client) getJSON(ctx context.Context, urlStr, accessToken string, out any) error {
	req, err := http.NewRequestWithContext(ctx, http.MethodGet, urlStr, nil)
	if err != nil {
		return err
	}
	req.Header.Set("Authorization", "Bearer "+accessToken)
	resp, err := c.httpClient.Do(req)
	if err != nil {
		return err
	}
	defer resp.Body.Close()
	if resp.StatusCode != http.StatusOK {
		b, _ := io.ReadAll(io.LimitReader(resp.Body, 2048))
		return fmt.Errorf("gmail request failed (HTTP %d): %s", resp.StatusCode, string(b))
	}
	// base64 makes the JSON about a third bigger than the file.
	return json.NewDecoder(io.LimitReader(resp.Body, maxAttachmentBytes*4/3+4096)).Decode(out)
}

// headerValue drops line breaks so a value cannot add headers of its own.
func headerValue(v string) string {
	return strings.TrimSpace(strings.NewReplacer("\r", " ", "\n", " ").Replace(v))
}

// gmailMessage is the Gmail API message body; threadId keeps a reply in its conversation.
func gmailMessage(raw string, input provider.OutboundMessageInput) map[string]string {
	m := map[string]string{"raw": raw}
	if input.ProviderThreadID != "" {
		m["threadId"] = input.ProviderThreadID
	}
	return m
}

func buildRFC2822Message(fromEmail string, input provider.OutboundMessageInput) ([]byte, error) {
	var buf bytes.Buffer
	buf.WriteString(fmt.Sprintf("From: %s\r\n", fromEmail))

	if len(input.ToRecipients) > 0 {
		var toList []string
		for _, to := range input.ToRecipients {
			if to.Name != "" {
				toList = append(toList, fmt.Sprintf("%s <%s>", mime.QEncoding.Encode("utf-8", to.Name), to.Email))
			} else {
				toList = append(toList, to.Email)
			}
		}
		buf.WriteString(fmt.Sprintf("To: %s\r\n", strings.Join(toList, ", ")))
	}

	if len(input.CCRecipients) > 0 {
		var ccList []string
		for _, cc := range input.CCRecipients {
			if cc.Name != "" {
				ccList = append(ccList, fmt.Sprintf("%s <%s>", mime.QEncoding.Encode("utf-8", cc.Name), cc.Email))
			} else {
				ccList = append(ccList, cc.Email)
			}
		}
		buf.WriteString(fmt.Sprintf("Cc: %s\r\n", strings.Join(ccList, ", ")))
	}

	buf.WriteString(fmt.Sprintf("Subject: %s\r\n", mime.QEncoding.Encode("utf-8", input.Subject)))
	if id := headerValue(input.InReplyTo); id != "" {
		buf.WriteString(fmt.Sprintf("In-Reply-To: %s\r\n", id))
		refs := headerValue(input.References)
		if refs == "" {
			refs = id
		}
		buf.WriteString(fmt.Sprintf("References: %s\r\n", refs))
	}
	buf.WriteString("MIME-Version: 1.0\r\n")

	// Plain text or HTML multipart
	if input.BodyHTML != "" && input.BodyText != "" {
		boundary := "----=_Part_" + strconv.FormatInt(time.Now().UnixNano(), 10)
		buf.WriteString(fmt.Sprintf("Content-Type: multipart/alternative; boundary=\"%s\"\r\n\r\n", boundary))

		buf.WriteString(fmt.Sprintf("--%s\r\n", boundary))
		buf.WriteString("Content-Type: text/plain; charset=utf-8\r\n\r\n")
		buf.WriteString(input.BodyText + "\r\n\r\n")

		buf.WriteString(fmt.Sprintf("--%s\r\n", boundary))
		buf.WriteString("Content-Type: text/html; charset=utf-8\r\n\r\n")
		buf.WriteString(input.BodyHTML + "\r\n\r\n")

		buf.WriteString(fmt.Sprintf("--%s--\r\n", boundary))
	} else if input.BodyHTML != "" {
		buf.WriteString("Content-Type: text/html; charset=utf-8\r\n\r\n")
		buf.WriteString(input.BodyHTML)
	} else {
		buf.WriteString("Content-Type: text/plain; charset=utf-8\r\n\r\n")
		buf.WriteString(input.BodyText)
	}

	return buf.Bytes(), nil
}
