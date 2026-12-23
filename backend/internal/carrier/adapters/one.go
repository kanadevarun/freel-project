package adapters

import (
	"context"
	"encoding/json"
	"fmt"
	"log"
	"net/http"
	"net/url"
	"os"
	"regexp"
	"strconv"
	"strings"
	"time"

	"github.com/freel/backend/internal/carrier/adapters/httpclient"
	"github.com/freel/backend/internal/carrier/adapters/token"
	"github.com/freel/backend/internal/carrier/domain"
)

// OneAdapter implements the CarrierAdapter interface for Ocean Network Express (SCAC: ONEY).
type OneAdapter struct {
	BaseAdapter
	tokenManager *token.TokenManager
}

// NewOneAdapter constructs the official ONE carrier adapter with the default singleton TokenManager.
func NewOneAdapter() *OneAdapter {
	return NewOneAdapterWithTokenManager(token.GetDefaultTokenManager())
}

// NewOneAdapterWithTokenManager constructs a OneAdapter with a custom or test TokenManager.
func NewOneAdapterWithTokenManager(tm *token.TokenManager) *OneAdapter {
	if tm == nil {
		tm = token.GetDefaultTokenManager()
	}
	return &OneAdapter{
		BaseAdapter: BaseAdapter{
			Code:        "ONE",
			CarrierSCAC: "ONEY",
			Capabilities: []domain.Capability{
				domain.CapTracking,
				domain.CapCommercialSchedules,
				domain.CapContractRates,
			},
		},
		tokenManager: tm,
	}
}

// getCredentials extracts and trims ONE authentication credentials from DecryptedCredentials.
func (a *OneAdapter) getCredentials(creds domain.DecryptedCredentials) (apiKey, clientID, clientSecret string) {
	apiKey = strings.TrimSpace(creds.APIKey)
	clientID = strings.TrimSpace(creds.ClientID)
	clientSecret = strings.TrimSpace(creds.ClientSecret)
	if clientSecret == "" {
		clientSecret = strings.TrimSpace(creds.GetAPISecret())
	}
	return apiKey, clientID, clientSecret
}

// getBaseURL resolves the base URL for ONE Track & Trace API requests.
func (a *OneAdapter) getBaseURL(creds domain.DecryptedCredentials, env domain.Environment) string {
	if creds.BaseURL != "" {
		return strings.TrimRight(creds.BaseURL, "/")
	}
	if env == domain.EnvProduction {
		return "https://apis.one-line.com"
	}
	// Default sandbox/test environment documented in ONE Swagger
	return "https://apis-test.one-line.com"
}

// getTokenURL resolves the OAuth2 token endpoint URL.
func (a *OneAdapter) getTokenURL(creds domain.DecryptedCredentials, env domain.Environment) string {
	if creds.ExtraOptions != nil {
		if u, ok := creds.ExtraOptions["token_url"].(string); ok && strings.TrimSpace(u) != "" {
			return strings.TrimSpace(u)
		}
	}
	// If custom BaseURL is configured (e.g. mock test server), derive token endpoint from it
	if creds.BaseURL != "" {
		base := strings.TrimRight(creds.BaseURL, "/")
		if strings.HasSuffix(base, "/v1/oauth/accesstoken") {
			return base
		}
		return base + "/v1/oauth/accesstoken"
	}
	// ONE Swagger operation-level server override for token generation
	return "https://apis.one-line.com/v1/oauth/accesstoken"
}

// getHTTPClient constructs a CarrierHTTPClient configured with retries and exponential backoff.
func (a *OneAdapter) getHTTPClient(baseURL string) *httpclient.CarrierHTTPClient {
	return httpclient.NewCarrierHTTPClient(httpclient.HTTPClientConfig{
		BaseURL:        baseURL,
		Timeout:        20 * time.Second,
		MaxRetries:     2,
		InitialBackoff: 250 * time.Millisecond,
		ProviderCode:   a.Code,
	})
}

// getAccessToken negotiates a fresh or cached OAuth2 Bearer token from ONE's authentication server.
func (a *OneAdapter) getAccessToken(ctx context.Context, creds domain.DecryptedCredentials, env domain.Environment) (string, error) {
	apiKey, clientID, clientSecret := a.getCredentials(creds)
	if apiKey == "" || clientID == "" || clientSecret == "" {
		return "", domain.NewIntegrationError(
			a.Code,
			"AUTH",
			domain.ErrCodeInvalidConfig,
			"Missing required ONE credentials: api_key, client_id, and client_secret must all be configured",
			http.StatusBadRequest,
			false,
			fmt.Errorf("missing one credentials: api_key=%t client_id=%t client_secret=%t", apiKey != "", clientID != "", clientSecret != ""),
		)
	}

	queryParams := url.Values{}
	queryParams.Set("grant_type", "client_credentials")

	tokenReq := token.TokenRequest{
		TokenURL:     a.getTokenURL(creds, env),
		ClientID:     clientID,
		ClientSecret: clientSecret,
		ProviderCode: a.Code,
		Environment:  env,
		AuthMethod:   token.AuthMethodBasicAuth,
		Headers: map[string]string{
			"apikey": apiKey,
		},
		QueryParams: queryParams,
	}

	return a.tokenManager.GetToken(ctx, tokenReq)
}

// GetSchedulesBaseURL resolves and validates the base URL for ONE Commercial Schedules API requests.
// Prohibits mock and placeholder endpoints in production and enforces HTTPS.
func (a *OneAdapter) GetSchedulesBaseURL(creds domain.DecryptedCredentials, env domain.Environment) (string, error) {
	var candidate string

	// 1. Connection-specific override in ExtraOptions or creds.BaseURL
	if creds.ExtraOptions != nil {
		if u, ok := creds.ExtraOptions["schedules_base_url"].(string); ok && strings.TrimSpace(u) != "" {
			candidate = strings.TrimSpace(u)
		}
	}
	if candidate == "" && creds.BaseURL != "" && !strings.HasSuffix(creds.BaseURL, "/v1/oauth/accesstoken") {
		candidate = strings.TrimSpace(creds.BaseURL)
	}

	// 2. Environment variable override
	if candidate == "" {
		if envBase := os.Getenv("ONE_SCHEDULES_BASE_URL"); strings.TrimSpace(envBase) != "" {
			candidate = strings.TrimSpace(envBase)
		} else if envBase := os.Getenv("ONE_API_BASE_URL"); strings.TrimSpace(envBase) != "" {
			candidate = strings.TrimSpace(envBase)
		}
	}

	// 3. Environment-specific resolution and validation
	if env == domain.EnvSandbox || env == domain.EnvUAT {
		if candidate == "" {
			if uatBase := os.Getenv("ONE_SCHEDULES_UAT_BASE_URL"); strings.TrimSpace(uatBase) != "" {
				candidate = strings.TrimSpace(uatBase)
			} else if sandboxBase := os.Getenv("ONE_SCHEDULES_SANDBOX_BASE_URL"); strings.TrimSpace(sandboxBase) != "" {
				candidate = strings.TrimSpace(sandboxBase)
			} else if sandboxBase := os.Getenv("ONE_SANDBOX_BASE_URL"); strings.TrimSpace(sandboxBase) != "" {
				candidate = strings.TrimSpace(sandboxBase)
			} else {
				// Default sandbox test environment documented in ONE API specs
				candidate = "https://apis-test.one-line.com"
			}
		}
		return strings.TrimRight(candidate, "/"), nil
	}

	// 4. Production Environment Validation
	if candidate == "" {
		return "", domain.NewIntegrationError(
			a.Code,
			"CONFIG",
			domain.ErrCodeInvalidConfig,
			"ONE Commercial Schedules production base URL is not configured. Configure base_url in settings or set ONE_SCHEDULES_BASE_URL environment variable.",
			http.StatusBadRequest,
			false,
			fmt.Errorf("unconfigured production schedule endpoint"),
		)
	}

	trimmed := strings.TrimRight(candidate, "/")
	lower := strings.ToLower(trimmed)

	// Guard against unverified placeholders and mock servers in production
	if strings.Contains(lower, "placeholder.one-line.com") {
		return "", domain.NewIntegrationError(
			a.Code,
			"CONFIG",
			domain.ErrCodeInvalidConfig,
			"Prohibited placeholder host (placeholder.one-line.com) cannot be used in production.",
			http.StatusBadRequest,
			false,
			fmt.Errorf("placeholder endpoint in production: %s", trimmed),
		)
	}
	if strings.Contains(lower, "swaggerhub.com") {
		return "", domain.NewIntegrationError(
			a.Code,
			"CONFIG",
			domain.ErrCodeInvalidConfig,
			"SwaggerHub mock host cannot be used in production.",
			http.StatusBadRequest,
			false,
			fmt.Errorf("mock endpoint in production: %s", trimmed),
		)
	}
	if !strings.HasPrefix(lower, "https://") {
		return "", domain.NewIntegrationError(
			a.Code,
			"CONFIG",
			domain.ErrCodeInvalidConfig,
			"Production schedule base URL must use HTTPS.",
			http.StatusBadRequest,
			false,
			fmt.Errorf("non-https production url: %s", trimmed),
		)
	}

	return trimmed, nil
}

