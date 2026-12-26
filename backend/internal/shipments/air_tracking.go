package shipments

import (
	"context"
	"encoding/json"
	"errors"
	"fmt"
	"log"
	"strings"
	"time"

	"github.com/freel/backend/internal/air"
	"github.com/freel/backend/internal/shipments/spec"
)

var airJourneyLabel = map[string]string{
	spec.BOOKED:     "Booked with Airline",
	spec.DEPARTED:   "Flight Departed",
	spec.IN_TRANSIT: "In Air Transit",
	spec.ARRIVED:    "Arrived at Destination Airport",
	spec.DELIVERED:  "Cargo Delivered",
}

func isAirShipment(sh *spec.Shipment) bool {
	return sh != nil && air.NormalizeMode(sh.TransportMode) == air.ModeAir
}

// trackingProviderFor keeps air shipments on stored events only: the development
// simulator behind ResolveTrackingProvider makes up ocean (vessel, port) events.
func trackingProviderFor(sh *spec.Shipment) TrackingProvider {
	if isAirShipment(sh) {
		return NewDatabaseTrackingProvider()
	}
	return ResolveTrackingProvider()
}

func airUnavailable(now time.Time, msg string) *spec.TrackingRefreshResult {
	return &spec.TrackingRefreshResult{
		Success:       true,
		DataFreshness: spec.TrackingFreshnessUnavailable,
		LastUpdatedAt: &now,
		UsedFallback:  true,
		Message:       msg,
	}
}

