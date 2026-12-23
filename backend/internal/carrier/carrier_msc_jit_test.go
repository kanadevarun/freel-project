package carrier_test

import (
	"context"
	"encoding/json"
	"io"
	"net/http"
	"net/http/httptest"
	"strings"
	"sync/atomic"
	"testing"
	"time"

	"github.com/freel/backend/internal/carrier/adapters"
	"github.com/freel/backend/internal/carrier/domain"
)

// sampleJitEventsPayload is an exact excerpt from the official MSC DCSA JIT v1.0 Swagger example.
const sampleJitEventsPayload = `{
  "header": {
    "apiVersion": "1.0.0",
    "currentPage": 0,
    "nextPage": 1,
    "prevPage": null,
    "lastPage": 1,
    "firstPage": 0,
    "eventsCount": 582
  },
  "berthEvents": [
    {
      "eventId": "24d2d6cf-beef-463b-8879-000ce39c8d42",
      "eventCreatedDateTime": "2026-07-22T09:23:01.0000000+00:00",
      "eventType": "OPERATIONS",
      "eventClassifierCode": "EST",
      "eventDateTime": "2026-07-21T06:24:00.0000000+02:00",
      "operationsEventTypeCode": "ARRI",
      "publisher": {
        "partyName": "MSC GENEVA",
        "taxReference1": "CHE-123",
        "taxReference2": "",
        "publicKey": "",
        "address": {
          "name": "MSC GENEVA",
          "street": "Chemin Rieu",
          "streetNumber": "12",
          "floor": "",
          "postCode": "1208",
          "city": "Geneva",
          "stateRegion": "",
          "country": "SWITZERLAND"
        },
        "identifyingCodes": [
          {
            "dcsaResponsibleAgencyCode": "SCAC",
            "partyCode": "MSCU",
            "codeListName": "SMDG"
          }
        ]
      },
      "publisherRole": "CA",
      "eventLocation": {
        "locationName": "Antwerp Gateway",
        "latitude": "51.2",
        "longitude": "4.4",
        "unLocationCode": "BEANR",
        "facilityCode": "AG1",
        "facilityCodeListProvider": "SMDG",
        "address": null
      },
      "portCallServiceTypeCode": null,
      "portCallPhaseTypeCode": "INBD",
      "facilityTypeCode": "BRTH",
      "delayReasonCode": null,
      "remark": "On-time arrival estimated",
      "transportCall": {
        "transportCallId": "b4705cd6-51e2-4e69-baea-dcb122aa6dd9",
        "transportCallReference": "MSC SHANNON IIIBL627RBL630ABEANRTH",
        "portVisitReference": "MSC SHANNON IIIBL627RBL630ABEANRTH",
        "carrierServiceCode": "BL",
        "carrierExportVoyageNumber": "BL630A",
        "carrierImportVoyageNumber": "BL627R",
        "transportCallSequenceNumber": 1,
        "modeOfTransport": "VESSEL",
        "location": {
          "unLocationCode": "BEANR",
          "locationName": "Port of Antwerp"
        },
        "vessel": {
          "vesselImoNumber": 8913423,
          "vesselName": "MSC SHANNON III",
          "vesselFlag": "PA",
          "vesselCallSignNumber": "3FGH",
          "vesselOperatorCarrierCode": "MSCU",
          "vesselOperatorCarrierCodeListProvider": "SMDG"
        }
      },
      "vesselPosition": {
        "locationName": "Approaching pilot station",
        "latitude": "51.4182",
        "longitude": "3.2145"
      },
      "milesToDestinationPort": 14.5,
      "vesselDraft": 12.8,
      "vesselDraftUnit": "MTR",
      "extensionsMsc": {
        "ucId": 45892,
        "routing": {
          "previousPortCode": "NLRTM",
          "previousPortEtd": "2026-07-20T18:00:00+02:00",
          "nextPortCode": "DEHAM",
          "nextPortEta": "2026-07-24T06:00:00+02:00"
        },
        "move": {
          "moveDischargeFull": 450,
          "moveDischargeEmpty": 120,
          "moveLoadFull": 600,
          "moveLoadEmpty": 80,
          "moveRestowFull": 12,
          "moveRestowEmpty": 0
        },
        "terminal": {
          "terminalName": "Antwerp Gateway Terminal",
          "mscTerminalCode": "AGT1700",
          "berthLocation": "Berth 1700"
        },
        "operatedBy": {
          "vesselOperator": "MSC MEDITERRANEAN SHIPPING COMPANY"
        },
        "pilotOnBoardTimeStamp": {
          "piloteOnBoard": "2026-07-21T05:30:00+02:00"
        },
        "service": {
          "name": "North Europe - South America East Coast"
        },
        "callStatus": {
          "statusCode": "CONFIRMED",
          "description": "Call scheduled and berth confirmed"
        },
        "vesselDraft": {
          "draftOnArrivalForward": 12.4,
          "draftOnArrivalAfter": 13.1,
          "draftOnDepartureForward": 11.8,
          "draftOnDepartureAfter": 12.6,
          "airDraftAtArrivalInMeter": 48.2,
          "airDraftAtDepartureInMeter": 49.0
        },
        "optionnalFields": {
          "customsPortIdentifier": "CUST-BEANR-001"
        },
        "isFakeCall": false
      }
    }
  ]
}`