// GetSchedulesTokenURL resolves the OAuth2 token endpoint URL for ONE Commercial Schedules.
func (a *OneAdapter) GetSchedulesTokenURL(creds domain.DecryptedCredentials, env domain.Environment) string {
	if creds.ExtraOptions != nil {
		if u, ok := creds.ExtraOptions["schedules_token_url"].(string); ok && strings.TrimSpace(u) != "" {
			return strings.TrimSpace(u)
		}
		if u, ok := creds.ExtraOptions["token_url"].(string); ok && strings.TrimSpace(u) != "" {
			return strings.TrimSpace(u)
		}
	}

	if envToken := os.Getenv("ONE_SCHEDULES_TOKEN_URL"); strings.TrimSpace(envToken) != "" {
		return strings.TrimSpace(envToken)
	}
	if envToken := os.Getenv("ONE_TOKEN_URL"); strings.TrimSpace(envToken) != "" {
		return strings.TrimSpace(envToken)
	}

	// If custom base URL is explicitly provided in creds, derive the token endpoint from it
	if creds.ExtraOptions != nil {
		if u, ok := creds.ExtraOptions["schedules_base_url"].(string); ok && strings.TrimSpace(u) != "" {
			base := strings.TrimRight(strings.TrimSpace(u), "/")
			if strings.HasSuffix(base, "/v1/oauth/accesstoken") {
				return base
			}
			return base + "/v1/oauth/accesstoken"
		}
	}
	if creds.BaseURL != "" {
		base := strings.TrimRight(strings.TrimSpace(creds.BaseURL), "/")
		if strings.HasSuffix(base, "/v1/oauth/accesstoken") {
			return base
		}
		return base + "/v1/oauth/accesstoken"
	}

	if env == domain.EnvProduction {
		// Documented operation-level server override in ONE Commercial Schedules Swagger
		return "https://one-prod.one-line.com/v1/oauth/accesstoken"
	}
	// Default sandbox/test environment
	return "https://apis-test.one-line.com/v1/oauth/accesstoken"
}

// GetSchedulesAccessToken negotiates a fresh or cached OAuth2 Bearer token for ONE Commercial Schedules.
// KeyID is explicitly set to "schedules" to ensure token cache isolation from Track & Trace tokens.
func (a *OneAdapter) GetSchedulesAccessToken(ctx context.Context, creds domain.DecryptedCredentials, env domain.Environment) (string, error) {
	apiKey, clientID, clientSecret := a.getCredentials(creds)
	if apiKey == "" || clientID == "" || clientSecret == "" {
		return "", domain.NewIntegrationError(
			a.Code,
			"AUTH",
			domain.ErrCodeInvalidConfig,
			"Missing required ONE credentials: api_key, client_id, and client_secret must all be configured",
			http.StatusBadRequest,
			false,
			fmt.Errorf("missing one credentials: api_key=%t client_id=%t client_secret=%t", apiKey != "", clientID != "", clientSecret != ""),
		)
	}

	queryParams := url.Values{}
	queryParams.Set("grant_type", "client_credentials")

	tokenReq := token.TokenRequest{
		TokenURL:     a.GetSchedulesTokenURL(creds, env),
		ClientID:     clientID,
		ClientSecret: clientSecret,
		ProviderCode: a.Code,
		Environment:  env,
		AuthMethod:   token.AuthMethodBasicAuth,
		Headers: map[string]string{
			"apikey": apiKey,
		},
		QueryParams: queryParams,
		KeyID:       "schedules",
	}

	return a.tokenManager.GetToken(ctx, tokenReq)
}

// ValidateSchedulesConfiguration validates credentials, environment, and endpoint configuration.
func (a *OneAdapter) ValidateSchedulesConfiguration(creds domain.DecryptedCredentials, env domain.Environment) error {
	apiKey, clientID, clientSecret := a.getCredentials(creds)
	if apiKey == "" || clientID == "" || clientSecret == "" {
		return domain.NewIntegrationError(
			a.Code,
			"VALIDATE",
			domain.ErrCodeInvalidConfig,
			"Missing required ONE credentials: api_key, client_id, and client_secret must all be configured",
			http.StatusBadRequest,
			false,
			fmt.Errorf("missing one credentials: api_key=%t client_id=%t client_secret=%t", apiKey != "", clientID != "", clientSecret != ""),
		)
	}

	if env != domain.EnvProduction && env != domain.EnvSandbox && env != domain.EnvUAT {
		return domain.NewIntegrationError(
			a.Code,
			"VALIDATE",
			domain.ErrCodeInvalidConfig,
			fmt.Sprintf("Invalid environment %q. Allowed: PRODUCTION, SANDBOX, UAT", env),
			http.StatusBadRequest,
			false,
			fmt.Errorf("invalid environment: %s", env),
		)
	}

	// Validate base URL resolution and constraints
	if _, err := a.GetSchedulesBaseURL(creds, env); err != nil {
		return err
	}

	// Validate token endpoint URL resolution
	tokenURL := a.GetSchedulesTokenURL(creds, env)
	if tokenURL == "" || (!strings.HasPrefix(tokenURL, "http://") && !strings.HasPrefix(tokenURL, "https://")) {
		return domain.NewIntegrationError(
			a.Code,
			"VALIDATE",
			domain.ErrCodeInvalidConfig,
			fmt.Sprintf("Invalid token endpoint URL: %q", tokenURL),
			http.StatusBadRequest,
			false,
			fmt.Errorf("invalid token url: %s", tokenURL),
		)
	}

	return nil
}

