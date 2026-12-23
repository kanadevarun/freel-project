package adapters

import (
	"context"
	"fmt"
	"net/http"
	"net/url"
	"os"
	"strings"
	"time"

	"github.com/google/uuid"
	"github.com/lestrrat-go/jwx/v2/jwa"
	"github.com/lestrrat-go/jwx/v2/jwt"

	"github.com/freel/backend/internal/carrier/adapters/token"
	"github.com/freel/backend/internal/carrier/domain"
)

// OneContractRateJWTOptions configures claims and lifetime parameters for HS256 JWT generation.
type OneContractRateJWTOptions struct {
	// UserGroup optionally configures the "user.group" claim (e.g. "G-XX123456").
	UserGroup string

	// Nonce optionally overrides the auto-generated cryptographically secure nonce.
	Nonce string

	// IssuedAt optionally sets the iat claim (defaults to time.Now().UTC()).
	IssuedAt time.Time

	// Expiry duration for the token (defaults to 1 hour; must be > 0 and <= 24 hours).
	Expiry time.Duration

	// AdditionalClaims holds custom policy claims defined by ONE.
	AdditionalClaims map[string]interface{}
}

// GenerateNonce produces a cryptographically secure UUID v4 string.
func GenerateNonce() (string, error) {
	u, err := uuid.NewRandom()
	if err != nil {
		return "", fmt.Errorf("failed to generate secure nonce: %w", err)
	}
	return u.String(), nil
}

// SignContractRateJWT constructs and signs an HS256 JWT token using client_secret as the HMAC key.
func SignContractRateJWT(clientSecret string, opts *OneContractRateJWTOptions) (string, error) {
	secret := strings.TrimSpace(clientSecret)
	if secret == "" {
		return "", fmt.Errorf("client_secret cannot be empty for HS256 JWT signing")
	}

	options := &OneContractRateJWTOptions{}
	if opts != nil {
		*options = *opts
	}

	iat := options.IssuedAt
	if iat.IsZero() {
		iat = time.Now().UTC()
	}

	expiry := options.Expiry
	if expiry == 0 {
		expiry = 1 * time.Hour
	} else if expiry < 0 {
		return "", fmt.Errorf("jwt expiry must be greater than zero, got: %v", expiry)
	} else if expiry > 24*time.Hour {
		return "", fmt.Errorf("jwt expiry cannot exceed 24 hours, got: %v", expiry)
	}

	nonce := strings.TrimSpace(options.Nonce)
	if nonce == "" {
		generatedNonce, err := GenerateNonce()
		if err != nil {
			return "", err
		}
		nonce = generatedNonce
	}

	builder := jwt.NewBuilder().
		IssuedAt(iat).
		Expiration(iat.Add(expiry)).
		Claim("nonce", nonce)

	if strings.TrimSpace(options.UserGroup) != "" {
		builder.Claim("user.group", strings.TrimSpace(options.UserGroup))
	}

	for k, v := range options.AdditionalClaims {
		if k != "iat" && k != "exp" && k != "nonce" && k != "user.group" {
			builder.Claim(k, v)
		}
	}

	tok, err := builder.Build()
	if err != nil {
		return "", fmt.Errorf("failed to build jwt: %w", err)
	}

	signed, err := jwt.Sign(tok, jwt.WithKey(jwa.HS256, []byte(secret)))
	if err != nil {
		return "", fmt.Errorf("failed to sign jwt with HS256: %w", err)
	}

	return string(signed), nil
}

// VerifyContractRateJWT validates the signature and standard expiration of an HS256 JWT using client_secret.
func VerifyContractRateJWT(tokenString string, clientSecret string) (jwt.Token, error) {
	tokStr := strings.TrimSpace(tokenString)
	if tokStr == "" {
		return nil, fmt.Errorf("jwt token string cannot be empty")
	}
	secret := strings.TrimSpace(clientSecret)
	if secret == "" {
		return nil, fmt.Errorf("client_secret cannot be empty")
	}

	return jwt.Parse(
		[]byte(tokStr),
		jwt.WithKey(jwa.HS256, []byte(secret)),
		jwt.WithValidate(true),
		jwt.WithAcceptableSkew(5*time.Second),
	)
}

