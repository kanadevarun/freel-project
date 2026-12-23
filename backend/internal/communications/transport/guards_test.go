package transport_test

import (
	"net/http"
	"net/http/httptest"
	"testing"

	"github.com/freel/backend/internal/communications/transport"
	"github.com/go-chi/chi/v5"
)

// deny records the routes it blocked.
func deny(hits *[]string) func(http.Handler) http.Handler {
	return func(http.Handler) http.Handler {
		return http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
			*hits = append(*hits, r.Method+" "+r.URL.Path)
			w.WriteHeader(http.StatusForbidden)
		})
	}
}

func TestRouteGuards(t *testing.T) {
	var admin, ships, rfqs, quotes []string
	h := transport.NewCommunicationsHandler(&mockService{})
	h.SetRouteGuards(transport.RouteGuards{
		Admin:           deny(&admin),
		ShipmentsWrite:  deny(&ships),
		RFQsWrite:       deny(&rfqs),
		QuotationsWrite: deny(&quotes),
	})
	r := chi.NewRouter()
	r.Route("/c", func(cr chi.Router) { h.RegisterRoutes(cr) })

	blocked := []struct {
		method, path string
		list         *[]string
	}{
		{http.MethodPost, "/c/accounts/1/sync", &admin},
		{http.MethodPut, "/c/settings", &admin},
		{http.MethodGet, "/c/analytics/overview", &admin},
		{http.MethodGet, "/c/qa-results", &admin},
		{http.MethodPost, "/c/shipment-changes/5/approve", &ships},
		{http.MethodPost, "/c/shipment-changes/bulk-approve", &ships},
		{http.MethodPost, "/c/insights/5/create-rfq", &rfqs},
		{http.MethodPost, "/c/rfqs/5/prepare-quotation-draft", &quotes},
	}
	for _, b := range blocked {
		rec := httptest.NewRecorder()
		r.ServeHTTP(rec, httptest.NewRequest(b.method, b.path, nil))
		if rec.Code != http.StatusForbidden {
			t.Errorf("%s %s: want 403 from its guard, got %d", b.method, b.path, rec.Code)
		}
	}
	if len(admin) != 4 || len(ships) != 2 || len(rfqs) != 1 || len(quotes) != 1 {
		t.Errorf("guard hits admin=%v ships=%v rfqs=%v quotes=%v", admin, ships, rfqs, quotes)
	}

	// A user's own mail is not behind these guards.
	rec := httptest.NewRecorder()
	r.ServeHTTP(rec, httptest.NewRequest(http.MethodGet, "/c/accounts", nil))
	if rec.Code == http.StatusForbidden {
		t.Error("GET /accounts must not be blocked by an admin guard")
	}
}
