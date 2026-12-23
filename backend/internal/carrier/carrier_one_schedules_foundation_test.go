package carrier_test

import (
	"context"
	"encoding/base64"
	"encoding/json"
	"errors"
	"fmt"
	"net/http"
	"net/http/httptest"
	"os"
	"strings"
	"sync"
	"sync/atomic"
	"testing"
	"time"

	"github.com/freel/backend/internal/carrier/adapters"
	"github.com/freel/backend/internal/carrier/adapters/token"
	"github.com/freel/backend/internal/carrier/domain"
	"github.com/stretchr/testify/assert"
	"github.com/stretchr/testify/require"
)

// ─────────────────────────────────────────────────────────────────────────────
// 1. Token Request Construction, Query Params, Headers, and Basic Auth
// ─────────────────────────────────────────────────────────────────────────────

func TestOneCommercialSchedules_TokenRequest_ConstructionAndHeaders(t *testing.T) {
	var capturedAuthHeader string
	var capturedAPIKey string
	var capturedGrantType string
	var capturedMethod string
	var capturedAccept string

	server := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		capturedMethod = r.Method
		capturedAuthHeader = r.Header.Get("Authorization")
		capturedAPIKey = r.Header.Get("apikey")
		capturedAccept = r.Header.Get("Accept")
		capturedGrantType = r.URL.Query().Get("grant_type")

		w.Header().Set("Content-Type", "application/json")
		w.WriteHeader(http.StatusOK)
		_, _ = w.Write([]byte(`{
			"access_token": "one-sched-test-token-12345",
			"token_type": "BearerToken",
			"expires_in": "3599",
			"api_product_list": ["DCSA Commercial Schedule"],
			"status": "approved"
		}`))
	}))
	defer server.Close()

	tm := token.NewTokenManager(server.Client())
	adapter := adapters.NewOneAdapterWithTokenManager(tm)

	creds := domain.DecryptedCredentials{
		APIKey:       "one_live_apikey_xyz987",
		ClientID:     "one_client_id_abc123",
		ClientSecret: "one_secret_pass_7788",
		BaseURL:      server.URL,
	}

	tokenStr, err := adapter.GetSchedulesAccessToken(context.Background(), creds, domain.EnvSandbox)
	require.NoError(t, err)
	assert.Equal(t, "one-sched-test-token-12345", tokenStr)

	// Verify HTTP method and endpoint contract
	assert.Equal(t, http.MethodPost, capturedMethod)
	assert.Equal(t, "application/json", capturedAccept)

	// Verify query parameter grant_type=client_credentials
	assert.Equal(t, "client_credentials", capturedGrantType, "grant_type must be client_credentials")

	// Verify apikey header
	assert.Equal(t, "one_live_apikey_xyz987", capturedAPIKey, "apikey header must match configured APIKey")

	// Verify HTTP Basic Authentication header: Authorization: Basic base64(client_id:client_secret)
	require.True(t, strings.HasPrefix(capturedAuthHeader, "Basic "), "Authorization must use Basic scheme")
	encodedCreds := strings.TrimPrefix(capturedAuthHeader, "Basic ")
	decodedBytes, err := base64.StdEncoding.DecodeString(encodedCreds)
	require.NoError(t, err)
	assert.Equal(t, "one_client_id_abc123:one_secret_pass_7788", string(decodedBytes))
}

// ─────────────────────────────────────────────────────────────────────────────
// 2. Token Response Types: String, Integer, and Float expires_in Handling
// ─────────────────────────────────────────────────────────────────────────────

