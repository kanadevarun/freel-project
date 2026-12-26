package shipments

import (
	"context"
	"database/sql"
	"encoding/json"
	"errors"
	"fmt"
	"net/http"
	"strings"
	"time"

	"github.com/freel/backend/internal/air"
	"github.com/freel/backend/internal/middleware"
	"github.com/freel/backend/internal/shipments/spec"
	"github.com/freel/backend/internal/svcerror"
	"github.com/go-kit/kit/endpoint"
)

// AirDetails is what the shipment page edits for an air shipment: the master and
// house air waybills and the flights, in order.
type AirDetails struct {
	MAWB string          `json:"mawb"`
	HAWB string          `json:"hawb"`
	Legs []air.FlightLeg `json:"legs"`
}

type airDetailsRequest struct {
	ShipmentID int64
	Body       *AirDetails
}

// errAirRule carries a rule's own plain message to the browser.
type errAirRule struct{ msg string }

func (e errAirRule) Error() string { return e.msg }

var errNotAirShipment = errAirRule{"only air shipments have air waybills and flights"}

type flightLegRow struct {
	Flight string     `db:"flight_number"`
	From   string     `db:"origin_airport"`
	To     string     `db:"destination_airport"`
	ETD    *time.Time `db:"etd"`
	ETA    *time.Time `db:"eta"`
}

func (s *serviceImpl) GetAirDetails(ctx context.Context, orgID, shipmentID int64) (*AirDetails, error) {
	sh, err := s.repo.GetShipmentByID(ctx, orgID, shipmentID)
	if err != nil {
		return nil, err
	}
	if sh == nil {
		return nil, sql.ErrNoRows
	}
	if !isAirShipment(sh) {
		return nil, errNotAirShipment
	}
	var rows []flightLegRow
	if err := s.db.SelectContext(ctx, &rows, `
		SELECT flight_number, origin_airport, destination_airport, etd, eta
		FROM shipment_flight_legs WHERE org_id = ? AND shipment_id = ? ORDER BY leg_no`, orgID, shipmentID); err != nil {
		return nil, err
	}
	d := &AirDetails{Legs: make([]air.FlightLeg, 0, len(rows))}
	if sh.MBLNumber != nil {
		d.MAWB = *sh.MBLNumber
	}
	if sh.HBLNumber != nil {
		d.HAWB = *sh.HBLNumber
	}
	for _, r := range rows {
		d.Legs = append(d.Legs, air.FlightLeg{Flight: r.Flight, From: r.From, To: r.To, ETD: r.ETD, ETA: r.ETA})
	}
	// A shipment booked before legs existed has only its single flight.
	if len(d.Legs) == 0 && sh.FlightNumber != nil && *sh.FlightNumber != "" {
		d.Legs = append(d.Legs, air.FlightLeg{Flight: *sh.FlightNumber, From: sh.OriginPort, To: sh.DestinationPort, ETD: sh.ETD, ETA: sh.ETA})
	}
	return d, nil
}

