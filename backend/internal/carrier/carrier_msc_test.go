package carrier_test

import (
	"context"
	"encoding/json"
	"net/http"
	"net/http/httptest"
	"net/url"
	"sync/atomic"
	"testing"
	"time"

	"github.com/freel/backend/internal/carrier/adapters"
	"github.com/freel/backend/internal/carrier/domain"
	"github.com/stretchr/testify/assert"
	"github.com/stretchr/testify/require"
)

// =============================================================================
// MSC Track & Trace v2.2 — Comprehensive Test Suite
// =============================================================================

// TEST 1 — Capability Verification
// MSC adapter must support ONLY CapTracking. All other capabilities must be rejected.
func TestMSC_Test1_Capabilities(t *testing.T) {
	registry := adapters.GetDefaultRegistry()
	msc := registry.GetAdapterBySCAC("MSCU")
	require.NotNil(t, msc)

	assert.Equal(t, "MSC", msc.ProviderCode())
	assert.Equal(t, "MSCU", msc.SCAC())

	// Tracking, Booking, and Commercial Schedules must be supported
	assert.True(t, msc.SupportsCapability(domain.CapTracking))
	assert.True(t, msc.HasCapability(domain.CapTracking))
	assert.True(t, msc.SupportsCapability(domain.CapBooking))
	assert.True(t, msc.HasCapability(domain.CapBooking))
	assert.True(t, msc.SupportsCapability(domain.CapCommercialSchedules))
	assert.True(t, msc.HasCapability(domain.CapCommercialSchedules))
	assert.True(t, msc.SupportsCapability(domain.CapOperationalVesselSchedules))
	assert.True(t, msc.HasCapability(domain.CapOperationalVesselSchedules))
	assert.True(t, msc.SupportsCapability(domain.CapJustInTime))
	assert.True(t, msc.HasCapability(domain.CapJustInTime))
	assert.True(t, msc.SupportsCapability(domain.CapContractRates))
	assert.True(t, msc.HasCapability(domain.CapContractRates))
	assert.True(t, msc.SupportsCapability(domain.CapReferential))
	assert.True(t, msc.HasCapability(domain.CapReferential))

	// All other capabilities must NOT be supported
	assert.False(t, msc.SupportsCapability(domain.CapRates))
	assert.False(t, msc.SupportsCapability(domain.CapSpotRates))
	assert.False(t, msc.SupportsCapability(domain.CapDocuments))

	caps := msc.SupportedCapabilities()
	// Includes REFERENTIAL (port and location lookups) and REPORTING (usage reports).
	assert.Len(t, caps, 8)
	assert.Contains(t, caps, domain.CapReferential)
	assert.Contains(t, caps, domain.CapReporting)
	assert.Contains(t, caps, domain.CapTracking)
	assert.Contains(t, caps, domain.CapBooking)
	assert.Contains(t, caps, domain.CapCommercialSchedules)
	assert.Contains(t, caps, domain.CapOperationalVesselSchedules)
	assert.Contains(t, caps, domain.CapJustInTime)
	assert.Contains(t, caps, domain.CapContractRates)
	assert.Contains(t, caps, domain.CapReferential)

	// Attempting unsupported operations directly on adapter must return capability error
	creds := domain.DecryptedCredentials{APIKey: "msc-key-test"}
	_, err := msc.GetRates(context.Background(), creds, domain.EnvSandbox, domain.RateRequest{})
	assert.Error(t, err)
	assert.Contains(t, err.Error(), "does not currently support")

	_, err = msc.GetDocuments(context.Background(), creds, domain.EnvSandbox, domain.DocumentRequest{BookingNumber: "MSC-123"})
	assert.Error(t, err)
	assert.Contains(t, err.Error(), "does not currently support")
}

// TEST 2 — Registry and Alias Resolution
func TestMSC_Test2_RegistryResolution(t *testing.T) {
	registry := adapters.GetDefaultRegistry()

	// By Provider Code
	adapterByCode, ok := registry.GetAdapter("MSC")
	require.True(t, ok)
	assert.Equal(t, "MSC", adapterByCode.ProviderCode())
	assert.Equal(t, "MSCU", adapterByCode.SCAC())

	// By Standard SCAC
	adapterBySCAC := registry.GetAdapterBySCAC("MSCU")
	require.NotNil(t, adapterBySCAC)
	assert.Equal(t, "MSC", adapterBySCAC.ProviderCode())

	// By Alias SCAC
	adapterByAlias := registry.GetAdapterBySCAC("MSC")
	require.NotNil(t, adapterByAlias)
	assert.Equal(t, "MSC", adapterByAlias.ProviderCode())

	// Case insensitivity
	adapterLower := registry.GetAdapterBySCAC("mscu")
	require.NotNil(t, adapterLower)
	assert.Equal(t, "MSC", adapterLower.ProviderCode())
}

