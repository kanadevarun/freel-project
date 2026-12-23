package carrier_test

import (
	"context"
	"encoding/base64"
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

	"github.com/google/uuid"
	"github.com/stretchr/testify/assert"
	"github.com/stretchr/testify/require"

	"github.com/freel/backend/internal/carrier/adapters"
	"github.com/freel/backend/internal/carrier/adapters/token"
	"github.com/freel/backend/internal/carrier/domain"
)

// ─────────────────────────────────────────────────────────────────────────────
// 1. Token Request Construction, Query Params, Headers, and Basic Auth
// ─────────────────────────────────────────────────────────────────────────────

func TestOneContractRates_TokenRequest_ConstructionAndHeaders(t *testing.T) {
	var capturedAuthHeader string
	var capturedAPIKey string
	var capturedGrantType string
	var capturedMethod string
	var capturedAccept string
	var capturedContentType string

	server := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		capturedMethod = r.Method
		capturedAuthHeader = r.Header.Get("Authorization")
		capturedAPIKey = r.Header.Get("apikey")
		capturedAccept = r.Header.Get("Accept")
		capturedContentType = r.Header.Get("Content-Type")
		capturedGrantType = r.URL.Query().Get("grant_type")

		w.Header().Set("Content-Type", "application/json")
		w.WriteHeader(http.StatusOK)
		_, _ = w.Write([]byte(`{
			"access_token": "one-cr-test-token-998877",
			"token_type": "BearerToken",
			"expires_in": "3599",
			"status": "approved",
			"api_product_list_json": ["RATE"]
		}`))
	}))
	defer server.Close()

	tm := token.NewTokenManager(server.Client())
	_ = tm
	adapter := adapters.NewOneAdapterWithTokenManager(tm)

	creds := domain.DecryptedCredentials{
		APIKey:       "one_contract_rates_apikey_123",
		ClientID:     "one_contract_client_id_456",
		ClientSecret: "one_contract_secret_789",
		BaseURL:      server.URL,
	}

	tok, err := adapter.GetContractRatesAccessToken(context.Background(), creds, domain.EnvSandbox)
	require.NoError(t, err)
	assert.Equal(t, "one-cr-test-token-998877", tok)

	assert.Equal(t, "POST", capturedMethod)
	assert.Equal(t, "client_credentials", capturedGrantType)
	assert.Equal(t, "one_contract_rates_apikey_123", capturedAPIKey)
	assert.Equal(t, "application/json", capturedAccept)
	assert.Equal(t, "application/x-www-form-urlencoded", capturedContentType)

	// Verify HTTP Basic Authentication
	expectedBasic := "Basic " + base64.StdEncoding.EncodeToString([]byte("one_contract_client_id_456:one_contract_secret_789"))
	assert.Equal(t, expectedBasic, capturedAuthHeader)
}

// ─────────────────────────────────────────────────────────────────────────────
// 2. Token Response Parsing and Caching with String-form expires_in
// ─────────────────────────────────────────────────────────────────────────────

func TestOneContractRates_TokenResponse_ParsingAndCaching(t *testing.T) {
	var requestCount int32

	server := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		atomic.AddInt32(&requestCount, 1)
		w.Header().Set("Content-Type", "application/json")
		w.WriteHeader(http.StatusOK)
		_, _ = w.Write([]byte(`{
			"access_token": "one-cr-cached-token-112233",
			"token_type": "BearerToken",
			"expires_in": "3599",
			"issued_at": "1757899749789",
			"client_id": "2YMSuuXliJvCIIifBgwzbGNAAuESyaEk",
			"status": "approved"
		}`))
	}))
	defer server.Close()

	tm := token.NewTokenManager(server.Client())
	_ = tm
	adapter := adapters.NewOneAdapterWithTokenManager(tm)

	creds := domain.DecryptedCredentials{
		APIKey:       "key1",
		ClientID:     "cid1",
		ClientSecret: "sec1",
		BaseURL:      server.URL,
	}

	// 1. Initial request triggers HTTP call
	tok1, err := adapter.GetContractRatesAccessToken(context.Background(), creds, domain.EnvSandbox)
	require.NoError(t, err)
	assert.Equal(t, "one-cr-cached-token-112233", tok1)
	assert.Equal(t, int32(1), atomic.LoadInt32(&requestCount))

	// 2. Second request serves from cache without hitting server
	tok2, err := adapter.GetContractRatesAccessToken(context.Background(), creds, domain.EnvSandbox)
	require.NoError(t, err)
	assert.Equal(t, "one-cr-cached-token-112233", tok2)
	assert.Equal(t, int32(1), atomic.LoadInt32(&requestCount))
}

