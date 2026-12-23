package domain

import (
	"encoding/json"
	"errors"
	"fmt"
	"strings"
	"time"
)

// ─────────────────────────────────────────────────────────────────────────────
// MSC DCSA Booking API v2.0 Domain Models & Constants
// Conforms to official MSC OpenAPI spec: DPO-DCSABookingAPI-V1.json
// Gateway URL: https://portal.api.msc.com/dpo/ovconnectbooking/v2.0
// ─────────────────────────────────────────────────────────────────────────────

// MSC Primary Booking Statuses (Booking.bookingStatus)
const (
	MSCStatusReceived         = "RECEIVED"
	MSCStatusPendingUpdate    = "PENDING_UPDATE"
	MSCStatusUpdateReceived   = "UPDATE_RECEIVED"
	MSCStatusConfirmed        = "CONFIRMED"
	MSCStatusPendingAmendment = "PENDING_AMENDMENT"
	MSCStatusRejected         = "REJECTED"
	MSCStatusDeclined         = "DECLINED"
	MSCStatusCancelled        = "CANCELLED"
	MSCStatusCompleted        = "COMPLETED"
)

// MSC Amendment Statuses (Booking.amendedBookingStatus)
const (
	MSCAmendmentStatusReceived  = "AMENDMENT_RECEIVED"
	MSCAmendmentStatusConfirmed = "AMENDMENT_CONFIRMED"
	MSCAmendmentStatusDeclined  = "AMENDMENT_DECLINED"
	MSCAmendmentStatusCancelled = "AMENDMENT_CANCELLED"
)

// MSC Cancellation Statuses (Booking.bookingCancellationStatus)
const (
	MSCCancellationStatusReceived  = "CANCELLATION_RECEIVED"
	MSCCancellationStatusDeclined  = "CANCELLATION_DECLINED"
	MSCCancellationStatusConfirmed = "CANCELLATION_CONFIRMED"
)

// LogisticsHQ Local Operational Statuses (prior to confirmed carrier state)
const (
	// CarrierBookingStatusAwaitingIntake is set immediately upon HTTP 202 Accepted.
	// Indicates MSC has acknowledged the request payload, but has not yet assigned RECEIVED status.
	CarrierBookingStatusAwaitingIntake = "AWAITING_CARRIER_INTAKE"

	// CarrierBookingStatusSubmissionUnknown is set when a POST request encounters an unconfirmed
	// network timeout or gateway failure where MSC may or may not have received the booking request.
	// Automated resubmission is blocked to prevent accidental duplicate bookings.
	CarrierBookingStatusSubmissionUnknown = "SUBMISSION_UNKNOWN"
)

// FormatBookingChannelReference formats an internal booking ID into a compliant MSC bookingChannelReference.
// MSC constraint: maxLength 20, non-empty, pattern ^\S(?:.*\S)?$.
func FormatBookingChannelReference(bookingID int64) (string, error) {
	if bookingID <= 0 {
		return "", fmt.Errorf("booking ID must be greater than zero, got %d", bookingID)
	}
	ref := fmt.Sprintf("LHQ-BKG-%d", bookingID)
	if len(ref) > 20 {
		return "", fmt.Errorf("booking channel reference exceeds MSC max length of 20 chars: %q", ref)
	}
	return ref, nil
}

// ─────────────────────────────────────────────────────────────────────────────
// POST /v2/bookings Request & Response Schemas
// ─────────────────────────────────────────────────────────────────────────────

