package invoices

import "testing"

func TestValidateDebitNoteInput(t *testing.T) {
	ok := CreateDebitNoteInput{LineItems: []CreateDebitNoteItemInput{{Description: "Detention, 3 days", Quantity: 3, UnitPrice: 75}}}
	if err := validateDebitNoteInput(ok); err != nil {
		t.Fatalf("valid note refused: %v", err)
	}
	cases := map[string]CreateDebitNoteInput{
		"no charges":       {},
		"zero amount":      {LineItems: []CreateDebitNoteItemInput{{Description: "x", UnitPrice: 0}}},
		"negative amount":  {LineItems: []CreateDebitNoteItemInput{{Description: "x", UnitPrice: -10}}},
		"no description":   {LineItems: []CreateDebitNoteItemInput{{UnitPrice: 10}}},
		"negative tax":     {TaxAmount: -1, LineItems: ok.LineItems},
		"bad date":         {IssueDate: "23/12/2026", LineItems: ok.LineItems},
		"due before issue": {IssueDate: "2026-12-23", DueDate: "2026-12-01", LineItems: ok.LineItems},
	}
	for name, in := range cases {
		if err := validateDebitNoteInput(in); err == nil {
			t.Errorf("%s: expected an error", name)
		}
	}
}

func TestDebitNoteErrorsArePlain(t *testing.T) {
	if got := safeMessage(ErrLinkNotFound); got != "One of the linked records was not found in your company" {
		t.Errorf("got %q", got)
	}
}