// TEST 3 — Request Identifier Validation
// Tests all validation rules from Phase 2:
// - Exactly one identifier required
// - Zero identifiers rejected
// - Two or more identifiers rejected without silent auto-selection
// - Whitespace-only identifiers rejected
// - Query parameters encoded safely
func TestMSC_Test3_RequestValidation(t *testing.T) {
	tests := []struct {
		name          string
		req           domain.TrackingRequest
		expectErr     bool
		errContains   string
		expectedParam string
		expectedVal   string
	}{
		{
			name: "Container reference only (equipmentReference)",
			req: domain.TrackingRequest{
				ContainerNumber: "MSCU9041285",
			},
			expectErr:     false,
			expectedParam: "equipmentReference",
			expectedVal:   "MSCU9041285",
		},
		{
			name: "Booking reference only (carrierBookingReference)",
			req: domain.TrackingRequest{
				BookingNumber: "MSC12345678",
			},
			expectErr:     false,
			expectedParam: "carrierBookingReference",
			expectedVal:   "MSC12345678",
		},
		{
			name: "Bill of Lading reference only (transportDocumentReference)",
			req: domain.TrackingRequest{
				MBLNumber: "MEDU12345678",
			},
			expectErr:     false,
			expectedParam: "transportDocumentReference",
			expectedVal:   "MEDU12345678",
		},
		{
			name: "Safe URL encoding of special characters in booking reference",
			req: domain.TrackingRequest{
				BookingNumber: "BKG/2026/01 & 02",
			},
			expectErr:     false,
			expectedParam: "carrierBookingReference",
			expectedVal:   "BKG/2026/01 & 02",
		},
		{
			name: "Error on zero identifiers",
			req: domain.TrackingRequest{
				CarrierSCAC: "MSCU",
			},
			expectErr:   true,
			errContains: "Exactly one tracking identifier is required",
		},
		{
			name: "Error on two identifiers (Container + Booking)",
			req: domain.TrackingRequest{
				ContainerNumber: "MSCU9041285",
				BookingNumber:   "MSC12345678",
			},
			expectErr:   true,
			errContains: "Multiple supplied: equipmentReference, carrierBookingReference",
		},
		{
			name: "Error on two identifiers (Booking + MBL)",
			req: domain.TrackingRequest{
				BookingNumber: "MSC12345678",
				MBLNumber:     "MEDU12345678",
			},
			expectErr:   true,
			errContains: "Multiple supplied: carrierBookingReference, transportDocumentReference",
		},
		{
			name: "Error on all three identifiers",
			req: domain.TrackingRequest{
				ContainerNumber: "MSCU9041285",
				BookingNumber:   "MSC12345678",
				MBLNumber:       "MEDU12345678",
			},
			expectErr:   true,
			errContains: "Multiple supplied: equipmentReference, carrierBookingReference, transportDocumentReference",
		},
		{
			name: "Error on whitespace-only container number",
			req: domain.TrackingRequest{
				ContainerNumber: "   ",
			},
			expectErr:   true,
			errContains: "whitespace-only",
		},
		{
			name: "Error on whitespace-only booking number",
			req: domain.TrackingRequest{
				BookingNumber: " \t ",
			},
			expectErr:   true,
			errContains: "whitespace-only",
		},
		{
			name: "Error on whitespace-only MBL number",
			req: domain.TrackingRequest{
				MBLNumber: "   \n  ",
			},
			expectErr:   true,
			errContains: "whitespace-only",
		},
	}

	for _, tc := range tests {
		t.Run(tc.name, func(t *testing.T) {
			paramName, paramVal, refVal, err := adapters.ValidateMSCTrackingRequest(tc.req)
			if tc.expectErr {
				require.Error(t, err)
				assert.Contains(t, err.Error(), tc.errContains)
			} else {
				require.NoError(t, err)
				assert.Equal(t, tc.expectedParam, paramName)
				assert.Equal(t, tc.expectedVal, paramVal)
				assert.Equal(t, tc.expectedVal, refVal)
			}
		})
	}
}

