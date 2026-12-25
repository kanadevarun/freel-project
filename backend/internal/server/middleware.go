package server

import (
	"net/http"
	"os"
	"strings"

	"github.com/freel/backend/internal/config"

	internalmiddleware "github.com/freel/backend/internal/middleware"
	"github.com/go-chi/chi/v5/middleware"
	"github.com/go-chi/cors"
)

func (s *Server) setupMiddleware() {
	// 1. Trace requests end-to-end by generating/propagating correlation IDs immediately.
	s.router.Use(internalmiddleware.TraceMiddleware)

	s.router.Use(middleware.Logger)
	s.router.Use(middleware.Recoverer)

	// 2. Production Security Headers
	s.router.Use(func(next http.Handler) http.Handler {
		return http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
			w.Header().Set("X-Content-Type-Options", "nosniff")
			w.Header().Set("X-Frame-Options", "DENY")
			w.Header().Set("Referrer-Policy", "strict-origin-when-cross-origin")
			w.Header().Set("X-XSS-Protection", "1; mode=block")
			if r.TLS != nil || r.Header.Get("X-Forwarded-Proto") == "https" {
				w.Header().Set("Strict-Transport-Security", "max-age=31536000; includeSubDomains")
			}
			next.ServeHTTP(w, r)
		})
	})

	// Air-first release: shipping-line endpoints answer 404 unless FEATURE_OCEAN_CARRIERS=true.
	if !s.cfg.OceanCarriersEnabled {
		s.router.Use(oceanCarriersOff)
	}

	// CORS: only explicitly allow-listed origins may make credentialed cross-origin calls.
	s.router.Use(cors.Handler(cors.Options{
		AllowedOrigins:   corsAllowedOrigins(s.cfg),
		AllowedMethods:   []string{"GET", "POST", "PUT", "PATCH", "DELETE", "OPTIONS"},
		AllowedHeaders:   []string{"Accept", "Authorization", "Content-Type", "X-CSRF-Token", "X-Correlation-ID", "X-Test-Org-ID", "Idempotency-Key"},
		ExposedHeaders:   []string{"Link", "X-Correlation-ID"},
		AllowCredentials: true,
		MaxAge:           300,
	}))
}

// corsAllowedOrigins builds the CORS allow-list from configuration.
// Production hosts and the configured frontend URLs are always allowed; local Vite
// dev servers are allowed only in development/test. Extra origins can be supplied
// as a comma-separated list in CORS_ALLOWED_ORIGINS.
func corsAllowedOrigins(cfg *config.Config) []string {
	candidates := []string{
		"https://app.logisticshq.in",
		"https://sportal.logisticshq.in",
	}
	if cfg != nil {
		candidates = append(candidates, cfg.FrontendURL, cfg.FrontendProdURL, cfg.SportalURL, cfg.SportalProdURL)
		if cfg.IsDevelopmentOrTest() {
			candidates = append(candidates,
				"http://127.0.0.1:5173",
				"http://localhost:5173",
				"http://127.0.0.1:5174",
				"http://localhost:5174",
			)
		}
	}
	candidates = append(candidates, strings.Split(os.Getenv("CORS_ALLOWED_ORIGINS"), ",")...)

	seen := make(map[string]bool, len(candidates))
	origins := make([]string, 0, len(candidates))
	for _, o := range candidates {
		o = strings.TrimRight(strings.TrimSpace(o), "/")
		if o == "" || o == "*" || seen[o] {
			continue
		}
		seen[o] = true
		origins = append(origins, o)
	}
	return origins
}

// oceanCarrierPaths are the shipping-line (MSC, Maersk, ONE, Hapag-Lloyd) endpoints.
// shortcut: every carrier-integration endpoint is ocean today; when airline adapters land, gate by the provider's mode instead.
var oceanCarrierPaths = []string{"/api/carriers", "/api/v1/carriers/", "/api/v1/carrier-integrations", "/api/v1/carrier-providers"}

func oceanCarriersOff(next http.Handler) http.Handler {
	return http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		for _, p := range oceanCarrierPaths {
			if strings.HasPrefix(r.URL.Path, p) {
				w.Header().Set("Content-Type", "application/json")
				w.WriteHeader(http.StatusNotFound)
				_, _ = w.Write([]byte(`{"success":false,"message":"Shipping-line connections are not part of this release","code":"FEATURE_DISABLED"}`))
				return
			}
		}
		next.ServeHTTP(w, r)
	})
}