// ─────────────────────────────────────────────────────────────────────────────
// 3. Token Expiration Safety Buffer and Refresh
// ─────────────────────────────────────────────────────────────────────────────

func TestOneContractRates_Token_ExpirySafetyBufferAndRefresh(t *testing.T) {
	var tokenCalls int32

	server := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		count := atomic.AddInt32(&tokenCalls, 1)
		w.Header().Set("Content-Type", "application/json")
		w.WriteHeader(http.StatusOK)
		// Returns short lifetime (2 seconds). Safety buffer of 60s treats it as expired immediately.
		_, _ = w.Write([]byte(fmt.Sprintf(`{
			"access_token": "token-generation-%d",
			"token_type": "BearerToken",
			"expires_in": "2",
			"status": "approved"
		}`, count)))
	}))
	defer server.Close()

	tm := token.NewTokenManager(server.Client())
	_ = tm
	adapter := adapters.NewOneAdapterWithTokenManager(tm)

	creds := domain.DecryptedCredentials{
		APIKey:       "key",
		ClientID:     "cid",
		ClientSecret: "sec",
		BaseURL:      server.URL,
	}

	tok1, err := adapter.GetContractRatesAccessToken(context.Background(), creds, domain.EnvSandbox)
	require.NoError(t, err)
	assert.Equal(t, "token-generation-1", tok1)

	// Since expires_in=2s is within the 60s safety buffer, second request refreshes
	tok2, err := adapter.GetContractRatesAccessToken(context.Background(), creds, domain.EnvSandbox)
	require.NoError(t, err)
	assert.Equal(t, "token-generation-2", tok2)
	assert.Equal(t, int32(2), atomic.LoadInt32(&tokenCalls))
}

// ─────────────────────────────────────────────────────────────────────────────
// 4. Concurrency Safety (No Thundering Herd)
// ─────────────────────────────────────────────────────────────────────────────

func TestOneContractRates_Token_ConcurrencySafety(t *testing.T) {
	var requestCount int32

	server := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		atomic.AddInt32(&requestCount, 1)
		time.Sleep(20 * time.Millisecond) // Simulate gateway latency
		w.Header().Set("Content-Type", "application/json")
		w.WriteHeader(http.StatusOK)
		_, _ = w.Write([]byte(`{
			"access_token": "concurrent-one-cr-token",
			"token_type": "BearerToken",
			"expires_in": "3600",
			"status": "approved"
		}`))
	}))
	defer server.Close()

	tm := token.NewTokenManager(server.Client())
	_ = tm
	adapter := adapters.NewOneAdapterWithTokenManager(tm)

	creds := domain.DecryptedCredentials{
		APIKey:       "key",
		ClientID:     "cid",
		ClientSecret: "sec",
		BaseURL:      server.URL,
	}

	var wg sync.WaitGroup
	const goroutines = 20
	tokens := make([]string, goroutines)
	errorsList := make([]error, goroutines)

	for i := 0; i < goroutines; i++ {
		wg.Add(1)
		go func(idx int) {
			defer wg.Done()
			tok, err := adapter.GetContractRatesAccessToken(context.Background(), creds, domain.EnvSandbox)
			tokens[idx] = tok
			errorsList[idx] = err
		}(i)
	}
	wg.Wait()

	// Exactly 1 network request must have occurred due to mutex deduplication
	assert.Equal(t, int32(1), atomic.LoadInt32(&requestCount))
	for i := 0; i < goroutines; i++ {
		require.NoError(t, errorsList[i])
		assert.Equal(t, "concurrent-one-cr-token", tokens[i])
	}
}

// ─────────────────────────────────────────────────────────────────────────────
// 5. Token Cache Key Isolation (Contract Rates vs Schedules vs Tracking)
// ─────────────────────────────────────────────────────────────────────────────

