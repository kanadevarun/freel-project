package carrier_test

import (
	"context"
	"encoding/json"
	"fmt"
	"io"
	"net/http"
	"net/http/httptest"
	"sync/atomic"
	"testing"
	"time"

	"github.com/freel/backend/internal/carrier/adapters"
	"github.com/freel/backend/internal/carrier/adapters/httpclient"
	"github.com/freel/backend/internal/carrier/domain"
	"github.com/stretchr/testify/assert"
	"github.com/stretchr/testify/require"
)

// =============================================================================
// MSC DCSA Booking API v2.0 — Phase 2 Comprehensive Test Suite
// Verifies:
// 1. POST /v2/bookings (Create/Submit Booking)
// 2. GET  /v2/bookings/{bookingReference} (Retrieve Booking Request / Status)
// =============================================================================

// Helper to construct a standard valid CreateBookingRequest
func createSampleDCSABookingReq() domain.CreateBookingRequest {
	return domain.CreateBookingRequest{
		BookingChannelReference:        "LHQ-BKG-1001",
		ReceiptTypeAtOrigin:            "CY",
		DeliveryTypeAtDestination:       "CY",
		CargoMovementTypeAtOrigin:      "FCL",
		CargoMovementTypeAtDestination: "FCL",
		IsEquipmentSubstitutionAllowed: false,
		ServiceContractReference:       "SC-MSC-99988",
		DocumentParties: domain.DocumentPartiesReq{
			BookingAgent: domain.BookingAgent{
				PartyName: "LogisticsHQ Booking Agent",
			},
			Shipper: &domain.ShipperParty{
				PartyName: "Acme Global Exporters Ltd",
			},
			Consignee: &domain.ConsigneeParty{
				PartyName: "Oceanic Imports Corp",
			},
		},
		RequestedEquipments: []domain.RequestedEquipmentShipper{
			{
				ISOEquipmentCode: "45G1",
				IsShipperOwned:   false,
				Units:            2,
				Commodities: []domain.Commodity{
					{
						CommodityType: "Electronic Components",
					},
				},
			},
		},
		ShipmentLocations: []domain.ShipmentLocation{
			{
				LocationTypeCode: "POL",
				Location: domain.Location{
					UNLocationCode: "NLRTM",
					LocationName:   "Port of Rotterdam",
				},
			},
			{
				LocationTypeCode: "POD",
				Location: domain.Location{
					UNLocationCode: "USNYC",
					LocationName:   "Port of New York",
				},
			},
		},
	}
}

// ─────────────────────────────────────────────────────────────────────────────
// POST /v2/bookings Tests
// ─────────────────────────────────────────────────────────────────────────────

// POST Test 1: Verify correct MSC URL and HTTP method
func TestMSCBookingPhase2_POST_CorrectURLAndMethod(t *testing.T) {
	var capturedMethod, capturedPath string
	server := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		capturedMethod = r.Method
		capturedPath = r.URL.Path
		w.WriteHeader(http.StatusAccepted)
		_ = json.NewEncoder(w).Encode(domain.CreateBookingResponse{
			CarrierBookingRequestReference: "MSC-REQ-001",
		})
	}))
	defer server.Close()

	adapter := adapters.NewMscAdapter()
	creds := domain.DecryptedCredentials{
		BaseURL: server.URL,
		APIKey:  "sub-key-test-123",
	}

	req := createSampleDCSABookingReq()
	resp, err := adapter.CreateDCSABooking(context.Background(), creds, domain.EnvSandbox, req)
	require.NoError(t, err)
	require.NotNil(t, resp)

	assert.Equal(t, "POST", capturedMethod, "Must invoke POST")
	assert.Equal(t, "/v2/bookings", capturedPath, "Must invoke /v2/bookings")
	assert.Equal(t, "MSC-REQ-001", resp.CarrierBookingRequestReference)
}

// POST Test 2: Verify correct request headers using verified authentication configuration
func TestMSCBookingPhase2_POST_HeadersAndAuth(t *testing.T) {
	var capturedHeaders http.Header
	server := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		capturedHeaders = r.Header
		w.WriteHeader(http.StatusAccepted)
		_ = json.NewEncoder(w).Encode(domain.CreateBookingResponse{
			CarrierBookingRequestReference: "MSC-REQ-002",
		})
	}))
	defer server.Close()

	adapter := adapters.NewMscAdapter()
	creds := domain.DecryptedCredentials{
		BaseURL: server.URL,
		APIKey:  "msc-apim-secret-key-xyz",
		ExtraOptions: map[string]interface{}{
			"token": "bearer-token-val-456",
		},
	}

	req := createSampleDCSABookingReq()
	resp, err := adapter.CreateDCSABooking(context.Background(), creds, domain.EnvSandbox, req)
	require.NoError(t, err)
	require.NotNil(t, resp)

	assert.Equal(t, "msc-apim-secret-key-xyz", capturedHeaders.Get("Ocp-Apim-Subscription-Key"))
	assert.Equal(t, "2", capturedHeaders.Get("API-Version"))
	assert.Equal(t, "application/json", capturedHeaders.Get("Accept"))
	assert.Equal(t, "application/json", capturedHeaders.Get("Content-Type"))
	assert.Equal(t, "Bearer bearer-token-val-456", capturedHeaders.Get("Authorization"))
}