// TestConnection validates credentials and connectivity with ONE's OAuth2 and Track & Trace APIs.
func (a *OneAdapter) TestConnection(ctx context.Context, creds domain.DecryptedCredentials, env domain.Environment) (*domain.TestConnectionResult, error) {
	start := time.Now()

	apiKey, clientID, clientSecret := a.getCredentials(creds)
	if apiKey == "" || clientID == "" || clientSecret == "" {
		return &domain.TestConnectionResult{
			Success:            false,
			Message:            "Missing required ONE credentials: api_key, client_id, and client_secret are all required.",
			LatencyMs:          time.Since(start).Milliseconds(),
			TestedEnvironment:  env,
			TestedCapabilities: a.Capabilities,
			ErrorCode:          domain.ErrCodeInvalidConfig,
			HTTPStatus:         http.StatusBadRequest,
		}, nil
	}

	// Target capability specific test branch: Commercial Schedules
	if creds.ExtraOptions != nil {
		if capTarget, ok := creds.ExtraOptions["target_capability"].(string); ok && capTarget == string(domain.CapCommercialSchedules) {
			if cfgErr := a.ValidateSchedulesConfiguration(creds, env); cfgErr != nil {
				return &domain.TestConnectionResult{
					Success:            false,
					Message:            fmt.Sprintf("ONE Commercial Schedules configuration invalid: %s", domain.SanitizeError(cfgErr)),
					LatencyMs:          time.Since(start).Milliseconds(),
					TestedEnvironment:  env,
					TestedCapabilities: []domain.Capability{domain.CapCommercialSchedules},
					ErrorCode:          domain.ErrCodeInvalidConfig,
					HTTPStatus:         http.StatusBadRequest,
				}, nil
			}

			a.tokenManager.InvalidateIfMatches(a.Code, clientID, env, "")
			_, err := a.GetSchedulesAccessToken(ctx, creds, env)
			if err != nil {
				return &domain.TestConnectionResult{
					Success:            false,
					Message:            fmt.Sprintf("ONE Commercial Schedules OAuth2 authentication failed: %s", domain.SanitizeError(err)),
					LatencyMs:          time.Since(start).Milliseconds(),
					TestedEnvironment:  env,
					TestedCapabilities: []domain.Capability{domain.CapCommercialSchedules},
					ErrorCode:          domain.ErrCodeAuthFailed,
					HTTPStatus:         http.StatusUnauthorized,
				}, nil
			}

			return &domain.TestConnectionResult{
				Success:            true,
				Message:            "Successfully authenticated with ONE Commercial Schedules OAuth2 gateway (client credentials and API Key verified).",
				LatencyMs:          time.Since(start).Milliseconds(),
				TestedEnvironment:  env,
				TestedCapabilities: []domain.Capability{domain.CapCommercialSchedules},
				HTTPStatus:         http.StatusOK,
			}, nil
		}

		// Target capability specific test branch: Contract Rates
		if capTarget, ok := creds.ExtraOptions["target_capability"].(string); ok && (capTarget == string(domain.CapContractRates) || capTarget == "CONTRACT_RATES" || capTarget == "contract_rates") {
			if cfgErr := a.ValidateContractRatesConfiguration(creds, env); cfgErr != nil {
				return &domain.TestConnectionResult{
					Success:            false,
					Message:            fmt.Sprintf("ONE Contract Rates configuration invalid: %s", domain.SanitizeError(cfgErr)),
					LatencyMs:          time.Since(start).Milliseconds(),
					TestedEnvironment:  env,
					TestedCapabilities: []domain.Capability{domain.CapContractRates},
					ErrorCode:          domain.ErrCodeInvalidConfig,
					HTTPStatus:         http.StatusBadRequest,
				}, nil
			}

			a.tokenManager.InvalidateIfMatches(a.Code, clientID, env, "")
			_, err := a.GetContractRatesAccessToken(ctx, creds, env)
			if err != nil {
				return &domain.TestConnectionResult{
					Success:            false,
					Message:            fmt.Sprintf("ONE Contract Rates OAuth2 authentication failed: %s", domain.SanitizeError(err)),
					LatencyMs:          time.Since(start).Milliseconds(),
					TestedEnvironment:  env,
					TestedCapabilities: []domain.Capability{domain.CapContractRates},
					ErrorCode:          domain.ErrCodeAuthFailed,
					HTTPStatus:         http.StatusUnauthorized,
				}, nil
			}

			// Verify JWT generation with client_secret
			_, jwtErr := a.SignContractRateJWT(creds, nil)
			if jwtErr != nil {
				return &domain.TestConnectionResult{
					Success:            false,
					Message:            fmt.Sprintf("ONE Contract Rates JWT generation failed: %s", domain.SanitizeError(jwtErr)),
					LatencyMs:          time.Since(start).Milliseconds(),
					TestedEnvironment:  env,
					TestedCapabilities: []domain.Capability{domain.CapContractRates},
					ErrorCode:          domain.ErrCodeAuthFailed,
					HTTPStatus:         http.StatusBadRequest,
				}, nil
			}

			return &domain.TestConnectionResult{
				Success:            true,
				Message:            "Successfully authenticated with ONE Contract Rates OAuth2 gateway and verified HS256 JWT generation.",
				LatencyMs:          time.Since(start).Milliseconds(),
				TestedEnvironment:  env,
				TestedCapabilities: []domain.Capability{domain.CapContractRates},
				HTTPStatus:         http.StatusOK,
			}, nil
		}
	}

	// 1. Invalidate cached token to force live authentication test
	a.tokenManager.Invalidate(a.Code, clientID, env)

	// 2. Negotiate OAuth access token
	bearerToken, err := a.getAccessToken(ctx, creds, env)
	if err != nil {
		return &domain.TestConnectionResult{
			Success:            false,
			Message:            fmt.Sprintf("ONE OAuth2 token authentication failed: %s", domain.SanitizeError(err)),
			LatencyMs:          time.Since(start).Milliseconds(),
			TestedEnvironment:  env,
			TestedCapabilities: a.Capabilities,
			ErrorCode:          domain.ErrCodeAuthFailed,
			HTTPStatus:         http.StatusUnauthorized,
		}, nil
	}

	// 3. Make safe read-only verification request against the tracking API (/v2/events)
	baseURL := a.getBaseURL(creds, env)
	client := a.getHTTPClient(baseURL)
	headers := map[string]string{
		"Authorization": fmt.Sprintf("Bearer %s", bearerToken),
		"apikey":        apiKey,
		"Accept":        "application/json",
	}

	testRef := "ONEY0000000"
	if creds.ExtraOptions != nil {
		if tc, ok := creds.ExtraOptions["test_container"].(string); ok && tc != "" {
			testRef = tc
		}
	}

	testEndpoint := fmt.Sprintf("/v2/events?limit=1&equipmentReference=%s", url.QueryEscape(testRef))
	_, statusCode, _, err := client.ExecuteWithHeaders(ctx, "GET", testEndpoint, headers, nil)
	latency := time.Since(start).Milliseconds()

	if err != nil {
		// DCSA APIs return 404 if reference has no events, which confirms successful gateway routing and authentication
		if statusCode == http.StatusNotFound {
			return &domain.TestConnectionResult{
				Success:            true,
				Message:            "Successfully authenticated with ONE OAuth2 gateway and verified Track & Trace API connectivity (probe reference returned 404 Not Found as expected).",
				LatencyMs:          latency,
				TestedEnvironment:  env,
				TestedCapabilities: a.Capabilities,
				HTTPStatus:         http.StatusOK,
			}, nil
		}

		// 401 or 403 indicates invalid API Key or permissions for the tracking endpoint
		if statusCode == http.StatusUnauthorized || statusCode == http.StatusForbidden {
			return &domain.TestConnectionResult{
				Success:            false,
				Message:            fmt.Sprintf("ONE Track & Trace endpoint access rejected (%d): %s", statusCode, domain.SanitizeError(err)),
				LatencyMs:          latency,
				TestedEnvironment:  env,
				TestedCapabilities: a.Capabilities,
				ErrorCode:          domain.ErrCodeAuthFailed,
				HTTPStatus:         statusCode,
			}, nil
		}

		return &domain.TestConnectionResult{
			Success:            false,
			Message:            fmt.Sprintf("ONE API gateway connection test failed: %s", domain.SanitizeError(err)),
			LatencyMs:          latency,
			TestedEnvironment:  env,
			TestedCapabilities: a.Capabilities,
			ErrorCode:          domain.ErrCodeUnavailable,
			HTTPStatus:         statusCode,
		}, nil
	}

	return &domain.TestConnectionResult{
		Success:            true,
		Message:            "Successfully authenticated with ONE OAuth2 gateway and verified Track & Trace API connectivity.",
		LatencyMs:          latency,
		TestedEnvironment:  env,
		TestedCapabilities: a.Capabilities,
		HTTPStatus:         statusCode,
	}, nil
}

// GetTracking queries ONE's DCSA Track & Trace API v2.2 (/v2/events).
func (a *OneAdapter) GetTracking(ctx context.Context, creds domain.DecryptedCredentials, env domain.Environment, req domain.TrackingRequest) (*domain.NormalizedTrackingResult, error) {
	if err := a.CheckCapability(domain.CapTracking); err != nil {
		return nil, err
	}

	queryParams := url.Values{}
	var ref string

	container := strings.TrimSpace(req.ContainerNumber)
	booking := strings.TrimSpace(req.BookingNumber)
	mbl := strings.TrimSpace(req.MBLNumber)

	// ONE specifically recommends equipmentReference (container) for lowest latency lookup
	if container != "" {
		queryParams.Set("equipmentReference", container)
		ref = container
	} else if booking != "" {
		queryParams.Set("carrierBookingReference", booking)
		ref = booking
	} else if mbl != "" {
		queryParams.Set("transportDocumentReference", mbl)
		ref = mbl
	} else {
		return nil, domain.NewIntegrationError(
			a.Code,
			"GET_TRACKING",
			domain.ErrCodeInvalidRequest,
			"Tracking identifier required for ONE: must provide container_number, booking_number, or mbl_number",
			http.StatusBadRequest,
			false,
			fmt.Errorf("missing tracking identifier"),
		)
	}

	// Default limit=100 per ONE DCSA Track & Trace v2.2 OpenAPI specification
	limit := "100"
	if creds.ExtraOptions != nil {
		if l, ok := creds.ExtraOptions["limit"].(string); ok && strings.TrimSpace(l) != "" {
			limit = strings.TrimSpace(l)
		} else if li, ok := creds.ExtraOptions["limit"].(int); ok && li > 0 {
			limit = strconv.Itoa(li)
		}
		if et, ok := creds.ExtraOptions["event_type"].(string); ok && strings.TrimSpace(et) != "" {
			queryParams.Set("eventType", strings.TrimSpace(et))
		}
		if s, ok := creds.ExtraOptions["sort"].(string); ok && strings.TrimSpace(s) != "" {
			queryParams.Set("sort", strings.TrimSpace(s))
		}
	}
	queryParams.Set("limit", limit)

	baseURL := a.getBaseURL(creds, env)
	if !strings.HasPrefix(baseURL, "https://") && !strings.HasPrefix(baseURL, "http://") {
		return nil, domain.NewIntegrationError(
			a.Code,
			"GET_TRACKING",
			domain.ErrCodeInvalidConfig,
			fmt.Sprintf("Invalid ONE tracking base URL: must use HTTPS protocol (%s)", baseURL),
			http.StatusBadRequest,
			false,
			fmt.Errorf("invalid base url protocol"),
		)
	}

	apiKey, clientID, _ := a.getCredentials(creds)
	tokenReqQuery := url.Values{}
	tokenReqQuery.Set("grant_type", "client_credentials")

	tokenRequestObj := token.TokenRequest{
		TokenURL:     a.getTokenURL(creds, env),
		ClientID:     clientID,
		ClientSecret: creds.ClientSecret,
		ProviderCode: a.Code,
		Environment:  env,
		AuthMethod:   token.AuthMethodBasicAuth,
		Headers: map[string]string{
			"apikey": apiKey,
		},
		QueryParams: tokenReqQuery,
	}

	bearerToken, err := a.tokenManager.GetToken(ctx, tokenRequestObj)
	if err != nil {
		return nil, err
	}

	headers := map[string]string{
		"Authorization": fmt.Sprintf("Bearer %s", bearerToken),
		"apikey":        apiKey,
		"Accept":        "application/json",
	}

	client := a.getHTTPClient(baseURL)
	endpoint := fmt.Sprintf("/v2/events?%s", queryParams.Encode())

	respBody, statusCode, _, err := client.ExecuteWithHeaders(ctx, "GET", endpoint, headers, nil)

	// Automatic 401 token refresh with exactly one retry
	if statusCode == http.StatusUnauthorized {
		a.tokenManager.InvalidateIfMatches(a.Code, clientID, env, bearerToken)

		freshToken, tokenErr := a.tokenManager.GetToken(ctx, tokenRequestObj)
		if tokenErr != nil {
			return nil, domain.NewIntegrationError(
				a.Code,
				"GET_TRACKING",
				domain.ErrCodeAuthFailed,
				fmt.Sprintf("ONE token refresh failed after 401 Unauthorized: %s", domain.SanitizeError(tokenErr)),
				http.StatusUnauthorized,
				false,
				tokenErr,
			)
		}

		headers["Authorization"] = fmt.Sprintf("Bearer %s", freshToken)

		retryRespBody, retryStatus, _, retryErr := client.ExecuteWithHeaders(ctx, "GET", endpoint, headers, nil)
		if retryErr != nil {
			return nil, a.handleHTTPError(retryStatus, retryErr)
		}
		respBody = retryRespBody
		statusCode = retryStatus
	} else if err != nil {
		return nil, a.handleHTTPError(statusCode, err)
	}

	trimmed := strings.TrimSpace(string(respBody))
	if trimmed == "" || trimmed == "[]" {
		return NormalizeDCSATrackingEvents(a.CarrierSCAC, ref, []domain.DCSAEvent{}), nil
	}

	events, err := domain.DecodeDCSAEvents(respBody)
	if err != nil {
		return nil, domain.NewIntegrationError(
			a.Code,
			"GET_TRACKING",
			domain.ErrCodeInternal,
			fmt.Sprintf("Failed to decode ONE DCSA Track & Trace events: %s", domain.SanitizeError(err)),
			http.StatusInternalServerError,
			false,
			err,
		)
	}

	// Diagnostic warning when results reach or exceed configured limit (ONE Swagger default is 100)
	limitInt, _ := strconv.Atoi(limit)
	if limitInt <= 0 {
		limitInt = 100
	}
	if len(events) >= limitInt {
		log.Printf("[OneAdapter:GET_TRACKING] Warning: Response returned %d events for reference %q, reaching the configured limit (%d). Multi-container bookings may experience event truncation as ONE Track & Trace API does not document cursor pagination.", len(events), ref, limitInt)
	}

	return NormalizeDCSATrackingEvents(a.CarrierSCAC, ref, events), nil
}

