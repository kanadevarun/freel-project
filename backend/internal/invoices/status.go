package invoices

import (
	"fmt"
	"time"
)

// An invoice's payment state follows from its amounts and due date, not from
// a status someone typed in: a "Paid" invoice with money still owed is shown
// as owed, and an unpaid invoice past its due date is Overdue.
//
// Draft, Pending Approval and Cancelled are workflow states and kept as saved.

// effectiveStatusSQL is EffectiveStatus written in SQL, for filters and counts.
const effectiveStatusSQL = `(CASE
	WHEN status IN ('Draft', 'Pending Approval', 'Cancelled') THEN status
	WHEN total_amount > 0 AND balance_due <= 0.005 THEN 'Paid'
	WHEN due_date < CURDATE() THEN 'Overdue'
	WHEN paid_amount > 0 THEN 'Partially Paid'
	ELSE 'Issued' END)`

// EffectiveStatus is the status to show for an invoice on the given day.
func EffectiveStatus(inv *Invoice, today time.Time) string {
	switch inv.Status {
	case "Draft", "Pending Approval", "Cancelled":
		return inv.Status
	}
	switch {
	case inv.TotalAmount > 0 && inv.BalanceDue <= 0.005:
		return "Paid"
	case !inv.DueDate.IsZero() && dayOf(inv.DueDate).Before(dayOf(today)):
		return "Overdue"
	case inv.PaidAmount > 0:
		return "Partially Paid"
	default:
		return "Issued"
	}
}

// DueLabel describes the due date in words for the given day.
func DueLabel(inv *Invoice, today time.Time) string {
	status := EffectiveStatus(inv, today)
	switch status {
	case "Paid":
		return "Paid"
	case "Cancelled":
		return "Cancelled"
	case "Draft", "Pending Approval":
		return "Not issued yet"
	}
	if inv.DueDate.IsZero() {
		return "No due date"
	}
	days := int(dayOf(inv.DueDate).Sub(dayOf(today)).Hours() / 24)
	switch {
	case days < 0:
		return fmt.Sprintf("Overdue by %d %s", -days, plural(-days, "day"))
	case days == 0:
		return "Due today"
	default:
		return fmt.Sprintf("Due in %d %s", days, plural(days, "day"))
	}
}

// applyEffective sets the shown status and due label on an invoice.
func applyEffective(inv *Invoice, today time.Time) {
	if inv == nil {
		return
	}
	inv.DaysLeft = DueLabel(inv, today)
	inv.Status = EffectiveStatus(inv, today)
}

func dayOf(t time.Time) time.Time {
	y, m, d := t.Date()
	return time.Date(y, m, d, 0, 0, 0, 0, time.UTC)
}

func plural(n int, word string) string {
	if n == 1 {
		return word
	}
	return word + "s"
}

// manualStatuses are the statuses a person may set directly. Paid, Partially
// Paid and Overdue come from payments and the due date.
var manualStatuses = map[string]bool{
	"Draft":            true,
	"Pending Approval": true,
	"Issued":           true,
	"Cancelled":        true,
}

// EffectiveStatusSQL lets other packages (reports) count invoices the same way.
const EffectiveStatusSQL = effectiveStatusSQL
