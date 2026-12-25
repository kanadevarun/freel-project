package air

import "testing"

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
