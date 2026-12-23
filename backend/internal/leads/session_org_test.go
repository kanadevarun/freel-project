package leads

import (
	"context"
	"net/http"
	"net/http/httptest"
	"testing"

	"github.com/freel/backend/internal/middleware"
)

func TestSessionOrgID_IgnoresRequestOrg(t *testing.T) {
	req := httptest.NewRequest(http.MethodGet, "/leads/1/interactions?org_id=99", nil)
	req = req.WithContext(context.WithValue(req.Context(), middleware.UserContextKey, middleware.UserContext{UserID: 1, OrgID: 7}))
	rec := httptest.NewRecorder()
	org, ok := sessionOrgID(rec, req)
	if !ok || org != 7 {
		t.Fatalf("got org=%d ok=%v, want the session's org 7", org, ok)
	}
}

func TestSessionOrgID_NoSessionIsUnauthorized(t *testing.T) {
	req := httptest.NewRequest(http.MethodGet, "/leads/1/interactions?org_id=1", nil)
	rec := httptest.NewRecorder()
	if _, ok := sessionOrgID(rec, req); ok {
		t.Fatal("must not fall back to the org in the URL")
	}
	if rec.Code != http.StatusUnauthorized {
		t.Fatalf("status = %d, want 401", rec.Code)
	}
}
