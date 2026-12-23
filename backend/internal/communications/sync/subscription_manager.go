package sync

import (
	"context"
	"crypto/rand"
	"encoding/hex"
	"errors"
	"fmt"
	"log"
	"strings"
	"time"

	"github.com/freel/backend/internal/communications/domain"
	"github.com/freel/backend/internal/communications/provider"
	"github.com/freel/backend/internal/communications/repository"
	"github.com/freel/backend/internal/communications/service"
)

const (
	// MaxGraphSubscriptionDuration is 4,230 minutes per Microsoft Graph specifications (~2.93 days).
	// We target 4,200 minutes (~70 hours) to give safety margin.
	DefaultSubscriptionLifetime = 70 * time.Hour
	// RenewalWindow triggers proactive renewal when fewer than 24 hours remain before expiration.
	RenewalWindow = 24 * time.Hour
)

// SubscriptionManager coordinates the creation, renewal, and validation of webhook subscriptions.
type SubscriptionManager struct {
	repo            repository.Repository
	registry        *provider.Registry
	cipher          *service.TokenCipher
	notificationURL string
}

// NewSubscriptionManager creates a new SubscriptionManager instance.
func NewSubscriptionManager(repo repository.Repository, registry *provider.Registry, cipher *service.TokenCipher, notificationURL string) *SubscriptionManager {
	return &SubscriptionManager{
		repo:            repo,
		registry:        registry,
		cipher:          cipher,
		notificationURL: notificationURL,
	}
}

// EnsureSubscription verifies an active subscription exists for an account, creating one if missing or expired.
func (sm *SubscriptionManager) EnsureSubscription(ctx context.Context, account *domain.EmailAccount, accessToken string) (*domain.EmailProviderSubscription, error) {
	if account == nil {
		return nil, errors.New("communications sync: account cannot be nil")
	}

	p, err := sm.registry.Get(account.Provider)
	if err != nil {
		return nil, fmt.Errorf("provider not found: %w", err)
	}

	webhookProvider, ok := p.(provider.WebhookCapableProvider)
	if !ok {
		// Provider does not support webhook push notifications (polling only)
		return nil, nil
	}

	// Check if an existing subscription is still valid
	existingSubs, err := sm.repo.ListSubscriptionsForAccount(ctx, account.OrgID, account.ID)
	if err == nil {
		for _, s := range existingSubs {
			if s.ExpiresAt.After(time.Now().Add(1 * time.Hour)) {
				return &s, nil
			}
		}
	}

	if sm.notificationURL == "" {
		return nil, errors.New("notification URL not configured; webhook subscription skipped")
	}

	// Generate a cryptographically secure clientState (32 bytes hex)
	rawClientState, err := sm.generateClientState()
	if err != nil {
		return nil, fmt.Errorf("failed to generate webhook clientState: %w", err)
	}

	encClientState, err := sm.cipher.Encrypt(rawClientState)
	if err != nil {
		return nil, fmt.Errorf("failed to encrypt clientState: %w", err)
	}

	targetExpiration := time.Now().Add(DefaultSubscriptionLifetime)

	// Register subscription with Microsoft Graph
	result, err := webhookProvider.CreateMailboxSubscription(
		ctx,
		account,
		"inbox",
		sm.notificationURL,
		rawClientState,
		targetExpiration,
		accessToken,
	)
	if err != nil {
		return nil, fmt.Errorf("provider subscription creation failed: %w", err)
	}

	sub := &domain.EmailProviderSubscription{
		AccountID:                account.ID,
		OrgID:                    account.OrgID,
		ProviderSubscriptionID:   result.SubscriptionID,
		ResourcePath:             result.Resource,
		ChangeType:               "created,updated,deleted",
		NotificationURL:          sm.notificationURL,
		ClientStateEncrypted:     encClientState,
		ExpiresAt:                result.Expiration,
	}

	if err := sm.repo.CreateSubscription(ctx, sub); err != nil {
		return nil, fmt.Errorf("failed to persist webhook subscription: %w", err)
	}

	return sub, nil
}

