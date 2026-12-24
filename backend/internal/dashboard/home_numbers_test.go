package dashboard_test

import (
	"context"
	"fmt"
	"math"
	"os"
	"testing"
	"time"

	"github.com/freel/backend/internal/dashboard"
	"github.com/freel/backend/internal/invoices"
	_ "github.com/go-sql-driver/mysql"
	"github.com/jmoiron/sqlx"
)

func openTestDB(t *testing.T) *sqlx.DB {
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

// The Home page's invoice figures must match the Invoices page: an invoice
// awaiting approval is not owed yet, and an unpaid one past its due date is
// overdue whatever status was saved.
func TestHomeInvoiceFiguresFollowInvoiceRule(t *testing.T) {
	db := openTestDB(t)
	defer db.Close()
	ctx := context.Background()

	var orgIDs []int64
	if err := db.Select(&orgIDs, `SELECT DISTINCT org_id FROM customer_invoices`); err != nil || len(orgIDs) == 0 {
		t.Skip("no invoices to check")
	}
	bl := dashboard.NewBusinessLogic(dashboard.NewDataLayer(db))
	for _, org := range orgIDs {
		var rows []invoices.Invoice
		if err := db.Select(&rows, `SELECT id, status, total_amount, paid_amount, balance_due, COALESCE(due_date, CAST('9999-12-31' AS DATE)) AS due_date FROM customer_invoices WHERE org_id = ?`, org); err != nil {
			t.Fatalf("org %d: %v", org, err)
		}
		var owedN, overdueN int
		var owed, overdue float64
		for i := range rows {
			switch invoices.EffectiveStatus(&rows[i], time.Now()) {
			case "Overdue":
				overdueN++
				overdue += rows[i].BalanceDue
				fallthrough
			case "Issued", "Partially Paid":
				owedN++
				owed += rows[i].BalanceDue
			}
		}
		resp, err := bl.GetMissionControl(ctx, org, "", "", "")
		if err != nil {
			t.Fatalf("org %d: %v", org, err)
		}
		if resp.Stats.OutstandingInvoices != owedN || math.Abs(resp.Stats.OutstandingAmount-owed) > 0.01 {
			t.Errorf("org %d outstanding: got %d / %.2f, want %d / %.2f", org, resp.Stats.OutstandingInvoices, resp.Stats.OutstandingAmount, owedN, owed)
		}
		if resp.Stats.OverdueInvoices != overdueN || math.Abs(resp.Stats.OverdueAmount-overdue) > 0.01 {
			t.Errorf("org %d overdue: got %d / %.2f, want %d / %.2f", org, resp.Stats.OverdueInvoices, resp.Stats.OverdueAmount, overdueN, overdue)
		}
	}
}

// Conversion is the share of records that reached the next stage, so it can
// never be more than 100% and is 0 when nothing moved on.
func TestHomePipelineConversionUsesLinks(t *testing.T) {
	db := openTestDB(t)
	defer db.Close()
	ctx := context.Background()

	var org int64
	if err := db.Get(&org, `SELECT org_id FROM rfqs GROUP BY org_id ORDER BY COUNT(*) DESC LIMIT 1`); err != nil {
		t.Skip("no RFQs to check")
	}
	var leadsWithRFQ, leads, rfqsWithQuote, rfqs int
	db.Get(&leadsWithRFQ, `SELECT COUNT(*) FROM leads l WHERE l.org_id = ? AND EXISTS (SELECT 1 FROM rfqs r WHERE r.org_id = l.org_id AND r.lead_id = l.id)`, org)
	db.Get(&leads, `SELECT COUNT(*) FROM leads WHERE org_id = ?`, org)
	db.Get(&rfqsWithQuote, `SELECT COUNT(DISTINCT r.id) FROM rfqs r JOIN quotations q ON q.rfq_id = r.id AND q.org_id = r.org_id WHERE r.org_id = ?`, org)
	db.Get(&rfqs, `SELECT COUNT(*) FROM rfqs WHERE org_id = ?`, org)

	resp, err := dashboard.NewBusinessLogic(dashboard.NewDataLayer(db)).GetMissionControl(ctx, org, "", "", "")
	if err != nil {
		t.Fatal(err)
	}
	pct := func(a, b int) float64 {
		if b == 0 {
			return 0
		}
		return math.Round(float64(a)/float64(b)*1000) / 10
	}
	p := resp.Pipeline
	if p.LeadsToRFQsConv != pct(leadsWithRFQ, leads) {
		t.Errorf("leads→RFQs: got %.1f, want %.1f", p.LeadsToRFQsConv, pct(leadsWithRFQ, leads))
	}
	if p.RFQsToQuotesConv != pct(rfqsWithQuote, rfqs) {
		t.Errorf("RFQs→quotes: got %.1f, want %.1f", p.RFQsToQuotesConv, pct(rfqsWithQuote, rfqs))
	}
	for name, v := range map[string]float64{"leads": p.LeadsToRFQsConv, "rfqs": p.RFQsToQuotesConv, "quotes": p.QuotesToBookingsConv, "bookings": p.BookingsToShipmentsConv} {
		if v < 0 || v > 100 {
			t.Errorf("%s conversion out of range: %.1f", name, v)
		}
	}
}
