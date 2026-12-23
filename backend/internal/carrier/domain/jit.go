package domain

import (
	"crypto/sha256"
	"encoding/hex"
	"encoding/json"
	"fmt"
	"regexp"
	"strconv"
	"strings"
	"time"
)

var (
	// jitUnLocationCodeRegex matches a 5-character uppercase UN/LOCODE (e.g. "BEANR", "USNYC", "SGSIN").
	jitUnLocationCodeRegex = regexp.MustCompile(`^[A-Z]{2}[A-Z0-9]{3}$`)
	// jitVesselIMORegex matches a 7-digit IMO number (e.g. "9321483").
	jitVesselIMORegex = regexp.MustCompile(`^\d{7}$`)
)

// FlexibleInt32 unmarshals an integer whether serialized as a JSON number (582) or JSON string ("582").
type FlexibleInt32 int32

func (f *FlexibleInt32) UnmarshalJSON(b []byte) error {
	s := strings.Trim(strings.TrimSpace(string(b)), "\"")
	if s == "" || s == "null" {
		*f = 0
		return nil
	}
	val, err := strconv.ParseInt(s, 10, 32)
	if err != nil {
		return fmt.Errorf("invalid int32 value '%s': %w", s, err)
	}
	*f = FlexibleInt32(val)
	return nil
}

func (f FlexibleInt32) Int32() int32 {
	return int32(f)
}

// FlexibleFloat64 unmarshals a float whether serialized as a JSON number (12.34) or JSON string ("12.34").
type FlexibleFloat64 float64

func (f *FlexibleFloat64) UnmarshalJSON(b []byte) error {
	s := strings.Trim(strings.TrimSpace(string(b)), "\"")
	if s == "" || s == "null" {
		*f = 0
		return nil
	}
	val, err := strconv.ParseFloat(s, 64)
	if err != nil {
		return fmt.Errorf("invalid float64 value '%s': %w", s, err)
	}
	*f = FlexibleFloat64(val)
	return nil
}

func (f FlexibleFloat64) Float64() float64 {
	return float64(f)
}

// ----------------------------------------------------------------------
// Request Models
// ----------------------------------------------------------------------

// JitEventsRequest contains search filters for querying JIT port call operational events.
type JitEventsRequest struct {
	// TransportCallID filters by unique transport call UUID.
	TransportCallID string `json:"transport_call_id,omitempty"`

	// VesselIMONumber filters by 7-digit IMO number.
	VesselIMONumber string `json:"vessel_imo_number,omitempty"`

	// CarrierExportVoyageNumber filters by export voyage reference.
	CarrierExportVoyageNumber string `json:"carrier_export_voyage_number,omitempty"`

	// UNLocationCode filters by 5-character UN/LOCODE (e.g. "BEANR").
	UNLocationCode string `json:"un_location_code,omitempty"`

	// CarrierServiceCode filters by carrier service loop code (e.g. "BL").
	CarrierServiceCode string `json:"carrier_service_code,omitempty"`

	// OperationsEventTypeCode filters by operational event type (e.g. "ARRI", "DEPA", "STRT", "CMPL").
	OperationsEventTypeCode string `json:"operations_event_type_code,omitempty"`

	// EventCreatedDateTime filters events created at or after this timestamp.
	EventCreatedDateTime string `json:"event_created_date_time,omitempty"`

	// EventClassifierCode filters by milestone classifier ("PLN", "ACT", "EST", "REQ").
	EventClassifierCode string `json:"event_classifier_code,omitempty"`

	// Limit specifies the maximum number of events returned per page (default 100).
	Limit int32 `json:"limit,omitempty"`

	// Cursor is the zero-based numeric page index (e.g. "0", "1", "2").
	Cursor string `json:"cursor,omitempty"`

	// APIVersion is an optional APIM version query parameter.
	APIVersion string `json:"api_version,omitempty"`
}