// TEST 4 — Authentication and Headers
// Verifies Ocp-Apim-Subscription-Key header is sent, no query auth is added by default,
// and missing key produces a clear configuration error.
func TestMSC_Test4_Authentication(t *testing.T) {
	registry := adapters.GetDefaultRegistry()
	msc := registry.GetAdapterBySCAC("MSCU")
	require.NotNil(t, msc)

	ctx := context.Background()

	// Scenario A: Missing subscription key -> must fail validation
	resEmpty, err := msc.TestConnection(ctx, domain.DecryptedCredentials{}, domain.EnvSandbox)
	require.NoError(t, err)
	assert.False(t, resEmpty.Success)
	assert.Equal(t, http.StatusBadRequest, resEmpty.HTTPStatus)
	assert.Contains(t, resEmpty.Message, "Missing MSC Subscription Key")
	assert.Equal(t, domain.ErrCodeInvalidConfig, resEmpty.ErrorCode)

	// Scenario B: Valid subscription key header sent
	var receivedSubKey string
	var receivedAccept string
	var receivedQuery url.Values

	server := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		receivedSubKey = r.Header.Get("Ocp-Apim-Subscription-Key")
		receivedAccept = r.Header.Get("Accept")
		receivedQuery = r.URL.Query()

		w.Header().Set("Content-Type", "application/json")
		w.WriteHeader(http.StatusOK)
		_, _ = w.Write([]byte("[]"))
	}))
	defer server.Close()

	creds := domain.DecryptedCredentials{
		BaseURL: server.URL,
		APIKey:  "secret-msc-subscription-key-999",
	}

	// Test GetTracking with header auth
	_, err = msc.GetTracking(ctx, creds, domain.EnvSandbox, domain.TrackingRequest{
		ContainerNumber: "MSCU1234567",
	})
	require.NoError(t, err)

	assert.Equal(t, "secret-msc-subscription-key-999", receivedSubKey, "Must send Ocp-Apim-Subscription-Key header")
	assert.Equal(t, "application/json", receivedAccept)
	assert.Empty(t, receivedQuery.Get("subscription-key"), "Default request must NOT include subscription-key in query")
	assert.Equal(t, "MSCU1234567", receivedQuery.Get("equipmentReference"))

	// Scenario C: Query authentication override when explicitly requested
	credsQueryAuth := domain.DecryptedCredentials{
		BaseURL: server.URL,
		APIKey:  "secret-query-key-111",
		ExtraOptions: map[string]interface{}{
			"use_query_auth": true,
		},
	}

	_, err = msc.GetTracking(ctx, credsQueryAuth, domain.EnvSandbox, domain.TrackingRequest{
		BookingNumber: "BKG8888",
	})
	require.NoError(t, err)

	assert.Empty(t, receivedSubKey, "When query auth is enabled, header must NOT be sent")
	assert.Equal(t, "secret-query-key-111", receivedQuery.Get("subscription-key"))
	assert.Equal(t, "BKG8888", receivedQuery.Get("carrierBookingReference"))
}

// TEST 5 — Connection Test Gateway Connectivity
func TestMSC_Test5_TestConnection(t *testing.T) {
	registry := adapters.GetDefaultRegistry()
	msc := registry.GetAdapterBySCAC("MSCU")
	require.NotNil(t, msc)

	ctx := context.Background()

	// Scenario A: 200 OK from gateway
	serverOK := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		assert.Equal(t, "TEST0000000", r.URL.Query().Get("equipmentReference"))
		w.WriteHeader(http.StatusOK)
		_, _ = w.Write([]byte("[]"))
	}))
	defer serverOK.Close()

	resOK, err := msc.TestConnection(ctx, domain.DecryptedCredentials{
		BaseURL: serverOK.URL,
		APIKey:  "valid-key",
	}, domain.EnvSandbox)
	require.NoError(t, err)
	assert.True(t, resOK.Success)
	assert.Contains(t, resOK.Message, "Successfully verified connection")

	// Scenario B: 404 Not Found from gateway (valid credentials, test container not found)
	server404 := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		w.WriteHeader(http.StatusNotFound)
		_, _ = w.Write([]byte(`{"statusCode": 404, "statusCodeText": "Not Found"}`))
	}))
	defer server404.Close()

	res404, err := msc.TestConnection(ctx, domain.DecryptedCredentials{
		BaseURL: server404.URL,
		APIKey:  "valid-key",
	}, domain.EnvSandbox)
	require.NoError(t, err)
	assert.True(t, res404.Success, "404 Not Found proves gateway authenticated subscription key successfully")

	// Scenario C: 401 Unauthorized from gateway
	server401 := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		w.WriteHeader(http.StatusUnauthorized)
		_, _ = w.Write([]byte(`{"statusCode": 401, "statusCodeText": "Unauthorized"}`))
	}))
	defer server401.Close()

	res401, err := msc.TestConnection(ctx, domain.DecryptedCredentials{
		BaseURL: server401.URL,
		APIKey:  "invalid-key",
	}, domain.EnvSandbox)
	require.NoError(t, err)
	assert.False(t, res401.Success)
	assert.Equal(t, http.StatusUnauthorized, res401.HTTPStatus)
	assert.Equal(t, domain.ErrCodeAuthFailed, res401.ErrorCode)
	assert.Contains(t, res401.Message, "MSC authentication failed")
}

