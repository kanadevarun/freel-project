package domain

import (
	"fmt"
	"net/http"
	"regexp"
	"strings"
	"time"
)

// Standard regular expressions according to DCSA Commercial Schedules v1.0.3
var (
	unLocodeRegex             = regexp.MustCompile(`^[A-Z]{2}[A-Z2-9]{3}$`)
	vesselIMORegex            = regexp.MustCompile(`^\d{7,8}$`)
	universalServiceRefRegex  = regexp.MustCompile(`^SR\d{5}[A-Z]$`)
	universalVoyageRefRegex   = regexp.MustCompile(`^\d{2}[0-9A-Z]{2}[NEWSR]$`)
	dateRegex                 = regexp.MustCompile(`^\d{4}-\d{2}-\d{2}$`)
)

// Allowed enums per DCSA Commercial Schedules v1.0.3
const (
	ReceiptTypeCY  = "CY"  // Container yard (incl. rail ramp)
	ReceiptTypeSD  = "SD"  // Store Door
	ReceiptTypeCFS = "CFS" // Container Freight Station

	CargoTypeDry    = "DRY"
	CargoTypeReefer = "REEFER"
)

// ─────────────────────────────────────────────────────────────────────────────
// 1. Point to Point Routes Domain Models
// ─────────────────────────────────────────────────────────────────────────────

type PointToPointRoutesRequest struct {
	PlaceOfReceipt            string  `json:"placeOfReceipt"`
	PlaceOfDelivery           string  `json:"placeOfDelivery"`
	DepartureStartDate        string  `json:"departureStartDate,omitempty"`
	DepartureEndDate          string  `json:"departureEndDate,omitempty"`
	ArrivalStartDate          string  `json:"arrivalStartDate,omitempty"`
	ArrivalEndDate            string  `json:"arrivalEndDate,omitempty"`
	MaxTranshipment           *int    `json:"maxTranshipment,omitempty"`
	ReceiptTypeAtOrigin       string  `json:"receiptTypeAtOrigin,omitempty"`
	DeliveryTypeAtDestination string  `json:"deliveryTypeAtDestination,omitempty"`
	CargoType                 string  `json:"cargoType,omitempty"`
	Limit                     int     `json:"limit,omitempty"`
	Cursor                    string  `json:"cursor,omitempty"`
}

