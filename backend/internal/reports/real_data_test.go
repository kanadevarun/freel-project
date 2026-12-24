package reports

import (
	"context"
	"fmt"
	"os"
	"strings"
	"testing"
	"time"

	_ "github.com/go-sql-driver/mysql"
	"github.com/jmoiron/sqlx"
)

// openReportsDB connects to the local dev database when it is running
// (DB_USER / DB_PASSWORD / DB_NAME, as in backend/.env); otherwise it skips.
func openReportsDB(t *testing.T) *sqlx.DB {
	t.Helper()
	user, pass, name := os.Getenv("DB_USER"), os.Getenv("DB_PASSWORD"), os.Getenv("DB_NAME")
	if user == "" || name == "" {
		t.Skip("DB_USER / DB_NAME not set")
	}
	host := os.Getenv("DB_HOST")
	if host == "" {
		host = "127.0.0.1"
	}
	port := os.Getenv("DB_PORT")
	if port == "" {
		port = "3306"
	}
	db, err := sqlx.Open("mysql", fmt.Sprintf("%s:%s@tcp(%s:%s)/%s?parseTime=true", user, pass, host, port, name))
	if err != nil || db.Ping() != nil {
		t.Skip("MySQL not reachable")
	}
	return db
}

func pctValue(t *testing.T, v interface{}) float64 {
	t.Helper()
	var f float64
	if _, err := fmt.Sscanf(strings.TrimSuffix(fmt.Sprint(v), "%"), "%f", &f); err != nil {
		t.Fatalf("not a percentage: %v", v)
	}
	return f
}

func TestReportsUseRealRecords(t *testing.T) {
	db := openReportsDB(t)
	defer db.Close()
	repo := NewRepository(db)
	ctx := context.Background()
	end := time.Now()
	start := end.AddDate(-1, 0, 0)

	var orgs []int64
	if err := db.Select(&orgs, `SELECT DISTINCT org_id FROM customer_invoices UNION SELECT DISTINCT org_id FROM quotations LIMIT 5`); err != nil {
		t.Fatal(err)
	}
	for _, org := range orgs {
		_, fun, err := repo.GetCommercialFunnelMetrics(ctx, org, start, end)
		if err != nil {
			t.Fatalf("org %d funnel: %v", org, err)
		}
		for _, k := range []string{"lead_conversion_rate", "rfq_conversion_rate", "overall_win_rate"} {
			if p := pctValue(t, fun[k]); p < 0 || p > 100 {
				t.Errorf("org %d %s = %v, must be 0–100%%", org, k, fun[k])
			}
		}

		_, fin, err := repo.GetRevenueFinanceMetrics(ctx, org, start, end)
		if err != nil {
			t.Fatalf("org %d revenue: %v", org, err)
		}
		var owed float64
		if err := db.Get(&owed, `SELECT COALESCE(SUM(balance_due),0) FROM customer_invoices
			WHERE org_id = ? AND status NOT IN ('Draft','Pending Approval','Cancelled')`, org); err != nil {
			t.Fatal(err)
		}
		if got := fin["outstanding_receivables_usd"].(float64); abs(got-owed) > 0.01 {
			t.Errorf("org %d owed = %.2f, invoices say %.2f", org, got, owed)
		}
		buckets := fin["aging_buckets"].(map[string]float64)
		var sum float64
		for _, v := range buckets {
			sum += v
		}
		if abs(sum-fin["outstanding_receivables_usd"].(float64)) > 0.01 {
			t.Errorf("org %d aging buckets (%.2f) don't add up to what is owed (%.2f)", org, sum, fin["outstanding_receivables_usd"])
		}

		_, ops, err := repo.GetOperationalVolumeMetrics(ctx, org, start, end)
		if err != nil {
			t.Fatalf("org %d ops: %v", org, err)
		}
		if ops["on_time_delivery_rate"] != nil {
			t.Errorf("org %d shows an on-time rate (%v) that can't be measured", org, ops["on_time_delivery_rate"])
		}
	}
}

func abs(f float64) float64 {
	if f < 0 {
		return -f
	}
	return f
}
