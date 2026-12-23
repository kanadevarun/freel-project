package rfq_test

import (
	"context"
	"testing"

	"github.com/freel/backend/internal/database"
	"github.com/freel/backend/internal/rfq"
	"github.com/freel/backend/internal/rfq/spec"
	"github.com/stretchr/testify/assert"
	"github.com/stretchr/testify/require"
)

// Checks the RFQ list against MySQL: stage tabs, search, Incoterm filter,
// tab counts, cargo totals, and that a customer from another company is never shown.
func TestListRFQs_FiltersCountsAndIsolation(t *testing.T) {
	db, err := database.Connect("root:@tcp(127.0.0.1:3306)/freel_mysql?parseTime=true&loc=UTC&multiStatements=true")
	require.NoError(t, err)
	ctx := context.Background()

	const orgA, orgB = 7791, 7792
	exec := func(q string, args ...interface{}) {
		_, err := db.ExecContext(ctx, q, args...)
		require.NoError(t, err, q)
	}
	cleanup := func() {
		_, _ = db.ExecContext(ctx, "DELETE FROM rfq_items WHERE rfq_id IN (SELECT id FROM rfqs WHERE org_id IN (?, ?))", orgA, orgB)
		_, _ = db.ExecContext(ctx, "DELETE FROM rfqs WHERE org_id IN (?, ?)", orgA, orgB)
		_, _ = db.ExecContext(ctx, "DELETE FROM customers WHERE id IN (779101, 779201)")
	}
	cleanup()
	t.Cleanup(cleanup)

	exec("INSERT INTO organizations (id, name, created_at, updated_at) VALUES (?, 'List Org A', NOW(), NOW()) ON DUPLICATE KEY UPDATE name=VALUES(name)", orgA)
	exec("INSERT INTO organizations (id, name, created_at, updated_at) VALUES (?, 'List Org B', NOW(), NOW()) ON DUPLICATE KEY UPDATE name=VALUES(name)", orgB)
	exec("INSERT INTO customers (id, org_id, name, contact_email, created_at, updated_at) VALUES (779101, ?, 'Alpha Traders', 'ops@alpha.test', NOW(), NOW())", orgA)
	exec("INSERT INTO customers (id, org_id, name, contact_email, created_at, updated_at) VALUES (779201, ?, 'Other Company Ltd', 'x@other.test', NOW(), NOW())", orgB)

	insertRFQ := func(num string, customerID int, stage, incoterm string) int64 {
		res, err := db.ExecContext(ctx, `INSERT INTO rfqs (org_id, rfq_number, customer_id, stage, origin, destination, incoterms, created_at, updated_at)
			VALUES (?, ?, ?, ?, 'INNSA', 'DEHAM', ?, NOW(), NOW())`, orgA, num, customerID, stage, incoterm)
		require.NoError(t, err)
		id, _ := res.LastInsertId()
		return id
	}
	newID := insertRFQ("LT-1", 779101, spec.StageRFQCreated, "FOB")
	insertRFQ("LT-2", 779101, spec.StageQuoteSent, "CIF")
	insertRFQ("LT-3", 779101, spec.StageWon, "FOB")
	// Points at a customer that belongs to another company.
	insertRFQ("LT-4", 779201, spec.StageLost, "FOB")

	exec("INSERT INTO rfq_items (rfq_id, description, quantity, weight_kg, volume_cbm) VALUES (?, 'Cotton yarn', 10, 1200.5, 8)", newID)
	exec("INSERT INTO rfq_items (rfq_id, description, quantity, weight_kg, volume_cbm) VALUES (?, '', 2, 300, NULL)", newID)

	dl := rfq.NewDataLayer(db)
	list := func(f spec.RFQListFilter) ([]spec.RFQ, int, map[string]int) {
		if f.Limit == 0 {
			f.Limit = 50
		}
		rows, total, counts, err := dl.ListRFQs(ctx, orgA, f)
		require.NoError(t, err)
		return rows, total, counts
	}

	rows, total, counts := list(spec.RFQListFilter{})
	assert.Equal(t, 4, total)
	assert.Equal(t, map[string]int{"all": 4, "new": 1, "quoting": 1, "won": 1, "lost": 1}, counts)

	byNumber := map[string]spec.RFQ{}
	for _, r := range rows {
		byNumber[r.RFQNumber] = r
	}
	assert.Equal(t, "", byNumber["LT-4"].CustomerName, "a customer from another company must not be shown")
	assert.Nil(t, byNumber["LT-4"].CustomerEmail)
	assert.Equal(t, "Alpha Traders", byNumber["LT-1"].CustomerName)

	withItems := byNumber["LT-1"]
	require.NotNil(t, withItems.ItemsCount)
	assert.Equal(t, 2, *withItems.ItemsCount)
	assert.InDelta(t, 1500.5, *withItems.TotalWeightKg, 0.01)
	assert.InDelta(t, 8.0, *withItems.TotalVolumeCbm, 0.01)
	assert.True(t, *withItems.HasCargoDescription)
	assert.Equal(t, 0, *byNumber["LT-2"].ItemsCount)

	_, total, _ = list(spec.RFQListFilter{Stage: "quoting"})
	assert.Equal(t, 1, total)

	rows, total, _ = list(spec.RFQListFilter{Stage: "won"})
	require.Equal(t, 1, total)
	assert.Equal(t, "LT-3", rows[0].RFQNumber)

	_, total, _ = list(spec.RFQListFilter{Incoterm: "CIF"})
	assert.Equal(t, 1, total)

	_, total, _ = list(spec.RFQListFilter{Search: "alpha"})
	assert.Equal(t, 3, total)

	_, total, _ = list(spec.RFQListFilter{Search: "Other Company"})
	assert.Equal(t, 0, total, "search must not match another company's customer")

	rows, total, _ = list(spec.RFQListFilter{Limit: 2, Offset: 2})
	assert.Equal(t, 4, total)
	assert.Len(t, rows, 2)

	// The other company sees none of these.
	_, totalB, countsB, err := dl.ListRFQs(ctx, orgB, spec.RFQListFilter{Limit: 50})
	require.NoError(t, err)
	assert.Equal(t, 0, totalB)
	assert.Equal(t, 0, countsB["all"])
}