func (r *PointToPointRoutesRequest) Validate() error {
	// If cursor is provided, subsequent requests do not require placeOfReceipt/placeOfDelivery
	if strings.TrimSpace(r.Cursor) != "" {
		return nil
	}

	r.PlaceOfReceipt = strings.ToUpper(strings.TrimSpace(r.PlaceOfReceipt))
	if r.PlaceOfReceipt == "" {
		return NewIntegrationError("MSC", "VALIDATE", ErrCodeInvalidRequest, "placeOfReceipt (UNLocationCode) is mandatory when no cursor is provided", http.StatusBadRequest, false, nil)
	}
	if !unLocodeRegex.MatchString(r.PlaceOfReceipt) {
		return NewIntegrationError("MSC", "VALIDATE", ErrCodeInvalidRequest, fmt.Sprintf("placeOfReceipt '%s' is invalid; must be 5-character UNLocationCode matching pattern ^[A-Z]{2}[A-Z2-9]{3}$", r.PlaceOfReceipt), http.StatusBadRequest, false, nil)
	}

	r.PlaceOfDelivery = strings.ToUpper(strings.TrimSpace(r.PlaceOfDelivery))
	if r.PlaceOfDelivery == "" {
		return NewIntegrationError("MSC", "VALIDATE", ErrCodeInvalidRequest, "placeOfDelivery (UNLocationCode) is mandatory when no cursor is provided", http.StatusBadRequest, false, nil)
	}
	if !unLocodeRegex.MatchString(r.PlaceOfDelivery) {
		return NewIntegrationError("MSC", "VALIDATE", ErrCodeInvalidRequest, fmt.Sprintf("placeOfDelivery '%s' is invalid; must be 5-character UNLocationCode matching pattern ^[A-Z]{2}[A-Z2-9]{3}$", r.PlaceOfDelivery), http.StatusBadRequest, false, nil)
	}

	// Validate date exclusivity: departure date filters cannot be combined with arrival date filters
	hasDeparture := r.DepartureStartDate != "" || r.DepartureEndDate != ""
	hasArrival := r.ArrivalStartDate != "" || r.ArrivalEndDate != ""
	if hasDeparture && hasArrival {
		return NewIntegrationError("MSC", "VALIDATE", ErrCodeInvalidRequest, "invalid query: departure date filters (departureStartDate/departureEndDate) must not be mixed with arrival date filters (arrivalStartDate/arrivalEndDate)", http.StatusBadRequest, false, nil)
	}

	for _, d := range []struct {
		name, val string
	}{
		{"departureStartDate", r.DepartureStartDate},
		{"departureEndDate", r.DepartureEndDate},
		{"arrivalStartDate", r.ArrivalStartDate},
		{"arrivalEndDate", r.ArrivalEndDate},
	} {
		if d.val != "" && !dateRegex.MatchString(d.val) {
			return NewIntegrationError("MSC", "VALIDATE", ErrCodeInvalidRequest, fmt.Sprintf("%s '%s' must be in YYYY-MM-DD format", d.name, d.val), http.StatusBadRequest, false, nil)
		}
	}

	if r.MaxTranshipment != nil && *r.MaxTranshipment < 0 {
		return NewIntegrationError("MSC", "VALIDATE", ErrCodeInvalidRequest, "maxTranshipment must be a non-negative integer", http.StatusBadRequest, false, nil)
	}

	if r.ReceiptTypeAtOrigin != "" {
		r.ReceiptTypeAtOrigin = strings.ToUpper(strings.TrimSpace(r.ReceiptTypeAtOrigin))
		if r.ReceiptTypeAtOrigin != ReceiptTypeCY && r.ReceiptTypeAtOrigin != ReceiptTypeSD && r.ReceiptTypeAtOrigin != ReceiptTypeCFS {
			return NewIntegrationError("MSC", "VALIDATE", ErrCodeInvalidRequest, fmt.Sprintf("receiptTypeAtOrigin '%s' is invalid; allowed values: CY, SD, CFS", r.ReceiptTypeAtOrigin), http.StatusBadRequest, false, nil)
		}
	}

	if r.DeliveryTypeAtDestination != "" {
		r.DeliveryTypeAtDestination = strings.ToUpper(strings.TrimSpace(r.DeliveryTypeAtDestination))
		if r.DeliveryTypeAtDestination != ReceiptTypeCY && r.DeliveryTypeAtDestination != ReceiptTypeSD && r.DeliveryTypeAtDestination != ReceiptTypeCFS {
			return NewIntegrationError("MSC", "VALIDATE", ErrCodeInvalidRequest, fmt.Sprintf("deliveryTypeAtDestination '%s' is invalid; allowed values: CY, SD, CFS", r.DeliveryTypeAtDestination), http.StatusBadRequest, false, nil)
		}
	}

	if r.CargoType != "" {
		r.CargoType = strings.ToUpper(strings.TrimSpace(r.CargoType))
		if r.CargoType != CargoTypeDry && r.CargoType != CargoTypeReefer {
			return NewIntegrationError("MSC", "VALIDATE", ErrCodeInvalidRequest, fmt.Sprintf("cargoType '%s' is invalid; allowed values: DRY, REEFER", r.CargoType), http.StatusBadRequest, false, nil)
		}
	} else {
		r.CargoType = CargoTypeDry
	}

	if r.Limit <= 0 {
		r.Limit = 100
	}

	return nil
}

type PointToPointRoutesResult struct {
	CarrierCode             string                     `json:"carrier_code"`
	CarrierSCAC             string                     `json:"carrier_scac"`
	Solutions               []PointToPointRouteSolution `json:"solutions"`
	TotalSolutions          int                        `json:"total_solutions"`
	NextPageCursor          string                     `json:"next_page_cursor,omitempty"`
	HasMore                 bool                       `json:"has_more"`
	OriginalPlaceOfReceipt  string                     `json:"original_place_of_receipt,omitempty"`
	OriginalPlaceOfDelivery string                     `json:"original_place_of_delivery,omitempty"`
	QueriedAt               time.Time                  `json:"queried_at"`
}

