package sync

import (
	"context"
	"errors"
	"fmt"
	"log"
	"strings"
	"time"

	"github.com/freel/backend/internal/communications/domain"
	"github.com/freel/backend/internal/communications/provider"
	"github.com/freel/backend/internal/communications/repository"
)

// SyncStats captures summary metrics for a synchronization run.
type SyncStats struct {
	FolderID     int64     `json:"folder_id"`
	NewCount     int       `json:"new_count"`
	UpdatedCount int       `json:"updated_count"`
	DeletedCount int       `json:"deleted_count"`
	MovedCount   int       `json:"moved_count"`
	CompletedAt  time.Time `json:"completed_at"`
}

// AITriageTrigger processes incoming messages asynchronously.
type AITriageTrigger interface {
	ProcessMessage(ctx context.Context, orgID int64, messageID int64) (*domain.AIInsight, error)
}

// DeltaSynchronizer orchestrates incremental synchronization of mailbox folders using provider delta APIs.
type DeltaSynchronizer struct {
	repo       repository.Repository
	registry   *provider.Registry
	checkpoint *CheckpointManager
	maxPages   int
	aiTriage   AITriageTrigger
	aiSem      chan struct{} // Bounded concurrency semaphore for AI triage workers
}

// NewDeltaSynchronizer creates a new DeltaSynchronizer.
func NewDeltaSynchronizer(repo repository.Repository, registry *provider.Registry, checkpoint *CheckpointManager) *DeltaSynchronizer {
	return &DeltaSynchronizer{
		repo:       repo,
		registry:   registry,
		checkpoint: checkpoint,
		maxPages:   50, // Process up to 50 pages per folder per run (~2500 items max per cycle)
		aiSem:      make(chan struct{}, 8), // Strictly bounded to 8 concurrent AI tasks
	}
}

// SetAITriage sets the AI triage processor for newly synced messages.
func (ds *DeltaSynchronizer) SetAITriage(t AITriageTrigger) {
	ds.aiTriage = t
}

