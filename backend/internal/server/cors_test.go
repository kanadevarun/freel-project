package server

import (
	"net/http"
	"net/http/httptest"
	"testing"

	"github.com/freel/backend/internal/config"
	"github.com/go-chi/cors"
)

func corsPreflight(t *testing.T, cfg *config.Config, origin string) string {
	t.Helper()
	h := cors.Handler(cors.Options{
		AllowedOrigins:   corsAllowedOrigins(cfg),
		AllowedMethods:   []string{"GET", "POST"},
		AllowedHeaders:   []string{"Authorization", "Content-Type"},
		AllowCredentials: true,
	})(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {}))

	req := httptest.NewRequest(http.MethodOptions, "/api/v1/leads", nil)
	req.Header.Set("Origin", origin)
	req.Header.Set("Access-Control-Request-Method", "POST")
	rec := httptest.NewRecorder()
	h.ServeHTTP(rec, req)
	return rec.Header().Get("Access-Control-Allow-Origin")
}

func prodConfig() *config.Config {
	return &config.Config{
		AppEnv:          "production",
		FrontendURL:     "https://app.logisticshq.in",
		FrontendProdURL: "https://app.logisticshq.in",
		SportalURL:      "https://sportal.logisticshq.in",
		SportalProdURL:  "https://sportal.logisticshq.in",
	}
}

func TestCORS_RejectsUnknownOrigin(t *testing.T) {
	t.Setenv("CORS_ALLOWED_ORIGINS", "")
	if got := corsPreflight(t, prodConfig(), "https://evil.example.com"); got != "" {
		t.Fatalf("unknown origin must not be allowed, got Access-Control-Allow-Origin=%q", got)
	}
}

func TestCORS_AllowsProductionFrontends(t *testing.T) {
	t.Setenv("CORS_ALLOWED_ORIGINS", "")
	for _, origin := range []string{"https://app.logisticshq.in", "https://sportal.logisticshq.in"} {
		if got := corsPreflight(t, prodConfig(), origin); got != origin {
			t.Fatalf("expected %s to be allowed, got %q", origin, got)
		}
	}
}

func TestCORS_LocalhostOnlyInDevelopment(t *testing.T) {
	t.Setenv("CORS_ALLOWED_ORIGINS", "")
	if got := corsPreflight(t, prodConfig(), "http://localhost:5174"); got != "" {
		t.Fatalf("localhost must not be allowed in production, got %q", got)
	}
	dev := prodConfig()
	dev.AppEnv = "development"
	if got := corsPreflight(t, dev, "http://localhost:5174"); got != "http://localhost:5174" {
		t.Fatalf("localhost should be allowed in development, got %q", got)
	}
}

func TestCORS_ExtraOriginsFromEnv(t *testing.T) {
	t.Setenv("CORS_ALLOWED_ORIGINS", " https://staging.logisticshq.in/ , *, ")
	cfg := prodConfig()
	if got := corsPreflight(t, cfg, "https://staging.logisticshq.in"); got != "https://staging.logisticshq.in" {
		t.Fatalf("env-configured origin should be allowed, got %q", got)
	}
	if got := corsPreflight(t, cfg, "https://evil.example.com"); got != "" {
		t.Fatalf("wildcard entry must be ignored, got %q", got)
	}
}