// 1. Test Request Validation
func TestJitRequests_Validation(t *testing.T) {
	t.Run("JitEventsRequest_Validates_VesselIMO", func(t *testing.T) {
		req := domain.JitEventsRequest{
			VesselIMONumber: "INVALID",
		}
		err := req.Validate()
		if err == nil {
			t.Fatal("expected error for invalid vessel IMO, got nil")
		}
		if !strings.Contains(err.Error(), "7-digit IMO number") {
			t.Errorf("expected 7-digit IMO error, got: %v", err)
		}

		req.VesselIMONumber = "9321483"
		if err := req.Validate(); err != nil {
			t.Errorf("expected valid IMO to pass, got: %v", err)
		}
	})

	t.Run("JitEventsRequest_Validates_UNLocationCode", func(t *testing.T) {
		req := domain.JitEventsRequest{
			UNLocationCode: "123",
		}
		err := req.Validate()
		if err == nil {
			t.Fatal("expected error for invalid UNLocationCode, got nil")
		}

		req.UNLocationCode = "BEANR"
		if err := req.Validate(); err != nil {
			t.Errorf("expected valid UNLocationCode to pass, got: %v", err)
		}
	})

	t.Run("JitEventsRequest_Validates_CursorAndLimit", func(t *testing.T) {
		req := domain.JitEventsRequest{
			Limit:  -5,
			Cursor: "abc",
		}
		if err := req.Validate(); err == nil {
			t.Fatal("expected error for negative limit, got nil")
		}

		req.Limit = 50
		if err := req.Validate(); err == nil {
			t.Fatal("expected error for non-numeric cursor, got nil")
		}

		req.Cursor = "1"
		if err := req.Validate(); err != nil {
			t.Errorf("expected valid limit and numeric cursor to pass, got: %v", err)
		}
	})

	t.Run("LatestJitEventsRequest_Requires_UNLocationCode", func(t *testing.T) {
		req := domain.LatestJitEventsRequest{
			UNLocationCode: "",
		}
		err := req.Validate()
		if err == nil {
			t.Fatal("expected error for missing unLocationCode, got nil")
		}

		req.UNLocationCode = "BEANR"
		if err := req.Validate(); err != nil {
			t.Errorf("expected valid unLocationCode to pass, got: %v", err)
		}
	})

	t.Run("SubmitJitTimestampRequest_Validation", func(t *testing.T) {
		req := domain.SubmitJitTimestampRequest{
			EventDateTime: "",
		}
		if err := req.Validate(); err == nil {
			t.Fatal("expected error for missing eventDateTime, got nil")
		}

		req.EventDateTime = "2026-07-21T06:24:00Z"
		// Missing vessel and location
		if err := req.Validate(); err == nil {
			t.Fatal("expected error for missing vessel identifier, got nil")
		}

		req.VesselIMONumber = "9321483"
		if err := req.Validate(); err == nil {
			t.Fatal("expected error for missing location identifier, got nil")
		}

		req.UNLocationCode = "BEANR"
		if err := req.Validate(); err != nil {
			t.Errorf("expected valid timestamp submit request to pass, got: %v", err)
		}
	})
}