// handleHTTPError maps HTTP error codes from ONE API into canonical domain.IntegrationError.
func (a *OneAdapter) handleHTTPError(statusCode int, originalErr error) error {
	sanitized := domain.SanitizeError(originalErr)

	switch statusCode {
	case http.StatusBadRequest:
		return domain.NewIntegrationError(
			a.Code,
			"GET_TRACKING",
			domain.ErrCodeInvalidRequest,
			fmt.Sprintf("ONE API rejected tracking request as invalid (400): %s", sanitized),
			http.StatusBadRequest,
			false,
			originalErr,
		)
	case http.StatusUnauthorized:
		return domain.NewIntegrationError(
			a.Code,
			"GET_TRACKING",
			domain.ErrCodeAuthFailed,
			fmt.Sprintf("ONE API authentication rejected (401): invalid credentials or expired token: %s", sanitized),
			http.StatusUnauthorized,
			false,
			originalErr,
		)
	case http.StatusForbidden:
		return domain.NewIntegrationError(
			a.Code,
			"GET_TRACKING",
			domain.ErrCodeForbidden,
			fmt.Sprintf("ONE API access forbidden (403): check subscription permissions and apikey: %s", sanitized),
			http.StatusForbidden,
			false,
			originalErr,
		)
	case http.StatusNotFound:
		return domain.NewIntegrationError(
			a.Code,
			"GET_TRACKING",
			domain.ErrCodeNotFound,
			fmt.Sprintf("No tracking events found for the requested ONE reference: %s", sanitized),
			http.StatusNotFound,
			false,
			originalErr,
		)
	case http.StatusTooManyRequests:
		return domain.NewIntegrationError(
			a.Code,
			"GET_TRACKING",
			domain.ErrCodeRateLimited,
			"ONE Track & Trace rate limit exceeded. Please retry later.",
			http.StatusTooManyRequests,
			true,
			originalErr,
		)
	case http.StatusBadGateway, http.StatusServiceUnavailable, http.StatusGatewayTimeout:
		return domain.NewIntegrationError(
			a.Code,
			"GET_TRACKING",
			domain.ErrCodeUnavailable,
			fmt.Sprintf("ONE API gateway is temporarily unavailable (%d): %s", statusCode, sanitized),
			statusCode,
			true,
			originalErr,
		)
	default:
		return domain.NewIntegrationError(
			a.Code,
			"GET_TRACKING",
			domain.ErrCodeInternal,
			fmt.Sprintf("ONE API returned unexpected error (%d): %s", statusCode, sanitized),
			statusCode,
			false,
			originalErr,
		)
	}
}

// ─────────────────────────────────────────────────────────────────────────────
// Commercial Schedules Implementation (DCSA Commercial Schedules v1.0)
// ─────────────────────────────────────────────────────────────────────────────

const (
	oneP2PRoutesPath       = "/v1/point-to-point-routes"
	onePortSchedulesPath   = "/v1/port-schedules"
	oneVesselSchedulesPath = "/v1/vessel-schedules"
)

var (
	oneUNLocodeRegex  = regexp.MustCompile(`^[A-Z]{2}[A-Z2-9]{3}$`)
	oneDateRegex      = regexp.MustCompile(`^\d{4}-\d{2}-\d{2}$`)
	oneVesselIMORegex = regexp.MustCompile(`^[0-9]{7}$`)
)

type oneServicePartnerDTO struct {
	CarrierCode               string `json:"carrierCode,omitempty"`
	CarrierCodeListProvider   string `json:"carrierCodeListProvider,omitempty"`
	CarrierServiceName        string `json:"carrierServiceName,omitempty"`
	CarrierServiceCode        string `json:"carrierServiceCode,omitempty"`
	CarrierImportVoyageNumber string `json:"carrierImportVoyageNumber,omitempty"`
	CarrierExportVoyageNumber string `json:"carrierExportVoyageNumber,omitempty"`
}

type oneTransportDTO struct {
	ModeOfTransport                string                `json:"modeOfTransport"`
	Vessel                         *domain.VesselDetails `json:"vessel,omitempty"`
	PortVisitReference             *string               `json:"portVisitReference,omitempty"`
	TransportCallReference         *string               `json:"transportCallReference,omitempty"`
	CarrierServiceCode             *string               `json:"carrierServiceCode,omitempty"`
	UniversalServiceReference      *string               `json:"universalServiceReference,omitempty"`
	UniversalImportVoyageReference *string               `json:"universalImportVoyageReference,omitempty"`
	UniversalExportVoyageReference *string               `json:"universalExportVoyageReference,omitempty"`
	ServicePartners                json.RawMessage       `json:"servicePartners,omitempty"`
}

type oneLegDTO struct {
	SequenceNumber    int32                          `json:"sequenceNumber"`
	Transport         oneTransportDTO                `json:"transport"`
	Departure         domain.SchedulePlace           `json:"departure"`
	Arrival           domain.SchedulePlace           `json:"arrival"`
	IntermediateCalls []domain.ScheduleTransportCall `json:"intermediateCalls,omitempty"`
}

type onePointToPointDTO struct {
	SolutionNumber            int32                       `json:"solutionNumber"`
	PlaceOfReceipt            domain.SchedulePlace        `json:"placeOfReceipt"`
	PlaceOfDelivery           domain.SchedulePlace        `json:"placeOfDelivery"`
	ReceiptTypeAtOrigin       *string                     `json:"receiptTypeAtOrigin,omitempty"`
	DeliveryTypeAtDestination *string                     `json:"deliveryTypeAtDestination,omitempty"`
	TransitTime               *float64                    `json:"transitTime,omitempty"`
	Legs                      []oneLegDTO                 `json:"legs"`
	CutOffTimes               []domain.ScheduleCutOffTime `json:"cutOffTimes,omitempty"`
}

type onePortScheduleVesselDTO struct {
	Vessel          domain.VesselDetails       `json:"vessel"`
	IsDummyVessel   bool                       `json:"isDummyVessel"`
	ServicePartners json.RawMessage            `json:"servicePartners,omitempty"`
	Timestamps      []domain.ScheduleTimestamp `json:"timestamps,omitempty"`
}

type onePortScheduleDTO struct {
	Location        domain.ScheduleLocation    `json:"location"`
	VesselSchedules []onePortScheduleVesselDTO `json:"vesselSchedules"`
}

type oneDetailedErrorDTO struct {
	ErrorCode        int    `json:"errorCode,omitempty"`
	ErrorCodeMessage string `json:"errorCodeMessage,omitempty"`
	ErrorCodeText    string `json:"errorCodeText,omitempty"`
	Property         string `json:"property,omitempty"`
	Value            string `json:"value,omitempty"`
}