// Validate verifies query parameter integrity before dispatching to the provider gateway.
func (r *JitEventsRequest) Validate() error {
	if r.VesselIMONumber != "" {
		trimmed := strings.TrimSpace(r.VesselIMONumber)
		if !jitVesselIMORegex.MatchString(trimmed) {
			return NewIntegrationError(
				"MSC",
				"VALIDATE_JIT_EVENTS_REQUEST",
				ErrCodeInvalidRequest,
				fmt.Sprintf("Invalid vesselImoNumber: '%s'. Must be a 7-digit IMO number.", r.VesselIMONumber),
				400,
				false,
				fmt.Errorf("invalid vessel IMO number format"),
			)
		}
	}

	if r.UNLocationCode != "" {
		trimmed := strings.ToUpper(strings.TrimSpace(r.UNLocationCode))
		if !jitUnLocationCodeRegex.MatchString(trimmed) {
			return NewIntegrationError(
				"MSC",
				"VALIDATE_JIT_EVENTS_REQUEST",
				ErrCodeInvalidRequest,
				fmt.Sprintf("Invalid unLocationCode: '%s'. Must be a 5-character UN/LOCODE (e.g. 'BEANR').", r.UNLocationCode),
				400,
				false,
				fmt.Errorf("invalid UN/LOCODE format"),
			)
		}
	}

	if r.Limit < 0 {
		return NewIntegrationError(
			"MSC",
			"VALIDATE_JIT_EVENTS_REQUEST",
			ErrCodeInvalidRequest,
			"Limit cannot be negative.",
			400,
			false,
			fmt.Errorf("negative limit"),
		)
	}

	if r.Cursor != "" {
		trimmed := strings.TrimSpace(r.Cursor)
		if _, err := strconv.ParseInt(trimmed, 10, 32); err != nil {
			return NewIntegrationError(
				"MSC",
				"VALIDATE_JIT_EVENTS_REQUEST",
				ErrCodeInvalidRequest,
				fmt.Sprintf("Invalid cursor: '%s'. Must be a numeric page index.", r.Cursor),
				400,
				false,
				fmt.Errorf("non-numeric cursor: %w", err),
			)
		}
	}

	return nil
}

// LatestJitEventsRequest specifies parameters for retrieving the most recent events for a port.
type LatestJitEventsRequest struct {
	// UNLocationCode is the 5-character port identifier (strictly required).
	UNLocationCode string `json:"un_location_code"`

	// Limit specifies the maximum number of events returned per page.
	Limit int32 `json:"limit,omitempty"`

	// Cursor is the zero-based numeric page index.
	Cursor string `json:"cursor,omitempty"`

	// APIVersion is an optional APIM version query parameter.
	APIVersion string `json:"api_version,omitempty"`
}

// Validate verifies that the required UN Location Code is present and valid.
func (r *LatestJitEventsRequest) Validate() error {
	trimmed := strings.ToUpper(strings.TrimSpace(r.UNLocationCode))
	if trimmed == "" {
		return NewIntegrationError(
			"MSC",
			"VALIDATE_LATEST_JIT_EVENTS_REQUEST",
			ErrCodeInvalidRequest,
			"unLocationCode is required for latest port events query.",
			400,
			false,
			fmt.Errorf("missing required unLocationCode"),
		)
	}

	if !jitUnLocationCodeRegex.MatchString(trimmed) {
		return NewIntegrationError(
			"MSC",
			"VALIDATE_LATEST_JIT_EVENTS_REQUEST",
			ErrCodeInvalidRequest,
			fmt.Sprintf("Invalid unLocationCode: '%s'. Must be a 5-character UN/LOCODE (e.g. 'BEANR').", r.UNLocationCode),
			400,
			false,
			fmt.Errorf("invalid UN/LOCODE format"),
		)
	}

	if r.Limit < 0 {
		return NewIntegrationError(
			"MSC",
			"VALIDATE_LATEST_JIT_EVENTS_REQUEST",
			ErrCodeInvalidRequest,
			"Limit cannot be negative.",
			400,
			false,
			fmt.Errorf("negative limit"),
		)
	}

	if r.Cursor != "" {
		cTrimmed := strings.TrimSpace(r.Cursor)
		if _, err := strconv.ParseInt(cTrimmed, 10, 32); err != nil {
			return NewIntegrationError(
				"MSC",
				"VALIDATE_LATEST_JIT_EVENTS_REQUEST",
				ErrCodeInvalidRequest,
				fmt.Sprintf("Invalid cursor: '%s'. Must be a numeric page index.", r.Cursor),
				400,
				false,
				fmt.Errorf("non-numeric cursor: %w", err),
			)
		}
	}

	return nil
}