// 2. Test GET /events URL construction, query parameters and authentication header
func TestMscAdapter_GetJitEvents_URLAndQueryConstruction(t *testing.T) {
	var capturedPath string
	var capturedAuth string
	var capturedAccept string

	server := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		capturedPath = r.URL.RequestURI()
		capturedAuth = r.Header.Get("Ocp-Apim-Subscription-Key")
		capturedAccept = r.Header.Get("Accept")

		w.Header().Set("Content-Type", "application/json")
		w.WriteHeader(http.StatusOK)
		_, _ = w.Write([]byte(sampleJitEventsPayload))
	}))
	defer server.Close()

	adapter := adapters.NewMscAdapter()
	creds := domain.DecryptedCredentials{
		APIKey: "test-msc-jit-subscription-key",
		ExtraOptions: map[string]interface{}{
			"jit_base_url": server.URL,
		},
	}

	req := domain.JitEventsRequest{
		TransportCallID:           "b4705cd6-51e2-4e69-baea-dcb122aa6dd9",
		VesselIMONumber:           "9321483",
		CarrierExportVoyageNumber: "BL630A",
		UNLocationCode:            "BEANR",
		CarrierServiceCode:        "BL",
		OperationsEventTypeCode:   "ARRI",
		EventClassifierCode:       "EST",
		Limit:                     50,
		Cursor:                    "1",
		APIVersion:                "1.0",
	}

	res, err := adapter.GetJitEvents(context.Background(), creds, domain.EnvSandbox, req)
	if err != nil {
		t.Fatalf("GetJitEvents failed: %v", err)
	}

	// Verify Auth Header
	if capturedAuth != "test-msc-jit-subscription-key" {
		t.Errorf("expected Ocp-Apim-Subscription-Key 'test-msc-jit-subscription-key', got: '%s'", capturedAuth)
	}
	if capturedAccept != "application/json" {
		t.Errorf("expected Accept 'application/json', got: '%s'", capturedAccept)
	}

	// Verify Route Family default (Family B: /Jit/v1/events)
	if !strings.HasPrefix(capturedPath, "/Jit/v1/events?") {
		t.Errorf("expected path to start with '/Jit/v1/events?', got: '%s'", capturedPath)
	}

	// Verify Query Parameters
	expectedParams := []string{
		"transportCallId=b4705cd6-51e2-4e69-baea-dcb122aa6dd9",
		"vesselImoNumber=9321483",
		"carrierExportVoyageNumber=BL630A",
		"unLocationCode=BEANR",
		"carrierServiceCode=BL",
		"operationsEventTypeCode=ARRI",
		"eventClassifierCode=EST",
		"limit=50",
		"cursor=1",
		"api-version=1.0",
	}
	for _, p := range expectedParams {
		if !strings.Contains(capturedPath, p) {
			t.Errorf("expected URL to contain param '%s', path was: '%s'", p, capturedPath)
		}
	}

	// Verify Result Metadata
	if len(res.BerthEvents) != 1 {
		t.Fatalf("expected 1 berth event, got %d", len(res.BerthEvents))
	}
	if res.Header.EventsCount != 582 {
		t.Errorf("expected eventsCount 582, got %d", res.Header.EventsCount)
	}
}

// 3. Test Route Family Flexibility (Family A vs Family B vs Flat)
func TestMscAdapter_RouteFamilyConfiguration(t *testing.T) {
	var capturedPath string
	server := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		capturedPath = r.URL.Path
		w.Header().Set("Content-Type", "application/json")
		w.WriteHeader(http.StatusOK)
		_, _ = w.Write([]byte(sampleJitEventsPayload))
	}))
	defer server.Close()

	adapter := adapters.NewMscAdapter()

	tests := []struct {
		name         string
		routeFamily  string
		expectedPath string
	}{
		{
			name:         "Default Family B (JIT_FIRST)",
			routeFamily:  "",
			expectedPath: "/Jit/v1/events",
		},
		{
			name:         "Explicit Family A (VERSION_FIRST)",
			routeFamily:  "VERSION_FIRST",
			expectedPath: "/v1/Jit/events",
		},
		{
			name:         "Flat Route Convention",
			routeFamily:  "FLAT",
			expectedPath: "/events",
		},
	}

	for _, tc := range tests {
		t.Run(tc.name, func(t *testing.T) {
			creds := domain.DecryptedCredentials{
				APIKey: "test-key",
				ExtraOptions: map[string]interface{}{
					"jit_base_url":     server.URL,
					"jit_route_family": tc.routeFamily,
				},
			}
			_, err := adapter.GetJitEvents(context.Background(), creds, domain.EnvSandbox, domain.JitEventsRequest{})
			if err != nil {
				t.Fatalf("unexpected error: %v", err)
			}
			if capturedPath != tc.expectedPath {
				t.Errorf("expected path '%s', got '%s'", tc.expectedPath, capturedPath)
			}
		})
	}
}

