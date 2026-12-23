package gmail

import (
	"crypto/rand"
	"crypto/sha256"
	"encoding/base64"
	"fmt"
	"net/url"
	"os"
	"strings"
)

// Default settings for Google OAuth and Gmail REST API
const (
	DefaultGoogleAuthURL  = "https://accounts.google.com/o/oauth2/v2/auth"
	DefaultGoogleTokenURL = "https://oauth2.googleapis.com/token"
	DefaultGoogleRevokeURL= "https://oauth2.googleapis.com/revoke"
	DefaultGmailBaseURL   = "https://gmail.googleapis.com/gmail/v1/users"
	DefaultUserInfoURL    = "https://www.googleapis.com/oauth2/v2/userinfo"
	DefaultGoogleScopes   = "https://www.googleapis.com/auth/gmail.readonly https://www.googleapis.com/auth/gmail.send https://www.googleapis.com/auth/gmail.modify https://www.googleapis.com/auth/userinfo.email https://www.googleapis.com/auth/userinfo.profile"
)

// Config encapsulates configuration required for Google OAuth 2.0 and Gmail APIs.
type Config struct {
	ClientID     string
	ClientSecret string
	RedirectURI  string
	AuthURL      string
	TokenURL     string
	RevokeURL    string
	GmailBaseURL string
	Scopes       []string
}

// LoadConfigFromEnv loads Google/Gmail configuration from standard environment variables.
func LoadConfigFromEnv() *Config {
	authURL := os.Getenv("GOOGLE_AUTH_URL")
	if authURL == "" {
		authURL = DefaultGoogleAuthURL
	}
	tokenURL := os.Getenv("GOOGLE_TOKEN_URL")
	if tokenURL == "" {
		tokenURL = DefaultGoogleTokenURL
	}
	revokeURL := os.Getenv("GOOGLE_REVOKE_URL")
	if revokeURL == "" {
		revokeURL = DefaultGoogleRevokeURL
	}
	gmailBaseURL := os.Getenv("GMAIL_BASE_URL")
	if gmailBaseURL == "" {
		gmailBaseURL = DefaultGmailBaseURL
	}

	scopesStr := os.Getenv("GOOGLE_SCOPES")
	if scopesStr == "" {
		scopesStr = DefaultGoogleScopes
	}
	scopes := strings.Fields(scopesStr)

	clientID := os.Getenv("GOOGLE_CLIENT_ID")
	if clientID == "" {
		clientID = os.Getenv("GMAIL_CLIENT_ID")
	}
	clientSecret := os.Getenv("GOOGLE_CLIENT_SECRET")
	if clientSecret == "" {
		clientSecret = os.Getenv("GMAIL_CLIENT_SECRET")
	}
	redirectURI := os.Getenv("GOOGLE_REDIRECT_URI")
	if redirectURI == "" {
		redirectURI = os.Getenv("GMAIL_REDIRECT_URI")
	}

	return &Config{
		ClientID:     clientID,
		ClientSecret: clientSecret,
		RedirectURI:  redirectURI,
		AuthURL:      authURL,
		TokenURL:     tokenURL,
		RevokeURL:    revokeURL,
		GmailBaseURL: gmailBaseURL,
		Scopes:       scopes,
	}
}

// IsConfigured returns true if required OAuth initiation credentials are present.
func (c *Config) IsConfigured() bool {
	return c.ClientID != "" && c.RedirectURI != ""
}

// BuildAuthURL constructs a secure authorization URL with PKCE and offline access.
func (c *Config) BuildAuthURL(state string, codeChallenge string) string {
	u, err := url.Parse(c.AuthURL)
	if err != nil {
		return ""
	}
	q := u.Query()
	q.Set("client_id", c.ClientID)
	q.Set("response_type", "code")
	q.Set("redirect_uri", c.RedirectURI)
	q.Set("response_mode", "query")
	q.Set("scope", strings.Join(c.Scopes, " "))
	q.Set("state", state)
	q.Set("access_type", "offline")
	q.Set("prompt", "consent")

	if codeChallenge != "" {
		q.Set("code_challenge", codeChallenge)
		q.Set("code_challenge_method", "S256")
	}

	u.RawQuery = q.Encode()
	return u.String()
}

// GeneratePKCEPair creates a cryptographically secure code_verifier and S256 code_challenge.
func GeneratePKCEPair() (verifier string, challenge string, err error) {
	b := make([]byte, 32)
	if _, err := rand.Read(b); err != nil {
		return "", "", fmt.Errorf("failed to generate random bytes: %w", err)
	}
	verifier = base64.RawURLEncoding.EncodeToString(b)
	hash := sha256.Sum256([]byte(verifier))
	challenge = base64.RawURLEncoding.EncodeToString(hash[:])
	return verifier, challenge, nil
}

