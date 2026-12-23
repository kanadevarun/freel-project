package token_test

import (
	"context"
	"encoding/base64"
	"encoding/json"
	"fmt"
	"io"
	"net/http"
	"net/http/httptest"
	"net/url"
	"strings"
	"sync"
	"sync/atomic"
	"testing"
	"time"

	"github.com/freel/backend/internal/carrier/adapters/token"
	"github.com/freel/backend/internal/carrier/domain"
	"github.com/stretchr/testify/assert"
	"github.com/stretchr/testify/require"
)

// TestTokenManager_FormBody_MaerskDefault tests standard OAuth2 form-body authentication (RFC 6749 Section 4.4.2).
func TestTokenManager_FormBody_MaerskDefault(t *testing.T) {
	var capturedContentType string
	var capturedBody string
	var callCount int32

	server := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		atomic.AddInt32(&callCount, 1)
		capturedContentType = r.Header.Get("Content-Type")
		bodyBytes, _ := io.ReadAll(r.Body)
		capturedBody = string(bodyBytes)

		w.Header().Set("Content-Type", "application/json")
		w.WriteHeader(http.StatusOK)
		_, _ = w.Write([]byte(`{
			"access_token": "maersk-bearer-token-12345",
			"token_type": "Bearer",
			"expires_in": 3600
		}`))
	}))
	defer server.Close()

	mgr := token.NewTokenManager(server.Client())
	ctx := context.Background()

	req := token.TokenRequest{
		TokenURL:     server.URL,
		ClientID:     "maersk-client-id",
		ClientSecret: "maersk-client-secret",
		Scope:        "tracking",
		ProviderCode: "MAERSK",
		Environment:  domain.EnvSandbox,
		AuthMethod:   token.AuthMethodFormBody,
	}

	tok, err := mgr.GetToken(ctx, req)
	require.NoError(t, err)
	assert.Equal(t, "maersk-bearer-token-12345", tok)
	assert.Equal(t, int32(1), atomic.LoadInt32(&callCount))

	// Verify request headers and form-body
	assert.Contains(t, capturedContentType, "application/x-www-form-urlencoded")
	parsedForm, err := url.ParseQuery(capturedBody)
	require.NoError(t, err)
	assert.Equal(t, "client_credentials", parsedForm.Get("grant_type"))
	assert.Equal(t, "maersk-client-id", parsedForm.Get("client_id"))
	assert.Equal(t, "maersk-client-secret", parsedForm.Get("client_secret"))
	assert.Equal(t, "tracking", parsedForm.Get("scope"))
}

// TestTokenManager_BasicAuth_ONE tests ONE's OAuth2 dialect:
// Basic Auth header + apikey header + query param grant_type=client_credentials.
func TestTokenManager_BasicAuth_ONE(t *testing.T) {
	var capturedAuth string
	var capturedAPIKey string
	var capturedQuery url.Values
	var capturedBody string
	var callCount int32

	server := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		atomic.AddInt32(&callCount, 1)
		capturedAuth = r.Header.Get("Authorization")
		capturedAPIKey = r.Header.Get("apikey")
		capturedQuery = r.URL.Query()
		bodyBytes, _ := io.ReadAll(r.Body)
		capturedBody = string(bodyBytes)

		w.Header().Set("Content-Type", "application/json")
		w.WriteHeader(http.StatusOK)
		_, _ = w.Write([]byte(`{
			"access_token": "one-jwt-token-abcdef",
			"token_type": "Bearer",
			"expires_in": "3599"
		}`))
	}))
	defer server.Close()

	mgr := token.NewTokenManager(server.Client())
	ctx := context.Background()

	queryParams := url.Values{}
	queryParams.Set("grant_type", "client_credentials")

	req := token.TokenRequest{
		TokenURL:     server.URL + "/v1/oauth/accesstoken",
		ClientID:     "one-test-client-id",
		ClientSecret: "one-test-client-secret",
		ProviderCode: "ONE",
		Environment:  domain.EnvSandbox,
		AuthMethod:   token.AuthMethodBasicAuth,
		Headers: map[string]string{
			"apikey": "one-test-api-key-9999",
		},
		QueryParams: queryParams,
	}

	tok, err := mgr.GetToken(ctx, req)
	require.NoError(t, err)
	assert.Equal(t, "one-jwt-token-abcdef", tok)
	assert.Equal(t, int32(1), atomic.LoadInt32(&callCount))

	// Verify Basic Auth header
	expectedBasic := "Basic " + base64.StdEncoding.EncodeToString([]byte("one-test-client-id:one-test-client-secret"))
	assert.Equal(t, expectedBasic, capturedAuth)

	// Verify apikey header
	assert.Equal(t, "one-test-api-key-9999", capturedAPIKey)

	// Verify query parameter grant_type
	assert.Equal(t, "client_credentials", capturedQuery.Get("grant_type"))

	// Body should be empty when grant_type is in QueryParams
	assert.Empty(t, capturedBody)
}

