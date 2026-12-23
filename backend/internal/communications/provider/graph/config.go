package graph

import (
	"crypto/rand"
	"crypto/sha256"
	"encoding/base64"
	"fmt"
	"net/url"
	"os"
	"strings"
)

// Default settings for Microsoft Graph and Entra ID
const (
	DefaultAuthority  = "https://login.microsoftonline.com/common"
	DefaultGraphURL   = "https://graph.microsoft.com/v1.0"
	DefaultScopes     = "offline_access User.Read Mail.ReadWrite Mail.Send"
	OAuthAuthorizePath = "/oauth2/v2.0/authorize"
	OAuthTokenPath     = "/oauth2/v2.0/token"
)

// Config encapsulates configuration required for Microsoft Entra ID OAuth and Graph APIs.
type Config struct {
	ClientID     string
	ClientSecret string
	RedirectURI  string
	Authority    string
	Scopes       []string
	GraphURL     string
}

// LoadConfigFromEnv loads configuration from standard environment variables.
func LoadConfigFromEnv() *Config {
	authority := os.Getenv("MICROSOFT_AUTHORITY")
	if authority == "" {
		authority = DefaultAuthority
	}
	authority = strings.TrimRight(authority, "/")

	graphURL := os.Getenv("MICROSOFT_GRAPH_URL")
	if graphURL == "" {
		graphURL = DefaultGraphURL
	}
	graphURL = strings.TrimRight(graphURL, "/")

	scopesStr := os.Getenv("MICROSOFT_SCOPES")
	if scopesStr == "" {
		scopesStr = DefaultScopes
	}
	scopes := strings.Fields(scopesStr)

	return &Config{
		ClientID:     os.Getenv("MICROSOFT_CLIENT_ID"),
		ClientSecret: os.Getenv("MICROSOFT_CLIENT_SECRET"),
		RedirectURI:  os.Getenv("MICROSOFT_REDIRECT_URI"),
		Authority:    authority,
		Scopes:       scopes,
		GraphURL:     graphURL,
	}
}

// IsConfigured returns true if the required credentials for OAuth initiation are provided.
func (c *Config) IsConfigured() bool {
	return c.ClientID != "" && c.RedirectURI != ""
}

// AuthorizeEndpoint returns the full authorization URL for Entra ID.
func (c *Config) AuthorizeEndpoint() string {
	return c.Authority + OAuthAuthorizePath
}

// TokenEndpoint returns the token exchange endpoint for Entra ID.
func (c *Config) TokenEndpoint() string {
	return c.Authority + OAuthTokenPath
}

// BuildAuthURL constructs the authorization code flow URL with PKCE (RFC 7636).
func (c *Config) BuildAuthURL(state string, codeChallenge string) string {
	params := url.Values{}
	params.Set("client_id", c.ClientID)
	params.Set("response_type", "code")
	params.Set("redirect_uri", c.RedirectURI)
	params.Set("response_mode", "query")
	params.Set("scope", strings.Join(c.Scopes, " "))
	params.Set("state", state)
	params.Set("code_challenge", codeChallenge)
	params.Set("code_challenge_method", "S256")
	params.Set("prompt", "select_account")

	return fmt.Sprintf("%s?%s", c.AuthorizeEndpoint(), params.Encode())
}

// GenerateCodeVerifier produces a high-entropy cryptographic random string for PKCE (RFC 7636).
// 32 random bytes encoded with unpadded Base64URL yields exactly 43 characters (meets 43-128 char requirement).
func GenerateCodeVerifier() (string, error) {
	b := make([]byte, 32)
	if _, err := rand.Read(b); err != nil {
		return "", fmt.Errorf("failed to generate random bytes for code verifier: %w", err)
	}
	return base64.RawURLEncoding.EncodeToString(b), nil
}

// GenerateCodeChallenge derives the S256 code challenge from a code verifier.
// challenge = BASE64URL-ENCODE(SHA256(verifier))
func GenerateCodeChallenge(verifier string) string {
	h := sha256.Sum256([]byte(verifier))
	return base64.RawURLEncoding.EncodeToString(h[:])
}

// ValidateCodeChallenge validates that a verifier hashes to the expected challenge.
func ValidateCodeChallenge(verifier string, challenge string) bool {
	return GenerateCodeChallenge(verifier) == challenge
}

