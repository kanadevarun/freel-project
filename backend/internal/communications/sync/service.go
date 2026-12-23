package sync

import (
	"context"
	"errors"
	"fmt"
	"os"
	"time"

	"github.com/freel/backend/internal/communications/provider"
	"github.com/freel/backend/internal/communications/repository"
	"github.com/freel/backend/internal/communications/service"
)

// SyncService orchestrates initial sync, delta sync, webhook processing, and background maintenance.
type SyncService interface {
	Start(ctx context.Context)
	Stop()
	TriggerSync(ctx context.Context, accountID int64, orgID int64, forceFull bool) error
	GetWebhookHandler() *WebhookHandler
	GetSubscriptionManager() *SubscriptionManager
	GetDeltaSynchronizer() *DeltaSynchronizer
}

type syncServiceImpl struct {
	repo           repository.Repository
	registry       *provider.Registry
	tokenManager   service.Service
	checkpoint     *CheckpointManager
	deltaSync      *DeltaSynchronizer
	subManager     *SubscriptionManager
	worker         *SyncWorker
	webhookHandler *WebhookHandler
	scheduler      *Scheduler
}

// Config holds configuration parameters for the synchronization subsystem.
type Config struct {
	NotificationURL string
	WorkerCount     int
	RenewalInterval time.Duration
	PollInterval    time.Duration
}

// LoadConfigFromEnv initializes sync configuration from environment variables.
func LoadConfigFromEnv() Config {
	notificationURL := os.Getenv("COMMUNICATIONS_WEBHOOK_URL")
	if notificationURL == "" {
		notificationURL = os.Getenv("MICROSOFT_WEBHOOK_URL")
	}

	return Config{
		NotificationURL: notificationURL,
		WorkerCount:     3,
		RenewalInterval: 6 * time.Hour,
		PollInterval:    15 * time.Minute,
	}
}

// NewSyncService instantiates and wires together all synchronization components.
func NewSyncService(
	repo repository.Repository,
	registry *provider.Registry,
	tokenManager service.Service,
	cipher *service.TokenCipher,
	cfg Config,
) SyncService {
	checkpoint := NewCheckpointManager(repo)
	deltaSync := NewDeltaSynchronizer(repo, registry, checkpoint)
	subManager := NewSubscriptionManager(repo, registry, cipher, cfg.NotificationURL)
	worker := NewSyncWorker(repo, registry, deltaSync, subManager, tokenManager, cfg.WorkerCount)
	webhookHandler := NewWebhookHandler(repo, subManager, worker)
	scheduler := NewScheduler(repo, subManager, worker, tokenManager, cfg.RenewalInterval, cfg.PollInterval)

	return &syncServiceImpl{
		repo:           repo,
		registry:       registry,
		tokenManager:   tokenManager,
		checkpoint:     checkpoint,
		deltaSync:      deltaSync,
		subManager:     subManager,
		worker:         worker,
		webhookHandler: webhookHandler,
		scheduler:      scheduler,
	}
}

// Start boots background worker pools and maintenance tickers.
func (s *syncServiceImpl) Start(ctx context.Context) {
	s.worker.Start(ctx)
	s.scheduler.Start(ctx)
}

// Stop gracefully shuts down workers and schedulers.
func (s *syncServiceImpl) Stop() {
	s.scheduler.Stop()
	s.worker.Stop()
}

// TriggerSync enqueues an account for immediate delta synchronization.
func (s *syncServiceImpl) TriggerSync(ctx context.Context, accountID int64, orgID int64, forceFull bool) error {
	if accountID <= 0 || orgID <= 0 {
		return errors.New("invalid account ID or org ID")
	}

	enqueued := s.worker.Enqueue(accountID, orgID, forceFull)
	if !enqueued {
		return fmt.Errorf("account %d is already synchronizing or queue is saturated", accountID)
	}

	return nil
}

func (s *syncServiceImpl) GetWebhookHandler() *WebhookHandler {
	return s.webhookHandler
}

func (s *syncServiceImpl) GetSubscriptionManager() *SubscriptionManager {
	return s.subManager
}

func (s *syncServiceImpl) GetDeltaSynchronizer() *DeltaSynchronizer {
	return s.deltaSync
}

