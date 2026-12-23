package server

import (
	"context"
	"net/http"
	"os"
	"path"
	"path/filepath"
	"regexp"
	"strconv"
	"strings"

	"github.com/jmoiron/sqlx"

	"github.com/freel/backend/internal/middleware"
)

// Company logos are shown in <img> tags and emails, so they stay public.
var publicLogoName = regexp.MustCompile(`^org_\d+_logo_[^/]+$`)

// fileOwnerQueries find which company a stored file belongs to. Each returns a
// row when the file is recorded for the given company. The stored value may be
// the full relative path or only the file name.
var fileOwnerQueries = []string{
	`SELECT 1 FROM shipment_documents WHERE org_id = ? AND (s3_key IN (?, ?) OR file_name IN (?, ?) OR file_path LIKE ? OR file_url LIKE ?) LIMIT 1`,
	`SELECT 1 FROM contract_documents WHERE org_id = ? AND (s3_key IN (?, ?) OR file_name IN (?, ?)) LIMIT 1`,
	`SELECT 1 FROM customer_invoice_documents WHERE org_id = ? AND s3_key IN (?, ?) LIMIT 1`,
	`SELECT 1 FROM rfq_documents WHERE org_id = ? AND (file_name IN (?, ?) OR file_url LIKE ?) LIMIT 1`,
	`SELECT 1 FROM quotation_documents WHERE org_id = ? AND (file_name IN (?, ?) OR file_path LIKE ?) LIMIT 1`,
}

// cleanUploadPath returns the file's path inside the uploads folder, or "" when
// the request is not for a single plain file name (folders, traversal).
func cleanUploadPath(p string) string {
	p = strings.TrimPrefix(p, "/")
	if p == "" || strings.HasSuffix(p, "/") || strings.Contains(p, "\\") {
		return ""
	}
	cleaned := path.Clean(p)
	if cleaned == "." || cleaned == ".." || strings.HasPrefix(cleaned, "../") || strings.Contains(cleaned, "/../") {
		return ""
	}
	return cleaned
}

// orgOwnsUpload reports whether a file in the uploads folder belongs to orgID.
// Files under orgs/<id>/ belong to that company; older files are matched
// against the document records each module keeps.
func orgOwnsUpload(ctx context.Context, db *sqlx.DB, orgID int64, rel string) bool {
	if orgID <= 0 {
		return false
	}
	if strings.HasPrefix(rel, "orgs/") {
		parts := strings.SplitN(rel, "/", 3)
		id, err := strconv.ParseInt(parts[1], 10, 64)
		return err == nil && len(parts) == 3 && id == orgID
	}
	if db == nil {
		return false
	}
	base := path.Base(rel)
	like := "%/" + rel
	for i, q := range fileOwnerQueries {
		var args []interface{}
		switch i {
		case 0:
			args = []interface{}{orgID, rel, base, rel, base, like, like}
		case 1:
			args = []interface{}{orgID, rel, base, rel, base}
		case 2:
			args = []interface{}{orgID, rel, base}
		default:
			args = []interface{}{orgID, rel, base, like}
		}
		var one int
		if err := db.GetContext(ctx, &one, q, args...); err == nil && one == 1 {
			return true
		}
	}
	return false
}

// uploadsHandler serves stored files only to a signed-in user of the company
// that owns them. Folder listings are never served; company logos are public.
func uploadsHandler(dir string, db *sqlx.DB, auth func(http.Handler) http.Handler) http.Handler {
	serve := func(w http.ResponseWriter, r *http.Request, rel string) {
		full := filepath.Join(dir, filepath.FromSlash(rel))
		info, err := os.Stat(full)
		if err != nil || !info.Mode().IsRegular() {
			http.NotFound(w, r)
			return
		}
		w.Header().Set("X-Content-Type-Options", "nosniff")
		http.ServeFile(w, r, full)
	}

	protected := auth(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		rel := cleanUploadPath(r.URL.Path)
		user, ok := middleware.GetUserContext(r.Context())
		if rel == "" || !ok || !orgOwnsUpload(r.Context(), db, user.OrgID, rel) {
			http.NotFound(w, r)
			return
		}
		w.Header().Set("Cache-Control", "private, no-store")
		serve(w, r, rel)
	}))

	return http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		if r.Method != http.MethodGet && r.Method != http.MethodHead && r.Method != http.MethodOptions {
			http.Error(w, "method not allowed", http.StatusMethodNotAllowed)
			return
		}
		rel := cleanUploadPath(r.URL.Path)
		if rel == "" {
			http.NotFound(w, r)
			return
		}
		if !strings.Contains(rel, "/") && publicLogoName.MatchString(rel) {
			serve(w, r, rel)
			return
		}
		protected.ServeHTTP(w, r)
	})
}