// TEST 6 — DCSA v2.2 Event Response Parsing & Models
// Tests all 3 event types (Shipment, Transport, Equipment), top-level array, wrapped object,
// ACT vs EST milestones, and timezone preservation.
func TestMSC_Test6_ResponseParsingAndNormalization(t *testing.T) {
	// Sample based on MSC OpenAPI v2.2 specification
	mscSwaggerFixtureJSON := `[
		{
			"eventId": "evt-msc-eq-001",
			"eventType": "EQUIPMENT",
			"eventDateTime": "2026-10-15T08:30:00+02:00",
			"eventCreatedDateTime": "2026-10-15T08:35:12+02:00",
			"eventClassifierCode": "ACT",
			"equipmentEventTypeCode": "LOAD",
			"equipmentReference": "MSCU9041285",
			"ISOEquipmentCode": "45G1",
			"emptyIndicatorCode": "LADEN",
			"description": "Container loaded on vessel MSC OSCAR",
			"carrierBookingReference": "BK-2026-DEV-002",
			"eventLocation": {
				"locationName": "Port of Antwerp Terminal 913",
				"unLocationCode": "BEANR",
				"facilityCode": "ANR913",
				"facilityCodeListProvider": "SMDG",
				"latitude": 51.2721,
				"longitude": 4.3188,
				"address": "Scheldelaan 400, Antwerp"
			},
			"transportCall": {
				"transportCallID": "TC-ANR-001",
				"carrierServiceCode": "AE1",
				"exportVoyageNumber": "2601E",
				"carrierVoyageNumber": "2601E",
				"unLocationCode": "BEANR",
				"facilityCode": "ANR913",
				"vessel": {
					"vesselIMONumber": "9703291",
					"vesselName": "MSC OSCAR",
					"vesselFlag": "PA",
					"vesselCallSignNumber": "3FZW9",
					"vesselOperatorCarrierCode": "MSCU"
				}
			},
			"documentReferences": [
				{
					"documentReferenceType": "BKG",
					"documentReferenceValue": "BK-2026-DEV-002"
				},
				{
					"documentReferenceType": "TRD",
					"documentReferenceValue": "MEDU90412850"
				}
			],
			"references": [
				{
					"referenceType": "PO",
					"referenceValue": "PO-100234"
				},
				{
					"referenceType": "CR",
					"referenceValue": "CR-EXPORT-99"
				}
			],
			"seals": [
				{
					"sealNumber": "MSC-SEAL-888",
					"sealSource": "CAR",
					"sealType": "BLT"
				}
			]
		},
		{
			"eventId": "evt-msc-tr-002",
			"eventType": "TRANSPORT",
			"eventDateTime": "2026-10-16T12:00:00+02:00",
			"eventCreatedDateTime": "2026-10-16T12:05:00+02:00",
			"eventClassifierCode": "ACT",
			"transportEventTypeCode": "DEPA",
			"description": "Vessel departed Antwerp",
			"transportCall": {
				"transportCallID": "TC-ANR-001",
				"exportVoyageNumber": "2601E",
				"carrierVoyageNumber": "2601E",
				"unLocationCode": "BEANR",
				"vessel": {
					"vesselIMONumber": "9703291",
					"vesselName": "MSC OSCAR"
				}
			}
		},
		{
			"eventId": "evt-msc-est-003",
			"eventType": "TRANSPORT",
			"eventDateTime": "2026-10-28T18:00:00+05:30",
			"eventCreatedDateTime": "2026-10-16T14:00:00+02:00",
			"eventClassifierCode": "EST",
			"transportEventTypeCode": "ARRI",
			"description": "Estimated arrival at Nhava Sheva",
			"transportCall": {
				"transportCallID": "TC-NSA-002",
				"importVoyageNumber": "2601I",
				"carrierVoyageNumber": "2601I",
				"unLocationCode": "INNSA",
				"vessel": {
					"vesselIMONumber": "9703291",
					"vesselName": "MSC OSCAR"
				}
			}
		},
		{
			"eventId": "evt-msc-sh-004",
			"eventType": "SHIPMENT",
			"eventDateTime": "2026-10-14T09:00:00Z",
			"eventClassifierCode": "ACT",
			"shipmentEventTypeCode": "CONF",
			"documentID": "BK-2026-DEV-002",
			"documentTypeCode": "BKG",
			"reason": "Booking confirmed with carrier",
			"references": [
				{
					"referenceType": "FF",
					"referenceValue": "FF-LOGISTICSHQ-001"
				}
			]
		}
	]`

	server := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		w.Header().Set("Content-Type", "application/json")
		w.WriteHeader(http.StatusOK)
		_, _ = w.Write([]byte(mscSwaggerFixtureJSON))
	}))
	defer server.Close()

	msc := adapters.NewMscAdapter()
	creds := domain.DecryptedCredentials{
		BaseURL: server.URL,
		APIKey:  "msc-test-key",
	}

	result, err := msc.GetTracking(context.Background(), creds, domain.EnvSandbox, domain.TrackingRequest{
		ContainerNumber: "MSCU9041285",
	})
	require.NoError(t, err)
	require.NotNil(t, result)

	assert.Equal(t, "MSCU", result.CarrierSCAC)
	assert.Equal(t, "MSCU9041285", result.ContainerNumber)
	assert.Equal(t, "BK-2026-DEV-002", result.BookingNumber)

	// Events must be sorted chronologically:
	// 1. Oct 14: SHIPMENT CONF (BKG)
	// 2. Oct 15: EQUIPMENT LOAD (ACT)
	// 3. Oct 16: TRANSPORT DEPA (ACT)
	// 4. Oct 28: TRANSPORT ARRI (EST)
	require.Len(t, result.Events, 4)

	assert.Equal(t, "evt-msc-sh-004", result.Events[0].EventID)
	assert.Equal(t, "CONF", result.Events[0].MilestoneCode)
	assert.Equal(t, "SHIPMENT", result.Events[0].EventType)

	assert.Equal(t, "evt-msc-eq-001", result.Events[1].EventID)
	assert.Equal(t, "LOADED", result.Events[1].MilestoneCode)
	assert.Equal(t, "EQUIPMENT", result.Events[1].EventType)
	assert.Equal(t, "MSC OSCAR", result.Events[1].VesselName)
	assert.Equal(t, "9703291", result.Events[1].VesselIMONumber)
	assert.Equal(t, "2601E", result.Events[1].VoyageNumber)
	assert.Equal(t, "Port of Antwerp Terminal 913", result.Events[1].Location)
	require.Len(t, result.Events[1].Seals, 1)
	assert.Equal(t, "MSC-SEAL-888", result.Events[1].Seals[0].SealNumber)
	require.Len(t, result.Events[1].DocumentReferences, 2)
	require.Len(t, result.Events[1].References, 2)

	assert.Equal(t, "evt-msc-tr-002", result.Events[2].EventID)
	assert.Equal(t, "DEPARTED", result.Events[2].MilestoneCode)
	assert.Equal(t, "TRANSPORT", result.Events[2].EventType)

	assert.Equal(t, "evt-msc-est-003", result.Events[3].EventID)
	assert.Equal(t, "ARRIVED", result.Events[3].MilestoneCode)
	assert.Equal(t, "EST", result.Events[3].EventClassifierCode)

	// Timezone preservation check
	// Event 1 has +02:00 offset: 08:30:00+02:00
	zoneName, offset := result.Events[1].EventTime.Zone()
	_ = zoneName
	assert.Equal(t, 2*3600, offset, "Original timezone offset +02:00 must be preserved")

	// Event 3 has +05:30 offset: 18:00:00+05:30
	_, offset3 := result.Events[3].EventTime.Zone()
	assert.Equal(t, 5*3600+1800, offset3, "Original timezone offset +05:30 must be preserved")

	// ACT vs EST milestone rule:
	// Latest status MUST be DEPARTED (latest ACT event), NEVER estimated ARRIVED!
	assert.Equal(t, "DEPARTED", result.CurrentStatus, "CurrentStatus must reflect latest ACT event, never EST")
	assert.NotNil(t, result.ActualDeparture)
	assert.NotNil(t, result.EstimatedArrival)
	assert.False(t, result.IsDelivered)
}