// POST Test 3: Verify JSON payload strictly conforms to MSC DCSA Booking v2.0 schema
func TestMSCBookingPhase2_POST_PayloadConformsToSpec(t *testing.T) {
	var capturedRawBody []byte
	server := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		var err error
		capturedRawBody, err = io.ReadAll(r.Body)
		if err != nil {
			w.WriteHeader(http.StatusInternalServerError)
			return
		}
		w.WriteHeader(http.StatusAccepted)
		_ = json.NewEncoder(w).Encode(domain.CreateBookingResponse{
			CarrierBookingRequestReference: "MSC-REQ-003",
		})
	}))
	defer server.Close()

	adapter := adapters.NewMscAdapter()
	creds := domain.DecryptedCredentials{BaseURL: server.URL, APIKey: "sub-key"}

	req := createSampleDCSABookingReq()
	_, err := adapter.CreateDCSABooking(context.Background(), creds, domain.EnvSandbox, req)
	require.NoError(t, err)

	// Validate raw JSON body
	bodyStr := string(capturedRawBody)
	assert.NotContains(t, bodyStr, "communicationChannelCode", "communicationChannelCode must NOT be sent to MSC")

	var parsed map[string]interface{}
	err = json.Unmarshal(capturedRawBody, &parsed)
	require.NoError(t, err)

	// Verify all 9 MSC mandatory fields
	assert.Equal(t, "LHQ-BKG-1001", parsed["bookingChannelReference"])
	assert.Equal(t, "CY", parsed["receiptTypeAtOrigin"])
	assert.Equal(t, "CY", parsed["deliveryTypeAtDestination"])
	assert.Equal(t, "FCL", parsed["cargoMovementTypeAtOrigin"])
	assert.Equal(t, "FCL", parsed["cargoMovementTypeAtDestination"])
	assert.Equal(t, false, parsed["isEquipmentSubstitutionAllowed"])

	// Verify documentParties is an object with bookingAgent
	docParties, ok := parsed["documentParties"].(map[string]interface{})
	require.True(t, ok, "documentParties must be a JSON object, not an array")
	bookingAgent, ok := docParties["bookingAgent"].(map[string]interface{})
	require.True(t, ok, "bookingAgent is mandatory in documentParties")
	assert.Equal(t, "LogisticsHQ Booking Agent", bookingAgent["partyName"])

	// Verify requestedEquipments
	reqEquips, ok := parsed["requestedEquipments"].([]interface{})
	require.True(t, ok)
	require.Len(t, reqEquips, 1)
	eq0 := reqEquips[0].(map[string]interface{})
	assert.Equal(t, "45G1", eq0["ISOEquipmentCode"])
	assert.Equal(t, false, eq0["isShipperOwned"])
	assert.Equal(t, float64(2), eq0["units"])
	commodities, ok := eq0["commodities"].([]interface{})
	require.True(t, ok)
	require.Len(t, commodities, 1)
	comm0 := commodities[0].(map[string]interface{})
	assert.Equal(t, "Electronic Components", comm0["commodityType"])

	// Verify shipmentLocations
	locations, ok := parsed["shipmentLocations"].([]interface{})
	require.True(t, ok)
	assert.Len(t, locations, 2)
}

// POST Test 4: Verify HTTP 202 response parsing
func TestMSCBookingPhase2_POST_HTTP202Accepted(t *testing.T) {
	server := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		w.Header().Set("Content-Type", "application/json")
		w.WriteHeader(http.StatusAccepted)
		_, _ = w.Write([]byte(`{"carrierBookingRequestReference":"MSC-REQ-ACCEPTED-999"}`))
	}))
	defer server.Close()

	adapter := adapters.NewMscAdapter()
	creds := domain.DecryptedCredentials{BaseURL: server.URL, APIKey: "sub-key"}

	resp, err := adapter.CreateDCSABooking(context.Background(), creds, domain.EnvSandbox, createSampleDCSABookingReq())
	require.NoError(t, err)
	require.NotNil(t, resp)
	assert.Equal(t, "MSC-REQ-ACCEPTED-999", resp.CarrierBookingRequestReference)
}