type PointToPointRouteSolution struct {
	SolutionNumber            int32              `json:"solutionNumber" db:"solution_number"`
	PlaceOfReceipt            SchedulePlace      `json:"placeOfReceipt"`
	PlaceOfDelivery           SchedulePlace      `json:"placeOfDelivery"`
	ReceiptTypeAtOrigin       *string            `json:"receiptTypeAtOrigin,omitempty"`
	DeliveryTypeAtDestination *string            `json:"deliveryTypeAtDestination,omitempty"`
	TransitTime               *float64           `json:"transitTime,omitempty"`
	Legs                      []ScheduleLeg      `json:"legs"`
	CutOffTimes               []ScheduleCutOffTime `json:"cutOffTimes,omitempty"`
}

type ScheduleLeg struct {
	SequenceNumber    int32                  `json:"sequenceNumber"`
	Transport         ScheduleTransport      `json:"transport"`
	Departure         SchedulePlace          `json:"departure"`
	Arrival           SchedulePlace          `json:"arrival"`
	IntermediateCalls []ScheduleTransportCall `json:"intermediateCalls,omitempty"`
}

type ScheduleTransport struct {
	ModeOfTransport                string                   `json:"modeOfTransport"`
	Vessel                         *VesselDetails           `json:"vessel,omitempty"`
	PortVisitReference             *string                  `json:"portVisitReference,omitempty"`
	TransportCallReference         *string                  `json:"transportCallReference,omitempty"`
	CarrierServiceCode             *string                  `json:"carrierServiceCode,omitempty"`
	UniversalServiceReference      *string                  `json:"universalServiceReference,omitempty"`
	UniversalImportVoyageReference *string                  `json:"universalImportVoyageReference,omitempty"`
	UniversalExportVoyageReference *string                  `json:"universalExportVoyageReference,omitempty"`
	ServicePartners                *ServicePartnerDetails   `json:"servicePartners,omitempty"`
}

type VesselDetails struct {
	VesselIMONumber string `json:"vesselIMONumber,omitempty"`
	Name            string `json:"name,omitempty"`
	VesselName      string `json:"vesselName,omitempty"`
	CallSign        string `json:"callSign,omitempty"`
	FlagStateCode   string `json:"flagStateCode,omitempty"`
}

type ServicePartnerDetails struct {
	CarrierServiceName        string `json:"carrierServiceName,omitempty"`
	CarrierServiceCode        string `json:"carrierServiceCode,omitempty"`
	CarrierImportVoyageNumber string `json:"carrierImportVoyageNumber,omitempty"`
	CarrierExportVoyageNumber string `json:"carrierExportVoyageNumber,omitempty"`
}

type SchedulePlace struct {
	FacilityTypeCode *string           `json:"facilityTypeCode,omitempty"`
	Location         ScheduleLocation  `json:"location"`
	DateTime         string            `json:"dateTime"`
}

type ScheduleLocation struct {
	LocationName   string            `json:"locationName,omitempty"`
	UNLocationCode string            `json:"UNLocationCode"`
	Facility       *ScheduleFacility `json:"facility,omitempty"`
}

type ScheduleFacility struct {
	FacilityCode             string `json:"facilityCode,omitempty"`
	FacilityCodeListProvider string `json:"facilityCodeListProvider,omitempty"`
	FacilitySMDGCode         string `json:"facilitySMDGCode,omitempty"`
}

type ScheduleCutOffTime struct {
	CutOffDateTimeCode string `json:"cutOffDateTimeCode"`
	CutOffDateTime     string `json:"cutOffDateTime"`
}

type ScheduleTransportCall struct {
	TransportCallReference   string                 `json:"transportCallReference,omitempty"`
	CarrierImportVoyageNumber string                `json:"carrierImportVoyageNumber,omitempty"`
	CarrierExportVoyageNumber string                `json:"carrierExportVoyageNumber,omitempty"`
	Location                 ScheduleLocation       `json:"location"`
	Timestamps               []ScheduleTimestamp    `json:"timestamps,omitempty"`
	CutOffTimes              []ScheduleCutOffTime   `json:"cutOffTimes,omitempty"`
}

