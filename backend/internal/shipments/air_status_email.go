package shipments

import (
	"context"
	"database/sql"
	"errors"
	"fmt"
	"log"
	"strings"

	"github.com/freel/backend/internal/air"
	"github.com/freel/backend/internal/shipments/spec"
)

// StatusMailer sends one plain-text email; the notifications email service satisfies it.
type StatusMailer interface {
	SendEmail(ctx context.Context, to, subject, body string) error
}

var airStatusPhrase = map[string]string{
	spec.DEPARTED:  "has departed",
	spec.ARRIVED:   "has arrived",
	spec.DELIVERED: "has been delivered",
}

var airStatusLabel = map[string]string{spec.DEPARTED: "Departed", spec.ARRIVED: "Arrived", spec.DELIVERED: "Delivered"}

type airStatusRecipient struct {
	Email   string `db:"contact_email"`
	Contact string `db:"contact_name"`
	OrgName string `db:"org_name"`
}

// emailAirStatus tells the shipment's customer about a new air status, once per status
// (statuses only move forward).
func (e *CarrierTrackingEngine) emailAirStatus(ctx context.Context, orgID int64, sh *spec.Shipment, status string, ev air.TrackEvent, awb string, simulated bool, actor string) {
	phrase, ok := airStatusPhrase[status]
	if !ok {
		return
	}
	e.emailCustomer(ctx, orgID, sh, simulated, actor, "Status", func(to airStatusRecipient) (string, string) {
		return airStatusEmail(sh, status, phrase, ev, awb, to)
	})
}

// emailCustomer sends one email to the shipment's customer, only when the company switched
// customer status emails on and the customer has not opted out. Simulated events never
// reach a real customer. Failures are logged and noted on the shipment, never returned:
// a missed email must not undo tracking that was already saved.
func (e *CarrierTrackingEngine) emailCustomer(ctx context.Context, orgID int64, sh *spec.Shipment, simulated bool, actor, kind string, build func(airStatusRecipient) (string, string)) {
	if e.mailer == nil {
		return
	}
	var to airStatusRecipient
	err := e.db.GetContext(ctx, &to, `
		SELECT c.contact_email, COALESCE(c.contact_name, '') AS contact_name, COALESCE(o.name, '') AS org_name
		FROM shipments s
		JOIN rfqs r ON r.id = s.rfq_id AND r.org_id = s.org_id
		JOIN customers c ON c.id = r.customer_id AND c.org_id = s.org_id
		JOIN organizations o ON o.id = s.org_id
		JOIN org_notification_preferences p ON p.org_id = s.org_id AND p.customer_status_emails = TRUE
		LEFT JOIN customer_communication_preferences cp ON cp.org_id = s.org_id AND cp.customer_id = c.id
		WHERE s.id = ? AND s.org_id = ? AND COALESCE(cp.opt_out, FALSE) = FALSE
			AND c.contact_email IS NOT NULL AND c.contact_email <> ''`, sh.ID, orgID)
	if errors.Is(err, sql.ErrNoRows) {
		return // switched off, opted out, or no customer email
	}
	if err != nil {
		log.Printf("[AirStatusEmail] recipient lookup failed for shipment %d: %v", sh.ID, err)
		return
	}

	subject, body := build(to)
	if simulated {
		_ = e.repo.CreateActivity(ctx, orgID, "SHIPMENT", sh.ID, spec.SHIPMENT_STATUS_UPDATED,
			fmt.Sprintf("%s email to %s not sent: tracking events are simulated (development only)", kind, to.Email), actor)
		return
	}
	if err := e.mailer.SendEmail(ctx, to.Email, subject, body); err != nil {
		log.Printf("[AirStatusEmail] send failed for shipment %d: %v", sh.ID, err)
		_ = e.repo.CreateActivity(ctx, orgID, "SHIPMENT", sh.ID, spec.SHIPMENT_STATUS_UPDATED,
			fmt.Sprintf("%s email to %s failed to send", kind, to.Email), actor)
		return
	}
	_ = e.repo.CreateActivity(ctx, orgID, "SHIPMENT", sh.ID, spec.SHIPMENT_STATUS_UPDATED,
		fmt.Sprintf("%s email sent to %s: %s", kind, to.Email, subject), actor)
}

func airStatusEmail(sh *spec.Shipment, status, phrase string, ev air.TrackEvent, awb string, to airStatusRecipient) (string, string) {
	ref := fmt.Sprintf("SH-%d", sh.ID)
	subject := fmt.Sprintf("Your air shipment %s (%s → %s) %s", ref, sh.OriginPort, sh.DestinationPort, phrase)
	name := strings.TrimSpace(to.Contact)
	if name == "" {
		name = "there"
	}
	var b strings.Builder
	fmt.Fprintf(&b, "Hello %s,\n\n", name)
	fmt.Fprintf(&b, "Your air shipment %s from %s to %s %s.\n\n", ref, sh.OriginPort, sh.DestinationPort, phrase)
	fmt.Fprintf(&b, "Air waybill: %s\n", awb)
	if sh.FlightNumber != nil && *sh.FlightNumber != "" {
		fmt.Fprintf(&b, "Flight: %s\n", *sh.FlightNumber)
	}
	where := ""
	if ev.Airport != "" {
		where = " at " + ev.Airport
	}
	fmt.Fprintf(&b, "Status: %s%s, %s UTC\n\n", airStatusLabel[status], where, ev.Time.UTC().Format("2 Jan 2006, 15:04"))
	if sh.ETA != nil && status != spec.DELIVERED {
		fmt.Fprintf(&b, "Planned arrival: %s\n\n", sh.ETA.UTC().Format("2 Jan 2006"))
	}
	if to.OrgName != "" {
		fmt.Fprintf(&b, "Regards,\n%s\n", to.OrgName)
	}
	return subject, b.String()
}
