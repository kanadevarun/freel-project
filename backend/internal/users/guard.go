package users

import (
	"context"
	"errors"
	"fmt"

	"github.com/freel/backend/internal/rbac"
)

// Errors returned by the team-management guards. Handlers map them to 403/404.
var (
	ErrRoleNotFound       = errors.New("role not found in this organization")
	ErrCannotChangeOwn    = errors.New("you cannot change your own role")
	ErrCannotRemoveSelf   = errors.New("you cannot remove yourself from the organization")
	ErrSuperAdminRequired = errors.New("only a SUPER_ADMIN can assign, change or remove the SUPER_ADMIN role")
)

// Actor is the signed-in user performing a team-management action.
type Actor struct {
	UserID int64
	Role   string
}

func (a Actor) isSuperAdmin() bool { return a.Role == rbac.RoleSuperAdmin }

// AuthorizeRoleAssignment checks that the actor may give roleID to someone in
// orgID: the role must belong to the organization, and only a SUPER_ADMIN may
// hand out the SUPER_ADMIN role. Used for invitations and role changes.
func (s *serviceImpl) AuthorizeRoleAssignment(ctx context.Context, actor Actor, orgID, roleID int64) error {
	roleName, err := s.repo.GetRoleNameByID(ctx, orgID, roleID)
	if err != nil {
		if errors.Is(err, ErrRoleNotFound) {
			return ErrRoleNotFound
		}
		return fmt.Errorf("failed to verify role: %w", err)
	}
	if roleName == rbac.RoleSuperAdmin && !actor.isSuperAdmin() {
		return ErrSuperAdminRequired
	}
	return nil
}

// AuthorizeRoleChange checks a role change for targetUserID: nobody changes
// their own role, only a SUPER_ADMIN changes a SUPER_ADMIN's role, and the new
// role must be assignable by the actor.
func (s *serviceImpl) AuthorizeRoleChange(ctx context.Context, actor Actor, orgID, targetUserID, roleID int64) error {
	if actor.UserID == targetUserID {
		return ErrCannotChangeOwn
	}
	if err := s.requireSuperAdminForSuperAdminTarget(ctx, actor, orgID, targetUserID); err != nil {
		return err
	}
	return s.AuthorizeRoleAssignment(ctx, actor, orgID, roleID)
}

// AuthorizeRemoval checks that the actor may remove targetUserID: nobody
// removes themselves, and only a SUPER_ADMIN removes a SUPER_ADMIN.
func (s *serviceImpl) AuthorizeRemoval(ctx context.Context, actor Actor, orgID, targetUserID int64) error {
	if actor.UserID == targetUserID {
		return ErrCannotRemoveSelf
	}
	return s.requireSuperAdminForSuperAdminTarget(ctx, actor, orgID, targetUserID)
}

func (s *serviceImpl) requireSuperAdminForSuperAdminTarget(ctx context.Context, actor Actor, orgID, targetUserID int64) error {
	if actor.isSuperAdmin() {
		return nil
	}
	current, err := s.repo.GetMemberRoleName(ctx, orgID, targetUserID)
	if err != nil {
		return fmt.Errorf("failed to check member role: %w", err)
	}
	if current == rbac.RoleSuperAdmin {
		return ErrSuperAdminRequired
	}
	return nil
}
