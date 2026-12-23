package carrier_test

import (
	"context"
	"errors"
	"fmt"
	"net/http"
	"net/http/httptest"
	"sync/atomic"
	"testing"

	"github.com/freel/backend/internal/carrier/adapters"
	"github.com/freel/backend/internal/carrier/adapters/token"
	"github.com/freel/backend/internal/carrier/domain"
	"github.com/stretchr/testify/assert"
	"github.com/stretchr/testify/require"
)

// Helper to provide standard valid credentials for tests
func standardOneCreds(baseURL string) domain.DecryptedCredentials {
	return domain.DecryptedCredentials{
		APIKey:       "one-test-api-key-9988",
		ClientID:     "one-test-client-id-1234",
		ClientSecret: "one-test-client-secret-5678",
		BaseURL:      baseURL,
	}
}

// ─────────────────────────────────────────────────────────────────────────────
// 1. Point-to-Point Routes Tests
// ─────────────────────────────────────────────────────────────────────────────

func TestOneCommercialSchedules_Adapter_P2PRoutes_DualFormatAndPartnerNormalization(t *testing.T) {
	// Sample ONE response with servicePartners as an array (ONE Swagger v1.0.9 definition)
	// and ISO 8601 timestamps preserving specific timezone offsets (+02:00, -05:00)
	singleSolutionJSON := `{
		"solutionNumber": 1,
		"placeOfReceipt": {
			"facilityTypeCode": "POTE",
			"location": {
				"locationName": "Freiburg",
				"UNLocationCode": "DEFBG"
			},
			"dateTime": "2026-06-15T10:00:00+02:00"
		},
		"placeOfDelivery": {
			"facilityTypeCode": "POTE",
			"location": {
				"locationName": "Antwerp",
				"UNLocationCode": "BEANR"
			},
			"dateTime": "2026-06-25T14:30:00+02:00"
		},
		"receiptTypeAtOrigin": "CY",
		"deliveryTypeAtDestination": "SD",
		"transitTime": 10,
		"cutOffTimes": [
			{
				"cutOffDateTimeCode": "DCO",
				"cutOffDateTime": "2026-06-14T18:00:00+02:00"
			}
		],
		"legs": [
			{
				"sequenceNumber": 1,
				"transport": {
					"modeOfTransport": "VESSEL",
					"vessel": {
						"vesselIMONumber": "9792682",
						"name": "NYK ROMULUS"
					},
					"servicePartners": [
						{
							"carrierCode": "ONEY",
							"carrierCodeListProvider": "NMFTA",
							"carrierServiceName": "Far East Europe 1",
							"carrierServiceCode": "FE1",
							"carrierImportVoyageNumber": "2103S",
							"carrierExportVoyageNumber": "2103N"
						}
					]
				},
				"departure": {
					"location": { "UNLocationCode": "DEFBG", "locationName": "Freiburg" },
					"dateTime": "2026-06-16T08:00:00+02:00"
				},
				"arrival": {
					"location": { "UNLocationCode": "BEANR", "locationName": "Antwerp" },
					"dateTime": "2026-06-25T14:30:00+02:00"
				}
			}
		]
	}`

	arraySolutionsJSON := fmt.Sprintf("[%s, %s]", singleSolutionJSON, singleSolutionJSON)
	wrappedSolutionsJSON := fmt.Sprintf(`{"solutions": [%s]}`, singleSolutionJSON)

	t.Run("Direct Array response format with array servicePartners normalization", func(t *testing.T) {
		server := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
			if r.URL.Path == "/v1/oauth/accesstoken" {
				w.Header().Set("Content-Type", "application/json")
				_, _ = w.Write([]byte(`{"access_token": "token-p2p-array", "token_type": "BearerToken", "expires_in": 3600}`))
				return
			}

			assert.Equal(t, "/v1/point-to-point-routes", r.URL.Path)
			assert.Equal(t, "DEFBG", r.URL.Query().Get("placeOfReceipt"))
			assert.Equal(t, "BEANR", r.URL.Query().Get("placeOfDelivery"))
			assert.Equal(t, "Bearer token-p2p-array", r.Header.Get("Authorization"))
			assert.Equal(t, "one-test-api-key-9988", r.Header.Get("apikey"))
			assert.Equal(t, "1", r.Header.Get("API-Version"))

			w.Header().Set("Content-Type", "application/json")
			w.WriteHeader(http.StatusOK)
			_, _ = w.Write([]byte(arraySolutionsJSON))
		}))
		defer server.Close()

		tm := token.NewTokenManager(server.Client())
		adapter := adapters.NewOneAdapterWithTokenManager(tm)
		creds := standardOneCreds(server.URL)

		res, err := adapter.GetPointToPointRoutes(context.Background(), creds, domain.EnvSandbox, domain.PointToPointRoutesRequest{
			PlaceOfReceipt:  "DEFBG",
			PlaceOfDelivery: "BEANR",
		})
		require.NoError(t, err)
		require.NotNil(t, res)
		assert.Equal(t, "ONE", res.CarrierCode)
		assert.Equal(t, "ONEY", res.CarrierSCAC)
		assert.Equal(t, 2, res.TotalSolutions)
		assert.Len(t, res.Solutions, 2)
		assert.False(t, res.HasMore)
		assert.Empty(t, res.NextPageCursor)

		// Verify servicePartner mapping from array to struct
		firstSol := res.Solutions[0]
		require.Len(t, firstSol.Legs, 1)
		transport := firstSol.Legs[0].Transport
		require.NotNil(t, transport.ServicePartners)
		assert.Equal(t, "Far East Europe 1", transport.ServicePartners.CarrierServiceName)
		assert.Equal(t, "FE1", transport.ServicePartners.CarrierServiceCode)
		assert.Equal(t, "2103S", transport.ServicePartners.CarrierImportVoyageNumber)
		assert.Equal(t, "2103N", transport.ServicePartners.CarrierExportVoyageNumber)

		// Verify ISO 8601 offset preservation
		assert.Equal(t, "2026-06-15T10:00:00+02:00", firstSol.PlaceOfReceipt.DateTime)
		assert.Equal(t, "2026-06-25T14:30:00+02:00", firstSol.PlaceOfDelivery.DateTime)
		require.Len(t, firstSol.CutOffTimes, 1)
		assert.Equal(t, "2026-06-14T18:00:00+02:00", firstSol.CutOffTimes[0].CutOffDateTime)
	})

	t.Run("Wrapped solutions object envelope", func(t *testing.T) {
		server := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
			if r.URL.Path == "/v1/oauth/accesstoken" {
				w.Header().Set("Content-Type", "application/json")
				_, _ = w.Write([]byte(`{"access_token": "token-p2p-wrapped", "token_type": "BearerToken", "expires_in": 3600}`))
				return
			}

			w.Header().Set("Content-Type", "application/json")
			w.WriteHeader(http.StatusOK)
			_, _ = w.Write([]byte(wrappedSolutionsJSON))
		}))
		defer server.Close()

		tm := token.NewTokenManager(server.Client())
		adapter := adapters.NewOneAdapterWithTokenManager(tm)
		creds := standardOneCreds(server.URL)

		res, err := adapter.GetPointToPointRoutes(context.Background(), creds, domain.EnvSandbox, domain.PointToPointRoutesRequest{
			PlaceOfReceipt:  "DEFBG",
			PlaceOfDelivery: "BEANR",
		})
		require.NoError(t, err)
		require.NotNil(t, res)
		assert.Equal(t, 1, res.TotalSolutions)
		assert.Equal(t, "Far East Europe 1", res.Solutions[0].Legs[0].Transport.ServicePartners.CarrierServiceName)
	})

	t.Run("Single solution object response", func(t *testing.T) {
		server := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
			if r.URL.Path == "/v1/oauth/accesstoken" {
				w.Header().Set("Content-Type", "application/json")
				_, _ = w.Write([]byte(`{"access_token": "token-p2p-single", "token_type": "BearerToken", "expires_in": 3600}`))
				return
			}

			w.Header().Set("Content-Type", "application/json")
			w.WriteHeader(http.StatusOK)
			_, _ = w.Write([]byte(singleSolutionJSON))
		}))
		defer server.Close()

		tm := token.NewTokenManager(server.Client())
		adapter := adapters.NewOneAdapterWithTokenManager(tm)
		creds := standardOneCreds(server.URL)

		res, err := adapter.GetPointToPointRoutes(context.Background(), creds, domain.EnvSandbox, domain.PointToPointRoutesRequest{
			PlaceOfReceipt:  "DEFBG",
			PlaceOfDelivery: "BEANR",
		})
		require.NoError(t, err)
		require.NotNil(t, res)
		assert.Equal(t, 1, res.TotalSolutions)
		assert.Equal(t, int32(1), res.Solutions[0].SolutionNumber)
	})
}