// 4. Test GET /last/{unLocationCode}
func TestMscAdapter_GetLatestJitEventsByPort(t *testing.T) {
	var capturedPath string
	server := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		capturedPath = r.URL.RequestURI()
		w.Header().Set("Content-Type", "application/json")
		w.WriteHeader(http.StatusOK)
		_, _ = w.Write([]byte(sampleJitEventsPayload))
	}))
	defer server.Close()

	adapter := adapters.NewMscAdapter()
	creds := domain.DecryptedCredentials{
		APIKey: "test-key",
		ExtraOptions: map[string]interface{}{
			"jit_base_url": server.URL,
		},
	}

	req := domain.LatestJitEventsRequest{
		UNLocationCode: "BEANR",
		Limit:          25,
		Cursor:         "0",
	}

	res, err := adapter.GetLatestJitEventsByPort(context.Background(), creds, domain.EnvSandbox, req)
	if err != nil {
		t.Fatalf("GetLatestJitEventsByPort failed: %v", err)
	}

	if !strings.HasPrefix(capturedPath, "/Jit/v1/last/BEANR?") {
		t.Errorf("expected path starting with '/Jit/v1/last/BEANR?', got '%s'", capturedPath)
	}
	if !strings.Contains(capturedPath, "limit=25") || !strings.Contains(capturedPath, "cursor=0") {
		t.Errorf("expected limit and cursor in URL, got '%s'", capturedPath)
	}
	if len(res.BerthEvents) != 1 {
		t.Errorf("expected 1 event, got %d", len(res.BerthEvents))
	}
}

