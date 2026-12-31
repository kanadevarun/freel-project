package billing

import (
	"context"
	"database/sql"
	"errors"
	"testing"

	"github.com/freel/backend/internal/invoices"
)

// fakeRepo answers only what invoice generation reads; saved invoices are kept for checking.
type fakeRepo struct {
	Repository
	quote    *ShipmentQuotation
	quoteErr error // from the carrier-quote lookup
	info     ShipmentBillingInfo
}

func (f *fakeRepo) GetShipmentBillingInfo(context.Context, int64, int64) (*ShipmentBillingInfo, error) {
	info := f.info
	return &info, nil
}

// fakeInvoices stands in for the Invoices module and keeps what it was asked to create.
type fakeInvoices struct{ got *invoices.CreateInvoiceInput }

func (f *fakeInvoices) CreateInvoice(_ context.Context, _, _ int64, _ string, in invoices.CreateInvoiceInput) (*invoices.Invoice, error) {
	f.got = &in
	return &invoices.Invoice{}, nil
}
func (f *fakeInvoices) ResolveUserName(context.Context, int64) string { return "Test User" }

func (f *fakeRepo) GetShipmentQuotation(context.Context, int64, int64) (*ShipmentQuotation, error) {
	return f.quote, nil
}
func (f *fakeRepo) GetShipmentQuoteAndRateEntry(context.Context, int64, int64) (float64, float64, string, float64, error) {
	if f.quoteErr != nil {
		return 0, 0, "", 0, f.quoteErr
	}
	return 900, 1080, "[]", 0, nil
}
func (f *fakeRepo) GetApprovedCarrierInvoiceTotal(context.Context, int64, int64) (float64, error) {
	return 0, nil
}
func (f *fakeRepo) GetApprovedCustomerInvoiceTotal(context.Context, int64, int64) (float64, error) {
	return 0, nil
}
func (f *fakeRepo) SaveProfitability(context.Context, *Profitability) error { return nil }

var apex = ShipmentBillingInfo{ShipmentID: 616, ShipmentNumber: "SH-1", Origin: "AMD", Destination: "KWI", CustomerID: 101, CustomerName: "Apex Global Logistics Corp"}

func TestInvoiceFromCustomerQuotation_BillsEachQuotedLine(t *testing.T) {
	repo := &fakeRepo{info: apex, quote: &ShipmentQuotation{ID: 426, Number: "QT-2026-0015", Currency: "INR", TotalSell: 1500, TotalCost: 1100, Lines: []QuotationLine{
		{ChargeCode: "FRT", ChargeName: "Air freight (Emirates SkyCargo)", Quantity: 400, UnitPrice: 3.2, TotalSell: 1300, Currency: "INR"},
		{ChargeCode: "AWB", ChargeName: "AWB fee", Quantity: 1, UnitPrice: 200, TotalSell: 200, Currency: "INR"},
	}}}
	inv := &fakeInvoices{}
	if _, err := NewService(repo, inv).GenerateInvoiceFromShipment(context.Background(), 2, 7, 616); err != nil {
		t.Fatal(err)
	}
	in := inv.got
	if in == nil || in.Currency != "INR" || in.CustomerID != 101 || in.Status != "Draft" || len(in.LineItems) != 2 {
		t.Fatalf("invoice input %+v, want an INR draft for customer 101 with 2 lines", in)
	}
	if in.QuotationID == nil || *in.QuotationID != 426 || in.QuoteNumber != "QT-2026-0015" || *in.ShipmentID != 616 || in.Route != "AMD → KWI" {
		t.Fatalf("links %+v", in)
	}
	// 400 kg x 3.20 = 1280, not the quoted 1300 (a minimum or surcharge): bill the quoted amount as one.
	if l := in.LineItems[0]; l.Description != "Air freight (Emirates SkyCargo)" || l.Quantity != 1 || l.UnitPrice != 1300 {
		t.Fatalf("first line %+v", l)
	}
	if l := in.LineItems[1]; l.Quantity != 1 || l.UnitPrice != 200 {
		t.Fatalf("second line %+v", l)
	}
}

func TestInvoiceWithNothingToBill_SaysSoInsteadOfFailing(t *testing.T) {
	inv := &fakeInvoices{}
	_, err := NewService(&fakeRepo{info: apex, quoteErr: sql.ErrNoRows}, inv).GenerateInvoiceFromShipment(context.Background(), 2, 7, 1)
	if !errors.Is(err, ErrNothingToBill) || inv.got != nil {
		t.Fatalf("err %v, created %v", err, inv.got)
	}
}

func TestInvoiceWithoutCustomer_IsRefused(t *testing.T) {
	inv := &fakeInvoices{}
	_, err := NewService(&fakeRepo{info: ShipmentBillingInfo{ShipmentID: 1}}, inv).GenerateInvoiceFromShipment(context.Background(), 2, 7, 1)
	if !errors.Is(err, ErrNoCustomer) || inv.got != nil {
		t.Fatalf("err %v, created %v", err, inv.got)
	}
}

func TestInvoiceFromCarrierQuote_UsesNeutralFreightWording(t *testing.T) {
	inv := &fakeInvoices{}
	if _, err := NewService(&fakeRepo{info: apex}, inv).GenerateInvoiceFromShipment(context.Background(), 2, 7, 1); err != nil {
		t.Fatal(err)
	}
	if l := inv.got.LineItems; len(l) != 1 || l[0].Description != "Freight charges (as quoted)" || l[0].UnitPrice != 1080 {
		t.Fatalf("lines %+v", l)
	}
}
