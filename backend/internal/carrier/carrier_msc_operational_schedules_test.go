package carrier_test

import (
	"context"
	"encoding/json"
	"errors"
	"fmt"
	"net/http"
	"net/http/httptest"
	"strings"
	"testing"
	"time"

	"github.com/freel/backend/internal/carrier/adapters"
	"github.com/freel/backend/internal/carrier/domain"
	carrierRepo "github.com/freel/backend/internal/carrier/repository"
	carrierService "github.com/freel/backend/internal/carrier/service"
	carrierTransport "github.com/freel/backend/internal/carrier/transport"
	"github.com/freel/backend/internal/middleware"
	"github.com/go-chi/chi/v5"
	"github.com/stretchr/testify/assert"
	"github.com/stretchr/testify/require"
)

// =============================================================================
// Task 2: MSC DCSA Operational Vessel Schedule API (v1.0 / v3.0) Test Suite
// Verifies:
// 1. Query parameter validation & cursor exclusivity rule
// 2. Query string construction & header authentication
// 3. Strongly typed hierarchical response decoding & location polymorphism
// 4. Timestamps (timezone preservation, ACT/EST/PLN), delay reasons & OMIT status
// 5. Error handling (DCSA 400/500 schema, 401, 403, 404, 429)
// 6. In-memory caching with 15-min TTL & cursor cache bypass
// =============================================================================

func sampleOperationalCreds(serverURL string) domain.DecryptedCredentials {
	return domain.DecryptedCredentials{
		APIKey:  "test-msc-apim-subscription-key-12345",
		BaseURL: serverURL,
	}
}

// ─────────────────────────────────────────────────────────────────────────────
// 1. Request Validation Tests
// ─────────────────────────────────────────────────────────────────────────────

func TestOperationalVesselSchedulesRequest_Validation(t *testing.T) {
	t.Run("Valid request with IMO only", func(t *testing.T) {
		req := domain.OperationalVesselSchedulesRequest{
			VesselIMONumber: "9321483",
		}
		err := req.Validate()
		require.NoError(t, err)
		assert.Equal(t, 100, req.Limit, "Default limit must be 100")
	})

	t.Run("Valid request with vesselName only", func(t *testing.T) {
		req := domain.OperationalVesselSchedulesRequest{
			VesselName: "King of the Seas",
		}
		err := req.Validate()
		require.NoError(t, err)
		assert.Equal(t, 100, req.Limit)
	})

	t.Run("Valid request with all allowed filters", func(t *testing.T) {
		req := domain.OperationalVesselSchedulesRequest{
			VesselIMONumber:           "9321483",
			VesselName:                "King of the Seas",
			CarrierServiceCode:        "FE1",
			UniversalServiceReference: "SR12345A",
			StartDate:                 "2026-10-01",
			EndDate:                   "2026-10-31",
			Limit:                     50,
		}
		err := req.Validate()
		require.NoError(t, err)
		assert.Equal(t, 50, req.Limit)
	})

	t.Run("Fails when neither vesselName nor vesselIMONumber is provided", func(t *testing.T) {
		req := domain.OperationalVesselSchedulesRequest{
			CarrierServiceCode: "FE1",
		}
		err := req.Validate()
		require.Error(t, err)
		assert.Contains(t, err.Error(), "at least one of vesselName or vesselIMONumber must be provided")
	})

	t.Run("Fails when vesselIMONumber is not exactly 7 digits", func(t *testing.T) {
		invalidIMOs := []string{"123456", "12345678", "IMO9321483", "ABC1234", "932 148"}
		for _, imo := range invalidIMOs {
			req := domain.OperationalVesselSchedulesRequest{
				VesselIMONumber: imo,
			}
			err := req.Validate()
			require.Error(t, err, "IMO '%s' should fail validation", imo)
			assert.Contains(t, err.Error(), "must be exactly 7 digits")
		}
	})

	t.Run("Fails when vesselName exceeds 35 characters", func(t *testing.T) {
		req := domain.OperationalVesselSchedulesRequest{
			VesselName: strings.Repeat("A", 36),
		}
		err := req.Validate()
		require.Error(t, err)
		assert.Contains(t, err.Error(), "exceeds maximum allowed length of 35")
	})

	t.Run("Fails when carrierServiceCode exceeds 11 characters", func(t *testing.T) {
		req := domain.OperationalVesselSchedulesRequest{
			VesselIMONumber:    "9321483",
			CarrierServiceCode: strings.Repeat("X", 12),
		}
		err := req.Validate()
		require.Error(t, err)
		assert.Contains(t, err.Error(), "exceeds maximum allowed length of 11")
	})

	t.Run("Fails when universalServiceReference is invalid", func(t *testing.T) {
		invalidUSRs := []string{"SR1234A", "SR123456A", "sr12345A", "USR12345A", "SR12345"}
		for _, usr := range invalidUSRs {
			req := domain.OperationalVesselSchedulesRequest{
				VesselIMONumber:           "9321483",
				UniversalServiceReference: usr,
			}
			err := req.Validate()
			require.Error(t, err, "USR '%s' should fail validation", usr)
			assert.Contains(t, err.Error(), "universalServiceReference")
		}
	})

	t.Run("Fails when date format is invalid", func(t *testing.T) {
		req := domain.OperationalVesselSchedulesRequest{
			VesselIMONumber: "9321483",
			StartDate:       "2026/10/01",
		}
		err := req.Validate()
		require.Error(t, err)
		assert.Contains(t, err.Error(), "startDate")

		req2 := domain.OperationalVesselSchedulesRequest{
			VesselIMONumber: "9321483",
			EndDate:         "01-10-2026",
		}
		err2 := req2.Validate()
		require.Error(t, err2)
		assert.Contains(t, err2.Error(), "endDate")
	})

	t.Run("Fails when startDate is after endDate", func(t *testing.T) {
		req := domain.OperationalVesselSchedulesRequest{
			VesselIMONumber: "9321483",
			StartDate:       "2026-11-15",
			EndDate:         "2026-11-01",
		}
		err := req.Validate()
		require.Error(t, err)
		assert.Contains(t, err.Error(), "startDate '2026-11-15' cannot be after endDate '2026-11-01'")
	})

	t.Run("Fails when limit is negative", func(t *testing.T) {
		req := domain.OperationalVesselSchedulesRequest{
			VesselIMONumber: "9321483",
			Limit:           -5,
		}
		err := req.Validate()
		require.Error(t, err)
		assert.Contains(t, err.Error(), "limit '-5' must be greater than or equal to 0")
	})

	t.Run("Valid cursor-only request succeeds", func(t *testing.T) {
		req := domain.OperationalVesselSchedulesRequest{
			Cursor: "fE9mZnNldHw9MTAmbGltaXQ9MTA",
		}
		err := req.Validate()
		require.NoError(t, err)
	})

	t.Run("Fails when cursor exceeds 1024 characters", func(t *testing.T) {
		req := domain.OperationalVesselSchedulesRequest{
			Cursor: strings.Repeat("A", 1025),
		}
		err := req.Validate()
		require.Error(t, err)
		assert.Contains(t, err.Error(), "exceeds maximum allowed length of 1024")
	})

	t.Run("CRITICAL: Fails when cursor is combined with other parameters", func(t *testing.T) {
		cases := []struct {
			name string
			req  domain.OperationalVesselSchedulesRequest
		}{
			{
				name: "Cursor combined with vesselIMONumber",
				req: domain.OperationalVesselSchedulesRequest{
					Cursor:          "fE9mZnNldHw9MTAmbGltaXQ9MTA",
					VesselIMONumber: "9321483",
				},
			},
			{
				name: "Cursor combined with vesselName",
				req: domain.OperationalVesselSchedulesRequest{
					Cursor:     "fE9mZnNldHw9MTAmbGltaXQ9MTA",
					VesselName: "King of the Seas",
				},
			},
			{
				name: "Cursor combined with limit",
				req: domain.OperationalVesselSchedulesRequest{
					Cursor: "fE9mZnNldHw9MTAmbGltaXQ9MTA",
					Limit:  100,
				},
			},
			{
				name: "Cursor combined with startDate",
				req: domain.OperationalVesselSchedulesRequest{
					Cursor:    "fE9mZnNldHw9MTAmbGltaXQ9MTA",
					StartDate: "2026-10-01",
				},
			},
		}

		for _, tc := range cases {
			t.Run(tc.name, func(t *testing.T) {
				err := tc.req.Validate()
				require.Error(t, err)
				assert.Contains(t, err.Error(), "cursor must not be combined with other parameters")
			})
		}
	})
}