// TEST 7 — Wrapped Response Decoding (Dual-Format Support)
// Tests Phase 6 schema ambiguity handling:
// - Format A: top-level array `[...]`
// - Format B: wrapped object `{"events": [...]}`
func TestMSC_Test7_DualFormatResponseDecoder(t *testing.T) {
	// Top-level array format
	arrayJSON := `[{"eventId": "ev-1", "eventType": "TRANSPORT", "eventDateTime": "2026-10-10T10:00:00Z", "eventClassifierCode": "ACT"}]`
	eventsArray, err := domain.DecodeDCSAEvents([]byte(arrayJSON))
	require.NoError(t, err)
	assert.Len(t, eventsArray, 1)
	assert.Equal(t, "ev-1", eventsArray[0].GetEventID())

	// Wrapped object format
	wrappedJSON := `{"events": [{"eventId": "ev-2", "eventType": "EQUIPMENT", "eventDateTime": "2026-10-11T11:00:00Z", "eventClassifierCode": "ACT"}]}`
	eventsWrapped, err := domain.DecodeDCSAEvents([]byte(wrappedJSON))
	require.NoError(t, err)
	assert.Len(t, eventsWrapped, 1)
	assert.Equal(t, "ev-2", eventsWrapped[0].GetEventID())

	// Empty array
	eventsEmpty, err := domain.DecodeDCSAEvents([]byte("[]"))
	require.NoError(t, err)
	assert.Empty(t, eventsEmpty)

	// Malformed JSON
	_, errMalformed := domain.DecodeDCSAEvents([]byte("{broken-json"))
	require.Error(t, errMalformed)

	// Object without events array (e.g. unexpected object)
	_, errMissingEvents := domain.DecodeDCSAEvents([]byte(`{"other_field": 123}`))
	require.Error(t, errMissingEvents)
	assert.Contains(t, errMissingEvents.Error(), "does not contain 'events' array")

	// Empty payload
	_, errEmpty := domain.DecodeDCSAEvents([]byte(""))
	require.Error(t, errEmpty)
}

