package domain

import (
	"encoding/json"
	"fmt"
	"strconv"
	"strings"
	"time"
)

// DCSA Event Types
const (
	DCSAEventShipment  = "SHIPMENT"
	DCSAEventTransport = "TRANSPORT"
	DCSAEventEquipment = "EQUIPMENT"
)

// DCSA Event Classifiers
const (
	DCSAClassifierActual    = "ACT" // Actual event
	DCSAClassifierEstimated = "EST" // Estimated future event
	DCSAClassifierPlanned   = "PLN" // Planned schedule event
	DCSAClassifierRequested = "REQ" // Requested event
)

// DCSA Standard Event Milestone Codes
const (
	DCSAMilestoneGateIn    = "GTIN" // Gate in
	DCSAMilestoneGateOut   = "GTOT" // Gate out
	DCSAMilestoneLoaded    = "LOAD" // Loaded on vessel / rail
	DCSAMilestoneDischarge = "DISC" // Discharged from vessel
	DCSAMilestoneDeparture = "DEPA" // Vessel departed
	DCSAMilestoneArrival   = "ARRI" // Vessel arrived
	DCSAMilestoneStowage   = "STOW" // Stowed in container yard
	DCSAMilestonePickUp    = "PICK" // Picked up by consignee/trucker
	DCSAMilestoneDelivery  = "DROP" // Delivered / dropped off
	DCSAMilestoneCustoms   = "CUST" // Customs released
	DCSAMilestoneInspect   = "INSP" // Inspection hold
)

// DCSAVessel represents a maritime vessel in DCSA specifications.
type DCSAVessel struct {
	VesselIMONumber         string `json:"vesselIMONumber,omitempty"`
	VesselName              string `json:"vesselName,omitempty"`
	VesselFlag              string `json:"vesselFlag,omitempty"`
	CallSign                string `json:"vesselCallSignNumber,omitempty"`
	OperatorCarrierCode     string `json:"vesselOperatorCarrierCode,omitempty"`
	OperatorCarrierCodeList string `json:"vesselOperatorCarrierCodeListProvider,omitempty"`
}

// DCSALocation represents a geographic or facility location.
type DCSALocation struct {
	LocationName             string      `json:"locationName,omitempty"`
	UNLocationCode           string      `json:"unLocationCode,omitempty"`
	AltUNLocationCode        string      `json:"UNLocationCode,omitempty"`
	FacilityCode             string      `json:"facilityCode,omitempty"`
	FacilityCodeListProvider string      `json:"facilityCodeListProvider,omitempty"`
	Latitude                 interface{} `json:"latitude,omitempty"`
	Longitude                interface{} `json:"longitude,omitempty"`
	Address                  interface{} `json:"address,omitempty"`
}

// GetUNLocationCode returns the standard UN/LOCODE.
func (l *DCSALocation) GetUNLocationCode() string {
	if l == nil {
		return ""
	}
	if l.UNLocationCode != "" {
		return l.UNLocationCode
	}
	return l.AltUNLocationCode
}

// GetAddressString extracts a human-readable address whether address is formatted as a string or an object.
func (l *DCSALocation) GetAddressString() string {
	if l == nil || l.Address == nil {
		return ""
	}
	switch v := l.Address.(type) {
	case string:
		return v
	case map[string]interface{}:
		var parts []string
		for _, key := range []string{"name", "street", "streetNumber", "floor", "postCode", "city", "stateRegion", "country"} {
			if val, ok := v[key].(string); ok && val != "" {
				parts = append(parts, val)
			}
		}
		return strings.Join(parts, ", ")
	default:
		return fmt.Sprintf("%v", v)
	}
}

// GetLatitude parses latitude as float64 from numeric or string JSON representations.
func (l *DCSALocation) GetLatitude() float64 {
	if l == nil || l.Latitude == nil {
		return 0
	}
	switch v := l.Latitude.(type) {
	case float64:
		return v
	case float32:
		return float64(v)
	case string:
		f, _ := strconv.ParseFloat(v, 64)
		return f
	default:
		return 0
	}
}

// GetLongitude parses longitude as float64 from numeric or string JSON representations.
func (l *DCSALocation) GetLongitude() float64 {
	if l == nil || l.Longitude == nil {
		return 0
	}
	switch v := l.Longitude.(type) {
	case float64:
		return v
	case float32:
		return float64(v)
	case string:
		f, _ := strconv.ParseFloat(v, 64)
		return f
	default:
		return 0
	}
}