func TestOneCommercialSchedules_Adapter_P2PRoutes_ParameterValidation(t *testing.T) {
	adapter := adapters.NewOneAdapter()
	creds := standardOneCreds("https://apis-test.one-line.com")

	testCases := []struct {
		name        string
		req         domain.PointToPointRoutesRequest
		errContains string
	}{
		{
			name: "Missing placeOfReceipt",
			req: domain.PointToPointRoutesRequest{
				PlaceOfDelivery: "BEANR",
			},
			errContains: "placeOfReceipt (UNLocationCode) is mandatory",
		},
		{
			name: "Invalid placeOfReceipt (4 chars)",
			req: domain.PointToPointRoutesRequest{
				PlaceOfReceipt:  "DEFB",
				PlaceOfDelivery: "BEANR",
			},
			errContains: "placeOfReceipt 'DEFB' is invalid",
		},
		{
			name: "Missing placeOfDelivery",
			req: domain.PointToPointRoutesRequest{
				PlaceOfReceipt: "DEFBG",
			},
			errContains: "placeOfDelivery (UNLocationCode) is mandatory",
		},
		{
			name: "Invalid placeOfDelivery (6 chars)",
			req: domain.PointToPointRoutesRequest{
				PlaceOfReceipt:  "DEFBG",
				PlaceOfDelivery: "BEANRX",
			},
			errContains: "placeOfDelivery 'BEANRX' is invalid",
		},
		{
			name: "Mixed departure and arrival dates (mutual exclusivity)",
			req: domain.PointToPointRoutesRequest{
				PlaceOfReceipt:     "DEFBG",
				PlaceOfDelivery:    "BEANR",
				DepartureStartDate: "2026-06-01",
				ArrivalStartDate:   "2026-06-15",
			},
			errContains: "departure date filters (departureStartDate/departureEndDate) must not be mixed with arrival date filters",
		},
		{
			name: "Invalid date format",
			req: domain.PointToPointRoutesRequest{
				PlaceOfReceipt:     "DEFBG",
				PlaceOfDelivery:    "BEANR",
				DepartureStartDate: "2026/06/01",
			},
			errContains: "must be in YYYY-MM-DD format",
		},
		{
			name: "Invalid receiptTypeAtOrigin",
			req: domain.PointToPointRoutesRequest{
				PlaceOfReceipt:      "DEFBG",
				PlaceOfDelivery:     "BEANR",
				ReceiptTypeAtOrigin: "INVALID",
			},
			errContains: "receiptTypeAtOrigin 'INVALID' is invalid; allowed values: CY, SD, CFS",
		},
		{
			name: "Invalid deliveryTypeAtDestination",
			req: domain.PointToPointRoutesRequest{
				PlaceOfReceipt:            "DEFBG",
				PlaceOfDelivery:           "BEANR",
				DeliveryTypeAtDestination: "DOOR",
			},
			errContains: "deliveryTypeAtDestination 'DOOR' is invalid; allowed values: CY, SD, CFS",
		},
	}

	for _, tc := range testCases {
		t.Run(tc.name, func(t *testing.T) {
			_, err := adapter.GetPointToPointRoutes(context.Background(), creds, domain.EnvSandbox, tc.req)
			require.Error(t, err)
			var intErr *domain.IntegrationError
			require.True(t, errors.As(err, &intErr))
			assert.Equal(t, domain.ErrCodeInvalidRequest, intErr.ErrorCode)
			assert.Contains(t, intErr.UserMessage, tc.errContains)
			assert.Equal(t, "ONE", intErr.Provider)
		})
	}
}