type ScheduleTimestamp struct {
	EventTypeCode        string `json:"eventTypeCode"`        // ARRI, DEPA
	EventClassifierCode  string `json:"eventClassifierCode"`  // PLN, EST, ACT
	EventDateTime        string `json:"eventDateTime"`
}

// ─────────────────────────────────────────────────────────────────────────────
// 2. Vessel Schedules Domain Models
// ─────────────────────────────────────────────────────────────────────────────

type VesselSchedulesRequest struct {
	VesselIMONumber           string `json:"vesselIMONumber,omitempty"`
	VesselName                string `json:"vesselName,omitempty"`
	CarrierServiceCode        string `json:"carrierServiceCode,omitempty"`
	UniversalServiceReference string `json:"universalServiceReference,omitempty"`
	CarrierVoyageNumber       string `json:"carrierVoyageNumber,omitempty"`
	UniversalVoyageReference  string `json:"universalVoyageReference,omitempty"`
	UNLocationCode            string `json:"UNLocationCode,omitempty"`
	FacilitySMDGCode          string `json:"facilitySMDGCode,omitempty"`
	VesselOperatorCarrierCode string `json:"vesselOperatorCarrierCode,omitempty"`
	StartDate                 string `json:"startDate,omitempty"`
	EndDate                   string `json:"endDate,omitempty"`
	Limit                     int    `json:"limit,omitempty"`
	Cursor                    string `json:"cursor,omitempty"`
}

func (r *VesselSchedulesRequest) Validate() error {
	if strings.TrimSpace(r.Cursor) != "" {
		return nil
	}

	// At least one identifying filter is required
	hasFilter := r.VesselIMONumber != "" || r.VesselName != "" || r.CarrierServiceCode != "" ||
		r.UniversalServiceReference != "" || r.CarrierVoyageNumber != "" || r.UniversalVoyageReference != "" ||
		r.UNLocationCode != "" || r.FacilitySMDGCode != "" || r.VesselOperatorCarrierCode != ""

	if !hasFilter {
		return NewIntegrationError("MSC", "VALIDATE", ErrCodeInvalidRequest, "vessel schedules search requires at least one identifying filter (vesselIMONumber, vesselName, carrierServiceCode, universalServiceReference, carrierVoyageNumber, UNLocationCode, etc.)", http.StatusBadRequest, false, nil)
	}

	if r.VesselIMONumber != "" && !vesselIMORegex.MatchString(r.VesselIMONumber) {
		return NewIntegrationError("MSC", "VALIDATE", ErrCodeInvalidRequest, fmt.Sprintf("vesselIMONumber '%s' is invalid; must be 7 or 8 digits", r.VesselIMONumber), http.StatusBadRequest, false, nil)
	}

	if r.UniversalServiceReference != "" && !universalServiceRefRegex.MatchString(r.UniversalServiceReference) {
		return NewIntegrationError("MSC", "VALIDATE", ErrCodeInvalidRequest, fmt.Sprintf("universalServiceReference '%s' is invalid; must match pattern ^SR\\d{5}[A-Z]$", r.UniversalServiceReference), http.StatusBadRequest, false, nil)
	}

	if r.UniversalVoyageReference != "" && !universalVoyageRefRegex.MatchString(r.UniversalVoyageReference) {
		return NewIntegrationError("MSC", "VALIDATE", ErrCodeInvalidRequest, fmt.Sprintf("universalVoyageReference '%s' is invalid; must match pattern ^\\d{2}[0-9A-Z]{2}[NEWSR]$", r.UniversalVoyageReference), http.StatusBadRequest, false, nil)
	}

	if r.UNLocationCode != "" {
		r.UNLocationCode = strings.ToUpper(strings.TrimSpace(r.UNLocationCode))
		if !unLocodeRegex.MatchString(r.UNLocationCode) {
			return NewIntegrationError("MSC", "VALIDATE", ErrCodeInvalidRequest, fmt.Sprintf("UNLocationCode '%s' is invalid; must be 5-character UNLocationCode", r.UNLocationCode), http.StatusBadRequest, false, nil)
		}
	}

	if r.StartDate != "" && !dateRegex.MatchString(r.StartDate) {
		return NewIntegrationError("MSC", "VALIDATE", ErrCodeInvalidRequest, fmt.Sprintf("startDate '%s' must be in YYYY-MM-DD format", r.StartDate), http.StatusBadRequest, false, nil)
	}
	if r.EndDate != "" && !dateRegex.MatchString(r.EndDate) {
		return NewIntegrationError("MSC", "VALIDATE", ErrCodeInvalidRequest, fmt.Sprintf("endDate '%s' must be in YYYY-MM-DD format", r.EndDate), http.StatusBadRequest, false, nil)
	}

	if r.Limit <= 0 {
		r.Limit = 100
	}

	return nil
}

