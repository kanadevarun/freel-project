package gmail

import (
	"bytes"
	"context"
	"encoding/base64"
	"encoding/json"
	"fmt"
	"io"
	"net/http"
	"strings"
	"testing"
	"time"

	"github.com/freel/backend/internal/communications/domain"
	"github.com/freel/backend/internal/communications/provider"
	"github.com/stretchr/testify/assert"
	"github.com/stretchr/testify/require"
)

type mockHTTPClient struct {
	handler func(req *http.Request) (*http.Response, error)
}

func (m *mockHTTPClient) Do(req *http.Request) (*http.Response, error) {
	return m.handler(req)
}

func jsonResponse(status int, body interface{}) *http.Response {
	b, _ := json.Marshal(body)
	return &http.Response{
		StatusCode: status,
		Body:       io.NopCloser(bytes.NewReader(b)),
		Header:     make(http.Header),
	}
}

func TestGmail_ConfigAndPKCE(t *testing.T) {
	cfg := &Config{
		ClientID:     "google-client-123",
		ClientSecret: "google-secret-456",
		RedirectURI:  "http://localhost:8080/api/v1/communications/oauth/gmail/callback",
		AuthURL:      DefaultGoogleAuthURL,
		TokenURL:     DefaultGoogleTokenURL,
		Scopes:       []string{"https://www.googleapis.com/auth/gmail.readonly"},
	}

	assert.True(t, cfg.IsConfigured())

	verifier, challenge, err := GeneratePKCEPair()
	require.NoError(t, err)
	assert.NotEmpty(t, verifier)
	assert.NotEmpty(t, challenge)

	authURL := cfg.BuildAuthURL("test-state", challenge)
	assert.Contains(t, authURL, "client_id=google-client-123")
	assert.Contains(t, authURL, "state=test-state")
	assert.Contains(t, authURL, "code_challenge="+challenge)
	assert.Contains(t, authURL, "code_challenge_method=S256")
}

func TestGmail_ExchangeCode(t *testing.T) {
	cfg := &Config{
		ClientID:     "test-client",
		ClientSecret: "test-secret",
		RedirectURI:  "http://localhost/cb",
		TokenURL:     "http://mock-token",
	}

	mockHC := &mockHTTPClient{
		handler: func(req *http.Request) (*http.Response, error) {
			if strings.Contains(req.URL.String(), "userinfo") {
				return jsonResponse(200, map[string]string{
					"id":    "g-user-123",
					"email": "logistics.user@example.com",
					"name":  "Logistics User",
				}), nil
			}
			return jsonResponse(200, map[string]interface{}{
				"access_token":  "mock-access-token",
				"refresh_token": "mock-refresh-token",
				"token_type":    "Bearer",
				"expires_in":    3600,
				"scope":         "gmail.readonly gmail.send",
			}), nil
		},
	}

	p := NewGmailProvider(cfg, mockHC)
	tokens, err := p.ExchangeCode(context.Background(), "auth-code", "verifier-token")
	require.NoError(t, err)
	assert.Equal(t, "mock-access-token", tokens.AccessToken)
	assert.Equal(t, "mock-refresh-token", tokens.RefreshToken)
	assert.Equal(t, "logistics.user@example.com", tokens.AccountEmail)
	assert.Equal(t, "Logistics User", tokens.AccountName)
	assert.Equal(t, "g-user-123", tokens.ProviderID)
}

func TestGmail_RefreshToken(t *testing.T) {
	cfg := &Config{
		ClientID:     "test-client",
		ClientSecret: "test-secret",
		TokenURL:     "http://mock-token",
	}

	mockHC := &mockHTTPClient{
		handler: func(req *http.Request) (*http.Response, error) {
			return jsonResponse(200, map[string]interface{}{
				"access_token": "new-access-token",
				"expires_in":   1800,
				"scope":        "gmail.readonly",
			}), nil
		},
	}

	p := NewGmailProvider(cfg, mockHC)
	tokens, err := p.RefreshToken(context.Background(), "existing-refresh-token")
	require.NoError(t, err)
	assert.Equal(t, "new-access-token", tokens.AccessToken)
	assert.Equal(t, "existing-refresh-token", tokens.RefreshToken)
}

