package airrates

import (
	"bytes"
	"context"
	"encoding/json"
	"fmt"
	"net/http"
	"net/http/httptest"
	"os"
	"testing"
	"time"

	"github.com/freel/backend/internal/middleware"
	"github.com/go-chi/chi/v5"
	_ "github.com/go-sql-driver/mysql"
	"github.com/jmoiron/sqlx"
)

const testAirline = "TEST DATA Isolation Air"

func openDB(t *testing.T) *sqlx.DB {
	t.Helper()
	user, pass, name := os.Getenv("DB_USER"), os.Getenv("DB_PASSWORD"), os.Getenv("DB_NAME")
	if user == "" || name == "" {
		t.Skip("DB_USER / DB_NAME not set")
	}
	host, port := os.Getenv("DB_HOST"), os.Getenv("DB_PORT")
	if host == "" {
		host = "127.0.0.1"
	}
	if port == "" {
		port = "3306"
	}
	db, err := sqlx.Open("mysql", fmt.Sprintf("%s:%s@tcp(%s:%s)/%s?parseTime=true", user, pass, host, port, name))
	if err != nil || db.Ping() != nil {
		t.Skip("MySQL not reachable")
	}
	cleanup := func() { db.Exec(`DELETE FROM air_rate_cards WHERE airline_name = ?`, testAirline) }
	cleanup()
	t.Cleanup(func() { cleanup(); db.Close() })
	return db
}

// call sends one request as a signed-in user of the given company.
func call(t *testing.T, db *sqlx.DB, org int64, method, path string, body interface{}) (int, map[string]interface{}) {
	t.Helper()
	r := chi.NewRouter()
	NewHandler(db).Routes(r)
	var buf bytes.Buffer
	if body != nil {
		json.NewEncoder(&buf).Encode(body)
	}
	req := httptest.NewRequest(method, path, &buf)
	req = req.WithContext(context.WithValue(req.Context(), middleware.UserContextKey, middleware.UserContext{UserID: 1, OrgID: org}))
	rec := httptest.NewRecorder()
	r.ServeHTTP(rec, req)
	out := map[string]interface{}{}
	json.Unmarshal(rec.Body.Bytes(), &out)
	return rec.Code, out
}

func card(origin string) map[string]interface{} {
	today := time.Now()
	return map[string]interface{}{
		"airline_code": "ZZ", "airline_name": testAirline, "origin_airport": origin, "destination_airport": "DXB",
		"currency": "USD", "min_charge": 75, "rate_normal": 2.5, "rate_100": 1.9, "fuel_per_kg": 0.6, "security_per_kg": 0.15,
		"valid_from": today.AddDate(0, 0, -1).Format("2006-01-02"), "valid_to": today.AddDate(0, 1, 0).Format("2006-01-02"),
	}
}

func listHas(t *testing.T, db *sqlx.DB, org int64, id float64) bool {
	_, out := call(t, db, org, "GET", "/?status=all", nil)
	rows, _ := out["data"].([]interface{})
	for _, r := range rows {
		if m, ok := r.(map[string]interface{}); ok && m["id"] == id {
			return true
		}
	}
	return false
}

// One company's rate cards are never visible to, or deletable by, another company.
func TestRateCardsStayInTheirCompany(t *testing.T) {
	db := openDB(t)
	code, out := call(t, db, 1, "POST", "/", card("BOM"))
	if code != http.StatusCreated {
		t.Fatalf("create: %d %v", code, out)
	}
	id := out["data"].(map[string]interface{})["id"].(float64)

	if !listHas(t, db, 1, id) {
		t.Fatal("company 1 cannot see its own rate card")
	}
	if listHas(t, db, 2, id) {
		t.Fatal("company 2 can see company 1's rate card")
	}
	if code, _ := call(t, db, 2, "DELETE", fmt.Sprintf("/%d", int64(id)), nil); code != http.StatusNotFound {
		t.Fatalf("company 2 deleting company 1's card: got %d, want 404", code)
	}
	if code, _ := call(t, db, 1, "DELETE", fmt.Sprintf("/%d", int64(id)), nil); code != http.StatusOK {
		t.Fatalf("company 1 deleting its own card: got %d", code)
	}
	if listHas(t, db, 1, id) {
		t.Fatal("deleted card is still listed")
	}
}

// A rate sheet with one bad row saves nothing and names the row.
func TestImportIsAllOrNothing(t *testing.T) {
	db := openDB(t)
	bad := card("DXB") // same origin and destination
	code, out := call(t, db, 1, "POST", "/import", map[string]interface{}{"cards": []interface{}{card("BOM"), bad}})
	if code != http.StatusBadRequest {
		t.Fatalf("import with a bad row: got %d, want 400", code)
	}
	probs, _ := out["problems"].([]interface{})
	if len(probs) != 1 || probs[0].(map[string]interface{})["row"].(float64) != 2 {
		t.Fatalf("problems = %v, want one problem on row 2", out["problems"])
	}
	var n int
	db.Get(&n, `SELECT COUNT(*) FROM air_rate_cards WHERE airline_name = ?`, testAirline)
	if n != 0 {
		t.Fatalf("%d rows saved from a sheet that had a bad row", n)
	}
	if code, out := call(t, db, 1, "POST", "/import", map[string]interface{}{"cards": []interface{}{card("BOM"), card("DEL")}}); code != http.StatusCreated {
		t.Fatalf("good import: %d %v", code, out)
	}
	db.Get(&n, `SELECT COUNT(*) FROM air_rate_cards WHERE airline_name = ? AND org_id = 1`, testAirline)
	if n != 2 {
		t.Fatalf("good import saved %d rows, want 2", n)
	}
}

// Requests without a signed-in company are refused.
func TestRateCardsNeedACompany(t *testing.T) {
	db := openDB(t)
	if code, _ := call(t, db, 0, "GET", "/", nil); code != http.StatusUnauthorized {
		t.Fatalf("no company: got %d, want 401", code)
	}
}