// ─────────────────────────────────────────────────────────────────────────────
// 2. Query Construction & Header Authentication Tests
// ─────────────────────────────────────────────────────────────────────────────

func TestMscAdapter_GetOperationalVesselSchedules_QueryConstruction(t *testing.T) {
	adapter := adapters.NewMscAdapter()

	t.Run("Constructs initial request query with header authentication", func(t *testing.T) {
		var receivedReq *http.Request
		server := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
			receivedReq = r
			w.Header().Set("Content-Type", "application/json")
			w.Header().Set("Next-Page", "cursor-token-page-2")
			w.WriteHeader(http.StatusOK)
			_, _ = w.Write([]byte(`[]`))
		}))
		defer server.Close()

		req := domain.OperationalVesselSchedulesRequest{
			VesselIMONumber:           "9321483",
			VesselName:                "King of the Seas",
			CarrierServiceCode:        "FE1",
			UniversalServiceReference: "SR12345A",
			StartDate:                 "2026-10-01",
			EndDate:                   "2026-10-31",
			Limit:                     50,
		}

		creds := sampleOperationalCreds(server.URL)
		res, err := adapter.GetOperationalVesselSchedules(context.Background(), creds, domain.EnvProduction, req)
		require.NoError(t, err)
		require.NotNil(t, res)
		assert.Equal(t, "cursor-token-page-2", res.NextPageCursor)
		assert.True(t, res.HasMore)

		require.NotNil(t, receivedReq)
		assert.Equal(t, http.MethodGet, receivedReq.Method)
		assert.Equal(t, "/service-schedules", receivedReq.URL.Path)

		// Header authentication verified
		assert.Equal(t, "test-msc-apim-subscription-key-12345", receivedReq.Header.Get("Ocp-Apim-Subscription-Key"))
		assert.Equal(t, "application/json", receivedReq.Header.Get("Accept"))

		// Query params verified
		q := receivedReq.URL.Query()
		assert.Equal(t, "9321483", q.Get("vesselIMONumber"))
		assert.Equal(t, "King of the Seas", q.Get("vesselName"))
		assert.Equal(t, "FE1", q.Get("carrierServiceCode"))
		assert.Equal(t, "SR12345A", q.Get("universalServiceReference"))
		assert.Equal(t, "2026-10-01", q.Get("startDate"))
		assert.Equal(t, "2026-10-31", q.Get("endDate"))
		assert.Equal(t, "50", q.Get("limit"))
		assert.Empty(t, q.Get("cursor"))
	})

	t.Run("CRITICAL: Cursor request sends ONLY cursor parameter", func(t *testing.T) {
		var receivedReq *http.Request
		server := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
			receivedReq = r
			w.Header().Set("Content-Type", "application/json")
			w.WriteHeader(http.StatusOK)
			_, _ = w.Write([]byte(`[]`))
		}))
		defer server.Close()

		req := domain.OperationalVesselSchedulesRequest{
			Cursor: "fE9mZnNldHw9MTAmbGltaXQ9MTA",
		}

		creds := sampleOperationalCreds(server.URL)
		res, err := adapter.GetOperationalVesselSchedules(context.Background(), creds, domain.EnvProduction, req)
		require.NoError(t, err)
		require.NotNil(t, res)

		require.NotNil(t, receivedReq)
		q := receivedReq.URL.Query()
		assert.Equal(t, "fE9mZnNldHw9MTAmbGltaXQ9MTA", q.Get("cursor"))
		assert.Len(t, q, 1, "Query string MUST contain ONLY the cursor parameter")
		assert.Empty(t, q.Get("vesselIMONumber"))
		assert.Empty(t, q.Get("limit"))
	})
}