func TestGmail_FetchFolders(t *testing.T) {
	cfg := &Config{GmailBaseURL: "http://mock-gmail"}
	mockHC := &mockHTTPClient{
		handler: func(req *http.Request) (*http.Response, error) {
			return jsonResponse(200, map[string]interface{}{
				"labels": []map[string]interface{}{
					{"id": "INBOX", "name": "INBOX", "messagesTotal": 42, "messagesUnread": 3},
					{"id": "SENT", "name": "SENT", "messagesTotal": 20, "messagesUnread": 0},
					{"id": "DRAFT", "name": "DRAFT", "messagesTotal": 2, "messagesUnread": 0},
					{"id": "TRASH", "name": "TRASH", "messagesTotal": 5, "messagesUnread": 0},
					{"id": "CustomRFQ", "name": "Ocean RFQs", "messagesTotal": 10, "messagesUnread": 1},
				},
			}), nil
		},
	}

	p := NewGmailProvider(cfg, mockHC)
	acct := &domain.EmailAccount{ID: 1, OrgID: 100}
	folders, err := p.FetchFolders(context.Background(), acct, "token")
	require.NoError(t, err)
	assert.Len(t, folders, 5)

	folderMap := make(map[string]domain.EmailFolder)
	for _, f := range folders {
		folderMap[f.ProviderFolderID] = f
	}

	assert.Equal(t, domain.FolderTypeInbox, folderMap["INBOX"].FolderType)
	assert.Equal(t, "Inbox", folderMap["INBOX"].DisplayName)
	assert.Equal(t, 42, folderMap["INBOX"].TotalItemCount)
	assert.Equal(t, 3, folderMap["INBOX"].UnreadItemCount)

	assert.Equal(t, domain.FolderTypeSent, folderMap["SENT"].FolderType)
	assert.Equal(t, domain.FolderTypeCustom, folderMap["CustomRFQ"].FolderType)
}

func TestGmail_FetchDeltaMessages_HistoryAPI(t *testing.T) {
	cfg := &Config{GmailBaseURL: "http://mock-gmail"}
	mockHC := &mockHTTPClient{
		handler: func(req *http.Request) (*http.Response, error) {
			if strings.Contains(req.URL.String(), "/history") {
				return jsonResponse(200, map[string]interface{}{
					"historyId": "9999",
					"history": []map[string]interface{}{
						{
							"id": "1",
							"messagesAdded": []map[string]interface{}{
								{"message": map[string]string{"id": "msg-001", "threadId": "th-001"}},
							},
							"messagesDeleted": []map[string]interface{}{
								{"message": map[string]string{"id": "msg-old"}},
							},
						},
					},
				}), nil
			}
			// FetchMessageDetail
			return jsonResponse(200, map[string]interface{}{
				"id":           "msg-001",
				"threadId":     "th-001",
				"snippet":      "Looking for container rates from Shanghai to Rotterdam",
				"internalDate": "1700000000000",
				"payload": map[string]interface{}{
					"mimeType": "text/plain",
					"headers": []map[string]string{
						{"name": "Subject", "value": "RFQ: 2x40HC Shanghai to Rotterdam"},
						{"name": "From", "value": "Customer Shipper <shipper@acme.com>"},
					},
					"body": map[string]string{
						"data": base64.URLEncoding.EncodeToString([]byte("Please quote 2x40HC FOB Shanghai to Rotterdam")),
					},
				},
			}), nil
		},
	}

	p := NewGmailProvider(cfg, mockHC)
	acct := &domain.EmailAccount{ID: 1, OrgID: 100}
	batch, err := p.FetchDeltaMessages(context.Background(), acct, "INBOX", "8888", "token")
	require.NoError(t, err)
	assert.Equal(t, "9999", batch.DeltaLink)
	assert.Len(t, batch.Messages, 1)
	assert.Equal(t, "RFQ: 2x40HC Shanghai to Rotterdam", batch.Messages[0].Subject)
	assert.Equal(t, "shipper@acme.com", batch.Messages[0].SenderEmail)
	assert.Contains(t, batch.DeletedIDs, "msg-old")
}

