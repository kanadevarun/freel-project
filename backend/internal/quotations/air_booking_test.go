package quotations

import "testing"

func TestNormalizeAirBooking(t *testing.T) {
	s := func(v string) *string { return &v }

	req := &ConvertQuotationToBookingRequest{FlightNumber: s("qr557"), AWBNumber: s("157 1234 5675")}
	if err := normalizeAirBooking(req); err != nil {
		t.Fatalf("valid flight and AWB refused: %v", err)
	}
	if *req.FlightNumber != "QR 557" || *req.AWBNumber != "157-12345675" {
		t.Fatalf("got flight %q, AWB %q", *req.FlightNumber, *req.AWBNumber)
	}

	blank := &ConvertQuotationToBookingRequest{FlightNumber: s("  "), AWBNumber: s("")}
	if err := normalizeAirBooking(blank); err != nil || blank.FlightNumber != nil || blank.AWBNumber != nil {
		t.Fatalf("blank fields should be dropped, got err %v", err)
	}

	if err := normalizeAirBooking(&ConvertQuotationToBookingRequest{AWBNumber: s("157-12345670")}); err == nil {
		t.Fatal("AWB with a wrong check digit was accepted")
	}
	if err := normalizeAirBooking(&ConvertQuotationToBookingRequest{FlightNumber: s("557")}); err == nil {
		t.Fatal("flight without an airline code was accepted")
	}
}