// ─────────────────────────────────────────────────────────────────────────────
// 3. Response Hierarchy & Polymorphic Location Decoding Tests
// ─────────────────────────────────────────────────────────────────────────────

func TestMscAdapter_GetOperationalVesselSchedules_ResponseDecoding(t *testing.T) {
	adapter := adapters.NewMscAdapter()

	fixtureJSON := `[
		{
			"carrierServiceName": "Great Lion Service",
			"carrierServiceCode": "FE1",
			"universalServiceReference": "SR12345A",
			"vesselSchedules": [
				{
					"vesselOperatorSMDGLinerCode": "MSCU",
					"vesselIMONumber": "9321483",
					"mmsiNumber": "278111222",
					"vesselName": "King of the Seas",
					"vesselCallSign": "NCVV",
					"isDummyVessel": false,
					"transportCalls": [
						{
							"portVisitReference": "NLAMS1234589",
							"transportCallReference": "SR11111X-9321483-2107W-NLAMS-ACT-1-1",
							"carrierImportVoyageNumber": "2103N",
							"carrierExportVoyageNumber": "2103S",
							"universalImportVoyageReference": "2103N",
							"universalExportVoyageReference": "2103N",
							"location": {
								"locationName": "Port of Amsterdam",
								"locationType": "UNLO",
								"UNLocationCode": "NLAMS"
							},
							"statusCodes": [
								"OMIT"
							],
							"timestamps": [
								{
									"eventTypeCode": "ARRI",
									"eventClassifierCode": "ACT",
									"eventDateTime": "2025-03-01T10:15:30.0000000+00:00",
									"delayReasonCodes": [
										"WEA"
									],
									"changeRemark": "Bad weather"
								},
								{
									"eventTypeCode": "DEPA",
									"eventClassifierCode": "EST",
									"eventDateTime": "2025-03-02T18:00:00+02:00"
								}
							]
						},
						{
							"portVisitReference": "NLRTM9988776",
							"transportCallReference": "SR11111X-9321483-2107W-NLRTM-FACS-1-2",
							"carrierImportVoyageNumber": "2103N",
							"location": {
								"locationName": "Rotterdam World Gateway",
								"locationType": "FACS",
								"UNLocationCode": "NLRTM",
								"facilitySMDGCode": "RWG"
							},
							"statusCodes": [],
							"timestamps": [
								{
									"eventTypeCode": "BERTH",
									"eventClassifierCode": "PLN",
									"eventDateTime": "2025-03-04T08:00:00Z"
								}
							]
						}
					]
				},
				{
					"vesselOperatorSMDGLinerCode": "MSCU",
					"isDummyVessel": true,
					"transportCalls": []
				}
			]
		}
	]`

	server := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		w.Header().Set("Content-Type", "application/json")
		w.Header().Set("Cursor", "token-page-3")
		w.WriteHeader(http.StatusOK)
		_, _ = w.Write([]byte(fixtureJSON))
	}))
	defer server.Close()

	req := domain.OperationalVesselSchedulesRequest{
		VesselIMONumber: "9321483",
	}

	creds := sampleOperationalCreds(server.URL)
	res, err := adapter.GetOperationalVesselSchedules(context.Background(), creds, domain.EnvProduction, req)
	require.NoError(t, err)
	require.NotNil(t, res)

	assert.Equal(t, "MSC", res.CarrierCode)
	assert.Equal(t, "MSCU", res.CarrierSCAC)
	assert.Equal(t, 1, res.TotalSchedules)
	assert.Equal(t, "token-page-3", res.NextPageCursor)
	assert.True(t, res.HasMore)

	// Level 1: ServiceSchedule
	svc := res.Schedules[0]
	assert.Equal(t, "Great Lion Service", svc.CarrierServiceName)
	assert.Equal(t, "FE1", svc.CarrierServiceCode)
	require.NotNil(t, svc.UniversalServiceReference)
	assert.Equal(t, "SR12345A", *svc.UniversalServiceReference)
	require.Len(t, svc.VesselSchedules, 2)

	// Level 2: VesselSchedule 1 (Physical vessel)
	vsl1 := svc.VesselSchedules[0]
	assert.Equal(t, "MSCU", vsl1.VesselOperatorSMDGLinerCode)
	require.NotNil(t, vsl1.VesselIMONumber)
	assert.Equal(t, "9321483", *vsl1.VesselIMONumber)
	require.NotNil(t, vsl1.MMSINumber)
	assert.Equal(t, "278111222", *vsl1.MMSINumber)
	require.NotNil(t, vsl1.VesselName)
	assert.Equal(t, "King of the Seas", *vsl1.VesselName)
	require.NotNil(t, vsl1.VesselCallSign)
	assert.Equal(t, "NCVV", *vsl1.VesselCallSign)
	assert.False(t, vsl1.IsDummyVessel)
	require.Len(t, vsl1.TransportCalls, 2)

	// Level 2: VesselSchedule 2 (Dummy vessel)
	vsl2 := svc.VesselSchedules[1]
	assert.True(t, vsl2.IsDummyVessel)
	assert.Nil(t, vsl2.VesselIMONumber)
	assert.Empty(t, vsl2.TransportCalls)

	// Level 3: TransportCall 1 (UNLocation + OMIT status + Delay reasons)
	tc1 := vsl1.TransportCalls[0]
	require.NotNil(t, tc1.PortVisitReference)
	assert.Equal(t, "NLAMS1234589", *tc1.PortVisitReference)
	assert.Equal(t, "SR11111X-9321483-2107W-NLAMS-ACT-1-1", tc1.TransportCallReference)
	assert.Equal(t, "2103N", tc1.CarrierImportVoyageNumber)
	require.NotNil(t, tc1.CarrierExportVoyageNumber)
	assert.Equal(t, "2103S", *tc1.CarrierExportVoyageNumber)
	assert.Equal(t, []string{"OMIT"}, tc1.StatusCodes, "Must preserve OMIT status code")

	// Location Polymorphism: UNLocation
	require.NotNil(t, tc1.Location)
	assert.Equal(t, "UNLO", tc1.Location.LocationType)
	assert.Equal(t, "NLAMS", tc1.Location.UNLocationCode)
	require.NotNil(t, tc1.Location.LocationName)
	assert.Equal(t, "Port of Amsterdam", *tc1.Location.LocationName)
	assert.True(t, tc1.Location.IsUNLocation())
	assert.False(t, tc1.Location.IsFacility())
	assert.Nil(t, tc1.Location.FacilitySMDGCode)

	// Timestamps: Multiple timestamps, actual vs estimated, delay remarks & timezone
	require.Len(t, tc1.Timestamps, 2)
	ts1 := tc1.Timestamps[0]
	assert.Equal(t, "ARRI", ts1.EventTypeCode)
	assert.Equal(t, "ACT", ts1.EventClassifierCode)
	assert.Equal(t, "2025-03-01T10:15:30.0000000+00:00", ts1.EventDateTime)
	assert.Equal(t, []string{"WEA"}, ts1.DelayReasonCodes)
	require.NotNil(t, ts1.ChangeRemark)
	assert.Equal(t, "Bad weather", *ts1.ChangeRemark)
	assert.Equal(t, 2025, ts1.ParsedDateTime.Year())
	assert.Equal(t, time.Month(3), ts1.ParsedDateTime.Month())

	ts2 := tc1.Timestamps[1]
	assert.Equal(t, "DEPA", ts2.EventTypeCode)
	assert.Equal(t, "EST", ts2.EventClassifierCode)
	assert.Equal(t, "2025-03-02T18:00:00+02:00", ts2.EventDateTime)
	_, offset := ts2.ParsedDateTime.Zone()
	assert.Equal(t, 2*3600, offset, "Timezone offset (+02:00) must be preserved")

	// Level 3: TransportCall 2 (FacilitySmdgLocation)
	tc2 := vsl1.TransportCalls[1]
	assert.Equal(t, "SR11111X-9321483-2107W-NLRTM-FACS-1-2", tc2.TransportCallReference)
	require.NotNil(t, tc2.Location)
	assert.Equal(t, "FACS", tc2.Location.LocationType)
	assert.Equal(t, "NLRTM", tc2.Location.UNLocationCode)
	require.NotNil(t, tc2.Location.FacilitySMDGCode)
	assert.Equal(t, "RWG", *tc2.Location.FacilitySMDGCode)
	assert.True(t, tc2.Location.IsFacility())
	assert.False(t, tc2.Location.IsUNLocation())
}

