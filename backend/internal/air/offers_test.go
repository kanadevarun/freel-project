package air

import (
	"context"
	"errors"
	"testing"
	"time"
)

func TestSimulatedOffers(t *testing.T) {
	now := time.Date(2026, 12, 26, 9, 0, 0, 0, time.UTC)
	sim := SimulatedOffers{Now: func() time.Time { return now }}
	req := OfferRequest{Origin: "del", Destination: "dxb", ReadyDate: now.Add(48 * time.Hour), ChargeableKg: 400}

	a, err := sim.Offers(context.Background(), req)
	if err != nil || len(a) != len(simCarriers) {
		t.Fatalf("offers = %d, %v", len(a), err)
	}
	b, _ := sim.Offers(context.Background(), req)
	for i := range a {
		if a[i].Airline != b[i].Airline || a[i].Total != b[i].Total {
			t.Fatal("same route must give the same offers")
		}
		if i > 0 && a[i].Total < a[i-1].Total {
			t.Fatal("offers must be cheapest first")
		}
		o := a[i]
		if o.Total != float64(int(o.RatePerKg*400*100+0.5))/100 || !o.Arrives.After(o.Departs) || o.Departs.Before(now) {
			t.Errorf("bad offer %+v", o)
		}
		if o.AirlineCode == "EK" && (o.Via != "" || len(o.Flights) != 1) {
			t.Errorf("Emirates to its own hub DXB must be direct: %+v", o)
		}
		if o.AirlineCode == "QR" && (o.Via != "DOH" || len(o.Flights) != 2) {
			t.Errorf("Qatar DEL-DXB connects in DOH: %+v", o)
		}
	}
	if _, err := sim.Offers(context.Background(), OfferRequest{Origin: "DEL", Destination: "DXB"}); err == nil {
		t.Error("no weight should be refused")
	}
	if _, err := sim.Offers(context.Background(), OfferRequest{Origin: "Delhi", Destination: "DXB", ChargeableKg: 10}); err == nil {
		t.Error("non-airport codes should be refused")
	}
}

func TestResolveOfferProviderNeverSimulatesInProduction(t *testing.T) {
	t.Setenv("APP_ENV", "production")
	t.Setenv("AIR_OFFERS_PROVIDER", "")
	if _, err := ResolveOfferProvider(); !errors.Is(err, ErrNoOfferProvider) {
		t.Fatalf("production err = %v", err)
	}
	t.Setenv("APP_ENV", "development")
	if p, err := ResolveOfferProvider(); err != nil || p.Name() != "AIR_OFFERS_SIMULATED" {
		t.Fatalf("development = %v, %v", p, err)
	}
}
