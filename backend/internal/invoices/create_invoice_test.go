package invoices_test

import (
	"context"
	"testing"
	"time"

	"github.com/freel/backend/internal/database"
	"github.com/freel/backend/internal/invoices"
	"github.com/stretchr/testify/assert"
	"github.com/stretchr/testify/require"
)

// Checks against MySQL that a new invoice starts as a draft or is issued
// through the normal issue step, that payments on a draft are refused, that
// the total comes from the line items, and that an invoice can't be linked
// to another company's customer or shipment.
func TestCreateInvoice_StatusTotalsAndLinks(t *testing.T) {
	db, err := database.Connect("root:@tcp(127.0.0.1:3306)/freel_mysql?parseTime=true&loc=UTC&multiStatements=true")
	require.NoError(t, err)
	ctx := context.Background()

	const orgA, orgB = 7801, 7802
	exec := func(q string, args ...interface{}) int64 {
		res, err := db.ExecContext(ctx, q, args...)
		require.NoError(t, err, q)
		id, _ := res.LastInsertId()
		return id
	}
	cleanup := func() {
		for _, q := range []string{
			"DELETE FROM customer_invoice_payments WHERE org_id IN (?, ?)",
			"DELETE FROM customer_invoice_history WHERE org_id IN (?, ?)",
			"DELETE FROM customer_invoice_items WHERE invoice_id IN (SELECT id FROM customer_invoices WHERE org_id IN (?, ?))",
			"DELETE FROM customer_invoices WHERE org_id IN (?, ?)",
			"DELETE FROM shipments WHERE org_id IN (?, ?)",
			"DELETE FROM customers WHERE org_id IN (?, ?)",
		} {
			_, _ = db.ExecContext(ctx, q, orgA, orgB)
		}
	}
	cleanup()
	t.Cleanup(cleanup)

	exec("INSERT INTO organizations (id, name, created_at, updated_at) VALUES (?, 'Invoices Org A', NOW(), NOW()) ON DUPLICATE KEY UPDATE name=VALUES(name)", orgA)
	exec("INSERT INTO organizations (id, name, created_at, updated_at) VALUES (?, 'Invoices Org B', NOW(), NOW()) ON DUPLICATE KEY UPDATE name=VALUES(name)", orgB)
	custA := exec("INSERT INTO customers (org_id, name, created_at, updated_at) VALUES (?, 'Buyer A', NOW(), NOW())", orgA)
	custB := exec("INSERT INTO customers (org_id, name, created_at, updated_at) VALUES (?, 'Buyer B', NOW(), NOW())", orgB)
	shipB := exec("INSERT INTO shipments (org_id, carrier_scac, origin_port, destination_port, created_at, updated_at) VALUES (?, 'MSCU', 'INNSA', 'NLRTM', NOW(), NOW())", orgB)

	svc := invoices.NewService(invoices.NewRepository(db))
	due := time.Now().AddDate(0, 0, 30).Format("2006-01-02")
	lines := []invoices.CreateItemInput{
		{Description: "Ocean freight", Quantity: 2, UnitPrice: 1400},
		{Description: "Documentation", Quantity: 1, UnitPrice: 75},
	}
	base := func(status string) invoices.CreateInvoiceInput {
		return invoices.CreateInvoiceInput{CustomerID: custA, CustomerName: "Buyer A", DueDate: due, Currency: "USD", Status: status, LineItems: lines}
	}

	// A status in capitals still makes a draft, and a draft takes no payments.
	draft, err := svc.CreateInvoice(ctx, orgA, 1, "Tester", base("DRAFT"))
	require.NoError(t, err)
	assert.Equal(t, "Draft", draft.Status)
	assert.InDelta(t, 2875, draft.TotalAmount, 0.001)
	_, err = svc.RecordPayment(ctx, orgA, draft.ID, invoices.RecordPaymentInput{Amount: 100}, "Tester")
	assert.Error(t, err, "a draft must not take payments")

	// "Issued" goes through the issue step.
	issued, err := svc.CreateInvoice(ctx, orgA, 1, "Tester", base("Issued"))
	require.NoError(t, err)
	assert.Equal(t, "Issued", issued.Status)
	paid, err := svc.RecordPayment(ctx, orgA, issued.ID, invoices.RecordPaymentInput{Amount: 875}, "Tester")
	require.NoError(t, err)
	assert.InDelta(t, 2000, paid.BalanceDue, 0.001)

	// No invoice can be created as already paid.
	_, err = svc.CreateInvoice(ctx, orgA, 1, "Tester", base("Paid"))
	assert.Error(t, err)

	// A sent subtotal can't override the lines.
	in := base("Draft")
	in.Subtotal = 10
	low, err := svc.CreateInvoice(ctx, orgA, 1, "Tester", in)
	require.NoError(t, err)
	assert.InDelta(t, 2875, low.TotalAmount, 0.001)

	// Another company's customer or shipment can't be linked.
	in = base("Draft")
	in.CustomerID = custB
	_, err = svc.CreateInvoice(ctx, orgA, 1, "Tester", in)
	assert.ErrorIs(t, err, invoices.ErrLinkNotFound)
	in = base("Draft")
	in.ShipmentID = &shipB
	_, err = svc.CreateInvoice(ctx, orgA, 1, "Tester", in)
	assert.ErrorIs(t, err, invoices.ErrLinkNotFound)
}