type oneErrorResponseDTO struct {
	HTTPMethod                   string                `json:"httpMethod,omitempty"`
	RequestURI                   string                `json:"requestUri,omitempty"`
	StatusCode                   int                   `json:"statusCode,omitempty"`
	StatusCodeText               string                `json:"statusCodeText,omitempty"`
	StatusCodeMessage            string                `json:"statusCodeMessage,omitempty"`
	ProviderCorrelationReference string                `json:"providerCorrelationReference,omitempty"`
	ErrorDateTime                string                `json:"errorDateTime,omitempty"`
	Errors                       []oneDetailedErrorDTO `json:"errors,omitempty"`
}

// parseServicePartner decodes either an array of service partners (taking the first item)
// or a single service partner object into domain.ServicePartnerDetails.
func parseServicePartner(raw json.RawMessage) *domain.ServicePartnerDetails {
	if len(raw) == 0 || string(raw) == "null" {
		return nil
	}
	trimmed := strings.TrimSpace(string(raw))
	if strings.HasPrefix(trimmed, "[") {
		var list []oneServicePartnerDTO
		if err := json.Unmarshal(raw, &list); err == nil && len(list) > 0 {
			return &domain.ServicePartnerDetails{
				CarrierServiceName:        list[0].CarrierServiceName,
				CarrierServiceCode:        list[0].CarrierServiceCode,
				CarrierImportVoyageNumber: list[0].CarrierImportVoyageNumber,
				CarrierExportVoyageNumber: list[0].CarrierExportVoyageNumber,
			}
		}
	} else if strings.HasPrefix(trimmed, "{") {
		var single oneServicePartnerDTO
		if err := json.Unmarshal(raw, &single); err == nil {
			return &domain.ServicePartnerDetails{
				CarrierServiceName:        single.CarrierServiceName,
				CarrierServiceCode:        single.CarrierServiceCode,
				CarrierImportVoyageNumber: single.CarrierImportVoyageNumber,
				CarrierExportVoyageNumber: single.CarrierExportVoyageNumber,
			}
		}
	}
	return nil
}

func (dto *onePointToPointDTO) toDomain() domain.PointToPointRouteSolution {
	legs := make([]domain.ScheduleLeg, len(dto.Legs))
	for i, leg := range dto.Legs {
		legs[i] = domain.ScheduleLeg{
			SequenceNumber: leg.SequenceNumber,
			Transport: domain.ScheduleTransport{
				ModeOfTransport:                leg.Transport.ModeOfTransport,
				Vessel:                         leg.Transport.Vessel,
				PortVisitReference:             leg.Transport.PortVisitReference,
				TransportCallReference:         leg.Transport.TransportCallReference,
				CarrierServiceCode:             leg.Transport.CarrierServiceCode,
				UniversalServiceReference:      leg.Transport.UniversalServiceReference,
				UniversalImportVoyageReference: leg.Transport.UniversalImportVoyageReference,
				UniversalExportVoyageReference: leg.Transport.UniversalExportVoyageReference,
				ServicePartners:                parseServicePartner(leg.Transport.ServicePartners),
			},
			Departure:         leg.Departure,
			Arrival:           leg.Arrival,
			IntermediateCalls: leg.IntermediateCalls,
		}
	}
	return domain.PointToPointRouteSolution{
		SolutionNumber:            dto.SolutionNumber,
		PlaceOfReceipt:            dto.PlaceOfReceipt,
		PlaceOfDelivery:           dto.PlaceOfDelivery,
		ReceiptTypeAtOrigin:       dto.ReceiptTypeAtOrigin,
		DeliveryTypeAtDestination: dto.DeliveryTypeAtDestination,
		TransitTime:               dto.TransitTime,
		Legs:                      legs,
		CutOffTimes:               dto.CutOffTimes,
	}
}

func (dto *onePortScheduleDTO) toDomain() domain.PortSchedule {
	vesselSchedules := make([]domain.PortScheduleVesselSchedule, len(dto.VesselSchedules))
	for i, vs := range dto.VesselSchedules {
		vesselSchedules[i] = domain.PortScheduleVesselSchedule{
			Vessel:          vs.Vessel,
			IsDummyVessel:   vs.IsDummyVessel,
			ServicePartners: parseServicePartner(vs.ServicePartners),
			Timestamps:      vs.Timestamps,
		}
	}
	return domain.PortSchedule{
		Location:        dto.Location,
		VesselSchedules: vesselSchedules,
	}
}

func (a *OneAdapter) validateOneP2PRequest(req domain.PointToPointRoutesRequest) error {
	pReceipt := strings.ToUpper(strings.TrimSpace(req.PlaceOfReceipt))
	if pReceipt == "" {
		return domain.NewIntegrationError(a.Code, "GET_P2P_ROUTES", domain.ErrCodeInvalidRequest, "placeOfReceipt (UNLocationCode) is mandatory", http.StatusBadRequest, false, nil)
	}
	if !oneUNLocodeRegex.MatchString(pReceipt) {
		return domain.NewIntegrationError(a.Code, "GET_P2P_ROUTES", domain.ErrCodeInvalidRequest, fmt.Sprintf("placeOfReceipt '%s' is invalid; must be 5-character UNLocationCode matching pattern ^[A-Z]{2}[A-Z2-9]{3}$", pReceipt), http.StatusBadRequest, false, nil)
	}

	pDelivery := strings.ToUpper(strings.TrimSpace(req.PlaceOfDelivery))
	if pDelivery == "" {
		return domain.NewIntegrationError(a.Code, "GET_P2P_ROUTES", domain.ErrCodeInvalidRequest, "placeOfDelivery (UNLocationCode) is mandatory", http.StatusBadRequest, false, nil)
	}
	if !oneUNLocodeRegex.MatchString(pDelivery) {
		return domain.NewIntegrationError(a.Code, "GET_P2P_ROUTES", domain.ErrCodeInvalidRequest, fmt.Sprintf("placeOfDelivery '%s' is invalid; must be 5-character UNLocationCode matching pattern ^[A-Z]{2}[A-Z2-9]{3}$", pDelivery), http.StatusBadRequest, false, nil)
	}

	hasDeparture := req.DepartureStartDate != "" || req.DepartureEndDate != ""
	hasArrival := req.ArrivalStartDate != "" || req.ArrivalEndDate != ""
	if hasDeparture && hasArrival {
		return domain.NewIntegrationError(a.Code, "GET_P2P_ROUTES", domain.ErrCodeInvalidRequest, "invalid query: departure date filters (departureStartDate/departureEndDate) must not be mixed with arrival date filters (arrivalStartDate/arrivalEndDate)", http.StatusBadRequest, false, nil)
	}

	for _, d := range []struct {
		name, val string
	}{
		{"departureStartDate", req.DepartureStartDate},
		{"departureEndDate", req.DepartureEndDate},
		{"arrivalStartDate", req.ArrivalStartDate},
		{"arrivalEndDate", req.ArrivalEndDate},
	} {
		if d.val != "" && !oneDateRegex.MatchString(d.val) {
			return domain.NewIntegrationError(a.Code, "GET_P2P_ROUTES", domain.ErrCodeInvalidRequest, fmt.Sprintf("%s '%s' must be in YYYY-MM-DD format", d.name, d.val), http.StatusBadRequest, false, nil)
		}
	}

	if req.ReceiptTypeAtOrigin != "" {
		rcv := strings.ToUpper(strings.TrimSpace(req.ReceiptTypeAtOrigin))
		if rcv != domain.ReceiptTypeCY && rcv != domain.ReceiptTypeSD && rcv != domain.ReceiptTypeCFS {
			return domain.NewIntegrationError(a.Code, "GET_P2P_ROUTES", domain.ErrCodeInvalidRequest, fmt.Sprintf("receiptTypeAtOrigin '%s' is invalid; allowed values: CY, SD, CFS", rcv), http.StatusBadRequest, false, nil)
		}
	}

	if req.DeliveryTypeAtDestination != "" {
		del := strings.ToUpper(strings.TrimSpace(req.DeliveryTypeAtDestination))
		if del != domain.ReceiptTypeCY && del != domain.ReceiptTypeSD && del != domain.ReceiptTypeCFS {
			return domain.NewIntegrationError(a.Code, "GET_P2P_ROUTES", domain.ErrCodeInvalidRequest, fmt.Sprintf("deliveryTypeAtDestination '%s' is invalid; allowed values: CY, SD, CFS", del), http.StatusBadRequest, false, nil)
		}
	}

	return nil
}