// SignContractRateJWT generates an HS256 signed JWT for the ONE Contract Rate API using credentials.
func (a *OneAdapter) SignContractRateJWT(creds domain.DecryptedCredentials, customOpts *OneContractRateJWTOptions) (string, error) {
	_, _, clientSecret := a.getCredentials(creds)
	if clientSecret == "" {
		return "", domain.NewIntegrationError(
			a.Code,
			"JWT_SIGN",
			domain.ErrCodeInvalidConfig,
			"client_secret is required for ONE Contract Rate HS256 JWT signing",
			http.StatusBadRequest,
			false,
			nil,
		)
	}

	opts := &OneContractRateJWTOptions{}
	if customOpts != nil {
		*opts = *customOpts
	}

	// Resolve user.group from options or credentials ExtraOptions/AccountID
	if opts.UserGroup == "" && creds.ExtraOptions != nil {
		if ug, ok := creds.ExtraOptions["user_group"].(string); ok && strings.TrimSpace(ug) != "" {
			opts.UserGroup = strings.TrimSpace(ug)
		}
	}
	if opts.UserGroup == "" && strings.TrimSpace(creds.AccountID) != "" {
		opts.UserGroup = strings.TrimSpace(creds.AccountID)
	}

	// Resolve expiry from ExtraOptions if not explicitly set
	if opts.Expiry == 0 && creds.ExtraOptions != nil {
		if expSec, ok := creds.ExtraOptions["jwt_expiry_seconds"].(float64); ok && expSec > 0 {
			opts.Expiry = time.Duration(expSec) * time.Second
		} else if expStr, ok := creds.ExtraOptions["jwt_expiry"].(string); ok && strings.TrimSpace(expStr) != "" {
			if d, err := time.ParseDuration(expStr); err == nil && d > 0 {
				opts.Expiry = d
			}
		}
	}

	signed, err := SignContractRateJWT(clientSecret, opts)
	if err != nil {
		return "", domain.NewIntegrationError(
			a.Code,
			"JWT_SIGN",
			domain.ErrCodeInternal,
			fmt.Sprintf("Failed to generate ONE Contract Rate JWT: %s", domain.SanitizeError(err)),
			http.StatusInternalServerError,
			false,
			err,
		)
	}

	return signed, nil
}

// GetContractRatesBaseURL resolves the base URL for the ONE Contract Rate API.
// Priority:
//  1. Environment variable ONE_CONTRACT_RATES_BASE_URL
//  2. creds.ExtraOptions["contract_rates_base_url"] or creds.BaseURL
//  3. Default Sandbox/UAT: "https://mockup.one-line.com/v1" (Swagger documented mock server)
//  4. Default Production: Fails clearly with actionable error because Swagger documents only mockup.
func (a *OneAdapter) GetContractRatesBaseURL(creds domain.DecryptedCredentials, env domain.Environment) (string, error) {
	var candidate string

	// 1. Check environment variable override
	if envVar := strings.TrimSpace(os.Getenv("ONE_CONTRACT_RATES_BASE_URL")); envVar != "" {
		candidate = envVar
	}

	// 2. Check credentials extra options
	if candidate == "" && creds.ExtraOptions != nil {
		if optURL, ok := creds.ExtraOptions["contract_rates_base_url"].(string); ok && strings.TrimSpace(optURL) != "" {
			candidate = strings.TrimSpace(optURL)
		}
	}

	// 3. Check credentials base URL override
	if candidate == "" && strings.TrimSpace(creds.BaseURL) != "" {
		candidate = strings.TrimSpace(creds.BaseURL)
	}

	// 4. Default by environment
	if candidate == "" {
		if env == domain.EnvSandbox || env == domain.EnvUAT {
			return "https://mockup.one-line.com/v1", nil
		}
		return "", domain.NewIntegrationError(
			a.Code,
			"CONFIG",
			domain.ErrCodeInvalidConfig,
			"ONE Contract Rates production gateway URL is not configured. The Swagger specification (v1.3.0) only documents the mock server (https://mockup.one-line.com/v1). Production deployment is blocked pending official ONE production endpoint confirmation.",
			http.StatusBadRequest,
			false,
			fmt.Errorf("missing production contract rates base url"),
		)
	}

	candidate = strings.TrimRight(candidate, "/")

	// Validate scheme
	if !strings.HasPrefix(candidate, "https://") && !strings.HasPrefix(candidate, "http://") {
		return "", domain.NewIntegrationError(
			a.Code,
			"CONFIG",
			domain.ErrCodeInvalidConfig,
			fmt.Sprintf("Invalid ONE Contract Rates base URL '%s': must include https:// or http:// scheme", candidate),
			http.StatusBadRequest,
			false,
			fmt.Errorf("invalid base url protocol"),
		)
	}

	// Enforce security in production: forbid mock and placeholder hosts
	if env == domain.EnvProduction {
		lower := strings.ToLower(candidate)
		if strings.Contains(lower, "mockup.one-line.com") {
			return "", domain.NewIntegrationError(
				a.Code,
				"CONFIG",
				domain.ErrCodeInvalidConfig,
				"The mock server (mockup.one-line.com) cannot be used in PRODUCTION environment.",
				http.StatusBadRequest,
				false,
				fmt.Errorf("mock server prohibited in production"),
			)
		}
		if strings.Contains(lower, "placeholder.one-line.com") {
			return "", domain.NewIntegrationError(
				a.Code,
				"CONFIG",
				domain.ErrCodeInvalidConfig,
				"Prohibited placeholder host (placeholder.one-line.com) cannot be used in production.",
				http.StatusBadRequest,
				false,
				fmt.Errorf("prohibited placeholder host"),
			)
		}
	}

	return candidate, nil
}

