package quotations_test

import (
	"context"
	"testing"

	"github.com/freel/backend/internal/database"
	"github.com/freel/backend/internal/quotations"
	"github.com/stretchr/testify/assert"
	"github.com/stretchr/testify/require"
)

// Checks the quotations list against MySQL: quotes whose validity ended while
// the customer had them become Expired, every tab filters correctly, the
// summary counts add up, declining works, and another company's quotes never show.
func TestQuotationsList_ExpiryTabsAndIsolation(t *testing.T) {
	db, err := database.Connect("root:@tcp(127.0.0.1:3306)/freel_mysql?parseTime=true&loc=UTC&multiStatements=true")
	require.NoError(t, err)
	ctx := context.Background()

	const orgA, orgB = 7795, 7796
	exec := func(q string, args ...interface{}) {
		_, err := db.ExecContext(ctx, q, args...)
		require.NoError(t, err, q)
	}
	cleanup := func() {
		_, _ = db.ExecContext(ctx, "DELETE FROM quotation_activity WHERE org_id IN (?, ?)", orgA, orgB)
		_, _ = db.ExecContext(ctx, "DELETE FROM quotations WHERE org_id IN (?, ?)", orgA, orgB)
	}
	cleanup()
	t.Cleanup(cleanup)

	exec("INSERT INTO organizations (id, name, created_at, updated_at) VALUES (?, 'Quotes Org A', NOW(), NOW()) ON DUPLICATE KEY UPDATE name=VALUES(name)", orgA)
	exec("INSERT INTO organizations (id, name, created_at, updated_at) VALUES (?, 'Quotes Org B', NOW(), NOW()) ON DUPLICATE KEY UPDATE name=VALUES(name)", orgB)

	add := func(org int, num, status, validUntil, rfqNumber string) int64 {
		var valid interface{}
		if validUntil != "" {
			valid = validUntil
		}
		res, err := db.ExecContext(ctx, `INSERT INTO quotations (org_id, quotation_number, customer_name, rfq_number, status,
				origin, origin_code, destination, destination_code, currency, payment_terms, valid_until, created_at, updated_at)
			VALUES (?, ?, 'Quote Test Customer', ?, ?, 'Nhava Sheva', 'INNSA', 'Hamburg', 'DEHAM', 'USD', 'NET_30', ?, NOW(), NOW())`,
			org, num, rfqNumber, status, valid)
		require.NoError(t, err)
		id, _ := res.LastInsertId()
		return id
	}
	add(orgA, "QL-DRAFT", "DRAFT", "", "")
	add(orgA, "QL-REVIEW", "READY_FOR_REVIEW", "", "")
	add(orgA, "QL-APPROVED", "APPROVED", "", "")
	add(orgA, "QL-CHANGES", "CHANGES_REQUESTED", "", "")
	sentID := add(orgA, "QL-SENT", "SENT", "2099-01-01", "RFQ-QL-77")
	add(orgA, "QL-SENT-TODAY", "SENT", "", "")
	exec("UPDATE quotations SET valid_until = CURDATE() WHERE org_id = ? AND quotation_number = 'QL-SENT-TODAY'", orgA)
	add(orgA, "QL-SENT-OLD", "SENT", "2020-01-01", "")
	add(orgA, "QL-VIEWED-OLD", "VIEWED", "2020-01-01", "")
	add(orgA, "QL-DRAFT-OLD", "DRAFT", "2020-01-01", "") // drafts never auto-expire
	add(orgA, "QL-ACCEPTED", "ACCEPTED", "2020-01-01", "")
	add(orgA, "QL-DECLINED", "DECLINED", "", "")
	add(orgA, "QL-REJECTED", "REJECTED", "", "")
	add(orgA, "QL-CANCELLED", "CANCELLED", "", "")
	add(orgB, "QL-OTHER", "SENT", "2099-01-01", "")

	repo := quotations.NewRepository(db)
	svc := quotations.NewService(repo, nil)

	// The summary runs the expiry sweep first.
	sum, err := svc.GetQuotationSummary(ctx, orgA)
	require.NoError(t, err)
	assert.Equal(t, 13, sum.TotalQuotations)
	assert.Equal(t, 2, sum.DraftCount)
	assert.Equal(t, 1, sum.ReadyForReview)
	assert.Equal(t, 1, sum.ApprovedCount)
	assert.Equal(t, 1, sum.ChangesRequired)
	assert.Equal(t, 2, sum.SentCount, "the quote valid until today is still open")
	assert.Equal(t, 0, sum.ViewedCount)
	assert.Equal(t, 1, sum.AcceptedCount)
	assert.Equal(t, 2, sum.DeclinedCount, "DECLINED and the old REJECTED both count as declined")
	assert.Equal(t, 2, sum.ExpiredCount, "sent and viewed quotes past their validity expire")
	assert.Equal(t, 1, sum.CancelledCount)

	var acts int
	require.NoError(t, db.GetContext(ctx, &acts, "SELECT COUNT(*) FROM quotation_activity WHERE org_id = ? AND activity_type = 'QUOTATION_EXPIRED'", orgA))
	assert.Equal(t, 2, acts, "each expiry is recorded in the quote's activity")

	numbers := func(status, search string) []string {
		res, err := svc.ListQuotations(ctx, &quotations.QuotationListFilters{OrgID: orgA, Status: status, Search: search, Limit: 100})
		require.NoError(t, err)
		out := []string{}
		for _, q := range res.Quotations {
			out = append(out, q.QuotationNumber)
		}
		return out
	}
	assert.Len(t, numbers("ALL", ""), 13)
	assert.ElementsMatch(t, []string{"QL-SENT-OLD", "QL-VIEWED-OLD"}, numbers("EXPIRED", ""))
	assert.ElementsMatch(t, []string{"QL-DECLINED", "QL-REJECTED"}, numbers("DECLINED", ""))
	assert.ElementsMatch(t, []string{"QL-SENT", "QL-SENT-TODAY"}, numbers("SENT", ""))
	assert.ElementsMatch(t, []string{"QL-SENT"}, numbers("ALL", "RFQ-QL-77"), "search finds the RFQ number")
	assert.Len(t, numbers("ALL", "DEHAM"), 13, "search finds port codes")

	// Declining records the reason (this used to fail with a SQL argument error).
	_, err = svc.DeclineQuotation(ctx, orgA, sentID, 0, &quotations.DeclineQuotationRequest{Reason: "Cheaper rate elsewhere"})
	require.NoError(t, err)
	var reason string
	require.NoError(t, db.GetContext(ctx, &reason, "SELECT COALESCE(declined_reason, '') FROM quotations WHERE id = ?", sentID))
	assert.Equal(t, "Cheaper rate elsewhere", reason)

	// Company B sees only its own quote.
	other, err := svc.ListQuotations(ctx, &quotations.QuotationListFilters{OrgID: orgB, Limit: 100})
	require.NoError(t, err)
	require.Len(t, other.Quotations, 1)
	assert.Equal(t, "QL-OTHER", other.Quotations[0].QuotationNumber)
}