// 5. Test Deep Nested Deserialization (TransportCall, Vessel, ExtensionsMSC, Move, Terminal, Pilot, Drafts)
func TestMscAdapter_ResponseDecoding_DeepNestedStructures(t *testing.T) {
	server := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		w.Header().Set("Content-Type", "application/json")
		w.WriteHeader(http.StatusOK)
		_, _ = w.Write([]byte(sampleJitEventsPayload))
	}))
	defer server.Close()

	adapter := adapters.NewMscAdapter()
	creds := domain.DecryptedCredentials{
		APIKey: "test-key",
		ExtraOptions: map[string]interface{}{
			"jit_base_url": server.URL,
		},
	}

	res, err := adapter.GetJitEvents(context.Background(), creds, domain.EnvSandbox, domain.JitEventsRequest{})
	if err != nil {
		t.Fatalf("GetJitEvents failed: %v", err)
	}

	event := res.BerthEvents[0]

	// 1. Core Event & Timezone
	if event.EventID != "24d2d6cf-beef-463b-8879-000ce39c8d42" {
		t.Errorf("expected eventId '24d2d6cf-beef-463b-8879-000ce39c8d42', got: %s", event.EventID)
	}
	if event.EventDateTime != "2026-07-21T06:24:00.0000000+02:00" {
		t.Errorf("expected timezone preservation '+02:00', got: %s", event.EventDateTime)
	}
	if *event.OperationsEventTypeCode != "ARRI" {
		t.Errorf("expected operationsEventTypeCode 'ARRI', got: %s", *event.OperationsEventTypeCode)
	}

	// 2. Transport Call & Vessel
	tc := event.TransportCall
	if tc == nil {
		t.Fatal("expected TransportCall, got nil")
	}
	if tc.TransportCallID != "b4705cd6-51e2-4e69-baea-dcb122aa6dd9" {
		t.Errorf("expected TransportCallId, got: %s", tc.TransportCallID)
	}
	if tc.Vessel.VesselIMONumber != 8913423 {
		t.Errorf("expected vesselImoNumber 8913423, got: %d", tc.Vessel.VesselIMONumber)
	}
	if *tc.Vessel.VesselName != "MSC SHANNON III" {
		t.Errorf("expected vesselName 'MSC SHANNON III', got: %s", *tc.Vessel.VesselName)
	}

	// 3. Telemetry & Position
	if event.VesselPosition == nil || *event.VesselPosition.Latitude != "51.4182" {
		t.Errorf("expected vesselPosition latitude '51.4182', got: %v", event.VesselPosition)
	}
	if *event.MilesToDestinationPort != 14.5 {
		t.Errorf("expected milesToDestinationPort 14.5, got: %v", *event.MilesToDestinationPort)
	}
	if *event.VesselDraft != 12.8 {
		t.Errorf("expected vesselDraft 12.8, got: %v", *event.VesselDraft)
	}

	// 4. MSC Proprietary Extensions
	ext := event.ExtensionsMSC
	if ext == nil {
		t.Fatal("expected ExtensionsMSC, got nil")
	}
	if ext.UCID != 45892 {
		t.Errorf("expected ucId 45892, got: %d", ext.UCID)
	}

	// Routing
	if ext.Routing == nil || *ext.Routing.PreviousPortCode != "NLRTM" || *ext.Routing.NextPortCode != "DEHAM" {
		t.Errorf("expected routing NLRTM -> DEHAM, got: %v", ext.Routing)
	}

	// Move Telemetry
	if ext.Move == nil || *ext.Move.MoveDischargeFull != 450 || *ext.Move.MoveLoadFull != 600 {
		t.Errorf("expected moveDischargeFull 450 and moveLoadFull 600, got: %v", ext.Move)
	}

	// Terminal & Berth
	if ext.Terminal == nil || *ext.Terminal.TerminalName != "Antwerp Gateway Terminal" || *ext.Terminal.BerthLocation != "Berth 1700" {
		t.Errorf("expected terminal 'Antwerp Gateway Terminal' Berth 1700, got: %v", ext.Terminal)
	}

	// Pilot On Board (Preserving exact spelling 'piloteOnBoard')
	if ext.PilotOnBoardTimeStamp == nil || *ext.PilotOnBoardTimeStamp.PiloteOnBoard != "2026-07-21T05:30:00+02:00" {
		t.Errorf("expected piloteOnBoard timestamp, got: %v", ext.PilotOnBoardTimeStamp)
	}

	// Draft Extensions (Preserving exact spellings 'draftOnArrivalAfter' and 'draftOnDepartureAfter')
	if ext.VesselDraft == nil || *ext.VesselDraft.DraftOnArrivalAfter != 13.1 || *ext.VesselDraft.DraftOnDepartureAfter != 12.6 {
		t.Errorf("expected aft drafts 13.1 and 12.6, got: %v", ext.VesselDraft)
	}

	// Optional Fields (Preserving exact spelling 'optionnalFields')
	if ext.OptionnalFields == nil || *ext.OptionnalFields.CustomsPortIdentifier != "CUST-BEANR-001" {
		t.Errorf("expected customsPortIdentifier 'CUST-BEANR-001', got: %v", ext.OptionnalFields)
	}
}