func TestOneContractRates_TokenCache_KeyIsolation(t *testing.T) {
	server := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		w.Header().Set("Content-Type", "application/json")
		w.WriteHeader(http.StatusOK)
		_, _ = w.Write([]byte(`{
			"access_token": "generic-token",
			"token_type": "BearerToken",
			"expires_in": "3600",
			"status": "approved"
		}`))
	}))
	defer server.Close()

	tm := token.NewTokenManager(server.Client())
	_ = tm

	reqTracking := token.TokenRequest{
		TokenURL:     server.URL,
		ClientID:     "my-client",
		ClientSecret: "my-secret",
		ProviderCode: "ONE",
		Environment:  domain.EnvSandbox,
		KeyID:        "", // Tracking default
	}

	reqSchedules := token.TokenRequest{
		TokenURL:     server.URL,
		ClientID:     "my-client",
		ClientSecret: "my-secret",
		ProviderCode: "ONE",
		Environment:  domain.EnvSandbox,
		KeyID:        "schedules",
	}

	reqContractRates := token.TokenRequest{
		TokenURL:     server.URL,
		ClientID:     "my-client",
		ClientSecret: "my-secret",
		ProviderCode: "ONE",
		Environment:  domain.EnvSandbox,
		KeyID:        "contract_rates",
	}

	assert.NotEqual(t, reqTracking.CacheKey(), reqSchedules.CacheKey())
	assert.NotEqual(t, reqSchedules.CacheKey(), reqContractRates.CacheKey())
	assert.NotEqual(t, reqTracking.CacheKey(), reqContractRates.CacheKey())
	assert.Contains(t, reqContractRates.CacheKey(), "contract_rates")
}

// ─────────────────────────────────────────────────────────────────────────────
// 6. Token Authentication Error Handling
// ─────────────────────────────────────────────────────────────────────────────

func TestOneContractRates_Authentication_ErrorHandling(t *testing.T) {
	tests := []struct {
		name          string
		statusCode    int
		responseBody  string
		expectedCode  string
		expectedRetry bool
	}{
		{
			name:          "HTTP 401 Invalid Client Credentials",
			statusCode:    http.StatusUnauthorized,
			responseBody:  `{"error": "invalid_client", "error_description": "Bad client credentials"}`,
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
			name:          "HTTP 403 Forbidden Gateway",
			statusCode:    http.StatusForbidden,
			responseBody:  `{"message": "Forbidden"}`,
			expectedCode:  domain.ErrCodeForbidden,
			expectedRetry: false,
		},
		{
			name:          "HTTP 429 Rate Limit Exceeded",
			statusCode:    http.StatusTooManyRequests,
			responseBody:  `{"message": "Rate limit quota exceeded"}`,
			expectedCode:  domain.ErrCodeRateLimited,
			expectedRetry: true,
		},
		{
			name:          "HTTP 502 Bad Gateway",
			statusCode:    http.StatusBadGateway,
			responseBody:  `<html><body>502 Bad Gateway</body></html>`,
			expectedCode:  domain.ErrCodeUnavailable,
			expectedRetry: true,
		},
		{
			name:          "Malformed non-JSON response body",
			statusCode:    http.StatusOK,
			responseBody:  `<!DOCTYPE html><html><body>Error</body></html>`,
			expectedCode:  domain.ErrCodeInternal,
			expectedRetry: false,
		},
		{
			name:          "Empty JSON missing access_token",
			statusCode:    http.StatusOK,
			responseBody:  `{"status": "approved"}`,
			expectedCode:  domain.ErrCodeAuthFailed,
			expectedRetry: false,
		},
	}

	for _, tc := range tests {
		t.Run(tc.name, func(t *testing.T) {
			server := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
				w.Header().Set("Content-Type", "application/json")
				w.WriteHeader(tc.statusCode)
				_, _ = w.Write([]byte(tc.responseBody))
			}))
			defer server.Close()

			tm := token.NewTokenManager(server.Client())
	_ = tm
			adapter := adapters.NewOneAdapterWithTokenManager(tm)

			creds := domain.DecryptedCredentials{
				APIKey:       "key",
				ClientID:     "cid",
				ClientSecret: "sec",
				BaseURL:      server.URL,
			}

			tok, err := adapter.GetContractRatesAccessToken(context.Background(), creds, domain.EnvSandbox)
			assert.Empty(t, tok)
			require.Error(t, err)

			var integErr *domain.IntegrationError
			require.True(t, errors.As(err, &integErr))
			assert.Equal(t, tc.expectedCode, integErr.ErrorCode)
			assert.Equal(t, tc.expectedRetry, integErr.Retryable)
		})
	}
}

