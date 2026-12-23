package carrier_test

import (
	"context"
	"encoding/json"
	"fmt"
	"io"
	"net/http"
	"net/http/httptest"
	"strings"
	"sync/atomic"
	"testing"
	"time"

	"github.com/freel/backend/internal/carrier/adapters"
	"github.com/freel/backend/internal/carrier/domain"
	"github.com/stretchr/testify/assert"
	"github.com/stretchr/testify/require"
)

// =============================================================================
// MSC DCSA Booking API v2.0 — Stage 4.1 MSC Booking Amendments Test Suite
// Verifies:
// 1. PUT /v2/bookings/{bookingReference}
// 2. OpenAPI UpdateBooking schema compliance (all 8 required fields + optional)
// 3. HTTP 202 Accepted handling (empty body, AMENDMENT_RECEIVED)
// 4. URL path escaping for bookingReference
// 5. Strict retry disabling on PUT (no automatic retries on timeout/error)
// 6. MSC 4xx/5xx error handling
// 7. Adapter interface compatibility across carriers
// =============================================================================

func sampleDCSAUpdateRequest() domain.UpdateBookingRequest {
	return domain.UpdateBookingRequest{
		ReceiptTypeAtOrigin:            "CY",
		DeliveryTypeAtDestination:       "CY",
		CargoMovementTypeAtOrigin:      "FCL",
		CargoMovementTypeAtDestination: "FCL",
		IsEquipmentSubstitutionAllowed: false,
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
				Units:            3, // amended from 2 to 3
				Commodities: []domain.Commodity{
					{
						CommodityType: "Electronic Components & Hardware",
					},
				},
			},
		},
		ShipmentLocations: []domain.ShipmentLocation{
			{
				LocationTypeCode: "POL",
				Location: domain.Location{
					UNLocationCode: "NLRTM",
					LocationName:   "Rotterdam Port",
				},
			},
			{
				LocationTypeCode: "POD",
				Location: domain.Location{
					UNLocationCode: "SGSIN",
					LocationName:   "Singapore Port",
				},
			},
		},
		BookingChannelReference:        "LHQ-BKG-1001",
		CarrierBookingReference:        "MSCU12345678",
		CarrierBookingRequestReference: "REQ-MSC-998877",
		ServiceContractReference:       "SC-MSC-99988",
	}
}

// Test 1: Successful PUT returning HTTP 202 Accepted with empty body
func TestMSCBookingPhase4_PUT_HTTP202Accepted(t *testing.T) {
	var capturedMethod string
	var capturedPath string
	var capturedHeaders http.Header
	var capturedBody []byte

	server := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		capturedMethod = r.Method
		capturedPath = r.URL.Path
		capturedHeaders = r.Header.Clone()
		capturedBody, _ = io.ReadAll(r.Body)

		// MSC OpenAPI: HTTP 202 with EMPTY body
		w.WriteHeader(http.StatusAccepted)
	}))
	defer server.Close()

	adapter := adapters.NewMscAdapter()
	creds := domain.DecryptedCredentials{
		BaseURL: server.URL,
		APIKey:  "test-sub-key-12345",
	}

	req := sampleDCSAUpdateRequest()
	result, err := adapter.AmendDCSABooking(context.Background(), creds, domain.EnvSandbox, "MSCU12345678", req)

	require.NoError(t, err)
	require.NotNil(t, result)

	assert.Equal(t, "PUT", capturedMethod)
	assert.Equal(t, "/v2/bookings/MSCU12345678", capturedPath)
	assert.Equal(t, "test-sub-key-12345", capturedHeaders.Get("Ocp-Apim-Subscription-Key"))
	assert.Equal(t, "2", capturedHeaders.Get("API-Version"))
	assert.Equal(t, "application/json", capturedHeaders.Get("Content-Type"))

	assert.Equal(t, "MSCU", result.CarrierSCAC)
	assert.Equal(t, "MSCU12345678", result.BookingReference)
	assert.Equal(t, "AMENDMENT_RECEIVED", result.AmendmentStatus)
	assert.Equal(t, "MSCU12345678", result.CarrierBookingReference)
	assert.Equal(t, "REQ-MSC-998877", result.CarrierBookingRequestReference)

	// Verify deserialized body has all required fields
	var sentPayload map[string]interface{}
	err = json.Unmarshal(capturedBody, &sentPayload)
	require.NoError(t, err)
	assert.Equal(t, "CY", sentPayload["receiptTypeAtOrigin"])
	assert.Equal(t, "CY", sentPayload["deliveryTypeAtDestination"])
	assert.Equal(t, "FCL", sentPayload["cargoMovementTypeAtOrigin"])
	assert.Equal(t, "FCL", sentPayload["cargoMovementTypeAtDestination"])
	assert.Equal(t, false, sentPayload["isEquipmentSubstitutionAllowed"])
	assert.NotNil(t, sentPayload["documentParties"])
	assert.NotNil(t, sentPayload["requestedEquipments"])
	assert.NotNil(t, sentPayload["shipmentLocations"])
}

