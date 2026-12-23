package invoices

import (
	"errors"
	"strings"
	"testing"
	"time"
)

func TestEffectiveStatus(t *testing.T) {
	today := time.Date(2026, 12, 23, 15, 0, 0, 0, time.UTC)
	past := time.Date(2026, 11, 30, 0, 0, 0, 0, time.UTC)
	future := time.Date(2027, 1, 10, 0, 0, 0, 0, time.UTC)
	cases := []struct {
		name string
		inv  Invoice
		want string
		due  string
	}{
		{"saved as Paid but nothing paid, past due", Invoice{Status: "Paid", TotalAmount: 3200, BalanceDue: 3200, DueDate: past}, "Overdue", "Overdue by 23 days"},
		{"fully paid", Invoice{Status: "Issued", TotalAmount: 100, PaidAmount: 100, BalanceDue: 0, DueDate: past}, "Paid", "Paid"},
		{"part paid, not yet due", Invoice{Status: "Issued", TotalAmount: 100, PaidAmount: 40, BalanceDue: 60, DueDate: future}, "Partially Paid", "Due in 18 days"},
		{"issued, due today", Invoice{Status: "Issued", TotalAmount: 100, BalanceDue: 100, DueDate: today}, "Issued", "Due today"},
		{"draft stays draft", Invoice{Status: "Draft", TotalAmount: 100, BalanceDue: 100, DueDate: past}, "Draft", "Not issued yet"},
		{"cancelled stays cancelled", Invoice{Status: "Cancelled", TotalAmount: 100, BalanceDue: 100, DueDate: past}, "Cancelled", "Cancelled"},
	}
	for _, c := range cases {
		if got := EffectiveStatus(&c.inv, today); got != c.want {
			t.Errorf("%s: status %q, want %q", c.name, got, c.want)
		}
		if got := DueLabel(&c.inv, today); got != c.due {
			t.Errorf("%s: due %q, want %q", c.name, got, c.due)
		}
	}
	for _, word := range []string{"'Paid'", "'Overdue'", "'Partially Paid'", "CURDATE()"} {
		if !strings.Contains(effectiveStatusSQL, word) {
			t.Errorf("SQL rule is missing %s", word)
		}
	}
}

func TestPaidCannotBeSetByHand(t *testing.T) {
	for _, st := range []string{"Paid", "Partially Paid", "Overdue"} {
		if manualStatuses[st] {
			t.Errorf("%s must come from payments and dates", st)
		}
	}
}

func TestSafeMessage(t *testing.T) {
	if got := safeMessage(errors.New("Error 1146 (42S02): Table 'x' doesn't exist")); strings.Contains(got, "1146") {
		t.Errorf("database error leaked: %q", got)
	}
	if got := safeMessage(errors.New("payment amount must be greater than zero")); got != "Payment amount must be greater than zero" {
		t.Errorf("business message changed: %q", got)
	}
}