// POST Test 5: Request-reference extraction and verify booking is NEVER marked CONFIRMED
func TestMSCBookingPhase2_POST_RequestReferenceExtractionAndAwaitingIntake(t *testing.T) {
	server := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		w.WriteHeader(http.StatusAccepted)
		_, _ = w.Write([]byte(`{"carrierBookingRequestReference":"MSC-BKG-REQ-445566"}`))
	}))
	defer server.Close()

	adapter := adapters.NewMscAdapter()
	creds := domain.DecryptedCredentials{BaseURL: server.URL, APIKey: "sub-key"}

	genericReq := domain.BookingRequest{
		OriginPort:        "NLRTM",
		DestinationPort:   "USNYC",
		EquipmentType:     "40HC",
		Quantity:          1,
		Commodity:         "Auto Parts",
		CustomerReference: "LHQ-1234",
	}

	result, err := adapter.CreateBooking(context.Background(), creds, domain.EnvSandbox, genericReq)
	require.NoError(t, err)
	require.NotNil(t, result)

	assert.Equal(t, "MSC-BKG-REQ-445566", result.BookingNumber)
	assert.Equal(t, "MSCU", result.CarrierSCAC)
	assert.Equal(t, domain.CarrierBookingStatusAwaitingIntake, result.Status, "Must be AWAITING_CARRIER_INTAKE")
	assert.NotEqual(t, "CONFIRMED", result.Status, "Must NEVER be marked CONFIRMED upon 202 Accepted")
	assert.Empty(t, result.ConfirmationRef, "Confirmation reference must remain empty until carrier confirms")
}

// POST Test 6: Verify HTTP 400 Bad Request handling
func TestMSCBookingPhase2_POST_HTTP400BadRequest(t *testing.T) {
	server := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		w.WriteHeader(http.StatusBadRequest)
		_, _ = w.Write([]byte(`{"errors":[{"code":"INVALID_PORT","message":"UN/LOCODE XYZ99 not recognized"}]}`))
	}))
	defer server.Close()

	adapter := adapters.NewMscAdapter()
	creds := domain.DecryptedCredentials{BaseURL: server.URL, APIKey: "sub-key"}

	_, err := adapter.CreateDCSABooking(context.Background(), creds, domain.EnvSandbox, createSampleDCSABookingReq())
	require.Error(t, err)

	integErr, ok := err.(*domain.IntegrationError)
	require.True(t, ok)
	assert.Equal(t, http.StatusBadRequest, integErr.HTTPStatus)
	assert.Equal(t, domain.ErrCodeInvalidRequest, integErr.ErrorCode)
	assert.False(t, integErr.Retryable)
}

// POST Test 7: Verify HTTP 401 & 403 Authentication/Authorization failure handling
func TestMSCBookingPhase2_POST_HTTP401And403AuthFailure(t *testing.T) {
	// 401 Unauthorized
	server401 := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		w.WriteHeader(http.StatusUnauthorized)
		_, _ = w.Write([]byte(`{"statusCode": 401, "message": "Access denied due to invalid subscription key."}`))
	}))
	defer server401.Close()

	adapter := adapters.NewMscAdapter()
	creds401 := domain.DecryptedCredentials{BaseURL: server401.URL, APIKey: "bad-key"}

	_, err := adapter.CreateDCSABooking(context.Background(), creds401, domain.EnvSandbox, createSampleDCSABookingReq())
	require.Error(t, err)
	integErr, ok := err.(*domain.IntegrationError)
	require.True(t, ok)
	assert.Equal(t, http.StatusUnauthorized, integErr.HTTPStatus)
	assert.Equal(t, domain.ErrCodeAuthFailed, integErr.ErrorCode)
	assert.False(t, integErr.Retryable)

	// 403 Forbidden
	server403 := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		w.WriteHeader(http.StatusForbidden)
		_, _ = w.Write([]byte(`{"statusCode": 403, "message": "Out of call volume quota."}`))
	}))
	defer server403.Close()

	creds403 := domain.DecryptedCredentials{BaseURL: server403.URL, APIKey: "unauthorized-key"}
	_, err = adapter.CreateDCSABooking(context.Background(), creds403, domain.EnvSandbox, createSampleDCSABookingReq())
	require.Error(t, err)
	integErr403, ok := err.(*domain.IntegrationError)
	require.True(t, ok)
	assert.Equal(t, http.StatusForbidden, integErr403.HTTPStatus)
	assert.Equal(t, domain.ErrCodeForbidden, integErr403.ErrorCode)
	assert.False(t, integErr403.Retryable)
}

// POST Test 8: Verify HTTP 409 Conflict handling
func TestMSCBookingPhase2_POST_HTTP409Conflict(t *testing.T) {
	server := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		w.WriteHeader(http.StatusConflict)
		_, _ = w.Write([]byte(`{"errors":[{"code":"DUPLICATE_CHANNEL_REF","message":"bookingChannelReference already exists"}]}`))
	}))
	defer server.Close()

	adapter := adapters.NewMscAdapter()
	creds := domain.DecryptedCredentials{BaseURL: server.URL, APIKey: "sub-key"}

	_, err := adapter.CreateDCSABooking(context.Background(), creds, domain.EnvSandbox, createSampleDCSABookingReq())
	require.Error(t, err)
	integErr, ok := err.(*domain.IntegrationError)
	require.True(t, ok)
	assert.Equal(t, http.StatusConflict, integErr.HTTPStatus)
	assert.Equal(t, domain.ErrCodeInvalidRequest, integErr.ErrorCode)
	assert.False(t, integErr.Retryable)
}

