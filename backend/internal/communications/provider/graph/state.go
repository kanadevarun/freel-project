package graph

import (
	"crypto/rand"
	"encoding/hex"
	"errors"
	"fmt"
	"sync"
	"time"
)

var (
	ErrStateNotFound = errors.New("oauth state: state token not found or already consumed")
	ErrStateExpired  = errors.New("oauth state: state token has expired")
)

// OAuthState holds the context associated with an in-flight OAuth authorization flow.
type OAuthState struct {
	Token        string    `json:"token"`
	OrgID        int64     `json:"org_id"`
	UserID       int64     `json:"user_id"`
	Provider     string    `json:"provider"`
	AccessLevel  string    `json:"access_level"` // PRIVATE, SHARED_TEAM, ORGANIZATION
	AllowedRoles []string  `json:"allowed_roles"`
	CodeVerifier string    `json:"code_verifier"`
	ExpiresAt    time.Time `json:"expires_at"`
}

// StateStore defines the persistence interface for OAuth states with one-time consumption.
type StateStore interface {
	Save(state *OAuthState) error
	Consume(token string) (*OAuthState, error)
}

// MemoryStateStore provides an in-memory, thread-safe implementation of StateStore.
type MemoryStateStore struct {
	mu     sync.RWMutex
	states map[string]*OAuthState
}

// NewMemoryStateStore creates a new in-memory state store.
func NewMemoryStateStore() *MemoryStateStore {
	return &MemoryStateStore{
		states: make(map[string]*OAuthState),
	}
}

// GenerateStateToken creates a 32-byte cryptographic random hex token (64 chars).
func GenerateStateToken() (string, error) {
	b := make([]byte, 32)
	if _, err := rand.Read(b); err != nil {
		return "", fmt.Errorf("failed to generate random state token: %w", err)
	}
	return hex.EncodeToString(b), nil
}

// Save stores an OAuth state until expiration or consumption.
func (s *MemoryStateStore) Save(state *OAuthState) error {
	if state == nil || state.Token == "" {
		return errors.New("cannot save nil or empty oauth state")
	}

	s.mu.Lock()
	defer s.mu.Unlock()

	// Lazy cleanup of expired states
	now := time.Now()
	for k, v := range s.states {
		if now.After(v.ExpiresAt) {
			delete(s.states, k)
		}
	}

	s.states[state.Token] = state
	return nil
}

// Consume atomically retrieves and deletes an OAuth state.
// If the state does not exist or has expired, an error is returned.
// This prevents replay attacks and CSRF.
func (s *MemoryStateStore) Consume(token string) (*OAuthState, error) {
	s.mu.Lock()
	defer s.mu.Unlock()

	state, exists := s.states[token]
	if !exists {
		return nil, ErrStateNotFound
	}

	// Always delete upon lookup (one-time consumption)
	delete(s.states, token)

	if time.Now().After(state.ExpiresAt) {
		return nil, ErrStateExpired
	}

	return state, nil
}