func TestOneCommercialSchedules_TokenResponse_ExpiresInVariants(t *testing.T) {
	testCases := []struct {
		name        string
		jsonPayload string
		expectToken string
	}{
		{
			name: "String-encoded expires_in (as in ONE Swagger example)",
			jsonPayload: `{
				"access_token": "token-str-exp",
				"token_type": "BearerToken",
				"expires_in": "3599",
				"status": "approved"
			}`,
			expectToken: "token-str-exp",
		},
		{
			name: "Numeric integer expires_in",
			jsonPayload: `{
				"access_token": "token-int-exp",
				"token_type": "BearerToken",
				"expires_in": 3600,
				"status": "approved"
			}`,
			expectToken: "token-int-exp",
		},
		{
			name: "Float numeric expires_in",
			jsonPayload: `{
				"access_token": "token-float-exp",
				"token_type": "BearerToken",
				"expires_in": 7200.0,
				"status": "approved"
			}`,
			expectToken: "token-float-exp",
		},
		{
			name: "Missing expires_in defaults safely",
			jsonPayload: `{
				"access_token": "token-missing-exp",
				"token_type": "BearerToken"
			}`,
			expectToken: "token-missing-exp",
		},
	}

	for _, tc := range testCases {
		t.Run(tc.name, func(t *testing.T) {
			server := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
				w.Header().Set("Content-Type", "application/json")
				w.WriteHeader(http.StatusOK)
				_, _ = w.Write([]byte(tc.jsonPayload))
			}))
			defer server.Close()

			tm := token.NewTokenManager(server.Client())
			adapter := adapters.NewOneAdapterWithTokenManager(tm)

			creds := domain.DecryptedCredentials{
				APIKey:       "key_" + tc.name,
				ClientID:     "id_" + tc.name,
				ClientSecret: "secret_" + tc.name,
				BaseURL:      server.URL,
			}

			tok, err := adapter.GetSchedulesAccessToken(context.Background(), creds, domain.EnvSandbox)
			require.NoError(t, err)
			assert.Equal(t, tc.expectToken, tok)
		})
	}
}

// ─────────────────────────────────────────────────────────────────────────────
// 3. Malformed Responses, Missing Tokens, and Auth Failure Handlers
// ─────────────────────────────────────────────────────────────────────────────

func TestOneCommercialSchedules_Authentication_ErrorHandling(t *testing.T) {
	testCases := []struct {
		name          string
		statusCode    int
		responseBody  string
		expectedCode  string
		expectedRetry bool
	}{
		{
			name:          "HTTP 401 Invalid API Key (ONE Swagger error format)",
			statusCode:    http.StatusUnauthorized,
			responseBody:  `{"ErrorCode": "invalid_request", "Error": "API Key is Invalid"}`,
			expectedCode:  domain.ErrCodeAuthFailed,
			expectedRetry: false,
		},
		{
			name:          "HTTP 400 Bad Request query params",
			statusCode:    http.StatusBadRequest,
			responseBody:  `{"error": "unsupported_grant_type"}`,
			expectedCode:  domain.ErrCodeInvalidRequest,
			expectedRetry: false,
		},
		{
			name:          "HTTP 403 Forbidden gateway",
			statusCode:    http.StatusForbidden,
			responseBody:  `{"message": "Forbidden"}`,
			expectedCode:  domain.ErrCodeForbidden,
			expectedRetry: false,
		},
		{
			name:          "HTTP 429 Rate Limit Exceeded",
			statusCode:    http.StatusTooManyRequests,
			responseBody:  `{"error": "rate_limit_exceeded"}`,
			expectedCode:  domain.ErrCodeRateLimited,
			expectedRetry: true,
		},
		{
			name:          "HTTP 502 Bad Gateway from upstream",
			statusCode:    http.StatusBadGateway,
			responseBody:  `{"error": "bad gateway"}`,
			expectedCode:  domain.ErrCodeUnavailable,
			expectedRetry: true,
		},
		{
			name:          "Malformed non-JSON response body (HTML cloudflare error)",
			statusCode:    http.StatusOK,
			responseBody:  `<html><body>502 Bad Gateway</body></html>`,
			expectedCode:  domain.ErrCodeInternal,
			expectedRetry: false,
		},
		{
			name:          "Empty JSON object missing access_token",
			statusCode:    http.StatusOK,
			responseBody:  `{}`,
			expectedCode:  domain.ErrCodeAuthFailed,
			expectedRetry: false,
		},
		{
			name:          "Negative expires_in rejected safely",
			statusCode:    http.StatusOK,
			responseBody:  `{"access_token": "tok", "expires_in": "-30"}`,
			expectedCode:  domain.ErrCodeInternal,
			expectedRetry: false,
		},
	}

	for _, tc := range testCases {
		t.Run(tc.name, func(t *testing.T) {
			server := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
				w.Header().Set("Content-Type", "application/json")
				w.WriteHeader(tc.statusCode)
				_, _ = w.Write([]byte(tc.responseBody))
			}))
			defer server.Close()

			tm := token.NewTokenManager(server.Client())
			adapter := adapters.NewOneAdapterWithTokenManager(tm)

			creds := domain.DecryptedCredentials{
				APIKey:       "key_" + tc.name,
				ClientID:     "id_" + tc.name,
				ClientSecret: "secret_" + tc.name,
				BaseURL:      server.URL,
			}

			tok, err := adapter.GetSchedulesAccessToken(context.Background(), creds, domain.EnvSandbox)
			require.Error(t, err)
			assert.Empty(t, tok)

			var intErr *domain.IntegrationError
			require.True(t, errors.As(err, &intErr), "Must return domain.IntegrationError")
			assert.Equal(t, tc.expectedCode, intErr.ErrorCode)
			assert.Equal(t, tc.expectedRetry, intErr.Retryable)
		})
	}
}