// RenewExpiringSubscriptions identifies and extends subscriptions due to expire within the renewal window.
func (sm *SubscriptionManager) RenewExpiringSubscriptions(ctx context.Context, tokenManager service.Service) (int, error) {
	deadline := time.Now().Add(RenewalWindow)
	expiring, err := sm.repo.ListExpiringSubscriptions(ctx, deadline)
	if err != nil {
		return 0, fmt.Errorf("failed to query expiring subscriptions: %w", err)
	}

	renewedCount := 0

	for _, sub := range expiring {
		account, err := sm.repo.GetAccountByID(ctx, sub.OrgID, sub.AccountID)
		if err != nil {
			log.Printf("[COMM_SYNC] Failed to find account %d for subscription renewal %s: %v", sub.AccountID, sub.ProviderSubscriptionID, err)
			continue
		}

		p, err := sm.registry.Get(account.Provider)
		if err != nil {
			continue
		}

		webhookProvider, ok := p.(provider.WebhookCapableProvider)
		if !ok {
			continue
		}

		accessToken, err := tokenManager.GetValidAccessToken(ctx, account)
		if err != nil {
			log.Printf("[COMM_SYNC] Failed to obtain valid access token for subscription renewal: %v", err)
			continue
		}

		newExpiration := time.Now().Add(DefaultSubscriptionLifetime)
		result, err := webhookProvider.RenewMailboxSubscription(ctx, sub.ProviderSubscriptionID, newExpiration, accessToken)
		if err != nil {
			// If subscription was already deleted or expired on Microsoft side (404), recreate it
			if strings.Contains(err.Error(), "404") || strings.Contains(err.Error(), "NotFound") {
				log.Printf("[COMM_SYNC] Subscription %s not found on provider. Recreating...", sub.ProviderSubscriptionID)
				_, _ = sm.EnsureSubscription(ctx, account, accessToken)
				continue
			}
			log.Printf("[COMM_SYNC] Failed to renew subscription %s: %v", sub.ProviderSubscriptionID, err)
			continue
		}

		if err := sm.repo.UpdateSubscriptionExpiration(ctx, sub.OrgID, sub.ProviderSubscriptionID, result.Expiration); err != nil {
			log.Printf("[COMM_SYNC] Failed to update expiration for subscription %s: %v", sub.ProviderSubscriptionID, err)
			continue
		}

		renewedCount++
	}

	return renewedCount, nil
}

// ValidateClientState compares incoming plain clientState with the stored encrypted secret.
func (sm *SubscriptionManager) ValidateClientState(encryptedSecret string, providedPlain string) bool {
	if encryptedSecret == "" || providedPlain == "" {
		return false
	}

	decrypted, err := sm.cipher.Decrypt(encryptedSecret)
	if err != nil {
		return false
	}

	return decrypted == providedPlain
}

// DeleteSubscription terminates the subscription on Microsoft Graph and deletes local tracking record.
func (sm *SubscriptionManager) DeleteSubscription(ctx context.Context, orgID int64, accountID int64, providerSubID string, accessToken string) error {
	sub, err := sm.repo.GetSubscriptionByProviderID(ctx, orgID, providerSubID)
	if err != nil {
		return err
	}

	account, err := sm.repo.GetAccountByID(ctx, orgID, accountID)
	if err == nil {
		if p, err := sm.registry.Get(account.Provider); err == nil {
			if webhookProvider, ok := p.(provider.WebhookCapableProvider); ok {
				_ = webhookProvider.DeleteMailboxSubscription(ctx, providerSubID, accessToken)
			}
		}
	}

	return sm.repo.DeleteSubscription(ctx, orgID, sub.ID)
}

func (sm *SubscriptionManager) generateClientState() (string, error) {
	bytes := make([]byte, 24)
	if _, err := rand.Read(bytes); err != nil {
		return "", err
	}
	return hex.EncodeToString(bytes), nil
}