func TestOneCommercialSchedules_Adapter_P2PRoutes_FilterStrippingAndHeaders(t *testing.T) {
	var capturedQueryParams map[string][]string
	var capturedHeaders http.Header

	server := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		if r.URL.Path == "/v1/oauth/accesstoken" {
			w.Header().Set("Content-Type", "application/json")
			_, _ = w.Write([]byte(`{"access_token": "token-filter-strip", "token_type": "BearerToken", "expires_in": 3600}`))
			return
		}

		capturedQueryParams = r.URL.Query()
		capturedHeaders = r.Header

		w.Header().Set("Content-Type", "application/json")
		w.WriteHeader(http.StatusOK)
		_, _ = w.Write([]byte(`[]`))
	}))
	defer server.Close()

	tm := token.NewTokenManager(server.Client())
	adapter := adapters.NewOneAdapterWithTokenManager(tm)
	creds := standardOneCreds(server.URL)

	maxTrans := 2
	req := domain.PointToPointRoutesRequest{
		PlaceOfReceipt:            "DEFBG",
		PlaceOfDelivery:           "BEANR",
		DepartureStartDate:        "2026-06-01",
		DepartureEndDate:          "2026-06-30",
		ReceiptTypeAtOrigin:       "CY",
		DeliveryTypeAtDestination: "SD",
		// Unsupported filters that MUST be stripped:
		Limit:           50,
		Cursor:          "cursor-token-should-be-omitted",
		CargoType:       "REEFER",
		MaxTranshipment: &maxTrans,
	}

	res, err := adapter.GetPointToPointRoutes(context.Background(), creds, domain.EnvSandbox, req)
	require.NoError(t, err)
	require.NotNil(t, res)

	// Verify supported filters were sent
	assert.Equal(t, []string{"DEFBG"}, capturedQueryParams["placeOfReceipt"])
	assert.Equal(t, []string{"BEANR"}, capturedQueryParams["placeOfDelivery"])
	assert.Equal(t, []string{"2026-06-01"}, capturedQueryParams["departureStartDate"])
	assert.Equal(t, []string{"2026-06-30"}, capturedQueryParams["departureEndDate"])
	assert.Equal(t, []string{"CY"}, capturedQueryParams["receiptTypeAtOrigin"])
	assert.Equal(t, []string{"SD"}, capturedQueryParams["deliveryTypeAtDestination"])

	// Verify unsupported filters were STRIPPED
	assert.NotContains(t, capturedQueryParams, "limit", "limit must not be forwarded to ONE")
	assert.NotContains(t, capturedQueryParams, "cursor", "cursor must not be forwarded to ONE")
	assert.NotContains(t, capturedQueryParams, "cargoType", "cargoType must not be forwarded to ONE")
	assert.NotContains(t, capturedQueryParams, "maxTranshipment", "maxTranshipment must not be forwarded to ONE")

	// Verify required request headers
	assert.Equal(t, "Bearer token-filter-strip", capturedHeaders.Get("Authorization"))
	assert.Equal(t, "one-test-api-key-9988", capturedHeaders.Get("apikey"))
	assert.Equal(t, "1", capturedHeaders.Get("API-Version"))
	assert.Equal(t, "application/json", capturedHeaders.Get("Accept"))
}