// 6. Test POST /timestamps serialization and submission
func TestMscAdapter_SubmitJitTimestamp_SerializationAndExecution(t *testing.T) {
	var capturedMethod string
	var capturedPath string
	var capturedBody []byte
	var capturedContentType string

	server := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		capturedMethod = r.Method
		capturedPath = r.URL.Path
		capturedContentType = r.Header.Get("Content-Type")
		capturedBody, _ = io.ReadAll(r.Body)

		w.Header().Set("Content-Type", "application/json")
		w.WriteHeader(http.StatusOK)
		_, _ = w.Write([]byte(`{"status": 200, "title": "Timestamp accepted", "detail": "Operational timestamp processed"}`))
	}))
	defer server.Close()

	adapter := adapters.NewMscAdapter()
	creds := domain.DecryptedCredentials{
		APIKey: "test-key",
		ExtraOptions: map[string]interface{}{
			"jit_base_url": server.URL,
		},
	}

	seq := int32(1)
	miles := int32(12)
	req := domain.SubmitJitTimestampRequest{
		Publisher: &domain.JitPublisher{
			PartyName: stringPtr("MSC GENEVA"),
		},
		PublisherRole:               "CA",
		VesselIMONumber:             "9321483",
		CarrierServiceCode:          "BL",
		CarrierExportVoyageNumber:   "BL630A",
		CarrierImportVoyageNumber:   "BL627R",
		PortVisitReference:          "PVR-BEANR-2026",
		TransportCallSequenceNumber: &seq,
		UNLocationCode:              "BEANR",
		FacilityTypeCode:            "BRTH",
		EventClassifierCode:         "ACT",
		OperationsEventTypeCode:     "ARRI",
		EventDateTime:               "2026-07-21T06:24:00+02:00",
		MilesToDestinationPort:      &miles,
		Remark:                      "Vessel berthed safely",
		IsFakeCall:                  false,
	}

	res, err := adapter.SubmitJitTimestamp(context.Background(), creds, domain.EnvSandbox, req)
	if err != nil {
		t.Fatalf("SubmitJitTimestamp failed: %v", err)
	}

	// Verify Method & Path
	if capturedMethod != http.MethodPost {
		t.Errorf("expected POST method, got: %s", capturedMethod)
	}
	if capturedPath != "/Jit/v1/timestamps" {
		t.Errorf("expected path '/Jit/v1/timestamps', got: %s", capturedPath)
	}
	if capturedContentType != "application/json" {
		t.Errorf("expected Content-Type application/json, got: %s", capturedContentType)
	}

	// Verify Body Payload
	var sentBody map[string]interface{}
	if err := json.Unmarshal(capturedBody, &sentBody); err != nil {
		t.Fatalf("failed to parse captured JSON body: %v", err)
	}
	if sentBody["vesselImoNumber"] != "9321483" {
		t.Errorf("expected vesselImoNumber '9321483', got: %v", sentBody["vesselImoNumber"])
	}
	if sentBody["eventDateTime"] != "2026-07-21T06:24:00+02:00" {
		t.Errorf("expected eventDateTime with timezone preserved, got: %v", sentBody["eventDateTime"])
	}

	// Verify Response
	if res.Status != "SUCCESS" || res.StatusCode != 200 {
		t.Errorf("expected SUCCESS 200, got %s (%d)", res.Status, res.StatusCode)
	}
	if res.Message != "Operational timestamp processed" {
		t.Errorf("expected message from ProblemDetails detail, got: %s", res.Message)
	}
}

// 7. CRITICAL TEST: POST timestamp retry safety (DisableRetries: true)
func TestMscAdapter_SubmitJitTimestamp_DisableRetriesSafety(t *testing.T) {
	var requestCount int32

	// Server simulates a 503 Service Unavailable
	server := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		atomic.AddInt32(&requestCount, 1)
		w.WriteHeader(http.StatusServiceUnavailable)
		_, _ = w.Write([]byte(`{"status": 503, "title": "Service Unavailable", "detail": "Backend port gateway busy"}`))
	}))
	defer server.Close()

	adapter := adapters.NewMscAdapter()
	creds := domain.DecryptedCredentials{
		APIKey: "test-key",
		ExtraOptions: map[string]interface{}{
			"jit_base_url": server.URL,
		},
	}

	req := domain.SubmitJitTimestampRequest{
		VesselIMONumber: "9321483",
		UNLocationCode:  "BEANR",
		EventDateTime:   "2026-07-21T06:24:00Z",
	}

	_, err := adapter.SubmitJitTimestamp(context.Background(), creds, domain.EnvSandbox, req)
	if err == nil {
		t.Fatal("expected error on 503, got nil")
	}

	// VERIFY: The server MUST have been contacted EXACTLY ONCE.
	// Automatic retry on write operations is strictly prohibited.
	count := atomic.LoadInt32(&requestCount)
	if count != 1 {
		t.Fatalf("CRITICAL SAFETY VIOLATION: Write request was retried %d times! Expected exactly 1 attempt.", count)
	}
}

