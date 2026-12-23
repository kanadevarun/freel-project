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

// Checks the bookings list against MySQL: every status lands in exactly one
// group, the group tabs filter the list, and another company's bookings never show.
func TestBookingsWorkspace_GroupsAndIsolation(t *testing.T) {
	db, err := database.Connect("root:@tcp(127.0.0.1:3306)/freel_mysql?parseTime=true&loc=UTC&multiStatements=true")
	require.NoError(t, err)
	ctx := context.Background()

	const orgA, orgB = 7793, 7794
	exec := func(q string, args ...interface{}) {
		_, err := db.ExecContext(ctx, q, args...)
		require.NoError(t, err, q)
	}
	cleanup := func() {
		_, _ = db.ExecContext(ctx, "DELETE FROM bookings WHERE org_id IN (?, ?)", orgA, orgB)
		_, _ = db.ExecContext(ctx, "DELETE FROM rfqs WHERE org_id IN (?, ?)", orgA, orgB)
		_, _ = db.ExecContext(ctx, "DELETE FROM customers WHERE id IN (779301, 779401)")
	}
	cleanup()
	t.Cleanup(cleanup)

	exec("INSERT INTO organizations (id, name, created_at, updated_at) VALUES (?, 'Bookings Org A', NOW(), NOW()) ON DUPLICATE KEY UPDATE name=VALUES(name)", orgA)
	exec("INSERT INTO organizations (id, name, created_at, updated_at) VALUES (?, 'Bookings Org B', NOW(), NOW()) ON DUPLICATE KEY UPDATE name=VALUES(name)", orgB)

	exec("INSERT INTO customers (id, org_id, name, created_at, updated_at) VALUES (779301, ?, 'Booking Test A', NOW(), NOW())", orgA)
	exec("INSERT INTO customers (id, org_id, name, created_at, updated_at) VALUES (779401, ?, 'Booking Test B', NOW(), NOW())", orgB)

	rfqID := func(org, customer int) int64 {
		res, err := db.ExecContext(ctx, `INSERT INTO rfqs (org_id, rfq_number, customer_id, stage, origin, destination, created_at, updated_at)
			VALUES (?, CONCAT('BT-', ?), ?, ?, 'INNSA', 'DEHAM', NOW(), NOW())`, org, org, customer, spec.StageWon)
		require.NoError(t, err)
		id, _ := res.LastInsertId()
		return id
	}
	rfqA, rfqB := rfqID(orgA, 779301), rfqID(orgB, 779401)

	add := func(org int, rfq int64, num, status, etd string) {
		var etdArg interface{}
		if etd != "" {
			etdArg = etd
		}
		exec(`INSERT INTO bookings (org_id, rfq_id, booking_number, carrier_name, carrier_scac, status, origin_port, destination_port, etd, created_at, updated_at)
			VALUES (?, ?, ?, 'MSC', 'MSCU', ?, 'INNSA', 'DEHAM', ?, NOW(), NOW())`, org, rfq, num, status, etdArg)
	}
	add(orgA, rfqA, "BT-REQ", "REQUESTED", "")
	add(orgA, rfqA, "BT-SUB", "SUBMITTING", "")
	add(orgA, rfqA, "BT-PEND", "PENDING_CARRIER", "")
	add(orgA, rfqA, "BT-UNK", "SUBMISSION_UNKNOWN", "")
	add(orgA, rfqA, "BT-REJ", "REJECTED", "")
	add(orgA, rfqA, "BT-SOON", "CONFIRMED", "") // ETD set below
	add(orgA, rfqA, "BT-LATER", "CONFIRMED", "2099-01-01 00:00:00")
	add(orgA, rfqA, "BT-CXL", "CANCELLED", "")
	add(orgB, rfqB, "BT-OTHER", "SUBMISSION_UNKNOWN", "")
	exec("UPDATE bookings SET etd = DATE_ADD(NOW(), INTERVAL 3 DAY) WHERE booking_number = 'BT-SOON' AND org_id = ?", orgA)

	dl := rfq.NewDataLayer(db)
	list := func(status string) ([]string, spec.BookingKPIs, int) {
		f := spec.BookingListFilter{Limit: 50}
		if status != "" {
			f.Status = &status
		}
		items, kpis, total, err := dl.GetBookingsWorkspace(ctx, orgA, f)
		require.NoError(t, err)
		nums := []string{}
		for _, b := range items {
			nums = append(nums, b.BookingNumber)
		}
		return nums, kpis, total
	}

	all, kpis, total := list("")
	assert.Equal(t, 8, total)
	assert.Len(t, all, 8)
	assert.NotContains(t, all, "BT-OTHER")
	assert.Equal(t, 8, kpis.TotalBookings)
	assert.Equal(t, 3, kpis.WaitingOnCarrier)
	assert.Equal(t, 2, kpis.NeedsAttention)
	assert.Equal(t, 2, kpis.Confirmed)
	assert.Equal(t, 1, kpis.Cancelled)
	assert.Equal(t, 1, kpis.DepartingSoon)
	assert.Equal(t, kpis.TotalBookings,
		kpis.WaitingOnCarrier+kpis.NeedsAttention+kpis.Confirmed+kpis.Cancelled+kpis.Draft+kpis.Completed,
		"every booking must be in exactly one group")

	waiting, _, _ := list("WAITING")
	assert.ElementsMatch(t, []string{"BT-REQ", "BT-SUB", "BT-PEND"}, waiting)
	legacy, _, _ := list("PENDING_ACTION")
	assert.ElementsMatch(t, waiting, legacy, "old tab name still works")
	attention, _, _ := list("ATTENTION")
	assert.ElementsMatch(t, []string{"BT-UNK", "BT-REJ"}, attention)
	soon, _, _ := list("DEPARTING_SOON")
	assert.Equal(t, []string{"BT-SOON"}, soon)
	confirmed, _, _ := list("CONFIRMED")
	assert.ElementsMatch(t, []string{"BT-SOON", "BT-LATER"}, confirmed)

	itemsB, kpisB, totalB, err := dl.GetBookingsWorkspace(ctx, orgB, spec.BookingListFilter{Limit: 50})
	require.NoError(t, err)
	assert.Equal(t, 1, totalB)
	require.Len(t, itemsB, 1)
	assert.Equal(t, "BT-OTHER", itemsB[0].BookingNumber)
	assert.Equal(t, 1, kpisB.NeedsAttention)
}