// TestTokenManager_ExpiresIn_NumericAndString verifies parsing both numeric and string representations
// of expires_in, as well as rejection of invalid and negative values.
func TestTokenManager_ExpiresIn_NumericAndString(t *testing.T) {
	tests := []struct {
		name          string
		jsonResponse  string
		expectedError string
		expectedToken string
	}{
		{
			name: "Standard numeric expires_in (integer)",
			jsonResponse: `{
				"access_token": "tok-num-3600",
				"token_type": "Bearer",
				"expires_in": 3599
			}`,
			expectedToken: "tok-num-3600",
		},
		{
			name: "String representation of expires_in (ONE Swagger format)",
			jsonResponse: `{
				"access_token": "tok-str-3599",
				"token_type": "Bearer",
				"expires_in": "3599"
			}`,
			expectedToken: "tok-str-3599",
		},
		{
			name: "String with surrounding whitespace",
			jsonResponse: `{
				"access_token": "tok-str-space",
				"token_type": "Bearer",
				"expires_in": "  1800  "
			}`,
			expectedToken: "tok-str-space",
		},
		{
			name: "Missing expires_in defaults safely",
			jsonResponse: `{
				"access_token": "tok-no-exp",
				"token_type": "Bearer"
			}`,
			expectedToken: "tok-no-exp",
		},
		{
			name: "Null expires_in defaults safely",
			jsonResponse: `{
				"access_token": "tok-null-exp",
				"token_type": "Bearer",
				"expires_in": null
			}`,
			expectedToken: "tok-null-exp",
		},
		{
			name: "Negative numeric expires_in rejected",
			jsonResponse: `{
				"access_token": "tok-neg-num",
				"token_type": "Bearer",
				"expires_in": -100
			}`,
			expectedError: "expires_in cannot be negative",
		},
		{
			name: "Negative string expires_in rejected",
			jsonResponse: `{
				"access_token": "tok-neg-str",
				"token_type": "Bearer",
				"expires_in": "-3599"
			}`,
			expectedError: "expires_in cannot be negative",
		},
		{
			name: "Malformed string expires_in rejected",
			jsonResponse: `{
				"access_token": "tok-invalid-str",
				"token_type": "Bearer",
				"expires_in": "not-a-number"
			}`,
			expectedError: "invalid expires_in string representation",
		},
		{
			name: "Missing access_token rejected",
			jsonResponse: `{
				"token_type": "Bearer",
				"expires_in": 3600
			}`,
			expectedError: "missing access_token in response",
		},
		{
			name: "Empty access_token string rejected",
			jsonResponse: `{
				"access_token": "   ",
				"token_type": "Bearer",
				"expires_in": 3600
			}`,
			expectedError: "missing access_token in response",
		},
	}

	for _, tc := range tests {
		t.Run(tc.name, func(t *testing.T) {
			server := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
				w.Header().Set("Content-Type", "application/json")
				w.WriteHeader(http.StatusOK)
				_, _ = w.Write([]byte(tc.jsonResponse))
			}))
			defer server.Close()

			mgr := token.NewTokenManager(server.Client())
			req := token.TokenRequest{
				TokenURL:     server.URL,
				ClientID:     "client-id",
				ClientSecret: "client-sec",
				ProviderCode: "ONE",
				Environment:  domain.EnvSandbox,
			}

			tok, err := mgr.GetToken(context.Background(), req)
			if tc.expectedError != "" {
				require.Error(t, err)
				assert.Empty(t, tok)
				var intErr *domain.IntegrationError
				require.ErrorAs(t, err, &intErr)
				errMsg := intErr.UserMessage
				if intErr.InternalErr != nil {
					errMsg += " " + intErr.InternalErr.Error()
				}
				assert.Contains(t, errMsg, tc.expectedError)
			} else {
				require.NoError(t, err)
				assert.Equal(t, tc.expectedToken, tok)
			}
		})
	}
}