// SubmitJitTimestampRequest represents a payload for publishing an operational milestone timestamp.
type SubmitJitTimestampRequest struct {
	Publisher                   *JitPublisher      `json:"publisher,omitempty"`
	PublisherRole               string             `json:"publisherRole,omitempty"`
	VesselIMONumber             string             `json:"vesselImoNumber,omitempty"`
	Vessel                      *JitVessel         `json:"vessel,omitempty"`
	CarrierServiceCode          string             `json:"carrierServiceCode,omitempty"`
	CarrierImportVoyageNumber   string             `json:"carrierImportVoyageNumber,omitempty"`
	CarrierExportVoyageNumber   string             `json:"carrierExportVoyageNumber,omitempty"`
	PortVisitReference          string             `json:"portVisitReference,omitempty"`
	TransportCallSequenceNumber *int32             `json:"transportCallSequenceNumber,omitempty"`
	VesselPosition              *JitVesselPosition `json:"vesselPosition,omitempty"`
	UNLocationCode              string             `json:"unLocationCode,omitempty"`
	UNTerminalCode              string             `json:"unTerminalCode,omitempty"`
	FacilityTypeCode            string             `json:"facilityTypeCode,omitempty"`
	EventLocation               *JitEventLocation  `json:"eventLocation,omitempty"`
	MilesToDestinationPort      *int32             `json:"milesToDestinationPort,omitempty"`
	EventClassifierCode         string             `json:"eventClassifierCode,omitempty"`
	OperationsEventTypeCode     string             `json:"operationsEventTypeCode,omitempty"`
	PortCallPhaseTypeCode       string             `json:"portCallPhaseTypeCode,omitempty"`
	PortCallServiceTypeCode     string             `json:"portCallServiceTypeCode,omitempty"`
	EventDateTime               string             `json:"eventDateTime"`
	CarrierVoyageNumber         string             `json:"carrierVoyageNumber,omitempty"`
	DelayReasonCode             string             `json:"delayReasonCode,omitempty"`
	Remark                      string             `json:"remark,omitempty"`
	IsFakeCall                  bool               `json:"isFakeCall"`

	// APIVersion query parameter if provider requires it
	APIVersion string `json:"-"`
}

// Validate verifies mandatory operational fields before dispatching state-mutating requests.
func (r *SubmitJitTimestampRequest) Validate() error {
	trimmedTime := strings.TrimSpace(r.EventDateTime)
	if trimmedTime == "" {
		return NewIntegrationError(
			"MSC",
			"VALIDATE_SUBMIT_JIT_TIMESTAMP",
			ErrCodeInvalidRequest,
			"eventDateTime is mandatory when submitting an operational timestamp.",
			400,
			false,
			fmt.Errorf("missing required eventDateTime"),
		)
	}

	if _, err := time.Parse(time.RFC3339, trimmedTime); err != nil {
		if _, err2 := time.Parse("2006-01-02T15:04:05.0000000Z07:00", trimmedTime); err2 != nil {
			return NewIntegrationError(
				"MSC",
				"VALIDATE_SUBMIT_JIT_TIMESTAMP",
				ErrCodeInvalidRequest,
				fmt.Sprintf("Invalid eventDateTime format: '%s'. Must be RFC 3339 formatted date-time.", r.EventDateTime),
				400,
				false,
				fmt.Errorf("invalid eventDateTime format: %w", err),
			)
		}
	}

	// Ensure at least one vessel identifier
	hasVessel := false
	if strings.TrimSpace(r.VesselIMONumber) != "" {
		hasVessel = true
	} else if r.Vessel != nil && r.Vessel.VesselIMONumber > 0 {
		hasVessel = true
	}
	if !hasVessel {
		return NewIntegrationError(
			"MSC",
			"VALIDATE_SUBMIT_JIT_TIMESTAMP",
			ErrCodeInvalidRequest,
			"At least one vessel identifier (vesselImoNumber or vessel object) is required.",
			400,
			false,
			fmt.Errorf("missing vessel identifier"),
		)
	}

	// Ensure at least one location identifier
	hasLocation := false
	if strings.TrimSpace(r.UNLocationCode) != "" {
		hasLocation = true
	} else if r.EventLocation != nil && r.EventLocation.UNLocationCode != nil && *r.EventLocation.UNLocationCode != "" {
		hasLocation = true
	}
	if !hasLocation {
		return NewIntegrationError(
			"MSC",
			"VALIDATE_SUBMIT_JIT_TIMESTAMP",
			ErrCodeInvalidRequest,
			"At least one port location identifier (unLocationCode or eventLocation.unLocationCode) is required.",
			400,
			false,
			fmt.Errorf("missing location identifier"),
		)
	}

	return nil
}

