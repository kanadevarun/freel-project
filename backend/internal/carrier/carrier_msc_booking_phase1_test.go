package carrier_test

import (
	"encoding/json"
	"testing"

	"github.com/freel/backend/internal/carrier/adapters"
	"github.com/freel/backend/internal/carrier/domain"
	"github.com/stretchr/testify/assert"
	"github.com/stretchr/testify/require"
)

// =============================================================================
// MSC DCSA Booking API v2.0 — Phase 1 Test Suite
// Validates Data Contracts, Persistence Models, Codec & Safety Foundations
// =============================================================================

// TEST 1 — ISO 6346 Equipment Code Normalizer Exhaustive Verification
func TestMSCBookingPhase1_EquipmentCodeNormalization(t *testing.T) {
	testCases := []struct {
		name        string
		commercial  string
		expectedISO string
		expectErr   bool
	}{
		// Standard Dry 20'
		{"20GP", "20GP", "22G1", false},
		{"20DC", "20DC", "22G1", false},
		{"20DV", "20DV", "22G1", false},
		{"20FT", "20FT", "22G1", false},
		{"20'", "20'", "22G1", false},
		{"20 DRY", "20 DRY", "22G1", false},
		{"20 STANDARD", "20 STANDARD", "22G1", false},

		// Standard Dry 40'
		{"40GP", "40GP", "42G1", false},
		{"40DC", "40DC", "42G1", false},
		{"40DV", "40DV", "42G1", false},
		{"40FT", "40FT", "42G1", false},
		{"40'", "40'", "42G1", false},
		{"40 DRY", "40 DRY", "42G1", false},
		{"40 STANDARD", "40 STANDARD", "42G1", false},

		// High Cube 40'
		{"40HC", "40HC", "45G1", false},
		{"40HQ", "40HQ", "45G1", false},
		{"40 HIGH CUBE", "40 HIGH CUBE", "45G1", false},
		{"40' HIGH CUBE", "40' HIGH CUBE", "45G1", false},
		{"40' HC", "40' HC", "45G1", false},
		{"lowercase 40hc", "40hc", "45G1", false},
		{"whitespace padded 40hc", "  40HC  ", "45G1", false},

		// High Cube 45'
		{"45HC", "45HC", "L5G1", false},
		{"45HQ", "45HQ", "L5G1", false},
		{"45 HIGH CUBE", "45 HIGH CUBE", "L5G1", false},
		{"45' HIGH CUBE", "45' HIGH CUBE", "L5G1", false},

		// Reefer 20'
		{"20RF", "20RF", "22R1", false},
		{"20RE", "20RE", "22R1", false},
		{"20 REEFER", "20 REEFER", "22R1", false},
		{"20' REEFER", "20' REEFER", "22R1", false},

		// Reefer 40'
		{"40RF", "40RF", "42R1", false},
		{"40RE", "40RE", "42R1", false},
		{"40 REEFER", "40 REEFER", "42R1", false},

		// Reefer High Cube 40'
		{"40RH", "40RH", "45R1", false},
		{"40HR", "40HR", "45R1", false},
		{"40 REEFER HC", "40 REEFER HC", "45R1", false},
		{"40' REEFER HIGH CUBE", "40' REEFER HIGH CUBE", "45R1", false},
		{"40' HR", "40' HR", "45R1", false},

		// Special Equipment: Open Top, Flat Rack, Tank
		{"20OT", "20OT", "22U1", false},
		{"40OT", "40OT", "42U1", false},
		{"20FR", "20FR", "22P1", false},
		{"40FR", "40FR", "42P1", false},
		{"20TK", "20TK", "22T1", false},
		{"ISO TANK", "ISO TANK", "22T1", false},

		// Direct valid ISO codes (Passthrough)
		{"ISO 45G1", "45G1", "45G1", false},
		{"ISO 22G1", "22G1", "22G1", false},
		{"ISO 42G1", "42G1", "42G1", false},
		{"ISO 22R1", "22R1", "22R1", false},
		{"ISO 45R1", "45R1", "45R1", false},
		{"Custom ISO 99ZZ", "99ZZ", "99ZZ", false},

		// Invalid, empty, or ambiguous inputs (Must error explicitly)
		{"Empty string", "", "", true},
		{"Whitespace only", "   ", "", true},
		{"Ambiguous '40'", "40", "", true},
		{"Generic 'CONTAINER'", "CONTAINER", "", true},
		{"Non-existent alias 'FLYING_BOX'", "FLYING_BOX", "", true},
		{"Invalid ISO length (3 chars)", "45G", "", true},
		{"Invalid ISO length (5 chars)", "45G11", "", true},
		{"Special characters '$$$$'", "$$$$", "", true},
	}

	for _, tc := range testCases {
		t.Run(tc.name, func(t *testing.T) {
			iso, err := adapters.NormalizeToISOEquipmentCode(tc.commercial)
			if tc.expectErr {
				assert.Error(t, err, "Expected error for input %q", tc.commercial)
				assert.Empty(t, iso)
			} else {
				require.NoError(t, err, "Unexpected error for input %q", tc.commercial)
				assert.Equal(t, tc.expectedISO, iso)
			}
		})
	}

	// Comprehensive Reverse Mapping Verification
	reverseCases := map[string]string{
		"22G1": "20GP",
		"42G1": "40GP",
		"45G1": "40HC",
		"L5G1": "45HC",
		"22R1": "20RF",
		"42R1": "40RF",
		"45R1": "40RH",
		"22U1": "20OT",
		"42U1": "40OT",
		"22P1": "20FR",
		"42P1": "40FR",
		"22T1": "20TK",
		"99ZZ": "99ZZ",    // Unmapped ISO passthrough
		"":     "UNKNOWN", // Empty returns UNKNOWN
	}
	for iso, expectedComm := range reverseCases {
		assert.Equal(t, expectedComm, adapters.NormalizeFromISOEquipmentCode(iso), "Reverse mapping failed for %s", iso)
	}
}