// ─────────────────────────────────────────────────────────────────────────────
// 4. Token Cache Reuse, Safety Buffer, and Re-Authentication
// ─────────────────────────────────────────────────────────────────────────────

func TestOneCommercialSchedules_TokenCache_ReuseAndRefresh(t *testing.T) {
	var requestCount int32

	server := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		count := atomic.AddInt32(&requestCount, 1)
		w.Header().Set("Content-Type", "application/json")
		w.WriteHeader(http.StatusOK)
		_, _ = w.Write([]byte(fmt.Sprintf(`{
			"access_token": "token-gen-%d",
			"token_type": "BearerToken",
			"expires_in": "3600"
		}`, count)))
	}))
	defer server.Close()

	tm := token.NewTokenManager(server.Client())
	adapter := adapters.NewOneAdapterWithTokenManager(tm)

	creds := domain.DecryptedCredentials{
		APIKey:       "key_cache_test",
		ClientID:     "id_cache_test",
		ClientSecret: "secret_cache_test",
		BaseURL:      server.URL,
	}

	// 1. Initial negotiation
	tok1, err := adapter.GetSchedulesAccessToken(context.Background(), creds, domain.EnvSandbox)
	require.NoError(t, err)
	assert.Equal(t, "token-gen-1", tok1)
	assert.Equal(t, int32(1), atomic.LoadInt32(&requestCount))

	// 2. Immediate second call should hit memory cache (zero HTTP requests)
	tok2, err := adapter.GetSchedulesAccessToken(context.Background(), creds, domain.EnvSandbox)
	require.NoError(t, err)
	assert.Equal(t, "token-gen-1", tok2)
	assert.Equal(t, int32(1), atomic.LoadInt32(&requestCount))

	// 3. Cache invalidation forces fresh token fetch
	tm.Invalidate("ONE", creds.ClientID, domain.EnvSandbox)
	tok3, err := adapter.GetSchedulesAccessToken(context.Background(), creds, domain.EnvSandbox)
	require.NoError(t, err)
	assert.Equal(t, "token-gen-2", tok3)
	assert.Equal(t, int32(2), atomic.LoadInt32(&requestCount))
}

// ─────────────────────────────────────────────────────────────────────────────
// 5. Concurrent Token Refresh (Thread-Safety & Race Prevention)
// ─────────────────────────────────────────────────────────────────────────────