// ----------------------------------------------------------------------
// Domain Entities & Sub-schemas (Exact Swagger Field Preservations)
// ----------------------------------------------------------------------

// JitPublisher identifies the organization publishing the event.
type JitPublisher struct {
	PartyName        *string              `json:"partyName,omitempty"`
	TaxReference1    *string              `json:"taxReference1,omitempty"`
	TaxReference2    *string              `json:"taxReference2,omitempty"`
	PublicKey        *string              `json:"publicKey,omitempty"`
	Address          *JitAddress          `json:"address,omitempty"`
	IdentifyingCodes []JitIdentifyingCode `json:"identifyingCodes,omitempty"`
}

// JitIdentifyingCode specifies authority agency party code mappings (e.g. SCAC: MSCU).
type JitIdentifyingCode struct {
	DCSAResponsibleAgencyCode *string `json:"dcsaResponsibleAgencyCode,omitempty"`
	PartyCode                 *string `json:"partyCode,omitempty"`
	CodeListName              *string `json:"codeListName,omitempty"`
}

// JitAddress represents an address record.
type JitAddress struct {
	Name         *string `json:"name,omitempty"`
	Street       *string `json:"street,omitempty"`
	StreetNumber *string `json:"streetNumber,omitempty"`
	Floor        *string `json:"floor,omitempty"`
	PostCode     *string `json:"postCode,omitempty"`
	City         *string `json:"city,omitempty"`
	StateRegion  *string `json:"stateRegion,omitempty"`
	Country      *string `json:"country,omitempty"`
}

// JitUnLocation contains UN/LOCODE port information.
type JitUnLocation struct {
	UNLocationCode *string `json:"unLocationCode,omitempty"`
	LocationName   *string `json:"locationName,omitempty"`
}

// JitEventLocation provides detailed location context.
type JitEventLocation struct {
	LocationName             *string     `json:"locationName,omitempty"`
	Latitude                 *string     `json:"latitude,omitempty"`
	Longitude                *string     `json:"longitude,omitempty"`
	UNLocationCode           *string     `json:"unLocationCode,omitempty"`
	FacilityCode             *string     `json:"facilityCode,omitempty"`
	FacilityCodeListProvider *string     `json:"facilityCodeListProvider,omitempty"`
	Address                  *JitAddress `json:"address,omitempty"`
}

// JitVessel encapsulates commercial and operational ship metadata.
type JitVessel struct {
	VesselIMONumber                       int32   `json:"vesselImoNumber"`
	VesselName                            *string `json:"vesselName,omitempty"`
	VesselFlag                            *string `json:"vesselFlag,omitempty"`
	VesselCallSignNumber                  *string `json:"vesselCallSignNumber,omitempty"`
	VesselOperatorCarrierCode             *string `json:"vesselOperatorCarrierCode,omitempty"`
	VesselOperatorCarrierCodeListProvider *string `json:"vesselOperatorCarrierCodeListProvider,omitempty"`
}