// TEST 2 — Booking Channel Reference Formatter, Boundary & Uniqueness Tests
func TestMSCBookingPhase1_BookingChannelReferenceValidation(t *testing.T) {
	// Standard typical ID
	ref1, err := domain.FormatBookingChannelReference(1)
	require.NoError(t, err)
	assert.Equal(t, "LHQ-BKG-1", ref1)
	assert.Equal(t, 9, len(ref1))

	ref101, err := domain.FormatBookingChannelReference(101)
	require.NoError(t, err)
	assert.Equal(t, "LHQ-BKG-101", ref101)
	assert.Equal(t, 11, len(ref101))

	// Large 9-digit ID
	ref9, err := domain.FormatBookingChannelReference(999999999)
	require.NoError(t, err)
	assert.Equal(t, "LHQ-BKG-999999999", ref9)
	assert.Equal(t, 17, len(ref9))

	// Exact boundary test: exactly 20 characters (12-digit booking ID)
	// "LHQ-BKG-" (8 chars) + 12 digits = 20 chars
	maxID := int64(999999999999)
	ref20, err := domain.FormatBookingChannelReference(maxID)
	require.NoError(t, err)
	assert.Equal(t, "LHQ-BKG-999999999999", ref20)
	assert.Equal(t, 20, len(ref20), "Must be exactly 20 chars")

	// Boundary breach: 21 characters (13-digit booking ID)
	// Must return an explicit error and NEVER silently truncate
	tooLargeID := int64(1000000000000)
	refOverflow, err := domain.FormatBookingChannelReference(tooLargeID)
	assert.Error(t, err, "Must reject reference exceeding 20 characters")
	assert.Contains(t, err.Error(), "exceeds MSC max length of 20 chars")
	assert.Empty(t, refOverflow, "Must not return truncated string")

	// Invalid ID boundary tests
	_, errZero := domain.FormatBookingChannelReference(0)
	assert.Error(t, errZero, "Must reject booking ID 0")

	_, errNeg := domain.FormatBookingChannelReference(-1)
	assert.Error(t, errNeg, "Must reject negative booking ID -1")

	_, errNegLarge := domain.FormatBookingChannelReference(-999999)
	assert.Error(t, errNegLarge, "Must reject negative booking ID")

	// Uniqueness Test across distinct booking records
	refs := make(map[string]bool)
	for id := int64(1); id <= 1000; id++ {
		formatted, err := domain.FormatBookingChannelReference(id)
		require.NoError(t, err)
		assert.False(t, refs[formatted], "Duplicate reference detected: %s", formatted)
		refs[formatted] = true
	}
	assert.Len(t, refs, 1000, "All 1000 generated references must be globally unique")
}

