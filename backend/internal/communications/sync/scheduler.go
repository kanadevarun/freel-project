package sync

import (
	"context"
	"log"
	"sync"
	"time"

	"github.com/freel/backend/internal/communications/repository"
	"github.com/freel/backend/internal/communications/service"
)

// Scheduler runs periodic background maintenance tasks: subscription renewal and delta sync reconciliation.
type Scheduler struct {
	repo            repository.Repository
	subManager      *SubscriptionManager
	worker          *SyncWorker
	tokenManager    service.Service
	renewalInterval time.Duration
	pollInterval    time.Duration
	wg              sync.WaitGroup
	ctx             context.Context
	cancel          context.CancelFunc
}

// NewScheduler initializes a new background Scheduler.
func NewScheduler(
	repo repository.Repository,
	subManager *SubscriptionManager,
	worker *SyncWorker,
	tokenManager service.Service,
	renewalInterval time.Duration,
	pollInterval time.Duration,
) *Scheduler {
	if renewalInterval <= 0 {
		renewalInterval = 6 * time.Hour
	}
	if pollInterval <= 0 {
		pollInterval = 15 * time.Minute
	}

	return &Scheduler{
		repo:            repo,
		subManager:      subManager,
		worker:          worker,
		tokenManager:    tokenManager,
		renewalInterval: renewalInterval,
		pollInterval:    pollInterval,
	}
}

// Start initiates periodic background loops for subscription renewals and delta reconciliation.
func (s *Scheduler) Start(parentCtx context.Context) {
	s.ctx, s.cancel = context.WithCancel(parentCtx)
	s.wg.Add(1)
	go s.runLoop()
	log.Printf("[COMM_SYNC] Scheduler active (Renewal: every %v, Delta Reconciliation: every %v)", s.renewalInterval, s.pollInterval)
}

// Stop gracefully terminates the scheduler loops.
func (s *Scheduler) Stop() {
	if s.cancel != nil {
		s.cancel()
	}
	s.wg.Wait()
	log.Println("[COMM_SYNC] Scheduler stopped")
}

func (s *Scheduler) runLoop() {
	defer s.wg.Done()

	renewalTicker := time.NewTicker(s.renewalInterval)
	reconciliationTicker := time.NewTicker(s.pollInterval)
	defer renewalTicker.Stop()
	defer reconciliationTicker.Stop()

	for {
		select {
		case <-s.ctx.Done():
			return

		case <-renewalTicker.C:
			s.runSubscriptionRenewals()

		case <-reconciliationTicker.C:
			s.runReconciliation()
		}
	}
}

func (s *Scheduler) runSubscriptionRenewals() {
	if s.subManager == nil {
		return
	}

	ctx, cancel := context.WithTimeout(s.ctx, 5*time.Minute)
	defer cancel()

	renewed, err := s.subManager.RenewExpiringSubscriptions(ctx, s.tokenManager)
	if err != nil {
		log.Printf("[COMM_SYNC] Subscription renewal sweep error: %v", err)
	} else if renewed > 0 {
		log.Printf("[COMM_SYNC] Successfully renewed %d expiring webhook subscriptions", renewed)
	}
}

func (s *Scheduler) runReconciliation() {
	if s.worker == nil {
		return
	}

	ctx, cancel := context.WithTimeout(s.ctx, 2*time.Minute)
	defer cancel()

	accounts, err := s.repo.ListAllActiveAccounts(ctx)
	if err != nil {
		log.Printf("[COMM_SYNC] Failed to list active accounts for reconciliation: %v", err)
		return
	}

	for _, acc := range accounts {
		s.worker.Enqueue(acc.ID, acc.OrgID, false)
	}
}