// UnmarshalJSON handles vesselImoNumber whether serialized as an int or numeric string.
func (v *JitVessel) UnmarshalJSON(data []byte) error {
	type Alias JitVessel
	aux := &struct {
		VesselIMONumber FlexibleInt32 `json:"vesselImoNumber"`
		*Alias
	}{
		Alias: (*Alias)(v),
	}
	if err := json.Unmarshal(data, &aux); err != nil {
		return err
	}
	v.VesselIMONumber = aux.VesselIMONumber.Int32()
	return nil
}

// JitVesselPosition provides instantaneous geographic coordinates.
type JitVesselPosition struct {
	LocationName *string `json:"locationName,omitempty"`
	Latitude     *string `json:"latitude,omitempty"`
	Longitude    *string `json:"longitude,omitempty"`
}

// JitTransportCall captures rotation-specific voyage leg and port visit details.
type JitTransportCall struct {
	TransportCallID             string         `json:"transportCallId"`
	TransportCallReference      *string        `json:"transportCallReference,omitempty"`
	PortVisitReference          *string        `json:"portVisitReference,omitempty"`
	CarrierServiceCode          *string        `json:"carrierServiceCode,omitempty"`
	CarrierExportVoyageNumber   *string        `json:"carrierExportVoyageNumber,omitempty"`
	CarrierImportVoyageNumber   *string        `json:"carrierImportVoyageNumber,omitempty"`
	TransportCallSequenceNumber *uint8         `json:"transportCallSequenceNumber,omitempty"`
	ModeOfTransport             *string        `json:"modeOfTransport,omitempty"`
	Location                    *JitUnLocation `json:"location,omitempty"`
	Vessel                      *JitVessel     `json:"vessel,omitempty"`
}

// ----------------------------------------------------------------------
// MSC Proprietary Extensions (Exact Contract Names Preserved)
// ----------------------------------------------------------------------

// JitExtensionsMSC contains MSC-specific operational enhancements.
type JitExtensionsMSC struct {
	UCID                  int32                     `json:"ucId"`
	Routing               *JitExtensionsRoutingMSC  `json:"routing,omitempty"`
	Move                  *JitExtensionsMoveMSC     `json:"move,omitempty"`
	Terminal              *JitExtensionTerminal     `json:"terminal,omitempty"`
	OperatedBy            *JitExtensionOperatedBy   `json:"operatedBy,omitempty"`
	PilotOnBoardTimeStamp *JitExtensionPilotOnBoard `json:"pilotOnBoardTimeStamp,omitempty"`
	Service               *JitExtensionService      `json:"service,omitempty"`
	CallStatus            *JitExtensionCallStatus   `json:"callStatus,omitempty"`
	VesselDraft           *JitExtensionVesselDraft  `json:"vesselDraft,omitempty"`
	OptionnalFields       *JitOptionnalFields       `json:"optionnalFields,omitempty"`
	IsFakeCall            bool                      `json:"isFakeCall"`
}

// UnmarshalJSON handles ucId whether serialized as an int or numeric string.
func (e *JitExtensionsMSC) UnmarshalJSON(data []byte) error {
	type Alias JitExtensionsMSC
	aux := &struct {
		UCID FlexibleInt32 `json:"ucId"`
		*Alias
	}{
		Alias: (*Alias)(e),
	}
	if err := json.Unmarshal(data, &aux); err != nil {
		return err
	}
	e.UCID = aux.UCID.Int32()
	return nil
}

// JitExtensionsRoutingMSC contains preceding and next port call telemetry.
type JitExtensionsRoutingMSC struct {
	PreviousPortCode *string `json:"previousPortCode,omitempty"`
	PreviousPortETD  *string `json:"previousPortEtd,omitempty"`
	NextPortCode     *string `json:"nextPortCode,omitempty"`
	NextPortETA      *string `json:"nextPortEta,omitempty"`
}