// ─────────────────────────────────────────────────────────────────────────────
// 4. Error Handling Tests (400, 500 DCSA schemas, 401, 403, 404, 429)
// ─────────────────────────────────────────────────────────────────────────────

func TestMscAdapter_GetOperationalVesselSchedules_ErrorHandling(t *testing.T) {
	adapter := adapters.NewMscAdapter()

	t.Run("HTTP 400 Bad Request with DCSA Error schema", func(t *testing.T) {
		dcsaErrorJSON := `{
			"httpMethod": "GET",
			"requestUri": "https://dcsa.org/ovs/v3/service-schedules?vesselIMONumber=INVALID",
			"statusCode": 400,
			"statusCodeText": "Bad Request",
			"statusCodeMessage": "The supplied data could not be accepted",
			"providerCorrelationReference": "4426d965-0dd8-4005-8c63-dc68b01c4962",
			"errorDateTime": "2026-10-31T12:00:00.000Z",
			"errors": [
				{
					"errorCode": 7003,
					"property": "vesselIMONumber",
					"value": "INVALID",
					"errorCodeText": "invalidFormat",
					"errorCodeMessage": "VesselIMONumber must be a 7-digit number."
				}
			]
		}`

		server := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
			w.Header().Set("Content-Type", "application/json")
			w.WriteHeader(http.StatusBadRequest)
			_, _ = w.Write([]byte(dcsaErrorJSON))
		}))
		defer server.Close()

		req := domain.OperationalVesselSchedulesRequest{
			VesselIMONumber: "9321483",
		}
		creds := sampleOperationalCreds(server.URL)
		res, err := adapter.GetOperationalVesselSchedules(context.Background(), creds, domain.EnvProduction, req)
		require.Error(t, err)
		assert.Nil(t, res)

		var intErr *domain.IntegrationError
		require.True(t, errors.As(err, &intErr))
		assert.Equal(t, http.StatusBadRequest, intErr.HTTPStatus)
		assert.Equal(t, domain.ErrCodeInvalidRequest, intErr.ErrorCode)
		assert.Contains(t, intErr.UserMessage, "VesselIMONumber must be a 7-digit number")
		assert.Contains(t, intErr.UserMessage, "Correlation: 4426d965-0dd8-4005-8c63-dc68b01c4962")
		assert.False(t, intErr.Retryable)
	})

	t.Run("HTTP 500 Internal Server Error with DCSA Error schema", func(t *testing.T) {
		dcsa500JSON := `{
			"httpMethod": "GET",
			"requestUri": "https://dcsa.org/ovs/v3/service-schedules",
			"statusCode": 500,
			"statusCodeText": "Internal Server Error",
			"statusCodeMessage": "Cannot process request.",
			"providerCorrelationReference": "corr-uuid-500",
			"errorDateTime": "2026-10-31T12:00:00.000Z",
			"errors": []
		}`

		server := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
			w.Header().Set("Content-Type", "application/json")
			w.WriteHeader(http.StatusInternalServerError)
			_, _ = w.Write([]byte(dcsa500JSON))
		}))
		defer server.Close()

		req := domain.OperationalVesselSchedulesRequest{
			VesselIMONumber: "9321483",
		}
		creds := sampleOperationalCreds(server.URL)
		res, err := adapter.GetOperationalVesselSchedules(context.Background(), creds, domain.EnvProduction, req)
		require.Error(t, err)
		assert.Nil(t, res)

		var intErr *domain.IntegrationError
		require.True(t, errors.As(err, &intErr))
		assert.Equal(t, http.StatusInternalServerError, intErr.HTTPStatus)
		assert.True(t, intErr.Retryable, "Server 500 errors on GET must be retryable")
		assert.Contains(t, intErr.UserMessage, "Cannot process request")
		assert.Contains(t, intErr.UserMessage, "Correlation: corr-uuid-500")
	})

	t.Run("HTTP 401 Unauthorized", func(t *testing.T) {
		server := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
			w.WriteHeader(http.StatusUnauthorized)
			_, _ = w.Write([]byte(`{"message": "Invalid subscription key"}`))
		}))
		defer server.Close()

		req := domain.OperationalVesselSchedulesRequest{
			VesselIMONumber: "9321483",
		}
		creds := sampleOperationalCreds(server.URL)
		res, err := adapter.GetOperationalVesselSchedules(context.Background(), creds, domain.EnvProduction, req)
		require.Error(t, err)
		assert.Nil(t, res)

		var intErr *domain.IntegrationError
		require.True(t, errors.As(err, &intErr))
		assert.Equal(t, http.StatusUnauthorized, intErr.HTTPStatus)
		assert.Equal(t, domain.ErrCodeAuthFailed, intErr.ErrorCode)
		assert.False(t, intErr.Retryable)
	})

	t.Run("HTTP 403 Forbidden", func(t *testing.T) {
		server := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
			w.WriteHeader(http.StatusForbidden)
			_, _ = w.Write([]byte(`{"message": "Access denied"}`))
		}))
		defer server.Close()

		req := domain.OperationalVesselSchedulesRequest{
			VesselIMONumber: "9321483",
		}
		creds := sampleOperationalCreds(server.URL)
		res, err := adapter.GetOperationalVesselSchedules(context.Background(), creds, domain.EnvProduction, req)
		require.Error(t, err)
		assert.Nil(t, res)

		var intErr *domain.IntegrationError
		require.True(t, errors.As(err, &intErr))
		assert.Equal(t, http.StatusForbidden, intErr.HTTPStatus)
		assert.Equal(t, domain.ErrCodeForbidden, intErr.ErrorCode)
		assert.False(t, intErr.Retryable)
	})

	t.Run("HTTP 404 Not Found", func(t *testing.T) {
		server := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
			w.WriteHeader(http.StatusNotFound)
			_, _ = w.Write([]byte(`{"message": "Not found"}`))
		}))
		defer server.Close()

		req := domain.OperationalVesselSchedulesRequest{
			VesselIMONumber: "9321483",
		}
		creds := sampleOperationalCreds(server.URL)
		res, err := adapter.GetOperationalVesselSchedules(context.Background(), creds, domain.EnvProduction, req)
		require.Error(t, err)
		assert.Nil(t, res)

		var intErr *domain.IntegrationError
		require.True(t, errors.As(err, &intErr))
		assert.Equal(t, http.StatusNotFound, intErr.HTTPStatus)
		assert.Equal(t, domain.ErrCodeNotFound, intErr.ErrorCode)
		assert.False(t, intErr.Retryable)
	})

	t.Run("HTTP 429 Rate Limited", func(t *testing.T) {
		server := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
			w.WriteHeader(http.StatusTooManyRequests)
			_, _ = w.Write([]byte(`Rate limit exceeded`))
		}))
		defer server.Close()

		req := domain.OperationalVesselSchedulesRequest{
			VesselIMONumber: "9321483",
		}
		creds := sampleOperationalCreds(server.URL)
		res, err := adapter.GetOperationalVesselSchedules(context.Background(), creds, domain.EnvProduction, req)
		require.Error(t, err)
		assert.Nil(t, res)

		var intErr *domain.IntegrationError
		require.True(t, errors.As(err, &intErr))
		assert.Equal(t, http.StatusTooManyRequests, intErr.HTTPStatus)
		assert.Equal(t, domain.ErrCodeRateLimited, intErr.ErrorCode)
		assert.True(t, intErr.Retryable)
	})

	t.Run("Missing credentials returns error without network call", func(t *testing.T) {
		req := domain.OperationalVesselSchedulesRequest{
			VesselIMONumber: "9321483",
		}
		emptyCreds := domain.DecryptedCredentials{}
		res, err := adapter.GetOperationalVesselSchedules(context.Background(), emptyCreds, domain.EnvProduction, req)
		require.Error(t, err)
		assert.Nil(t, res)
		assert.Contains(t, err.Error(), "Missing MSC Subscription Key")
	})
}

