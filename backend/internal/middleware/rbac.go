package middleware

import (
	"context"
	"net/http"
)

// PermissionChecker defines the interface required by the RBAC middleware.
type PermissionChecker interface {
	HasPermission(ctx context.Context, roleName string, orgID int64, resource string, action string) (bool, error)
}

// RBACMiddleware handles permission checks for routes.
type RBACMiddleware struct {
	rbacSvc PermissionChecker
}

// NewRBACMiddleware creates a new permission checking middleware.
func NewRBACMiddleware(rbacSvc PermissionChecker) *RBACMiddleware {
	return &RBACMiddleware{rbacSvc: rbacSvc}
}

// RequirePermission wraps a route to ensure the user has specific permissions.
func (m *RBACMiddleware) RequirePermission(resource, action string) func(http.Handler) http.Handler {
	return func(next http.Handler) http.Handler {
		return http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
			// Extract UserContext from the request
			userCtx, ok := GetUserContext(r.Context())
			if !ok {
				http.Error(w, "Unauthorized", http.StatusUnauthorized)
				return
			}

			// If the user is SUPER_ADMIN, they have all permissions — skip DB lookup
			if userCtx.Role == "SUPER_ADMIN" {
				next.ServeHTTP(w, r)
				return
			}

			// Check DB for the permission
			hasPerm, err := m.rbacSvc.HasPermission(r.Context(), userCtx.Role, userCtx.OrgID, resource, action)
			if err != nil {
				http.Error(w, "Error verifying permissions", http.StatusInternalServerError)
				return
			}

			if !hasPerm {
				http.Error(w, "Forbidden: You don't have permission to perform this action", http.StatusForbidden)
				return
			}

			next.ServeHTTP(w, r)
		})
	}
}

// RequireModule guards a whole group of routes for one resource, choosing the
// action from the HTTP method: GET, HEAD and OPTIONS need READ, DELETE needs
// DELETE, and any other write (POST, PUT, PATCH) needs CREATE or UPDATE.
func (m *RBACMiddleware) RequireModule(resource string) func(http.Handler) http.Handler {
	return func(next http.Handler) http.Handler {
		return http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
			userCtx, ok := GetUserContext(r.Context())
			if !ok {
				http.Error(w, "Unauthorized", http.StatusUnauthorized)
				return
			}
			if userCtx.Role == "SUPER_ADMIN" {
				next.ServeHTTP(w, r)
				return
			}

			for _, action := range actionsForMethod(r.Method) {
				hasPerm, err := m.rbacSvc.HasPermission(r.Context(), userCtx.Role, userCtx.OrgID, resource, action)
				if err != nil {
					http.Error(w, "Error verifying permissions", http.StatusInternalServerError)
					return
				}
				if hasPerm {
					next.ServeHTTP(w, r)
					return
				}
			}
			http.Error(w, "Forbidden: You don't have permission to perform this action", http.StatusForbidden)
		})
	}
}

// actionsForMethod lists the actions, any one of which allows the request.
func actionsForMethod(method string) []string {
	switch method {
	case http.MethodGet, http.MethodHead, http.MethodOptions:
		return []string{"READ"}
	case http.MethodDelete:
		return []string{"DELETE"}
	default:
		return []string{"CREATE", "UPDATE"}
	}
}

// RequireModuleWrites lets reads (GET, HEAD, OPTIONS) through for any signed-in
// user and applies RequireModule to everything else. Use it for areas whose
// read endpoints feed shared dashboard widgets but whose changes are admin work.
func (m *RBACMiddleware) RequireModuleWrites(resource string) func(http.Handler) http.Handler {
	guard := m.RequireModule(resource)
	return func(next http.Handler) http.Handler {
		guarded := guard(next)
		return http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
			switch r.Method {
			case http.MethodGet, http.MethodHead, http.MethodOptions:
				if _, ok := GetUserContext(r.Context()); !ok {
					http.Error(w, "Unauthorized", http.StatusUnauthorized)
					return
				}
				next.ServeHTTP(w, r)
			default:
				guarded.ServeHTTP(w, r)
			}
		})
	}
}

// CanRead reports whether the signed-in user may read the resource. Lookup
// errors count as "no", so callers can use it to filter results safely.
func (m *RBACMiddleware) CanRead(ctx context.Context, resource string) bool {
	userCtx, ok := GetUserContext(ctx)
	if !ok {
		return false
	}
	if userCtx.Role == "SUPER_ADMIN" {
		return true
	}
	ok, err := m.rbacSvc.HasPermission(ctx, userCtx.Role, userCtx.OrgID, resource, "READ")
	return err == nil && ok
}