// ─────────────────────────────────────────────────────────────────────────────
// 7. HS256 JWT Signing and Signature Verification
// ─────────────────────────────────────────────────────────────────────────────

func TestOneContractRates_JWTSigner_SignatureVerification(t *testing.T) {
	clientSecret := "one_test_super_secret_signing_key_456"

	opts := &adapters.OneContractRateJWTOptions{
		UserGroup: "G-XX123456",
		Expiry:    1 * time.Hour,
	}

	// 1. Sign JWT
	signedToken, err := adapters.SignContractRateJWT(clientSecret, opts)
	require.NoError(t, err)
	assert.NotEmpty(t, signedToken)
	assert.Equal(t, 2, strings.Count(signedToken, "."), "JWT must have header.payload.signature format")

	// 2. Verify with matching secret passes
	parsed, err := adapters.VerifyContractRateJWT(signedToken, clientSecret)
	require.NoError(t, err)
	assert.NotNil(t, parsed)

	// 3. Verify with wrong secret fails cryptographic signature check
	wrongSecret := "different_wrong_client_secret_789"
	_, errWrong := adapters.VerifyContractRateJWT(signedToken, wrongSecret)
	require.Error(t, errWrong, "Verification with wrong secret must fail")

	// 4. Verify with malformed string fails
	_, errMalformed := adapters.VerifyContractRateJWT("not.a.valid.jwt", clientSecret)
	require.Error(t, errMalformed)
}

// ─────────────────────────────────────────────────────────────────────────────
// 8. JWT Claims Structure and Nonce Generation
// ─────────────────────────────────────────────────────────────────────────────

func TestOneContractRates_JWTSigner_Claims(t *testing.T) {
	clientSecret := "secret_key_claims_test"
	now := time.Now().UTC().Truncate(time.Second)

	opts := &adapters.OneContractRateJWTOptions{
		UserGroup: "G-CUST-9900",
		IssuedAt:  now,
		Expiry:    30 * time.Minute,
		AdditionalClaims: map[string]interface{}{
			"tenant_org_id": 42,
		},
	}

	signedToken, err := adapters.SignContractRateJWT(clientSecret, opts)
	require.NoError(t, err)

	parsed, err := adapters.VerifyContractRateJWT(signedToken, clientSecret)
	require.NoError(t, err)

	// Check user.group claim
	userGroupVal, exists := parsed.Get("user.group")
	assert.True(t, exists)
	assert.Equal(t, "G-CUST-9900", userGroupVal)

	// Check nonce claim (must be valid UUID)
	nonceVal, exists := parsed.Get("nonce")
	assert.True(t, exists)
	nonceStr, ok := nonceVal.(string)
	assert.True(t, ok)
	_, uuidErr := uuid.Parse(nonceStr)
	require.NoError(t, uuidErr, "Nonce must be a valid UUID string")

	// Check iat and exp
	assert.Equal(t, now.Unix(), parsed.IssuedAt().Unix())
	assert.Equal(t, now.Add(30*time.Minute).Unix(), parsed.Expiration().Unix())

	// Check custom claim
	tenantVal, exists := parsed.Get("tenant_org_id")
	assert.True(t, exists)
	assert.Equal(t, float64(42), tenantVal) // JSON numbers decode as float64
}

// ─────────────────────────────────────────────────────────────────────────────
// 9. JWT Expiration Validation and Rejection of Invalid Durations
// ─────────────────────────────────────────────────────────────────────────────