func (a *OneAdapter) validateOnePortSchedulesRequest(req domain.PortSchedulesRequest) error {
	loc := strings.ToUpper(strings.TrimSpace(req.UNLocationCode))
	if loc == "" {
		return domain.NewIntegrationError(a.Code, "GET_PORT_SCHEDULES", domain.ErrCodeInvalidRequest, "UNLocationCode is mandatory", http.StatusBadRequest, false, nil)
	}
	if !oneUNLocodeRegex.MatchString(loc) {
		return domain.NewIntegrationError(a.Code, "GET_PORT_SCHEDULES", domain.ErrCodeInvalidRequest, fmt.Sprintf("UNLocationCode '%s' is invalid; must be 5-character UNLocationCode matching pattern ^[A-Z]{2}[A-Z2-9]{3}$", loc), http.StatusBadRequest, false, nil)
	}

	dt := strings.TrimSpace(req.Date)
	if dt == "" {
		return domain.NewIntegrationError(a.Code, "GET_PORT_SCHEDULES", domain.ErrCodeInvalidRequest, "date is mandatory", http.StatusBadRequest, false, nil)
	}
	if !oneDateRegex.MatchString(dt) {
		return domain.NewIntegrationError(a.Code, "GET_PORT_SCHEDULES", domain.ErrCodeInvalidRequest, fmt.Sprintf("date '%s' must be in YYYY-MM-DD format", dt), http.StatusBadRequest, false, nil)
	}

	return nil
}

func (a *OneAdapter) validateOneVesselSchedulesRequest(req domain.VesselSchedulesRequest) error {
	imo := strings.TrimSpace(req.VesselIMONumber)
	name := strings.TrimSpace(req.VesselName)
	start := strings.TrimSpace(req.StartDate)
	end := strings.TrimSpace(req.EndDate)

	if imo == "" && name == "" && start == "" && end == "" {
		return domain.NewIntegrationError(a.Code, "GET_VESSEL_SCHEDULES", domain.ErrCodeInvalidRequest, "vessel schedules search requires at least one filter (vesselIMONumber, vesselName, startDate, or endDate)", http.StatusBadRequest, false, nil)
	}

	if imo != "" && !oneVesselIMORegex.MatchString(imo) {
		return domain.NewIntegrationError(a.Code, "GET_VESSEL_SCHEDULES", domain.ErrCodeInvalidRequest, fmt.Sprintf("vesselIMONumber '%s' is invalid; must be exactly 7 digits matching pattern ^[0-9]{7}$", imo), http.StatusBadRequest, false, nil)
	}

	if start != "" && !oneDateRegex.MatchString(start) {
		return domain.NewIntegrationError(a.Code, "GET_VESSEL_SCHEDULES", domain.ErrCodeInvalidRequest, fmt.Sprintf("startDate '%s' must be in YYYY-MM-DD format", start), http.StatusBadRequest, false, nil)
	}

	if end != "" && !oneDateRegex.MatchString(end) {
		return domain.NewIntegrationError(a.Code, "GET_VESSEL_SCHEDULES", domain.ErrCodeInvalidRequest, fmt.Sprintf("endDate '%s' must be in YYYY-MM-DD format", end), http.StatusBadRequest, false, nil)
	}

	return nil
}

// handleSchedulesHTTPError maps HTTP error codes and ONE ErrorResponse bodies into canonical domain.IntegrationError.
func (a *OneAdapter) handleSchedulesHTTPError(op string, statusCode int, respBody []byte, originalErr error) error {
	sanitizedMsg := domain.SanitizeError(originalErr)
	bodyStr := strings.TrimSpace(string(respBody))

	var detailMsg string
	if bodyStr != "" && strings.HasPrefix(bodyStr, "{") {
		var errResp oneErrorResponseDTO
		if err := json.Unmarshal(respBody, &errResp); err == nil {
			if len(errResp.Errors) > 0 {
				detailMsg = errResp.Errors[0].ErrorCodeMessage
				if errResp.Errors[0].Property != "" {
					detailMsg = fmt.Sprintf("%s (property: %s)", detailMsg, errResp.Errors[0].Property)
				}
			} else if errResp.StatusCodeMessage != "" {
				detailMsg = errResp.StatusCodeMessage
			}
		}
	}
	if detailMsg == "" && bodyStr != "" {
		if len(bodyStr) > 300 {
			detailMsg = bodyStr[:300] + "..."
		} else {
			detailMsg = bodyStr
		}
	}

	switch statusCode {
	case http.StatusBadRequest:
		msg := "ONE rejected commercial schedules request as invalid (400)"
		if detailMsg != "" {
			msg = fmt.Sprintf("%s: %s", msg, detailMsg)
		} else if sanitizedMsg != "" {
			msg = fmt.Sprintf("%s: %s", msg, sanitizedMsg)
		}
		return domain.NewIntegrationError(a.Code, op, domain.ErrCodeInvalidRequest, msg, http.StatusBadRequest, false, originalErr)
	case http.StatusUnauthorized:
		msg := "ONE Commercial Schedules API authentication rejected (401): invalid credentials or expired token"
		if detailMsg != "" {
			msg = fmt.Sprintf("%s: %s", msg, detailMsg)
		}
		return domain.NewIntegrationError(a.Code, op, domain.ErrCodeAuthFailed, msg, http.StatusUnauthorized, false, originalErr)
	case http.StatusForbidden:
		msg := "ONE Commercial Schedules API access forbidden (403): check subscription permissions and apikey"
		if detailMsg != "" {
			msg = fmt.Sprintf("%s: %s", msg, detailMsg)
		}
		return domain.NewIntegrationError(a.Code, op, domain.ErrCodeForbidden, msg, http.StatusForbidden, false, originalErr)
	case http.StatusNotFound:
		msg := "No commercial schedules found matching specified criteria (404)"
		if detailMsg != "" {
			msg = fmt.Sprintf("%s: %s", msg, detailMsg)
		}
		return domain.NewIntegrationError(a.Code, op, domain.ErrCodeNotFound, msg, http.StatusNotFound, false, originalErr)
	case http.StatusTooManyRequests:
		return domain.NewIntegrationError(a.Code, op, domain.ErrCodeRateLimited, "ONE Commercial Schedules rate limit exceeded. Please retry later.", http.StatusTooManyRequests, true, originalErr)
	case http.StatusBadGateway, http.StatusServiceUnavailable, http.StatusGatewayTimeout:
		return domain.NewIntegrationError(a.Code, op, domain.ErrCodeUnavailable, fmt.Sprintf("ONE Commercial Schedules gateway temporarily unavailable (%d)", statusCode), statusCode, true, originalErr)
	default:
		msg := fmt.Sprintf("ONE Commercial Schedules returned unexpected error (%d)", statusCode)
		if detailMsg != "" {
			msg = fmt.Sprintf("%s: %s", msg, detailMsg)
		} else if sanitizedMsg != "" {
			msg = fmt.Sprintf("%s: %s", msg, sanitizedMsg)
		}
		return domain.NewIntegrationError(a.Code, op, domain.ErrCodeInternal, msg, statusCode, false, originalErr)
	}
}

