package graph

import (
	"testing"
	"time"

	"github.com/freel/backend/internal/communications/domain"
	"github.com/stretchr/testify/assert"
	"github.com/stretchr/testify/require"
)

func TestGenerateStateToken(t *testing.T) {
	token1, err := GenerateStateToken()
	require.NoError(t, err)
	assert.Len(t, token1, 64)

	token2, err := GenerateStateToken()
	require.NoError(t, err)
	assert.NotEqual(t, token1, token2)
}

func TestMemoryStateStore_SaveAndConsume(t *testing.T) {
	store := NewMemoryStateStore()

	state := &OAuthState{
		Token:        "valid-token-123",
		OrgID:        1001,
		UserID:       501,
		Provider:     "OUTLOOK",
		AccessLevel:  domain.AccessLevelPrivate,
		AllowedRoles: []string{},
		CodeVerifier: "verifier-xyz-abc",
		ExpiresAt:    time.Now().Add(10 * time.Minute),
	}

	err := store.Save(state)
	require.NoError(t, err)

	// Consume should return the state
	consumed, err := store.Consume("valid-token-123")
	require.NoError(t, err)
	assert.Equal(t, int64(1001), consumed.OrgID)
	assert.Equal(t, int64(501), consumed.UserID)
	assert.Equal(t, "verifier-xyz-abc", consumed.CodeVerifier)

	// Second consume should fail (one-time consumption / replay protection)
	replayed, err := store.Consume("valid-token-123")
	assert.ErrorIs(t, err, ErrStateNotFound)
	assert.Nil(t, replayed)
}

func TestMemoryStateStore_ExpiredState(t *testing.T) {
	store := NewMemoryStateStore()

	state := &OAuthState{
		Token:        "expired-token-456",
		OrgID:        1001,
		UserID:       501,
		ExpiresAt:    time.Now().Add(-1 * time.Minute), // Already expired
	}

	err := store.Save(state)
	require.NoError(t, err)

	// Consume should detect expiration
	consumed, err := store.Consume("expired-token-456")
	assert.ErrorIs(t, err, ErrStateExpired)
	assert.Nil(t, consumed)

	// Subsequent check should be not found since it was deleted
	replayed, err := store.Consume("expired-token-456")
	assert.ErrorIs(t, err, ErrStateNotFound)
	assert.Nil(t, replayed)
}

func TestMemoryStateStore_NonExistentToken(t *testing.T) {
	store := NewMemoryStateStore()
	consumed, err := store.Consume("non-existent")
	assert.ErrorIs(t, err, ErrStateNotFound)
	assert.Nil(t, consumed)
}