// TEST 3 — CreateBookingRequest JSON Serialization (Matching MSC Spec Example)
func TestMSCBookingPhase1_CreateBookingRequestSerialization(t *testing.T) {
	req := domain.CreateBookingRequest{
		BookingChannelReference:        "LHQ-BKG-101",
		ReceiptTypeAtOrigin:            "CY",
		DeliveryTypeAtDestination:       "CY",
		CargoMovementTypeAtOrigin:      "FCL",
		CargoMovementTypeAtDestination: "FCL",
		IsEquipmentSubstitutionAllowed: false,
		ServiceContractReference:       "SC-MSC-2026-99",
		DocumentParties: domain.DocumentPartiesReq{
			BookingAgent: domain.BookingAgent{
				PartyName: "LogisticsHQ Forwarding Ltd",
				Address: &domain.Address{
					Street:  "Marine Lines 42",
					City:    "Mumbai",
					Country: "IN",
				},
			},
			Shipper: &domain.ShipperParty{
				PartyName: "Acme Exporting Corp",
			},
			Consignee: &domain.ConsigneeParty{
				PartyName: "Global Imports BV",
			},
		},
		RequestedEquipments: []domain.RequestedEquipmentShipper{
			{
				ISOEquipmentCode: "45G1",
				IsShipperOwned:   false,
				Units:            2,
				Commodities: []domain.Commodity{
					{
						CommodityType: "Consumer Electronics",
						HSCodes:       []string{"851712"},
					},
				},
			},
		},
		ShipmentLocations: []domain.ShipmentLocation{
			{
				LocationTypeCode: "POL",
				Location: domain.Location{
					UNLocationCode: "INNSA",
					LocationName:   "Nhava Sheva",
				},
			},
			{
				LocationTypeCode: "POD",
				Location: domain.Location{
					UNLocationCode: "NLRTM",
					LocationName:   "Rotterdam",
				},
			},
		},
	}

	bodyBytes, err := json.Marshal(req)
	require.NoError(t, err)

	// Verify JSON structure against OpenAPI expectations
	var parsed map[string]interface{}
	err = json.Unmarshal(bodyBytes, &parsed)
	require.NoError(t, err)

	// Verify all 9 required keys exist
	requiredKeys := []string{
		"bookingChannelReference",
		"receiptTypeAtOrigin",
		"deliveryTypeAtDestination",
		"cargoMovementTypeAtOrigin",
		"cargoMovementTypeAtDestination",
		"isEquipmentSubstitutionAllowed",
		"documentParties",
		"requestedEquipments",
		"shipmentLocations",
	}
	for _, key := range requiredKeys {
		assert.Contains(t, parsed, key, "Missing required key: %s", key)
	}

	// Verify documentParties is an object with bookingAgent
	parties, ok := parsed["documentParties"].(map[string]interface{})
	require.True(t, ok, "documentParties must be a JSON object, not a list")
	assert.Contains(t, parties, "bookingAgent")
	assert.Contains(t, parties, "shipper")
	assert.Contains(t, parties, "consignee")

	// Verify requestedEquipments contains ISOEquipmentCode and nested commodities
	equipList, ok := parsed["requestedEquipments"].([]interface{})
	require.True(t, ok)
	require.Len(t, equipList, 1)

	eq0 := equipList[0].(map[string]interface{})
	assert.Equal(t, "45G1", eq0["ISOEquipmentCode"])
	assert.Equal(t, float64(2), eq0["units"])
	assert.Equal(t, false, eq0["isShipperOwned"])
	assert.Contains(t, eq0, "commodities")
}

// TEST 4 — CreateBookingResponse (202 Accepted Response Parsing)
func TestMSCBookingPhase1_CreateBookingResponseParsing(t *testing.T) {
	// MSC returns ONLY carrierBookingRequestReference in the 202 response
	rawMSC202 := []byte(`{
		"carrierBookingRequestReference": "24595eb0-5cfc-4381-9c3a-cedc1975e9aa"
	}`)

	var resp domain.CreateBookingResponse
	err := json.Unmarshal(rawMSC202, &resp)
	require.NoError(t, err)
	assert.Equal(t, "24595eb0-5cfc-4381-9c3a-cedc1975e9aa", resp.CarrierBookingRequestReference)
}