// ─────────────────────────────────────────────────────────────────────────────
// 5. In-Memory Caching & Exclusivity Tests
// ─────────────────────────────────────────────────────────────────────────────

func TestScheduleCache_OperationalVesselSchedules(t *testing.T) {
	c := carrierService.NewScheduleCache(true)

	t.Run("Deterministic cache key generation", func(t *testing.T) {
		req1 := domain.OperationalVesselSchedulesRequest{
			VesselIMONumber: "9321483",
			VesselName:      "King of the Seas",
			Limit:           100,
		}
		req2 := domain.OperationalVesselSchedulesRequest{
			VesselIMONumber: " 9321483 ",
			VesselName:      "KING OF THE SEAS",
			Limit:           100,
		}
		k1 := c.BuildOperationalVesselKey("MSCU", req1)
		k2 := c.BuildOperationalVesselKey("mscu", req2)
		assert.NotEmpty(t, k1)
		assert.Equal(t, k1, k2, "Keys must match regardless of casing or whitespace")
	})

	t.Run("CRITICAL: Cursor requests return empty key to bypass cache", func(t *testing.T) {
		req := domain.OperationalVesselSchedulesRequest{
			Cursor: "fE9mZnNldHw9MTAmbGltaXQ9MTA",
		}
		key := c.BuildOperationalVesselKey("MSCU", req)
		assert.Empty(t, key, "Cursor request must strictly bypass cache by returning an empty key")
	})

	t.Run("Cache Get/Set with TTL", func(t *testing.T) {
		key := "ovs:MSCU:9321483"
		sampleResult := &domain.OperationalVesselSchedulesResult{
			CarrierCode:    "MSC",
			CarrierSCAC:    "MSCU",
			TotalSchedules: 1,
			Schedules: []domain.OperationalServiceScheduleResponse{
				{
					CarrierServiceName: "Great Lion Service",
					CarrierServiceCode: "FE1",
				},
			},
		}

		c.SetOperationalVesselSchedules(key, sampleResult, 50*time.Millisecond)
		cached, hit := c.GetOperationalVesselSchedules(key)
		require.True(t, hit)
		require.NotNil(t, cached)
		assert.Equal(t, "Great Lion Service", cached.Schedules[0].CarrierServiceName)

		// Wait for expiration
		time.Sleep(60 * time.Millisecond)
		expired, hit2 := c.GetOperationalVesselSchedules(key)
		assert.False(t, hit2)
		assert.Nil(t, expired)
	})
}