// TestTokenManager_CacheKey_Isolation verifies cache key isolation across providers,
// client IDs, environments, and API key fingerprints.
func TestTokenManager_CacheKey_Isolation(t *testing.T) {
	r1 := token.TokenRequest{
		ProviderCode: "ONE",
		ClientID:     "client-A",
		Environment:  domain.EnvSandbox,
	}
	assert.Equal(t, "ONE:client-A:SANDBOX", r1.CacheKey())

	// Different provider
	r2 := token.TokenRequest{
		ProviderCode: "MAERSK",
		ClientID:     "client-A",
		Environment:  domain.EnvSandbox,
	}
	assert.Equal(t, "MAERSK:client-A:SANDBOX", r2.CacheKey())
	assert.NotEqual(t, r1.CacheKey(), r2.CacheKey())

	// Different client ID
	r3 := token.TokenRequest{
		ProviderCode: "ONE",
		ClientID:     "client-B",
		Environment:  domain.EnvSandbox,
	}
	assert.Equal(t, "ONE:client-B:SANDBOX", r3.CacheKey())
	assert.NotEqual(t, r1.CacheKey(), r3.CacheKey())

	// Different environment
	r4 := token.TokenRequest{
		ProviderCode: "ONE",
		ClientID:     "client-A",
		Environment:  domain.EnvProduction,
	}
	assert.Equal(t, "ONE:client-A:PRODUCTION", r4.CacheKey())
	assert.NotEqual(t, r1.CacheKey(), r4.CacheKey())

	// Custom apikey header (generates 8-char hex fingerprint, does not leak raw apikey)
	r5 := token.TokenRequest{
		ProviderCode: "ONE",
		ClientID:     "client-A",
		Environment:  domain.EnvSandbox,
		Headers: map[string]string{
			"apikey": "secret-api-key-1",
		},
	}
	key5 := r5.CacheKey()
	assert.NotEqual(t, r1.CacheKey(), key5)
	assert.NotContains(t, key5, "secret-api-key-1")
	assert.True(t, strings.HasPrefix(key5, "ONE:client-A:"))
	assert.True(t, strings.HasSuffix(key5, ":SANDBOX"))

	// Different apikey header generates different fingerprint
	r6 := token.TokenRequest{
		ProviderCode: "ONE",
		ClientID:     "client-A",
		Environment:  domain.EnvSandbox,
		Headers: map[string]string{
			"apikey": "secret-api-key-2",
		},
	}
	key6 := r6.CacheKey()
	assert.NotEqual(t, key5, key6)

	// Explicit KeyID overrides
	r7 := token.TokenRequest{
		ProviderCode: "ONE",
		ClientID:     "client-A",
		Environment:  domain.EnvSandbox,
		KeyID:        "tenant-org-42",
	}
	assert.Equal(t, "ONE:client-A:tenant-org-42:SANDBOX", r7.CacheKey())
}

// TestTokenManager_CacheHit_And_TTL verifies that subsequent calls within TTL use the cache,
// and invalidation flushes the cache cleanly.
func TestTokenManager_CacheHit_And_TTL(t *testing.T) {
	var callCount int32
	server := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		count := atomic.AddInt32(&callCount, 1)
		w.Header().Set("Content-Type", "application/json")
		w.WriteHeader(http.StatusOK)
		_ = json.NewEncoder(w).Encode(map[string]interface{}{
			"access_token": fmt.Sprintf("cached-token-%d", count),
			"token_type":   "Bearer",
			"expires_in":   3600,
		})
	}))
	defer server.Close()

	mgr := token.NewTokenManager(server.Client())
	ctx := context.Background()

	req := token.TokenRequest{
		TokenURL:     server.URL,
		ClientID:     "cache-test-client",
		ClientSecret: "cache-test-secret",
		ProviderCode: "ONE",
		Environment:  domain.EnvSandbox,
	}

	// First call: fetches fresh token
	tok1, err := mgr.GetToken(ctx, req)
	require.NoError(t, err)
	assert.Equal(t, "cached-token-1", tok1)
	assert.Equal(t, int32(1), atomic.LoadInt32(&callCount))

	// Second call: hits cache
	tok2, err := mgr.GetToken(ctx, req)
	require.NoError(t, err)
	assert.Equal(t, "cached-token-1", tok2)
	assert.Equal(t, int32(1), atomic.LoadInt32(&callCount), "Should reuse cached token without HTTP call")

	// Invalidate token
	mgr.Invalidate("ONE", "cache-test-client", domain.EnvSandbox)

	// Third call after invalidation: fetches new token
	tok3, err := mgr.GetToken(ctx, req)
	require.NoError(t, err)
	assert.Equal(t, "cached-token-2", tok3)
	assert.Equal(t, int32(2), atomic.LoadInt32(&callCount), "Should fetch new token after invalidation")
}