// DCSATransportCall represents a port call or facility stop in DCSA Track & Trace.
type DCSATransportCall struct {
	TransportCallID      string        `json:"transportCallID,omitempty"`
	CarrierServiceCode   string        `json:"carrierServiceCode,omitempty"`
	ExportVoyageNumber   string        `json:"exportVoyageNumber,omitempty"`
	ImportVoyageNumber   string        `json:"importVoyageNumber,omitempty"`
	CarrierVoyageNumber  string        `json:"carrierVoyageNumber,omitempty"`
	UNLocationCode       string        `json:"unLocationCode,omitempty"`
	AltUNLocationCode    string        `json:"UNLocationCode,omitempty"`
	FacilityCode         string        `json:"facilityCode,omitempty"`
	FacilityCodeListProv string        `json:"facilityCodeListProvider,omitempty"`
	FacilityTypeCode     string        `json:"facilityTypeCode,omitempty"`
	OtherFacility        string        `json:"otherFacility,omitempty"`
	ModeOfTransport      string        `json:"modeOfTransport,omitempty"`
	Vessel               *DCSAVessel   `json:"vessel,omitempty"`
	Location             *DCSALocation `json:"location,omitempty"`
}

// GetUNLocationCode returns the transport call port UN/LOCODE.
func (tc *DCSATransportCall) GetUNLocationCode() string {
	if tc == nil {
		return ""
	}
	if tc.UNLocationCode != "" {
		return tc.UNLocationCode
	}
	return tc.AltUNLocationCode
}

// DCSADocRef represents document links (B/L, Booking, Shipping Instruction).
type DCSADocRef struct {
	DocumentReferenceType  string `json:"documentReferenceType"`
	DocumentReferenceValue string `json:"documentReferenceValue"`
}

// DCSARef represents business references (FF, SI, PO, CR, AAO, EQ).
type DCSARef struct {
	ReferenceType  string `json:"referenceType"`
	ReferenceValue string `json:"referenceValue"`
}

// DCSASeal represents container seal details.
type DCSASeal struct {
	SealNumber string `json:"sealNumber"`
	SealSource string `json:"sealSource,omitempty"`
	SealType   string `json:"sealType,omitempty"`
}

// DCSAEvent represents a raw Track & Trace event conforming to the official DCSA OpenAPI v2.2 specification.
type DCSAEvent struct {
	EventID                string             `json:"eventId,omitempty"`
	AltEventID             string             `json:"eventID,omitempty"`
	EventType              string             `json:"eventType"` // "SHIPMENT", "TRANSPORT", "EQUIPMENT"
	EventDateTime          string             `json:"eventDateTime"`
	EventClassifierCode    string             `json:"eventClassifierCode"` // "ACT", "EST", "PLN", "REQ"
	EventCreatedDateTime   string             `json:"eventCreatedDateTime,omitempty"`
	Description            string             `json:"description,omitempty"`
	EventTypeCode          string             `json:"eventTypeCode,omitempty"`
	EquipmentEventTypeCode string             `json:"equipmentEventTypeCode,omitempty"` // "LOAD", "DISC", "GTIN", "GTOT", "STOW", "PICK", "DROP", "INSP"
	TransportEventTypeCode string             `json:"transportEventTypeCode,omitempty"` // "DEPA", "ARRI"
	ShipmentEventTypeCode  string             `json:"shipmentEventTypeCode,omitempty"`  // "RECE", "CONF", "ISSUE", "APPR"
	EquipmentReference     string             `json:"equipmentReference,omitempty"`     // Container number
	ISOEquipmentCode       string             `json:"ISOEquipmentCode,omitempty"`       // e.g. "45G1", "22G1"
	EmptyIndicatorCode     string             `json:"emptyIndicatorCode,omitempty"`     // "EMPTY", "LADEN"
	DocumentID             string             `json:"documentID,omitempty"`
	DocumentTypeCode       string             `json:"documentTypeCode,omitempty"` // "BKG", "TRD", "SHI"
	Reason                 string             `json:"reason,omitempty"`
	EventLocation          *DCSALocation      `json:"eventLocation,omitempty"`
	TransportCall          *DCSATransportCall `json:"transportCall,omitempty"`
	CarrierBookingRef      string             `json:"carrierBookingReference,omitempty"`
	DocumentReferences     []DCSADocRef       `json:"documentReferences,omitempty"`
	References             []DCSARef          `json:"references,omitempty"`
	Seals                  []DCSASeal         `json:"seals,omitempty"`
}

// GetEventID returns the identifier whether key was serialized as eventId or eventID.
func (e *DCSAEvent) GetEventID() string {
	if e == nil {
		return ""
	}
	if e.EventID != "" {
		return e.EventID
	}
	return e.AltEventID
}