// Test 2: Booking reference path handling and URL escaping
func TestMSCBookingPhase4_PUT_URLAndPathEscaping(t *testing.T) {
	testCases := []struct {
		name         string
		bookingRef   string
		expectedPath string
	}{
		{
			name:         "Standard alphanumeric reference",
			bookingRef:   "MSCU12345678",
			expectedPath: "/v2/bookings/MSCU12345678",
		},
		{
			name:         "Reference with slash",
			bookingRef:   "BKG/2026/001",
			expectedPath: "/v2/bookings/BKG%2F2026%2F001",
		},
		{
			name:         "Reference with space",
			bookingRef:   "MSC REF 100",
			expectedPath: "/v2/bookings/MSC%20REF%20100",
		},
		{
			name:         "Reference with hash",
			bookingRef:   "BKG#9988",
			expectedPath: "/v2/bookings/BKG%239988",
		},
		{
			name:         "Reference with question mark",
			bookingRef:   "REF?TEST",
			expectedPath: "/v2/bookings/REF%3FTEST",
		},
		{
			name:         "Reference with percent",
			bookingRef:   "BKG%CO",
			expectedPath: "/v2/bookings/BKG%25CO",
		},
	}

	for _, tc := range testCases {
		t.Run(tc.name, func(t *testing.T) {
			var capturedURI string
			server := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
				capturedURI = r.RequestURI
				w.WriteHeader(http.StatusAccepted)
			}))
			defer server.Close()

			adapter := adapters.NewMscAdapter()
			creds := domain.DecryptedCredentials{
				BaseURL: server.URL,
				APIKey:  "sub-key",
			}

			req := sampleDCSAUpdateRequest()
			result, err := adapter.AmendDCSABooking(context.Background(), creds, domain.EnvSandbox, tc.bookingRef, req)
			require.NoError(t, err)
			assert.Equal(t, "AMENDMENT_RECEIVED", result.AmendmentStatus)
			assert.Equal(t, tc.expectedPath, capturedURI)
		})
	}
}

// Test 3: AmendBooking via normalized contract
func TestMSCBookingPhase4_AmendBooking_NormalizedMapping(t *testing.T) {
	var capturedBody []byte
	server := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		capturedBody, _ = io.ReadAll(r.Body)
		w.WriteHeader(http.StatusAccepted)
	}))
	defer server.Close()

	adapter := adapters.NewMscAdapter()
	creds := domain.DecryptedCredentials{
		BaseURL: server.URL,
		APIKey:  "sub-key",
	}

	normReq := domain.AmendBookingRequest{
		CarrierSCAC:                    "MSCU",
		BookingReference:               "MSCU77665544",
		OriginPort:                     "NLRTM",
		DestinationPort:                "USNYC",
		EquipmentType:                  "40HC",
		Quantity:                       2,
		CargoReadyDate:                 time.Now().AddDate(0, 0, 5),
		Commodity:                      "Textile Goods",
		ShipperName:                    "Fashion World Exports",
		ConsigneeName:                  "New York Retail LLC",
		ContractNumber:                 "SC-NYC-4433",
		CustomerReference:              "CUST-REF-100",
		CarrierBookingReference:        "MSCU77665544",
		CarrierBookingRequestReference: "REQ-MSC-1122",
		IsEquipmentSubstitutionAllowed: true,
	}

	res, err := adapter.AmendBooking(context.Background(), creds, domain.EnvSandbox, normReq)
	require.NoError(t, err)
	assert.Equal(t, "AMENDMENT_RECEIVED", res.AmendmentStatus)
	assert.Equal(t, "MSCU77665544", res.BookingReference)

	var payload domain.UpdateBookingRequest
	err = json.Unmarshal(capturedBody, &payload)
	require.NoError(t, err)

	assert.Equal(t, "CY", payload.ReceiptTypeAtOrigin)
	assert.Equal(t, "CY", payload.DeliveryTypeAtDestination)
	assert.Equal(t, "FCL", payload.CargoMovementTypeAtOrigin)
	assert.Equal(t, "FCL", payload.CargoMovementTypeAtDestination)
	assert.True(t, payload.IsEquipmentSubstitutionAllowed)
	assert.Equal(t, "SC-NYC-4433", payload.ServiceContractReference)
	assert.Equal(t, "45G1", payload.RequestedEquipments[0].ISOEquipmentCode)
	assert.Equal(t, 2, payload.RequestedEquipments[0].Units)
	assert.Equal(t, "Textile Goods", payload.RequestedEquipments[0].Commodities[0].CommodityType)
	assert.Equal(t, "Fashion World Exports", payload.DocumentParties.Shipper.PartyName)
	assert.Equal(t, "New York Retail LLC", payload.DocumentParties.Consignee.PartyName)
}