func TestOneCommercialSchedules_Adapter_P2PRoutes_401AutomaticRefreshAndRetry(t *testing.T) {
	var tokenCalls int32
	var routesCalls int32

	server := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		if r.URL.Path == "/v1/oauth/accesstoken" {
			callNum := atomic.AddInt32(&tokenCalls, 1)
			w.Header().Set("Content-Type", "application/json")
			_, _ = w.Write([]byte(fmt.Sprintf(`{"access_token": "token-p2p-%d", "token_type": "BearerToken", "expires_in": 3600}`, callNum)))
			return
		}

		if r.URL.Path == "/v1/point-to-point-routes" {
			callNum := atomic.AddInt32(&routesCalls, 1)
			if callNum == 1 {
				// First call fails with 401 Unauthorized (expired token)
				assert.Equal(t, "Bearer token-p2p-1", r.Header.Get("Authorization"))
				w.Header().Set("Content-Type", "application/json")
				w.WriteHeader(http.StatusUnauthorized)
				_, _ = w.Write([]byte(`{"ErrorCode": "invalid_token", "Error": "The Access Token is expired"}`))
				return
			}

			// Second call succeeds with refreshed token
			assert.Equal(t, "Bearer token-p2p-2", r.Header.Get("Authorization"))
			w.Header().Set("Content-Type", "application/json")
			w.WriteHeader(http.StatusOK)
			_, _ = w.Write([]byte(`[]`))
			return
		}

		http.NotFound(w, r)
	}))
	defer server.Close()

	tm := token.NewTokenManager(server.Client())
	adapter := adapters.NewOneAdapterWithTokenManager(tm)
	creds := standardOneCreds(server.URL)

	res, err := adapter.GetPointToPointRoutes(context.Background(), creds, domain.EnvSandbox, domain.PointToPointRoutesRequest{
		PlaceOfReceipt:  "DEFBG",
		PlaceOfDelivery: "BEANR",
	})
	require.NoError(t, err)
	require.NotNil(t, res)
	assert.Equal(t, int32(2), atomic.LoadInt32(&tokenCalls), "TokenManager must negotiate fresh token on 401 retry")
	assert.Equal(t, int32(2), atomic.LoadInt32(&routesCalls), "Routes endpoint must be retried exactly once")
}

// ─────────────────────────────────────────────────────────────────────────────
// 2. Port Schedules Tests
// ─────────────────────────────────────────────────────────────────────────────

func TestOneCommercialSchedules_Adapter_PortSchedules_DualFormatAndNormalization(t *testing.T) {
	portScheduleJSON := `{
		"location": {
			"locationName": "Rotterdam",
			"UNLocationCode": "NLRTM"
		},
		"vesselSchedules": [
			{
				"vessel": {
					"vesselIMONumber": "9792682",
					"name": "NYK ROMULUS"
				},
				"isDummyVessel": false,
				"servicePartners": [
					{
						"carrierServiceName": "Far East Europe 1",
						"carrierServiceCode": "FE1",
						"carrierImportVoyageNumber": "2103S",
						"carrierExportVoyageNumber": "2103N"
					}
				],
				"timestamps": [
					{
						"eventTypeCode": "ARRI",
						"eventClassifierCode": "PLN",
						"eventDateTime": "2026-05-28T06:00:00+02:00"
					},
					{
						"eventTypeCode": "DEPA",
						"eventClassifierCode": "PLN",
						"eventDateTime": "2026-05-29T18:00:00+02:00"
					}
				]
			}
		]
	}`

	arrayPortSchedulesJSON := fmt.Sprintf("[%s]", portScheduleJSON)

	t.Run("Direct Array response format with array servicePartners normalization", func(t *testing.T) {
		server := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
			if r.URL.Path == "/v1/oauth/accesstoken" {
				w.Header().Set("Content-Type", "application/json")
				_, _ = w.Write([]byte(`{"access_token": "token-port-array", "token_type": "BearerToken", "expires_in": 3600}`))
				return
			}

			assert.Equal(t, "/v1/port-schedules", r.URL.Path)
			assert.Equal(t, "NLRTM", r.URL.Query().Get("UNLocationCode"))
			assert.Equal(t, "2026-05-28", r.URL.Query().Get("date"))
			assert.Empty(t, r.URL.Query().Get("limit"), "limit must be stripped")
			assert.Empty(t, r.URL.Query().Get("cursor"), "cursor must be stripped")

			w.Header().Set("Content-Type", "application/json")
			w.WriteHeader(http.StatusOK)
			_, _ = w.Write([]byte(arrayPortSchedulesJSON))
		}))
		defer server.Close()

		tm := token.NewTokenManager(server.Client())
		adapter := adapters.NewOneAdapterWithTokenManager(tm)
		creds := standardOneCreds(server.URL)

		res, err := adapter.GetPortSchedules(context.Background(), creds, domain.EnvSandbox, domain.PortSchedulesRequest{
			UNLocationCode: "NLRTM",
			Date:           "2026-05-28",
			Limit:          25,
			Cursor:         "should-be-omitted",
		})
		require.NoError(t, err)
		require.NotNil(t, res)
		assert.Equal(t, "ONE", res.CarrierCode)
		assert.Equal(t, "ONEY", res.CarrierSCAC)
		assert.Equal(t, "NLRTM", res.UNLocationCode)
		assert.Equal(t, "2026-05-28", res.Date)
		assert.Equal(t, 1, res.TotalPortSchedules)
		assert.Len(t, res.Schedules, 1)

		sched := res.Schedules[0]
		assert.Equal(t, "NLRTM", sched.Location.UNLocationCode)
		require.Len(t, sched.VesselSchedules, 1)

		vs := sched.VesselSchedules[0]
		assert.Equal(t, "9792682", vs.Vessel.VesselIMONumber)
		require.NotNil(t, vs.ServicePartners)
		assert.Equal(t, "Far East Europe 1", vs.ServicePartners.CarrierServiceName)
		assert.Equal(t, "FE1", vs.ServicePartners.CarrierServiceCode)

		// Check ISO 8601 offset preservation
		require.Len(t, vs.Timestamps, 2)
		assert.Equal(t, "2026-05-28T06:00:00+02:00", vs.Timestamps[0].EventDateTime)
		assert.Equal(t, "2026-05-29T18:00:00+02:00", vs.Timestamps[1].EventDateTime)
	})

	t.Run("Single object response envelope", func(t *testing.T) {
		server := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
			if r.URL.Path == "/v1/oauth/accesstoken" {
				w.Header().Set("Content-Type", "application/json")
				_, _ = w.Write([]byte(`{"access_token": "token-port-single", "token_type": "BearerToken", "expires_in": 3600}`))
				return
			}

			w.Header().Set("Content-Type", "application/json")
			w.WriteHeader(http.StatusOK)
			_, _ = w.Write([]byte(portScheduleJSON))
		}))
		defer server.Close()

		tm := token.NewTokenManager(server.Client())
		adapter := adapters.NewOneAdapterWithTokenManager(tm)
		creds := standardOneCreds(server.URL)

		res, err := adapter.GetPortSchedules(context.Background(), creds, domain.EnvSandbox, domain.PortSchedulesRequest{
			UNLocationCode: "NLRTM",
			Date:           "2026-05-28",
		})
		require.NoError(t, err)
		require.NotNil(t, res)
		assert.Equal(t, 1, res.TotalPortSchedules)
		assert.Equal(t, "NLRTM", res.Schedules[0].Location.UNLocationCode)
	})
}

