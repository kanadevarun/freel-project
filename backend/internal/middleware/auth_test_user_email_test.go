package middleware_test

import (
	"database/sql"
	"net/http"
	"net/http/httptest"
	"testing"

	"github.com/DATA-DOG/go-sqlmock"
	"github.com/jmoiron/sqlx"

	"github.com/freel/backend/internal/middleware"
)

func callAs(t *testing.T, guard *middleware.AuthMiddleware, email string) (int, middleware.UserContext) {
	t.Helper()
	var got middleware.UserContext
	executed := false
	req := httptest.NewRequest(http.MethodGet, "/api/v1/protected", nil)
	req.Header.Set("Authorization", "Bearer test-token")
	req.Header.Set("X-Test-User-Email", email)
	rr := httptest.NewRecorder()
	guard.RequireAuth(mockProtectedHandler(&got, &executed)).ServeHTTP(rr, req)
	return rr.Code, got
}

func TestAuthMiddleware_TestUserEmail(t *testing.T) {
	db, mock, err := sqlmock.New()
	if err != nil {
		t.Fatal(err)
	}
	defer db.Close()
	sx := sqlx.NewDb(db, "mysql")

	t.Run("development acts as the real member", func(t *testing.T) {
		guard := middleware.NewAuthMiddleware("", "", sx, middleware.WithEnvironment("development"))
		mock.ExpectQuery("FROM users u").WithArgs("riya@example.com").
			WillReturnRows(sqlmock.NewRows([]string{"user_id", "org_id", "role"}).AddRow(42, 7, "SALES"))
		code, ctx := callAs(t, guard, "riya@example.com")
		if code != http.StatusOK || ctx.UserID != 42 || ctx.OrgID != 7 || ctx.Role != "SALES" {
			t.Fatalf("got %d %+v, want 200 as user 42 / org 7 / SALES", code, ctx)
		}
	})

	t.Run("development refuses an email that is not an active member", func(t *testing.T) {
		guard := middleware.NewAuthMiddleware("", "", sx, middleware.WithEnvironment("development"))
		mock.ExpectQuery("FROM users u").WithArgs("nobody@example.com").WillReturnError(sql.ErrNoRows)
		if code, _ := callAs(t, guard, "nobody@example.com"); code != http.StatusUnauthorized {
			t.Fatalf("got %d, want 401", code)
		}
	})

	t.Run("production ignores the header and rejects the test token", func(t *testing.T) {
		guard := middleware.NewAuthMiddleware("", "", sx, middleware.WithEnvironment("production"))
		if code, ctx := callAs(t, guard, "riya@example.com"); code != http.StatusUnauthorized || ctx.UserID != 0 {
			t.Fatalf("got %d %+v, want 401 with no user", code, ctx)
		}
	})

	if err := mock.ExpectationsWereMet(); err != nil {
		t.Fatal(err)
	}
}
