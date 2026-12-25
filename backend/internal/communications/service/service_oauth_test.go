package service_test

import (
	"context"
	"testing"
	"time"

	"github.com/freel/backend/internal/communications/domain"
	"github.com/freel/backend/internal/communications/provider"
	"github.com/freel/backend/internal/communications/provider/graph"
	"github.com/freel/backend/internal/communications/service"
	"github.com/freel/backend/internal/middleware"
	"github.com/stretchr/testify/assert"
	"github.com/stretchr/testify/require"
)

type mockOAuthProvider struct {
	name          string
	configured    bool
	tokenResult   *provider.TokenResult
	refreshResult *provider.TokenResult
	exchangeErr   error
	refreshErr    error
	folders       []domain.EmailFolder
}

func (m *mockOAuthProvider) Name() string {
	if m.name != "" {
		return m.name
	}
	return "OUTLOOK"
}

func (m *mockOAuthProvider) GetAuthURL(state string, codeChallenge string) string {
	if !m.configured {
		return ""
	}
	return "https://login.microsoftonline.com/common/oauth2/v2.0/authorize?state=" + state + "&code_challenge=" + codeChallenge
}

func (m *mockOAuthProvider) ExchangeCode(ctx context.Context, code string, codeVerifier string) (*provider.TokenResult, error) {
	if m.exchangeErr != nil {
		return nil, m.exchangeErr
	}
	return m.tokenResult, nil
}

func (m *mockOAuthProvider) RefreshToken(ctx context.Context, refreshToken string) (*provider.TokenResult, error) {
	if m.refreshErr != nil {
		return nil, m.refreshErr
	}
	return m.refreshResult, nil
}

func (m *mockOAuthProvider) FetchFolders(ctx context.Context, account *domain.EmailAccount, accessToken string) ([]domain.EmailFolder, error) {
	return m.folders, nil
}

func (m *mockOAuthProvider) FetchDeltaMessages(ctx context.Context, account *domain.EmailAccount, folderID string, cursor string, accessToken string) (*provider.DeltaBatch, error) {
	return &provider.DeltaBatch{}, nil
}

func TestService_OAuthLifecycle(t *testing.T) {
	repo := newMockRepo()
	registry := provider.NewRegistry()
	mockP := &mockOAuthProvider{
		name:       "OUTLOOK",
		configured: true,
		tokenResult: &provider.TokenResult{
			AccessToken:  "mock-access-token-111",
			RefreshToken: "mock-refresh-token-222",
			TokenType:    "Bearer",
			ExpiresIn:    3600,
			ExpiresAt:    time.Now().Add(1 * time.Hour),
			Scopes:       []string{"User.Read", "Mail.ReadWrite"},
			AccountEmail: "dispatcher@freel-logistics.com",
			AccountName:  "Freight Dispatcher",
			ProviderID:   "azure-obj-777",
		},
		folders: []domain.EmailFolder{
			{DisplayName: "Inbox", FolderType: domain.FolderTypeInbox},
		},
	}
	registry.Register(mockP)

	stateStore := graph.NewMemoryStateStore()
	cipher := service.NewTokenCipher("0123456789abcdef0123456789abcdef") // 32-byte key
	svc := service.NewService(repo, registry, cipher, stateStore)

	ctx := context.WithValue(context.Background(), middleware.UserContextKey, &middleware.UserContext{
		OrgID:  1001,
		UserID: 501,
		Role:   "OPERATIONS",
	})

	t.Run("GetOAuthStatus", func(t *testing.T) {
		status := svc.GetOAuthStatus("OUTLOOK")
		assert.True(t, status["configured"].(bool))
		assert.Equal(t, "OUTLOOK", status["provider"])

		unregStatus := svc.GetOAuthStatus("UNKNOWN_PROVIDER")
		assert.False(t, unregStatus["configured"].(bool))
	})

	var stateToken string

	t.Run("InitiateOAuth generates secure URL with state and PKCE", func(t *testing.T) {
		authURL, err := svc.InitiateOAuth(ctx, "OUTLOOK", domain.AccessLevelPrivate, nil)
		require.NoError(t, err)
		assert.NotEmpty(t, authURL)
		assert.Contains(t, authURL, "state=")
		assert.Contains(t, authURL, "code_challenge=")

		// Extract state token from URL
		// URL is: https://login.microsoftonline.com/common/oauth2/v2.0/authorize?state={token}&code_challenge={challenge}
		parts := authURL[len("https://login.microsoftonline.com/common/oauth2/v2.0/authorize?state="):]
		for i, c := range parts {
			if c == '&' {
				stateToken = parts[:i]
				break
			}
		}
		require.NotEmpty(t, stateToken)
	})

	t.Run("CompleteOAuth succeeds, encrypts tokens, and populates account", func(t *testing.T) {
		summary, err := svc.CompleteOAuth(ctx, "OUTLOOK", "auth-code-valid", stateToken)
		require.NoError(t, err)
		assert.Equal(t, "dispatcher@freel-logistics.com", summary.EmailAddress)
		assert.Equal(t, "Freight Dispatcher", summary.DisplayName)
		assert.Equal(t, "OUTLOOK", summary.Provider)
		assert.Equal(t, domain.AccessLevelPrivate, summary.AccessLevel)
		assert.Equal(t, domain.AccountStatusConnected, summary.Status)

		// Verify tokens were encrypted at rest in repository
		acc, err := repo.GetAccountByID(context.Background(), 1001, summary.ID)
		require.NoError(t, err)
		require.NotNil(t, acc.AccessTokenEncrypted)
		assert.NotEqual(t, "mock-access-token-111", *acc.AccessTokenEncrypted)

		// Decrypt to verify correct encryption
		decrypted, err := cipher.Decrypt(*acc.AccessTokenEncrypted)
		require.NoError(t, err)
		assert.Equal(t, "mock-access-token-111", decrypted)
	})

	t.Run("CompleteOAuth replay rejection (one-time consumption)", func(t *testing.T) {
		// Attempting to consume the same state again must fail (prevent CSRF / code replay)
		_, err := svc.CompleteOAuth(ctx, "OUTLOOK", "auth-code-valid", stateToken)
		assert.Error(t, err)
		assert.Contains(t, err.Error(), "invalid or expired oauth state")
	})

	t.Run("CompleteOAuth refuses a mailbox that is not a team member's email", func(t *testing.T) {
		repo.nonMemberEmails = []string{"dispatcher@freel-logistics.com"}
		defer func() { repo.nonMemberEmails = nil }()
		authURL, err := svc.InitiateOAuth(ctx, "OUTLOOK", domain.AccessLevelPrivate, nil)
		require.NoError(t, err)
		rest := authURL[len("https://login.microsoftonline.com/common/oauth2/v2.0/authorize?state="):]
		token := rest
		for i, c := range rest {
			if c == '&' {
				token = rest[:i]
				break
			}
		}
		_, err = svc.CompleteOAuth(ctx, "OUTLOOK", "auth-code-valid", token)
		assert.ErrorIs(t, err, domain.ErrMailboxNotTeamMember)
	})

	t.Run("CompleteOAuth with non-existent state fails", func(t *testing.T) {
		_, err := svc.CompleteOAuth(ctx, "OUTLOOK", "auth-code-valid", "random-fake-state-token")
		assert.Error(t, err)
		assert.Contains(t, err.Error(), "invalid or expired oauth state")
	})
}