func TestOneCommercialSchedules_Token_ConcurrencySafety(t *testing.T) {
	var requestCount int32

	server := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		time.Sleep(20 * time.Millisecond) // Simulate gateway latency
		atomic.AddInt32(&requestCount, 1)
		w.Header().Set("Content-Type", "application/json")
		w.WriteHeader(http.StatusOK)
		_, _ = w.Write([]byte(`{
			"access_token": "concurrent-token-abc",
			"token_type": "BearerToken",
			"expires_in": "3600"
		}`))
	}))
	defer server.Close()

	tm := token.NewTokenManager(server.Client())
	adapter := adapters.NewOneAdapterWithTokenManager(tm)

	creds := domain.DecryptedCredentials{
		APIKey:       "key_concurrent",
		ClientID:     "id_concurrent",
		ClientSecret: "secret_concurrent",
		BaseURL:      server.URL,
	}

	const goroutines = 20
	var wg sync.WaitGroup
	tokensObtained := make([]string, goroutines)
	errorsEncountered := make([]error, goroutines)

	for i := 0; i < goroutines; i++ {
		wg.Add(1)
		go func(idx int) {
			defer wg.Done()
			tok, err := adapter.GetSchedulesAccessToken(context.Background(), creds, domain.EnvSandbox)
			tokensObtained[idx] = tok
			errorsEncountered[idx] = err
		}(i)
	}

	wg.Wait()

	// All goroutines must succeed and obtain the exact same token
	for i := 0; i < goroutines; i++ {
		require.NoError(t, errorsEncountered[i])
		assert.Equal(t, "concurrent-token-abc", tokensObtained[i])
	}

	// Exactly 1 network call should occur due to double-checked write locking
	assert.Equal(t, int32(1), atomic.LoadInt32(&requestCount), "Double-checked write lock must prevent duplicate concurrent refresh requests")
}

// ─────────────────────────────────────────────────────────────────────────────
// 6. Cache Key Isolation: KeyID Differentiator and Multi-Tenant Segregation
// ─────────────────────────────────────────────────────────────────────────────

func TestOneCommercialSchedules_TokenCache_KeyIsolation(t *testing.T) {
	var requestCount int32

	server := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		count := atomic.AddInt32(&requestCount, 1)
		w.Header().Set("Content-Type", "application/json")
		w.WriteHeader(http.StatusOK)
		_, _ = w.Write([]byte(fmt.Sprintf(`{
			"access_token": "isolated-token-%d",
			"token_type": "BearerToken",
			"expires_in": "3600"
		}`, count)))
	}))
	defer server.Close()

	tm := token.NewTokenManager(server.Client())

	// Tenant A request (Schedules)
	reqA := token.TokenRequest{
		TokenURL:     server.URL,
		ClientID:     "client-1",
		ClientSecret: "secret-1",
		ProviderCode: "ONE",
		Environment:  domain.EnvProduction,
		AuthMethod:   token.AuthMethodBasicAuth,
		Headers:      map[string]string{"apikey": "key-tenant-a"},
		KeyID:        "schedules",
	}

	// Tenant B request (same client_id, different apikey, Schedules)
	reqB := token.TokenRequest{
		TokenURL:     server.URL,
		ClientID:     "client-1",
		ClientSecret: "secret-1",
		ProviderCode: "ONE",
		Environment:  domain.EnvProduction,
		AuthMethod:   token.AuthMethodBasicAuth,
		Headers:      map[string]string{"apikey": "key-tenant-b"},
		KeyID:        "schedules",
	}

	// Track & Trace request (same client_id, without KeyID schedules)
	reqTracking := token.TokenRequest{
		TokenURL:     server.URL,
		ClientID:     "client-1",
		ClientSecret: "secret-1",
		ProviderCode: "ONE",
		Environment:  domain.EnvProduction,
		AuthMethod:   token.AuthMethodBasicAuth,
		Headers:      map[string]string{"apikey": "key-tenant-a"},
	}

	tokA, err := tm.GetToken(context.Background(), reqA)
	require.NoError(t, err)
	assert.Equal(t, "isolated-token-1", tokA)

	tokB, err := tm.GetToken(context.Background(), reqB)
	require.NoError(t, err)
	assert.Equal(t, "isolated-token-2", tokB, "Tenant B must NOT bleed into Tenant A token")

	tokTrack, err := tm.GetToken(context.Background(), reqTracking)
	require.NoError(t, err)
	assert.Equal(t, "isolated-token-3", tokTrack, "Track & Trace token must NOT bleed into Schedules token")

	assert.Equal(t, int32(3), atomic.LoadInt32(&requestCount))
}

