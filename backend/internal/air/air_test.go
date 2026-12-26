package air

import (
	"context"
	"strings"
	"testing"
	"time"
)

func TestNormalizeAWB(t *testing.T) {
	cases := []struct {
		in, want string
		ok       bool
	}{
		{"157-12345675", "157-12345675", true}, // 1234567 % 7 = 5
		{"157 1234 5675", "157-12345675", true},
		{"15712345675", "157-12345675", true},
		{"176-00000000", "176-00000000", true}, // 0 % 7 = 0
		{"157-12345674", "", false},            // wrong check digit
		{"157-1234567", "", false},             // too short
		{"157-123456750", "", false},           // too long
		{"15A-12345675", "", false},
		{"", "", false},
	}
	for _, c := range cases {
		got, err := NormalizeAWB(c.in)
		if (err == nil) != c.ok || got != c.want {
			t.Errorf("NormalizeAWB(%q) = %q, %v; want %q ok=%v", c.in, got, err, c.want, c.ok)
		}
	}
}

func TestChargeableWeightKg(t *testing.T) {
	cases := []struct{ kg, cbm, want float64 }{
		{100, 0.3, 100}, // 0.3 CBM = 50 kg volumetric; actual wins
		{100, 1.2, 200}, // 1.2 CBM = 200 kg volumetric wins
		{10.2, 0, 10.5}, // rounds up to the next half kilo
		{0, 0.001, 0.5}, // 0.1667 kg → 0.5
		{0, 0, 0},
		{-5, 0, 0},
	}
	for _, c := range cases {
		if got := ChargeableWeightKg(c.kg, c.cbm); got != c.want {
			t.Errorf("ChargeableWeightKg(%v, %v) = %v; want %v", c.kg, c.cbm, got, c.want)
		}
	}
}

func TestNormalizeModeAndStatus(t *testing.T) {
	if NormalizeMode("air") != ModeAir || NormalizeMode("") != ModeSea || NormalizeMode("rail") != ModeSea || NormalizeMode("Air Freight") != ModeAir || NormalizeMode("Ocean Freight") != ModeSea {
		t.Fatal("NormalizeMode: AIR in any case is air, everything else is sea")
	}
	if StatusLabel("dep") != "Departed" || StatusLabel("XYZ") != "" {
		t.Fatal("StatusLabel")
	}
}

func TestMilestone(t *testing.T) {
	cases := []struct{ code, airport, dest, want string }{
		{"BKD", "DEL", "FRA", "BOOKED"},
		{"DEP", "DEL", "FRA", "DEPARTED"},
		{"ARR", "DXB", "FRA", "IN_TRANSIT"}, // transit airport
		{"ARR", "FRA", "FRA", "ARRIVED"},
		{"rcf", "fra", "FRA", "ARRIVED"},
		{"NFD", "FRA", "FRA", "ARRIVED"},
		{"DLV", "FRA", "FRA", "DELIVERED"},
	}
	for _, c := range cases {
		if got := Milestone(c.code, c.airport, c.dest); got != c.want {
			t.Errorf("Milestone(%s,%s,%s) = %s, want %s", c.code, c.airport, c.dest, got, c.want)
		}
	}
}

func TestSimulatedTrackerOnlyPastEvents(t *testing.T) {
	etd := time.Date(2027, 1, 20, 10, 0, 0, 0, time.UTC)
	eta := etd.Add(9 * time.Hour)
	at := func(now time.Time) []TrackEvent {
		ev, _ := SimulatedTracker{Now: func() time.Time { return now }}.Track(context.Background(),
			TrackRequest{AWB: "020-12345675", Origin: "DEL", Destination: "FRA", Flight: "LH 761", ETD: &etd, ETA: &eta})
		return ev
	}
	if got := at(etd.Add(-72 * time.Hour)); len(got) != 0 {
		t.Fatalf("before booking: want no events, got %d", len(got))
	}
	got := at(etd.Add(time.Hour))
	if len(got) != 4 || got[3].Code != "DEP" || got[3].Airport != "DEL" {
		t.Fatalf("an hour after departure: want BKD,RCS,MAN,DEP, got %+v", got)
	}
	if got := at(eta.Add(48 * time.Hour)); len(got) != 8 || got[7].Code != "DLV" || got[7].Airport != "FRA" {
		t.Fatalf("two days after arrival: want all 8 ending in DLV at FRA, got %+v", got)
	}
	if got, _ := (SimulatedTracker{Now: time.Now}).Track(context.Background(), TrackRequest{}); got != nil {
		t.Fatalf("no ETD: want nil, got %+v", got)
	}
}