// Test 4: Validation errors on missing required fields
func TestMSCBookingPhase4_PUT_ValidationErrors(t *testing.T) {
	adapter := adapters.NewMscAdapter()
	creds := domain.DecryptedCredentials{
		BaseURL: "https://mock.api.msc.com",
		APIKey:  "sub-key",
	}

	// 1. Missing booking reference
	req := sampleDCSAUpdateRequest()
	_, err := adapter.AmendDCSABooking(context.Background(), creds, domain.EnvSandbox, "", req)
	require.Error(t, err)
	assert.Contains(t, err.Error(), "Booking reference is required")

	// 2. Whitespace-only booking reference
	_, err = adapter.AmendDCSABooking(context.Background(), creds, domain.EnvSandbox, "   ", req)
	require.Error(t, err)
	assert.Contains(t, err.Error(), "Booking reference is required")

	// 3. Missing requestedEquipments
	reqNoEquip := sampleDCSAUpdateRequest()
	reqNoEquip.RequestedEquipments = nil
	_, err = adapter.AmendDCSABooking(context.Background(), creds, domain.EnvSandbox, "MSCU12345678", reqNoEquip)
	require.Error(t, err)
	assert.Contains(t, err.Error(), "requested equipment item is required")

	// 4. Missing shipmentLocations
	reqNoLoc := sampleDCSAUpdateRequest()
	reqNoLoc.ShipmentLocations = nil
	_, err = adapter.AmendDCSABooking(context.Background(), creds, domain.EnvSandbox, "MSCU12345678", reqNoLoc)
	require.Error(t, err)
	assert.Contains(t, err.Error(), "shipment location is required")

	// 5. Missing bookingAgent
	reqNoAgent := sampleDCSAUpdateRequest()
	reqNoAgent.DocumentParties.BookingAgent.PartyName = ""
	_, err = adapter.AmendDCSABooking(context.Background(), creds, domain.EnvSandbox, "MSCU12345678", reqNoAgent)
	require.Error(t, err)
	assert.Contains(t, err.Error(), "bookingAgent.partyName is required")

	// 6. Missing receiptType
	reqNoReceipt := sampleDCSAUpdateRequest()
	reqNoReceipt.ReceiptTypeAtOrigin = ""
	_, err = adapter.AmendDCSABooking(context.Background(), creds, domain.EnvSandbox, "MSCU12345678", reqNoReceipt)
	require.Error(t, err)
	assert.Contains(t, err.Error(), "mandatory fields in MSC UpdateBooking schema")
}