// JitExtensionsMoveMSC provides full, empty and restow container move metrics.
type JitExtensionsMoveMSC struct {
	MoveDischargeFull  *int32 `json:"moveDischargeFull,omitempty"`
	MoveDischargeEmpty *int32 `json:"moveDischargeEmpty,omitempty"`
	MoveLoadFull       *int32 `json:"moveLoadFull,omitempty"`
	MoveLoadEmpty      *int32 `json:"moveLoadEmpty,omitempty"`
	MoveRestowFull     *int32 `json:"moveRestowFull,omitempty"`
	MoveRestowEmpty    *int32 `json:"moveRestowEmpty,omitempty"`
}

// JitExtensionTerminal specifies marine terminal commercial and berth designations.
type JitExtensionTerminal struct {
	TerminalName    *string `json:"terminalName,omitempty"`
	MSCTerminalCode *string `json:"mscTerminalCode,omitempty"`
	BerthLocation   *string `json:"berthLocation,omitempty"`
}

// JitExtensionOperatedBy specifies commercial operator details.
type JitExtensionOperatedBy struct {
	VesselOperator *string `json:"vesselOperator,omitempty"`
}

// JitExtensionPilotOnBoard records when harbor pilots boarded the vessel.
// Preserves exact Swagger property spelling: "piloteOnBoard".
type JitExtensionPilotOnBoard struct {
	PiloteOnBoard *string `json:"piloteOnBoard,omitempty"`
}

// JitExtensionService specifies commercial liner service branding.
type JitExtensionService struct {
	Name *string `json:"name,omitempty"`
}

// JitExtensionCallStatus captures operational call execution state.
type JitExtensionCallStatus struct {
	StatusCode  *string `json:"statusCode,omitempty"`
	Description *string `json:"description,omitempty"`
}

// JitExtensionVesselDraft captures detailed vessel water and air draft measurements.
// Preserves exact Swagger property spellings: "draftOnArrivalAfter" and "draftOnDepartureAfter".
type JitExtensionVesselDraft struct {
	DraftOnArrivalForward      *float64 `json:"draftOnArrivalForward,omitempty"`
	DraftOnArrivalAfter        *float64 `json:"draftOnArrivalAfter,omitempty"`
	DraftOnDepartureForward    *float64 `json:"draftOnDepartureForward,omitempty"`
	DraftOnDepartureAfter      *float64 `json:"draftOnDepartureAfter,omitempty"`
	AirDraftAtArrivalInMeter   *float64 `json:"airDraftAtArrivalInMeter,omitempty"`
	AirDraftAtDepartureInMeter *float64 `json:"airDraftAtDepartureInMeter,omitempty"`
}

// JitOptionnalFields holds optional regulatory and customs attributes.
// Preserves exact Swagger property spelling: "optionnalFields" with double 'n'.
type JitOptionnalFields struct {
	CustomsPortIdentifier *string `json:"customsPortIdentifier,omitempty"`
}

// ----------------------------------------------------------------------
// Response Models & Pagination
// ----------------------------------------------------------------------

// BerthEventsHeader provides standard DCSA JIT response pagination and totals.
type BerthEventsHeader struct {
	APIVersion  *string `json:"apiVersion,omitempty"`
	CurrentPage *int32  `json:"currentPage,omitempty"`
	NextPage    *int32  `json:"nextPage,omitempty"`
	PrevPage    *int32  `json:"prevPage,omitempty"`
	LastPage    *int32  `json:"lastPage,omitempty"`
	FirstPage   *int32  `json:"firstPage,omitempty"`
	EventsCount int32   `json:"eventsCount"`
}

