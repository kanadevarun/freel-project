package shipments

import (
	"testing"
	"time"

	"github.com/freel/backend/internal/shipments/spec"
)

func TestResolveTrackingProvider_SimulatorOnlyInDevelopment(t *testing.T) {
	cases := []struct {
		appEnv, provider, want string
	}{
		{"development", "", "DemoTrackingProvider"},
		{"test", "demo", "DemoTrackingProvider"},
		{"production", "", "DatabaseTrackingProvider"},
		{"production", "demo", "DatabaseTrackingProvider"},
		{"", "", "DatabaseTrackingProvider"},
		{"production", "database", "DatabaseTrackingProvider"},
		{"development", "database", "DatabaseTrackingProvider"},
	}
	for _, c := range cases {
		t.Setenv("APP_ENV", c.appEnv)
		t.Setenv("TRACKING_PROVIDER", c.provider)
		if got := ResolveTrackingProvider().ProviderName(); got != c.want {
			t.Errorf("APP_ENV=%q TRACKING_PROVIDER=%q: got %s, want %s", c.appEnv, c.provider, got, c.want)
		}
	}
}

func TestBuildTrackingJourney_UsesShipmentStatusAndDates(t *testing.T) {
	etd := time.Now().AddDate(0, 0, -30)
	eta := time.Now().AddDate(0, 0, -5)
	sh := &spec.Shipment{Status: "IN_TRANSIT", OriginPort: "INNSA", DestinationPort: "USNYC", ETD: &etd, ETA: &eta}

	j := BuildTrackingJourney(sh, nil)
	states := map[string]string{}
	for _, m := range j.Milestones {
		states[m.Code] = m.State
	}
	for _, code := range []string{spec.BOOKED, "GATE_IN", spec.DEPARTED} {
		if states[code] != "COMPLETED" {
			t.Errorf("%s: got %s, want COMPLETED for an in-transit shipment", code, states[code])
		}
	}
	if j.CurrentMilestoneCode != spec.IN_TRANSIT {
		t.Errorf("current step: got %s, want IN_TRANSIT", j.CurrentMilestoneCode)
	}
	for _, m := range j.Milestones {
		if m.Code == spec.ARRIVED {
			if m.PlannedDate == nil || !m.PlannedDate.Equal(eta) || m.Location != "USNYC" {
				t.Errorf("arrival step should carry the shipment's ETA and port, got %+v", m)
			}
		}
		if m.Code == spec.IN_TRANSIT && m.Location != "" {
			t.Errorf("no invented location for the sea leg, got %q", m.Location)
		}
	}

	// An EXCEPTION status says nothing about progress.
	j = BuildTrackingJourney(&spec.Shipment{Status: "EXCEPTION"}, nil)
	if j.CompletedMilestones != 0 {
		t.Errorf("exception shipment: got %d completed steps, want 0", j.CompletedMilestones)
	}
}
