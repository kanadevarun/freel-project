package domain

import (
	"bytes"
	"encoding/json"
	"fmt"
	"net/http"
	"regexp"
	"strconv"
	"strings"
	"time"
)

var (
	hsCodeRegex = regexp.MustCompile(`^[0-9]{6}$`)
)

// =============================================================================
// Query Models & Validation
// =============================================================================

// VesselQuery encapsulates search parameters for GET /vessels.
// Per MSC Swagger v1.0, parameters are strictly mutually exclusive:
// exactly one query parameter must be provided.
type VesselQuery struct {
	VesselName      string `json:"vesselName,omitempty"`
	VesselImoNumber string `json:"vesselImoNumber,omitempty"`
	VesselCallSign  string `json:"vesselCallSign,omitempty"`
}

// ValidateVesselQuery validates and trims vessel search parameters.
// Enforces that exactly one parameter (Name, IMO, or Call Sign) is provided.
func ValidateVesselQuery(q VesselQuery) (*VesselQuery, error) {
	name := strings.TrimSpace(q.VesselName)
	imo := strings.TrimSpace(q.VesselImoNumber)
	callSign := strings.TrimSpace(q.VesselCallSign)

	count := 0
	if name != "" {
		count++
	}
	if imo != "" {
		count++
	}
	if callSign != "" {
		count++
	}

	if count == 0 {
		return nil, NewIntegrationError(
			"MSC",
			"VALIDATE_VESSEL_QUERY",
			ErrCodeInvalidRequest,
			"At least one query parameter is required: vesselName, vesselImoNumber, or vesselCallSign",
			http.StatusBadRequest,
			false,
			nil,
		)
	}

	if count > 1 {
		return nil, NewIntegrationError(
			"MSC",
			"VALIDATE_VESSEL_QUERY",
			ErrCodeInvalidRequest,
			"Only one query parameter is allowed per request. Please don't provide a combination.",
			http.StatusBadRequest,
			false,
			nil,
		)
	}

	if name != "" {
		if len(name) < 1 || len(name) > 35 {
			return nil, NewIntegrationError(
				"MSC",
				"VALIDATE_VESSEL_QUERY",
				ErrCodeInvalidRequest,
				fmt.Sprintf("vesselName length must be between 1 and 35 characters, got %d", len(name)),
				http.StatusBadRequest,
				false,
				nil,
			)
		}
	}

	if imo != "" {
		if len(imo) < 7 || len(imo) > 8 {
			return nil, NewIntegrationError(
				"MSC",
				"VALIDATE_VESSEL_QUERY",
				ErrCodeInvalidRequest,
				fmt.Sprintf("vesselImoNumber length must be between 7 and 8 characters, got %d", len(imo)),
				http.StatusBadRequest,
				false,
				nil,
			)
		}
	}

	if callSign != "" {
		if len(callSign) < 1 || len(callSign) > 10 {
			return nil, NewIntegrationError(
				"MSC",
				"VALIDATE_VESSEL_QUERY",
				ErrCodeInvalidRequest,
				fmt.Sprintf("vesselCallSign length must be between 1 and 10 characters, got %d", len(callSign)),
				http.StatusBadRequest,
				false,
				nil,
			)
		}
	}

	return &VesselQuery{
		VesselName:      name,
		VesselImoNumber: imo,
		VesselCallSign:  callSign,
	}, nil
}

// ValidateUNLocationCodeQuery validates and trims the 5-character UN/LOCODE parameter.
func ValidateUNLocationCodeQuery(code string) (string, error) {
	trimmed := strings.ToUpper(strings.TrimSpace(code))
	if trimmed == "" {
		return "", NewIntegrationError(
			"MSC",
			"VALIDATE_UNLOCODE_QUERY",
			ErrCodeInvalidRequest,
			"UNLocationCode is required and cannot be empty",
			http.StatusBadRequest,
			false,
			nil,
		)
	}

	if len(trimmed) != 5 || !unLocodeRegex.MatchString(trimmed) {
		return "", NewIntegrationError(
			"MSC",
			"VALIDATE_UNLOCODE_QUERY",
			ErrCodeInvalidRequest,
			fmt.Sprintf("UNLocationCode must be exactly 5 uppercase characters conforming to pattern '^[A-Z]{2}[A-Z2-9]{3}$', got '%s'", trimmed),
			http.StatusBadRequest,
			false,
			nil,
		)
	}

	return trimmed, nil
}