// Test 5: MSC 4xx error responses
func TestMSCBookingPhase4_PUT_HTTP4xxErrors(t *testing.T) {
	testCases := []struct {
		name         string
		statusCode   int
		responseBody string
		expectedCode string
	}{
		{
			name:         "400 Bad Request - Validation Failure",
			statusCode:   http.StatusBadRequest,
			responseBody: `{"error": "Invalid container tare weight or dimension"}`,
			expectedCode: domain.ErrCodeInvalidRequest,
		},
		{
			name:         "401 Unauthorized - Bad Key",
			statusCode:   http.StatusUnauthorized,
			responseBody: `{"error": "Access denied due to invalid subscription key"}`,
			expectedCode: domain.ErrCodeAuthFailed,
		},
		{
			name:         "403 Forbidden - Scope Denied",
			statusCode:   http.StatusForbidden,
			responseBody: `{"error": "Subscription does not have access to ovconnectbooking"}`,
			expectedCode: domain.ErrCodeForbidden,
		},
		{
			name:         "404 Not Found - Booking not exists",
			statusCode:   http.StatusNotFound,
			responseBody: `{"error": "Booking reference not found"}`,
			expectedCode: domain.ErrCodeNotFound,
		},
		{
			name:         "409 Conflict - Incompatible booking status",
			statusCode:   http.StatusConflict,
			responseBody: `{"error": "Cannot amend booking in CANCELLED status"}`,
			expectedCode: domain.ErrCodeInvalidRequest,
		},
		{
			name:         "429 Too Many Requests - Rate limit exceeded",
			statusCode:   http.StatusTooManyRequests,
			responseBody: `{"error": "Rate limit exceeded"}`,
			expectedCode: domain.ErrCodeRateLimited,
		},
	}

	for _, tc := range testCases {
		t.Run(tc.name, func(t *testing.T) {
			server := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
				w.WriteHeader(tc.statusCode)
				_, _ = w.Write([]byte(tc.responseBody))
			}))
			defer server.Close()

			adapter := adapters.NewMscAdapter()
			creds := domain.DecryptedCredentials{
				BaseURL: server.URL,
				APIKey:  "sub-key",
			}

			req := sampleDCSAUpdateRequest()
			res, err := adapter.AmendDCSABooking(context.Background(), creds, domain.EnvSandbox, "MSCU12345678", req)

			require.Error(t, err)
			assert.Nil(t, res)

			var intErr *domain.IntegrationError
			require.ErrorAs(t, err, &intErr)
			assert.Equal(t, tc.expectedCode, intErr.ErrorCode)
		})
	}
}

// Test 6: MSC 5xx server errors
func TestMSCBookingPhase4_PUT_HTTP5xxErrors(t *testing.T) {
	for _, status := range []int{http.StatusInternalServerError, http.StatusBadGateway, http.StatusServiceUnavailable} {
		t.Run(fmt.Sprintf("Status %d", status), func(t *testing.T) {
			server := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
				w.WriteHeader(status)
				_, _ = w.Write([]byte(`{"error": "Internal carrier system error"}`))
			}))
			defer server.Close()

			adapter := adapters.NewMscAdapter()
			creds := domain.DecryptedCredentials{
				BaseURL: server.URL,
				APIKey:  "sub-key",
			}

			req := sampleDCSAUpdateRequest()
			res, err := adapter.AmendDCSABooking(context.Background(), creds, domain.EnvSandbox, "MSCU12345678", req)

			require.Error(t, err)
			assert.Nil(t, res)

			var intErr *domain.IntegrationError
			require.ErrorAs(t, err, &intErr)
			assert.Equal(t, domain.ErrCodeUnavailable, intErr.ErrorCode)
			// Mandatory rule: PUT requests must NOT be marked as retryable
			assert.False(t, intErr.Retryable)
		})
	}
}