// CreateBookingRequest represents the exact payload for POST /v2/bookings.
// 9 fields are strictly required by MSC's OpenAPI specification.
type CreateBookingRequest struct {
	// Required fields by MSC OpenAPI
	BookingChannelReference        string                     `json:"bookingChannelReference"`        // max 20 chars
	ReceiptTypeAtOrigin            string                     `json:"receiptTypeAtOrigin"`            // CY, SD, CFS
	DeliveryTypeAtDestination       string                     `json:"deliveryTypeAtDestination"`       // CY, SD, CFS
	CargoMovementTypeAtOrigin      string                     `json:"cargoMovementTypeAtOrigin"`      // FCL, LCL
	CargoMovementTypeAtDestination string                     `json:"cargoMovementTypeAtDestination"` // FCL, LCL
	IsEquipmentSubstitutionAllowed bool                       `json:"isEquipmentSubstitutionAllowed"`
	DocumentParties                DocumentPartiesReq         `json:"documentParties"`
	RequestedEquipments            []RequestedEquipmentShipper `json:"requestedEquipments"`
	ShipmentLocations              []ShipmentLocation         `json:"shipmentLocations"`

	// Optional commercial & routing fields
	ServiceContractReference   string   `json:"serviceContractReference,omitempty"`
	ContractQuotationReference string   `json:"contractQuotationReference,omitempty"`
	FreightPaymentTermCode     string   `json:"freightPaymentTermCode,omitempty"` // PRE, COL
	DeclaredValue              *float64 `json:"declaredValue,omitempty"`
	DeclaredValueCurrency      string   `json:"declaredValueCurrency,omitempty"`
	IncoTerms                  string   `json:"incoTerms,omitempty"`
	InvoicePayableAt           *Location `json:"invoicePayableAt,omitempty"`
	PlaceOfBLIssue             *Location `json:"placeOfBLIssue,omitempty"`
}

// CreateBookingResponse represents the response returned by MSC upon HTTP 202 Accepted.
// Contains ONLY carrierBookingRequestReference; bookingStatus is not yet present.
type CreateBookingResponse struct {
	CarrierBookingRequestReference string `json:"carrierBookingRequestReference"` // max 100
}

// ─────────────────────────────────────────────────────────────────────────────
// PUT /v2/bookings/{bookingReference} Amendment Schemas
// ─────────────────────────────────────────────────────────────────────────────

// UpdateBookingRequest represents the exact payload for PUT /v2/bookings/{bookingReference}.
// Conforms to official MSC OpenAPI spec UpdateBooking schema.
type UpdateBookingRequest struct {
	// Required fields by MSC OpenAPI
	ReceiptTypeAtOrigin            string                      `json:"receiptTypeAtOrigin"`            // CY, SD, CFS
	DeliveryTypeAtDestination       string                      `json:"deliveryTypeAtDestination"`       // CY, SD, CFS
	CargoMovementTypeAtOrigin      string                      `json:"cargoMovementTypeAtOrigin"`      // FCL, LCL
	CargoMovementTypeAtDestination string                      `json:"cargoMovementTypeAtDestination"` // FCL, LCL
	IsEquipmentSubstitutionAllowed bool                        `json:"isEquipmentSubstitutionAllowed"`
	DocumentParties                DocumentPartiesReq          `json:"documentParties"`
	RequestedEquipments            []RequestedEquipmentShipper `json:"requestedEquipments"`
	ShipmentLocations              []ShipmentLocation          `json:"shipmentLocations"`

	// Optional references & commercial fields
	CarrierBookingRequestReference string    `json:"carrierBookingRequestReference,omitempty"`
	CarrierBookingReference        string    `json:"carrierBookingReference,omitempty"`
	BookingChannelReference        string    `json:"bookingChannelReference,omitempty"`
	ServiceContractReference       string    `json:"serviceContractReference,omitempty"`
	ContractQuotationReference     string    `json:"contractQuotationReference,omitempty"`
	FreightPaymentTermCode         string    `json:"freightPaymentTermCode,omitempty"`
	DeclaredValue                  *float64  `json:"declaredValue,omitempty"`
	DeclaredValueCurrency          string    `json:"declaredValueCurrency,omitempty"`
	IncoTerms                      string    `json:"incoTerms,omitempty"`
	InvoicePayableAt               *Location `json:"invoicePayableAt,omitempty"`
	PlaceOfBLIssue                 *Location `json:"placeOfBLIssue,omitempty"`
	ExpectedDepartureDate          string    `json:"expectedDepartureDate,omitempty"`
}