// ValidateHarmonizedSystemCodeQuery validates and trims the 6-digit HS code parameter.
func ValidateHarmonizedSystemCodeQuery(code string) (string, error) {
	trimmed := strings.TrimSpace(code)
	if trimmed == "" {
		return "", NewIntegrationError(
			"MSC",
			"VALIDATE_HSCODE_QUERY",
			ErrCodeInvalidRequest,
			"harmonizedSystemCode is required and cannot be empty",
			http.StatusBadRequest,
			false,
			nil,
		)
	}

	if len(trimmed) != 6 || !hsCodeRegex.MatchString(trimmed) {
		return "", NewIntegrationError(
			"MSC",
			"VALIDATE_HSCODE_QUERY",
			ErrCodeInvalidRequest,
			fmt.Sprintf("harmonizedSystemCode must be exactly 6 numeric digits conforming to pattern '^[0-9]{6}$', got '%s'", trimmed),
			http.StatusBadRequest,
			false,
			nil,
		)
	}

	return trimmed, nil
}

// =============================================================================
// Domain Models
// =============================================================================

// EquipmentActivityCode represents an activity code definition with DCSA setup and EDI mappings.
type EquipmentActivityCode struct {
	Description string       `json:"description"`
	Glossary    string       `json:"glossary,omitempty"`
	DcsaSetup   *DcsaSetup   `json:"dcsaSetup,omitempty"`
	EdiMappings []EdiMapping `json:"ediMappings,omitempty"`
}

// UnmarshalJSON implements flexible deserialization supporting both camelCase and PascalCase properties.
func (e *EquipmentActivityCode) UnmarshalJSON(data []byte) error {
	var raw map[string]json.RawMessage
	if err := json.Unmarshal(data, &raw); err != nil {
		return err
	}

	for k, v := range raw {
		switch strings.ToLower(k) {
		case "description":
			var s string
			if err := json.Unmarshal(v, &s); err == nil {
				e.Description = s
			}
		case "glossary":
			var s string
			if err := json.Unmarshal(v, &s); err == nil {
				e.Glossary = s
			}
		case "dcsasetup":
			var d DcsaSetup
			if err := json.Unmarshal(v, &d); err == nil {
				e.DcsaSetup = &d
			}
		case "edimappings":
			var em []EdiMapping
			if err := json.Unmarshal(v, &em); err == nil {
				e.EdiMappings = em
			}
		}
	}
	return nil
}

// DcsaSetup represents DCSA event classification and status mappings.
type DcsaSetup struct {
	EventType       string  `json:"eventType,omitempty"`
	EventClassifier string  `json:"eventClassifier,omitempty"`
	TransportMode   string  `json:"transportMode,omitempty"`
	FacilityType    string  `json:"facilityType,omitempty"`
	EquipmentStatus string  `json:"equipmentStatus,omitempty"`
	ShipmentStatus  *string `json:"shipmentStatus,omitempty"`
}

// UnmarshalJSON implements flexible deserialization supporting both camelCase and PascalCase properties.
func (d *DcsaSetup) UnmarshalJSON(data []byte) error {
	var raw map[string]json.RawMessage
	if err := json.Unmarshal(data, &raw); err != nil {
		return err
	}

	for k, v := range raw {
		switch strings.ToLower(k) {
		case "eventtype":
			var s string
			if err := json.Unmarshal(v, &s); err == nil {
				d.EventType = s
			}
		case "eventclassifier":
			var s string
			if err := json.Unmarshal(v, &s); err == nil {
				d.EventClassifier = s
			}
		case "transportmode":
			var s string
			if err := json.Unmarshal(v, &s); err == nil {
				d.TransportMode = s
			}
		case "facilitytype":
			var s string
			if err := json.Unmarshal(v, &s); err == nil {
				d.FacilityType = s
			}
		case "equipmentstatus":
			var s string
			if err := json.Unmarshal(v, &s); err == nil {
				d.EquipmentStatus = s
			}
		case "shipmentstatus":
			if string(v) == "null" {
				d.ShipmentStatus = nil
			} else {
				var s string
				if err := json.Unmarshal(v, &s); err == nil {
					d.ShipmentStatus = &s
				}
			}
		}
	}
	return nil
}