// syncAirTracking pulls air waybill events, stores them once each, completes the
// matching milestones and moves the shipment status forward (never backward).
func (e *CarrierTrackingEngine) syncAirTracking(ctx context.Context, orgID int64, sh *spec.Shipment, actor string) (*spec.TrackingRefreshResult, error) {
	now := time.Now().UTC()
	if sh.MBLNumber == nil || strings.TrimSpace(*sh.MBLNumber) == "" {
		return airUnavailable(now, "Add the master air waybill (MAWB) number to this shipment to track it."), nil
	}
	awb, err := air.NormalizeAWB(*sh.MBLNumber)
	if err != nil {
		return airUnavailable(now, fmt.Sprintf("The air waybill %q is not valid, so it cannot be tracked. Check the number on the booking.", *sh.MBLNumber)), nil
	}

	tracker, err := air.ResolveTracker()
	if errors.Is(err, air.ErrNoTracker) {
		return airUnavailable(now, "Live air tracking is not connected yet. Airline tracking appears here once Lufthansa Cargo and Qatar Airways Cargo API access is set up."), nil
	}
	flight := ""
	if sh.FlightNumber != nil {
		flight = *sh.FlightNumber
	}
	events, err := tracker.Track(ctx, air.TrackRequest{
		AWB: awb, Origin: sh.OriginPort, Destination: sh.DestinationPort, Flight: flight, ETD: sh.ETD, ETA: sh.ETA,
	})
	if err != nil {
		log.Printf("[AirTracking] %s failed for shipment %d: %v", tracker.Name(), sh.ID, err)
		return &spec.TrackingRefreshResult{
			Success: true, DataFreshness: spec.TrackingFreshnessStale, LastUpdatedAt: &now, UsedFallback: true,
			Message: "The airline did not answer. Existing tracking history is kept; try again later.",
		}, nil
	}
	if len(events) == 0 {
		return &spec.TrackingRefreshResult{
			Success: true, DataFreshness: spec.TrackingFreshnessRecent, LastUpdatedAt: &now,
			Message: fmt.Sprintf("Checked AWB %s. No air waybill events yet.", awb),
		}, nil
	}

	tx, err := e.db.BeginTxx(ctx, nil)
	if err != nil {
		return nil, fmt.Errorf("begin air tracking transaction: %w", err)
	}
	defer tx.Rollback()

	newEvents := 0
	newStatus := sh.Status
	var statusEvent air.TrackEvent
	for _, ev := range events {
		milestone := air.Milestone(ev.Code, ev.Airport, sh.DestinationPort)
		text := fmt.Sprintf("%s · %s %s", ev.Code, ev.Description, ev.Airport)
		if ev.Flight != "" {
			text += " on " + ev.Flight
		}
		payload, _ := json.Marshal(ev)
		eventID := fmt.Sprintf("%s-%s-%s-%d", awb, ev.Code, ev.Airport, ev.Time.Unix())
		res, err := tx.ExecContext(ctx, `
			INSERT INTO carrier_tracking_events (
				org_id, event_id, source_type, carrier_scac, mbl_number, milestone_code, event_time,
				location, raw_description, raw_payload, shipment_id, matching_status, processing_status, created_at, updated_at
			) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'MATCHED', 'PROCESSED', NOW(), NOW())
			ON DUPLICATE KEY UPDATE updated_at = updated_at`,
			orgID, eventID, tracker.Name(), sh.CarrierSCAC, awb, milestone, ev.Time,
			ev.Airport, text, string(payload), sh.ID)
		if err != nil {
			return nil, fmt.Errorf("store air event: %w", err)
		}
		if n, _ := res.RowsAffected(); n == 1 {
			newEvents++
		}

		// Complete the planned milestone once, keeping the first actual time.
		// Departure also starts the in-transit step, which a direct flight never reports separately.
		targets := []string{milestone}
		if milestone == spec.DEPARTED {
			targets = append(targets, spec.IN_TRANSIT)
		}
		for _, code := range targets {
			if _, err := tx.ExecContext(ctx, `
				UPDATE shipment_milestones SET status = 'COMPLETED', actual_date = ?, location = ?, source_event_id = ?, updated_at = NOW()
				WHERE shipment_id = ? AND milestone_code = ? AND status <> 'COMPLETED'`,
				ev.Time, ev.Airport, eventID, sh.ID, code); err != nil {
				return nil, fmt.Errorf("update milestone: %w", err)
			}
		}
		if ShouldAdvanceStatus(newStatus, milestone) {
			newStatus = milestone
		}
		if milestone == newStatus {
			statusEvent = ev
		}
	}

	if _, err := tx.ExecContext(ctx, `UPDATE shipments SET status = ?, updated_at = NOW() WHERE id = ? AND org_id = ?`,
		newStatus, sh.ID, orgID); err != nil {
		return nil, fmt.Errorf("update shipment status: %w", err)
	}
	if err := tx.Commit(); err != nil {
		return nil, fmt.Errorf("commit air tracking: %w", err)
	}

	if newEvents > 0 {
		_ = e.repo.CreateActivity(ctx, orgID, "SHIPMENT", sh.ID, spec.SHIPMENT_TRACKING_REFRESHED,
			fmt.Sprintf("%d new air waybill events for AWB %s", newEvents, awb), actor)
	}
	if newStatus != sh.Status {
		_ = e.repo.CreateActivity(ctx, orgID, "SHIPMENT", sh.ID, spec.SHIPMENT_STATUS_UPDATED,
			fmt.Sprintf("Status moved to %s from air waybill events", newStatus), actor)
		e.emailAirStatus(ctx, orgID, sh, newStatus, statusEvent, awb, tracker.Name() == "AIR_SIMULATED", actor)
	}
	e.reportAirDelays(ctx, orgID, sh, events, awb, tracker.Name() == "AIR_SIMULATED", actor)

	freshness := spec.TrackingFreshnessLive
	msg := fmt.Sprintf("Checked AWB %s: %d events, %d new.", awb, len(events), newEvents)
	if tracker.Name() == "AIR_SIMULATED" {
		freshness = spec.TrackingFreshnessRecent
		msg += " These are simulated events (development only)."
	}
	return &spec.TrackingRefreshResult{
		Success: true, DataFreshness: freshness, LastUpdatedAt: &now, NewEvents: newEvents, Message: msg,
	}, nil
}
