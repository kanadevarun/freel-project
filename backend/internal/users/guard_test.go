package users_test

import (
	"context"
	"errors"
	"testing"

	"github.com/freel/backend/internal/notifications"
	"github.com/freel/backend/internal/users"
	"go.uber.org/mock/gomock"
)

const org = int64(3)

func newGuardService(t *testing.T) (users.Service, *users.MockRepository) {
	ctrl := gomock.NewController(t)
	repo := users.NewMockRepository(ctrl)
	return users.NewService(repo, notifications.NewMockService(ctrl)), repo
}

func TestAuthorizeRoleAssignment(t *testing.T) {
	ctx := context.Background()
	sales := users.Actor{UserID: 10, Role: "SALES"}
	admin := users.Actor{UserID: 1, Role: "SUPER_ADMIN"}

	t.Run("role from another organization is rejected", func(t *testing.T) {
		svc, repo := newGuardService(t)
		repo.EXPECT().GetRoleNameByID(ctx, org, int64(99)).Return("", users.ErrRoleNotFound)
		if err := svc.AuthorizeRoleAssignment(ctx, admin, org, 99); !errors.Is(err, users.ErrRoleNotFound) {
			t.Fatalf("err = %v, want ErrRoleNotFound", err)
		}
	})
	t.Run("non super admin cannot hand out SUPER_ADMIN", func(t *testing.T) {
		svc, repo := newGuardService(t)
		repo.EXPECT().GetRoleNameByID(ctx, org, int64(1)).Return("SUPER_ADMIN", nil)
		if err := svc.AuthorizeRoleAssignment(ctx, sales, org, 1); !errors.Is(err, users.ErrSuperAdminRequired) {
			t.Fatalf("err = %v, want ErrSuperAdminRequired", err)
		}
	})
	t.Run("super admin can hand out SUPER_ADMIN", func(t *testing.T) {
		svc, repo := newGuardService(t)
		repo.EXPECT().GetRoleNameByID(ctx, org, int64(1)).Return("SUPER_ADMIN", nil)
		if err := svc.AuthorizeRoleAssignment(ctx, admin, org, 1); err != nil {
			t.Fatalf("err = %v, want nil", err)
		}
	})
	t.Run("ordinary role can be assigned", func(t *testing.T) {
		svc, repo := newGuardService(t)
		repo.EXPECT().GetRoleNameByID(ctx, org, int64(4)).Return("OPERATIONS", nil)
		if err := svc.AuthorizeRoleAssignment(ctx, sales, org, 4); err != nil {
			t.Fatalf("err = %v, want nil", err)
		}
	})
}

func TestAuthorizeRoleChange(t *testing.T) {
	ctx := context.Background()
	hr := users.Actor{UserID: 10, Role: "HR"}

	t.Run("nobody changes their own role", func(t *testing.T) {
		svc, _ := newGuardService(t)
		if err := svc.AuthorizeRoleChange(ctx, hr, org, 10, 1); !errors.Is(err, users.ErrCannotChangeOwn) {
			t.Fatalf("err = %v, want ErrCannotChangeOwn", err)
		}
	})
	t.Run("only a super admin changes a super admin", func(t *testing.T) {
		svc, repo := newGuardService(t)
		repo.EXPECT().GetMemberRoleName(ctx, org, int64(2)).Return("SUPER_ADMIN", nil)
		if err := svc.AuthorizeRoleChange(ctx, hr, org, 2, 4); !errors.Is(err, users.ErrSuperAdminRequired) {
			t.Fatalf("err = %v, want ErrSuperAdminRequired", err)
		}
	})
	t.Run("HR can move a sales user to operations", func(t *testing.T) {
		svc, repo := newGuardService(t)
		repo.EXPECT().GetMemberRoleName(ctx, org, int64(5)).Return("SALES", nil)
		repo.EXPECT().GetRoleNameByID(ctx, org, int64(4)).Return("OPERATIONS", nil)
		if err := svc.AuthorizeRoleChange(ctx, hr, org, 5, 4); err != nil {
			t.Fatalf("err = %v, want nil", err)
		}
	})
}

func TestAuthorizeRemoval(t *testing.T) {
	ctx := context.Background()
	hr := users.Actor{UserID: 10, Role: "HR"}

	t.Run("nobody removes themselves", func(t *testing.T) {
		svc, _ := newGuardService(t)
		if err := svc.AuthorizeRemoval(ctx, hr, org, 10); !errors.Is(err, users.ErrCannotRemoveSelf) {
			t.Fatalf("err = %v, want ErrCannotRemoveSelf", err)
		}
	})
	t.Run("non super admin cannot remove a super admin", func(t *testing.T) {
		svc, repo := newGuardService(t)
		repo.EXPECT().GetMemberRoleName(ctx, org, int64(1)).Return("SUPER_ADMIN", nil)
		if err := svc.AuthorizeRemoval(ctx, hr, org, 1); !errors.Is(err, users.ErrSuperAdminRequired) {
			t.Fatalf("err = %v, want ErrSuperAdminRequired", err)
		}
	})
	t.Run("super admin can remove anyone else", func(t *testing.T) {
		svc, _ := newGuardService(t)
		if err := svc.AuthorizeRemoval(ctx, users.Actor{UserID: 1, Role: "SUPER_ADMIN"}, org, 2); err != nil {
			t.Fatalf("err = %v, want nil", err)
		}
	})
}