// EdiMapping represents EDI standard status cross-reference (EDIFACT / X12).
type EdiMapping struct {
	EdiStandard         string `json:"ediStandard,omitempty"`
	EquipmentStatusCode string `json:"equipmentStatusCode,omitempty"`
}

// UnmarshalJSON implements flexible deserialization supporting both camelCase and PascalCase properties.
func (m *EdiMapping) UnmarshalJSON(data []byte) error {
	var raw map[string]json.RawMessage
	if err := json.Unmarshal(data, &raw); err != nil {
		return err
	}

	for k, v := range raw {
		switch strings.ToLower(k) {
		case "edistandard":
			var s string
			if err := json.Unmarshal(v, &s); err == nil {
				m.EdiStandard = s
			}
		case "equipmentstatuscode":
			var s string
			if err := json.Unmarshal(v, &s); err == nil {
				m.EquipmentStatusCode = s
			} else {
				// Handle integer equipment status code gracefully (e.g. 36)
				var num int64
				if numErr := json.Unmarshal(v, &num); numErr == nil {
					m.EquipmentStatusCode = strconv.FormatInt(num, 10)
				}
			}
		}
	}
	return nil
}

// Vessel represents vessel registry details from MSC Referential API.
type Vessel struct {
	VesselImoNumber      string `json:"vesselImoNumber"`
	VesselName           string `json:"vesselName"`
	VesselFlag           string `json:"vesselFlag,omitempty"`
	VesselCallSignNumber string `json:"vesselCallSignNumber,omitempty"`
	Status               string `json:"status,omitempty"`
}

// UnmarshalJSON implements flexible deserialization supporting string or integer IMO numbers,
// both vesselCallSign and vesselCallSignNumber, and PascalCase / camelCase keys.
func (v *Vessel) UnmarshalJSON(data []byte) error {
	var raw map[string]json.RawMessage
	if err := json.Unmarshal(data, &raw); err != nil {
		return err
	}

	for k, val := range raw {
		switch strings.ToLower(k) {
		case "vesselimonumber":
			var s string
			if err := json.Unmarshal(val, &s); err == nil {
				v.VesselImoNumber = s
			} else {
				var n int64
				if numErr := json.Unmarshal(val, &n); numErr == nil {
					v.VesselImoNumber = strconv.FormatInt(n, 10)
				}
			}
		case "vesselname":
			var s string
			if err := json.Unmarshal(val, &s); err == nil {
				v.VesselName = s
			}
		case "vesselflag":
			var s string
			if err := json.Unmarshal(val, &s); err == nil {
				v.VesselFlag = s
			}
		case "vesselcallsignnumber", "vesselcallsign":
			var s string
			if err := json.Unmarshal(val, &s); err == nil {
				v.VesselCallSignNumber = s
			}
		case "status":
			var s string
			if err := json.Unmarshal(val, &s); err == nil {
				v.Status = s
			}
		}
	}
	return nil
}

// UNLocationCode represents UN/LOCODE reference details.
type UNLocationCode struct {
	UNLocationCode string `json:"unLocationCode"`
	CountryCode    string `json:"countryCode,omitempty"`
	LocationCode   string `json:"locationCode,omitempty"`
	LocationName   string `json:"locationName,omitempty"`
	Status         string `json:"status,omitempty"`
}

