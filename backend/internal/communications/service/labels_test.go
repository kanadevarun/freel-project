package service_test

import (
	"testing"

	"github.com/freel/backend/internal/communications/domain"
	"github.com/freel/backend/internal/communications/provider"
	"github.com/freel/backend/internal/communications/service"
	"github.com/stretchr/testify/assert"
	"github.com/stretchr/testify/require"
)

func TestService_LabelsAndTrash(t *testing.T) {
	repo := newMockRepo()
	svc := service.NewService(repo, provider.NewRegistry(), nil)
	orgID, userID := int64(1001), int64(2001)
	for _, id := range []int64{1, 2} {
		repo.accounts[id] = &domain.EmailAccount{ID: id, OrgID: orgID, UserID: userID, AccessLevel: domain.AccessLevelOrganization, Status: domain.AccountStatusConnected}
	}
	repo.threads[50] = &domain.EmailThread{ID: 50, OrgID: orgID, AccountID: 1, Subject: "Air quote BOM-DXB"}
	ctx := withUserContext(orgID, userID, "SALES")

	t.Run("name is trimmed, length checked, colour picked", func(t *testing.T) {
		l, err := svc.CreateLabel(ctx, 1, "  Pharma   cargo ", "")
		require.NoError(t, err)
		assert.Equal(t, "Pharma cargo", l.Name)
		assert.Regexp(t, `^#[0-9a-f]{6}$`, l.Color)

		_, err = svc.CreateLabel(ctx, 1, "   ", "#123456")
		assert.ErrorIs(t, err, domain.ErrInvalidLabel)
		_, err = svc.CreateLabel(ctx, 1, "1234567890123456789012345678901", "")
		assert.ErrorIs(t, err, domain.ErrInvalidLabel)

		again, err := svc.CreateLabel(ctx, 1, "Pharma cargo", "#000000")
		require.NoError(t, err)
		assert.Equal(t, l.ID, again.ID, "same name returns the existing label")
	})

	t.Run("labels go on the thread and come back with it", func(t *testing.T) {
		urgent, err := svc.CreateLabel(ctx, 1, "Urgent", "#dc2626")
		require.NoError(t, err)
		ids, err := svc.SetThreadLabels(ctx, 1, 50, []int64{urgent.ID, urgent.ID})
		require.NoError(t, err)
		assert.Equal(t, []int64{urgent.ID}, ids, "duplicates dropped")

		detail, err := svc.GetThreadDetail(ctx, 1, 50)
		require.NoError(t, err)
		assert.Equal(t, []int64{urgent.ID}, detail.Thread.Labels)
	})

	t.Run("another mailbox's label is refused", func(t *testing.T) {
		other, err := svc.CreateLabel(ctx, 2, "Finance", "")
		require.NoError(t, err)
		_, err = svc.SetThreadLabels(ctx, 1, 50, []int64{other.ID})
		assert.ErrorIs(t, err, domain.ErrLabelNotFound)
	})

	t.Run("another mailbox's thread is refused", func(t *testing.T) {
		_, err := svc.SetThreadLabels(ctx, 2, 50, nil)
		assert.ErrorIs(t, err, domain.ErrThreadNotFound)
		assert.ErrorIs(t, svc.TrashThread(ctx, 2, 50, true), domain.ErrThreadNotFound)
	})

	t.Run("another company cannot touch it", func(t *testing.T) {
		outsider := withUserContext(9999, userID, "SALES")
		_, err := svc.CreateLabel(outsider, 1, "Mine", "")
		assert.Error(t, err)
		assert.Error(t, svc.TrashThread(outsider, 1, 50, true))
	})

	t.Run("trash and restore", func(t *testing.T) {
		require.NoError(t, svc.TrashThread(ctx, 1, 50, true))
		assert.True(t, repo.threads[50].IsTrashed)
		require.NoError(t, svc.TrashThread(ctx, 1, 50, false))
		assert.False(t, repo.threads[50].IsTrashed)
	})
}
