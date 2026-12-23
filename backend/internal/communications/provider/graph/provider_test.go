package graph

import (
	"context"
	"net/http"
	"net/http/httptest"
	"testing"

	"github.com/freel/backend/internal/communications/domain"
	"github.com/stretchr/testify/assert"
	"github.com/stretchr/testify/require"
)

func TestMicrosoftGraphProvider_ExchangeCode_Success(t *testing.T) {
	var tokenEndpointHit bool
	var meEndpointHit bool

	ts := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		w.Header().Set("Content-Type", "application/json")

		if r.URL.Path == "/oauth2/v2.0/token" {
			tokenEndpointHit = true
			assert.Equal(t, http.MethodPost, r.Method)
			_ = r.ParseForm()
			assert.Equal(t, "test-client-id", r.Form.Get("client_id"))
			assert.Equal(t, "auth-code-123", r.Form.Get("code"))
			assert.Equal(t, "verifier-456", r.Form.Get("code_verifier"))
			assert.Equal(t, "authorization_code", r.Form.Get("grant_type"))

			w.WriteHeader(http.StatusOK)
			_, _ = w.Write([]byte(`{
				"token_type": "Bearer",
				"scope": "User.Read Mail.ReadWrite offline_access",
				"expires_in": 3600,
				"access_token": "graph-access-token-999",
				"refresh_token": "graph-refresh-token-888"
			}`))
			return
		}

		if r.URL.Path == "/me" {
			meEndpointHit = true
			assert.Equal(t, "Bearer graph-access-token-999", r.Header.Get("Authorization"))

			w.WriteHeader(http.StatusOK)
			_, _ = w.Write([]byte(`{
				"id": "azure-user-007",
				"displayName": "Sarah Connor",
				"mail": "sarah.connor@freel-freight.com"
			}`))
			return
		}

		http.NotFound(w, r)
	}))
	defer ts.Close()

	cfg := &Config{
		ClientID:     "test-client-id",
		ClientSecret: "test-client-secret",
		RedirectURI:  "http://localhost:8080/callback",
		Authority:    ts.URL,
		Scopes:       []string{"User.Read", "Mail.ReadWrite"},
		GraphURL:     ts.URL,
	}

	client := NewGraphClient(ts.URL, ts.Client())
	p := NewMicrosoftGraphProvider(cfg, client)
	p.httpClient = ts.Client()

	tokenResult, err := p.ExchangeCode(context.Background(), "auth-code-123", "verifier-456")
	require.NoError(t, err)

	assert.True(t, tokenEndpointHit)
	assert.True(t, meEndpointHit)
	assert.Equal(t, "graph-access-token-999", tokenResult.AccessToken)
	assert.Equal(t, "graph-refresh-token-888", tokenResult.RefreshToken)
	assert.Equal(t, "sarah.connor@freel-freight.com", tokenResult.AccountEmail)
	assert.Equal(t, "Sarah Connor", tokenResult.AccountName)
	assert.Equal(t, "azure-user-007", tokenResult.ProviderID)
	assert.Contains(t, tokenResult.Scopes, "Mail.ReadWrite")
}

func TestMicrosoftGraphProvider_RefreshToken_Success(t *testing.T) {
	ts := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		w.Header().Set("Content-Type", "application/json")
		if r.URL.Path == "/oauth2/v2.0/token" {
			_ = r.ParseForm()
			assert.Equal(t, "refresh_token", r.Form.Get("grant_type"))
			assert.Equal(t, "old-refresh-token", r.Form.Get("refresh_token"))

			w.WriteHeader(http.StatusOK)
			_, _ = w.Write([]byte(`{
				"token_type": "Bearer",
				"scope": "User.Read Mail.ReadWrite offline_access",
				"expires_in": 7200,
				"access_token": "new-access-token",
				"refresh_token": "rotated-refresh-token"
			}`))
			return
		}
		http.NotFound(w, r)
	}))
	defer ts.Close()

	cfg := &Config{
		ClientID:    "client-id",
		RedirectURI: "http://localhost:8080/callback",
		Authority:   ts.URL,
		Scopes:      []string{"User.Read"},
		GraphURL:    ts.URL,
	}

	p := NewMicrosoftGraphProvider(cfg, nil)
	p.httpClient = ts.Client()

	refreshed, err := p.RefreshToken(context.Background(), "old-refresh-token")
	require.NoError(t, err)

	assert.Equal(t, "new-access-token", refreshed.AccessToken)
	assert.Equal(t, "rotated-refresh-token", refreshed.RefreshToken)
	assert.Equal(t, 7200, refreshed.ExpiresIn)
}

func TestMicrosoftGraphProvider_TokenError_InvalidGrant(t *testing.T) {
	ts := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		w.Header().Set("Content-Type", "application/json")
		w.WriteHeader(http.StatusBadRequest)
		_, _ = w.Write([]byte(`{
			"error": "invalid_grant",
			"error_description": "AADSTS70008: The provided authorization code or refresh token has expired or is invalid."
		}`))
	}))
	defer ts.Close()

	cfg := &Config{
		ClientID:    "client-id",
		RedirectURI: "http://localhost:8080/callback",
		Authority:   ts.URL,
	}

	p := NewMicrosoftGraphProvider(cfg, nil)
	p.httpClient = ts.Client()

	_, err := p.ExchangeCode(context.Background(), "bad-code", "bad-verifier")
	assert.Error(t, err)
	assert.Contains(t, err.Error(), "invalid_grant")
	assert.Contains(t, err.Error(), "AADSTS70008")
}

func TestMicrosoftGraphProvider_FetchFolders(t *testing.T) {
	ts := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		w.Header().Set("Content-Type", "application/json")
		w.WriteHeader(http.StatusOK)
		_, _ = w.Write([]byte(`{
			"value": [
				{"id": "graph-fld-inbox", "displayName": "Inbox", "wellKnownName": "inbox", "unreadItemCount": 5, "totalItemCount": 20},
				{"id": "graph-fld-sent", "displayName": "Sent Items", "wellKnownName": "sentitems", "unreadItemCount": 0, "totalItemCount": 50}
			]
		}`))
	}))
	defer ts.Close()

	cfg := &Config{Authority: ts.URL, GraphURL: ts.URL}
	client := NewGraphClient(ts.URL, ts.Client())
	p := NewMicrosoftGraphProvider(cfg, client)

	account := &domain.EmailAccount{
		ID:    101,
		OrgID: 202,
	}

	folders, err := p.FetchFolders(context.Background(), account, "mock-token")
	require.NoError(t, err)
	assert.Len(t, folders, 2)

	assert.Equal(t, int64(101), folders[0].AccountID)
	assert.Equal(t, int64(202), folders[0].OrgID)
	assert.Equal(t, "graph-fld-inbox", folders[0].ProviderFolderID)
	assert.Equal(t, domain.FolderTypeInbox, folders[0].FolderType)
	assert.Equal(t, 5, folders[0].UnreadItemCount)

	assert.Equal(t, domain.FolderTypeSent, folders[1].FolderType)
}
