package shipments

import (
	"context"
	"errors"
	"strings"
	"testing"
	"time"

	"github.com/DATA-DOG/go-sqlmock"
	"github.com/freel/backend/internal/air"
	"github.com/freel/backend/internal/shipments/spec"
	"github.com/jmoiron/sqlx"
)

func TestAirDelays(t *testing.T) {
	etd := time.Date(2026, 12, 25, 2, 0, 0, 0, time.UTC)
	eta := etd.Add(8 * time.Hour)
	sh := &spec.Shipment{ID: 1, OriginPort: "DEL", DestinationPort: "FRA", ETD: &etd, ETA: &eta}
	ev := func(code, airport string, at time.Time) air.TrackEvent {
		return air.TrackEvent{Code: code, Airport: airport, Time: at}
	}

	cases := []struct {
		name   string
		events []air.TrackEvent
		now    time.Time
		want   string // kinds, with "+" for happened and "?" for overdue
	}{
		{"on time", []air.TrackEvent{ev("DEP", "DEL", etd.Add(time.Hour)), ev("ARR", "FRA", eta.Add(time.Hour))}, eta.Add(3 * time.Hour), ""},
		{"exactly at tolerance is on time", []air.TrackEvent{ev("DEP", "DEL", etd.Add(2*time.Hour))}, etd.Add(3 * time.Hour), ""},
		{"departed late", []air.TrackEvent{ev("DEP", "DEL", etd.Add(5*time.Hour))}, etd.Add(6 * time.Hour), "AIR-DEP-LATE+"},
		{"not departed, overdue", nil, etd.Add(3 * time.Hour), "AIR-DEP-LATE?"},
		{"not departed, not yet overdue", nil, etd.Add(time.Hour), ""},
		{"arrived late", []air.TrackEvent{ev("DEP", "DEL", etd), ev("ARR", "FRA", eta.Add(6*time.Hour))}, eta.Add(7 * time.Hour), "AIR-ARR-LATE+"},
		{"transit arrival is not the destination", []air.TrackEvent{ev("DEP", "DEL", etd), ev("ARR", "DOH", eta.Add(-4*time.Hour))}, eta.Add(3 * time.Hour), "AIR-ARR-LATE?"},
		{"both late", []air.TrackEvent{ev("DEP", "DEL", etd.Add(4*time.Hour)), ev("ARR", "FRA", eta.Add(4*time.Hour))}, eta.Add(5 * time.Hour), "AIR-DEP-LATE+,AIR-ARR-LATE+"},
	}
	for _, tc := range cases {
		t.Run(tc.name, func(t *testing.T) {
			var got []string
			for _, d := range airDelays(sh, tc.events, tc.now) {
				mark := "?"
				if d.Happened {
					mark = "+"
				}
				got = append(got, d.Kind+mark)
			}
			if g := strings.Join(got, ","); g != tc.want {
				t.Fatalf("got %q, want %q", g, tc.want)
			}
		})
	}
	if formatLate(5*time.Hour) != "5 hours" || formatLate(73*time.Hour) != "3 days" {
		t.Errorf("formatLate: %q %q", formatLate(5*time.Hour), formatLate(73*time.Hour))
	}
}

func TestReportAirDelaysEmailsOnce(t *testing.T) {
	etd := time.Now().UTC().Add(-10 * time.Hour)
	flight := "QR 557"
	sh := &spec.Shipment{ID: 507, OriginPort: "DEL", DestinationPort: "DOH", ETD: &etd, FlightNumber: &flight}
	late := []air.TrackEvent{{Code: "DEP", Airport: "DEL", Time: etd.Add(6 * time.Hour)}}

	for _, tc := range []struct {
		name      string
		duplicate bool
		wantSent  bool
	}{
		{"first refresh records the problem and emails", false, true},
		{"later refresh finds it recorded and stays quiet", true, false},
	} {
		t.Run(tc.name, func(t *testing.T) {
			raw, mock, err := sqlmock.New()
			if err != nil {
				t.Fatal(err)
			}
			defer raw.Close()
			db := sqlx.NewDb(raw, "mysql")
			mailer := &fakeMailer{}
			e := &CarrierTrackingEngine{db: db, repo: NewRepository(db), mailer: mailer}

			ins := mock.ExpectExec("INSERT INTO shipment_exceptions")
			if tc.duplicate {
				ins.WillReturnError(errors.New("Error 1062: Duplicate entry for key 'uq_exception_type_shipment'"))
			} else {
				ins.WillReturnResult(sqlmock.NewResult(9, 1))
				mock.ExpectQuery("customer_status_emails = TRUE").WithArgs(int64(507), int64(1)).
					WillReturnRows(sqlmock.NewRows([]string{"contact_email", "contact_name", "org_name"}).AddRow("r.verma@example.com", "Rahul", "Freel Global Logistics"))
				mock.ExpectExec("INSERT INTO activities").WillReturnResult(sqlmock.NewResult(1, 1))
			}

			e.reportAirDelays(context.Background(), 1, sh, late, "157-12345675", false, "test")

			if sent := len(mailer.to) == 1; sent != tc.wantSent {
				t.Fatalf("sent = %v, want %v", sent, tc.wantSent)
			}
			if tc.wantSent {
				if !strings.Contains(mailer.subject[0], "Delay on your air shipment SH-507 (DEL → DOH): flight departed late") {
					t.Errorf("subject = %q", mailer.subject[0])
				}
				for _, want := range []string{"Hello Rahul", "left DEL 6 hours later than planned", "Air waybill: 157-12345675", "Flight: QR 557", "Freel Global Logistics"} {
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