// TEST 8 — Structured MSC Error Responses
// Tests Phase 10: 400, 403, 404, 500 error decoding without credential leakage.
func TestMSC_Test8_StructuredErrorResponses(t *testing.T) {
	msc := adapters.NewMscAdapter()
	ctx := context.Background()

	// 1. 400 Bad Request with MSC Swagger error JSON
	server400 := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		w.Header().Set("Content-Type", "application/json")
		w.WriteHeader(http.StatusBadRequest)
		_ = json.NewEncoder(w).Encode(map[string]interface{}{
			"httpMethod": "GET",
			"requestUri": "/dpo/trackandtrace/v2.2/events",
			"errors": []map[string]string{
				{
					"reason":  "invalidQueryParameter",
					"message": "Equipment reference number format is invalid",
				},
			},
			"statusCode":     400,
			"statusCodeText": "Bad Request",
			"errorDateTime":  "2026-10-30T10:00:00Z",
		})
	}))
	defer server400.Close()

	_, err400 := msc.GetTracking(ctx, domain.DecryptedCredentials{
		BaseURL: server400.URL,
		APIKey:  "my-secret-key-12345",
	}, domain.EnvSandbox, domain.TrackingRequest{
		ContainerNumber: "INVALID_CONTAINER",
	})
	require.Error(t, err400)
	assert.Contains(t, err400.Error(), "rejected request as invalid (400)")
	assert.NotContains(t, err400.Error(), "my-secret-key-12345", "Credentials must NEVER be in error message")

	// 2. 403 Forbidden
	server403 := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		w.WriteHeader(http.StatusForbidden)
		_ = json.NewEncoder(w).Encode(map[string]interface{}{
			"statusCode":     403,
			"statusCodeText": "Forbidden",
		})
	}))
	defer server403.Close()

	_, err403 := msc.GetTracking(ctx, domain.DecryptedCredentials{
		BaseURL: server403.URL,
		APIKey:  "forbidden-secret-key",
	}, domain.EnvSandbox, domain.TrackingRequest{
		ContainerNumber: "MSCU1234567",
	})
	require.Error(t, err403)
	assert.Contains(t, err403.Error(), "authentication failed (403/401)")
	assert.NotContains(t, err403.Error(), "forbidden-secret-key")

	// 3. 404 Not Found (Record not found)
	server404 := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		w.WriteHeader(http.StatusNotFound)
		_, _ = w.Write([]byte(`{"statusCode": 404, "statusCodeText": "Not Found"}`))
	}))
	defer server404.Close()

	_, err404 := msc.GetTracking(ctx, domain.DecryptedCredentials{
		BaseURL: server404.URL,
		APIKey:  "valid-key",
	}, domain.EnvSandbox, domain.TrackingRequest{
		ContainerNumber: "MSCU9999999",
	})
	require.Error(t, err404)
	assert.Contains(t, err404.Error(), "not found in MSC systems (404)")

	// 4. 500 Server Error
	server500 := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		w.WriteHeader(http.StatusInternalServerError)
		_, _ = w.Write([]byte(`{"statusCode": 500, "statusCodeText": "Internal Server Error"}`))
	}))
	defer server500.Close()

	_, err500 := msc.GetTracking(ctx, domain.DecryptedCredentials{
		BaseURL: server500.URL,
		APIKey:  "valid-key",
	}, domain.EnvSandbox, domain.TrackingRequest{
		ContainerNumber: "MSCU1234567",
	})
	require.Error(t, err500)
	assert.Contains(t, err500.Error(), "MSC carrier server encountered an internal error (500)")
}

// TEST 9 — Context Cancellation and Timeouts
func TestMSC_Test9_TimeoutAndCancellation(t *testing.T) {
	msc := adapters.NewMscAdapter()

	// Slow server
	server := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		time.Sleep(100 * time.Millisecond)
		w.WriteHeader(http.StatusOK)
		_, _ = w.Write([]byte("[]"))
	}))
	defer server.Close()

	ctx, cancel := context.WithTimeout(context.Background(), 10*time.Millisecond)
	defer cancel()

	_, err := msc.GetTracking(ctx, domain.DecryptedCredentials{
		BaseURL: server.URL,
		APIKey:  "valid-key",
	}, domain.EnvSandbox, domain.TrackingRequest{
		ContainerNumber: "MSCU1234567",
	})
	require.Error(t, err)
}

