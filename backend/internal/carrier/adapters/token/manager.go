package token

import (
	"context"
	"crypto/sha256"
	"encoding/json"
	"fmt"
	"io"
	"net/http"
	"net/url"
	"strconv"
	"strings"
	"sync"
	"time"

	"github.com/freel/backend/internal/carrier/domain"
)

// AuthMethod defines the client credentials delivery method for OAuth2 token requests.
type AuthMethod string

const (
	// AuthMethodFormBody sends client_id and client_secret in the x-www-form-urlencoded body (RFC 6749 Section 4.4.2 default).
	AuthMethodFormBody AuthMethod = "FORM_BODY"

	// AuthMethodBasicAuth sends client_id and client_secret via HTTP Basic Authentication header (RFC 6749 Section 2.3.1).
	AuthMethodBasicAuth AuthMethod = "BASIC_AUTH"
)

// CachedToken stores access token data in memory.
type CachedToken struct {
	AccessToken string
	TokenType   string
	ExpiresAt   time.Time
}

// TokenManager provides thread-safe OAuth2 client-credentials token caching.
type TokenManager struct {
	mu     sync.RWMutex
	tokens map[string]*CachedToken
	client *http.Client
}

var (
	defaultTokenManager *TokenManager
	onceTokenMgr        sync.Once
)

// GetDefaultTokenManager returns the singleton token manager.
func GetDefaultTokenManager() *TokenManager {
	onceTokenMgr.Do(func() {
		defaultTokenManager = NewTokenManager(&http.Client{Timeout: 15 * time.Second})
	})
	return defaultTokenManager
}

// NewTokenManager constructs an independent TokenManager instance with a dedicated cache and HTTP client.
func NewTokenManager(client *http.Client) *TokenManager {
	if client == nil {
		client = &http.Client{Timeout: 15 * time.Second}
	}
	return &TokenManager{
		tokens: make(map[string]*CachedToken),
		client: client,
	}
}

// TokenRequest contains OAuth2 client credentials parameters.
type TokenRequest struct {
	TokenURL     string
	ClientID     string
	ClientSecret string
	Scope        string
	ProviderCode string
	Environment  domain.Environment

	// AuthMethod optionally specifies client authentication mechanism (defaults to AuthMethodFormBody).
	AuthMethod AuthMethod

	// Headers holds additional provider-specific headers (e.g. apikey).
	Headers map[string]string

	// QueryParams holds additional query parameters to append to the TokenURL (e.g. grant_type=client_credentials).
	QueryParams url.Values

	// KeyID optionally provides a custom differentiator for cache isolation.
	KeyID string
}

// CacheKey computes a safe, isolated key for token caching without leaking secrets.
func (r TokenRequest) CacheKey() string {
	provider := strings.ToUpper(strings.TrimSpace(r.ProviderCode))
	clientID := strings.TrimSpace(r.ClientID)
	env := r.Environment

	keyDifferentiator := strings.TrimSpace(r.KeyID)
	if r.Headers != nil {
		if apiKey, ok := r.Headers["apikey"]; ok && strings.TrimSpace(apiKey) != "" {
			h := sha256.Sum256([]byte(strings.TrimSpace(apiKey)))
			hashStr := fmt.Sprintf("%x", h[:4])
			if keyDifferentiator != "" {
				keyDifferentiator = fmt.Sprintf("%s:%s", keyDifferentiator, hashStr)
			} else {
				keyDifferentiator = hashStr
			}
		}
	}

	if keyDifferentiator != "" {
		return fmt.Sprintf("%s:%s:%s:%s", provider, clientID, keyDifferentiator, env)
	}

	return fmt.Sprintf("%s:%s:%s", provider, clientID, env)
}

type oauthTokenResponse struct {
	AccessToken string `json:"access_token"`
	TokenType   string `json:"token_type"`
	ExpiresIn   int64  `json:"-"`
}

func (r *oauthTokenResponse) UnmarshalJSON(data []byte) error {
	type Alias oauthTokenResponse
	aux := struct {
		RawExpiresIn interface{} `json:"expires_in"`
		*Alias
	}{
		Alias: (*Alias)(r),
	}
	if err := json.Unmarshal(data, &aux); err != nil {
		return err
	}

	switch v := aux.RawExpiresIn.(type) {
	case nil:
		r.ExpiresIn = 0
	case float64:
		if v < 0 {
			return fmt.Errorf("expires_in cannot be negative: %v", v)
		}
		r.ExpiresIn = int64(v)
	case int64:
		if v < 0 {
			return fmt.Errorf("expires_in cannot be negative: %v", v)
		}
		r.ExpiresIn = v
	case json.Number:
		i, err := v.Int64()
		if err != nil {
			return fmt.Errorf("invalid expires_in numeric value: %w", err)
		}
		if i < 0 {
			return fmt.Errorf("expires_in cannot be negative: %d", i)
		}
		r.ExpiresIn = i
	case string:
		vTrimmed := strings.TrimSpace(v)
		if vTrimmed == "" {
			r.ExpiresIn = 0
		} else {
			i, err := strconv.ParseInt(vTrimmed, 10, 64)
			if err != nil {
				return fmt.Errorf("invalid expires_in string representation %q: %w", v, err)
			}
			if i < 0 {
				return fmt.Errorf("expires_in cannot be negative: %d", i)
			}
			r.ExpiresIn = i
		}
	default:
		return fmt.Errorf("unsupported type for expires_in: %T", v)
	}

	return nil
}