// UnmarshalJSON handles eventsCount and pages whether serialized as numbers or strings.
func (h *BerthEventsHeader) UnmarshalJSON(data []byte) error {
	type Alias BerthEventsHeader
	aux := &struct {
		CurrentPage *FlexibleInt32 `json:"currentPage,omitempty"`
		NextPage    *FlexibleInt32 `json:"nextPage,omitempty"`
		PrevPage    *FlexibleInt32 `json:"prevPage,omitempty"`
		LastPage    *FlexibleInt32 `json:"lastPage,omitempty"`
		FirstPage   *FlexibleInt32 `json:"firstPage,omitempty"`
		EventsCount FlexibleInt32  `json:"eventsCount"`
		*Alias
	}{
		Alias: (*Alias)(h),
	}
	if err := json.Unmarshal(data, &aux); err != nil {
		return err
	}
	if aux.CurrentPage != nil {
		v := aux.CurrentPage.Int32()
		h.CurrentPage = &v
	}
	if aux.NextPage != nil {
		v := aux.NextPage.Int32()
		h.NextPage = &v
	}
	if aux.PrevPage != nil {
		v := aux.PrevPage.Int32()
		h.PrevPage = &v
	}
	if aux.LastPage != nil {
		v := aux.LastPage.Int32()
		h.LastPage = &v
	}
	if aux.FirstPage != nil {
		v := aux.FirstPage.Int32()
		h.FirstPage = &v
	}
	h.EventsCount = aux.EventsCount.Int32()
	return nil
}

// BerthEvent describes a single port call operational milestone event.
type BerthEvent struct {
	EventID                 string             `json:"eventId"`
	EventCreatedDateTime    string             `json:"eventCreatedDateTime"`
	EventType               *string            `json:"eventType,omitempty"`
	EventClassifierCode     *string            `json:"eventClassifierCode,omitempty"`
	EventDateTime           string             `json:"eventDateTime"`
	OperationsEventTypeCode *string            `json:"operationsEventTypeCode,omitempty"`
	Publisher               *JitPublisher      `json:"publisher,omitempty"`
	PublisherRole           *string            `json:"publisherRole,omitempty"`
	EventLocation           *JitEventLocation  `json:"eventLocation,omitempty"`
	PortCallServiceTypeCode *string            `json:"portCallServiceTypeCode,omitempty"`
	PortCallPhaseTypeCode   *string            `json:"portCallPhaseTypeCode,omitempty"`
	FacilityTypeCode        *string            `json:"facilityTypeCode,omitempty"`
	DelayReasonCode         *string            `json:"delayReasonCode,omitempty"`
	Remark                  *string            `json:"remark,omitempty"`
	TransportCall           *JitTransportCall  `json:"transportCall,omitempty"`
	VesselPosition          *JitVesselPosition `json:"vesselPosition,omitempty"`
	MilesToDestinationPort  *float64           `json:"milesToDestinationPort,omitempty"`
	VesselDraft             *float64           `json:"vesselDraft,omitempty"`
	VesselDraftUnit         *string            `json:"vesselDraftUnit,omitempty"`
	ExtensionsMSC           *JitExtensionsMSC  `json:"extensionsMsc,omitempty"`
}

// JitEvents represents the top-level payload returned by GET /events and GET /last/{unLocationCode}.
type JitEvents struct {
	Header      BerthEventsHeader `json:"header"`
	BerthEvents []BerthEvent      `json:"berthEvents"`
}

// JitProblemDetails represents the RFC 7807 problem details schema documented by MSC.
type JitProblemDetails struct {
	Type     *string `json:"type,omitempty"`
	Title    *string `json:"title,omitempty"`
	Status   *int32  `json:"status,omitempty"`
	Detail   *string `json:"detail,omitempty"`
	Instance *string `json:"instance,omitempty"`
}

// UnmarshalJSON handles problem details where status may be an int or string.
func (p *JitProblemDetails) UnmarshalJSON(data []byte) error {
	type Alias JitProblemDetails
	aux := &struct {
		Status *FlexibleInt32 `json:"status,omitempty"`
		*Alias
	}{
		Alias: (*Alias)(p),
	}
	if err := json.Unmarshal(data, &aux); err != nil {
		return err
	}
	if aux.Status != nil {
		v := aux.Status.Int32()
		p.Status = &v
	}
	return nil
}

// JitEventsResult packages the retrieved JIT events alongside metadata for LogisticsHQ services.
type JitEventsResult struct {
	Header      BerthEventsHeader `json:"header"`
	BerthEvents []BerthEvent      `json:"berthEvents"`
	RawJSON     []byte            `json:"-"`
	RetrievedAt time.Time         `json:"retrieved_at"`
}