// Test 7: Network timeout returns ErrCodeTimeout with Retryable: false
func TestMSCBookingPhase4_PUT_TimeoutAndNoRetry(t *testing.T) {
	var requestCount int32
	server := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		atomic.AddInt32(&requestCount, 1)
		// Simulate network freeze exceeding client timeout
		time.Sleep(100 * time.Millisecond)
		w.WriteHeader(http.StatusAccepted)
	}))
	defer server.Close()

	adapter := adapters.NewMscAdapter()
	creds := domain.DecryptedCredentials{
		BaseURL: server.URL,
		APIKey:  "sub-key",
	}

	// Short context to trigger timeout
	ctx, cancel := context.WithTimeout(context.Background(), 30*time.Millisecond)
	defer cancel()

	req := sampleDCSAUpdateRequest()
	res, err := adapter.AmendDCSABooking(ctx, creds, domain.EnvSandbox, "MSCU12345678", req)

	require.Error(t, err)
	assert.Nil(t, res)

	var intErr *domain.IntegrationError
	require.ErrorAs(t, err, &intErr)
	assert.Equal(t, domain.ErrCodeTimeout, intErr.ErrorCode)
	assert.False(t, intErr.Retryable, "PUT request timeout MUST NOT be marked retryable")
	assert.Contains(t, intErr.UserMessage, "Do NOT automatically resubmit")

	// Verify exactly 1 request attempt was made (DisableRetries: true)
	assert.Equal(t, int32(1), atomic.LoadInt32(&requestCount), "PUT requests MUST NOT be automatically retried")
}

// Test 8: BaseAdapter compatibility - other carriers return CapBooking or not-implemented without error
func TestMSCBookingPhase4_CarrierAdapterCompatibility(t *testing.T) {
	// Maersk has CapBooking enabled but AmendBooking not yet implemented -> returns CapabilityNotImplementedError
	maersk := adapters.NewMaerskAdapter()
	creds := domain.DecryptedCredentials{APIKey: "key"}
	req := domain.AmendBookingRequest{BookingReference: "MAEU123456"}

	res, err := maersk.AmendBooking(context.Background(), creds, domain.EnvSandbox, req)
	require.Error(t, err)
	assert.Nil(t, res)
	assert.Contains(t, err.Error(), "AmendBooking")

	// Adapter without CapBooking -> returns CapBooking error
	trackingOnlyAdapter := &adapters.BaseAdapter{
		Code:        "TRACK_ONLY",
		CarrierSCAC: "TRCK",
		Capabilities: []domain.Capability{
			domain.CapTracking,
		},
	}
	res, err = trackingOnlyAdapter.AmendBooking(context.Background(), creds, domain.EnvSandbox, req)
	require.Error(t, err)
	assert.Nil(t, res)
	assert.Contains(t, err.Error(), "BOOKING")
}

// Test 9: GetBooking parses and normalizes amendedBookingStatus from MSC GET response
func TestMSCBookingPhase4_GetBooking_NormalizesAmendedBookingStatus(t *testing.T) {
	server := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		assert.Equal(t, "/v2/bookings/MSCU999999", r.URL.Path)
		assert.Equal(t, http.MethodGet, r.Method)
		w.Header().Set("Content-Type", "application/json")
		w.WriteHeader(http.StatusOK)
		_, _ = w.Write([]byte(`{
			"carrierBookingReference": "MSCU999999",
			"bookingStatus": "CONFIRMED",
			"amendedBookingStatus": "AMENDMENT_CONFIRMED"
		}`))
	}))
	defer server.Close()

	adapter := adapters.NewMscAdapter()
	creds := domain.DecryptedCredentials{
		BaseURL: server.URL,
		APIKey:  "test-sub-key",
	}

	norm, err := adapter.GetBooking(context.Background(), creds, domain.EnvSandbox, "MSCU999999")
	require.NoError(t, err)
	require.NotNil(t, norm)
	assert.Equal(t, "MSCU999999", norm.BookingNumber)
	assert.Equal(t, "CONFIRMED", norm.Status)
	assert.Equal(t, "AMENDMENT_CONFIRMED", norm.AmendmentStatus)
}

// =============================================================================
// STAGE 4.2 CANCELLATION ADAPTER TESTS (PATCH /v2/bookings/{bookingReference})
// =============================================================================