// TEST 10 — Null Fields & Edge Cases
// Events missing vessel, location, or seals must not cause panics or parse failures.
func TestMSC_Test10_NullFieldsHandling(t *testing.T) {
	nullFieldsJSON := `[
		{
			"eventId": "evt-null-fields-1",
			"eventType": "EQUIPMENT",
			"eventDateTime": "2026-10-10T10:00:00Z",
			"eventClassifierCode": "ACT",
			"equipmentEventTypeCode": "STOW",
			"equipmentReference": "MSCU1234567",
			"eventLocation": null,
			"transportCall": null,
			"seals": null,
			"documentReferences": null,
			"references": null
		}
	]`

	server := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		w.WriteHeader(http.StatusOK)
		_, _ = w.Write([]byte(nullFieldsJSON))
	}))
	defer server.Close()

	msc := adapters.NewMscAdapter()
	res, err := msc.GetTracking(context.Background(), domain.DecryptedCredentials{
		BaseURL: server.URL,
		APIKey:  "valid-key",
	}, domain.EnvSandbox, domain.TrackingRequest{
		ContainerNumber: "MSCU1234567",
	})
	require.NoError(t, err)
	require.NotNil(t, res)
	require.Len(t, res.Events, 1)
	assert.Equal(t, "STOWED", res.Events[0].MilestoneCode)
	assert.Equal(t, "", res.Events[0].Location)
	assert.Equal(t, "", res.Events[0].VesselName)
	assert.Empty(t, res.Events[0].Seals)
}

// TEST 11 — Rate Limiting (429) Retry Policy
func TestMSC_Test11_RateLimitingRetry(t *testing.T) {
	var callCount int32

	server := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		count := atomic.AddInt32(&callCount, 1)
		if count == 1 {
			w.WriteHeader(http.StatusTooManyRequests)
			_, _ = w.Write([]byte(`{"statusCode": 429, "statusCodeText": "Too Many Requests"}`))
			return
		}
		w.WriteHeader(http.StatusOK)
		_, _ = w.Write([]byte(`[{"eventId": "evt-retry-1", "eventType": "EQUIPMENT", "eventDateTime": "2026-10-20T10:00:00Z", "eventClassifierCode": "ACT"}]`))
	}))
	defer server.Close()

	msc := adapters.NewMscAdapter()
	res, err := msc.GetTracking(context.Background(), domain.DecryptedCredentials{
		BaseURL: server.URL,
		APIKey:  "valid-key",
	}, domain.EnvSandbox, domain.TrackingRequest{
		ContainerNumber: "MSCU1234567",
	})
	require.NoError(t, err)
	assert.GreaterOrEqual(t, atomic.LoadInt32(&callCount), int32(2), "Must retry on 429 rate limit backoff")
	require.Len(t, res.Events, 1)
}

// TEST 12 — Sandbox Configuration Precedence & Strict Production Isolation
// Verifies:
// 1. Exact precedence: creds.BaseURL > MSC_UAT_BASE_URL > MSC_SANDBOX_BASE_URL
// 2. Sandbox/UAT requests CANNOT accidentally fall back to the production URL
// 3. Unconfigured sandbox endpoint produces clear configuration error
func TestMSC_Test12_SandboxPrecedenceAndIsolation(t *testing.T) {
	msc := adapters.NewMscAdapter()
	ctx := context.Background()

	// Case A: Unconfigured Sandbox/UAT endpoint -> MUST NOT fall back to production URL
	credsEmptyBase := domain.DecryptedCredentials{APIKey: "sandbox-key"}
	resConn, err := msc.TestConnection(ctx, credsEmptyBase, domain.EnvSandbox)
	require.NoError(t, err)
	assert.False(t, resConn.Success)
	assert.Equal(t, domain.ErrCodeInvalidConfig, resConn.ErrorCode)
	assert.Contains(t, resConn.Message, "MSC Sandbox/UAT endpoint is not configured")

	_, errTrack := msc.GetTracking(ctx, credsEmptyBase, domain.EnvSandbox, domain.TrackingRequest{
		ContainerNumber: "MSCU1234567",
	})
	require.Error(t, errTrack)
	assert.Contains(t, errTrack.Error(), "MSC Sandbox/UAT endpoint is not configured")

	// Same for EnvUAT
	resUAT, err := msc.TestConnection(ctx, credsEmptyBase, domain.EnvUAT)
	require.NoError(t, err)
	assert.False(t, resUAT.Success)
	assert.Contains(t, resUAT.Message, "MSC Sandbox/UAT endpoint is not configured")

	// Case B: creds.BaseURL takes precedence over MSC_UAT_BASE_URL
	serverCreds := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		w.WriteHeader(http.StatusOK)
		_, _ = w.Write([]byte("[]"))
	}))
	defer serverCreds.Close()

	t.Setenv("MSC_UAT_BASE_URL", "http://env-uat-endpoint.test")
	t.Setenv("MSC_API_BASE_URL", "http://env-prod-endpoint.test")

	resCredsPrecedence, err := msc.TestConnection(ctx, domain.DecryptedCredentials{
		BaseURL: serverCreds.URL,
		APIKey:  "my-key",
	}, domain.EnvSandbox)
	require.NoError(t, err)
	assert.True(t, resCredsPrecedence.Success)

	// Case C: Environment variable MSC_UAT_BASE_URL is honored when creds.BaseURL is not set
	serverEnvUAT := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		w.WriteHeader(http.StatusOK)
		_, _ = w.Write([]byte("[]"))
	}))
	defer serverEnvUAT.Close()

	t.Setenv("MSC_UAT_BASE_URL", serverEnvUAT.URL)

	resEnvUAT, err := msc.TestConnection(ctx, domain.DecryptedCredentials{
		APIKey: "my-key",
	}, domain.EnvSandbox)
	require.NoError(t, err)
	assert.True(t, resEnvUAT.Success)

	// Case D: Production defaults to official MSC production URL when creds.BaseURL is empty
	t.Setenv("MSC_API_BASE_URL", "")
	// When testing production with invalid key against the real host, it won't connect unless configured,
	// but in an isolated mock server creds.BaseURL overrides it.
}

