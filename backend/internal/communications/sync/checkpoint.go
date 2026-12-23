package sync

import (
	"context"
	"errors"
	"fmt"
	"time"

	"github.com/freel/backend/internal/communications/repository"
)

var (
	ErrInvalidCheckpoint = errors.New("communications sync: invalid cursor or folder ID")
)

// CheckpointManager coordinates safe persistence and cursor invalidation for mailbox folders.
type CheckpointManager struct {
	repo repository.Repository
}

// NewCheckpointManager creates a new CheckpointManager instance.
func NewCheckpointManager(repo repository.Repository) *CheckpointManager {
	return &CheckpointManager{
		repo: repo,
	}
}

// CommitCheckpoint updates a folder's delta cursor ONLY after the batch transaction has successfully committed.
// This guarantees that any unexpected interruption during message persistence will resume from the prior safe cursor.
func (cm *CheckpointManager) CommitCheckpoint(ctx context.Context, orgID int64, folderID int64, cursor string, syncTime time.Time) error {
	if folderID <= 0 || orgID <= 0 {
		return ErrInvalidCheckpoint
	}
	if syncTime.IsZero() {
		syncTime = time.Now()
	}

	if err := cm.repo.UpdateFolderSyncCursor(ctx, orgID, folderID, cursor, syncTime); err != nil {
		return fmt.Errorf("failed to commit folder checkpoint: %w", err)
	}

	return nil
}

// ResetCheckpoint clears the folder's sync_cursor to trigger a full mailbox reconciliation.
// Called whenever Microsoft Graph reports HTTP 410 Gone or resyncRequired.
func (cm *CheckpointManager) ResetCheckpoint(ctx context.Context, orgID int64, folderID int64) error {
	if folderID <= 0 || orgID <= 0 {
		return ErrInvalidCheckpoint
	}

	if err := cm.repo.UpdateFolderSyncCursor(ctx, orgID, folderID, "", time.Time{}); err != nil {
		return fmt.Errorf("failed to reset folder checkpoint: %w", err)
	}

	return nil
}

