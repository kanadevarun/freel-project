package sync

import (
	"context"
	"log"
	"sync"
	"time"

	"github.com/freel/backend/internal/communications/domain"
	"github.com/freel/backend/internal/communications/provider"
	"github.com/freel/backend/internal/communications/repository"
	"github.com/freel/backend/internal/communications/service"
)

// SyncJob represents an account synchronization task.
type SyncJob struct {
	AccountID   int64
	OrgID       int64
	InitialSync bool
}

// SyncWorker manages background worker routines for delta synchronization tasks.
type SyncWorker struct {
	repo         repository.Repository
	registry     *provider.Registry
	deltaSync    *DeltaSynchronizer
	subManager   *SubscriptionManager
	tokenManager service.Service
	workerCount  int
	queue        chan SyncJob
	inFlight     map[int64]bool
	mu           sync.Mutex
	wg           sync.WaitGroup
	ctx          context.Context
	cancel       context.CancelFunc
}

// NewSyncWorker initializes a new SyncWorker pool.
func NewSyncWorker(
	repo repository.Repository,
	registry *provider.Registry,
	deltaSync *DeltaSynchronizer,
	subManager *SubscriptionManager,
	tokenManager service.Service,
	workerCount int,
) *SyncWorker {
	if workerCount <= 0 {
		workerCount = 2
	}
	return &SyncWorker{
		repo:         repo,
		registry:     registry,
		deltaSync:    deltaSync,
		subManager:   subManager,
		tokenManager: tokenManager,
		workerCount:  workerCount,
		queue:        make(chan SyncJob, 200),
		inFlight:     make(map[int64]bool),
	}
}

// Start spawns the configured number of worker routines.
func (w *SyncWorker) Start(parentCtx context.Context) {
	w.ctx, w.cancel = context.WithCancel(parentCtx)
	for i := 0; i < w.workerCount; i++ {
		w.wg.Add(1)
		go w.runWorker(i)
	}
	log.Printf("[COMM_SYNC] Worker pool started with %d workers", w.workerCount)
}

// Stop gracefully stops all worker routines.
func (w *SyncWorker) Stop() {
	if w.cancel != nil {
		w.cancel()
	}
	w.wg.Wait()
	log.Println("[COMM_SYNC] Worker pool stopped")
}

// Enqueue adds an account synchronization job to the worker queue with duplicate suppression.
func (w *SyncWorker) Enqueue(accountID int64, orgID int64, initialSync bool) bool {
	w.mu.Lock()
	defer w.mu.Unlock()

	if w.inFlight[accountID] {
		return false
	}

	job := SyncJob{
		AccountID:   accountID,
		OrgID:       orgID,
		InitialSync: initialSync,
	}

	select {
	case w.queue <- job:
		w.inFlight[accountID] = true
		return true
	default:
		log.Printf("[COMM_SYNC] Sync queue saturated; dropping sync job for account %d", accountID)
		return false
	}
}

func (w *SyncWorker) runWorker(id int) {
	defer w.wg.Done()

	for {
		select {
		case <-w.ctx.Done():
			return
		case job, ok := <-w.queue:
			if !ok {
				return
			}
			w.processJob(job)
		}
	}
}

func (w *SyncWorker) processJob(job SyncJob) {
	defer func() {
		w.mu.Lock()
		delete(w.inFlight, job.AccountID)
		w.mu.Unlock()
	}()

	if w.deltaSync == nil || w.tokenManager == nil {
		return
	}

	ctx, cancel := context.WithTimeout(w.ctx, 10*time.Minute)
	defer cancel()

	acc, err := w.repo.GetAccountByID(ctx, job.OrgID, job.AccountID)
	if err != nil || acc == nil {
		log.Printf("[COMM_SYNC] Failed to find account %d for sync: %v", job.AccountID, err)
		return
	}

	// Stop reading a mailbox once it is no longer allowed (owner left the team),
	// and say so on the account so Connected Accounts shows why.
	allowed, err := w.repo.MailboxAllowed(ctx, acc.OrgID, acc.UserID, acc.EmailAddress, acc.AccessLevel)
	if err != nil {
		log.Printf("[COMM_SYNC] Could not check access for account %d: %v", job.AccountID, err)
		return
	}
	if !allowed {
		msg := "Not synced: this mailbox is not a team member's email. Add the person under Team members, or have an admin connect it as a shared mailbox."
		_ = w.repo.UpdateAccountStatus(ctx, acc.OrgID, acc.ID, domain.AccountStatusError, &msg)
		log.Printf("[COMM_SYNC] Skipping account %d: mailbox not allowed", job.AccountID)
		return
	}

	token, err := w.tokenManager.GetValidAccessToken(ctx, acc)
	if err != nil {
		log.Printf("[COMM_SYNC] Failed to get valid access token for account %d: %v", job.AccountID, err)
		return
	}

	folders, err := w.repo.ListFoldersByAccount(ctx, job.OrgID, job.AccountID)
	if err != nil {
		log.Printf("[COMM_SYNC] Failed to list folders for account %d: %v", job.AccountID, err)
		return
	}

	for _, f := range folders {
		folderCopy := f
		_, err := w.deltaSync.SyncFolder(ctx, acc, &folderCopy, token)
		if err != nil {
			log.Printf("[COMM_SYNC] Delta sync failed for account %d folder %s: %v", job.AccountID, f.DisplayName, err)
		}
	}
}