// Test 10: Successful cancellation PATCH returning HTTP 202 Accepted with empty body
func TestMSCBookingPhase4_PATCH_HTTP202Accepted(t *testing.T) {
	var capturedMethod string
	var capturedPath string
	var capturedBody []byte
	var capturedHeaders http.Header

	server := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		capturedMethod = r.Method
		capturedPath = r.URL.Path
		capturedHeaders = r.Header
		capturedBody, _ = io.ReadAll(r.Body)

		if r.Method == http.MethodPatch && r.URL.Path == "/v2/bookings/MSCU12345678" {
			w.Header().Set("API-Version", "2.0.2")
			w.WriteHeader(http.StatusAccepted) // 202 with empty body
			return
		}
		w.WriteHeader(http.StatusNotFound)
	}))
	defer server.Close()

	adapter := adapters.NewMscAdapter()
	creds := domain.DecryptedCredentials{
		BaseURL: server.URL,
		APIKey:  "test-sub-key",
	}

	req := domain.CancelBookingRequest{
		BookingCancellationStatus: "CANCELLATION_RECEIVED",
		Reason:                    "Customer requested cancellation due to production schedule changes",
	}

	res, err := adapter.CancelDCSABooking(context.Background(), creds, domain.EnvSandbox, "MSCU12345678", req)
	require.NoError(t, err)
	require.NotNil(t, res)

	assert.Equal(t, http.MethodPatch, capturedMethod)
	assert.Equal(t, "/v2/bookings/MSCU12345678", capturedPath)
	assert.Equal(t, "test-sub-key", capturedHeaders.Get("Ocp-Apim-Subscription-Key"))
	assert.Equal(t, "2", capturedHeaders.Get("API-Version"))

	var bodyMap map[string]interface{}
	err = json.Unmarshal(capturedBody, &bodyMap)
	require.NoError(t, err)
	assert.Equal(t, "CANCELLATION_RECEIVED", bodyMap["bookingCancellationStatus"])
	assert.Equal(t, "Customer requested cancellation due to production schedule changes", bodyMap["reason"])

	// Mandatory rule: MUST return CANCELLATION_RECEIVED, NOT CANCELLED
	assert.Equal(t, "CANCELLATION_RECEIVED", res.CancellationStatus)
	assert.Equal(t, "MSCU12345678", res.BookingReference)
	assert.Equal(t, "MSCU", res.CarrierSCAC)
}

// Test 11: PATCH URL and Path Escaping
func TestMSCBookingPhase4_PATCH_URLAndPathEscaping(t *testing.T) {
	testCases := []struct {
		name         string
		bookingRef   string
		expectedPath string
	}{
		{"Standard alphanumeric reference", "MSCU998877", "/v2/bookings/MSCU998877"},
		{"Reference with slash", "BKG/2026/01", "/v2/bookings/BKG%2F2026%2F01"},
		{"Reference with space", "BKG 123 456", "/v2/bookings/BKG%20123%20456"},
		{"Reference with hash", "BKG#9988", "/v2/bookings/BKG%239988"},
		{"Reference with question mark", "BKG?ID=1", "/v2/bookings/BKG%3FID=1"},
		{"Reference with percent", "BKG%100", "/v2/bookings/BKG%25100"},
	}

	for _, tc := range testCases {
		t.Run(tc.name, func(t *testing.T) {
			var capturedPath string
			server := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
				capturedPath = r.URL.EscapedPath()
				w.WriteHeader(http.StatusAccepted)
			}))
			defer server.Close()

			adapter := adapters.NewMscAdapter()
			creds := domain.DecryptedCredentials{
				BaseURL: server.URL,
				APIKey:  "sub-key",
			}

			req := domain.CancelBookingRequest{
				Reason: "Valid reason for cancellation",
			}

			res, err := adapter.CancelDCSABooking(context.Background(), creds, domain.EnvSandbox, tc.bookingRef, req)
			require.NoError(t, err)
			require.NotNil(t, res)
			assert.Equal(t, tc.expectedPath, capturedPath)
		})
	}
}

// Test 12: Reason validation (mandatory, max 5000 chars)
func TestMSCBookingPhase4_PATCH_ReasonValidation(t *testing.T) {
	adapter := adapters.NewMscAdapter()
	creds := domain.DecryptedCredentials{
		BaseURL: "http://localhost:9999",
		APIKey:  "sub-key",
	}

	// 1. Missing / whitespace reason
	emptyReq := domain.CancelBookingRequest{Reason: "   "}
	res, err := adapter.CancelDCSABooking(context.Background(), creds, domain.EnvSandbox, "MSCU123", emptyReq)
	require.Error(t, err)
	assert.Nil(t, res)
	assert.Contains(t, err.Error(), "Reason is mandatory")

	// 2. Overlong reason > 5000 chars
	longReason := strings.Repeat("A", 5001)
	longReq := domain.CancelBookingRequest{Reason: longReason}
	res, err = adapter.CancelDCSABooking(context.Background(), creds, domain.EnvSandbox, "MSCU123", longReq)
	require.Error(t, err)
	assert.Nil(t, res)
	assert.Contains(t, err.Error(), "exceeds maximum length of 5000")

	// 3. Exactly 5000 characters is allowed
	server := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		w.WriteHeader(http.StatusAccepted)
	}))
	defer server.Close()
	creds.BaseURL = server.URL
	exactReq := domain.CancelBookingRequest{Reason: strings.Repeat("B", 5000)}
	res, err = adapter.CancelDCSABooking(context.Background(), creds, domain.EnvSandbox, "MSCU123", exactReq)
	require.NoError(t, err)
	require.NotNil(t, res)
}