// 8. Test Provider Error Handling (400, 401, 403, 404, 429, 500)
func TestMscAdapter_JitErrorHandling(t *testing.T) {
	tests := []struct {
		name         string
		statusCode   int
		responseBody string
		expectedCode string
		expectRetry  bool
	}{
		{
			name:         "400 Bad Request with ProblemDetails",
			statusCode:   400,
			responseBody: `{"status": 400, "title": "Invalid UNLocationCode", "detail": "Port code XX123 does not exist"}`,
			expectedCode: domain.ErrCodeInvalidRequest,
			expectRetry:  false,
		},
		{
			name:         "401 Unauthorized",
			statusCode:   401,
			responseBody: `{"statusCode": 401, "message": "Access denied due to invalid subscription key"}`,
			expectedCode: domain.ErrCodeAuthFailed,
			expectRetry:  false,
		},
		{
			name:         "403 Forbidden",
			statusCode:   403,
			responseBody: `{"statusCode": 403, "message": "Subscription not allowed to access this API"}`,
			expectedCode: domain.ErrCodeForbidden,
			expectRetry:  false,
		},
		{
			name:         "404 Not Found",
			statusCode:   404,
			responseBody: `{"status": 404, "title": "Transport call not found", "detail": "UUID not found"}`,
			expectedCode: domain.ErrCodeNotFound,
			expectRetry:  false,
		},
		{
			name:         "429 Rate Limited",
			statusCode:   429,
			responseBody: `{"statusCode": 429, "message": "Rate limit exceeded"}`,
			expectedCode: domain.ErrCodeRateLimited,
			expectRetry:  true,
		},
		{
			name:         "500 Internal Error",
			statusCode:   500,
			responseBody: `{"status": 500, "title": "Internal Server Error"}`,
			expectedCode: domain.ErrCodeInternal,
			expectRetry:  true,
		},
	}

	for _, tc := range tests {
		t.Run(tc.name, func(t *testing.T) {
			server := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
				w.WriteHeader(tc.statusCode)
				_, _ = w.Write([]byte(tc.responseBody))
			}))
			defer server.Close()

			adapter := adapters.NewMscAdapter()
			creds := domain.DecryptedCredentials{
				APIKey: "test-key",
				ExtraOptions: map[string]interface{}{
					"jit_base_url": server.URL,
				},
			}

			_, err := adapter.GetJitEvents(context.Background(), creds, domain.EnvSandbox, domain.JitEventsRequest{})
			if err == nil {
				t.Fatalf("expected error for status %d, got nil", tc.statusCode)
			}

			integErr, ok := err.(*domain.IntegrationError)
			if !ok {
				t.Fatalf("expected *domain.IntegrationError, got: %T", err)
			}
			if integErr.ErrorCode != tc.expectedCode {
				t.Errorf("expected ErrorCode '%s', got '%s'", tc.expectedCode, integErr.ErrorCode)
			}
			if integErr.HTTPStatus != tc.statusCode {
				t.Errorf("expected HTTPStatus %d, got %d", tc.statusCode, integErr.HTTPStatus)
			}
		})
	}
}

// 9. Test Invalid JSON Handling
func TestMscAdapter_InvalidJSONHandling(t *testing.T) {
	server := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		w.Header().Set("Content-Type", "application/json")
		w.WriteHeader(http.StatusOK)
		_, _ = w.Write([]byte(`{ INVALID JSON PAYLOAD }`))
	}))
	defer server.Close()

	adapter := adapters.NewMscAdapter()
	creds := domain.DecryptedCredentials{
		APIKey: "test-key",
		ExtraOptions: map[string]interface{}{
			"jit_base_url": server.URL,
		},
	}

	_, err := adapter.GetJitEvents(context.Background(), creds, domain.EnvSandbox, domain.JitEventsRequest{})
	if err == nil {
		t.Fatal("expected error on invalid JSON, got nil")
	}

	integErr, ok := err.(*domain.IntegrationError)
	if !ok {
		t.Fatalf("expected *domain.IntegrationError, got: %T", err)
	}
	if integErr.ErrorCode != domain.ErrCodeInternal {
		t.Errorf("expected ErrCodeInternal, got '%s'", integErr.ErrorCode)
	}
}

// 10. Test Context Cancellation and Timeout
func TestMscAdapter_ContextCancellation(t *testing.T) {
	server := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		time.Sleep(100 * time.Millisecond)
		w.WriteHeader(http.StatusOK)
	}))
	defer server.Close()

	adapter := adapters.NewMscAdapter()
	creds := domain.DecryptedCredentials{
		APIKey: "test-key",
		ExtraOptions: map[string]interface{}{
			"jit_base_url": server.URL,
		},
	}

	ctx, cancel := context.WithTimeout(context.Background(), 20*time.Millisecond)
	defer cancel()

	_, err := adapter.GetJitEvents(ctx, creds, domain.EnvSandbox, domain.JitEventsRequest{})
	if err == nil {
		t.Fatal("expected error on context timeout, got nil")
	}
}

// Helper
func stringPtr(s string) *string {
	return &s
}
