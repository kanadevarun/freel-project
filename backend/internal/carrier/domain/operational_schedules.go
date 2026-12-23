package domain

import (
	"encoding/json"
	"fmt"
	"net/http"
	"regexp"
	"strings"
	"time"
)

var (
	// ovsVesselIMORegex validates exact 7-digit IMO numbers per DCSA Operational Vessel Schedule v1.0
	ovsVesselIMORegex = regexp.MustCompile(`^\d{7}$`)
	// ovsUniversalServiceRefRegex validates SR#####A format (SR + 5 digits + 1 uppercase letter)
	ovsUniversalServiceRefRegex = regexp.MustCompile(`^SR\d{5}[A-Z]$`)
	// ovsDateRegex validates YYYY-MM-DD
	ovsDateRegex = regexp.MustCompile(`^\d{4}-\d{2}-\d{2}$`)
)

// ─────────────────────────────────────────────────────────────────────────────
// Operational Vessel Schedule Request
// ─────────────────────────────────────────────────────────────────────────────

// OperationalVesselSchedulesRequest captures all query parameters for GET /service-schedules.
type OperationalVesselSchedulesRequest struct {
	VesselIMONumber           string `json:"vesselIMONumber,omitempty"`
	VesselName                string `json:"vesselName,omitempty"`
	CarrierServiceCode        string `json:"carrierServiceCode,omitempty"`
	UniversalServiceReference string `json:"universalServiceReference,omitempty"`
	StartDate                 string `json:"startDate,omitempty"`
	EndDate                   string `json:"endDate,omitempty"`
	Limit                     int    `json:"limit,omitempty"`
	Cursor                    string `json:"cursor,omitempty"`
}