// Test 13: PATCH HTTP 4xx Errors
func TestMSCBookingPhase4_PATCH_HTTP4xxErrors(t *testing.T) {
	testCases := []struct {
		name         string
		statusCode   int
		responseBody string
		expectedCode string
	}{
		{
			name:         "400 Bad Request - Validation Failure",
			statusCode:   http.StatusBadRequest,
			responseBody: `{"statusCode": 400, "statusCodeMessage": "Invalid cancellation payload"}`,
			expectedCode: domain.ErrCodeInvalidRequest,
		},
		{
			name:         "401 Unauthorized - Bad Key",
			statusCode:   http.StatusUnauthorized,
			responseBody: `{"statusCode": 401, "statusCodeMessage": "Unauthorized"}`,
			expectedCode: domain.ErrCodeAuthFailed,
		},
		{
			name:         "403 Forbidden - Scope Denied",
			statusCode:   http.StatusForbidden,
			responseBody: `{"statusCode": 403, "statusCodeMessage": "Forbidden"}`,
			expectedCode: domain.ErrCodeForbidden,
		},
		{
			name:         "404 Not Found - Booking not exists",
			statusCode:   http.StatusNotFound,
			responseBody: `{"statusCode": 404, "statusCodeMessage": "Booking Reference not found"}`,
			expectedCode: domain.ErrCodeNotFound,
		},
		{
			name:         "409 Conflict - Incompatible booking status",
			statusCode:   http.StatusConflict,
			responseBody: `{"statusCode": 409, "statusCodeMessage": "Booking is not in a cancellable state"}`,
			expectedCode: domain.ErrCodeInvalidRequest,
		},
		{
			name:         "429 Too Many Requests - Rate limit exceeded",
			statusCode:   http.StatusTooManyRequests,
			responseBody: `{"statusCode": 429, "statusCodeMessage": "Rate limit exceeded"}`,
			expectedCode: domain.ErrCodeRateLimited,
		},
	}

	for _, tc := range testCases {
		t.Run(tc.name, func(t *testing.T) {
			server := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
				w.Header().Set("Content-Type", "application/json")
				w.WriteHeader(tc.statusCode)
				_, _ = w.Write([]byte(tc.responseBody))
			}))
			defer server.Close()

			adapter := adapters.NewMscAdapter()
			creds := domain.DecryptedCredentials{
				BaseURL: server.URL,
				APIKey:  "sub-key",
			}

			req := domain.CancelBookingRequest{Reason: "Standard operational reason"}
			res, err := adapter.CancelDCSABooking(context.Background(), creds, domain.EnvSandbox, "MSCU123", req)

			require.Error(t, err)
			assert.Nil(t, res)

			var intErr *domain.IntegrationError
			require.ErrorAs(t, err, &intErr)
			assert.Equal(t, tc.expectedCode, intErr.ErrorCode)
		})
	}
}