func TestOneCommercialSchedules_Adapter_PortSchedules_Validation(t *testing.T) {
	adapter := adapters.NewOneAdapter()
	creds := standardOneCreds("https://apis-test.one-line.com")

	testCases := []struct {
		name        string
		req         domain.PortSchedulesRequest
		errContains string
	}{
		{
			name: "Missing UNLocationCode",
			req: domain.PortSchedulesRequest{
				Date: "2026-05-28",
			},
			errContains: "UNLocationCode is mandatory",
		},
		{
			name: "Invalid UNLocationCode regex",
			req: domain.PortSchedulesRequest{
				UNLocationCode: "ROTTERDAM",
				Date:           "2026-05-28",
			},
			errContains: "UNLocationCode 'ROTTERDAM' is invalid",
		},
		{
			name: "Missing date",
			req: domain.PortSchedulesRequest{
				UNLocationCode: "NLRTM",
			},
			errContains: "date is mandatory",
		},
		{
			name: "Invalid date format",
			req: domain.PortSchedulesRequest{
				UNLocationCode: "NLRTM",
				Date:           "28-05-2026",
			},
			errContains: "date '28-05-2026' must be in YYYY-MM-DD format",
		},
	}

	for _, tc := range testCases {
		t.Run(tc.name, func(t *testing.T) {
			_, err := adapter.GetPortSchedules(context.Background(), creds, domain.EnvSandbox, tc.req)
			require.Error(t, err)
			var intErr *domain.IntegrationError
			require.True(t, errors.As(err, &intErr))
			assert.Equal(t, domain.ErrCodeInvalidRequest, intErr.ErrorCode)
			assert.Contains(t, intErr.UserMessage, tc.errContains)
			assert.Equal(t, "ONE", intErr.Provider)
		})
	}
}

// ─────────────────────────────────────────────────────────────────────────────
// 3. Vessel Schedules Tests
// ─────────────────────────────────────────────────────────────────────────────

