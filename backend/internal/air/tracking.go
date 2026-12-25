package air

import (
	"context"
	"errors"
	"os"
	"strings"
	"time"
)

// TrackEvent is one air waybill status message (IATA Cargo-IMP FSU code).
type TrackEvent struct {
	Code        string    // BKD, RCS, MAN, DEP, ARR, RCF, NFD, DLV
	Time        time.Time // when it happened, UTC
	Airport     string    // IATA airport code where it happened
	Flight      string    // flight number, when the event is tied to one
	Description string
}

// TrackRequest is what a tracking source needs. Real airline APIs use the AWB only;
// the rest lets the development simulator build a believable timeline.
type TrackRequest struct {
	AWB         string
	Origin      string
	Destination string
	Flight      string
	ETD         *time.Time
	ETA         *time.Time
}

// Tracker is one source of air waybill events (an airline API or a tracking provider).
type Tracker interface {
	Name() string
	Track(ctx context.Context, req TrackRequest) ([]TrackEvent, error)
}

// ErrNoTracker means no air tracking source is set up for this environment.
var ErrNoTracker = errors.New("air tracking is not connected")

// ResolveTracker returns the tracking source for this environment.
// Live airline adapters (Lufthansa Cargo, Qatar Airways Cargo) plug in here once
// their API access is granted. Until then only development and test get the
// simulator, so production never shows made-up events.
func ResolveTracker() (Tracker, error) {
	env := strings.ToLower(strings.TrimSpace(os.Getenv("APP_ENV")))
	provider := strings.ToLower(strings.TrimSpace(os.Getenv("AIR_TRACKING_PROVIDER")))
	if (env == "development" || env == "test") && (provider == "" || provider == "simulated") {
		return SimulatedTracker{Now: time.Now}, nil
	}
	return nil, ErrNoTracker
}

// Milestone maps an air status code to the shipment milestone it completes.
// Arrival at a transit airport is still in transit; only the destination counts as arrived.
func Milestone(code, airport, destination string) string {
	atDestination := destination == "" || strings.EqualFold(airport, destination)
	switch strings.ToUpper(code) {
	case "BKD", "RCS", "MAN":
		return "BOOKED"
	case "DEP":
		return "DEPARTED"
	case "ARR", "RCF":
		if atDestination {
			return "ARRIVED"
		}
		return "IN_TRANSIT"
	case "NFD":
		return "ARRIVED"
	case "DLV":
		return "DELIVERED"
	}
	return "IN_TRANSIT"
}

// SimulatedTracker builds a direct-flight timeline from the planned departure and
// arrival. Development and test only: it never runs in production (see ResolveTracker).
type SimulatedTracker struct {
	Now func() time.Time
}

func (SimulatedTracker) Name() string { return "AIR_SIMULATED" }

func (t SimulatedTracker) Track(_ context.Context, req TrackRequest) ([]TrackEvent, error) {
	if req.ETD == nil {
		return nil, nil
	}
	etd := req.ETD.UTC()
	eta := etd.Add(8 * time.Hour)
	if req.ETA != nil && req.ETA.After(etd) {
		eta = req.ETA.UTC()
	}
	steps := []struct {
		code, airport, flight, text string
		at                          time.Time
	}{
		{"BKD", req.Origin, req.Flight, "Booked on flight", etd.Add(-48 * time.Hour)},
		{"RCS", req.Origin, "", "Cargo received from shipper", etd.Add(-8 * time.Hour)},
		{"MAN", req.Origin, req.Flight, "Manifested on flight", etd.Add(-3 * time.Hour)},
		{"DEP", req.Origin, req.Flight, "Departed", etd},
		{"ARR", req.Destination, req.Flight, "Arrived", eta},
		{"RCF", req.Destination, req.Flight, "Received from flight", eta.Add(2 * time.Hour)},
		{"NFD", req.Destination, "", "Consignee notified for collection", eta.Add(4 * time.Hour)},
		{"DLV", req.Destination, "", "Delivered to consignee", eta.Add(24 * time.Hour)},
	}
	now := t.Now().UTC()
	var out []TrackEvent
	for _, s := range steps {
		if s.at.After(now) {
			break
		}
		out = append(out, TrackEvent{Code: s.code, Time: s.at, Airport: s.airport, Flight: s.flight, Description: s.text})
	}
	return out, nil
}

// MilestoneText is the description shown for a shipment milestone on an air shipment.
func MilestoneText(milestone string) string {
	switch milestone {
	case "BOOKED":
		return "Booked with the airline"
	case "DEPARTED":
		return "Flight departed the origin airport"
	case "IN_TRANSIT":
		return "Cargo in air transit"
	case "ARRIVED":
		return "Flight arrived at the destination airport"
	case "DELIVERED":
		return "Cargo delivered to the consignee"
	}
	return ""
}