// Validate validates request parameters against the official DCSA OVS v1.0 / v3.0 Swagger specification.
// CRITICAL RULE: When cursor is supplied, it must be the ONLY query parameter.
func (r *OperationalVesselSchedulesRequest) Validate() error {
	cursorTrimmed := strings.TrimSpace(r.Cursor)
	if cursorTrimmed != "" {
		if len(cursorTrimmed) > 1024 {
			return NewIntegrationError(
				"MSC",
				"VALIDATE",
				ErrCodeInvalidRequest,
				fmt.Sprintf("cursor length (%d) exceeds maximum allowed length of 1024 characters", len(cursorTrimmed)),
				http.StatusBadRequest,
				false,
				nil,
			)
		}

		// Cursor exclusivity check: no other parameters may be combined with cursor.
		hasOtherParams := strings.TrimSpace(r.VesselIMONumber) != "" ||
			strings.TrimSpace(r.VesselName) != "" ||
			strings.TrimSpace(r.CarrierServiceCode) != "" ||
			strings.TrimSpace(r.UniversalServiceReference) != "" ||
			strings.TrimSpace(r.StartDate) != "" ||
			strings.TrimSpace(r.EndDate) != "" ||
			r.Limit != 0

		if hasOtherParams {
			return NewIntegrationError(
				"MSC",
				"VALIDATE",
				ErrCodeInvalidRequest,
				"cursor must not be combined with other parameters; when cursor is supplied it must be the only query parameter used",
				http.StatusBadRequest,
				false,
				nil,
			)
		}

		return nil
	}

	// Initial request validation: at least one of vesselName or vesselIMONumber must be provided
	imoTrimmed := strings.TrimSpace(r.VesselIMONumber)
	nameTrimmed := strings.TrimSpace(r.VesselName)

	if imoTrimmed == "" && nameTrimmed == "" {
		return NewIntegrationError(
			"MSC",
			"VALIDATE",
			ErrCodeInvalidRequest,
			"at least one of vesselName or vesselIMONumber must be provided for initial operational vessel schedule query",
			http.StatusBadRequest,
			false,
			nil,
		)
	}

	if imoTrimmed != "" {
		if !ovsVesselIMORegex.MatchString(imoTrimmed) {
			return NewIntegrationError(
				"MSC",
				"VALIDATE",
				ErrCodeInvalidRequest,
				fmt.Sprintf("vesselIMONumber '%s' is invalid; must be exactly 7 digits matching ^\\d{7}$", imoTrimmed),
				http.StatusBadRequest,
				false,
				nil,
			)
		}
		r.VesselIMONumber = imoTrimmed
	}

	if nameTrimmed != "" {
		if len(nameTrimmed) > 35 {
			return NewIntegrationError(
				"MSC",
				"VALIDATE",
				ErrCodeInvalidRequest,
				fmt.Sprintf("vesselName '%s' exceeds maximum allowed length of 35 characters", nameTrimmed),
				http.StatusBadRequest,
				false,
				nil,
			)
		}
		r.VesselName = nameTrimmed
	}

	if r.CarrierServiceCode != "" {
		codeTrimmed := strings.TrimSpace(r.CarrierServiceCode)
		if len(codeTrimmed) > 11 {
			return NewIntegrationError(
				"MSC",
				"VALIDATE",
				ErrCodeInvalidRequest,
				fmt.Sprintf("carrierServiceCode '%s' exceeds maximum allowed length of 11 characters", codeTrimmed),
				http.StatusBadRequest,
				false,
				nil,
			)
		}
		r.CarrierServiceCode = codeTrimmed
	}

	if r.UniversalServiceReference != "" {
		usrTrimmed := strings.TrimSpace(r.UniversalServiceReference)
		if len(usrTrimmed) > 8 || !ovsUniversalServiceRefRegex.MatchString(usrTrimmed) {
			return NewIntegrationError(
				"MSC",
				"VALIDATE",
				ErrCodeInvalidRequest,
				fmt.Sprintf("universalServiceReference '%s' is invalid; must match pattern ^SR\\d{5}[A-Z]$ with maximum length 8", usrTrimmed),
				http.StatusBadRequest,
				false,
				nil,
			)
		}
		r.UniversalServiceReference = usrTrimmed
	}

	var parsedStart, parsedEnd time.Time
	var err error
	if r.StartDate != "" {
		startTrimmed := strings.TrimSpace(r.StartDate)
		if !ovsDateRegex.MatchString(startTrimmed) {
			return NewIntegrationError(
				"MSC",
				"VALIDATE",
				ErrCodeInvalidRequest,
				fmt.Sprintf("startDate '%s' must be in YYYY-MM-DD format", startTrimmed),
				http.StatusBadRequest,
				false,
				nil,
			)
		}
		parsedStart, err = time.Parse("2006-01-02", startTrimmed)
		if err != nil {
			return NewIntegrationError(
				"MSC",
				"VALIDATE",
				ErrCodeInvalidRequest,
				fmt.Sprintf("startDate '%s' is not a valid calendar date", startTrimmed),
				http.StatusBadRequest,
				false,
				err,
			)
		}
		r.StartDate = startTrimmed
	}

	if r.EndDate != "" {
		endTrimmed := strings.TrimSpace(r.EndDate)
		if !ovsDateRegex.MatchString(endTrimmed) {
			return NewIntegrationError(
				"MSC",
				"VALIDATE",
				ErrCodeInvalidRequest,
				fmt.Sprintf("endDate '%s' must be in YYYY-MM-DD format", endTrimmed),
				http.StatusBadRequest,
				false,
				nil,
			)
		}
		parsedEnd, err = time.Parse("2006-01-02", endTrimmed)
		if err != nil {
			return NewIntegrationError(
				"MSC",
				"VALIDATE",
				ErrCodeInvalidRequest,
				fmt.Sprintf("endDate '%s' is not a valid calendar date", endTrimmed),
				http.StatusBadRequest,
				false,
				err,
			)
		}
		r.EndDate = endTrimmed
	}

	if r.StartDate != "" && r.EndDate != "" {
		if parsedStart.After(parsedEnd) {
			return NewIntegrationError(
				"MSC",
				"VALIDATE",
				ErrCodeInvalidRequest,
				fmt.Sprintf("startDate '%s' cannot be after endDate '%s'", r.StartDate, r.EndDate),
				http.StatusBadRequest,
				false,
				nil,
			)
		}
	}

	if r.Limit < 0 {
		return NewIntegrationError(
			"MSC",
			"VALIDATE",
			ErrCodeInvalidRequest,
			fmt.Sprintf("limit '%d' must be greater than or equal to 0", r.Limit),
			http.StatusBadRequest,
			false,
			nil,
		)
	} else if r.Limit == 0 {
		r.Limit = 100 // Documented Swagger default
	}

	return nil
}

// ─────────────────────────────────────────────────────────────────────────────
// Strongly-Typed Go Response Models (Hierarchy: Service -> Vessel -> Calls -> Loc/Timestamps)
// ─────────────────────────────────────────────────────────────────────────────

// OperationalServiceScheduleResponse represents a carrier service with its associated vessel schedules.
type OperationalServiceScheduleResponse struct {
	CarrierServiceName        string                             `json:"carrierServiceName"`
	CarrierServiceCode        string                             `json:"carrierServiceCode"`
	UniversalServiceReference *string                            `json:"universalServiceReference,omitempty"`
	VesselSchedules           []OperationalVesselScheduleResponse `json:"vesselSchedules,omitempty"`
}