func TestResolveTrackerProductionHasNoSimulator(t *testing.T) {
	t.Setenv("APP_ENV", "production")
	t.Setenv("AIR_TRACKING_PROVIDER", "simulated")
	if tr, err := ResolveTracker(); err != ErrNoTracker || tr != nil {
		t.Fatalf("production must not get the simulator, got %v %v", tr, err)
	}
	t.Setenv("APP_ENV", "development")
	t.Setenv("AIR_TRACKING_PROVIDER", "")
	if tr, err := ResolveTracker(); err != nil || tr.Name() != "AIR_SIMULATED" {
		t.Fatalf("development: want simulator, got %v %v", tr, err)
	}
}

func TestNormalizeFlight(t *testing.T) {
	for in, want := range map[string]string{"qr557": "QR 557", "QR 557": "QR 557", "6e 1402": "6E 1402", "LH8401A": "LH 8401A"} {
		if got, err := NormalizeFlight(in); err != nil || got != want {
			t.Errorf("NormalizeFlight(%q) = %q, %v; want %q", in, got, err, want)
		}
	}
	for _, bad := range []string{"", "Q", "QR", "QR 12345", "QR-557", "QRX557", "557", "12 34"} {
		if _, err := NormalizeFlight(bad); err == nil {
			t.Errorf("NormalizeFlight(%q) should fail", bad)
		}
	}
}

func TestValidateLegs(t *testing.T) {
	at := func(h int) *time.Time { v := time.Date(2026, 12, 27, h, 0, 0, 0, time.UTC); return &v }
	ok := []FlightLeg{
		{Flight: "qr 557", From: "bom", To: "doh", ETD: at(2), ETA: at(5)},
		{Flight: "QR 3", From: "DOH", To: "LHR", ETD: at(7), ETA: at(13)},
	}
	got, err := ValidateLegs("BOM", "LHR", ok)
	if err != nil || got[0].Flight != "QR 557" || got[0].From != "BOM" || got[1].To != "LHR" {
		t.Fatalf("valid legs: %+v, %v", got, err)
	}
	if _, err := ValidateLegs("BOM", "LHR", nil); err != nil {
		t.Errorf("no legs should be allowed: %v", err)
	}
	if _, err := ValidateLegs("Mumbai", "London", ok); err != nil {
		t.Errorf("non-airport shipment ports skip the end checks: %v", err)
	}
	cases := map[string]struct {
		origin, dest string
		legs         []FlightLeg
		want         string
	}{
		"gap":           {"BOM", "LHR", []FlightLeg{ok[0], {Flight: "QR 3", From: "DXB", To: "LHR"}}, "flight 2 leaves DXB, but flight 1 lands at DOH"},
		"wrong start":   {"DEL", "LHR", ok, "first flight must leave from the shipment's origin, DEL"},
		"wrong end":     {"BOM", "FRA", ok, "last flight must land at the shipment's destination, FRA"},
		"same airports": {"BOM", "BOM", []FlightLeg{{Flight: "QR 1", From: "BOM", To: "BOM"}}, "departure and arrival airport are the same"},
		"bad airport":   {"", "", []FlightLeg{{Flight: "QR 1", From: "BO", To: "DOH"}}, "3-letter IATA codes"},
		"lands first":   {"", "", []FlightLeg{{Flight: "QR 1", From: "BOM", To: "DOH", ETD: at(5), ETA: at(2)}}, "arrival must be after departure"},
		"tight connect": {"BOM", "LHR", []FlightLeg{ok[0], {Flight: "QR 3", From: "DOH", To: "LHR", ETD: at(4)}}, "flight 2 leaves before flight 1 lands"},
		"bad flight":    {"", "", []FlightLeg{{Flight: "557", From: "BOM", To: "DOH"}}, "flight 1: flight number"},
	}
	for name, tc := range cases {
		if _, err := ValidateLegs(tc.origin, tc.dest, tc.legs); err == nil || !strings.Contains(err.Error(), tc.want) {
			t.Errorf("%s: err = %v, want %q", name, err, tc.want)
		}
	}
	seven := make([]FlightLeg, MaxLegs+1)
	if _, err := ValidateLegs("", "", seven); err == nil {
		t.Error("too many legs should fail")
	}
}

func TestNormalizeHAWB(t *testing.T) {
	if got, err := NormalizeHAWB(" fgl/bom-0042 "); err != nil || got != "FGL/BOM-0042" {
		t.Errorf("got %q, %v", got, err)
	}
	for _, bad := range []string{"", "has space", "x#1", strings.Repeat("A", 31)} {
		if _, err := NormalizeHAWB(bad); err == nil {
			t.Errorf("NormalizeHAWB(%q) should fail", bad)
		}
	}
}