// TEST 5 — BookingResponse GET Parsing (Complete Allocation & Feedbacks)
func TestMSCBookingPhase1_BookingResponseGETParsing(t *testing.T) {
	rawGET := []byte(`{
		"carrierBookingRequestReference": "24595eb0-5cfc-4381-9c3a-cedc1975e9aa",
		"carrierBookingReference": "MSC88991122",
		"bookingChannelReference": "LHQ-BKG-101",
		"bookingStatus": "CONFIRMED",
		"amendedBookingStatus": "AMENDMENT_CONFIRMED",
		"receiptTypeAtOrigin": "CY",
		"deliveryTypeAtDestination": "CY",
		"cargoMovementTypeAtOrigin": "FCL",
		"cargoMovementTypeAtDestination": "FCL",
		"documentParties": {
			"bookingAgent": { "partyName": "LogisticsHQ Forwarding Ltd" }
		},
		"transportPlan": [
			{
				"transportPlanStageCode": "MNC",
				"vesselName": "MSC OSCAR",
				"carrierVoyageNumber": "2601W",
				"loadLocation": { "UNLocationCode": "INNSA" },
				"dischargeLocation": { "UNLocationCode": "NLRTM" },
				"plannedDepartureDate": "2026-11-15",
				"plannedArrivalDate": "2026-12-05"
			}
		],
		"confirmedEquipments": [
			{
				"ISOEquipmentCode": "45G1",
				"units": 2
			}
		],
		"feedbacks": [
			{
				"code": "INFO-001",
				"description": "Space confirmed on MSC OSCAR 2601W",
				"severity": "INFO"
			}
		]
	}`)

	var bkg domain.BookingResponse
	err := json.Unmarshal(rawGET, &bkg)
	require.NoError(t, err)

	assert.Equal(t, "MSC88991122", bkg.CarrierBookingReference)
	assert.Equal(t, domain.MSCStatusConfirmed, bkg.BookingStatus)
	assert.Equal(t, domain.MSCAmendmentStatusConfirmed, bkg.AmendedBookingStatus)
	require.Len(t, bkg.TransportPlan, 1)
	assert.Equal(t, "MSC OSCAR", bkg.TransportPlan[0].VesselName)
	assert.Equal(t, "2601W", bkg.TransportPlan[0].CarrierVoyageNumber)
	require.Len(t, bkg.Feedbacks, 1)
	assert.Equal(t, "INFO", bkg.Feedbacks[0].Severity)
}

// TEST 6 — CancelBookingRequest Serialization
func TestMSCBookingPhase1_CancelBookingRequestSerialization(t *testing.T) {
	// Pre-confirmation cancellation
	preConfirm := domain.CancelBookingRequest{
		BookingStatus: "CANCELLED",
		Reason:        "Shipper requested cancellation due to production delay",
	}
	preBytes, err := json.Marshal(preConfirm)
	require.NoError(t, err)
	assert.Contains(t, string(preBytes), `"bookingStatus":"CANCELLED"`)
	assert.Contains(t, string(preBytes), `"reason":"Shipper requested cancellation`)

	// Post-confirmation cancellation request
	postConfirm := domain.CancelBookingRequest{
		BookingCancellationStatus: "CANCELLATION_RECEIVED",
		Reason:                    "Consignment cancelled by mutual commercial agreement",
	}
	postBytes, err := json.Marshal(postConfirm)
	require.NoError(t, err)
	assert.Contains(t, string(postBytes), `"bookingCancellationStatus":"CANCELLATION_RECEIVED"`)
	assert.Contains(t, string(postBytes), `"reason":"Consignment cancelled`)
}

// TEST 7 — Inbound BookingNotification Webhook Parsing
func TestMSCBookingPhase1_BookingNotificationParsing(t *testing.T) {
	rawWebhook := []byte(`{
		"specversion": "1.0",
		"id": "notif-uuid-999",
		"source": "https://portal.api.msc.com/booking",
		"type": "org.dcsa.booking.notification",
		"time": "2026-10-30T15:04:05Z",
		"datacontenttype": "application/json",
		"data": {
			"bookingStatus": "CONFIRMED",
			"carrierBookingRequestReference": "24595eb0-5cfc-4381-9c3a-cedc1975e9aa",
			"carrierBookingReference": "MSC99881100"
		}
	}`)

	var notif domain.BookingNotification
	err := json.Unmarshal(rawWebhook, &notif)
	require.NoError(t, err)

	assert.Equal(t, "1.0", notif.SpecVersion)
	assert.Equal(t, "org.dcsa.booking.notification", notif.Type)
	assert.Equal(t, domain.MSCStatusConfirmed, notif.Data.BookingStatus)
	assert.Equal(t, "MSC99881100", notif.Data.CarrierBookingReference)
}

// TEST 8 — Local Operational Statuses & Recovery Safety
func TestMSCBookingPhase1_OperationalRecoveryStatuses(t *testing.T) {
	// Verify local state constants
	assert.Equal(t, "AWAITING_CARRIER_INTAKE", domain.CarrierBookingStatusAwaitingIntake)
	assert.Equal(t, "SUBMISSION_UNKNOWN", domain.CarrierBookingStatusSubmissionUnknown)

	// Ensure local statuses cannot collide with carrier status constants
	assert.NotEqual(t, domain.CarrierBookingStatusAwaitingIntake, domain.MSCStatusReceived)
	assert.NotEqual(t, domain.CarrierBookingStatusSubmissionUnknown, domain.MSCStatusRejected)
}