// ─────────────────────────────────────────────────────────────────────────────
// 7. Schedule Base URL Resolution & Production Safety Constraints
// ─────────────────────────────────────────────────────────────────────────────

func TestOneCommercialSchedules_BaseURL_ResolutionAndValidation(t *testing.T) {
	adapter := adapters.NewOneAdapter()

	// 1. Sandbox default fallback
	sandboxCreds := domain.DecryptedCredentials{APIKey: "k", ClientID: "c", ClientSecret: "s"}
	url, err := adapter.GetSchedulesBaseURL(sandboxCreds, domain.EnvSandbox)
	require.NoError(t, err)
	assert.Equal(t, "https://apis-test.one-line.com", url)

	// 2. Production unconfigured URL MUST return error
	prodCreds := domain.DecryptedCredentials{APIKey: "k", ClientID: "c", ClientSecret: "s"}
	_, err = adapter.GetSchedulesBaseURL(prodCreds, domain.EnvProduction)
	require.Error(t, err, "Unconfigured production schedule URL must be rejected")
	assert.Contains(t, err.Error(), "ONE Commercial Schedules production base URL is not configured")

	// 3. Prohibited placeholder host placeholder.one-line.com in production rejected
	placeholderCreds := domain.DecryptedCredentials{
		APIKey:       "k",
		ClientID:     "c",
		ClientSecret: "s",
		BaseURL:      "https://placeholder.one-line.com",
	}
	_, err = adapter.GetSchedulesBaseURL(placeholderCreds, domain.EnvProduction)
	require.Error(t, err)
	assert.Contains(t, err.Error(), "placeholder.one-line.com")

	// 4. Prohibited SwaggerHub mock server in production rejected
	mockCreds := domain.DecryptedCredentials{
		APIKey:       "k",
		ClientID:     "c",
		ClientSecret: "s",
		BaseURL:      "https://virtserver.swaggerhub.com/OceanNetworkExpress/DCSA_CS/1.0.9",
	}
	_, err = adapter.GetSchedulesBaseURL(mockCreds, domain.EnvProduction)
	require.Error(t, err)
	assert.Contains(t, err.Error(), "SwaggerHub mock host cannot be used in production")

	// 5. Non-HTTPS production URL rejected
	httpCreds := domain.DecryptedCredentials{
		APIKey:       "k",
		ClientID:     "c",
		ClientSecret: "s",
		BaseURL:      "http://api.one-line.com",
	}
	_, err = adapter.GetSchedulesBaseURL(httpCreds, domain.EnvProduction)
	require.Error(t, err)
	assert.Contains(t, err.Error(), "must use HTTPS")

	// 6. Valid production connection override in creds.BaseURL
	validProdCreds := domain.DecryptedCredentials{
		APIKey:       "k",
		ClientID:     "c",
		ClientSecret: "s",
		BaseURL:      "https://apis.one-line.com",
	}
	prodURL, err := adapter.GetSchedulesBaseURL(validProdCreds, domain.EnvProduction)
	require.NoError(t, err)
	assert.Equal(t, "https://apis.one-line.com", prodURL)

	// 7. ExtraOptions schedules_base_url override takes precedence
	extraCreds := domain.DecryptedCredentials{
		APIKey:       "k",
		ClientID:     "c",
		ClientSecret: "s",
		BaseURL:      "https://apis.one-line.com",
		ExtraOptions: map[string]interface{}{
			"schedules_base_url": "https://gateway.partner.one-line.com/v1",
		},
	}
	extraURL, err := adapter.GetSchedulesBaseURL(extraCreds, domain.EnvProduction)
	require.NoError(t, err)
	assert.Equal(t, "https://gateway.partner.one-line.com/v1", extraURL)

	// 8. Environment variable override
	_ = os.Setenv("ONE_SCHEDULES_BASE_URL", "https://env-schedules.one-line.com")
	defer func() { _ = os.Unsetenv("ONE_SCHEDULES_BASE_URL") }()

	envCreds := domain.DecryptedCredentials{APIKey: "k", ClientID: "c", ClientSecret: "s"}
	envURL, err := adapter.GetSchedulesBaseURL(envCreds, domain.EnvProduction)
	require.NoError(t, err)
	assert.Equal(t, "https://env-schedules.one-line.com", envURL)
}