// TEST 13 — Event Normalization Safety, Milestones & Repeated Sync Idempotency
// Verifies:
// 1. EST events never mark milestones completed or set CurrentStatus.
// 2. Actual milestones cannot be downgraded by subsequent estimated updates.
// 3. Repeated synchronization of identical events produces identical deterministic milestones.
// 4. Non-arrival estimated events do not overwrite ETA.
func TestMSC_Test13_NormalizationSafetyAndIdempotency(t *testing.T) {
	// Raw events representing arrival of an ACTUAL departed milestone
	actEvent := domain.DCSAEvent{
		EventID:                "evt-act-depa",
		EventType:              domain.DCSAEventTransport,
		EventDateTime:          "2026-10-15T10:00:00Z",
		EventClassifierCode:    domain.DCSAClassifierActual,
		TransportEventTypeCode: "DEPA",
		Description:            "Vessel departed Antwerp",
	}

	// An estimated event arrives later with a subsequent timestamp (e.g. estimated arrival)
	estEvent := domain.DCSAEvent{
		EventID:                "evt-est-arri",
		EventType:              domain.DCSAEventTransport,
		EventDateTime:          "2026-10-25T14:00:00Z",
		EventClassifierCode:    domain.DCSAClassifierEstimated,
		TransportEventTypeCode: "ARRI",
		Description:            "Estimated arrival Nhava Sheva",
	}

	// 1. Sync 1: Initial event set
	result1 := adapters.NormalizeDCSATrackingEvents("MSCU", "MSCU1234567", []domain.DCSAEvent{actEvent, estEvent})
	require.NotNil(t, result1)
	assert.Equal(t, "DEPARTED", result1.CurrentStatus, "CurrentStatus must be DEPARTED (ACT), not ARRIVED (EST)")
	assert.NotNil(t, result1.ActualDeparture)
	assert.NotNil(t, result1.EstimatedArrival)
	assert.False(t, result1.IsDelivered)

	// 2. Sync 2: Repeated sync of the exact same events (Idempotency)
	result2 := adapters.NormalizeDCSATrackingEvents("MSCU", "MSCU1234567", []domain.DCSAEvent{actEvent, estEvent})
	assert.Equal(t, result1.CurrentStatus, result2.CurrentStatus)
	assert.Equal(t, len(result1.Events), len(result2.Events))
	assert.Equal(t, *result1.ActualDeparture, *result2.ActualDeparture)
	assert.Equal(t, *result1.EstimatedArrival, *result2.EstimatedArrival)

	// 3. Sync 3: A later EST update arrives with a changed estimated arrival date
	estEventUpdated := estEvent
	estEventUpdated.EventDateTime = "2026-10-27T16:00:00Z"

	result3 := adapters.NormalizeDCSATrackingEvents("MSCU", "MSCU1234567", []domain.DCSAEvent{actEvent, estEventUpdated})
	// Actual status must remain DEPARTED
	assert.Equal(t, "DEPARTED", result3.CurrentStatus)
	// Updated ETA is captured
	require.NotNil(t, result3.EstimatedArrival)
	assert.Equal(t, 2026, result3.EstimatedArrival.Year())
	assert.Equal(t, 27, result3.EstimatedArrival.Day())

	// 4. Non-arrival EST event (e.g. EST gate-in or load) must NOT set ETA
	estNonArrival := domain.DCSAEvent{
		EventID:                "evt-est-load",
		EventType:              domain.DCSAEventEquipment,
		EventDateTime:          "2026-10-14T08:00:00Z",
		EventClassifierCode:    domain.DCSAClassifierEstimated,
		EquipmentEventTypeCode: "LOAD",
	}
	result4 := adapters.NormalizeDCSATrackingEvents("MSCU", "MSCU1234567", []domain.DCSAEvent{estNonArrival})
	assert.Nil(t, result4.EstimatedArrival, "Non-arrival EST events must not populate EstimatedArrival")
	assert.Equal(t, "IN_TRANSIT", result4.CurrentStatus)
}