type VesselSchedulesResult struct {
	CarrierCode    string                      `json:"carrier_code"`
	CarrierSCAC    string                      `json:"carrier_scac"`
	Schedules      []CommercialServiceSchedule `json:"schedules"`
	TotalSchedules int                         `json:"total_schedules"`
	NextPageCursor string                      `json:"next_page_cursor,omitempty"`
	HasMore        bool                        `json:"has_more"`
	QueriedAt      time.Time                   `json:"queried_at"`
}

type CommercialServiceSchedule struct {
	CarrierServiceName        string                     `json:"carrierServiceName,omitempty"`
	CarrierServiceCode        string                     `json:"carrierServiceCode,omitempty"`
	UniversalServiceReference string                     `json:"universalServiceReference,omitempty"`
	VesselSchedules           []CommercialVesselSchedule `json:"vesselSchedules"`
}

type CommercialVesselSchedule struct {
	Vessel         VesselDetails             `json:"vessel"`
	IsDummyVessel  bool                      `json:"isDummyVessel"`
	TransportCalls []ScheduleTransportCall   `json:"transportCalls"`
}

// ─────────────────────────────────────────────────────────────────────────────
// 3. Port Schedules Domain Models
// ─────────────────────────────────────────────────────────────────────────────

type PortSchedulesRequest struct {
	UNLocationCode string `json:"UNLocationCode"`
	Date           string `json:"date"`
	Limit          int    `json:"limit,omitempty"`
	Cursor         string `json:"cursor,omitempty"`
}

func (r *PortSchedulesRequest) Validate() error {
	if strings.TrimSpace(r.Cursor) != "" {
		return nil
	}

	r.UNLocationCode = strings.ToUpper(strings.TrimSpace(r.UNLocationCode))
	if r.UNLocationCode == "" {
		return NewIntegrationError("MSC", "VALIDATE", ErrCodeInvalidRequest, "UNLocationCode is mandatory when no cursor is provided", http.StatusBadRequest, false, nil)
	}
	if !unLocodeRegex.MatchString(r.UNLocationCode) {
		return NewIntegrationError("MSC", "VALIDATE", ErrCodeInvalidRequest, fmt.Sprintf("UNLocationCode '%s' is invalid; must be 5-character UNLocationCode matching pattern ^[A-Z]{2}[A-Z2-9]{3}$", r.UNLocationCode), http.StatusBadRequest, false, nil)
	}

	r.Date = strings.TrimSpace(r.Date)
	if r.Date == "" {
		return NewIntegrationError("MSC", "VALIDATE", ErrCodeInvalidRequest, "date is mandatory when no cursor is provided", http.StatusBadRequest, false, nil)
	}
	if !dateRegex.MatchString(r.Date) {
		return NewIntegrationError("MSC", "VALIDATE", ErrCodeInvalidRequest, fmt.Sprintf("date '%s' must be in YYYY-MM-DD format", r.Date), http.StatusBadRequest, false, nil)
	}

	if r.Limit <= 0 {
		r.Limit = 100
	}

	return nil
}

type PortSchedulesResult struct {
	CarrierCode        string         `json:"carrier_code"`
	CarrierSCAC        string         `json:"carrier_scac"`
	UNLocationCode     string         `json:"UNLocationCode,omitempty"`
	Date               string         `json:"date,omitempty"`
	Schedules          []PortSchedule `json:"schedules"`
	TotalPortSchedules int            `json:"total_port_schedules"`
	NextPageCursor     string         `json:"next_page_cursor,omitempty"`
	HasMore            bool           `json:"has_more"`
	QueriedAt          time.Time      `json:"queried_at"`
}

