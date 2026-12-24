package sync

import (
	"net/http"
	"net/http/httptest"
	"strings"
	"testing"
)

// The Gmail push address used to accept anyone's request.
func TestGmailWebhookNeedsToken(t *testing.T) {
	h := &WebhookHandler{}
	body := `{"message":{"data":""}}`
	call := func(url string) int {
		rec := httptest.NewRecorder()
		h.HandleGmailWebhook(rec, httptest.NewRequest(http.MethodPost, url, strings.NewReader(body)))
		return rec.Code
	}

	t.Setenv("APP_ENV", "production")
	t.Setenv("GMAIL_WEBHOOK_TOKEN", "")
	if got := call("/api/v1/communications/webhooks/gmail"); got != http.StatusUnauthorized {
		t.Fatalf("production without a token set must refuse, got %d", got)
	}

	t.Setenv("GMAIL_WEBHOOK_TOKEN", "s3cret")
	if got := call("/api/v1/communications/webhooks/gmail?token=wrong"); got != http.StatusUnauthorized {
		t.Fatalf("wrong token must be refused, got %d", got)
	}
	if got := call("/api/v1/communications/webhooks/gmail?token=s3cret"); got != http.StatusOK {
		t.Fatalf("right token must be accepted, got %d", got)
	}

	t.Setenv("APP_ENV", "development")
	t.Setenv("GMAIL_WEBHOOK_TOKEN", "")
	if got := call("/api/v1/communications/webhooks/gmail"); got != http.StatusOK {
		t.Fatalf("development without a token set should accept, got %d", got)
	}
}
