package air

import (
	"testing"
	"time"
)

func f(v float64) *float64 { return &v }

func TestRateCardPrice(t *testing.T) {
	card := RateCard{MinCharge: 75, RateNormal: 3.10, Rate45: f(2.40), Rate100: f(1.95), Rate300: f(1.70), FuelPerKg: 0.85, SecurityPerKg: 0.15}
	cases := []struct {
		kg        float64
		brk       string
		freight   float64
		surcharge float64
	}{
		{10, "N", 75, 10},      // 31.00 is under the minimum charge
		{40, "45", 108, 40},    // 40 × 3.10 = 124; charging 45 kg at 2.40 = 108 is cheaper
		{45, "45", 108, 45},    // reaches the 45 kg break
		{90, "100", 195, 90},   // 90 × 2.40 = 216, charging 100 kg at 1.95 = 195 is cheaper
		{120, "100", 234, 120}, // reaches the 100 kg break
		{400, "300", 680, 400}, // reaches the 300 kg break; no 500 rate on this card
	}
	for _, c := range cases {
		got := card.Price(c.kg)
		if got.Break != c.brk || got.Freight != c.freight || got.Surcharge != c.surcharge || got.Total != c.freight+c.surcharge {
			t.Errorf("%v kg: got %+v, want break %s freight %v surcharge %v", c.kg, got, c.brk, c.freight, c.surcharge)
		}
	}
}

func TestRateCardValidate(t *testing.T) {
	day := time.Date(2027, 1, 1, 0, 0, 0, 0, time.UTC)
	ok := RateCard{AirlineCode: " ek ", AirlineName: "Emirates SkyCargo", Origin: "bom", Destination: "dxb", RateNormal: 2, ValidFrom: day, ValidTo: day}
	if err := ok.Validate(); err != nil || ok.Origin != "BOM" || ok.AirlineCode != "EK" || ok.Currency != "USD" {
		t.Fatalf("valid card refused or not tidied: %v %+v", err, ok)
	}
	bad := []func(c *RateCard){
		func(c *RateCard) { c.Destination = "BOM" },
		func(c *RateCard) { c.Origin = "MUMBAI" },
		func(c *RateCard) { c.RateNormal = 0 },
		func(c *RateCard) { c.ValidTo = day.AddDate(0, 0, -1) },
		func(c *RateCard) { c.Rate100 = f(-1) },
		func(c *RateCard) { c.AirlineName = " " },
	}
	for i, mutate := range bad {
		c := ok
		mutate(&c)
		if c.Validate() == nil {
			t.Errorf("case %d: expected a refusal", i)
		}
	}
}