// ─────────────────────────────────────────────────────────────────────────────
// Document Parties Models
// ─────────────────────────────────────────────────────────────────────────────

// DocumentPartiesReq represents the document parties object.
// MSC mandates bookingAgent; shipper and consignee are optional.
type DocumentPartiesReq struct {
	BookingAgent          BookingAgent           `json:"bookingAgent"` // REQUIRED by MSC
	Shipper               *ShipperParty          `json:"shipper,omitempty"`
	Consignee             *ConsigneeParty        `json:"consignee,omitempty"`
	ServiceContractOwner  *ServiceContractOwner  `json:"serviceContractOwner,omitempty"`
	CarrierBookingOffice  *CarrierBookingOffice  `json:"carrierBookingOffice,omitempty"`
	Other                 []OtherDocumentParty   `json:"other,omitempty"`
}

// BookingAgent represents the freight forwarder / booking agent submitting the request.
type BookingAgent struct {
	PartyName           string              `json:"partyName"` // REQUIRED
	Address             *Address            `json:"address,omitempty"`
	PartyContactDetails []PartyContactDetail `json:"partyContactDetails,omitempty"`
	IdentifyingCodes    []IdentifyingCode   `json:"identifyingCodes,omitempty"`
	TaxLegalReferences  []TaxLegalReference `json:"taxLegalReferences,omitempty"`
	Reference           string              `json:"reference,omitempty"`
}

// ShipperParty represents the shipper entity.
type ShipperParty struct {
	PartyName           string              `json:"partyName"` // REQUIRED
	Address             *Address            `json:"address,omitempty"`
	PartyContactDetails []PartyContactDetail `json:"partyContactDetails,omitempty"`
	IdentifyingCodes    []IdentifyingCode   `json:"identifyingCodes,omitempty"`
	TaxLegalReferences  []TaxLegalReference `json:"taxLegalReferences,omitempty"`
	Reference           string              `json:"reference,omitempty"`
}

// ConsigneeParty represents the consignee entity.
type ConsigneeParty struct {
	PartyName           string              `json:"partyName"` // REQUIRED
	Address             *Address            `json:"address,omitempty"`
	PartyContactDetails []PartyContactDetail `json:"partyContactDetails,omitempty"`
	IdentifyingCodes    []IdentifyingCode   `json:"identifyingCodes,omitempty"`
	TaxLegalReferences  []TaxLegalReference `json:"taxLegalReferences,omitempty"`
	Reference           string              `json:"reference,omitempty"`
}

// ServiceContractOwner represents the contract holder entity.
type ServiceContractOwner struct {
	PartyName string   `json:"partyName"`
	Address   *Address `json:"address,omitempty"`
}

// CarrierBookingOffice represents MSC's booking office.
type CarrierBookingOffice struct {
	PartyName string   `json:"partyName"`
	Address   *Address `json:"address,omitempty"`
}

// OtherDocumentParty represents additional notification parties.
type OtherDocumentParty struct {
	PartyFunction string `json:"partyFunction"` // e.g. N1, N2
	PartyName     string `json:"partyName"`
}

// Address represents structured physical location details.
type Address struct {
	Name        string `json:"name,omitempty"`
	Street      string `json:"street,omitempty"`
	StreetNumber string `json:"streetNumber,omitempty"`
	Floor       string `json:"floor,omitempty"`
	PostCode    string `json:"postCode,omitempty"`
	City        string `json:"city,omitempty"`
	StateRegion string `json:"stateRegion,omitempty"`
	Country     string `json:"country,omitempty"` // 2-letter ISO country code
}