// MSCErrorResponse models the structured JSON error response returned by the MSC API Gateway.
type MSCErrorResponse struct {
	HTTPMethod     string           `json:"httpMethod,omitempty"`
	RequestURI     string           `json:"requestUri,omitempty"`
	Errors         []MSCErrorDetail `json:"errors,omitempty"`
	StatusCode     int              `json:"statusCode,omitempty"`
	StatusCodeText string           `json:"statusCodeText,omitempty"`
	ErrorDateTime  string           `json:"errorDateTime,omitempty"`
}

// MSCErrorDetail models individual error items inside MSCErrorResponse.
type MSCErrorDetail struct {
	Reason  string `json:"reason,omitempty"`
	Message string `json:"message,omitempty"`
}

// DecodeDCSAEvents decodes JSON response from MSC DCSA Track & Trace API v2.2.
// It explicitly supports both formats present in the official OpenAPI specification:
// 1. Top-level array of events: `[ {...}, {...} ]` (as in Swagger response example)
// 2. Wrapped events object: `{ "events": [ {...}, {...} ] }` (as in declared schema)
func DecodeDCSAEvents(respBody []byte) ([]DCSAEvent, error) {
	trimmed := strings.TrimSpace(string(respBody))
	if trimmed == "" {
		return nil, fmt.Errorf("empty response received from carrier Track & Trace API")
	}
	if trimmed == "[]" {
		return []DCSAEvent{}, nil
	}

	// Case 1: Top-level array
	if strings.HasPrefix(trimmed, "[") {
		var events []DCSAEvent
		if err := json.Unmarshal(respBody, &events); err != nil {
			return nil, fmt.Errorf("failed to parse top-level events array: %w", err)
		}
		return events, nil
	}

	// Case 2: Wrapped object { "events": [...] }
	if strings.HasPrefix(trimmed, "{") {
		var wrapper struct {
			Events []DCSAEvent `json:"events"`
		}
		if err := json.Unmarshal(respBody, &wrapper); err != nil {
			return nil, fmt.Errorf("failed to parse wrapped events object: %w", err)
		}
		if wrapper.Events == nil {
			// Check if it's an MSC error payload
			var mscErr MSCErrorResponse
			if err := json.Unmarshal(respBody, &mscErr); err == nil && len(mscErr.Errors) > 0 {
				var msgs []string
				for _, d := range mscErr.Errors {
					msgs = append(msgs, fmt.Sprintf("%s: %s", d.Reason, d.Message))
				}
				return nil, fmt.Errorf("carrier API returned error: %s", strings.Join(msgs, "; "))
			}
			return nil, fmt.Errorf("carrier response object does not contain 'events' array")
		}
		return wrapper.Events, nil
	}

	return nil, fmt.Errorf("unexpected carrier response format: payload must be JSON array or object")
}

// NormalizeDCSAMilestone translates DCSA event codes into LogisticsHQ canonical milestone codes.
func NormalizeDCSAMilestone(eventType, milestoneCode string) string {
	switch milestoneCode {
	case DCSAMilestoneGateIn:
		return "GATE_IN"
	case DCSAMilestoneGateOut:
		return "GATE_OUT"
	case DCSAMilestoneLoaded:
		return "LOADED"
	case DCSAMilestoneDischarge:
		return "DISCHARGED"
	case DCSAMilestoneDeparture:
		return "DEPARTED"
	case DCSAMilestoneArrival:
		return "ARRIVED"
	case DCSAMilestoneStowage:
		return "STOWED"
	case DCSAMilestonePickUp:
		return "PICKED_UP"
	case DCSAMilestoneDelivery:
		return "DELIVERED"
	case DCSAMilestoneCustoms:
		return "CUSTOMS_CLEARED"
	case DCSAMilestoneInspect:
		return "CUSTOMS_HOLD"
	default:
		if milestoneCode != "" {
			return milestoneCode
		}
		if eventType != "" {
			return eventType
		}
		return "IN_TRANSIT"
	}
}

// ParseDCSATime parses ISO8601 timestamps standard in carrier APIs while preserving timezone offsets.
// For timestamps without an explicit offset (e.g. "2024-08-20 04:00"), it preserves the literal wall-clock
// date and time in UTC without skewing to local system timezone.
func ParseDCSATime(rawTime string) time.Time {
	if rawTime == "" {
		return time.Time{}
	}
	formats := []string{
		time.RFC3339Nano,
		time.RFC3339,
		"2006-01-02T15:04:05Z07:00",
		"2006-01-02T15:04:05",
		"2006-01-02 15:04:05Z07:00",
		"2006-01-02 15:04:05",
		"2006-01-02T15:04Z07:00",
		"2006-01-02T15:04",
		"2006-01-02 15:04Z07:00",
		"2006-01-02 15:04",
		"2006-01-02",
	}
	for _, f := range formats {
		if t, err := time.Parse(f, rawTime); err == nil {
			return t
		}
	}
	return time.Time{}
}

