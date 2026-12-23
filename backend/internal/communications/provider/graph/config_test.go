package graph

import (
	"net/url"
	"strings"
	"testing"

	"github.com/stretchr/testify/assert"
	"github.com/stretchr/testify/require"
)

func TestPKCEGenerationAndValidation(t *testing.T) {
	verifier, err := GenerateCodeVerifier()
	require.NoError(t, err)
	assert.NotEmpty(t, verifier)
	// RFC 7636: verifier length between 43 and 128 characters
	assert.GreaterOrEqual(t, len(verifier), 43)
	assert.LessOrEqual(t, len(verifier), 128)

	// URL-safe characters only
	assert.False(t, strings.ContainsAny(verifier, "+/="))

	challenge := GenerateCodeChallenge(verifier)
	assert.NotEmpty(t, challenge)
	assert.False(t, strings.ContainsAny(challenge, "+/="))

	// Validation
	assert.True(t, ValidateCodeChallenge(verifier, challenge))
	assert.False(t, ValidateCodeChallenge(verifier+"invalid", challenge))
}

func TestConfig_BuildAuthURL(t *testing.T) {
	cfg := &Config{
		ClientID:     "entra-client-123",
		ClientSecret: "secret-abc",
		RedirectURI:  "http://localhost:8080/api/v1/communications/oauth/microsoft/callback",
		Authority:    DefaultAuthority,
		Scopes:       []string{"User.Read", "Mail.ReadWrite"},
		GraphURL:     DefaultGraphURL,
	}

	assert.True(t, cfg.IsConfigured())

	authURL := cfg.BuildAuthURL("state-token-xyz", "challenge-hash-456")
	assert.NotEmpty(t, authURL)

	parsed, err := url.Parse(authURL)
	require.NoError(t, err)

	assert.Equal(t, "login.microsoftonline.com", parsed.Host)
	assert.Equal(t, "/common/oauth2/v2.0/authorize", parsed.Path)

	query := parsed.Query()
	assert.Equal(t, "entra-client-123", query.Get("client_id"))
	assert.Equal(t, "code", query.Get("response_type"))
	assert.Equal(t, "http://localhost:8080/api/v1/communications/oauth/microsoft/callback", query.Get("redirect_uri"))
	assert.Equal(t, "state-token-xyz", query.Get("state"))
	assert.Equal(t, "challenge-hash-456", query.Get("code_challenge"))
	assert.Equal(t, "S256", query.Get("code_challenge_method"))
	assert.Equal(t, "select_account", query.Get("prompt"))
	assert.Contains(t, query.Get("scope"), "User.Read")
	assert.Contains(t, query.Get("scope"), "Mail.ReadWrite")
}