type PortSchedule struct {
	Location        ScheduleLocation             `json:"location"`
	VesselSchedules []PortScheduleVesselSchedule `json:"vesselSchedules"`
}

type PortScheduleVesselSchedule struct {
	Vessel          VesselDetails          `json:"vessel"`
	IsDummyVessel   bool                   `json:"isDummyVessel"`
	ServicePartners *ServicePartnerDetails `json:"servicePartners,omitempty"`
	Timestamps      []ScheduleTimestamp    `json:"timestamps,omitempty"`
}

// ─────────────────────────────────────────────────────────────────────────────
// 4. Persistence Records & Data Freshness (Migration 136)
// ─────────────────────────────────────────────────────────────────────────────

const (
	ScheduleTypeP2PRoutes     = "P2P_ROUTES"
	ScheduleTypePointToPoint  = ScheduleTypeP2PRoutes
	ScheduleTypePortSchedules = "PORT_SCHEDULES"
	ScheduleTypeVesselSched   = "VESSEL_SCHEDULES"

	DataStatusFresh   = "FRESH"
	DataStatusStale   = "STALE"
	DataStatusSyncing = "SYNCING"
	DataStatusFailed  = "FAILED"
	DataStatusNone    = "NONE"
)

// CarrierPointToPointRouteRecord represents a persisted Point-to-Point routing result in MySQL.
type CarrierPointToPointRouteRecord struct {
	ID                        int64                       `json:"id" db:"id"`
	OrgID                     int64                       `json:"org_id" db:"org_id"`
	CarrierIntegrationID      *int64                      `json:"carrier_integration_id,omitempty" db:"carrier_integration_id"`
	CarrierCode               string                      `json:"carrier_code" db:"carrier_code"`
	CarrierSCAC               string                      `json:"carrier_scac" db:"carrier_scac"`
	PlaceOfReceipt            string                      `json:"place_of_receipt" db:"place_of_receipt"`
	PlaceOfDelivery           string                      `json:"place_of_delivery" db:"place_of_delivery"`
	DepartureStartDate        *string                     `json:"departure_start_date,omitempty" db:"departure_start_date"`
	DepartureEndDate          *string                     `json:"departure_end_date,omitempty" db:"departure_end_date"`
	ArrivalStartDate          *string                     `json:"arrival_start_date,omitempty" db:"arrival_start_date"`
	ArrivalEndDate            *string                     `json:"arrival_end_date,omitempty" db:"arrival_end_date"`
	ReceiptTypeAtOrigin       *string                     `json:"receipt_type_at_origin,omitempty" db:"receipt_type_at_origin"`
	DeliveryTypeAtDestination *string                     `json:"delivery_type_at_destination,omitempty" db:"delivery_type_at_destination"`
	TotalSolutions            int                         `json:"total_solutions" db:"total_solutions"`
	Solutions                 []PointToPointRouteSolution `json:"solutions" db:"-"`
	SolutionsPayload          string                      `json:"-" db:"solutions_payload"`
	SyncStatus                string                      `json:"sync_status" db:"sync_status"`
	LastError                 *string                     `json:"last_error,omitempty" db:"last_error"`
	FetchedAt                 time.Time                   `json:"fetched_at" db:"fetched_at"`
	CreatedAt                 time.Time                   `json:"created_at" db:"created_at"`
	UpdatedAt                 time.Time                   `json:"updated_at" db:"updated_at"`
}

// CarrierPortScheduleRecord represents a persisted Port Schedule result in MySQL.
type CarrierPortScheduleRecord struct {
	ID                   int64          `json:"id" db:"id"`
	OrgID                int64          `json:"org_id" db:"org_id"`
	CarrierIntegrationID *int64         `json:"carrier_integration_id,omitempty" db:"carrier_integration_id"`
	CarrierCode          string         `json:"carrier_code" db:"carrier_code"`
	CarrierSCAC          string         `json:"carrier_scac" db:"carrier_scac"`
	UNLocationCode       string         `json:"un_location_code" db:"un_location_code"`
	ScheduleDate         string         `json:"schedule_date" db:"schedule_date"`
	TotalPortSchedules   int            `json:"total_port_schedules" db:"total_port_schedules"`
	Schedules            []PortSchedule `json:"schedules" db:"-"`
	SchedulesPayload     string         `json:"-" db:"schedules_payload"`
	SyncStatus           string         `json:"sync_status" db:"sync_status"`
	LastError            *string        `json:"last_error,omitempty" db:"last_error"`
	FetchedAt            time.Time      `json:"fetched_at" db:"fetched_at"`
	CreatedAt            time.Time      `json:"created_at" db:"created_at"`
	UpdatedAt            time.Time      `json:"updated_at" db:"updated_at"`
}