func TestOneContractRates_JWTSigner_ExpiryValidation(t *testing.T) {
	clientSecret := "secret_key_validation_test"

	// 1. Negative expiry rejected
	_, errNeg := adapters.SignContractRateJWT(clientSecret, &adapters.OneContractRateJWTOptions{
		Expiry: -5 * time.Minute,
	})
	require.Error(t, errNeg)
	assert.Contains(t, errNeg.Error(), "greater than zero")

	// 2. Expiry > 24 hours rejected
	_, errTooLong := adapters.SignContractRateJWT(clientSecret, &adapters.OneContractRateJWTOptions{
		Expiry: 25 * time.Hour,
	})
	require.Error(t, errTooLong)
	assert.Contains(t, errTooLong.Error(), "cannot exceed 24 hours")

	// 3. Expired token rejected during verification
	past := time.Now().UTC().Add(-2 * time.Hour)
	expiredTok, err := adapters.SignContractRateJWT(clientSecret, &adapters.OneContractRateJWTOptions{
		IssuedAt: past,
		Expiry:   10 * time.Minute, // Expired 1h50m ago
	})
	require.NoError(t, err)

	_, verifyErr := adapters.VerifyContractRateJWT(expiredTok, clientSecret)
	require.Error(t, verifyErr, "Expired token must be rejected by validator")
}

// ─────────────────────────────────────────────────────────────────────────────
// 10. BaseURL and TokenURL Resolution Hierarchy
// ─────────────────────────────────────────────────────────────────────────────

func TestOneContractRates_BaseURL_ResolutionAndValidation(t *testing.T) {
	adapter := adapters.NewOneAdapter()

	// 1. Sandbox default is Swagger documented mock server
	sandURL, err := adapter.GetContractRatesBaseURL(domain.DecryptedCredentials{}, domain.EnvSandbox)
	require.NoError(t, err)
	assert.Equal(t, "https://mockup.one-line.com/v1", sandURL)

	// 2. UAT default is Swagger documented mock server
	uatURL, err := adapter.GetContractRatesBaseURL(domain.DecryptedCredentials{}, domain.EnvUAT)
	require.NoError(t, err)
	assert.Equal(t, "https://mockup.one-line.com/v1", uatURL)

	// 3. Production fails clearly when URL is missing
	_, prodErr := adapter.GetContractRatesBaseURL(domain.DecryptedCredentials{}, domain.EnvProduction)
	require.Error(t, prodErr)
	assert.Contains(t, prodErr.Error(), "production gateway URL is not configured")

	// 4. Production rejects mockup.one-line.com
	_, mockErr := adapter.GetContractRatesBaseURL(domain.DecryptedCredentials{
		BaseURL: "https://mockup.one-line.com/v1",
	}, domain.EnvProduction)
	require.Error(t, mockErr)
	assert.Contains(t, mockErr.Error(), "mockup.one-line.com")

	// 5. Production rejects placeholder.one-line.com
	_, phErr := adapter.GetContractRatesBaseURL(domain.DecryptedCredentials{
		BaseURL: "https://placeholder.one-line.com/v1",
	}, domain.EnvProduction)
	require.Error(t, phErr)
	assert.Contains(t, phErr.Error(), "placeholder.one-line.com")

	// 6. Configured valid production URL succeeds
	validProdURL, err := adapter.GetContractRatesBaseURL(domain.DecryptedCredentials{
		BaseURL: "https://rates.one-line.com/v1",
	}, domain.EnvProduction)
	require.NoError(t, err)
	assert.Equal(t, "https://rates.one-line.com/v1", validProdURL)

	// 7. ExtraOptions takes precedence over BaseURL
	optURL, err := adapter.GetContractRatesBaseURL(domain.DecryptedCredentials{
		BaseURL: "https://rates.one-line.com/v1",
		ExtraOptions: map[string]interface{}{
			"contract_rates_base_url": "https://dedicated-rates.one-line.com/v1",
		},
	}, domain.EnvSandbox)
	require.NoError(t, err)
	assert.Equal(t, "https://dedicated-rates.one-line.com/v1", optURL)

	// 8. Environment variable takes highest precedence
	_ = os.Setenv("ONE_CONTRACT_RATES_BASE_URL", "https://env-rates.one-line.com/v1")
	defer os.Unsetenv("ONE_CONTRACT_RATES_BASE_URL")

	envURL, err := adapter.GetContractRatesBaseURL(domain.DecryptedCredentials{
		BaseURL: "https://rates.one-line.com/v1",
	}, domain.EnvSandbox)
	require.NoError(t, err)
	assert.Equal(t, "https://env-rates.one-line.com/v1", envURL)
}

