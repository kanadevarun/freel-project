package middleware_test

import (
	"context"
	"errors"
	"net/http"
	"net/http/httptest"
	"testing"

	"github.com/freel/backend/internal/middleware"
)

// fakePerms grants the listed "RESOURCE:ACTION" pairs to every role but SUPER_ADMIN's bypass.
type fakePerms struct {
	granted map[string]bool
	err     error
	calls   int
}

func (f *fakePerms) HasPermission(_ context.Context, _ string, _ int64, resource, action string) (bool, error) {
	f.calls++
	return f.granted[resource+":"+action], f.err
}

func serve(t *testing.T, mw func(http.Handler) http.Handler, method, role string, withUser bool) (int, bool) {
	t.Helper()
	ran := false
	h := mw(http.HandlerFunc(func(w http.ResponseWriter, _ *http.Request) { ran = true; w.WriteHeader(http.StatusOK) }))
	req := httptest.NewRequest(method, "/x", nil)
	if withUser {
		req = req.WithContext(context.WithValue(req.Context(), middleware.UserContextKey, middleware.UserContext{UserID: 7, OrgID: 3, Role: role}))
	}
	rec := httptest.NewRecorder()
	h.ServeHTTP(rec, req)
	return rec.Code, ran
}

func TestRequireModule(t *testing.T) {
	tests := []struct {
		name     string
		granted  []string
		role     string
		method   string
		withUser bool
		wantCode int
	}{
		{"no user is unauthorized", nil, "", http.MethodGet, false, http.StatusUnauthorized},
		{"super admin bypasses checks", nil, "SUPER_ADMIN", http.MethodDelete, true, http.StatusOK},
		{"read allowed with READ", []string{"LEADS:READ"}, "SALES", http.MethodGet, true, http.StatusOK},
		{"read denied without READ", []string{"LEADS:UPDATE"}, "SALES", http.MethodGet, true, http.StatusForbidden},
		{"post allowed with CREATE", []string{"LEADS:CREATE"}, "SALES", http.MethodPost, true, http.StatusOK},
		{"post allowed with UPDATE only", []string{"LEADS:UPDATE"}, "SALES", http.MethodPost, true, http.StatusOK},
		{"put denied with READ only", []string{"LEADS:READ"}, "SALES", http.MethodPut, true, http.StatusForbidden},
		{"patch allowed with UPDATE", []string{"LEADS:UPDATE"}, "SALES", http.MethodPatch, true, http.StatusOK},
		{"delete needs DELETE", []string{"LEADS:CREATE", "LEADS:UPDATE"}, "SALES", http.MethodDelete, true, http.StatusForbidden},
		{"delete allowed with DELETE", []string{"LEADS:DELETE"}, "SALES", http.MethodDelete, true, http.StatusOK},
		{"other resource does not count", []string{"SHIPMENTS:READ"}, "OPERATIONS", http.MethodGet, true, http.StatusForbidden},
	}
	for _, tt := range tests {
		t.Run(tt.name, func(t *testing.T) {
			perms := &fakePerms{granted: map[string]bool{}}
			for _, g := range tt.granted {
				perms.granted[g] = true
			}
			mw := middleware.NewRBACMiddleware(perms).RequireModule("LEADS")
			code, ran := serve(t, mw, tt.method, tt.role, tt.withUser)
			if code != tt.wantCode {
				t.Fatalf("status = %d, want %d", code, tt.wantCode)
			}
			if ran != (tt.wantCode == http.StatusOK) {
				t.Fatalf("handler ran = %v, want %v", ran, tt.wantCode == http.StatusOK)
			}
		})
	}
}

func TestRequireModule_LookupErrorIsServerError(t *testing.T) {
	perms := &fakePerms{err: errors.New("db down")}
	code, ran := serve(t, middleware.NewRBACMiddleware(perms).RequireModule("FINANCE"), http.MethodGet, "FINANCE", true)
	if code != http.StatusInternalServerError || ran {
		t.Fatalf("got %d ran=%v, want 500 and not run", code, ran)
	}
}

func TestRequireModuleWrites(t *testing.T) {
	perms := &fakePerms{granted: map[string]bool{"SETTINGS:UPDATE": true}}
	mw := middleware.NewRBACMiddleware(perms).RequireModuleWrites("SETTINGS")
	noPerms := middleware.NewRBACMiddleware(&fakePerms{granted: map[string]bool{}}).RequireModuleWrites("SETTINGS")

	if code, ran := serve(t, noPerms, http.MethodGet, "SALES", true); code != http.StatusOK || !ran {
		t.Fatalf("GET without permission: want 200 and run, got %d ran=%v", code, ran)
	}
	if code, ran := serve(t, noPerms, http.MethodGet, "SALES", false); code != http.StatusUnauthorized || ran {
		t.Fatalf("GET signed out: want 401, got %d ran=%v", code, ran)
	}
	if code, ran := serve(t, noPerms, http.MethodPost, "SALES", true); code != http.StatusForbidden || ran {
		t.Fatalf("POST without permission: want 403, got %d ran=%v", code, ran)
	}
	if code, ran := serve(t, mw, http.MethodPut, "HR", true); code != http.StatusOK || !ran {
		t.Fatalf("PUT with SETTINGS:UPDATE: want 200, got %d ran=%v", code, ran)
	}
}

func TestCanRead(t *testing.T) {
	ctxFor := func(role string) context.Context {
		return context.WithValue(context.Background(), middleware.UserContextKey, middleware.UserContext{UserID: 1, OrgID: 2, Role: role})
	}
	m := middleware.NewRBACMiddleware(&fakePerms{granted: map[string]bool{"LEADS:READ": true}})
	if !m.CanRead(ctxFor("SALES"), "LEADS") {
		t.Error("SALES should read LEADS")
	}
	if m.CanRead(ctxFor("SALES"), "FINANCE") {
		t.Error("SALES should not read FINANCE")
	}
	if !m.CanRead(ctxFor("SUPER_ADMIN"), "FINANCE") {
		t.Error("SUPER_ADMIN reads everything")
	}
	if m.CanRead(context.Background(), "LEADS") {
		t.Error("no user means no access")
	}
	failing := middleware.NewRBACMiddleware(&fakePerms{err: errors.New("db down"), granted: map[string]bool{"LEADS:READ": true}})
	if failing.CanRead(ctxFor("SALES"), "LEADS") {
		t.Error("lookup errors must deny")
	}
}
