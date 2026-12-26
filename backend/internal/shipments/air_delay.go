package shipments

import (
	"context"
	"fmt"
	"strings"
	"time"

	"github.com/freel/backend/internal/air"
	"github.com/freel/backend/internal/shipments/spec"
)

// airDelayTolerance: airlines often move a flight by an hour or so; only a bigger slip is worth telling the customer.
const airDelayTolerance = 2 * time.Hour

// airDelay is one way an air shipment is running late. Kind is the de-duplication key:
// each kind is recorded and emailed at most once per shipment.
type airDelay struct {
	Kind     string // AIR-DEP-LATE or AIR-ARR-LATE
	ExType   string // shipment problem category
	Late     time.Duration
	Happened bool // true: the late departure or arrival already took place; false: it is overdue
}

// airDelays compares the airline's events with the planned departure (ETD) and arrival (ETA).
func airDelays(sh *spec.Shipment, events []air.TrackEvent, now time.Time) []airDelay {
	var dep, arr *air.TrackEvent
	for i := range events {
		ev := &events[i]
		switch strings.ToUpper(ev.Code) {
		case "DEP":
			if dep == nil || ev.Time.Before(dep.Time) {
				dep = ev
			}
		case "ARR", "RCF", "NFD", "DLV":
			if air.Milestone(ev.Code, ev.Airport, sh.DestinationPort) == spec.IN_TRANSIT {
				continue // arrival at a transit airport
			}
			if arr == nil || ev.Time.Before(arr.Time) {
				arr = ev
			}
		}
	}
	var out []airDelay
	if sh.ETD != nil {
		if dep != nil && dep.Time.Sub(*sh.ETD) > airDelayTolerance {
			out = append(out, airDelay{"AIR-DEP-LATE", spec.ExceptionCategoryETDDelay, dep.Time.Sub(*sh.ETD), true})
		} else if dep == nil && now.Sub(*sh.ETD) > airDelayTolerance {
			out = append(out, airDelay{"AIR-DEP-LATE", spec.ExceptionCategoryETDDelay, now.Sub(*sh.ETD), false})
		}
	}
	if sh.ETA != nil {
		if arr != nil && arr.Time.Sub(*sh.ETA) > airDelayTolerance {
			out = append(out, airDelay{"AIR-ARR-LATE", spec.ExceptionCategoryETADelay, arr.Time.Sub(*sh.ETA), true})
		} else if arr == nil && now.Sub(*sh.ETA) > airDelayTolerance {
			out = append(out, airDelay{"AIR-ARR-LATE", spec.ExceptionCategoryETADelay, now.Sub(*sh.ETA), false})
		}
	}
	return out
}

// reportAirDelays records each new delay as a shipment problem and emails the customer once.
// The problem's unique key (shipment, type, source) makes a repeat refresh a no-op.
func (e *CarrierTrackingEngine) reportAirDelays(ctx context.Context, orgID int64, sh *spec.Shipment, events []air.TrackEvent, awb string, simulated bool, actor string) {
	for _, d := range airDelays(sh, events, time.Now().UTC()) {
		title, text := airDelayText(sh, d)
		kind := d.Kind
		ex := &spec.ShipmentException{
			OrgID: orgID, ShipmentID: sh.ID, ExceptionType: d.ExType, Severity: spec.ExceptionSeverityHigh,
			Status: spec.ExceptionStatusOpen, Title: title, Description: &text, SourceEventID: &kind,
		}
		if err := e.repo.CreateException(ctx, ex); err != nil {
			continue // already recorded (and emailed) on an earlier refresh, or not saved: never email without a record
		}
		e.emailCustomer(ctx, orgID, sh, simulated, actor, "Delay", func(to airStatusRecipient) (string, string) {
			return airDelayEmail(sh, d, title, text, awb, to)
		})
	}
}

func airDelayText(sh *spec.Shipment, d airDelay) (string, string) {
	late := formatLate(d.Late)
	switch {
	case d.Kind == "AIR-DEP-LATE" && d.Happened:
		return "Flight departed late", fmt.Sprintf("The flight left %s %s later than planned.", sh.OriginPort, late)
	case d.Kind == "AIR-DEP-LATE":
		return "Flight has not departed yet", fmt.Sprintf("The flight was due to leave %s %s ago and has not departed yet.", sh.OriginPort, late)
	case d.Happened:
		return "Flight arrived late", fmt.Sprintf("The flight reached %s %s later than planned.", sh.DestinationPort, late)
	default:
		return "Arrival is running late", fmt.Sprintf("The shipment was due at %s %s ago and has not arrived yet.", sh.DestinationPort, late)
	}
}

func formatLate(d time.Duration) string {
	h := int(d.Round(time.Hour).Hours())
	if h < 48 {
		return fmt.Sprintf("%d hours", h)
	}
	return fmt.Sprintf("%d days", (h+12)/24)
}

func airDelayEmail(sh *spec.Shipment, d airDelay, title, text, awb string, to airStatusRecipient) (string, string) {
	ref := fmt.Sprintf("SH-%d", sh.ID)
	subject := fmt.Sprintf("Delay on your air shipment %s (%s → %s): %s", ref, sh.OriginPort, sh.DestinationPort, strings.ToLower(title))
	name := strings.TrimSpace(to.Contact)
	if name == "" {
		name = "there"
	}
	var b strings.Builder
	fmt.Fprintf(&b, "Hello %s,\n\n", name)
	fmt.Fprintf(&b, "There is a delay on your air shipment %s from %s to %s. %s\n\n", ref, sh.OriginPort, sh.DestinationPort, text)
	fmt.Fprintf(&b, "Air waybill: %s\n", awb)
	if sh.FlightNumber != nil && *sh.FlightNumber != "" {
		fmt.Fprintf(&b, "Flight: %s\n", *sh.FlightNumber)
	}
	if d.Kind == "AIR-DEP-LATE" && sh.ETD != nil {
		fmt.Fprintf(&b, "Planned departure: %s UTC\n", sh.ETD.UTC().Format("2 Jan 2006, 15:04"))
	}
	if sh.ETA != nil {
		fmt.Fprintf(&b, "Planned arrival: %s UTC\n", sh.ETA.UTC().Format("2 Jan 2006, 15:04"))
	}
	b.WriteString("\nWe are following it with the airline and will update you.\n\n")
	if to.OrgName != "" {
		fmt.Fprintf(&b, "Regards,\n%s\n", to.OrgName)
	}
	return subject, b.String()
}