func TestOneContractRates_TokenURL_Resolution(t *testing.T) {
	adapter := adapters.NewOneAdapter()

	// 1. Sandbox default derives from mock server
	sandTokenURL, err := adapter.GetContractRatesTokenURL(domain.DecryptedCredentials{}, domain.EnvSandbox)
	require.NoError(t, err)
	assert.Equal(t, "https://mockup.one-line.com/v1/oauth/accesstoken", sandTokenURL)

	// 2. Custom BaseURL automatically appends /oauth/accesstoken
	customTokenURL, err := adapter.GetContractRatesTokenURL(domain.DecryptedCredentials{
		BaseURL: "https://gateway.one-line.com/v1",
	}, domain.EnvSandbox)
	require.NoError(t, err)
	assert.Equal(t, "https://gateway.one-line.com/v1/oauth/accesstoken", customTokenURL)

	// 3. ExtraOptions override
	optTokenURL, err := adapter.GetContractRatesTokenURL(domain.DecryptedCredentials{
		ExtraOptions: map[string]interface{}{
			"contract_rates_token_url": "https://auth.one-line.com/oauth2/token",
		},
	}, domain.EnvSandbox)
	require.NoError(t, err)
	assert.Equal(t, "https://auth.one-line.com/oauth2/token", optTokenURL)
}

// ─────────────────────────────────────────────────────────────────────────────
// 11. Header Construction (Authorization, jwt, apikey, Content-Type, Accept)
// ─────────────────────────────────────────────────────────────────────────────

func TestOneContractRates_BuildHeaders(t *testing.T) {
	adapter := adapters.NewOneAdapter()

	creds := domain.DecryptedCredentials{
		APIKey: "my_api_key_xyz",
	}

	headers := adapter.BuildContractRatesHeaders(creds, "my_bearer_token", "my_signed_jwt")
	assert.Equal(t, "Bearer my_bearer_token", headers["Authorization"])
	assert.Equal(t, "my_signed_jwt", headers["jwt"])
	assert.Equal(t, "my_api_key_xyz", headers["apikey"])
	assert.Equal(t, "application/json", headers["Content-Type"])
	assert.Equal(t, "application/json", headers["Accept"])

	// Custom API key header override
	credsCustom := domain.DecryptedCredentials{
		APIKey: "my_api_key_xyz",
		ExtraOptions: map[string]interface{}{
			"api_key_header": "X-API-KEY",
		},
	}
	headersCustom := adapter.BuildContractRatesHeaders(credsCustom, "my_bearer_token", "my_signed_jwt")
	assert.Equal(t, "my_api_key_xyz", headersCustom["X-API-KEY"])
	_, hasDefault := headersCustom["apikey"]
	assert.False(t, hasDefault)
}

// ─────────────────────────────────────────────────────────────────────────────
// 12. Configuration Validation
// ─────────────────────────────────────────────────────────────────────────────

func TestOneContractRates_ValidateConfiguration(t *testing.T) {
	adapter := adapters.NewOneAdapter()

	// Missing APIKey
	err1 := adapter.ValidateContractRatesConfiguration(domain.DecryptedCredentials{
		ClientID: "cid", ClientSecret: "sec",
	}, domain.EnvSandbox)
	require.Error(t, err1)
	assert.Contains(t, err1.Error(), "Missing required ONE credentials")

	// Missing ClientID
	err2 := adapter.ValidateContractRatesConfiguration(domain.DecryptedCredentials{
		APIKey: "key", ClientSecret: "sec",
	}, domain.EnvSandbox)
	require.Error(t, err2)
	assert.Contains(t, err2.Error(), "Missing required ONE credentials")

	// Missing ClientSecret
	err3 := adapter.ValidateContractRatesConfiguration(domain.DecryptedCredentials{
		APIKey: "key", ClientID: "cid",
	}, domain.EnvSandbox)
	require.Error(t, err3)
	assert.Contains(t, err3.Error(), "Missing required ONE credentials")

	// Invalid environment
	err4 := adapter.ValidateContractRatesConfiguration(domain.DecryptedCredentials{
		APIKey: "key", ClientID: "cid", ClientSecret: "sec",
	}, domain.Environment("INVALID_ENV"))
	require.Error(t, err4)
	assert.Contains(t, err4.Error(), "Invalid environment")

	// Valid sandbox
	err5 := adapter.ValidateContractRatesConfiguration(domain.DecryptedCredentials{
		APIKey: "key", ClientID: "cid", ClientSecret: "sec",
	}, domain.EnvSandbox)
	require.NoError(t, err5)
}