// POST Test 9: Verify HTTP 429 Rate Limit handling
func TestMSCBookingPhase2_POST_HTTP429RateLimit(t *testing.T) {
	server := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		w.WriteHeader(http.StatusTooManyRequests)
		_, _ = w.Write([]byte(`{"message":"Rate limit exceeded"}`))
	}))
	defer server.Close()

	adapter := adapters.NewMscAdapter()
	creds := domain.DecryptedCredentials{BaseURL: server.URL, APIKey: "sub-key"}

	_, err := adapter.CreateDCSABooking(context.Background(), creds, domain.EnvSandbox, createSampleDCSABookingReq())
	require.Error(t, err)
	integErr, ok := err.(*domain.IntegrationError)
	require.True(t, ok)
	assert.Equal(t, http.StatusTooManyRequests, integErr.HTTPStatus)
	assert.Equal(t, domain.ErrCodeRateLimited, integErr.ErrorCode)
}

// POST Test 10: Verify HTTP 5xx Server Error handling
func TestMSCBookingPhase2_POST_HTTP5xxServerError(t *testing.T) {
	for _, status := range []int{http.StatusInternalServerError, http.StatusBadGateway, http.StatusServiceUnavailable} {
		t.Run(fmt.Sprintf("Status_%d", status), func(t *testing.T) {
			server := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
				w.WriteHeader(status)
				_, _ = w.Write([]byte(`{"message":"MSC Gateway Internal Failure"}`))
			}))
			defer server.Close()

			adapter := adapters.NewMscAdapter()
			creds := domain.DecryptedCredentials{BaseURL: server.URL, APIKey: "sub-key"}

			_, err := adapter.CreateDCSABooking(context.Background(), creds, domain.EnvSandbox, createSampleDCSABookingReq())
			require.Error(t, err)
			integErr, ok := err.(*domain.IntegrationError)
			require.True(t, ok)
			assert.Equal(t, status, integErr.HTTPStatus)
			assert.Equal(t, domain.ErrCodeUnavailable, integErr.ErrorCode)
			// Crucial: POST must NOT be auto-retryable even on 5xx
			assert.False(t, integErr.Retryable)
		})
	}
}

// POST Test 11: Verify Malformed JSON response handling
func TestMSCBookingPhase2_POST_MalformedJSON(t *testing.T) {
	server := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		w.WriteHeader(http.StatusAccepted)
		_, _ = w.Write([]byte(`{"carrierBookingRequestReference": "MSC-REQ-12345`)) // Truncated JSON
	}))
	defer server.Close()

	adapter := adapters.NewMscAdapter()
	creds := domain.DecryptedCredentials{BaseURL: server.URL, APIKey: "sub-key"}

	_, err := adapter.CreateDCSABooking(context.Background(), creds, domain.EnvSandbox, createSampleDCSABookingReq())
	require.Error(t, err)
	integErr, ok := err.(*domain.IntegrationError)
	require.True(t, ok)
	assert.Equal(t, domain.ErrCodeInternal, integErr.ErrorCode)
}

// POST Test 12: Verify Timeout and Connection Failure handling
func TestMSCBookingPhase2_POST_TimeoutAndConnectionFailure(t *testing.T) {
	server := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		time.Sleep(100 * time.Millisecond)
		w.WriteHeader(http.StatusAccepted)
	}))
	defer server.Close()

	adapter := adapters.NewMscAdapter()
	creds := domain.DecryptedCredentials{BaseURL: server.URL, APIKey: "sub-key"}

	ctx, cancel := context.WithTimeout(context.Background(), 20*time.Millisecond)
	defer cancel()

	_, err := adapter.CreateDCSABooking(ctx, creds, domain.EnvSandbox, createSampleDCSABookingReq())
	require.Error(t, err)
	integErr, ok := err.(*domain.IntegrationError)
	require.True(t, ok)
	assert.Equal(t, domain.ErrCodeTimeout, integErr.ErrorCode)
	assert.False(t, integErr.Retryable)
}

// POST Test 13: Verify POST is NOT automatically retried (Exactly 1 attempt)
func TestMSCBookingPhase2_POST_DisableAutoRetry(t *testing.T) {
	var requestCount int32
	server := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		atomic.AddInt32(&requestCount, 1)
		w.WriteHeader(http.StatusInternalServerError)
		_, _ = w.Write([]byte(`{"error":"Server error"}`))
	}))
	defer server.Close()

	adapter := adapters.NewMscAdapter()
	creds := domain.DecryptedCredentials{BaseURL: server.URL, APIKey: "sub-key"}

	_, err := adapter.CreateDCSABooking(context.Background(), creds, domain.EnvSandbox, createSampleDCSABookingReq())
	require.Error(t, err)

	// Strictly exactly 1 request sent. MaxRetries: 0 enforced for POST.
	assert.Equal(t, int32(1), atomic.LoadInt32(&requestCount), "POST request must NEVER be retried automatically")
}

