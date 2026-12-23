package leads_test

import (
	"context"
	"errors"
	"net/http"
	"net/http/httptest"
	"strings"
	"testing"

	"github.com/freel/backend/internal/leads"
	"github.com/freel/backend/internal/middleware"
)

// stubInboundBL implements only ProcessInboundEmail; any other method panics via the nil embed.
type stubInboundBL struct {
	leads.BusinessLogic
	calls     int
	lastOrgID int32
	err       error
}

func (s *stubInboundBL) ProcessInboundEmail(_ context.Context, orgID int32, _ leads.InboundEmail) (*leads.LeadInteraction, error) {
	s.calls++
	s.lastOrgID = orgID
	if s.err != nil {
		return nil, s.err
	}
	return &leads.LeadInteraction{}, nil
}

const testServiceKey = "inbound-webhook-test-key"

func postInbound(t *testing.T, bl *stubInboundBL, key, body string) *httptest.ResponseRecorder {
	t.Helper()
	t.Setenv("APP_ENV", "test")
	t.Setenv("INTERNAL_SERVICE_TOKEN", testServiceKey)

	h := leads.NewEmailHandler(bl, nil, "")
	req := httptest.NewRequest(http.MethodPost, "/api/v1/emails/inbound", strings.NewReader(body))
	req.Header.Set("Content-Type", "application/json")
	if key != "" {
		req.Header.Set(middleware.InternalServiceKeyHeader, key)
	}
	rec := httptest.NewRecorder()
	h.InboundEmailWebhook(rec, req)
	return rec
}

const validInboundBody = `{"org_id":7,"from":"buyer@example.com","body":"Need a quote for 2x40HC"}`

func TestInboundEmailWebhook_RejectsMissingServiceKey(t *testing.T) {
	bl := &stubInboundBL{}
	rec := postInbound(t, bl, "", validInboundBody)
	if rec.Code != http.StatusUnauthorized {
		t.Fatalf("expected 401, got %d", rec.Code)
	}
	if bl.calls != 0 {
		t.Fatalf("business logic must not run for unauthenticated requests")
	}
}

func TestInboundEmailWebhook_RejectsWrongServiceKey(t *testing.T) {
	bl := &stubInboundBL{}
	rec := postInbound(t, bl, "wrong-key", validInboundBody)
	if rec.Code != http.StatusUnauthorized {
		t.Fatalf("expected 401, got %d", rec.Code)
	}
	if bl.calls != 0 {
		t.Fatalf("business logic must not run for unauthenticated requests")
	}
}

func TestInboundEmailWebhook_RequiresOrgID(t *testing.T) {
	bl := &stubInboundBL{}
	rec := postInbound(t, bl, testServiceKey, `{"from":"buyer@example.com","body":"hi"}`)
	if rec.Code != http.StatusBadRequest {
		t.Fatalf("expected 400, got %d", rec.Code)
	}
	if bl.calls != 0 {
		t.Fatalf("business logic must not run without org_id")
	}
}

func TestInboundEmailWebhook_RejectsOversizedBody(t *testing.T) {
	bl := &stubInboundBL{}
	big := `{"org_id":7,"from":"a@b.c","body":"` + strings.Repeat("x", 2<<20) + `"}`
	rec := postInbound(t, bl, testServiceKey, big)
	if rec.Code != http.StatusBadRequest {
		t.Fatalf("expected 400, got %d", rec.Code)
	}
	if bl.calls != 0 {
		t.Fatalf("business logic must not run for oversized payloads")
	}
}

func TestInboundEmailWebhook_RoutesToRequestedOrg(t *testing.T) {
	bl := &stubInboundBL{}
	rec := postInbound(t, bl, testServiceKey, validInboundBody)
	if rec.Code != http.StatusOK {
		t.Fatalf("expected 200, got %d: %s", rec.Code, rec.Body.String())
	}
	if bl.calls != 1 || bl.lastOrgID != 7 {
		t.Fatalf("expected one call for org 7, got calls=%d org=%d", bl.calls, bl.lastOrgID)
	}
}

func TestInboundEmailWebhook_DoesNotLeakInternalErrors(t *testing.T) {
	bl := &stubInboundBL{err: errors.New("Error 1146: Table 'freel.lead_interactions' doesn't exist")}
	rec := postInbound(t, bl, testServiceKey, validInboundBody)
	if rec.Code != http.StatusInternalServerError {
		t.Fatalf("expected 500, got %d", rec.Code)
	}
	if strings.Contains(rec.Body.String(), "lead_interactions") {
		t.Fatalf("response leaked internal error detail: %s", rec.Body.String())
	}
}