// ─────────────────────────────────────────────────────────────────────────────
// 8. Schedule Token URL Resolution
// ─────────────────────────────────────────────────────────────────────────────

func TestOneCommercialSchedules_TokenURL_Resolution(t *testing.T) {
	adapter := adapters.NewOneAdapter()

	// 1. Production default points to documented Swagger operation-level server override
	prodCreds := domain.DecryptedCredentials{}
	tokenURL := adapter.GetSchedulesTokenURL(prodCreds, domain.EnvProduction)
	assert.Equal(t, "https://one-prod.one-line.com/v1/oauth/accesstoken", tokenURL)

	// 2. Sandbox default points to apis-test
	sandboxCreds := domain.DecryptedCredentials{}
	sandboxTokenURL := adapter.GetSchedulesTokenURL(sandboxCreds, domain.EnvSandbox)
	assert.Equal(t, "https://apis-test.one-line.com/v1/oauth/accesstoken", sandboxTokenURL)

	// 3. Derived from custom mock BaseURL
	customCreds := domain.DecryptedCredentials{
		BaseURL: "https://mock-gateway.internal.net",
	}
	derivedURL := adapter.GetSchedulesTokenURL(customCreds, domain.EnvSandbox)
	assert.Equal(t, "https://mock-gateway.internal.net/v1/oauth/accesstoken", derivedURL)

	// 4. ExtraOptions token_url override
	optCreds := domain.DecryptedCredentials{
		ExtraOptions: map[string]interface{}{
			"schedules_token_url": "https://custom-auth.one-line.com/oauth/token",
		},
	}
	optURL := adapter.GetSchedulesTokenURL(optCreds, domain.EnvProduction)
	assert.Equal(t, "https://custom-auth.one-line.com/oauth/token", optURL)
}

// ─────────────────────────────────────────────────────────────────────────────
// 9. Full Schedules Configuration Validation
// ─────────────────────────────────────────────────────────────────────────────

func TestOneCommercialSchedules_ValidateConfiguration(t *testing.T) {
	adapter := adapters.NewOneAdapter()

	// Missing api_key
	err := adapter.ValidateSchedulesConfiguration(domain.DecryptedCredentials{
		ClientID: "cid", ClientSecret: "sec", BaseURL: "https://apis-test.one-line.com",
	}, domain.EnvSandbox)
	require.Error(t, err)
	assert.Contains(t, err.Error(), "Missing required ONE credentials")

	// Missing client_id
	err = adapter.ValidateSchedulesConfiguration(domain.DecryptedCredentials{
		APIKey: "key", ClientSecret: "sec", BaseURL: "https://apis-test.one-line.com",
	}, domain.EnvSandbox)
	require.Error(t, err)

	// Missing client_secret
	err = adapter.ValidateSchedulesConfiguration(domain.DecryptedCredentials{
		APIKey: "key", ClientID: "cid", BaseURL: "https://apis-test.one-line.com",
	}, domain.EnvSandbox)
	require.Error(t, err)

	// Invalid environment
	err = adapter.ValidateSchedulesConfiguration(domain.DecryptedCredentials{
		APIKey: "key", ClientID: "cid", ClientSecret: "sec", BaseURL: "https://apis-test.one-line.com",
	}, domain.Environment("STAGING_INVALID"))
	require.Error(t, err)
	assert.Contains(t, err.Error(), "Invalid environment")

	// Valid sandbox configuration
	err = adapter.ValidateSchedulesConfiguration(domain.DecryptedCredentials{
		APIKey: "key", ClientID: "cid", ClientSecret: "sec",
	}, domain.EnvSandbox)
	require.NoError(t, err)

	// Valid production configuration
	err = adapter.ValidateSchedulesConfiguration(domain.DecryptedCredentials{
		APIKey: "key", ClientID: "cid", ClientSecret: "sec", BaseURL: "https://apis.one-line.com",
	}, domain.EnvProduction)
	require.NoError(t, err)
}