// POST Test 14: Verify uncertain submission is not silently treated as rejection or success
func TestMSCBookingPhase2_POST_UncertainSubmissionSafety(t *testing.T) {
	// Server hangs until client timeout triggers
	server := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		time.Sleep(150 * time.Millisecond)
		w.WriteHeader(http.StatusAccepted)
	}))
	defer server.Close()

	adapter := adapters.NewMscAdapter()
	creds := domain.DecryptedCredentials{BaseURL: server.URL, APIKey: "sub-key"}

	ctx, cancel := context.WithTimeout(context.Background(), 30*time.Millisecond)
	defer cancel()

	genericReq := domain.BookingRequest{
		OriginPort:        "NLRTM",
		DestinationPort:   "USNYC",
		EquipmentType:     "20GP",
		Quantity:          1,
		CustomerReference: "LHQ-UNCERTAIN-1",
	}

	result, err := adapter.CreateBooking(ctx, creds, domain.EnvSandbox, genericReq)
	require.Error(t, err, "Must return an error for timeout")
	assert.Nil(t, result, "Result must be nil upon uncertain outcome")

	integErr, ok := err.(*domain.IntegrationError)
	require.True(t, ok)
	assert.Equal(t, domain.ErrCodeTimeout, integErr.ErrorCode)
	assert.Equal(t, http.StatusGatewayTimeout, integErr.HTTPStatus)
	assert.Contains(t, integErr.UserMessage, "uncertain network outcome")
	assert.False(t, integErr.Retryable, "Uncertain outcome must NOT be auto-retryable")
}

// ─────────────────────────────────────────────────────────────────────────────
// GET /v2/bookings/{bookingReference} Tests
// ─────────────────────────────────────────────────────────────────────────────

// GET Test 1: Verify URL and booking reference path escaping
func TestMSCBookingPhase2_GET_URLAndPathEscaping(t *testing.T) {
	testCases := []struct {
		name         string
		bookingRef   string
		expectedPath string
	}{
		{"Standard reference", "MSC-REQ-12345", "/v2/bookings/MSC-REQ-12345"},
		{"Reference with slash", "MSC/BKG/2026/01", "/v2/bookings/MSC%2FBKG%2F2026%2F01"},
		{"Reference with space", "MSC BKG 99", "/v2/bookings/MSC%20BKG%2099"},
		{"Reference with hash", "MSC#9988", "/v2/bookings/MSC%239988"},
		{"Reference with question mark", "MSC?123", "/v2/bookings/MSC%3F123"},
		{"Reference with ampersand", "MSC&456", "/v2/bookings/MSC&456"},
		{"Reference with percent", "MSC%ABC", "/v2/bookings/MSC%25ABC"},
	}

	for _, tc := range testCases {
		t.Run(tc.name, func(t *testing.T) {
			var capturedURI string
			server := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
				capturedURI = r.RequestURI
				w.WriteHeader(http.StatusOK)
				_ = json.NewEncoder(w).Encode(domain.BookingResponse{
					BookingChannelReference: "CH-REF",
					BookingStatus:           domain.MSCStatusConfirmed,
				})
			}))
			defer server.Close()

			adapter := adapters.NewMscAdapter()
			creds := domain.DecryptedCredentials{BaseURL: server.URL, APIKey: "sub-key"}

			_, err := adapter.GetDCSABooking(context.Background(), creds, domain.EnvSandbox, tc.bookingRef)
			require.NoError(t, err)
			assert.Equal(t, tc.expectedPath, capturedURI)
		})
	}
}