// ─────────────────────────────────────────────────────────────────────────────
// 13. TestConnection with target_capability: "contract_rates"
// ─────────────────────────────────────────────────────────────────────────────

func TestOneContractRates_TestConnection_TargetCapability(t *testing.T) {
	server := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		w.Header().Set("Content-Type", "application/json")
		w.WriteHeader(http.StatusOK)
		_, _ = w.Write([]byte(`{
			"access_token": "one-cr-test-conn-token",
			"token_type": "BearerToken",
			"expires_in": "3600",
			"status": "approved"
		}`))
	}))
	defer server.Close()

	tm := token.NewTokenManager(server.Client())
	_ = tm
	adapter := adapters.NewOneAdapterWithTokenManager(tm)

	creds := domain.DecryptedCredentials{
		APIKey:       "one_key",
		ClientID:     "one_cid",
		ClientSecret: "one_sec",
		BaseURL:      server.URL,
		ExtraOptions: map[string]interface{}{
			"target_capability": "contract_rates",
		},
	}

	result, err := adapter.TestConnection(context.Background(), creds, domain.EnvSandbox)
	require.NoError(t, err)
	assert.True(t, result.Success)
	assert.Equal(t, http.StatusOK, result.HTTPStatus)
	assert.Contains(t, result.Message, "Contract Rates OAuth2 gateway and verified HS256 JWT generation")
	assert.Contains(t, result.TestedCapabilities, domain.CapContractRates)
}

// ─────────────────────────────────────────────────────────────────────────────
// 14. Security and Credential Redaction
// ─────────────────────────────────────────────────────────────────────────────

func TestOneContractRates_Security_CredentialRedaction(t *testing.T) {
	server := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		w.Header().Set("Content-Type", "application/json")
		w.WriteHeader(http.StatusUnauthorized)
		_, _ = w.Write([]byte(`{"error": "unauthorized", "message": "bad credentials"}`))
	}))
	defer server.Close()

	tm := token.NewTokenManager(server.Client())
	_ = tm
	adapter := adapters.NewOneAdapterWithTokenManager(tm)

	secretToProtect := "super_secret_value_12345"
	creds := domain.DecryptedCredentials{
		APIKey:       "apikey_to_protect_67890",
		ClientID:     "client_id_val",
		ClientSecret: secretToProtect,
		BaseURL:      server.URL,
	}

	_, err := adapter.GetContractRatesAccessToken(context.Background(), creds, domain.EnvSandbox)
	require.Error(t, err)

	errString := err.Error()
	assert.NotContains(t, errString, secretToProtect, "Client Secret must never appear in error message")
	assert.NotContains(t, errString, "apikey_to_protect_67890", "API Key must never appear in error message")
}

// ─────────────────────────────────────────────────────────────────────────────
// 15. Regression Safety (ONE Track & Trace, Commercial Schedules, MSC)
// ─────────────────────────────────────────────────────────────────────────────

func TestOneContractRates_RegressionSafety(t *testing.T) {
	adapter := adapters.NewOneAdapter()

	// Verify all 3 capabilities are declared on OneAdapter
	assert.True(t, adapter.SupportsCapability(domain.CapTracking))
	assert.True(t, adapter.SupportsCapability(domain.CapCommercialSchedules))
	assert.True(t, adapter.SupportsCapability(domain.CapContractRates))
	assert.Equal(t, "ONE", adapter.ProviderCode())
	assert.Equal(t, "ONEY", adapter.SCAC())

	// Verify MSC adapter remains intact
	mscAdapter := adapters.NewMscAdapter()
	assert.True(t, mscAdapter.SupportsCapability(domain.CapTracking))
	assert.True(t, mscAdapter.SupportsCapability(domain.CapCommercialSchedules))
	assert.True(t, mscAdapter.SupportsCapability(domain.CapContractRates))
	assert.Equal(t, "MSC", mscAdapter.ProviderCode())
}
