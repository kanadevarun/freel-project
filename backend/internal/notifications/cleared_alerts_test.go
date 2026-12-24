package notifications_test

import (
	"context"
	"fmt"
	"os"
	"testing"

	"github.com/freel/backend/internal/notifications"
	_ "github.com/go-sql-driver/mysql"
	"github.com/jmoiron/sqlx"
)

func openNotifDB(t *testing.T) *sqlx.DB {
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
	return db
}

// An alert whose record is fine again (the invoice was paid, the approval
// decided) is resolved by the next check instead of staying active forever.
func TestEvaluateResolvesClearedAlerts(t *testing.T) {
	db := openNotifDB(t)
	defer db.Close()
	ctx := context.Background()
	const org = int64(2)
	const marker = "e2e-cleared-alert-test"

	_, _ = db.Exec(`DELETE FROM notifications WHERE org_id = ? AND correlation_id = ?`, org, marker)
	defer db.Exec(`DELETE FROM notifications WHERE org_id = ? AND correlation_id = ?`, org, marker)

	for _, row := range [][3]string{
		{notifications.ModuleInvoices, notifications.TypeOverdueInvoiceRisk, "999999901"},
		{notifications.ModuleApprovals, notifications.TypePendingApproval, "999999902"},
	} {
		_, err := db.Exec(`INSERT INTO notifications (org_id, source_module, source_record_type, source_record_id, notification_type,
			title, message, severity, priority, status, delivery_status, action_required, dedup_hash, correlation_id, created_at, updated_at)
			VALUES (?, ?, 'TEST', ?, ?, 'test', 'test', 'HIGH', 'HIGH', 'ACTIVE', 'DELIVERED', 1, ?, ?, NOW(), NOW())`,
			org, row[0], row[2], row[1], marker+row[2], marker)
		if err != nil {
			t.Fatalf("insert: %v", err)
		}
	}

	engine := notifications.NewEngine(db, notifications.NewRepository(db))
	if _, err := engine.Evaluate(ctx, org); err != nil {
		t.Fatalf("evaluate: %v", err)
	}

	var active int
	if err := db.Get(&active, `SELECT COUNT(*) FROM notifications WHERE org_id = ? AND correlation_id = ? AND status = 'ACTIVE'`, org, marker); err != nil {
		t.Fatal(err)
	}
	if active != 0 {
		t.Fatalf("alerts for records that no longer exist should be resolved, %d still active", active)
	}

	// Every invoice alert still active must belong to an invoice that is overdue now.
	var wrong int
	if err := db.Get(&wrong, `SELECT COUNT(*) FROM notifications n
		JOIN customer_invoices ci ON ci.org_id = n.org_id AND ci.id = CAST(n.source_record_id AS UNSIGNED)
		WHERE n.org_id = ? AND n.notification_type = 'OVERDUE_INVOICE_RISK' AND n.status = 'ACTIVE'
		AND ci.status IN ('Draft', 'Pending Approval', 'Cancelled')`, org); err != nil {
		t.Fatal(err)
	}
	if wrong != 0 {
		t.Fatalf("%d overdue alerts point at invoices that are not issued", wrong)
	}
}