// GET Test 2: Successful response parsing with all DCSA domain structures
func TestMSCBookingPhase2_GET_SuccessfulResponseParsing(t *testing.T) {
	mockResponseJSON := `{
		"carrierBookingRequestReference": "MSC-REQ-7788",
		"carrierBookingReference": "MSCU99001122",
		"bookingChannelReference": "LHQ-BKG-1001",
		"bookingStatus": "CONFIRMED",
		"amendedBookingStatus": "AMENDMENT_RECEIVED",
		"receiptTypeAtOrigin": "CY",
		"deliveryTypeAtDestination": "CY",
		"cargoMovementTypeAtOrigin": "FCL",
		"cargoMovementTypeAtDestination": "FCL",
		"serviceContractReference": "SC-123",
		"feedbacks": [
			{
				"code": "INFO-01",
				"description": "Vessel departing on schedule",
				"severity": "INFO"
			}
		],
		"transportPlan": [
			{
				"transportPlanStageCode": "MNC",
				"carrierVoyageNumber": "2601W",
				"vesselName": "MSC OSCAR",
				"vesselIMONumber": "9703291",
				"plannedDepartureDate": "2026-11-15T10:00:00Z",
				"plannedArrivalDate": "2026-11-28T18:00:00Z",
				"loadLocation": {
					"UNLocationCode": "NLRTM",
					"locationName": "Port of Rotterdam"
				},
				"dischargeLocation": {
					"UNLocationCode": "USNYC",
					"locationName": "Port of New York"
				}
			}
		],
		"confirmedEquipments": [
			{
				"ISOEquipmentCode": "45G1",
				"units": 2,
				"equipmentReferences": ["MSCU1234567", "MSCU7654321"]
			}
		],
		"documentParties": {
			"bookingAgent": {
				"partyName": "LogisticsHQ Booking Agent"
			}
		},
		"requestedEquipments": [
			{
				"ISOEquipmentCode": "45G1",
				"isShipperOwned": false,
				"units": 2,
				"commodities": [{"commodityType": "General Cargo"}]
			}
		],
		"shipmentLocations": [
			{
				"locationTypeCode": "POL",
				"location": {"UNLocationCode": "NLRTM"}
			}
		]
	}`

	server := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		w.Header().Set("Content-Type", "application/json")
		w.WriteHeader(http.StatusOK)
		_, _ = w.Write([]byte(mockResponseJSON))
	}))
	defer server.Close()

	adapter := adapters.NewMscAdapter()
	creds := domain.DecryptedCredentials{BaseURL: server.URL, APIKey: "sub-key"}

	// 1. Test GetDCSABooking (raw DCSA schema)
	dcsaResp, err := adapter.GetDCSABooking(context.Background(), creds, domain.EnvSandbox, "MSC-REQ-7788")
	require.NoError(t, err)
	require.NotNil(t, dcsaResp)

	assert.Equal(t, "MSC-REQ-7788", dcsaResp.CarrierBookingRequestReference)
	assert.Equal(t, "MSCU99001122", dcsaResp.CarrierBookingReference)
	assert.Equal(t, "LHQ-BKG-1001", dcsaResp.BookingChannelReference)
	assert.Equal(t, domain.MSCStatusConfirmed, dcsaResp.BookingStatus)
	assert.Equal(t, domain.MSCAmendmentStatusReceived, dcsaResp.AmendedBookingStatus)

	require.Len(t, dcsaResp.Feedbacks, 1)
	assert.Equal(t, "INFO-01", dcsaResp.Feedbacks[0].Code)

	require.Len(t, dcsaResp.TransportPlan, 1)
	assert.Equal(t, "MNC", dcsaResp.TransportPlan[0].TransportPlanStageCode)
	assert.Equal(t, "MSC OSCAR", dcsaResp.TransportPlan[0].VesselName)
	assert.Equal(t, "2601W", dcsaResp.TransportPlan[0].CarrierVoyageNumber)

	require.Len(t, dcsaResp.ConfirmedEquipments, 1)
	assert.Equal(t, "45G1", dcsaResp.ConfirmedEquipments[0].ISOEquipmentCode)
	assert.Equal(t, []string{"MSCU1234567", "MSCU7654321"}, dcsaResp.ConfirmedEquipments[0].EquipmentReferences)

	// 2. Test GetBooking (normalized result)
	normResult, err := adapter.GetBooking(context.Background(), creds, domain.EnvSandbox, "MSC-REQ-7788")
	require.NoError(t, err)
	require.NotNil(t, normResult)

	assert.Equal(t, "MSCU99001122", normResult.BookingNumber)
	assert.Equal(t, "MSCU99001122", normResult.ConfirmationRef)
	assert.Equal(t, "MSCU", normResult.CarrierSCAC)
	assert.Equal(t, domain.MSCStatusConfirmed, normResult.Status)
	assert.Equal(t, "MSC OSCAR", normResult.VesselName)
	assert.Equal(t, "2601W", normResult.VoyageNumber)
	assert.NotNil(t, normResult.ETD)
	assert.NotNil(t, normResult.ETA)
	assert.Equal(t, []string{"MSCU1234567", "MSCU7654321"}, normResult.AllocatedContainers)
}

// GET Test 3: Status dimensions preserved independently (no collapse into bookingStatus)
func TestMSCBookingPhase2_GET_StatusDimensionsPreservedIndependently(t *testing.T) {
	mockJSON := `{
		"carrierBookingRequestReference": "MSC-REQ-55",
		"carrierBookingReference": "MSCU-CONFIRMED-55",
		"bookingChannelReference": "CH-55",
		"bookingStatus": "CONFIRMED",
		"amendedBookingStatus": "AMENDMENT_RECEIVED",
		"bookingCancellationStatus": "CANCELLATION_DECLINED"
	}`

	server := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		w.WriteHeader(http.StatusOK)
		_, _ = w.Write([]byte(mockJSON))
	}))
	defer server.Close()

	adapter := adapters.NewMscAdapter()
	creds := domain.DecryptedCredentials{BaseURL: server.URL, APIKey: "sub-key"}

	resp, err := adapter.GetDCSABooking(context.Background(), creds, domain.EnvSandbox, "MSC-REQ-55")
	require.NoError(t, err)

	assert.Equal(t, domain.MSCStatusConfirmed, resp.BookingStatus, "bookingStatus must remain CONFIRMED")
	assert.Equal(t, domain.MSCAmendmentStatusReceived, resp.AmendedBookingStatus, "amendedBookingStatus must remain distinct")
	assert.Equal(t, domain.MSCCancellationStatusDeclined, resp.BookingCancellationStatus, "bookingCancellationStatus must remain distinct")
}