func TestOneCommercialSchedules_Adapter_VesselSchedules_MultiShapeDecoders(t *testing.T) {
	serviceScheduleJSON := `{
		"carrierServiceName": "Far East Europe 1",
		"carrierServiceCode": "FE1",
		"universalServiceReference": "SR12345A",
		"vesselSchedules": [
			{
				"vessel": {
					"vesselIMONumber": "9792682",
					"name": "NYK ROMULUS"
				},
				"isDummyVessel": false,
				"transportCalls": [
					{
						"transportCallReference": "SR12345A-9792682-2103S-DEFBG-1",
						"carrierImportVoyageNumber": "2103S",
						"carrierExportVoyageNumber": "2103N",
						"location": {
							"UNLocationCode": "DEFBG",
							"locationName": "Freiburg"
						},
						"timestamps": [
							{
								"eventTypeCode": "DEPA",
								"eventClassifierCode": "EST",
								"eventDateTime": "2026-05-09T12:00:00+02:00"
							}
						]
					}
				]
			}
		]
	}`

	arraySchedulesJSON := fmt.Sprintf("[%s]", serviceScheduleJSON)
	wrappedSchedulesJSON := fmt.Sprintf(`{"schedules": [%s]}`, serviceScheduleJSON)

	t.Run("Direct Array format response", func(t *testing.T) {
		server := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
			if r.URL.Path == "/v1/oauth/accesstoken" {
				w.Header().Set("Content-Type", "application/json")
				_, _ = w.Write([]byte(`{"access_token": "token-vessel-array", "token_type": "BearerToken", "expires_in": 3600}`))
				return
			}

			assert.Equal(t, "/v1/vessel-schedules", r.URL.Path)
			assert.Equal(t, "9792682", r.URL.Query().Get("vesselIMONumber"))
			assert.Equal(t, "NYK ROMULUS", r.URL.Query().Get("vesselName"))
			assert.Equal(t, "2026-05-09", r.URL.Query().Get("startDate"))
			assert.Equal(t, "2026-10-10", r.URL.Query().Get("endDate"))

			// Verify stripped filters
			assert.Empty(t, r.URL.Query().Get("limit"), "limit must be stripped")
			assert.Empty(t, r.URL.Query().Get("cursor"), "cursor must be stripped")
			assert.Empty(t, r.URL.Query().Get("carrierServiceCode"), "carrierServiceCode must be stripped")
			assert.Empty(t, r.URL.Query().Get("universalServiceReference"), "universalServiceReference must be stripped")

			w.Header().Set("Content-Type", "application/json")
			w.WriteHeader(http.StatusOK)
			_, _ = w.Write([]byte(arraySchedulesJSON))
		}))
		defer server.Close()

		tm := token.NewTokenManager(server.Client())
		adapter := adapters.NewOneAdapterWithTokenManager(tm)
		creds := standardOneCreds(server.URL)

		res, err := adapter.GetVesselSchedules(context.Background(), creds, domain.EnvSandbox, domain.VesselSchedulesRequest{
			VesselIMONumber:           "9792682",
			VesselName:                "NYK ROMULUS",
			StartDate:                 "2026-05-09",
			EndDate:                   "2026-10-10",
			Limit:                     10,
			Cursor:                    "cursor-to-strip",
			CarrierServiceCode:        "FE1",
			UniversalServiceReference: "SR12345A",
		})
		require.NoError(t, err)
		require.NotNil(t, res)
		assert.Equal(t, "ONE", res.CarrierCode)
		assert.Equal(t, "ONEY", res.CarrierSCAC)
		assert.Equal(t, 1, res.TotalSchedules)
		assert.Len(t, res.Schedules, 1)

		sched := res.Schedules[0]
		assert.Equal(t, "Far East Europe 1", sched.CarrierServiceName)
		assert.Equal(t, "FE1", sched.CarrierServiceCode)
		assert.Equal(t, "SR12345A", sched.UniversalServiceReference)
		require.Len(t, sched.VesselSchedules, 1)

		vs := sched.VesselSchedules[0]
		assert.Equal(t, "9792682", vs.Vessel.VesselIMONumber)
		assert.Equal(t, "NYK ROMULUS", vs.Vessel.Name)
		require.Len(t, vs.TransportCalls, 1)
		tc := vs.TransportCalls[0]
		assert.Equal(t, "2103S", tc.CarrierImportVoyageNumber)
		assert.Equal(t, "2103N", tc.CarrierExportVoyageNumber)
		require.Len(t, tc.Timestamps, 1)
		assert.Equal(t, "2026-05-09T12:00:00+02:00", tc.Timestamps[0].EventDateTime)
	})

	t.Run("Wrapped schedules object envelope", func(t *testing.T) {
		server := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
			if r.URL.Path == "/v1/oauth/accesstoken" {
				w.Header().Set("Content-Type", "application/json")
				_, _ = w.Write([]byte(`{"access_token": "token-vessel-wrapped", "token_type": "BearerToken", "expires_in": 3600}`))
				return
			}

			w.Header().Set("Content-Type", "application/json")
			w.WriteHeader(http.StatusOK)
			_, _ = w.Write([]byte(wrappedSchedulesJSON))
		}))
		defer server.Close()

		tm := token.NewTokenManager(server.Client())
		adapter := adapters.NewOneAdapterWithTokenManager(tm)
		creds := standardOneCreds(server.URL)

		res, err := adapter.GetVesselSchedules(context.Background(), creds, domain.EnvSandbox, domain.VesselSchedulesRequest{
			VesselIMONumber: "9792682",
		})
		require.NoError(t, err)
		require.NotNil(t, res)
		assert.Equal(t, 1, res.TotalSchedules)
		assert.Equal(t, "Far East Europe 1", res.Schedules[0].CarrierServiceName)
	})

	t.Run("Single schedule object response", func(t *testing.T) {
		server := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
			if r.URL.Path == "/v1/oauth/accesstoken" {
				w.Header().Set("Content-Type", "application/json")
				_, _ = w.Write([]byte(`{"access_token": "token-vessel-single", "token_type": "BearerToken", "expires_in": 3600}`))
				return
			}

			w.Header().Set("Content-Type", "application/json")
			w.WriteHeader(http.StatusOK)
			_, _ = w.Write([]byte(serviceScheduleJSON))
		}))
		defer server.Close()

		tm := token.NewTokenManager(server.Client())
		adapter := adapters.NewOneAdapterWithTokenManager(tm)
		creds := standardOneCreds(server.URL)

		res, err := adapter.GetVesselSchedules(context.Background(), creds, domain.EnvSandbox, domain.VesselSchedulesRequest{
			VesselIMONumber: "9792682",
		})
		require.NoError(t, err)
		require.NotNil(t, res)
		assert.Equal(t, 1, res.TotalSchedules)
		assert.Equal(t, "Far East Europe 1", res.Schedules[0].CarrierServiceName)
	})
}

func TestOneCommercialSchedules_Adapter_VesselSchedules_Validation(t *testing.T) {
	adapter := adapters.NewOneAdapter()
	creds := standardOneCreds("https://apis-test.one-line.com")

	testCases := []struct {
		name        string
		req         domain.VesselSchedulesRequest
		errContains string
	}{
		{
			name:        "Missing all filters",
			req:         domain.VesselSchedulesRequest{},
			errContains: "vessel schedules search requires at least one filter",
		},
		{
			name: "Invalid IMO number (6 digits, must be exactly 7 digits per ONE Swagger)",
			req: domain.VesselSchedulesRequest{
				VesselIMONumber: "979268",
			},
			errContains: "vesselIMONumber '979268' is invalid; must be exactly 7 digits matching pattern ^[0-9]{7}$",
		},
		{
			name: "Invalid IMO number (8 digits, MSC allows 8 but ONE Swagger enforces 7 digits)",
			req: domain.VesselSchedulesRequest{
				VesselIMONumber: "97926821",
			},
			errContains: "vesselIMONumber '97926821' is invalid; must be exactly 7 digits matching pattern ^[0-9]{7}$",
		},
		{
			name: "Invalid startDate format",
			req: domain.VesselSchedulesRequest{
				VesselName: "NYK ROMULUS",
				StartDate:  "2026/05/09",
			},
			errContains: "startDate '2026/05/09' must be in YYYY-MM-DD format",
		},
		{
			name: "Invalid endDate format",
			req: domain.VesselSchedulesRequest{
				VesselName: "NYK ROMULUS",
				EndDate:    "2026/10/10",
			},
			errContains: "endDate '2026/10/10' must be in YYYY-MM-DD format",
		},
	}

	for _, tc := range testCases {
		t.Run(tc.name, func(t *testing.T) {
			_, err := adapter.GetVesselSchedules(context.Background(), creds, domain.EnvSandbox, tc.req)
			require.Error(t, err)
			var intErr *domain.IntegrationError
			require.True(t, errors.As(err, &intErr))
			assert.Equal(t, domain.ErrCodeInvalidRequest, intErr.ErrorCode)
			assert.Contains(t, intErr.UserMessage, tc.errContains)
			assert.Equal(t, "ONE", intErr.Provider)
		})
	}
}