// TestTokenManager_InvalidateIfMatches verifies conditional invalidation preventing race conditions.
func TestTokenManager_InvalidateIfMatches(t *testing.T) {
	var callCount int32
	server := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		count := atomic.AddInt32(&callCount, 1)
		w.Header().Set("Content-Type", "application/json")
		w.WriteHeader(http.StatusOK)
		_ = json.NewEncoder(w).Encode(map[string]interface{}{
			"access_token": fmt.Sprintf("token-v%d", count),
			"token_type":   "Bearer",
			"expires_in":   3600,
		})
	}))
	defer server.Close()

	mgr := token.NewTokenManager(server.Client())
	ctx := context.Background()

	req := token.TokenRequest{
		TokenURL:     server.URL,
		ClientID:     "match-client",
		ClientSecret: "match-secret",
		ProviderCode: "ONE",
		Environment:  domain.EnvSandbox,
		Headers: map[string]string{
			"apikey": "key-val",
		},
	}

	tok1, err := mgr.GetToken(ctx, req)
	require.NoError(t, err)
	assert.Equal(t, "token-v1", tok1)

	// Invalidate with wrong token -> should NOT invalidate
	mgr.InvalidateIfMatches("ONE", "match-client", domain.EnvSandbox, "stale-other-token")
	tokCached, err := mgr.GetToken(ctx, req)
	require.NoError(t, err)
	assert.Equal(t, "token-v1", tokCached)
	assert.Equal(t, int32(1), atomic.LoadInt32(&callCount))

	// Invalidate with matching token -> SHOULD invalidate
	mgr.InvalidateIfMatches("ONE", "match-client", domain.EnvSandbox, "token-v1")
	tokRefreshed, err := mgr.GetToken(ctx, req)
	require.NoError(t, err)
	assert.Equal(t, "token-v2", tokRefreshed)
	assert.Equal(t, int32(2), atomic.LoadInt32(&callCount))
}

// TestTokenManager_ConcurrentAcquisition ensures singleflight execution under high concurrency:
// only 1 HTTP request is made when multiple goroutines request the same token simultaneously.
func TestTokenManager_ConcurrentAcquisition(t *testing.T) {
	var callCount int32
	server := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		atomic.AddInt32(&callCount, 1)
		time.Sleep(50 * time.Millisecond) // Simulate network delay
		w.Header().Set("Content-Type", "application/json")
		w.WriteHeader(http.StatusOK)
		_, _ = w.Write([]byte(`{
			"access_token": "concurrent-shared-token",
			"token_type": "Bearer",
			"expires_in": 3600
		}`))
	}))
	defer server.Close()

	mgr := token.NewTokenManager(server.Client())
	ctx := context.Background()

	req := token.TokenRequest{
		TokenURL:     server.URL,
		ClientID:     "concurrent-client",
		ClientSecret: "concurrent-secret",
		ProviderCode: "ONE",
		Environment:  domain.EnvSandbox,
	}

	concurrency := 20
	var wg sync.WaitGroup
	wg.Add(concurrency)
	tokensReceived := make([]string, concurrency)
	errorsReceived := make([]error, concurrency)

	for i := 0; i < concurrency; i++ {
		idx := i
		go func() {
			defer wg.Done()
			tok, err := mgr.GetToken(ctx, req)
			tokensReceived[idx] = tok
			errorsReceived[idx] = err
		}()
	}

	wg.Wait()

	for i := 0; i < concurrency; i++ {
		assert.NoError(t, errorsReceived[i])
		assert.Equal(t, "concurrent-shared-token", tokensReceived[i])
	}

	assert.Equal(t, int32(1), atomic.LoadInt32(&callCount), "Exactly 1 HTTP request should be executed despite 20 concurrent callers")
}