// PartyContactDetail represents individual contact persons.
type PartyContactDetail struct {
	Name  string `json:"name"`
	Email string `json:"email,omitempty"`
	Phone string `json:"phone,omitempty"`
}

// IdentifyingCode holds third-party registry codes (EORI, DUNS, SCAC).
type IdentifyingCode struct {
	CodeListName string `json:"codeListName"` // e.g. EORI, DUNS
	CodeListProviderCode string `json:"codeListProviderCode,omitempty"`
	PartyCode    string `json:"partyCode"`
}

// TaxLegalReference holds tax and VAT identifiers.
type TaxLegalReference struct {
	Type   string `json:"type"`
	Number string `json:"number"`
}

// ─────────────────────────────────────────────────────────────────────────────
// Equipment & Cargo Models
// ─────────────────────────────────────────────────────────────────────────────

// RequestedEquipmentShipper represents requested container equipment.
// MSC requires ISOEquipmentCode, isShipperOwned, and units.
type RequestedEquipmentShipper struct {
	ISOEquipmentCode     string                `json:"ISOEquipmentCode"` // REQUIRED: 4-char ISO 6346 code (e.g. 45G1, 22G1)
	IsShipperOwned       bool                  `json:"isShipperOwned"`   // REQUIRED: true for SOC, false for COC
	Units                int                   `json:"units"`            // REQUIRED: count of containers
	TareWeight           *float64              `json:"tareWeight,omitempty"`
	CargoGrossWeight     *float64              `json:"cargoGrossWeight,omitempty"`
	IsNonOperatingReefer *bool                 `json:"isNonOperatingReefer,omitempty"`
	ActiveReeferSettings *ActiveReeferSettings `json:"activeReeferSettings,omitempty"`
	Commodities          []Commodity           `json:"commodities,omitempty"`
	EquipmentReferences  []string              `json:"equipmentReferences,omitempty"`
}

// ActiveReeferSettings holds temperature and ventilation setpoints.
type ActiveReeferSettings struct {
	TemperatureMin      *float64 `json:"temperatureMin,omitempty"`
	TemperatureMax      *float64 `json:"temperatureMax,omitempty"`
	TemperatureSetpoint float64  `json:"temperatureSetpoint"`
	TemperatureUnit     string   `json:"temperatureUnit"` // CEL, FAH
	HumidityMin         *float64 `json:"humidityMin,omitempty"`
	HumidityMax         *float64 `json:"humidityMax,omitempty"`
	VentilationMin      *float64 `json:"ventilationMin,omitempty"`
	VentilationMax      *float64 `json:"ventilationMax,omitempty"`
}

// Commodity represents cargo goods inside a requested container.
type Commodity struct {
	CommodityType      string          `json:"commodityType"` // REQUIRED
	HSCodes            []string        `json:"HSCodes,omitempty"`
	CargoGrossWeight   *float64        `json:"cargoGrossWeight,omitempty"`
	CargoGrossVolume   *float64        `json:"cargoGrossVolume,omitempty"`
	CargoNetWeight     *float64        `json:"cargoNetWeight,omitempty"`
	CargoNetVolume     *float64        `json:"cargoNetVolume,omitempty"`
	ExportLicense      string          `json:"exportLicense,omitempty"`
	ImportLicense      string          `json:"importLicense,omitempty"`
	OuterPackaging     *OuterPackaging `json:"outerPackaging,omitempty"`
}

// OuterPackaging represents package counts and types.
type OuterPackaging struct {
	PackageCode        string `json:"packageCode,omitempty"`
	NumberOfPackages   int    `json:"numberOfPackages,omitempty"`
	Description        string `json:"description,omitempty"`
}

// ─────────────────────────────────────────────────────────────────────────────
// Routing & Location Models
// ─────────────────────────────────────────────────────────────────────────────

// ShipmentLocation defines a routing stop (POL, POD, PRE, PDE).
type ShipmentLocation struct {
	Location         Location `json:"location"`         // REQUIRED
	LocationTypeCode string   `json:"locationTypeCode"` // REQUIRED: PRE, POL, POD, PDE, etc.
}