// GetPointToPointRoutes implements DCSA Commercial Schedules v1.0 GET /v1/point-to-point-routes.
// Handles dual-format responses (array or wrapped object) and intermediate partner DTO normalization.
func (a *OneAdapter) GetPointToPointRoutes(ctx context.Context, creds domain.DecryptedCredentials, env domain.Environment, req domain.PointToPointRoutesRequest) (*domain.PointToPointRoutesResult, error) {
	if err := a.CheckCapability(domain.CapCommercialSchedules); err != nil {
		return nil, err
	}

	if err := a.ValidateSchedulesConfiguration(creds, env); err != nil {
		return nil, err
	}

	if err := a.validateOneP2PRequest(req); err != nil {
		return nil, err
	}

	baseURL, err := a.GetSchedulesBaseURL(creds, env)
	if err != nil {
		return nil, err
	}

	bearerToken, err := a.GetSchedulesAccessToken(ctx, creds, env)
	if err != nil {
		return nil, err
	}

	apiKey, clientID, _ := a.getCredentials(creds)

	// Build query parameters strictly with supported keys (stripping unsupported filters: limit, cursor, cargoType, maxTranshipment)
	q := url.Values{}
	q.Set("placeOfReceipt", strings.ToUpper(strings.TrimSpace(req.PlaceOfReceipt)))
	q.Set("placeOfDelivery", strings.ToUpper(strings.TrimSpace(req.PlaceOfDelivery)))

	if depStart := strings.TrimSpace(req.DepartureStartDate); depStart != "" {
		q.Set("departureStartDate", depStart)
	}
	if depEnd := strings.TrimSpace(req.DepartureEndDate); depEnd != "" {
		q.Set("departureEndDate", depEnd)
	}
	if arrStart := strings.TrimSpace(req.ArrivalStartDate); arrStart != "" {
		q.Set("arrivalStartDate", arrStart)
	}
	if arrEnd := strings.TrimSpace(req.ArrivalEndDate); arrEnd != "" {
		q.Set("arrivalEndDate", arrEnd)
	}
	if rcvType := strings.ToUpper(strings.TrimSpace(req.ReceiptTypeAtOrigin)); rcvType != "" {
		q.Set("receiptTypeAtOrigin", rcvType)
	}
	if delType := strings.ToUpper(strings.TrimSpace(req.DeliveryTypeAtDestination)); delType != "" {
		q.Set("deliveryTypeAtDestination", delType)
	}

	endpoint := fmt.Sprintf("%s?%s", oneP2PRoutesPath, q.Encode())
	headers := map[string]string{
		"Authorization": fmt.Sprintf("Bearer %s", bearerToken),
		"apikey":        apiKey,
		"Accept":        "application/json",
		"API-Version":   "1",
	}

	client := a.getHTTPClient(baseURL)
	respBody, statusCode, _, err := client.ExecuteWithHeaders(ctx, http.MethodGet, endpoint, headers, nil)

	// Automatic 401 token refresh with exactly one retry
	if statusCode == http.StatusUnauthorized {
		a.tokenManager.InvalidateIfMatches(a.Code, clientID, env, bearerToken)

		freshToken, tokenErr := a.GetSchedulesAccessToken(ctx, creds, env)
		if tokenErr != nil {
			return nil, domain.NewIntegrationError(
				a.Code,
				"GET_P2P_ROUTES",
				domain.ErrCodeAuthFailed,
				fmt.Sprintf("ONE Commercial Schedules token refresh failed after 401 Unauthorized: %s", domain.SanitizeError(tokenErr)),
				http.StatusUnauthorized,
				false,
				tokenErr,
			)
		}

		headers["Authorization"] = fmt.Sprintf("Bearer %s", freshToken)

		retryRespBody, retryStatus, _, retryErr := client.ExecuteWithHeaders(ctx, http.MethodGet, endpoint, headers, nil)
		if retryErr != nil {
			if retryStatus > 0 {
				return nil, a.handleSchedulesHTTPError("GET_P2P_ROUTES", retryStatus, retryRespBody, retryErr)
			}
			return nil, domain.NewIntegrationError(
				a.Code,
				"GET_P2P_ROUTES",
				domain.ErrCodeUnavailable,
				fmt.Sprintf("Failed to contact ONE Commercial Schedules service: %s", domain.SanitizeError(retryErr)),
				http.StatusBadGateway,
				true,
				retryErr,
			)
		}
		respBody = retryRespBody
		statusCode = retryStatus
	} else if err != nil {
		if statusCode > 0 {
			return nil, a.handleSchedulesHTTPError("GET_P2P_ROUTES", statusCode, respBody, err)
		}
		return nil, domain.NewIntegrationError(
			a.Code,
			"GET_P2P_ROUTES",
			domain.ErrCodeUnavailable,
			fmt.Sprintf("Failed to contact ONE Commercial Schedules service: %s", domain.SanitizeError(err)),
			http.StatusBadGateway,
			true,
			err,
		)
	}

	if statusCode != http.StatusOK {
		return nil, a.handleSchedulesHTTPError("GET_P2P_ROUTES", statusCode, respBody, fmt.Errorf("http status %d", statusCode))
	}

	var solutions []domain.PointToPointRouteSolution
	trimmedBody := strings.TrimSpace(string(respBody))
	if trimmedBody != "" && trimmedBody != "null" && trimmedBody != "[]" {
		if strings.HasPrefix(trimmedBody, "[") {
			var dtoList []onePointToPointDTO
			if err := json.Unmarshal(respBody, &dtoList); err != nil {
				return nil, domain.NewIntegrationError(
					a.Code,
					"GET_P2P_ROUTES",
					domain.ErrCodeInternal,
					fmt.Sprintf("Failed to decode ONE Point-to-Point routes array response: %s", err.Error()),
					http.StatusInternalServerError,
					false,
					err,
				)
			}
			solutions = make([]domain.PointToPointRouteSolution, len(dtoList))
			for i, dto := range dtoList {
				sol := dto.toDomain()
				if sol.SolutionNumber <= 0 {
					sol.SolutionNumber = int32(i + 1)
				}
				solutions[i] = sol
			}
		} else if strings.HasPrefix(trimmedBody, "{") {
			var envelope struct {
				Solutions []onePointToPointDTO `json:"solutions"`
			}
			if err := json.Unmarshal(respBody, &envelope); err == nil && len(envelope.Solutions) > 0 {
				solutions = make([]domain.PointToPointRouteSolution, len(envelope.Solutions))
				for i, dto := range envelope.Solutions {
					sol := dto.toDomain()
					if sol.SolutionNumber <= 0 {
						sol.SolutionNumber = int32(i + 1)
					}
					solutions[i] = sol
				}
			} else {
				var single onePointToPointDTO
				if err := json.Unmarshal(respBody, &single); err != nil {
					return nil, domain.NewIntegrationError(
						a.Code,
						"GET_P2P_ROUTES",
						domain.ErrCodeInternal,
						fmt.Sprintf("Failed to decode ONE Point-to-Point routes object response: %s", err.Error()),
						http.StatusInternalServerError,
						false,
						err,
					)
				}
				if single.PlaceOfReceipt.Location.UNLocationCode != "" || single.PlaceOfDelivery.Location.UNLocationCode != "" || len(single.Legs) > 0 {
					sol := single.toDomain()
					if sol.SolutionNumber <= 0 {
						sol.SolutionNumber = 1
					}
					solutions = append(solutions, sol)
				}
			}
		}
	}

	return &domain.PointToPointRoutesResult{
		CarrierCode:             a.Code,
		CarrierSCAC:             a.CarrierSCAC,
		Solutions:               solutions,
		TotalSolutions:          len(solutions),
		NextPageCursor:          "",
		HasMore:                 false,
		OriginalPlaceOfReceipt:  req.PlaceOfReceipt,
		OriginalPlaceOfDelivery: req.PlaceOfDelivery,
		QueriedAt:               time.Now().UTC(),
	}, nil
}

// GetPortSchedules implements DCSA Commercial Schedules v1.0 GET /v1/port-schedules.
// Handles both []PortSchedule array and single PortSchedule object response shapes.
func (a *OneAdapter) GetPortSchedules(ctx context.Context, creds domain.DecryptedCredentials, env domain.Environment, req domain.PortSchedulesRequest) (*domain.PortSchedulesResult, error) {
	if err := a.CheckCapability(domain.CapCommercialSchedules); err != nil {
		return nil, err
	}

	if err := a.ValidateSchedulesConfiguration(creds, env); err != nil {
		return nil, err
	}

	if err := a.validateOnePortSchedulesRequest(req); err != nil {
		return nil, err
	}

	baseURL, err := a.GetSchedulesBaseURL(creds, env)
	if err != nil {
		return nil, err
	}

	bearerToken, err := a.GetSchedulesAccessToken(ctx, creds, env)
	if err != nil {
		return nil, err
	}

	apiKey, clientID, _ := a.getCredentials(creds)

	// Build query parameters strictly with supported keys (UNLocationCode, date; stripping limit, cursor)
	q := url.Values{}
	q.Set("UNLocationCode", strings.ToUpper(strings.TrimSpace(req.UNLocationCode)))
	q.Set("date", strings.TrimSpace(req.Date))

	endpoint := fmt.Sprintf("%s?%s", onePortSchedulesPath, q.Encode())
	headers := map[string]string{
		"Authorization": fmt.Sprintf("Bearer %s", bearerToken),
		"apikey":        apiKey,
		"Accept":        "application/json",
		"API-Version":   "1",
	}

	client := a.getHTTPClient(baseURL)
	respBody, statusCode, _, err := client.ExecuteWithHeaders(ctx, http.MethodGet, endpoint, headers, nil)

	// Automatic 401 token refresh with exactly one retry
	if statusCode == http.StatusUnauthorized {
		a.tokenManager.InvalidateIfMatches(a.Code, clientID, env, bearerToken)

		freshToken, tokenErr := a.GetSchedulesAccessToken(ctx, creds, env)
		if tokenErr != nil {
			return nil, domain.NewIntegrationError(
				a.Code,
				"GET_PORT_SCHEDULES",
				domain.ErrCodeAuthFailed,
				fmt.Sprintf("ONE Commercial Schedules token refresh failed after 401 Unauthorized: %s", domain.SanitizeError(tokenErr)),
				http.StatusUnauthorized,
				false,
				tokenErr,
			)
		}

		headers["Authorization"] = fmt.Sprintf("Bearer %s", freshToken)

		retryRespBody, retryStatus, _, retryErr := client.ExecuteWithHeaders(ctx, http.MethodGet, endpoint, headers, nil)
		if retryErr != nil {
			if retryStatus > 0 {
				return nil, a.handleSchedulesHTTPError("GET_PORT_SCHEDULES", retryStatus, retryRespBody, retryErr)
			}
			return nil, domain.NewIntegrationError(
				a.Code,
				"GET_PORT_SCHEDULES",
				domain.ErrCodeUnavailable,
				fmt.Sprintf("Failed to contact ONE Commercial Schedules service: %s", domain.SanitizeError(retryErr)),
				http.StatusBadGateway,
				true,
				retryErr,
			)
		}
		respBody = retryRespBody
		statusCode = retryStatus
	} else if err != nil {
		if statusCode > 0 {
			return nil, a.handleSchedulesHTTPError("GET_PORT_SCHEDULES", statusCode, respBody, err)
		}
		return nil, domain.NewIntegrationError(
			a.Code,
			"GET_PORT_SCHEDULES",
			domain.ErrCodeUnavailable,
			fmt.Sprintf("Failed to contact ONE Commercial Schedules service: %s", domain.SanitizeError(err)),
			http.StatusBadGateway,
			true,
			err,
		)
	}

	if statusCode != http.StatusOK {
		return nil, a.handleSchedulesHTTPError("GET_PORT_SCHEDULES", statusCode, respBody, fmt.Errorf("http status %d", statusCode))
	}

	var schedules []domain.PortSchedule
	trimmedBody := strings.TrimSpace(string(respBody))
	if trimmedBody != "" && trimmedBody != "null" && trimmedBody != "[]" {
		if strings.HasPrefix(trimmedBody, "[") {
			var dtoList []onePortScheduleDTO
			if err := json.Unmarshal(respBody, &dtoList); err != nil {
				return nil, domain.NewIntegrationError(
					a.Code,
					"GET_PORT_SCHEDULES",
					domain.ErrCodeInternal,
					fmt.Sprintf("Failed to decode ONE port schedules array response: %s", err.Error()),
					http.StatusInternalServerError,
					false,
					err,
				)
			}
			schedules = make([]domain.PortSchedule, len(dtoList))
			for i, dto := range dtoList {
				schedules[i] = dto.toDomain()
			}
		} else if strings.HasPrefix(trimmedBody, "{") {
			var wrapper struct {
				Schedules []onePortScheduleDTO `json:"schedules"`
			}
			if err := json.Unmarshal(respBody, &wrapper); err == nil && len(wrapper.Schedules) > 0 {
				schedules = make([]domain.PortSchedule, len(wrapper.Schedules))
				for i, dto := range wrapper.Schedules {
					schedules[i] = dto.toDomain()
				}
			} else {
				var single onePortScheduleDTO
				if err := json.Unmarshal(respBody, &single); err != nil {
					return nil, domain.NewIntegrationError(
						a.Code,
						"GET_PORT_SCHEDULES",
						domain.ErrCodeInternal,
						fmt.Sprintf("Failed to decode ONE port schedules object response: %s", err.Error()),
						http.StatusInternalServerError,
						false,
						err,
					)
				}
				if single.Location.UNLocationCode != "" || len(single.VesselSchedules) > 0 {
					schedules = append(schedules, single.toDomain())
				}
			}
		}
	}

	return &domain.PortSchedulesResult{
		CarrierCode:        a.Code,
		CarrierSCAC:        a.CarrierSCAC,
		UNLocationCode:     req.UNLocationCode,
		Date:               req.Date,
		Schedules:          schedules,
		TotalPortSchedules: len(schedules),
		NextPageCursor:     "",
		HasMore:            false,
		QueriedAt:          time.Now().UTC(),
	}, nil
}