// UnmarshalJSON implements flexible deserialization supporting PascalCase / camelCase keys.
func (u *UNLocationCode) UnmarshalJSON(data []byte) error {
	var raw map[string]json.RawMessage
	if err := json.Unmarshal(data, &raw); err != nil {
		return err
	}

	for k, v := range raw {
		switch strings.ToLower(k) {
		case "unlocationcode":
			var s string
			if err := json.Unmarshal(v, &s); err == nil {
				u.UNLocationCode = s
			}
		case "countrycode":
			var s string
			if err := json.Unmarshal(v, &s); err == nil {
				u.CountryCode = s
			}
		case "locationcode":
			var s string
			if err := json.Unmarshal(v, &s); err == nil {
				u.LocationCode = s
			}
		case "unlocationname", "locationname":
			var s string
			if err := json.Unmarshal(v, &s); err == nil {
				u.LocationName = s
			}
		case "status":
			var s string
			if err := json.Unmarshal(v, &s); err == nil {
				u.Status = s
			}
		}
	}
	return nil
}

// HarmonizedSystemCode represents Harmonized System commodity reference data.
type HarmonizedSystemCode struct {
	HarmonizedSystemCode string `json:"harmonizedSystemCode"`
	CodeDescription      string `json:"codeDescription,omitempty"`
	Status               string `json:"status,omitempty"`
}

// UnmarshalJSON implements flexible deserialization supporting PascalCase / camelCase keys.
func (h *HarmonizedSystemCode) UnmarshalJSON(data []byte) error {
	var raw map[string]json.RawMessage
	if err := json.Unmarshal(data, &raw); err != nil {
		return err
	}

	for k, v := range raw {
		switch strings.ToLower(k) {
		case "harmonizedsystemcode":
			var s string
			if err := json.Unmarshal(v, &s); err == nil {
				h.HarmonizedSystemCode = s
			}
		case "codedescription":
			var s string
			if err := json.Unmarshal(v, &s); err == nil {
				h.CodeDescription = s
			}
		case "status":
			var s string
			if err := json.Unmarshal(v, &s); err == nil {
				h.Status = s
			}
		}
	}
	return nil
}

// =============================================================================
// Polymorphic Response Parsers
// =============================================================================

// ParseEquipmentActivityCodesResponse unmarshals the response from GET /equipment-activity-codes.
// Handles both array response (as in the Swagger 200 example) and single-object response.
func ParseEquipmentActivityCodesResponse(data []byte) ([]EquipmentActivityCode, error) {
	trimmed := bytes.TrimSpace(data)
	if len(trimmed) == 0 {
		return nil, fmt.Errorf("empty response body from MSC equipment activity codes endpoint")
	}

	if trimmed[0] == '[' {
		var list []EquipmentActivityCode
		if err := json.Unmarshal(trimmed, &list); err != nil {
			return nil, fmt.Errorf("failed to parse equipment activity codes array: %w", err)
		}
		return list, nil
	}

	var single EquipmentActivityCode
	if err := json.Unmarshal(trimmed, &single); err != nil {
		return nil, fmt.Errorf("failed to parse equipment activity code object: %w", err)
	}
	return []EquipmentActivityCode{single}, nil
}

// ParseVesselsResponse unmarshals the response from GET /vessels.
// Handles both single-object response (as defined in Swagger schema) and array response.
func ParseVesselsResponse(data []byte) ([]Vessel, error) {
	trimmed := bytes.TrimSpace(data)
	if len(trimmed) == 0 {
		return nil, fmt.Errorf("empty response body from MSC vessels endpoint")
	}

	if trimmed[0] == '[' {
		var list []Vessel
		if err := json.Unmarshal(trimmed, &list); err != nil {
			return nil, fmt.Errorf("failed to parse vessels array response: %w", err)
		}
		return list, nil
	}

	var single Vessel
	if err := json.Unmarshal(trimmed, &single); err != nil {
		return nil, fmt.Errorf("failed to parse vessel object response: %w", err)
	}
	return []Vessel{single}, nil
}

// ParseUNLocationCodesResponse unmarshals the response from GET /unlocationcodes.
// Handles both single-object response (as defined in Swagger schema) and array response.
func ParseUNLocationCodesResponse(data []byte) ([]UNLocationCode, error) {
	trimmed := bytes.TrimSpace(data)
	if len(trimmed) == 0 {
		return nil, fmt.Errorf("empty response body from MSC UN/LOCODE endpoint")
	}

	if trimmed[0] == '[' {
		var list []UNLocationCode
		if err := json.Unmarshal(trimmed, &list); err != nil {
			return nil, fmt.Errorf("failed to parse UN location codes array response: %w", err)
		}
		return list, nil
	}

	var single UNLocationCode
	if err := json.Unmarshal(trimmed, &single); err != nil {
		return nil, fmt.Errorf("failed to parse UN location code object response: %w", err)
	}
	return []UNLocationCode{single}, nil
}