// Location defines a geographical or port reference.
type Location struct {
	UNLocationCode string   `json:"UNLocationCode,omitempty"` // 5-letter UN/LOCODE (e.g. NLRTM, USNYC)
	LocationName   string   `json:"locationName,omitempty"`
	Address        *Address `json:"address,omitempty"`
}

// ─────────────────────────────────────────────────────────────────────────────
// GET /v2/bookings/{bookingReference} Response Models
// ─────────────────────────────────────────────────────────────────────────────

// BookingResponse represents the complete response from GET /v2/bookings/{bookingReference}.
type BookingResponse struct {
	CarrierBookingRequestReference string               `json:"carrierBookingRequestReference,omitempty"`
	CarrierBookingReference        string               `json:"carrierBookingReference,omitempty"`
	BookingChannelReference        string               `json:"bookingChannelReference"`
	BookingStatus                  string               `json:"bookingStatus"`                  // RECEIVED, CONFIRMED, etc.
	AmendedBookingStatus           string               `json:"amendedBookingStatus,omitempty"` // AMENDMENT_RECEIVED, etc.
	BookingCancellationStatus      string               `json:"bookingCancellationStatus,omitempty"`
	ReceiptTypeAtOrigin            string               `json:"receiptTypeAtOrigin"`
	DeliveryTypeAtDestination       string               `json:"deliveryTypeAtDestination"`
	CargoMovementTypeAtOrigin      string               `json:"cargoMovementTypeAtOrigin"`
	CargoMovementTypeAtDestination string               `json:"cargoMovementTypeAtDestination"`
	ServiceContractReference       string               `json:"serviceContractReference,omitempty"`
	ContractQuotationReference     string               `json:"contractQuotationReference,omitempty"`
	Feedbacks                      []Feedback           `json:"feedbacks,omitempty"`
	TransportPlan                  []TransportPlanLeg   `json:"transportPlan,omitempty"`
	ConfirmedEquipments            []ConfirmedEquipment `json:"confirmedEquipments,omitempty"`
	DocumentParties                DocumentPartiesReq   `json:"documentParties"`
	RequestedEquipments            []RequestedEquipmentShipper `json:"requestedEquipments"`
	ShipmentLocations              []ShipmentLocation   `json:"shipmentLocations"`
}

// Feedback represents warnings, errors, or notices from MSC.
type Feedback struct {
	Code        string `json:"code"`
	Description string `json:"description"`
	Severity    string `json:"severity"` // ERROR, WARN, INFO
}

// TransportPlanLeg represents an individual transport leg of the voyage.
type TransportPlanLeg struct {
	TransportPlanStageCode   string    `json:"transportPlanStageCode"` // PRC, MNC, ONC
	CarrierVoyageNumber      string    `json:"carrierVoyageNumber,omitempty"`
	VesselName               string    `json:"vesselName,omitempty"`
	VesselIMONumber          string    `json:"vesselIMONumber,omitempty"`
	LoadLocation             Location  `json:"loadLocation"`
	DischargeLocation        Location  `json:"dischargeLocation"`
	PlannedDepartureDate     string    `json:"plannedDepartureDate,omitempty"`
	PlannedArrivalDate       string    `json:"plannedArrivalDate,omitempty"`
}

// ConfirmedEquipment represents an allocated container from MSC.
type ConfirmedEquipment struct {
	ISOEquipmentCode    string   `json:"ISOEquipmentCode"`
	Units               int      `json:"units"`
	EquipmentReferences []string `json:"equipmentReferences,omitempty"`
}

// ─────────────────────────────────────────────────────────────────────────────
// PATCH /v2/bookings/{bookingReference} Cancellation Schema
// ─────────────────────────────────────────────────────────────────────────────

