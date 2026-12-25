package shipments

import (
	"context"
	"strings"
	"testing"
	"time"

	"github.com/DATA-DOG/go-sqlmock"
	"github.com/freel/backend/internal/air"
	"github.com/freel/backend/internal/shipments/spec"
	"github.com/jmoiron/sqlx"
)

type fakeMailer struct{ to, subject, body []string }

func (f *fakeMailer) SendEmail(_ context.Context, to, subject, body string) error {
	f.to, f.subject, f.body = append(f.to, to), append(f.subject, subject), append(f.body, body)
	return nil
}

func TestEmailAirStatus(t *testing.T) {
	flight := "LH 761"
	sh := &spec.Shipment{ID: 494, OriginPort: "DEL", DestinationPort: "FRA", FlightNumber: &flight}
	ev := air.TrackEvent{Code: "DEP", Airport: "DEL", Time: time.Date(2026, 12, 25, 2, 0, 0, 0, time.UTC)}
	recipient := []string{"contact_email", "contact_name", "org_name"}

	cases := []struct {
		name      string
		status    string
		simulated bool
		found     bool
		wantSent  bool
		wantNote  string
	}{
		{"departed is emailed", spec.DEPARTED, false, true, true, "Status email sent to r.verma@example.com"},
		{"switched off or opted out sends nothing", spec.DEPARTED, false, false, false, ""},
		{"simulated events never reach a customer", spec.DEPARTED, true, true, false, "not sent: tracking events are simulated"},
		{"booked is not a customer email", spec.BOOKED, false, true, false, ""},
	}
	for _, tc := range cases {
		t.Run(tc.name, func(t *testing.T) {
			raw, mock, err := sqlmock.New()
			if err != nil {
				t.Fatal(err)
			}
			defer raw.Close()
			db := sqlx.NewDb(raw, "mysql")
			mailer := &fakeMailer{}
			e := &CarrierTrackingEngine{db: db, repo: NewRepository(db), mailer: mailer}

			if tc.status != spec.BOOKED {
				q := mock.ExpectQuery("customer_status_emails = TRUE").WithArgs(int64(494), int64(1))
				if tc.found {
					q.WillReturnRows(sqlmock.NewRows(recipient).AddRow("r.verma@example.com", "Rahul", "Freel Global Logistics"))
				} else {
					q.WillReturnRows(sqlmock.NewRows(recipient))
				}
			}
			if tc.wantNote != "" {
				mock.ExpectExec("INSERT INTO activities").
					WithArgs(int64(1), "SHIPMENT", int64(494), spec.SHIPMENT_STATUS_UPDATED, sqlmock.AnyArg(), sqlmock.AnyArg()).
					WillReturnResult(sqlmock.NewResult(1, 1))
			}

			e.emailAirStatus(context.Background(), 1, sh, tc.status, ev, "020-12345686", tc.simulated, "test")

			if sent := len(mailer.to) == 1; sent != tc.wantSent {
				t.Fatalf("sent = %v, want %v", sent, tc.wantSent)
			}
			if tc.wantSent {
				if !strings.Contains(mailer.subject[0], "SH-494 (DEL → FRA) has departed") {
					t.Errorf("subject = %q", mailer.subject[0])
				}
				for _, want := range []string{"Hello Rahul", "Air waybill: 020-12345686", "Flight: LH 761", "Status: Departed at DEL, 25 Dec 2026, 02:00 UTC", "Freel Global Logistics"} {
					if !strings.Contains(mailer.body[0], want) {
						t.Errorf("body missing %q:\n%s", want, mailer.body[0])
					}
				}
			}
			if err := mock.ExpectationsWereMet(); err != nil {
				t.Error(err)
			}
		})
	}
}