// ─────────────────────────────────────────────────────────────────────────────
// 4. Error Responses, Structured Parsing & Edge Cases
// ─────────────────────────────────────────────────────────────────────────────

func TestOneCommercialSchedules_Adapter_ErrorResponses_Parsing(t *testing.T) {
	t.Run("HTTP 400 Bad Request with ONE ErrorResponse JSON", func(t *testing.T) {
		oneErrorJSON := `{
			"httpMethod": "GET",
			"requestUri": "/v1/point-to-point-routes",
			"statusCode": 400,
			"statusCodeText": "Bad Request",
			"statusCodeMessage": "The supplied data could not be accepted",
			"providerCorrelationReference": "4426d965-0dd8-4005-8c63-dc68b01c4962",
			"errorDateTime": "2026-06-01T12:00:00Z",
			"errors": [
				{
					"errorCode": 7003,
					"errorCodeText": "INVALID_LOCATION",
					"errorCodeMessage": "The UNLocationCode provided is not recognized by ONE",
					"property": "placeOfReceipt",
					"value": "ZZZZZ"
				}
			]
		}`

		server := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
			if r.URL.Path == "/v1/oauth/accesstoken" {
				w.Header().Set("Content-Type", "application/json")
				_, _ = w.Write([]byte(`{"access_token": "token-err-400", "token_type": "BearerToken", "expires_in": 3600}`))
				return
			}

			w.Header().Set("Content-Type", "application/json")
			w.WriteHeader(http.StatusBadRequest)
			_, _ = w.Write([]byte(oneErrorJSON))
		}))
		defer server.Close()

		tm := token.NewTokenManager(server.Client())
		adapter := adapters.NewOneAdapterWithTokenManager(tm)
		creds := standardOneCreds(server.URL)

		_, err := adapter.GetPointToPointRoutes(context.Background(), creds, domain.EnvSandbox, domain.PointToPointRoutesRequest{
			PlaceOfReceipt:  "ZZZZZ",
			PlaceOfDelivery: "BEANR",
		})
		require.Error(t, err)
		var intErr *domain.IntegrationError
		require.True(t, errors.As(err, &intErr))
		assert.Equal(t, domain.ErrCodeInvalidRequest, intErr.ErrorCode)
		assert.Equal(t, http.StatusBadRequest, intErr.HTTPStatus)
		assert.False(t, intErr.Retryable)
		assert.Contains(t, intErr.UserMessage, "The UNLocationCode provided is not recognized by ONE (property: placeOfReceipt)")
	})

	t.Run("HTTP 403 Forbidden with apikey rejection", func(t *testing.T) {
		server := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
			if r.URL.Path == "/v1/oauth/accesstoken" {
				w.Header().Set("Content-Type", "application/json")
				_, _ = w.Write([]byte(`{"access_token": "token-err-403", "token_type": "BearerToken", "expires_in": 3600}`))
				return
			}

			w.Header().Set("Content-Type", "application/json")
			w.WriteHeader(http.StatusForbidden)
			_, _ = w.Write([]byte(`{"ErrorCode": "access_denied", "Error": "API Key not authorized for Commercial Schedules"}`))
		}))
		defer server.Close()

		tm := token.NewTokenManager(server.Client())
		adapter := adapters.NewOneAdapterWithTokenManager(tm)
		creds := standardOneCreds(server.URL)

		_, err := adapter.GetPortSchedules(context.Background(), creds, domain.EnvSandbox, domain.PortSchedulesRequest{
			UNLocationCode: "NLRTM",
			Date:           "2026-05-28",
		})
		require.Error(t, err)
		var intErr *domain.IntegrationError
		require.True(t, errors.As(err, &intErr))
		assert.Equal(t, domain.ErrCodeForbidden, intErr.ErrorCode)
		assert.Equal(t, http.StatusForbidden, intErr.HTTPStatus)
		assert.False(t, intErr.Retryable)
	})

	t.Run("HTTP 404 Not Found returns ErrCodeNotFound", func(t *testing.T) {
		server := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
			if r.URL.Path == "/v1/oauth/accesstoken" {
				w.Header().Set("Content-Type", "application/json")
				_, _ = w.Write([]byte(`{"access_token": "token-err-404", "token_type": "BearerToken", "expires_in": 3600}`))
				return
			}

			w.Header().Set("Content-Type", "application/json")
			w.WriteHeader(http.StatusNotFound)
			_, _ = w.Write([]byte(`{"statusCodeText": "Not Found", "statusCodeMessage": "No proforma vessel schedules found"}`))
		}))
		defer server.Close()

		tm := token.NewTokenManager(server.Client())
		adapter := adapters.NewOneAdapterWithTokenManager(tm)
		creds := standardOneCreds(server.URL)

		_, err := adapter.GetVesselSchedules(context.Background(), creds, domain.EnvSandbox, domain.VesselSchedulesRequest{
			VesselIMONumber: "9792682",
		})
		require.Error(t, err)
		var intErr *domain.IntegrationError
		require.True(t, errors.As(err, &intErr))
		assert.Equal(t, domain.ErrCodeNotFound, intErr.ErrorCode)
		assert.Equal(t, http.StatusNotFound, intErr.HTTPStatus)
	})

	t.Run("HTTP 429 Rate Limited is marked retryable", func(t *testing.T) {
		server := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
			if r.URL.Path == "/v1/oauth/accesstoken" {
				w.Header().Set("Content-Type", "application/json")
				_, _ = w.Write([]byte(`{"access_token": "token-err-429", "token_type": "BearerToken", "expires_in": 3600}`))
				return
			}

			w.WriteHeader(http.StatusTooManyRequests)
			_, _ = w.Write([]byte("Rate limit exceeded"))
		}))
		defer server.Close()

		tm := token.NewTokenManager(server.Client())
		adapter := adapters.NewOneAdapterWithTokenManager(tm)
		creds := standardOneCreds(server.URL)

		_, err := adapter.GetPointToPointRoutes(context.Background(), creds, domain.EnvSandbox, domain.PointToPointRoutesRequest{
			PlaceOfReceipt:  "DEFBG",
			PlaceOfDelivery: "BEANR",
		})
		require.Error(t, err)
		var intErr *domain.IntegrationError
		require.True(t, errors.As(err, &intErr))
		assert.Equal(t, domain.ErrCodeRateLimited, intErr.ErrorCode)
		assert.True(t, intErr.Retryable, "429 must be retryable")
	})

	t.Run("HTTP 502/503 Gateway Unavailable is marked retryable", func(t *testing.T) {
		server := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
			if r.URL.Path == "/v1/oauth/accesstoken" {
				w.Header().Set("Content-Type", "application/json")
				_, _ = w.Write([]byte(`{"access_token": "token-err-503", "token_type": "BearerToken", "expires_in": 3600}`))
				return
			}

			w.WriteHeader(http.StatusServiceUnavailable)
			_, _ = w.Write([]byte("503 Service Temporarily Unavailable"))
		}))
		defer server.Close()

		tm := token.NewTokenManager(server.Client())
		adapter := adapters.NewOneAdapterWithTokenManager(tm)
		creds := standardOneCreds(server.URL)

		_, err := adapter.GetPortSchedules(context.Background(), creds, domain.EnvSandbox, domain.PortSchedulesRequest{
			UNLocationCode: "NLRTM",
			Date:           "2026-05-28",
		})
		require.Error(t, err)
		var intErr *domain.IntegrationError
		require.True(t, errors.As(err, &intErr))
		assert.Equal(t, domain.ErrCodeUnavailable, intErr.ErrorCode)
		assert.True(t, intErr.Retryable, "503 must be retryable")
	})
}