// CancelBookingRequest represents a booking or amendment cancellation request.
// MSC strictly mandates a non-empty Reason (max 5000 chars).
type CancelBookingRequest struct {
	BookingStatus             string `json:"bookingStatus,omitempty"`             // "CANCELLED" (pre-confirmation)
	AmendedBookingStatus      string `json:"amendedBookingStatus,omitempty"`      // "AMENDMENT_CANCELLED" (amendment)
	BookingCancellationStatus string `json:"bookingCancellationStatus,omitempty"` // "CANCELLATION_RECEIVED" (post-confirmation)
	Reason                    string `json:"reason"`                              // REQUIRED by MSC
}

// ─────────────────────────────────────────────────────────────────────────────
// Webhook Notification Models (BookingNotification)
// ─────────────────────────────────────────────────────────────────────────────

// BookingNotification represents an inbound CloudEvents callback payload.
type BookingNotification struct {
	SpecVersion          string                  `json:"specversion"`
	ID                   string                  `json:"id"`
	Source               string                  `json:"source"`
	Type                 string                  `json:"type"`
	Time                 time.Time               `json:"time"`
	DataContentType      string                  `json:"datacontenttype"`
	SubscriptionReference string                 `json:"subscriptionReference,omitempty"`
	Data                 BookingNotificationData `json:"data"`
}

// BookingNotificationData holds booking status updates pushed by MSC.
type BookingNotificationData struct {
	BookingStatus                  string     `json:"bookingStatus"`
	AmendedBookingStatus           string     `json:"amendedBookingStatus,omitempty"`
	BookingCancellationStatus      string     `json:"bookingCancellationStatus,omitempty"`
	CarrierBookingRequestReference string     `json:"carrierBookingRequestReference,omitempty"`
	CarrierBookingReference        string     `json:"carrierBookingReference,omitempty"`
	Feedbacks                      []Feedback `json:"feedbacks,omitempty"`
	Booking                        *BookingResponse `json:"booking,omitempty"`
	AmendedBooking                 *BookingResponse `json:"amendedBooking,omitempty"`
}

// NormalizedBookingNotificationEvent represents the normalized booking lifecycle event decoded from a CloudEvents notification.
type NormalizedBookingNotificationEvent struct {
	ProviderCode                   string     `json:"provider_code"`
	EventID                        string     `json:"event_id"`
	EventType                      string     `json:"event_type"`
	EventTimestamp                 time.Time  `json:"event_timestamp"`
	SubscriptionReference          string     `json:"subscription_reference,omitempty"`
	CarrierBookingRequestReference string     `json:"carrier_booking_request_reference,omitempty"`
	CarrierBookingReference        string     `json:"carrier_booking_reference,omitempty"`
	BookingChannelReference        string     `json:"booking_channel_reference,omitempty"`
	BookingStatus                  string     `json:"booking_status"`
	AmendedBookingStatus           string     `json:"amended_booking_status,omitempty"`
	BookingCancellationStatus      string     `json:"booking_cancellation_status,omitempty"`
	Feedbacks                      []Feedback `json:"feedbacks,omitempty"`
	RawPayload                     []byte     `json:"-"`
}

const (
	// MaxWebhookPayloadBytes bounds inbound webhook body size to 1MB to prevent DoS.
	MaxWebhookPayloadBytes = 1048576
	// DCSABookingCloudEventTypeV2 is the official DCSA v2.0 event type.
	DCSABookingCloudEventTypeV2 = "org.dcsa.booking.v2"
	// DCSABookingCloudEventTypeLegacy is the legacy DCSA booking notification event type.
	DCSABookingCloudEventTypeLegacy = "org.dcsa.booking.notification"
)