// ParseHarmonizedSystemCodesResponse unmarshals the response from GET /harmonizedsystemcodes.
// Handles both single-object response (as defined in Swagger schema) and array response.
func ParseHarmonizedSystemCodesResponse(data []byte) ([]HarmonizedSystemCode, error) {
	trimmed := bytes.TrimSpace(data)
	if len(trimmed) == 0 {
		return nil, fmt.Errorf("empty response body from MSC harmonized system codes endpoint")
	}

	if trimmed[0] == '[' {
		var list []HarmonizedSystemCode
		if err := json.Unmarshal(trimmed, &list); err != nil {
			return nil, fmt.Errorf("failed to parse harmonized system codes array response: %w", err)
		}
		return list, nil
	}

	var single HarmonizedSystemCode
	if err := json.Unmarshal(trimmed, &single); err != nil {
		return nil, fmt.Errorf("failed to parse harmonized system code object response: %w", err)
	}
	return []HarmonizedSystemCode{single}, nil
}

// =============================================================================
// Database Record Models (Task 3 Persistence & Caching)
// =============================================================================

// ReferentialActivityRecord represents a persisted equipment activity code in carrier_referential_equipment_activities.
type ReferentialActivityRecord struct {
	ID              int64     `db:"id" json:"id"`
	CarrierCode     string    `db:"carrier_code" json:"carrier_code"`
	ActivityCode    string    `db:"activity_code" json:"activity_code"`
	Description     string    `db:"description" json:"description"`
	Glossary        *string   `db:"glossary" json:"glossary,omitempty"`
	EventType       *string   `db:"event_type" json:"event_type,omitempty"`
	EventClassifier *string   `db:"event_classifier" json:"event_classifier,omitempty"`
	TransportMode   *string   `db:"transport_mode" json:"transport_mode,omitempty"`
	FacilityType    *string   `db:"facility_type" json:"facility_type,omitempty"`
	EquipmentStatus *string   `db:"equipment_status" json:"equipment_status,omitempty"`
	ShipmentStatus  *string   `db:"shipment_status" json:"shipment_status,omitempty"`
	EdiMappingsJSON []byte    `db:"edi_mappings" json:"edi_mappings,omitempty"`
	RawPayload      []byte    `db:"raw_payload" json:"raw_payload"`
	CreatedAt       time.Time `db:"created_at" json:"created_at"`
	UpdatedAt       time.Time `db:"updated_at" json:"updated_at"`
}

// ReferentialVesselRecord represents a persisted vessel in carrier_referential_vessels.
type ReferentialVesselRecord struct {
	ID              int64     `db:"id" json:"id"`
	CarrierCode     string    `db:"carrier_code" json:"carrier_code"`
	VesselImoNumber string    `db:"vessel_imo_number" json:"vessel_imo_number"`
	VesselName      string    `db:"vessel_name" json:"vessel_name"`
	VesselFlag      *string   `db:"vessel_flag" json:"vessel_flag,omitempty"`
	VesselCallSign  *string   `db:"vessel_call_sign" json:"vessel_call_sign,omitempty"`
	Status          *string   `db:"status" json:"status,omitempty"`
	RawPayload      []byte    `db:"raw_payload" json:"raw_payload"`
	CreatedAt       time.Time `db:"created_at" json:"created_at"`
	UpdatedAt       time.Time `db:"updated_at" json:"updated_at"`
}