// UpdateAirDetails saves the air waybills and flights in one transaction. Empty
// MAWB or HAWB clears it; the list of legs replaces the old one.
func (s *serviceImpl) UpdateAirDetails(ctx context.Context, orgID, shipmentID int64, in *AirDetails, actor string) (*AirDetails, error) {
	sh, err := s.repo.GetShipmentByID(ctx, orgID, shipmentID)
	if err != nil {
		return nil, err
	}
	if sh == nil {
		return nil, sql.ErrNoRows
	}
	if !isAirShipment(sh) {
		return nil, errNotAirShipment
	}
	var mawb, hawb, firstFlight *string
	if v := strings.TrimSpace(in.MAWB); v != "" {
		n, err := air.NormalizeAWB(v)
		if err != nil {
			return nil, errAirRule{"master " + err.Error()}
		}
		mawb = &n
	}
	if v := strings.TrimSpace(in.HAWB); v != "" {
		n, err := air.NormalizeHAWB(v)
		if err != nil {
			return nil, errAirRule{err.Error()}
		}
		hawb = &n
	}
	legs, err := air.ValidateLegs(sh.OriginPort, sh.DestinationPort, in.Legs)
	if err != nil {
		return nil, errAirRule{err.Error()}
	}
	if len(legs) > 0 {
		firstFlight = &legs[0].Flight
	}

	tx, err := s.db.BeginTxx(ctx, nil)
	if err != nil {
		return nil, err
	}
	defer tx.Rollback()
	// shortcut: shipment ETD/ETA stay the planned times; leg times do not move them. Copy the first/last leg's times over if forwarders expect that.
	if _, err := tx.ExecContext(ctx, `UPDATE shipments SET mbl_number = ?, hbl_number = ?, flight_number = ?, updated_at = NOW() WHERE id = ? AND org_id = ?`,
		mawb, hawb, firstFlight, shipmentID, orgID); err != nil {
		return nil, err
	}
	if _, err := tx.ExecContext(ctx, `DELETE FROM shipment_flight_legs WHERE org_id = ? AND shipment_id = ?`, orgID, shipmentID); err != nil {
		return nil, err
	}
	for i, l := range legs {
		if _, err := tx.ExecContext(ctx, `
			INSERT INTO shipment_flight_legs (org_id, shipment_id, leg_no, flight_number, origin_airport, destination_airport, etd, eta)
			VALUES (?, ?, ?, ?, ?, ?, ?, ?)`, orgID, shipmentID, i+1, l.Flight, l.From, l.To, l.ETD, l.ETA); err != nil {
			return nil, err
		}
	}
	if err := tx.Commit(); err != nil {
		return nil, err
	}
	route := make([]string, 0, len(legs)+1)
	for i, l := range legs {
		if i == 0 {
			route = append(route, l.From)
		}
		route = append(route, l.To)
	}
	note := "Air details updated"
	if len(route) > 0 {
		note += ": " + strings.Join(route, " → ")
	}
	_ = s.repo.CreateActivity(ctx, orgID, "SHIPMENT", shipmentID, spec.SHIPMENT_STATUS_UPDATED, note, actor)
	return s.GetAirDetails(ctx, orgID, shipmentID)
}

func airDetailsError(err error) error {
	var rule errAirRule
	switch {
	case errors.As(err, &rule):
		return &svcerror.ServiceError{Code: svcerror.ErrInvalidArgument, Message: rule.msg}
	case errors.Is(err, sql.ErrNoRows):
		return svcerror.NewServiceError(svcerror.ErrResourceNotFound)
	}
	return svcerror.WrapServiceError(svcerror.ErrInternal, err)
}

func makeGetAirDetailsEP(svc Service) endpoint.Endpoint {
	return func(ctx context.Context, request interface{}) (interface{}, error) {
		req := request.(*airDetailsRequest)
		orgID, err := getOrgID(ctx)
		if err != nil {
			return nil, err
		}
		d, err := svc.GetAirDetails(ctx, orgID, req.ShipmentID)
		if err != nil {
			return nil, airDetailsError(err)
		}
		return &spec.APIResponse{Success: true, Data: d}, nil
	}
}

func makeUpdateAirDetailsEP(svc Service) endpoint.Endpoint {
	return func(ctx context.Context, request interface{}) (interface{}, error) {
		req := request.(*airDetailsRequest)
		orgID, err := getOrgID(ctx)
		if err != nil {
			return nil, err
		}
		d, err := svc.UpdateAirDetails(ctx, orgID, req.ShipmentID, req.Body, actorName(ctx))
		if err != nil {
			return nil, airDetailsError(err)
		}
		return &spec.APIResponse{Success: true, Message: "Air details saved", Data: d}, nil
	}
}

func decodeAirDetailsRequest(_ context.Context, r *http.Request) (interface{}, error) {
	id, err := getIDFromVars(r)
	if err != nil {
		return nil, err
	}
	req := &airDetailsRequest{ShipmentID: id}
	if r.Method != http.MethodGet {
		req.Body = &AirDetails{}
		if err := json.NewDecoder(http.MaxBytesReader(nil, r.Body, 64<<10)).Decode(req.Body); err != nil {
			return nil, &svcerror.ServiceError{Code: svcerror.ErrInvalidArgument, Message: fmt.Sprintf("could not read air details: %v", err)}
		}
	}
	return req, nil
}

// actorName names the signed-in user the way the other shipment endpoints do.
func actorName(ctx context.Context) string {
	userCtx, ok := middleware.GetUserContext(ctx)
	if !ok || userCtx.UserID <= 0 {
		return "Operations Team"
	}
	if userCtx.Role != "" {
		return fmt.Sprintf("User #%d (%s)", userCtx.UserID, userCtx.Role)
	}
	return fmt.Sprintf("User #%d", userCtx.UserID)
}