// CarrierVesselScheduleRecord represents a persisted Vessel Schedule result in MySQL.
type CarrierVesselScheduleRecord struct {
	ID                   int64                       `json:"id" db:"id"`
	OrgID                int64                       `json:"org_id" db:"org_id"`
	CarrierIntegrationID *int64                      `json:"carrier_integration_id,omitempty" db:"carrier_integration_id"`
	CarrierCode          string                      `json:"carrier_code" db:"carrier_code"`
	CarrierSCAC          string                      `json:"carrier_scac" db:"carrier_scac"`
	VesselIMONumber      *string                     `json:"vessel_imo_number,omitempty" db:"vessel_imo_number"`
	VesselName           *string                     `json:"vessel_name,omitempty" db:"vessel_name"`
	CarrierServiceCode   *string                     `json:"carrier_service_code,omitempty" db:"carrier_service_code"`
	StartDate            *string                     `json:"start_date,omitempty" db:"start_date"`
	EndDate              *string                     `json:"end_date,omitempty" db:"end_date"`
	SearchQueryKey       string                      `json:"search_query_key" db:"search_query_key"`
	TotalSchedules       int                         `json:"total_schedules" db:"total_schedules"`
	Schedules            []CommercialServiceSchedule `json:"schedules" db:"-"`
	SchedulesPayload     string                      `json:"-" db:"schedules_payload"`
	SyncStatus           string                      `json:"sync_status" db:"sync_status"`
	LastError            *string                     `json:"last_error,omitempty" db:"last_error"`
	FetchedAt            time.Time                   `json:"fetched_at" db:"fetched_at"`
	CreatedAt            time.Time                   `json:"created_at" db:"created_at"`
	UpdatedAt            time.Time                   `json:"updated_at" db:"updated_at"`
}

// CarrierScheduleSyncMetadata represents synchronization execution telemetry per schedule type.
type CarrierScheduleSyncMetadata struct {
	ID                   int64      `json:"id" db:"id"`
	OrgID                int64      `json:"org_id" db:"org_id"`
	CarrierIntegrationID *int64     `json:"carrier_integration_id,omitempty" db:"carrier_integration_id"`
	CarrierCode          string     `json:"carrier_code" db:"carrier_code"`
	ScheduleType         string     `json:"schedule_type" db:"schedule_type"`
	Status               string     `json:"status" db:"status"`
	RecordCount          int        `json:"record_count" db:"record_count"`
	LastSyncedAt         *time.Time `json:"last_synced_at,omitempty" db:"last_synced_at"`
	LastError            *string    `json:"last_error,omitempty" db:"last_error"`
	SyncDurationMs       int64      `json:"sync_duration_ms" db:"sync_duration_ms"`
	CreatedAt            time.Time  `json:"created_at" db:"created_at"`
	UpdatedAt            time.Time  `json:"updated_at" db:"updated_at"`
}

// ComputeVesselQueryKey produces a deterministic search key for caching and unique indexing of vessel queries.
func ComputeVesselQueryKey(req VesselSchedulesRequest) string {
	parts := make([]string, 0, 4)
	if imo := strings.TrimSpace(req.VesselIMONumber); imo != "" {
		parts = append(parts, "imo:"+imo)
	}
	if name := strings.ToUpper(strings.TrimSpace(req.VesselName)); name != "" {
		parts = append(parts, "name:"+name)
	}
	if start := strings.TrimSpace(req.StartDate); start != "" {
		parts = append(parts, "start:"+start)
	}
	if end := strings.TrimSpace(req.EndDate); end != "" {
		parts = append(parts, "end:"+end)
	}
	if len(parts) == 0 {
		return "all"
	}
	return strings.Join(parts, "|")
}