// TestTokenManager_HTTPStatusCodes verifies mapping of OAuth endpoint HTTP error codes.
func TestTokenManager_HTTPStatusCodes(t *testing.T) {
	secretToNotLeak := "super-secret-password-xyz"
	apiKeyToNotLeak := "confidential-api-key-999"

	statusTests := []struct {
		status          int
		expectedCode    string
		expectedRetry   bool
		expectedUserMsg string
	}{
		{
			status:          http.StatusBadRequest,
			expectedCode:    domain.ErrCodeInvalidRequest,
			expectedRetry:   false,
			expectedUserMsg: "Carrier OAuth2 token request rejected (400 Bad Request)",
		},
		{
			status:          http.StatusUnauthorized,
			expectedCode:    domain.ErrCodeAuthFailed,
			expectedRetry:   false,
			expectedUserMsg: "Carrier OAuth2 client authentication rejected",
		},
		{
			status:          http.StatusForbidden,
			expectedCode:    domain.ErrCodeForbidden,
			expectedRetry:   false,
			expectedUserMsg: "Access to carrier OAuth2 authorization server forbidden",
		},
		{
			status:          http.StatusTooManyRequests,
			expectedCode:    domain.ErrCodeRateLimited,
			expectedRetry:   true,
			expectedUserMsg: "Carrier OAuth2 token rate limit exceeded",
		},
		{
			status:          http.StatusBadGateway,
			expectedCode:    domain.ErrCodeUnavailable,
			expectedRetry:   true,
			expectedUserMsg: "Carrier OAuth2 authorization server is temporarily unavailable",
		},
		{
			status:          http.StatusServiceUnavailable,
			expectedCode:    domain.ErrCodeUnavailable,
			expectedRetry:   true,
			expectedUserMsg: "Carrier OAuth2 authorization server is temporarily unavailable",
		},
		{
			status:          http.StatusGatewayTimeout,
			expectedCode:    domain.ErrCodeUnavailable,
			expectedRetry:   true,
			expectedUserMsg: "Carrier OAuth2 authorization server is temporarily unavailable",
		},
	}

	for _, sc := range statusTests {
		t.Run(fmt.Sprintf("Status_%d", sc.status), func(t *testing.T) {
			server := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
				w.WriteHeader(sc.status)
				_, _ = w.Write([]byte(fmt.Sprintf(`{"error": "status %d"}`, sc.status)))
			}))
			defer server.Close()

			mgr := token.NewTokenManager(server.Client())
			req := token.TokenRequest{
				TokenURL:     server.URL,
				ClientID:     "test-client",
				ClientSecret: secretToNotLeak,
				ProviderCode: "ONE",
				Environment:  domain.EnvSandbox,
				Headers: map[string]string{
					"apikey": apiKeyToNotLeak,
				},
			}

			tok, err := mgr.GetToken(context.Background(), req)
			assert.Empty(t, tok)
			require.Error(t, err)

			var intErr *domain.IntegrationError
			require.ErrorAs(t, err, &intErr)
			assert.Equal(t, sc.expectedCode, intErr.ErrorCode)
			assert.Equal(t, sc.expectedRetry, intErr.Retryable)
			assert.Contains(t, intErr.UserMessage, sc.expectedUserMsg)

			// Verify error does NOT leak secret credentials
			fullErrStr := intErr.Error()
			assert.NotContains(t, fullErrStr, secretToNotLeak)
			assert.NotContains(t, fullErrStr, apiKeyToNotLeak)
		})
	}
}

// TestTokenManager_ContextCancellationAndTimeout verifies behavior under context cancellation.
func TestTokenManager_ContextCancellationAndTimeout(t *testing.T) {
	server := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		time.Sleep(200 * time.Millisecond)
		w.WriteHeader(http.StatusOK)
		_, _ = w.Write([]byte(`{"access_token": "delayed-tok"}`))
	}))
	defer server.Close()

	mgr := token.NewTokenManager(server.Client())

	ctx, cancel := context.WithTimeout(context.Background(), 20*time.Millisecond)
	defer cancel()

	req := token.TokenRequest{
		TokenURL:     server.URL,
		ClientID:     "timeout-client",
		ClientSecret: "timeout-secret",
		ProviderCode: "ONE",
		Environment:  domain.EnvSandbox,
	}

	tok, err := mgr.GetToken(ctx, req)
	assert.Empty(t, tok)
	require.Error(t, err)

	var intErr *domain.IntegrationError
	require.ErrorAs(t, err, &intErr)
	assert.Equal(t, domain.ErrCodeTimeout, intErr.ErrorCode)
	assert.True(t, intErr.Retryable)
}