// SubmitJitTimestampResult packages the provider response from a timestamp write operation.
type SubmitJitTimestampResult struct {
	Status         string             `json:"status"`
	StatusCode     int                `json:"status_code"`
	Message        string             `json:"message,omitempty"`
	ProblemDetails *JitProblemDetails `json:"problem_details,omitempty"`
	RawResponse    []byte             `json:"raw_response,omitempty"`
	SubmittedAt    time.Time          `json:"submitted_at"`
	SubmissionID   int64              `json:"submission_id,omitempty"`
}

// JitTimestampSubmissionRecord represents a persisted audit log record of an outbound timestamp submission.
type JitTimestampSubmissionRecord struct {
	ID                      int64     `db:"id" json:"id"`
	OrgID                   int64     `db:"org_id" json:"org_id"`
	UserID                  int64     `db:"user_id" json:"user_id"`
	CarrierIntegrationID    *int64    `db:"carrier_integration_id" json:"carrier_integration_id,omitempty"`
	CarrierCode             string    `db:"carrier_code" json:"carrier_code"`
	CarrierSCAC             string    `db:"carrier_scac" json:"carrier_scac"`
	VesselIMONumber         string    `db:"vessel_imo_number" json:"vessel_imo_number"`
	VesselName              *string   `db:"vessel_name" json:"vessel_name,omitempty"`
	UNLocationCode          string    `db:"un_location_code" json:"un_location_code"`
	FacilityTypeCode        *string   `db:"facility_type_code" json:"facility_type_code,omitempty"`
	OperationsEventTypeCode *string   `db:"operations_event_type_code" json:"operations_event_type_code,omitempty"`
	EventClassifierCode     *string   `db:"event_classifier_code" json:"event_classifier_code,omitempty"`
	EventDateTime           string    `db:"event_date_time" json:"event_date_time"`
	CarrierVoyageNumber     *string   `db:"carrier_voyage_number" json:"carrier_voyage_number,omitempty"`
	IdempotencyFingerprint  string    `db:"idempotency_fingerprint" json:"idempotency_fingerprint"`
	Status                  string    `db:"status" json:"status"`
	ProviderStatusCode      *int      `db:"provider_status_code" json:"provider_status_code,omitempty"`
	CorrelationID           *string   `db:"correlation_id" json:"correlation_id,omitempty"`
	ErrorMessage            *string   `db:"error_message" json:"error_message,omitempty"`
	PayloadJSON             string    `db:"payload_json" json:"payload_json"`
	ResponseJSON            *string   `db:"response_json" json:"response_json,omitempty"`
	CreatedAt               time.Time `db:"created_at" json:"created_at"`
	UpdatedAt               time.Time `db:"updated_at" json:"updated_at"`
}

// CalculateJitFingerprint generates a deterministic SHA-256 hash identifying a port call operational milestone.
func CalculateJitFingerprint(orgID int64, carrierCode string, req SubmitJitTimestampRequest) string {
	vesselIMO := strings.TrimSpace(req.VesselIMONumber)
	if vesselIMO == "" && req.Vessel != nil && req.Vessel.VesselIMONumber > 0 {
		vesselIMO = fmt.Sprintf("%d", req.Vessel.VesselIMONumber)
	}
	port := strings.ToUpper(strings.TrimSpace(req.UNLocationCode))
	if port == "" && req.EventLocation != nil && req.EventLocation.UNLocationCode != nil {
		port = strings.ToUpper(strings.TrimSpace(*req.EventLocation.UNLocationCode))
	}
	raw := fmt.Sprintf("%d|%s|%s|%s|%s|%s|%s|%s|%s",
		orgID,
		strings.ToUpper(strings.TrimSpace(carrierCode)),
		vesselIMO,
		port,
		strings.TrimSpace(req.FacilityTypeCode),
		strings.TrimSpace(req.OperationsEventTypeCode),
		strings.TrimSpace(req.EventClassifierCode),
		strings.TrimSpace(req.EventDateTime),
		strings.TrimSpace(req.CarrierVoyageNumber),
	)
	hash := sha256.Sum256([]byte(raw))
	return hex.EncodeToString(hash[:])
}