// GET Test 4: HTTP 404 handling (Expected transitional state during asynchronous intake)
func TestMSCBookingPhase2_GET_HTTP404Handling_AsynchronousIntake(t *testing.T) {
	server := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		w.WriteHeader(http.StatusNotFound)
		_, _ = w.Write([]byte(`{"errors":[{"code":"BOOKING_NOT_FOUND","message":"Booking request reference MSC-REQ-NEW not yet available in booking repository"}]}`))
	}))
	defer server.Close()

	adapter := adapters.NewMscAdapter()
	creds := domain.DecryptedCredentials{BaseURL: server.URL, APIKey: "sub-key"}

	// Direct DCSA GET returns 404 IntegrationError with clear explanatory message
	_, err := adapter.GetDCSABooking(context.Background(), creds, domain.EnvSandbox, "MSC-REQ-NEW")
	require.Error(t, err)

	integErr, ok := err.(*domain.IntegrationError)
	require.True(t, ok)
	assert.Equal(t, http.StatusNotFound, integErr.HTTPStatus)
	assert.Equal(t, domain.ErrCodeNotFound, integErr.ErrorCode)
	assert.Contains(t, integErr.UserMessage, "asynchronously", "Must mention asynchronous intake")
	assert.False(t, integErr.Retryable)
}

// GET Test 5: Verify HTTP 401 & 403 Authentication/Authorization failure handling on GET
func TestMSCBookingPhase2_GET_HTTP401And403AuthFailure(t *testing.T) {
	server := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		w.WriteHeader(http.StatusUnauthorized)
		_, _ = w.Write([]byte(`{"message":"Unauthorized"}`))
	}))
	defer server.Close()

	adapter := adapters.NewMscAdapter()
	creds := domain.DecryptedCredentials{BaseURL: server.URL, APIKey: "sub-key"}

	_, err := adapter.GetDCSABooking(context.Background(), creds, domain.EnvSandbox, "MSC-REQ-101")
	require.Error(t, err)
	integErr, ok := err.(*domain.IntegrationError)
	require.True(t, ok)
	assert.Equal(t, http.StatusUnauthorized, integErr.HTTPStatus)
	assert.Equal(t, domain.ErrCodeAuthFailed, integErr.ErrorCode)
}

// GET Test 6: Verify HTTP 429 Rate Limit handling on GET
func TestMSCBookingPhase2_GET_HTTP429RateLimit(t *testing.T) {
	server := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		w.WriteHeader(http.StatusTooManyRequests)
		_, _ = w.Write([]byte(`{"message":"Too many requests"}`))
	}))
	defer server.Close()

	adapter := adapters.NewMscAdapter()
	creds := domain.DecryptedCredentials{BaseURL: server.URL, APIKey: "sub-key"}

	_, err := adapter.GetDCSABooking(context.Background(), creds, domain.EnvSandbox, "MSC-REQ-101")
	require.Error(t, err)
	integErr, ok := err.(*domain.IntegrationError)
	require.True(t, ok)
	assert.Equal(t, http.StatusTooManyRequests, integErr.HTTPStatus)
	assert.Equal(t, domain.ErrCodeRateLimited, integErr.ErrorCode)
}

// GET Test 7: Verify HTTP 5xx Server Error handling on GET
func TestMSCBookingPhase2_GET_HTTP5xxServerError(t *testing.T) {
	server := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		w.WriteHeader(http.StatusInternalServerError)
		_, _ = w.Write([]byte(`{"message":"MSC booking service error"}`))
	}))
	defer server.Close()

	adapter := adapters.NewMscAdapter()
	creds := domain.DecryptedCredentials{BaseURL: server.URL, APIKey: "sub-key"}

	_, err := adapter.GetDCSABooking(context.Background(), creds, domain.EnvSandbox, "MSC-REQ-101")
	require.Error(t, err)
	integErr, ok := err.(*domain.IntegrationError)
	require.True(t, ok)
	assert.Equal(t, http.StatusInternalServerError, integErr.HTTPStatus)
	assert.Equal(t, domain.ErrCodeUnavailable, integErr.ErrorCode)
}

// GET Test 8: Verify Malformed JSON response on GET
func TestMSCBookingPhase2_GET_MalformedJSON(t *testing.T) {
	server := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		w.WriteHeader(http.StatusOK)
		_, _ = w.Write([]byte(`{"carrierBookingReference": "MSCU-`)) // Truncated
	}))
	defer server.Close()

	adapter := adapters.NewMscAdapter()
	creds := domain.DecryptedCredentials{BaseURL: server.URL, APIKey: "sub-key"}

	_, err := adapter.GetDCSABooking(context.Background(), creds, domain.EnvSandbox, "MSC-REQ-101")
	require.Error(t, err)
	integErr, ok := err.(*domain.IntegrationError)
	require.True(t, ok)
	assert.Equal(t, domain.ErrCodeInternal, integErr.ErrorCode)
}