// ReferentialUNLocationRecord represents a persisted UN/LOCODE in carrier_referential_unlocodes.
type ReferentialUNLocationRecord struct {
	ID             int64     `db:"id" json:"id"`
	CarrierCode    string    `db:"carrier_code" json:"carrier_code"`
	UNLocationCode string    `db:"un_location_code" json:"un_location_code"`
	CountryCode    string    `db:"country_code" json:"country_code"`
	LocationCode   string    `db:"location_code" json:"location_code"`
	LocationName   string    `db:"location_name" json:"location_name"`
	Status         *string   `db:"status" json:"status,omitempty"`
	RawPayload     []byte    `db:"raw_payload" json:"raw_payload"`
	CreatedAt      time.Time `db:"created_at" json:"created_at"`
	UpdatedAt      time.Time `db:"updated_at" json:"updated_at"`
}

// ReferentialHSCodeRecord represents a persisted Harmonized System code in carrier_referential_hs_codes.
type ReferentialHSCodeRecord struct {
	ID              int64     `db:"id" json:"id"`
	CarrierCode     string    `db:"carrier_code" json:"carrier_code"`
	HSCode          string    `db:"hs_code" json:"hs_code"`
	CodeDescription string    `db:"code_description" json:"code_description"`
	Status          *string   `db:"status" json:"status,omitempty"`
	RawPayload      []byte    `db:"raw_payload" json:"raw_payload"`
	CreatedAt       time.Time `db:"created_at" json:"created_at"`
	UpdatedAt       time.Time `db:"updated_at" json:"updated_at"`
}

// ReferentialSyncMetadataRecord tracks synchronization health and timestamps in carrier_referential_sync_metadata.
type ReferentialSyncMetadataRecord struct {
	ID          int64      `db:"id" json:"id"`
	CarrierCode string     `db:"carrier_code" json:"carrier_code"`
	DatasetType string     `db:"dataset_type" json:"dataset_type"`
	Status      string     `db:"status" json:"status"`
	RecordCount int        `db:"record_count" json:"record_count"`
	LastSyncedAt *time.Time `db:"last_synced_at" json:"last_synced_at,omitempty"`
	LastError   *string    `db:"last_error" json:"last_error,omitempty"`
	CreatedAt   time.Time  `db:"created_at" json:"created_at"`
	UpdatedAt   time.Time  `db:"updated_at" json:"updated_at"`
}

// =============================================================================
// Internal API Search & Filter Models
// =============================================================================

// ActivitySearchFilter specifies filters for listing equipment activity codes.
type ActivitySearchFilter struct {
	Search          string `json:"search,omitempty"`
	EventType       string `json:"eventType,omitempty"`
	EquipmentStatus string `json:"equipmentStatus,omitempty"`
	Limit           int    `json:"limit,omitempty"`
	Offset          int    `json:"offset,omitempty"`
}

// VesselSearchFilter specifies filters for listing and searching vessels in local cache.
type VesselSearchFilter struct {
	Search          string `json:"search,omitempty"`
	VesselName      string `json:"vesselName,omitempty"`
	VesselImoNumber string `json:"vesselImoNumber,omitempty"`
	VesselCallSign  string `json:"vesselCallSign,omitempty"`
	Status          string `json:"status,omitempty"`
	Limit           int    `json:"limit,omitempty"`
	Offset          int    `json:"offset,omitempty"`
}

// UNLocationFilter specifies filters for listing and searching UN/LOCODEs in local cache.
type UNLocationFilter struct {
	Search      string `json:"search,omitempty"`
	CountryCode string `json:"countryCode,omitempty"`
	Status      string `json:"status,omitempty"`
	Limit       int    `json:"limit,omitempty"`
	Offset      int    `json:"offset,omitempty"`
}

// HSCodeFilter specifies filters for listing and searching Harmonized System codes in local cache.
type HSCodeFilter struct {
	Search string `json:"search,omitempty"`
	Prefix string `json:"prefix,omitempty"`
	Status string `json:"status,omitempty"`
	Limit  int    `json:"limit,omitempty"`
	Offset int    `json:"offset,omitempty"`
}

// ReferentialSyncResponse represents the response when an administrative sync is executed.
type ReferentialSyncResponse struct {
	CarrierCode string     `json:"carrierCode"`
	DatasetType string     `json:"datasetType"`
	Status      string     `json:"status"`
	RecordCount int        `json:"recordCount"`
	SyncedAt    time.Time  `json:"syncedAt"`
	Message     string     `json:"message"`
}
