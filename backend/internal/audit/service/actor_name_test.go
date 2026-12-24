package service_test

import (
	"context"
	"fmt"
	"os"
	"testing"

	"github.com/freel/backend/internal/audit/domain"
	"github.com/freel/backend/internal/audit/repository"
	"github.com/freel/backend/internal/audit/service"
	_ "github.com/go-sql-driver/mysql"
	"github.com/jmoiron/sqlx"
)

// Audit entries used to be saved as "User": the name lookup read a users.role
// column that does not exist. They now carry the person's name and their role
// in that company.
func TestRecordUsesRealActorName(t *testing.T) {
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
	defer db.Close()

	var u struct {
		UserID int64  `db:"user_id"`
		OrgID  int64  `db:"org_id"`
		Name   string `db:"name"`
		Role   string `db:"role"`
	}
	err = db.Get(&u, `SELECT m.user_id, m.org_id, TRIM(CONCAT(COALESCE(us.first_name,''),' ',COALESCE(us.last_name,''))) AS name, r.name AS role
		FROM org_members m JOIN users us ON us.id = m.user_id JOIN roles r ON r.id = m.role_id
		WHERE TRIM(CONCAT(COALESCE(us.first_name,''),' ',COALESCE(us.last_name,''))) <> '' LIMIT 1`)
	if err != nil {
		t.Skip("no member with a name to test with")
	}

	svc := service.NewService(repository.NewMySQLRepository(db), db)
	logEntry, err := svc.Record(context.Background(), domain.CreateAuditLogParams{
		OrgID: u.OrgID, ActorID: &u.UserID, Action: "UPDATE", Module: "SETTINGS",
		ResourceType: "TEST", ResourceID: "actor-name-test", Description: "actor name test",
	})
	if err != nil {
		t.Fatalf("record: %v", err)
	}
	defer db.Exec(`DELETE FROM audit_logs WHERE resource_type = 'TEST' AND resource_id = 'actor-name-test'`)

	if logEntry.ActorName != u.Name {
		t.Fatalf("actor name = %q, want %q", logEntry.ActorName, u.Name)
	}
	if logEntry.ActorRole != u.Role {
		t.Fatalf("actor role = %q, want %q", logEntry.ActorRole, u.Role)
	}
}