// ─────────────────────────────────────────────────────────────────────────────
// 10. TestConnection Targeting COMMERCIAL_SCHEDULES
// ─────────────────────────────────────────────────────────────────────────────

func TestOneCommercialSchedules_TestConnection_CommercialSchedulesTarget(t *testing.T) {
	// 1. Success case: Valid token negotiation
	authServer := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		w.Header().Set("Content-Type", "application/json")
		w.WriteHeader(http.StatusOK)
		_, _ = w.Write([]byte(`{
			"access_token": "valid-token-sched",
			"token_type": "BearerToken",
			"expires_in": "3599",
			"status": "approved"
		}`))
	}))
	defer authServer.Close()

	tm := token.NewTokenManager(authServer.Client())
	adapter := adapters.NewOneAdapterWithTokenManager(tm)

	successCreds := domain.DecryptedCredentials{
		APIKey:       "one_api_key_valid",
		ClientID:     "one_client_id_valid",
		ClientSecret: "one_secret_valid",
		BaseURL:      authServer.URL,
		ExtraOptions: map[string]interface{}{
			"target_capability": string(domain.CapCommercialSchedules),
		},
	}

	result, err := adapter.TestConnection(context.Background(), successCreds, domain.EnvSandbox)
	require.NoError(t, err)
	assert.True(t, result.Success)
	assert.Equal(t, http.StatusOK, result.HTTPStatus)
	assert.Contains(t, result.Message, "ONE Commercial Schedules OAuth2 gateway")
	assert.Equal(t, []domain.Capability{domain.CapCommercialSchedules}, result.TestedCapabilities)

	// 2. Auth Failure: 401 Unauthorized from token gateway
	failServer := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		w.Header().Set("Content-Type", "application/json")
		w.WriteHeader(http.StatusUnauthorized)
		_, _ = w.Write([]byte(`{"ErrorCode": "invalid_request", "Error": "API Key is Invalid"}`))
	}))
	defer failServer.Close()

	failTM := token.NewTokenManager(failServer.Client())
	failAdapter := adapters.NewOneAdapterWithTokenManager(failTM)

	failCreds := domain.DecryptedCredentials{
		APIKey:       "bad_key",
		ClientID:     "bad_cid",
		ClientSecret: "bad_sec",
		BaseURL:      failServer.URL,
		ExtraOptions: map[string]interface{}{
			"target_capability": string(domain.CapCommercialSchedules),
		},
	}

	failResult, err := failAdapter.TestConnection(context.Background(), failCreds, domain.EnvSandbox)
	require.NoError(t, err)
	assert.False(t, failResult.Success)
	assert.Equal(t, http.StatusUnauthorized, failResult.HTTPStatus)
	assert.Equal(t, domain.ErrCodeAuthFailed, failResult.ErrorCode)

	// 3. Config Failure: Missing APIKey
	missingCreds := domain.DecryptedCredentials{
		ClientID:     "cid",
		ClientSecret: "sec",
		BaseURL:      authServer.URL,
		ExtraOptions: map[string]interface{}{
			"target_capability": string(domain.CapCommercialSchedules),
		},
	}
	missingResult, err := adapter.TestConnection(context.Background(), missingCreds, domain.EnvSandbox)
	require.NoError(t, err)
	assert.False(t, missingResult.Success)
	assert.Equal(t, http.StatusBadRequest, missingResult.HTTPStatus)
	assert.Equal(t, domain.ErrCodeInvalidConfig, missingResult.ErrorCode)
}