// ─────────────────────────────────────────────────────────────────────────────
// 6. HTTP Transport Handlers & Route Integration Tests
// ─────────────────────────────────────────────────────────────────────────────

func TestMSCOperationalVesselSchedules_HTTPHandlers_RoutesAndSecurity(t *testing.T) {
	db, encKey := setupSecurityTestDB(t)
	defer db.Close()

	orgID := int64(99955)
	cleanup := ensureTestOrg(t, db, orgID)
	defer cleanup()

	repo := carrierRepo.NewCarrierRepository(db)
	svc := carrierService.NewCarrierService(repo, encKey)

	// Mock MSC Gateway for operational schedules
	mscMockServer := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		w.Header().Set("Content-Type", "application/json")
		if r.URL.Path == "/service-schedules" {
			q := r.URL.Query()
			if q.Get("cursor") != "" {
				// Page 2 cursor response
				_, _ = w.Write([]byte(`[{"carrierServiceName": "Lion Loop 2", "carrierServiceCode": "LL2"}]`))
				return
			}
			// Initial search response
			_, _ = w.Write([]byte(`[{"carrierServiceName": "Great Lion Service", "carrierServiceCode": "FE1", "vesselSchedules": [{"vesselOperatorSMDGLinerCode": "MSCU", "vesselIMONumber": "9321483", "isDummyVessel": false}]}]`))
			return
		}
		w.WriteHeader(http.StatusNotFound)
	}))
	defer mscMockServer.Close()

	// Connect MSC carrier integration with CapOperationalVesselSchedules
	connectReq := domain.ConnectCarrierRequest{
		CarrierSCAC: "MSCU",
		Environment: "PRODUCTION",
		Credentials: map[string]interface{}{
			"api_key":  "test-msc-api-key",
			"base_url": mscMockServer.URL,
		},
		Capabilities: []string{"TRACKING", "BOOKING", "COMMERCIAL_SCHEDULES", "OPERATIONAL_VESSEL_SCHEDULES"},
	}
	intView, err := svc.ConnectCarrier(context.Background(), orgID, 1, connectReq)
	require.NoError(t, err)
	require.NotNil(t, intView)

	handler := carrierTransport.NewCarrierHandler(svc)

	router := chi.NewRouter()
	router.Use(func(next http.Handler) http.Handler {
		return http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
			if r.Header.Get("X-Test-No-Auth") == "true" {
				next.ServeHTTP(w, r)
				return
			}
			ctx := context.WithValue(r.Context(), middleware.UserContextKey, middleware.UserContext{
				UserID: 1,
				OrgID:  orgID,
				Role:   "ADMIN",
			})
			next.ServeHTTP(w, r.WithContext(ctx))
		})
	})

	// Register all logical routes and aliases
	router.Route("/api/carriers", func(r chi.Router) {
		r.Get("/{carrier}/operational-vessel-schedules", handler.HandleGetOperationalVesselSchedulesByCarrier)
		r.Get("/{carrier}/operational-schedules", handler.HandleGetOperationalVesselSchedulesByCarrier)
	})
	router.Route("/api/v1", func(r chi.Router) {
		r.Get("/carriers/{carrier}/operational-vessel-schedules", handler.HandleGetOperationalVesselSchedulesByCarrier)
		r.Get("/carriers/{carrier}/operational-schedules", handler.HandleGetOperationalVesselSchedulesByCarrier)
		r.Get("/carrier-integrations/{id}/operational-vessel-schedules", handler.HandleGetOperationalVesselSchedules)
		r.Get("/carrier-integrations/{id}/operational-schedules", handler.HandleGetOperationalVesselSchedules)
	})
	router.Get("/carrier-integrations/{id}/operational-schedules", handler.HandleGetOperationalVesselSchedules)
	router.Get("/carriers/{carrier}/operational-schedules", handler.HandleGetOperationalVesselSchedulesByCarrier)

	t.Run("GET /api/carriers/msc/operational-vessel-schedules with valid IMO returns 200", func(t *testing.T) {
		req := httptest.NewRequest(http.MethodGet, "/api/carriers/msc/operational-vessel-schedules?vesselIMONumber=9321483", nil)
		rec := httptest.NewRecorder()
		router.ServeHTTP(rec, req)

		assert.Equal(t, http.StatusOK, rec.Code)
		var resp struct {
			Success bool                                    `json:"success"`
			Data    domain.OperationalVesselSchedulesResult `json:"data"`
		}
		err := json.Unmarshal(rec.Body.Bytes(), &resp)
		require.NoError(t, err)
		assert.True(t, resp.Success)
		assert.Len(t, resp.Data.Schedules, 1)
		assert.Equal(t, "Great Lion Service", resp.Data.Schedules[0].CarrierServiceName)
	})

	t.Run("GET /api/carriers/msc/operational-vessel-schedules with vesselName returns 200", func(t *testing.T) {
		req := httptest.NewRequest(http.MethodGet, "/api/carriers/msc/operational-vessel-schedules?vesselName=Great%20Lion", nil)
		rec := httptest.NewRecorder()
		router.ServeHTTP(rec, req)

		assert.Equal(t, http.StatusOK, rec.Code)
		var resp struct {
			Success bool                                    `json:"success"`
			Data    domain.OperationalVesselSchedulesResult `json:"data"`
		}
		err := json.Unmarshal(rec.Body.Bytes(), &resp)
		require.NoError(t, err)
		assert.True(t, resp.Success)
	})

	t.Run("GET /api/carriers/msc/operational-vessel-schedules with all search filters returns 200", func(t *testing.T) {
		req := httptest.NewRequest(http.MethodGet, "/api/carriers/msc/operational-vessel-schedules?vesselIMONumber=9321483&carrierServiceCode=FE1&universalServiceReference=SR12345A&startDate=2026-10-01&endDate=2026-10-31&limit=50", nil)
		rec := httptest.NewRecorder()
		router.ServeHTTP(rec, req)

		assert.Equal(t, http.StatusOK, rec.Code)
		var resp struct {
			Success bool                                    `json:"success"`
			Data    domain.OperationalVesselSchedulesResult `json:"data"`
		}
		err := json.Unmarshal(rec.Body.Bytes(), &resp)
		require.NoError(t, err)
		assert.True(t, resp.Success)
	})

	t.Run("GET /api/v1/carrier-integrations/{id}/operational-vessel-schedules returns 200", func(t *testing.T) {
		req := httptest.NewRequest(http.MethodGet, fmt.Sprintf("/api/v1/carrier-integrations/%d/operational-vessel-schedules?vesselIMONumber=9321483", intView.ID), nil)
		rec := httptest.NewRecorder()
		router.ServeHTTP(rec, req)

		assert.Equal(t, http.StatusOK, rec.Code)
		var resp struct {
			Success bool                                    `json:"success"`
			Data    domain.OperationalVesselSchedulesResult `json:"data"`
		}
		err := json.Unmarshal(rec.Body.Bytes(), &resp)
		require.NoError(t, err)
		assert.True(t, resp.Success)
	})

	t.Run("GET /api/v1/carriers/msc/operational-vessel-schedules returns 200", func(t *testing.T) {
		req := httptest.NewRequest(http.MethodGet, "/api/v1/carriers/msc/operational-vessel-schedules?vesselIMONumber=9321483", nil)
		rec := httptest.NewRecorder()
		router.ServeHTTP(rec, req)

		assert.Equal(t, http.StatusOK, rec.Code)
	})

	t.Run("Fails 400 when both vesselIMONumber and vesselName are missing", func(t *testing.T) {
		req := httptest.NewRequest(http.MethodGet, "/api/carriers/msc/operational-vessel-schedules?carrierServiceCode=FE1", nil)
		rec := httptest.NewRecorder()
		router.ServeHTTP(rec, req)

		assert.Equal(t, http.StatusBadRequest, rec.Code)
		assert.Contains(t, rec.Body.String(), "at least one of vesselName or vesselIMONumber must be provided")
	})

	t.Run("Fails 400 with invalid IMO format", func(t *testing.T) {
		req := httptest.NewRequest(http.MethodGet, "/api/carriers/msc/operational-vessel-schedules?vesselIMONumber=93214", nil)
		rec := httptest.NewRecorder()
		router.ServeHTTP(rec, req)

		assert.Equal(t, http.StatusBadRequest, rec.Code)
		assert.Contains(t, rec.Body.String(), "must be exactly 7 digits")
	})

	t.Run("Fails 400 with vesselName exceeding 35 characters", func(t *testing.T) {
		req := httptest.NewRequest(http.MethodGet, "/api/carriers/msc/operational-vessel-schedules?vesselName=ThisIsAnExtremelyLongVesselNameExceedingThirtyFiveCharactersLength", nil)
		rec := httptest.NewRecorder()
		router.ServeHTTP(rec, req)

		assert.Equal(t, http.StatusBadRequest, rec.Code)
		assert.Contains(t, rec.Body.String(), "exceeds maximum allowed length of 35")
	})

	t.Run("Fails 400 with invalid universalServiceReference format", func(t *testing.T) {
		req := httptest.NewRequest(http.MethodGet, "/api/carriers/msc/operational-vessel-schedules?vesselIMONumber=9321483&universalServiceReference=INVALID_REF", nil)
		rec := httptest.NewRecorder()
		router.ServeHTTP(rec, req)

		assert.Equal(t, http.StatusBadRequest, rec.Code)
		assert.Contains(t, rec.Body.String(), "must match pattern ^SR")
	})

	t.Run("Fails 400 when startDate is after endDate", func(t *testing.T) {
		req := httptest.NewRequest(http.MethodGet, "/api/carriers/msc/operational-vessel-schedules?vesselIMONumber=9321483&startDate=2026-11-01&endDate=2026-10-01", nil)
		rec := httptest.NewRecorder()
		router.ServeHTTP(rec, req)

		assert.Equal(t, http.StatusBadRequest, rec.Code)
		assert.Contains(t, rec.Body.String(), "cannot be after endDate")
	})

	t.Run("Fails 400 when limit is negative", func(t *testing.T) {
		req := httptest.NewRequest(http.MethodGet, "/api/carriers/msc/operational-vessel-schedules?vesselIMONumber=9321483&limit=-5", nil)
		rec := httptest.NewRecorder()
		router.ServeHTTP(rec, req)

		assert.Equal(t, http.StatusBadRequest, rec.Code)
		assert.Contains(t, rec.Body.String(), "limit '-5' must be greater than or equal to 0")
	})

	t.Run("Fails 400 when limit is non-integer", func(t *testing.T) {
		req := httptest.NewRequest(http.MethodGet, "/api/carriers/msc/operational-vessel-schedules?vesselIMONumber=9321483&limit=abc", nil)
		rec := httptest.NewRecorder()
		router.ServeHTTP(rec, req)

		assert.Equal(t, http.StatusBadRequest, rec.Code)
		assert.Contains(t, rec.Body.String(), "limit must be an integer")
	})

	t.Run("Cursor-only request returns 200", func(t *testing.T) {
		req := httptest.NewRequest(http.MethodGet, "/api/carriers/msc/operational-vessel-schedules?cursor=page2-token", nil)
		rec := httptest.NewRecorder()
		router.ServeHTTP(rec, req)

		assert.Equal(t, http.StatusOK, rec.Code)
		var resp struct {
			Success bool                                    `json:"success"`
			Data    domain.OperationalVesselSchedulesResult `json:"data"`
		}
		err := json.Unmarshal(rec.Body.Bytes(), &resp)
		require.NoError(t, err)
		assert.True(t, resp.Success)
		assert.Equal(t, "Lion Loop 2", resp.Data.Schedules[0].CarrierServiceName)
	})

	t.Run("Fails 400 when cursor is mixed with search parameters", func(t *testing.T) {
		req := httptest.NewRequest(http.MethodGet, "/api/carriers/msc/operational-vessel-schedules?cursor=page2-token&vesselIMONumber=9321483", nil)
		rec := httptest.NewRecorder()
		router.ServeHTTP(rec, req)

		assert.Equal(t, http.StatusBadRequest, rec.Code)
		assert.Contains(t, rec.Body.String(), "cursor must not be combined with other parameters")
	})

	t.Run("Fails 400 when cursor is mixed with limit", func(t *testing.T) {
		req := httptest.NewRequest(http.MethodGet, "/api/carriers/msc/operational-vessel-schedules?cursor=page2-token&limit=100", nil)
		rec := httptest.NewRecorder()
		router.ServeHTTP(rec, req)

		assert.Equal(t, http.StatusBadRequest, rec.Code)
		assert.Contains(t, rec.Body.String(), "cursor must not be combined with other parameters")
	})

	t.Run("Fails 400 when cursor exceeds 1024 characters", func(t *testing.T) {
		oversizedCursor := strings.Repeat("A", 1025)
		req := httptest.NewRequest(http.MethodGet, fmt.Sprintf("/api/carriers/msc/operational-vessel-schedules?cursor=%s", oversizedCursor), nil)
		rec := httptest.NewRecorder()
		router.ServeHTTP(rec, req)

		assert.Equal(t, http.StatusBadRequest, rec.Code)
		assert.Contains(t, rec.Body.String(), "exceeds maximum allowed length of 1024")
	})

	t.Run("Tenant isolation: Other tenant cannot access integration", func(t *testing.T) {
		isolatedRouter := chi.NewRouter()
		isolatedRouter.Use(func(next http.Handler) http.Handler {
			return http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
				ctx := context.WithValue(r.Context(), middleware.UserContextKey, middleware.UserContext{
					UserID: 2,
					OrgID:  88888, // Different tenant
					Role:   "ADMIN",
				})
				next.ServeHTTP(w, r.WithContext(ctx))
			})
		})
		isolatedRouter.Get("/api/v1/carrier-integrations/{id}/operational-vessel-schedules", handler.HandleGetOperationalVesselSchedules)

		req := httptest.NewRequest(http.MethodGet, fmt.Sprintf("/api/v1/carrier-integrations/%d/operational-vessel-schedules?vesselIMONumber=9321483", intView.ID), nil)
		rec := httptest.NewRecorder()
		isolatedRouter.ServeHTTP(rec, req)

		assert.Equal(t, http.StatusNotFound, rec.Code)
	})

	t.Run("Security: Missing auth returns 401", func(t *testing.T) {
		req := httptest.NewRequest(http.MethodGet, "/api/carriers/msc/operational-vessel-schedules?vesselIMONumber=9321483", nil)
		req.Header.Set("X-Test-No-Auth", "true")
		rec := httptest.NewRecorder()
		router.ServeHTTP(rec, req)

		assert.Equal(t, http.StatusUnauthorized, rec.Code)
	})

	t.Run("Security: Credential exposure prevention in response", func(t *testing.T) {
		req := httptest.NewRequest(http.MethodGet, "/api/carriers/msc/operational-vessel-schedules?vesselIMONumber=9321483", nil)
		rec := httptest.NewRecorder()
		router.ServeHTTP(rec, req)

		assert.Equal(t, http.StatusOK, rec.Code)
		bodyStr := rec.Body.String()
		assert.NotContains(t, bodyStr, "test-msc-api-key")
		assert.NotContains(t, bodyStr, "subscription-key")
		assert.NotContains(t, bodyStr, "Bearer")
	})

	t.Run("Request with non-existent integration ID returns 404", func(t *testing.T) {
		req := httptest.NewRequest(http.MethodGet, "/api/v1/carrier-integrations/9999999/operational-vessel-schedules?vesselIMONumber=9321483", nil)
		rec := httptest.NewRecorder()
		router.ServeHTTP(rec, req)

		assert.Equal(t, http.StatusNotFound, rec.Code)
	})
}