func TestOneCommercialSchedules_Adapter_EmptyAndMalformedResponses(t *testing.T) {
	t.Run("Empty JSON array returns 0 solutions without error", func(t *testing.T) {
		server := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
			if r.URL.Path == "/v1/oauth/accesstoken" {
				w.Header().Set("Content-Type", "application/json")
				_, _ = w.Write([]byte(`{"access_token": "token-empty", "token_type": "BearerToken", "expires_in": 3600}`))
				return
			}

			w.Header().Set("Content-Type", "application/json")
			w.WriteHeader(http.StatusOK)
			_, _ = w.Write([]byte(`[]`))
		}))
		defer server.Close()

		tm := token.NewTokenManager(server.Client())
		adapter := adapters.NewOneAdapterWithTokenManager(tm)
		creds := standardOneCreds(server.URL)

		res, err := adapter.GetPointToPointRoutes(context.Background(), creds, domain.EnvSandbox, domain.PointToPointRoutesRequest{
			PlaceOfReceipt:  "DEFBG",
			PlaceOfDelivery: "BEANR",
		})
		require.NoError(t, err)
		require.NotNil(t, res)
		assert.Equal(t, 0, res.TotalSolutions)
		assert.Empty(t, res.Solutions)
	})

	t.Run("Malformed JSON returns ErrCodeInternal without panic", func(t *testing.T) {
		server := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
			if r.URL.Path == "/v1/oauth/accesstoken" {
				w.Header().Set("Content-Type", "application/json")
				_, _ = w.Write([]byte(`{"access_token": "token-malformed", "token_type": "BearerToken", "expires_in": 3600}`))
				return
			}

			w.Header().Set("Content-Type", "application/json")
			w.WriteHeader(http.StatusOK)
			_, _ = w.Write([]byte(`[{not valid json at all`))
		}))
		defer server.Close()

		tm := token.NewTokenManager(server.Client())
		adapter := adapters.NewOneAdapterWithTokenManager(tm)
		creds := standardOneCreds(server.URL)

		_, err := adapter.GetPointToPointRoutes(context.Background(), creds, domain.EnvSandbox, domain.PointToPointRoutesRequest{
			PlaceOfReceipt:  "DEFBG",
			PlaceOfDelivery: "BEANR",
		})
		require.Error(t, err)
		var intErr *domain.IntegrationError
		require.True(t, errors.As(err, &intErr))
		assert.Equal(t, domain.ErrCodeInternal, intErr.ErrorCode)
	})
}