// Test 14: PATCH Timeout after dispatch - uncertain outcome, Retryable: false, exactly 1 attempt
func TestMSCBookingPhase4_PATCH_TimeoutAndNoRetry(t *testing.T) {
	var requestCount int32
	server := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		atomic.AddInt32(&requestCount, 1)
		time.Sleep(100 * time.Millisecond)
		w.WriteHeader(http.StatusAccepted)
	}))
	defer server.Close()

	adapter := adapters.NewMscAdapter()
	creds := domain.DecryptedCredentials{
		BaseURL: server.URL,
		APIKey:  "sub-key",
	}

	ctx, cancel := context.WithTimeout(context.Background(), 30*time.Millisecond)
	defer cancel()

	req := domain.CancelBookingRequest{Reason: "Standard cancel reason"}
	res, err := adapter.CancelDCSABooking(ctx, creds, domain.EnvSandbox, "MSCU12345678", req)

	require.Error(t, err)
	assert.Nil(t, res)

	var intErr *domain.IntegrationError
	require.ErrorAs(t, err, &intErr)
	assert.Equal(t, domain.ErrCodeTimeout, intErr.ErrorCode)
	assert.False(t, intErr.Retryable, "PATCH timeout MUST NOT be marked retryable")
	assert.Contains(t, intErr.UserMessage, "Do NOT automatically resubmit")
	assert.Equal(t, int32(1), atomic.LoadInt32(&requestCount), "PATCH requests MUST NOT be automatically retried")
}

// Test 15: CancelBooking Contract mapping (Pre-confirmation vs Confirmed)
func TestMSCBookingPhase4_CancelBooking_NormalizedMapping(t *testing.T) {
	var capturedPayload domain.CancelBookingRequest
	server := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		capturedPayload = domain.CancelBookingRequest{}
		body, _ := io.ReadAll(r.Body)
		_ = json.Unmarshal(body, &capturedPayload)
		w.WriteHeader(http.StatusAccepted)
	}))
	defer server.Close()

	adapter := adapters.NewMscAdapter()
	creds := domain.DecryptedCredentials{
		BaseURL: server.URL,
		APIKey:  "sub-key",
	}

	// 1. Confirmed booking -> sets bookingCancellationStatus: CANCELLATION_RECEIVED
	confirmedReq := domain.CancelBookingRequestContract{
		BookingReference: "MSCU99999",
		Reason:           "Consignment cancelled",
		IsConfirmed:      true,
	}
	res, err := adapter.CancelBooking(context.Background(), creds, domain.EnvSandbox, confirmedReq)
	require.NoError(t, err)
	assert.Equal(t, "CANCELLATION_RECEIVED", res.CancellationStatus)
	assert.Equal(t, "CANCELLATION_RECEIVED", capturedPayload.BookingCancellationStatus)
	assert.Empty(t, capturedPayload.BookingStatus)

	// 2. Pre-confirmation intake -> sets bookingStatus: CANCELLED
	preConfirmReq := domain.CancelBookingRequestContract{
		BookingReference: "REQ-UUID-111",
		Reason:           "Intake cancelled before allocation",
		IsConfirmed:      false,
	}
	res, err = adapter.CancelBooking(context.Background(), creds, domain.EnvSandbox, preConfirmReq)
	require.NoError(t, err)
	assert.Equal(t, "CANCELLATION_RECEIVED", res.CancellationStatus)
	assert.Equal(t, "CANCELLED", capturedPayload.BookingStatus)
	assert.Empty(t, capturedPayload.BookingCancellationStatus)
}

// Test 16: GetBooking normalizes bookingCancellationStatus from MSC GET response
func TestMSCBookingPhase4_GetBooking_NormalizesCancellationStatus(t *testing.T) {
	server := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		w.Header().Set("Content-Type", "application/json")
		w.WriteHeader(http.StatusOK)
		_, _ = w.Write([]byte(`{
			"carrierBookingReference": "MSCU888888",
			"bookingStatus": "CONFIRMED",
			"amendedBookingStatus": "AMENDMENT_CONFIRMED",
			"bookingCancellationStatus": "CANCELLATION_DECLINED"
		}`))
	}))
	defer server.Close()

	adapter := adapters.NewMscAdapter()
	creds := domain.DecryptedCredentials{
		BaseURL: server.URL,
		APIKey:  "sub-key",
	}

	norm, err := adapter.GetBooking(context.Background(), creds, domain.EnvSandbox, "MSCU888888")
	require.NoError(t, err)
	require.NotNil(t, norm)
	assert.Equal(t, "CONFIRMED", norm.Status)
	assert.Equal(t, "AMENDMENT_CONFIRMED", norm.AmendmentStatus)
	assert.Equal(t, "CANCELLATION_DECLINED", norm.CancellationStatus)
}