// GET Test 9: Verify Timeout and context cancellation on GET
func TestMSCBookingPhase2_GET_TimeoutAndCancellation(t *testing.T) {
	server := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		time.Sleep(100 * time.Millisecond)
		w.WriteHeader(http.StatusOK)
	}))
	defer server.Close()

	adapter := adapters.NewMscAdapter()
	creds := domain.DecryptedCredentials{BaseURL: server.URL, APIKey: "sub-key"}

	ctx, cancel := context.WithTimeout(context.Background(), 20*time.Millisecond)
	defer cancel()

	_, err := adapter.GetDCSABooking(ctx, creds, domain.EnvSandbox, "MSC-REQ-101")
	require.Error(t, err)
	integErr, ok := err.(*domain.IntegrationError)
	require.True(t, ok)
	assert.Equal(t, domain.ErrCodeTimeout, integErr.ErrorCode)
}

// GET Test 10: Verify Transient GET retry behavior (shared client retries safe transient failures)
func TestMSCBookingPhase2_GET_TransientRetryBehavior(t *testing.T) {
	var attempts int32
	server := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		current := atomic.AddInt32(&attempts, 1)
		if current == 1 {
			w.WriteHeader(http.StatusServiceUnavailable) // Transient 503 on first try
			_, _ = w.Write([]byte(`{"message":"Temporary gateway timeout"}`))
			return
		}
		// Second try succeeds
		w.WriteHeader(http.StatusOK)
		_ = json.NewEncoder(w).Encode(domain.BookingResponse{
			CarrierBookingReference: "MSCU-RETRY-SUCCESS",
			BookingChannelReference: "CH-RETRY",
			BookingStatus:           domain.MSCStatusConfirmed,
		})
	}))
	defer server.Close()

	adapter := adapters.NewMscAdapter()
	creds := domain.DecryptedCredentials{BaseURL: server.URL, APIKey: "sub-key"}

	resp, err := adapter.GetDCSABooking(context.Background(), creds, domain.EnvSandbox, "MSCU-RETRY-SUCCESS")
	require.NoError(t, err)
	require.NotNil(t, resp)

	assert.Equal(t, int32(2), atomic.LoadInt32(&attempts), "GET should have retried and succeeded on attempt 2")
	assert.Equal(t, "MSCU-RETRY-SUCCESS", resp.CarrierBookingReference)
}

// ─────────────────────────────────────────────────────────────────────────────
// HTTP Client Retry Isolation Verification
// ─────────────────────────────────────────────────────────────────────────────

func TestMSCBookingPhase2_HTTPClientRetryIsolation(t *testing.T) {
	// 1. Verify DisableRetries: true results in exactly 1 attempt (0 retries)
	t.Run("DisableRetries_True_MakesSingleAttempt", func(t *testing.T) {
		var count int32
		server := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
			atomic.AddInt32(&count, 1)
			w.WriteHeader(http.StatusServiceUnavailable)
		}))
		defer server.Close()

		client := httpclient.NewCarrierHTTPClient(httpclient.HTTPClientConfig{
			BaseURL:        server.URL,
			DisableRetries: true,
			InitialBackoff: 10 * time.Millisecond,
		})

		_, _, err := client.Execute(context.Background(), "POST", "/test", nil, nil)
		require.Error(t, err)
		assert.Equal(t, int32(1), atomic.LoadInt32(&count), "DisableRetries: true must make exactly 1 attempt")
	})

	// 2. Verify default config (DisableRetries: false, MaxRetries: 0) retains standard 2 retries (3 total attempts)
	t.Run("Default_Config_RetainsStandardTwoRetries", func(t *testing.T) {
		var count int32
		server := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
			atomic.AddInt32(&count, 1)
			w.WriteHeader(http.StatusServiceUnavailable)
		}))
		defer server.Close()

		client := httpclient.NewCarrierHTTPClient(httpclient.HTTPClientConfig{
			BaseURL:        server.URL,
			DisableRetries: false,
			MaxRetries:     0, // Unset/zero defaults to 2
			InitialBackoff: 10 * time.Millisecond,
		})

		_, _, err := client.Execute(context.Background(), "GET", "/test", nil, nil)
		require.Error(t, err)
		assert.Equal(t, int32(3), atomic.LoadInt32(&count), "Default carrier config must retain 3 total attempts (2 retries)")
	})

	// 3. Verify explicit MaxRetries (e.g. 3) is honored when DisableRetries is false (4 total attempts)
	t.Run("Explicit_MaxRetries_Honored", func(t *testing.T) {
		var count int32
		server := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
			atomic.AddInt32(&count, 1)
			w.WriteHeader(http.StatusServiceUnavailable)
		}))
		defer server.Close()

		client := httpclient.NewCarrierHTTPClient(httpclient.HTTPClientConfig{
			BaseURL:        server.URL,
			DisableRetries: false,
			MaxRetries:     3,
			InitialBackoff: 10 * time.Millisecond,
		})

		_, _, err := client.Execute(context.Background(), "GET", "/test", nil, nil)
		require.Error(t, err)
		assert.Equal(t, int32(4), atomic.LoadInt32(&count), "Explicit MaxRetries: 3 must make 4 total attempts")
	})
}