// OperationalVesselScheduleResponse represents the operational schedule information of a specific vessel.
type OperationalVesselScheduleResponse struct {
	VesselOperatorSMDGLinerCode string                             `json:"vesselOperatorSMDGLinerCode"`
	VesselIMONumber             *string                            `json:"vesselIMONumber,omitempty"`
	MMSINumber                  *string                            `json:"mmsiNumber,omitempty"`
	VesselName                  *string                            `json:"vesselName,omitempty"`
	VesselCallSign              *string                            `json:"vesselCallSign,omitempty"`
	IsDummyVessel               bool                               `json:"isDummyVessel"`
	TransportCalls              []OperationalTransportCallResponse `json:"transportCalls,omitempty"`
}

// OperationalTransportCallResponse represents a transport call at a specific port or terminal.
type OperationalTransportCallResponse struct {
	PortVisitReference             *string                        `json:"portVisitReference,omitempty"`
	TransportCallReference         string                         `json:"transportCallReference"`
	CarrierImportVoyageNumber      string                         `json:"carrierImportVoyageNumber"`
	CarrierExportVoyageNumber      *string                        `json:"carrierExportVoyageNumber,omitempty"`
	UniversalImportVoyageReference *string                        `json:"universalImportVoyageReference,omitempty"`
	UniversalExportVoyageReference *string                        `json:"universalExportVoyageReference,omitempty"`
	Location                       *OperationalLocationResponse   `json:"location,omitempty"`
	StatusCodes                    []string                       `json:"statusCodes,omitempty"`
	Timestamps                     []OperationalTimestampResponse `json:"timestamps,omitempty"`
}

// ─────────────────────────────────────────────────────────────────────────────
// Location Polymorphism: UnLocation vs FacilitySmdgLocation
// ─────────────────────────────────────────────────────────────────────────────

// OperationalLocationResponse handles polymorphic oneOf decoding for UNLocation and FacilitySmdgLocation.
type OperationalLocationResponse struct {
	LocationName     *string `json:"locationName,omitempty"`
	LocationType     string  `json:"locationType"` // "UNLO" or "FACS"
	UNLocationCode   string  `json:"UNLocationCode"`
	FacilitySMDGCode *string `json:"facilitySMDGCode,omitempty"`
}

// UnmarshalJSON implements custom deserialization supporting both UnLocation and FacilitySmdgLocation,
// handling case variations (unLocationCode vs UNLocationCode, facilitySMDGCode vs facilitySmdgCode).
func (l *OperationalLocationResponse) UnmarshalJSON(data []byte) error {
	type rawLoc struct {
		LocationName     *string `json:"locationName"`
		LocationType     string  `json:"locationType"`
		UNLocationCode1  string  `json:"UNLocationCode"`
		UNLocationCode2  string  `json:"unLocationCode"`
		FacilitySMDGCode1 *string `json:"facilitySMDGCode"`
		FacilitySMDGCode2 *string `json:"facilitySmdgCode"`
		FacilitySMDGCode3 *string `json:"facilitySMDGLocationCode"`
	}

	var raw rawLoc
	if err := json.Unmarshal(data, &raw); err != nil {
		return err
	}

	l.LocationName = raw.LocationName
	l.LocationType = strings.TrimSpace(raw.LocationType)

	unLoc := raw.UNLocationCode1
	if unLoc == "" {
		unLoc = raw.UNLocationCode2
	}
	l.UNLocationCode = strings.TrimSpace(unLoc)

	fac := raw.FacilitySMDGCode1
	if fac == nil || strings.TrimSpace(*fac) == "" {
		fac = raw.FacilitySMDGCode2
	}
	if fac == nil || strings.TrimSpace(*fac) == "" {
		fac = raw.FacilitySMDGCode3
	}
	if fac != nil && strings.TrimSpace(*fac) != "" {
		cleaned := strings.TrimSpace(*fac)
		l.FacilitySMDGCode = &cleaned
		if l.LocationType == "" {
			l.LocationType = "FACS"
		}
	} else if l.LocationType == "" {
		l.LocationType = "UNLO"
	}

	return nil
}

// IsFacility returns true if the location represents an SMDG facility.
func (l *OperationalLocationResponse) IsFacility() bool {
	if l == nil {
		return false
	}
	return l.LocationType == "FACS" || (l.FacilitySMDGCode != nil && strings.TrimSpace(*l.FacilitySMDGCode) != "")
}

// IsUNLocation returns true if the location represents a UN/LOCODE port location.
func (l *OperationalLocationResponse) IsUNLocation() bool {
	if l == nil {
		return false
	}
	return !l.IsFacility()
}