// GetVesselSchedules implements DCSA Commercial Schedules v1.0 GET /v1/vessel-schedules.
// Handles multi-shape responses (array, wrapped object {"schedules": [...]}, or single object).
func (a *OneAdapter) GetVesselSchedules(ctx context.Context, creds domain.DecryptedCredentials, env domain.Environment, req domain.VesselSchedulesRequest) (*domain.VesselSchedulesResult, error) {
	if err := a.CheckCapability(domain.CapCommercialSchedules); err != nil {
		return nil, err
	}

	if err := a.ValidateSchedulesConfiguration(creds, env); err != nil {
		return nil, err
	}

	if err := a.validateOneVesselSchedulesRequest(req); err != nil {
		return nil, err
	}

	baseURL, err := a.GetSchedulesBaseURL(creds, env)
	if err != nil {
		return nil, err
	}

	bearerToken, err := a.GetSchedulesAccessToken(ctx, creds, env)
	if err != nil {
		return nil, err
	}

	apiKey, clientID, _ := a.getCredentials(creds)

	// Build query parameters strictly with supported keys (vesselIMONumber, vesselName, startDate, endDate)
	// Stripping unsupported keys: limit, cursor, carrierServiceCode, universalServiceReference, carrierVoyageNumber, etc.
	q := url.Values{}
	if imo := strings.TrimSpace(req.VesselIMONumber); imo != "" {
		q.Set("vesselIMONumber", imo)
	}
	if name := strings.TrimSpace(req.VesselName); name != "" {
		q.Set("vesselName", name)
	}
	if start := strings.TrimSpace(req.StartDate); start != "" {
		q.Set("startDate", start)
	}
	if end := strings.TrimSpace(req.EndDate); end != "" {
		q.Set("endDate", end)
	}

	endpoint := fmt.Sprintf("%s?%s", oneVesselSchedulesPath, q.Encode())
	headers := map[string]string{
		"Authorization": fmt.Sprintf("Bearer %s", bearerToken),
		"apikey":        apiKey,
		"Accept":        "application/json",
		"API-Version":   "1",
	}

	client := a.getHTTPClient(baseURL)
	respBody, statusCode, _, err := client.ExecuteWithHeaders(ctx, http.MethodGet, endpoint, headers, nil)

	// Automatic 401 token refresh with exactly one retry
	if statusCode == http.StatusUnauthorized {
		a.tokenManager.InvalidateIfMatches(a.Code, clientID, env, bearerToken)

		freshToken, tokenErr := a.GetSchedulesAccessToken(ctx, creds, env)
		if tokenErr != nil {
			return nil, domain.NewIntegrationError(
				a.Code,
				"GET_VESSEL_SCHEDULES",
				domain.ErrCodeAuthFailed,
				fmt.Sprintf("ONE Commercial Schedules token refresh failed after 401 Unauthorized: %s", domain.SanitizeError(tokenErr)),
				http.StatusUnauthorized,
				false,
				tokenErr,
			)
		}

		headers["Authorization"] = fmt.Sprintf("Bearer %s", freshToken)

		retryRespBody, retryStatus, _, retryErr := client.ExecuteWithHeaders(ctx, http.MethodGet, endpoint, headers, nil)
		if retryErr != nil {
			if retryStatus > 0 {
				return nil, a.handleSchedulesHTTPError("GET_VESSEL_SCHEDULES", retryStatus, retryRespBody, retryErr)
			}
			return nil, domain.NewIntegrationError(
				a.Code,
				"GET_VESSEL_SCHEDULES",
				domain.ErrCodeUnavailable,
				fmt.Sprintf("Failed to contact ONE Commercial Schedules service: %s", domain.SanitizeError(retryErr)),
				http.StatusBadGateway,
				true,
				retryErr,
			)
		}
		respBody = retryRespBody
		statusCode = retryStatus
	} else if err != nil {
		if statusCode > 0 {
			return nil, a.handleSchedulesHTTPError("GET_VESSEL_SCHEDULES", statusCode, respBody, err)
		}
		return nil, domain.NewIntegrationError(
			a.Code,
			"GET_VESSEL_SCHEDULES",
			domain.ErrCodeUnavailable,
			fmt.Sprintf("Failed to contact ONE Commercial Schedules service: %s", domain.SanitizeError(err)),
			http.StatusBadGateway,
			true,
			err,
		)
	}

	if statusCode != http.StatusOK {
		return nil, a.handleSchedulesHTTPError("GET_VESSEL_SCHEDULES", statusCode, respBody, fmt.Errorf("http status %d", statusCode))
	}

	var schedules []domain.CommercialServiceSchedule
	trimmedBody := strings.TrimSpace(string(respBody))
	if trimmedBody != "" && trimmedBody != "null" && trimmedBody != "[]" {
		var wrapper struct {
			Schedules []domain.CommercialServiceSchedule `json:"schedules"`
		}
		if err := json.Unmarshal(respBody, &wrapper); err == nil && len(wrapper.Schedules) > 0 {
			schedules = wrapper.Schedules
		} else if strings.HasPrefix(trimmedBody, "[") {
			if err := json.Unmarshal(respBody, &schedules); err != nil {
				return nil, domain.NewIntegrationError(
					a.Code,
					"GET_VESSEL_SCHEDULES",
					domain.ErrCodeInternal,
					fmt.Sprintf("Failed to decode ONE vessel schedules array response: %s", err.Error()),
					http.StatusInternalServerError,
					false,
					err,
				)
			}
		} else if strings.HasPrefix(trimmedBody, "{") {
			var single domain.CommercialServiceSchedule
			if err := json.Unmarshal(respBody, &single); err != nil {
				return nil, domain.NewIntegrationError(
					a.Code,
					"GET_VESSEL_SCHEDULES",
					domain.ErrCodeInternal,
					fmt.Sprintf("Failed to decode ONE vessel schedules object response: %s", err.Error()),
					http.StatusInternalServerError,
					false,
					err,
				)
			}
			if single.CarrierServiceCode != "" || len(single.VesselSchedules) > 0 {
				schedules = append(schedules, single)
			}
		}
	}

	return &domain.VesselSchedulesResult{
		CarrierCode:    a.Code,
		CarrierSCAC:    a.CarrierSCAC,
		Schedules:      schedules,
		TotalSchedules: len(schedules),
		NextPageCursor: "",
		HasMore:        false,
		QueriedAt:      time.Now().UTC(),
	}, nil
}