// GetToken returns an active cached token or negotiates a fresh OAuth2 bearer token.
func (m *TokenManager) GetToken(ctx context.Context, req TokenRequest) (string, error) {
	cacheKey := req.CacheKey()

	// Check existing cached token under read lock
	m.mu.RLock()
	cached, exists := m.tokens[cacheKey]
	if exists && cached != nil && time.Now().Add(60*time.Second).Before(cached.ExpiresAt) {
		m.mu.RUnlock()
		return cached.AccessToken, nil
	}
	m.mu.RUnlock()

	// Acquire lock to request new token
	m.mu.Lock()
	defer m.mu.Unlock()

	// Double-check cache under write lock to prevent duplicate concurrent refresh requests
	if cached, exists := m.tokens[cacheKey]; exists && cached != nil && time.Now().Add(60*time.Second).Before(cached.ExpiresAt) {
		return cached.AccessToken, nil
	}

	if req.TokenURL == "" {
		return "", domain.NewIntegrationError(
			req.ProviderCode,
			"OAUTH_TOKEN",
			domain.ErrCodeInvalidConfig,
			"OAuth2 token endpoint URL is not configured",
			http.StatusBadRequest,
			false,
			fmt.Errorf("missing token url"),
		)
	}

	tokenURL := req.TokenURL
	if len(req.QueryParams) > 0 {
		parsedURL, err := url.Parse(tokenURL)
		if err != nil {
			return "", domain.NewIntegrationError(
				req.ProviderCode,
				"OAUTH_TOKEN",
				domain.ErrCodeInvalidConfig,
				"Invalid OAuth2 token endpoint URL",
				http.StatusBadRequest,
				false,
				err,
			)
		}
		q := parsedURL.Query()
		for k, vs := range req.QueryParams {
			for _, v := range vs {
				q.Add(k, v)
			}
		}
		parsedURL.RawQuery = q.Encode()
		tokenURL = parsedURL.String()
	}

	var bodyReader io.Reader
	contentType := "application/x-www-form-urlencoded"

	if req.AuthMethod == AuthMethodBasicAuth {
		// Basic Auth: Client credentials are in the Authorization header.
		// If grant_type is not already present in QueryParams, supply it in form body.
		if req.QueryParams == nil || req.QueryParams.Get("grant_type") == "" {
			form := url.Values{}
			form.Set("grant_type", "client_credentials")
			if req.Scope != "" {
				form.Set("scope", req.Scope)
			}
			bodyReader = strings.NewReader(form.Encode())
		} else {
			// grant_type is in query parameters (e.g. ONE: POST /v1/oauth/accesstoken?grant_type=client_credentials)
			bodyReader = strings.NewReader("")
		}
	} else {
		// Default (AuthMethodFormBody): Client credentials in x-www-form-urlencoded body (Maersk default)
		form := url.Values{}
		form.Set("grant_type", "client_credentials")
		form.Set("client_id", req.ClientID)
		form.Set("client_secret", req.ClientSecret)
		if req.Scope != "" {
			form.Set("scope", req.Scope)
		}
		bodyReader = strings.NewReader(form.Encode())
	}

	httpReq, err := http.NewRequestWithContext(ctx, "POST", tokenURL, bodyReader)
	if err != nil {
		return "", domain.NewIntegrationError(
			req.ProviderCode,
			"OAUTH_TOKEN",
			domain.ErrCodeInvalidRequest,
			"Failed to construct OAuth token request",
			http.StatusBadRequest,
			false,
			err,
		)
	}

	httpReq.Header.Set("Content-Type", contentType)
	httpReq.Header.Set("Accept", "application/json")

	if req.AuthMethod == AuthMethodBasicAuth {
		httpReq.SetBasicAuth(req.ClientID, req.ClientSecret)
	}

	// Apply custom provider-specific headers (e.g. apikey)
	for k, v := range req.Headers {
		httpReq.Header.Set(k, v)
	}

	resp, err := m.client.Do(httpReq)
	if err != nil {
		if ctx.Err() != nil {
			return "", domain.NewIntegrationError(
				req.ProviderCode,
				"OAUTH_TOKEN",
				domain.ErrCodeTimeout,
				"Carrier OAuth2 request cancelled or timed out",
				http.StatusGatewayTimeout,
				true,
				ctx.Err(),
			)
		}
		return "", domain.NewIntegrationError(
			req.ProviderCode,
			"OAUTH_TOKEN",
			domain.ErrCodeUnavailable,
			"Failed to reach carrier OAuth2 authorization server",
			http.StatusGatewayTimeout,
			true,
			err,
		)
	}
	defer resp.Body.Close()

	if resp.StatusCode != http.StatusOK {
		var errCode string
		var retryable bool
		var userMsg string

		switch resp.StatusCode {
		case http.StatusBadRequest:
			errCode = domain.ErrCodeInvalidRequest
			retryable = false
			userMsg = "Carrier OAuth2 token request rejected (400 Bad Request). Verify endpoint parameters."
		case http.StatusUnauthorized:
			errCode = domain.ErrCodeAuthFailed
			retryable = false
			userMsg = "Carrier OAuth2 client authentication rejected. Verify Client ID, Secret, and API Key."
		case http.StatusForbidden:
			errCode = domain.ErrCodeForbidden
			retryable = false
			userMsg = "Access to carrier OAuth2 authorization server forbidden. Check account permissions."
		case http.StatusTooManyRequests:
			errCode = domain.ErrCodeRateLimited
			retryable = true
			userMsg = "Carrier OAuth2 token rate limit exceeded. Please retry later."
		case http.StatusBadGateway, http.StatusServiceUnavailable, http.StatusGatewayTimeout:
			errCode = domain.ErrCodeUnavailable
			retryable = true
			userMsg = "Carrier OAuth2 authorization server is temporarily unavailable."
		default:
			errCode = domain.ErrCodeInternal
			retryable = false
			userMsg = fmt.Sprintf("Carrier OAuth2 authorization server returned unexpected status (%d)", resp.StatusCode)
		}

		return "", domain.NewIntegrationError(
			req.ProviderCode,
			"OAUTH_TOKEN",
			errCode,
			userMsg,
			resp.StatusCode,
			retryable,
			fmt.Errorf("oauth request failed with status %d", resp.StatusCode),
		)
	}

	var tokenResp oauthTokenResponse
	if err := json.NewDecoder(resp.Body).Decode(&tokenResp); err != nil {
		return "", domain.NewIntegrationError(
			req.ProviderCode,
			"OAUTH_TOKEN",
			domain.ErrCodeInternal,
			"Invalid JSON response from carrier OAuth2 server",
			http.StatusInternalServerError,
			false,
			err,
		)
	}

	if strings.TrimSpace(tokenResp.AccessToken) == "" {
		return "", domain.NewIntegrationError(
			req.ProviderCode,
			"OAUTH_TOKEN",
			domain.ErrCodeAuthFailed,
			"Carrier OAuth2 authorization server response missing access_token",
			http.StatusInternalServerError,
			false,
			fmt.Errorf("missing access_token in response"),
		)
	}

	expiresIn := tokenResp.ExpiresIn
	if expiresIn <= 0 {
		expiresIn = 3600 // Default 1 hour
	}

	m.tokens[cacheKey] = &CachedToken{
		AccessToken: tokenResp.AccessToken,
		TokenType:   tokenResp.TokenType,
		ExpiresAt:   time.Now().Add(time.Duration(expiresIn) * time.Second),
	}

	return tokenResp.AccessToken, nil
}

// Invalidate removes cached tokens for a specific client key.
func (m *TokenManager) Invalidate(providerCode, clientID string, env domain.Environment) {
	m.InvalidateIfMatches(providerCode, clientID, env, "")
}

// InvalidateIfMatches removes the cached token for a specific client key only if
// failedToken is empty or matches the currently cached AccessToken.
// This prevents race conditions where a concurrent request already refreshed the token.
func (m *TokenManager) InvalidateIfMatches(providerCode, clientID string, env domain.Environment, failedToken string) {
	m.mu.Lock()
	defer m.mu.Unlock()

	provUpper := strings.ToUpper(strings.TrimSpace(providerCode))
	cID := strings.TrimSpace(clientID)
	exactKey := fmt.Sprintf("%s:%s:%s", provUpper, cID, env)
	prefix := fmt.Sprintf("%s:%s:", provUpper, cID)
	suffix := fmt.Sprintf(":%s", env)

	for k, cached := range m.tokens {
		if k == exactKey || (strings.HasPrefix(k, prefix) && strings.HasSuffix(k, suffix)) {
			if cached != nil && (failedToken == "" || cached.AccessToken == failedToken) {
				delete(m.tokens, k)
			}
		}
	}
}