// ─────────────────────────────────────────────────────────────────────────────
// 11. Security: Credential Redaction in Errors and Logs
// ─────────────────────────────────────────────────────────────────────────────

func TestOneCommercialSchedules_Security_CredentialRedaction(t *testing.T) {
	rawSecret := "super_secret_client_token_password_9988"
	rawKey := "live_api_key_confidential_4411"

	creds := domain.DecryptedCredentials{
		APIKey:       rawKey,
		ClientID:     "client_alpha",
		ClientSecret: rawSecret,
	}

	// 1. fmt.Sprintf("%v") must not leak plaintext secrets
	formatted := fmt.Sprintf("%v", creds)
	assert.NotContains(t, formatted, rawSecret)
	assert.NotContains(t, formatted, rawKey)
	assert.Contains(t, formatted, "[PROTECTED_CARRIER_CREDENTIALS]")

	// 2. fmt.Sprintf("%+v") and %#v
	goFormatted := fmt.Sprintf("%#v", creds)
	assert.NotContains(t, goFormatted, rawSecret)
	assert.NotContains(t, goFormatted, rawKey)

	// 3. Error messages must sanitize raw credential values
	errWithSecret := fmt.Errorf("failed connecting to gateway with client_secret=%s and api_key=%s", rawSecret, rawKey)
	sanitized := domain.SanitizeError(errWithSecret)
	assert.NotContains(t, sanitized, rawSecret)
	assert.NotContains(t, sanitized, rawKey)

	// 4. MaskCredentials for UI representation
	rawJSON, err := json.Marshal(map[string]string{
		"api_key":       rawKey,
		"client_secret": rawSecret,
		"client_id":     "CLIENT12345",
	})
	require.NoError(t, err)
	masked := domain.MaskCredentials(string(rawJSON))
	assert.Equal(t, "••••••••", masked["client_secret"])
	assert.Equal(t, "••••••••4411", masked["api_key"])
	assert.Equal(t, "••••••••2345", masked["client_id"])
}

// ─────────────────────────────────────────────────────────────────────────────
// 12. Regression Safety: ONE Track & Trace and MSC Functionality Unaffected
// ─────────────────────────────────────────────────────────────────────────────

func TestOneCommercialSchedules_RegressionSafety(t *testing.T) {
	registry := adapters.GetDefaultRegistry()
	require.NotNil(t, registry)

	// 1. ONE adapter provides both CapTracking and CapCommercialSchedules
	oneAdapter, ok := registry.GetAdapter("ONE")
	require.True(t, ok)
	assert.True(t, oneAdapter.SupportsCapability(domain.CapTracking))
	assert.True(t, oneAdapter.SupportsCapability(domain.CapCommercialSchedules))
	assert.False(t, oneAdapter.SupportsCapability(domain.CapRates))

	// 2. MSC adapter retains all 8 existing capabilities
	mscAdapter, ok := registry.GetAdapter("MSC")
	require.True(t, ok)
	assert.True(t, mscAdapter.SupportsCapability(domain.CapTracking))
	assert.True(t, mscAdapter.SupportsCapability(domain.CapCommercialSchedules))
	assert.True(t, mscAdapter.SupportsCapability(domain.CapBooking))
	assert.True(t, mscAdapter.SupportsCapability(domain.CapOperationalVesselSchedules))
	assert.True(t, mscAdapter.SupportsCapability(domain.CapJustInTime))
	assert.True(t, mscAdapter.SupportsCapability(domain.CapContractRates))
	assert.True(t, mscAdapter.SupportsCapability(domain.CapReferential))
	assert.True(t, mscAdapter.SupportsCapability(domain.CapReporting))

	// 3. Maersk and Hapag-Lloyd remain registered
	_, maerskOk := registry.GetAdapter("MAERSK")
	assert.True(t, maerskOk)
	_, hlOk := registry.GetAdapter("HAPAG_LLOYD")
	assert.True(t, hlOk)
}