// ─────────────────────────────────────────────────────────────────────────────
// Operational Timestamps and Statuses
// ─────────────────────────────────────────────────────────────────────────────

// OperationalTimestampResponse represents an operational milestone timestamp with timezone preservation.
type OperationalTimestampResponse struct {
	EventTypeCode       string    `json:"eventTypeCode"`       // ARRI, BERTH, DEPA
	EventClassifierCode string    `json:"eventClassifierCode"` // PLN, EST, ACT
	EventDateTime       string    `json:"eventDateTime"`       // Exact ISO 8601 string preserving original offset
	ParsedDateTime      time.Time `json:"-"`                   // Parsed RFC3339 representation
	DelayReasonCodes    []string  `json:"delayReasonCodes,omitempty"` // e.g. ["WEA"], ["CONG"]
	ChangeRemark        *string   `json:"changeRemark,omitempty"`    // e.g. "Bad weather"
}

// UnmarshalJSON parses the timestamp payload while preserving the wire timezone offset.
func (t *OperationalTimestampResponse) UnmarshalJSON(data []byte) error {
	type rawTimestamp struct {
		EventTypeCode       string   `json:"eventTypeCode"`
		EventClassifierCode string   `json:"eventClassifierCode"`
		EventDateTime       string   `json:"eventDateTime"`
		DelayReasonCodes    []string `json:"delayReasonCodes"`
		ChangeRemark        *string  `json:"changeRemark"`
	}

	var raw rawTimestamp
	if err := json.Unmarshal(data, &raw); err != nil {
		return err
	}

	t.EventTypeCode = strings.TrimSpace(raw.EventTypeCode)
	t.EventClassifierCode = strings.TrimSpace(raw.EventClassifierCode)
	t.EventDateTime = strings.TrimSpace(raw.EventDateTime)
	t.DelayReasonCodes = raw.DelayReasonCodes
	t.ChangeRemark = raw.ChangeRemark

	if t.EventDateTime != "" {
		// Attempt parsing with common RFC3339 and ISO8601 layouts to preserve timezone
		layouts := []string{
			time.RFC3339Nano,
			time.RFC3339,
			"2006-01-02T15:04:05.9999999Z07:00",
			"2006-01-02T15:04:05Z07:00",
			"2006-01-02T15:04:05",
		}
		for _, layout := range layouts {
			if parsed, err := time.Parse(layout, t.EventDateTime); err == nil {
				t.ParsedDateTime = parsed
				break
			}
		}
	}

	return nil
}

// ─────────────────────────────────────────────────────────────────────────────
// LogisticsHQ Top-Level Result
// ─────────────────────────────────────────────────────────────────────────────

// OperationalVesselSchedulesResult wraps carrier response data with metadata for LogisticsHQ.
type OperationalVesselSchedulesResult struct {
	CarrierCode    string                               `json:"carrier_code"`
	CarrierSCAC    string                               `json:"carrier_scac"`
	Schedules      []OperationalServiceScheduleResponse `json:"schedules"`
	TotalSchedules int                                  `json:"total_schedules"`
	NextPageCursor string                               `json:"next_page_cursor,omitempty"`
	HasMore        bool                                 `json:"has_more"`
	QueriedAt      time.Time                            `json:"queried_at"`
}

// ─────────────────────────────────────────────────────────────────────────────
// Documented DCSA Error Models (HTTP 400 & HTTP 500)
// ─────────────────────────────────────────────────────────────────────────────

// OperationalDCSAError represents the documented DCSA #/components/schemas/Error.
type OperationalDCSAError struct {
	HTTPMethod                   string                       `json:"httpMethod"`
	RequestURI                   string                       `json:"requestUri"`
	StatusCode                   int                          `json:"statusCode"`
	StatusCodeText               string                       `json:"statusCodeText"`
	StatusCodeMessage            *string                      `json:"statusCodeMessage,omitempty"`
	ProviderCorrelationReference *string                      `json:"providerCorrelationReference,omitempty"`
	ErrorDateTime                string                       `json:"errorDateTime"`
	Errors                       []OperationalDCSAErrorDetail `json:"errors"`
}

// OperationalDCSAErrorDetail represents an individual error diagnostic in ErrorDetail.
type OperationalDCSAErrorDetail struct {
	ErrorCode        *int    `json:"errorCode,omitempty"`
	Property         *string `json:"property,omitempty"`
	Value            *string `json:"value,omitempty"`
	JSONPath         *string `json:"jsonPath,omitempty"`
	ErrorCodeText    string  `json:"errorCodeText"`
	ErrorCodeMessage *string `json:"errorCodeMessage,omitempty"`
}