// DecodeBookingNotification safely validates and unmarshals an inbound DCSA CloudEvents payload.
func DecodeBookingNotification(rawBody []byte) (*NormalizedBookingNotificationEvent, *BookingNotification, error) {
	if len(rawBody) == 0 {
		return nil, nil, errors.New("empty webhook payload")
	}
	if len(rawBody) > MaxWebhookPayloadBytes {
		return nil, nil, fmt.Errorf("payload size (%d bytes) exceeds maximum allowed size of %d bytes", len(rawBody), MaxWebhookPayloadBytes)
	}

	var notif BookingNotification
	if err := json.Unmarshal(rawBody, &notif); err != nil {
		return nil, nil, fmt.Errorf("malformed CloudEvents JSON: %w", err)
	}

	// 1. Validate CloudEvents specification version
	if notif.SpecVersion != "1.0" {
		return nil, nil, fmt.Errorf("unsupported CloudEvents specversion %q; expected \"1.0\"", notif.SpecVersion)
	}

	// 2. Validate mandatory CloudEvents metadata
	if strings.TrimSpace(notif.ID) == "" {
		return nil, nil, errors.New("missing required CloudEvents field: id")
	}
	if len(notif.ID) > 100 {
		return nil, nil, fmt.Errorf("CloudEvents id exceeds maximum length of 100 characters (%d chars)", len(notif.ID))
	}
	if strings.TrimSpace(notif.Source) == "" {
		return nil, nil, errors.New("missing required CloudEvents field: source")
	}
	if len(notif.Source) > 4096 {
		return nil, nil, fmt.Errorf("CloudEvents source exceeds maximum length of 4096 characters (%d chars)", len(notif.Source))
	}
	if notif.Time.IsZero() {
		return nil, nil, errors.New("missing required CloudEvents field: time")
	}

	// 3. Validate supported event type
	eventType := strings.TrimSpace(notif.Type)
	if eventType != DCSABookingCloudEventTypeV2 && eventType != DCSABookingCloudEventTypeLegacy {
		return nil, nil, fmt.Errorf("unsupported CloudEvents event type %q; expected %q", notif.Type, DCSABookingCloudEventTypeV2)
	}

	// 4. Validate content type if explicitly provided
	if notif.DataContentType != "" && !strings.Contains(strings.ToLower(notif.DataContentType), "application/json") {
		return nil, nil, fmt.Errorf("unsupported datacontenttype %q; expected application/json", notif.DataContentType)
	}

	// 5. Validate mandatory payload data
	bookingStatus := strings.TrimSpace(notif.Data.BookingStatus)
	if bookingStatus == "" {
		return nil, nil, errors.New("missing required booking status in notification data")
	}

	bkgReqRef := strings.TrimSpace(notif.Data.CarrierBookingRequestReference)
	bkgRef := strings.TrimSpace(notif.Data.CarrierBookingReference)
	var channelRef string
	if notif.Data.Booking != nil && notif.Data.Booking.BookingChannelReference != "" {
		channelRef = strings.TrimSpace(notif.Data.Booking.BookingChannelReference)
	}

	// Ensure at least one booking identifier is present
	if bkgReqRef == "" && bkgRef == "" && channelRef == "" {
		return nil, nil, errors.New("notification data must provide at least one of carrierBookingReference, carrierBookingRequestReference, or bookingChannelReference")
	}

	normEvent := &NormalizedBookingNotificationEvent{
		ProviderCode:                   "MSC",
		EventID:                        notif.ID,
		EventType:                      eventType,
		EventTimestamp:                 notif.Time,
		SubscriptionReference:          notif.SubscriptionReference,
		CarrierBookingRequestReference: bkgReqRef,
		CarrierBookingReference:        bkgRef,
		BookingChannelReference:        channelRef,
		BookingStatus:                  bookingStatus,
		AmendedBookingStatus:           strings.TrimSpace(notif.Data.AmendedBookingStatus),
		BookingCancellationStatus:      strings.TrimSpace(notif.Data.BookingCancellationStatus),
		Feedbacks:                      notif.Data.Feedbacks,
		RawPayload:                     rawBody,
	}

	return normEvent, &notif, nil
}