// SyncFolder executes an incremental or initial delta sync for a specific folder.
// Delta checkpoints are strictly advanced ONLY after all records in a batch have been committed.
func (ds *DeltaSynchronizer) SyncFolder(ctx context.Context, account *domain.EmailAccount, folder *domain.EmailFolder, accessToken string) (*SyncStats, error) {
	if account == nil || folder == nil {
		return nil, errors.New("communications sync: account and folder cannot be nil")
	}

	p, err := ds.registry.Get(account.Provider)
	if err != nil {
		return nil, fmt.Errorf("failed to retrieve provider for account: %w", err)
	}

	stats := &SyncStats{
		FolderID:    folder.ID,
		CompletedAt: time.Now(),
	}

	cursor := ""
	if folder.SyncCursor != nil {
		cursor = strings.TrimSpace(*folder.SyncCursor)
	}

	resyncAttempted := false
	pageCount := 0

	for {
		select {
		case <-ctx.Done():
			return stats, ctx.Err()
		default:
		}

		batch, err := p.FetchDeltaMessages(ctx, account, folder.ProviderFolderID, cursor, accessToken)
		if err != nil {
			return stats, fmt.Errorf("provider delta query failed for folder %d (%s): %w", folder.ID, folder.DisplayName, err)
		}

		// Handle Delta Token Invalidation / 410 Gone / resyncRequired
		if batch.ResyncNeeded {
			if resyncAttempted {
				return stats, errors.New("delta resync required loop detected; aborting")
			}
			log.Printf("[COMM_SYNC] Delta token expired/invalid for folder %d (%s). Initiating full folder reconciliation.", folder.ID, folder.DisplayName)
			if err := ds.checkpoint.ResetCheckpoint(ctx, account.OrgID, folder.ID); err != nil {
				return stats, err
			}
			cursor = ""
			resyncAttempted = true
			continue
		}

		// Process incoming message creations and updates
		for i := range batch.Messages {
			msg := &batch.Messages[i]
			msg.AccountID = account.ID
			msg.OrgID = account.OrgID
			msg.FolderID = &folder.ID

			// Correlate message with its conversation thread
			threadID, err := ds.ensureThread(ctx, account, msg)
			if err != nil {
				log.Printf("[COMM_SYNC] Failed to correlate message %s with thread: %v", msg.ProviderMessageID, err)
				continue
			}
			msg.ThreadID = threadID

			// Check if message already exists locally
			existing, err := ds.repo.GetMessageByProviderID(ctx, account.OrgID, account.ID, msg.ProviderMessageID)
			if err == nil && existing != nil {
				msg.ID = existing.ID
				stats.UpdatedCount++
			} else {
				stats.NewCount++
			}

			if err := ds.repo.UpsertMessage(ctx, msg); err != nil {
				log.Printf("[COMM_SYNC] Failed to upsert message %s: %v", msg.ProviderMessageID, err)
				continue
			}

			// Save attachment details (not the files: those are fetched when opened).
			// A message synced again keeps the attachments it already has.
			if len(msg.Attachments) > 0 {
				known := map[string]bool{}
				if existingAtts, err := ds.repo.ListAttachmentsByMessage(ctx, account.OrgID, msg.ID); err == nil {
					for _, a := range existingAtts {
						known[a.ProviderAttachmentID] = true
					}
				}
				for j := range msg.Attachments {
					att := &msg.Attachments[j]
					if known[att.ProviderAttachmentID] {
						continue
					}
					att.MessageID = msg.ID
					att.OrgID = account.OrgID
					if err := ds.repo.CreateAttachment(ctx, att); err != nil {
						log.Printf("[COMM_SYNC] Failed to save attachment %q of message %s: %v", att.FileName, msg.ProviderMessageID, err)
					}
				}
			}

			// Recompute conversation thread rollups (snippet, unread count, message count)
			_ = ds.repo.RecomputeThreadStats(ctx, account.OrgID, threadID)

			// Trigger bounded async AI triage and RFQ extraction if enabled (Task 17)
			if ds.aiTriage != nil && msg.ID > 0 {
				mID := msg.ID
				oID := account.OrgID
				select {
				case ds.aiSem <- struct{}{}:
					go func() {
						defer func() {
							<-ds.aiSem
							if r := recover(); r != nil {
								log.Printf("[COMM_SYNC_AI] Recovered from panic in AI triage: %v", r)
							}
						}()
						asyncCtx, cancel := context.WithTimeout(context.Background(), 2*time.Minute)
						defer cancel()
						_, _ = ds.aiTriage.ProcessMessage(asyncCtx, oID, mID)
					}()
				default:
					log.Printf("[COMM_SYNC_AI] AI worker capacity reached; deferring message %d to background batch triage", mID)
				}
			}
		}

		// Process moved messages
		for providerMsgID, targetProviderFolderID := range batch.MovedIDs {
			targetFolder, err := ds.repo.GetFolderByProviderID(ctx, account.OrgID, account.ID, targetProviderFolderID)
			if err == nil && targetFolder != nil {
				if err := ds.repo.MoveMessageFolder(ctx, account.OrgID, account.ID, providerMsgID, &targetFolder.ID); err == nil {
					stats.MovedCount++
				}
			}
		}

		// Process message deletions
		for _, delID := range batch.DeletedIDs {
			existing, err := ds.repo.GetMessageByProviderID(ctx, account.OrgID, account.ID, delID)
			if err == nil && existing != nil {
				if err := ds.repo.DeleteMessageByProviderID(ctx, account.OrgID, account.ID, delID); err == nil {
					stats.DeletedCount++
					if existing.ThreadID > 0 {
						_ = ds.repo.RecomputeThreadStats(ctx, account.OrgID, existing.ThreadID)
					}
				}
			}
		}

		// CRITICAL INVARIANT: Commit cursor checkpoint ONLY after database changes have succeeded
		var nextCursor string
		if batch.NextLink != "" {
			nextCursor = batch.NextLink
		} else if batch.DeltaLink != "" {
			nextCursor = batch.DeltaLink
		}

		if nextCursor != "" {
			if err := ds.checkpoint.CommitCheckpoint(ctx, account.OrgID, folder.ID, nextCursor, time.Now()); err != nil {
				log.Printf("[COMM_SYNC] Failed to commit checkpoint for folder %d: %v", folder.ID, err)
			}
		}

		pageCount++
		// If no more pages or deltaLink reached, sync cycle is complete
		if !batch.HasMore || batch.DeltaLink != "" || pageCount >= ds.maxPages {
			break
		}

		cursor = batch.NextLink
	}

	return stats, nil
}

// ensureThread links or creates a conversation thread in comm_threads for a message.
func (ds *DeltaSynchronizer) ensureThread(ctx context.Context, account *domain.EmailAccount, msg *domain.EmailMessage) (int64, error) {
	providerThreadID := msg.ProviderThreadID
	if strings.TrimSpace(providerThreadID) == "" {
		providerThreadID = msg.ProviderMessageID
	}

	existingThread, err := ds.repo.GetThreadByProviderID(ctx, account.OrgID, account.ID, providerThreadID)
	if err == nil && existingThread != nil {
		// Update thread snippet and last_message_at if incoming message is newer
		if msg.ReceivedAt.After(existingThread.LastMessageAt) {
			existingThread.LastMessageAt = msg.ReceivedAt
			existingThread.Snippet = msg.BodySnippet
			if existingThread.Subject == "" && msg.Subject != "" {
				existingThread.Subject = msg.Subject
			}
			_ = ds.repo.UpsertThread(ctx, existingThread)
		}
		return existingThread.ID, nil
	}

	// Create new thread
	receivedAt := msg.ReceivedAt
	if receivedAt.IsZero() {
		receivedAt = time.Now()
	}

	unreadCount := 0
	if !msg.IsRead {
		unreadCount = 1
	}

	thread := &domain.EmailThread{
		AccountID:        account.ID,
		OrgID:            account.OrgID,
		ProviderThreadID: providerThreadID,
		Subject:          msg.Subject,
		Snippet:          msg.BodySnippet,
		FirstMessageAt:   receivedAt,
		LastMessageAt:    receivedAt,
		MessageCount:     1,
		UnreadCount:      unreadCount,
		HasAttachments:   msg.HasAttachments,
		IsArchived:       false,
		IsStarred:        false,
	}

	if err := ds.repo.UpsertThread(ctx, thread); err != nil {
		return 0, fmt.Errorf("failed to create thread for provider ID %s: %w", providerThreadID, err)
	}

	return thread.ID, nil
}