// GetContractRatesTokenURL resolves the OAuth2 token endpoint URL for ONE Contract Rate API.
func (a *OneAdapter) GetContractRatesTokenURL(creds domain.DecryptedCredentials, env domain.Environment) (string, error) {
	// 1. Check environment variable override
	if envVar := strings.TrimSpace(os.Getenv("ONE_CONTRACT_RATES_TOKEN_URL")); envVar != "" {
		return strings.TrimRight(envVar, "/"), nil
	}

	// 2. Check credentials extra options
	if creds.ExtraOptions != nil {
		if optURL, ok := creds.ExtraOptions["contract_rates_token_url"].(string); ok && strings.TrimSpace(optURL) != "" {
			return strings.TrimRight(strings.TrimSpace(optURL), "/"), nil
		}
	}

	// 3. Derive from configured base URL
	baseURL, err := a.GetContractRatesBaseURL(creds, env)
	if err == nil && baseURL != "" {
		if strings.HasSuffix(baseURL, "/oauth/accesstoken") {
			return baseURL, nil
		}
		return baseURL + "/oauth/accesstoken", nil
	}

	// 4. Default for Sandbox/UAT
	if env == domain.EnvSandbox || env == domain.EnvUAT {
		return "https://mockup.one-line.com/v1/oauth/accesstoken", nil
	}

	return "", domain.NewIntegrationError(
		a.Code,
		"CONFIG",
		domain.ErrCodeInvalidConfig,
		"ONE Contract Rates production token URL is not configured and cannot be derived.",
		http.StatusBadRequest,
		false,
		fmt.Errorf("missing production token url"),
	)
}

// GetContractRatesAccessToken negotiates a fresh or cached OAuth2 Bearer token for ONE Contract Rates.
// KeyID is explicitly set to "contract_rates" to ensure token cache isolation from Track & Trace and Schedules tokens.
func (a *OneAdapter) GetContractRatesAccessToken(ctx context.Context, creds domain.DecryptedCredentials, env domain.Environment) (string, error) {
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

	tokenURL, err := a.GetContractRatesTokenURL(creds, env)
	if err != nil {
		return "", err
	}

	apiKeyHeader := "apikey"
	if creds.ExtraOptions != nil {
		if h, ok := creds.ExtraOptions["api_key_header"].(string); ok && strings.TrimSpace(h) != "" {
			apiKeyHeader = strings.TrimSpace(h)
		}
	}

	queryParams := url.Values{}
	queryParams.Set("grant_type", "client_credentials")

	tokenReq := token.TokenRequest{
		TokenURL:     tokenURL,
		ClientID:     clientID,
		ClientSecret: clientSecret,
		ProviderCode: a.Code,
		Environment:  env,
		AuthMethod:   token.AuthMethodBasicAuth,
		Headers: map[string]string{
			apiKeyHeader: apiKey,
		},
		QueryParams: queryParams,
		KeyID:       "contract_rates",
	}

	return a.tokenManager.GetToken(ctx, tokenReq)
}

// BuildContractRatesHeaders constructs the HTTP headers required for ONE Contract Rate API calls:
// - Authorization: Bearer <access_token>
// - jwt: <hs256_signed_jwt>
// - apikey: <api_key> (or configured custom header)
// - Content-Type: application/json
// - Accept: application/json
func (a *OneAdapter) BuildContractRatesHeaders(creds domain.DecryptedCredentials, bearerToken string, jwtToken string) map[string]string {
	apiKey, _, _ := a.getCredentials(creds)
	apiKeyHeader := "apikey"
	if creds.ExtraOptions != nil {
		if h, ok := creds.ExtraOptions["api_key_header"].(string); ok && strings.TrimSpace(h) != "" {
			apiKeyHeader = strings.TrimSpace(h)
		}
	}

	return map[string]string{
		"Authorization": fmt.Sprintf("Bearer %s", strings.TrimSpace(bearerToken)),
		"jwt":           strings.TrimSpace(jwtToken),
		apiKeyHeader:    apiKey,
		"Content-Type":  "application/json",
		"Accept":        "application/json",
	}
}

// ValidateContractRatesConfiguration validates credentials, environment, and security endpoint settings.
func (a *OneAdapter) ValidateContractRatesConfiguration(creds domain.DecryptedCredentials, env domain.Environment) error {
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
			fmt.Sprintf("Invalid environment '%s'. Allowed: %s, %s, %s", env, domain.EnvProduction, domain.EnvSandbox, domain.EnvUAT),
			http.StatusBadRequest,
			false,
			fmt.Errorf("invalid environment: %s", env),
		)
	}

	// BaseURL validation
	_, err := a.GetContractRatesBaseURL(creds, env)
	if err != nil {
		return err
	}

	return nil
}

