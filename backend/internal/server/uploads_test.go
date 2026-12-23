package server

import (
	"context"
	"net/http"
	"net/http/httptest"
	"os"
	"path/filepath"
	"testing"

	"github.com/freel/backend/internal/middleware"
)

func TestCleanUploadPath(t *testing.T) {
	cases := map[string]string{
		"/orgs/2/docs/a.pdf": "orgs/2/docs/a.pdf",
		"/":                  "",
		"/orgs/2/docs/":      "",
		"/../etc/passwd":     "",
		"/a/../../x":         "",
		"/a\\b.pdf":          "",
	}
	for in, want := range cases {
		if got := cleanUploadPath(in); got != want {
			t.Errorf("cleanUploadPath(%q) = %q, want %q", in, got, want)
		}
	}
}

func TestOrgOwnsUploadByFolder(t *testing.T) {
	ctx := context.Background()
	if !orgOwnsUpload(ctx, nil, 2, "orgs/2/docs/a.pdf") {
		t.Error("company 2 should own its own folder")
	}
	if orgOwnsUpload(ctx, nil, 1, "orgs/2/docs/a.pdf") {
		t.Error("company 1 must not read company 2's files")
	}
	if orgOwnsUpload(ctx, nil, 2, "orgs/x/a.pdf") || orgOwnsUpload(ctx, nil, 0, "orgs/0/a.pdf") {
		t.Error("bad folders must not match")
	}
}

func TestUploadsHandler(t *testing.T) {
	dir := t.TempDir()
	must := func(err error) {
		if err != nil {
			t.Fatal(err)
		}
	}
	must(os.MkdirAll(filepath.Join(dir, "orgs", "2", "docs"), 0o755))
	must(os.WriteFile(filepath.Join(dir, "orgs", "2", "docs", "bl.pdf"), []byte("%PDF"), 0o644))
	must(os.WriteFile(filepath.Join(dir, "org_2_logo_1_logo.png"), []byte("png"), 0o644))

	// Fake sign-in: the X-Test-Org header stands in for a verified token.
	auth := func(next http.Handler) http.Handler {
		return http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
			var org int64
			switch r.Header.Get("X-Test-Org") {
			case "1":
				org = 1
			case "2":
				org = 2
			default:
				http.Error(w, "unauthorized", http.StatusUnauthorized)
				return
			}
			ctx := context.WithValue(r.Context(), middleware.UserContextKey, middleware.UserContext{OrgID: org})
			next.ServeHTTP(w, r.WithContext(ctx))
		})
	}
	h := http.StripPrefix("/uploads", uploadsHandler(dir, nil, auth))
	get := func(path, org string) int {
		req := httptest.NewRequest(http.MethodGet, path, nil)
		if org != "" {
			req.Header.Set("X-Test-Org", org)
		}
		rec := httptest.NewRecorder()
		h.ServeHTTP(rec, req)
		return rec.Code
	}
	checks := []struct {
		path, org string
		want      int
	}{
		{"/uploads/orgs/2/docs/bl.pdf", "", http.StatusUnauthorized}, // not signed in
		{"/uploads/orgs/2/docs/bl.pdf", "1", http.StatusNotFound},     // other company
		{"/uploads/orgs/2/docs/bl.pdf", "2", http.StatusOK},           // owner
		{"/uploads/orgs/2/docs/", "2", http.StatusNotFound},           // no folder listing
		{"/uploads/", "", http.StatusNotFound},                         // no folder listing
		{"/uploads/org_2_logo_1_logo.png", "", http.StatusOK},          // logos stay public
	}
	for _, c := range checks {
		if got := get(c.path, c.org); got != c.want {
			t.Errorf("GET %s as org %q = %d, want %d", c.path, c.org, got, c.want)
		}
	}
}