func TestGmail_FetchDeltaMessages_ResyncOn410(t *testing.T) {
	cfg := &Config{GmailBaseURL: "http://mock-gmail"}
	mockHC := &mockHTTPClient{
		handler: func(req *http.Request) (*http.Response, error) {
			return jsonResponse(410, map[string]string{"error": "historyId is too old"}), nil
		},
	}

	p := NewGmailProvider(cfg, mockHC)
	acct := &domain.EmailAccount{ID: 1, OrgID: 100}
	batch, err := p.FetchDeltaMessages(context.Background(), acct, "INBOX", "outdated-history", "token")
	require.NoError(t, err)
	assert.True(t, batch.ResyncNeeded)
}

func TestGmail_SendEmail(t *testing.T) {
	cfg := &Config{GmailBaseURL: "http://mock-gmail"}
	mockHC := &mockHTTPClient{
		handler: func(req *http.Request) (*http.Response, error) {
			assert.Equal(t, http.MethodPost, req.Method)
			return jsonResponse(200, map[string]string{
				"id":       "sent-msg-123",
				"threadId": "sent-th-456",
			}), nil
		},
	}

	p := NewGmailProvider(cfg, mockHC)
	acct := &domain.EmailAccount{ID: 1, OrgID: 100, EmailAddress: "operator@freel.com"}
	input := provider.OutboundMessageInput{
		Subject:      "Quotation #10294 Details",
		BodyText:     "Attached is the ocean freight quote.",
		ToRecipients: []domain.EmailAddressPair{{Name: "Shipper", Email: "shipper@client.com"}},
	}
	sent, err := p.SendEmail(context.Background(), acct, input, "token")
	require.NoError(t, err)
	assert.Equal(t, "sent-msg-123", sent.ProviderMessageID)
	assert.Equal(t, "sent-th-456", sent.ProviderThreadID)
	assert.Equal(t, "operator@freel.com", sent.SenderEmail)
}

func TestGmail_DraftLifecycle(t *testing.T) {
	cfg := &Config{GmailBaseURL: "http://mock-gmail"}
	mockHC := &mockHTTPClient{
		handler: func(req *http.Request) (*http.Response, error) {
			if req.Method == http.MethodPost {
				return jsonResponse(200, map[string]interface{}{
					"id": "draft-777",
					"message": map[string]string{
						"id":       "draft-msg-888",
						"threadId": "draft-th-999",
					},
				}), nil
			}
			if req.Method == http.MethodDelete {
				return &http.Response{StatusCode: 204, Body: io.NopCloser(bytes.NewReader(nil))}, nil
			}
			return jsonResponse(200, map[string]string{"status": "ok"}), nil
		},
	}

	p := NewGmailProvider(cfg, mockHC)
	acct := &domain.EmailAccount{ID: 1, OrgID: 100, EmailAddress: "op@freel.com"}
	draft, err := p.CreateDraft(context.Background(), acct, provider.OutboundMessageInput{
		Subject:  "Draft RFQ Review",
		BodyText: "Draft content",
	}, "token")
	require.NoError(t, err)
	assert.Equal(t, "draft-msg-888", draft.ProviderMessageID)

	err = p.DeleteDraft(context.Background(), acct, "draft-777", "token")
	require.NoError(t, err)
}

func TestGmail_WatchSubscription(t *testing.T) {
	cfg := &Config{GmailBaseURL: "http://mock-gmail"}
	mockHC := &mockHTTPClient{
		handler: func(req *http.Request) (*http.Response, error) {
			return jsonResponse(200, map[string]string{
				"historyId":  "12345",
				"expiration": fmt.Sprintf("%d", time.Now().Add(7*24*time.Hour).UnixMilli()),
			}), nil
		},
	}

	p := NewGmailProvider(cfg, mockHC)
	acct := &domain.EmailAccount{ID: 1, OrgID: 100, EmailAddress: "watch@freel.com"}
	sub, err := p.CreateMailboxSubscription(context.Background(), acct, "INBOX", "http://notify", "client-state", time.Now().Add(7*24*time.Hour), "token")
	require.NoError(t, err)
	assert.Equal(t, "watch-watch@freel.com", sub.SubscriptionID)
	assert.Equal(t, "12345", sub.Resource)
}
