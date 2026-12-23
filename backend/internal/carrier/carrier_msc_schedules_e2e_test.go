package carrier_test

import (
	"context"
	"encoding/json"
	"fmt"
	"net/http"
	"net/http/httptest"
	"sync"
	"testing"
	"time"

	"github.com/freel/backend/internal/carrier/domain"
	carrierRepo "github.com/freel/backend/internal/carrier/repository"
	carrierService "github.com/freel/backend/internal/carrier/service"
	carrierTransport "github.com/freel/backend/internal/carrier/transport"
	"github.com/freel/backend/internal/middleware"
	"github.com/go-chi/chi/v5"
	"github.com/stretchr/testify/assert"
	"github.com/stretchr/testify/require"
)

// ─────────────────────────────────────────────────────────────────────────────
// TASK 5: MSC Commercial Schedules End-to-End & Security Validation Suite
// ─────────────────────────────────────────────────────────────────────────────

func TestMSCCommercialSchedules_E2E_FullWorkflow_PointToPoint(t *testing.T) {
	db, encKey := setupSecurityTestDB(t)
	defer db.Close()

	orgID := int64(99961)
	cleanup := ensureTestOrg(t, db, orgID)
	defer cleanup()

	var receivedSubKey string
	var receivedPath string
	var receivedQuery string

	mscServer := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		if r.URL.Path == "/events" {
			w.Header().Set("Content-Type", "application/json")
			_, _ = w.Write([]byte(`[]`))
			return
		}

		receivedSubKey = r.Header.Get("Ocp-Apim-Subscription-Key")
		receivedPath = r.URL.Path
		receivedQuery = r.URL.RawQuery

		if r.URL.Query().Get("cursor") == "page_2_cursor_token" {
			w.Header().Set("Content-Type", "application/json")
			w.WriteHeader(http.StatusOK)
			_, _ = w.Write([]byte(`{
				"solutionNumber": 201,
				"placeOfReceipt": { "location": { "UNLocationCode": "INNSA" } },
				"placeOfDelivery": { "location": { "UNLocationCode": "NLRTM" } },
				"legs": [
					{
						"sequenceNumber": 1,
						"transport": { "vessel": { "vesselName": "MSC MAYA", "vesselIMONumber": "9708679" } },
						"departure": { "location": { "UNLocationCode": "INNSA" }, "dateTime": "2026-11-20T08:00:00Z" },
						"arrival": { "location": { "UNLocationCode": "NLRTM" }, "dateTime": "2026-12-08T14:00:00Z" }
					}
				]
			}`))
			return
		}

		w.Header().Set("Content-Type", "application/json")
		w.Header().Set("Current-Page", "ey...")
		w.Header().Set("Next-Page", "page_2_cursor_token")
		w.WriteHeader(http.StatusOK)
		_, _ = w.Write([]byte(`[
			{
				"solutionNumber": 101,
				"placeOfReceipt": {
					"facilityTypeCode": "POTE",
					"location": { "UNLocationCode": "INNSA", "locationName": "Nhava Sheva" },
					"dateTime": "2026-11-10T08:00:00Z"
				},
				"placeOfDelivery": {
					"facilityTypeCode": "POTE",
					"location": { "UNLocationCode": "NLRTM", "locationName": "Rotterdam" },
					"dateTime": "2026-11-28T14:00:00Z"
				},
				"legs": [
					{
						"sequenceNumber": 1,
						"transport": {
							"modeOfTransport": "VESSEL",
							"vessel": { "vesselIMONumber": "9811000", "vesselName": "MSC GULSUN", "carrierServiceCode": "IP1" }
						},
						"departure": { "location": { "UNLocationCode": "INNSA" }, "dateTime": "2026-11-10T08:00:00Z" },
						"arrival": { "location": { "UNLocationCode": "NLRTM" }, "dateTime": "2026-11-28T14:00:00Z" },
						"cutOffTimes": [
							{ "cutOffDateTimeCode": "VGM", "cutOffDateTime": "2026-11-08T18:00:00Z" },
							{ "cutOffDateTimeCode": "DOCUMENTATION", "cutOffDateTime": "2026-11-07T12:00:00Z" }
						]
					}
				]
			}
		]`))
	}))
	defer mscServer.Close()

	repo := carrierRepo.NewCarrierRepository(db)
	svc := carrierService.NewCarrierService(repo, encKey)

	connectReq := domain.ConnectCarrierRequest{
		CarrierSCAC: "MSCU",
		Environment: "PRODUCTION",
		Credentials: map[string]interface{}{
			"api_key":  "msc_subscription_key_secret_e2e",
			"base_url": mscServer.URL,
		},
		Capabilities: []string{"TRACKING", "BOOKING", "COMMERCIAL_SCHEDULES"},
	}
	intView, err := svc.ConnectCarrier(context.Background(), orgID, 1, connectReq)
	require.NoError(t, err)
	require.NotNil(t, intView)

	handler := carrierTransport.NewCarrierHandler(svc)

	r := chi.NewRouter()
	r.Use(func(next http.Handler) http.Handler {
		return http.HandlerFunc(func(w http.ResponseWriter, req *http.Request) {
			ctx := context.WithValue(req.Context(), middleware.UserContextKey, middleware.UserContext{
				UserID: 1,
				OrgID:  orgID,
				Role:   "ADMIN",
			})
			next.ServeHTTP(w, req.WithContext(ctx))
		})
	})
	r.Get("/carriers/{carrier}/commercial-schedules/routes", handler.HandleGetPointToPointRoutesByCarrier)
	r.Get("/carrier-integrations/{id}/schedules/routes", handler.HandleGetPointToPointRoutes)

	t.Run("E2E Route Search: Request flows to upstream with subscription key and returns validated solutions", func(t *testing.T) {
		req := httptest.NewRequest("GET", "/carriers/msc/commercial-schedules/routes?placeOfReceipt=INNSA&placeOfDelivery=NLRTM&cargoType=DRY", nil)
		rec := httptest.NewRecorder()
		r.ServeHTTP(rec, req)

		assert.Equal(t, http.StatusOK, rec.Code)
		assert.Equal(t, "/point-to-point-routes", receivedPath)
		assert.Equal(t, "msc_subscription_key_secret_e2e", receivedSubKey)
		assert.Contains(t, receivedQuery, "placeOfReceipt=INNSA")
		assert.Contains(t, receivedQuery, "placeOfDelivery=NLRTM")

		var body struct {
			Success bool                           `json:"success"`
			Data    domain.PointToPointRoutesResult `json:"data"`
		}
		require.NoError(t, json.Unmarshal(rec.Body.Bytes(), &body))
		assert.True(t, body.Success)
		assert.Equal(t, "MSC", body.Data.CarrierCode)
		assert.Equal(t, "MSCU", body.Data.CarrierSCAC)
		require.Len(t, body.Data.Solutions, 1)
		assert.Equal(t, "INNSA", body.Data.Solutions[0].PlaceOfReceipt.Location.UNLocationCode)
		assert.Equal(t, "NLRTM", body.Data.Solutions[0].PlaceOfDelivery.Location.UNLocationCode)
		assert.Equal(t, "page_2_cursor_token", body.Data.NextPageCursor)
		assert.True(t, body.Data.HasMore)
	})

	t.Run("E2E Route Pagination: Subsequent request with cursor token returns next page without mutating filters", func(t *testing.T) {
		req := httptest.NewRequest("GET", "/carriers/msc/commercial-schedules/routes?placeOfReceipt=INNSA&placeOfDelivery=NLRTM&cursor=page_2_cursor_token", nil)
		rec := httptest.NewRecorder()
		r.ServeHTTP(rec, req)

		assert.Equal(t, http.StatusOK, rec.Code)
		assert.Contains(t, receivedQuery, "cursor=page_2_cursor_token")

		var body struct {
			Success bool                           `json:"success"`
			Data    domain.PointToPointRoutesResult `json:"data"`
		}
		require.NoError(t, json.Unmarshal(rec.Body.Bytes(), &body))
		assert.True(t, body.Success)
		require.Len(t, body.Data.Solutions, 1)
	})

	t.Run("Validation: Mutual exclusion prevents mixing departure and arrival date windows", func(t *testing.T) {
		req := httptest.NewRequest("GET", "/carriers/msc/commercial-schedules/routes?placeOfReceipt=INNSA&placeOfDelivery=NLRTM&departureStartDate=2026-11-01&arrivalStartDate=2026-11-20", nil)
		rec := httptest.NewRecorder()
		r.ServeHTTP(rec, req)

		assert.Equal(t, http.StatusBadRequest, rec.Code)
		assert.Contains(t, rec.Body.String(), "must not be mixed with arrival date filters")
	})
}

func TestMSCCommercialSchedules_E2E_FullWorkflow_Vessels(t *testing.T) {
	db, encKey := setupSecurityTestDB(t)
	defer db.Close()

	orgID := int64(99962)
	cleanup := ensureTestOrg(t, db, orgID)
	defer cleanup()

	mscServer := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		if r.URL.Path == "/events" {
			w.Header().Set("Content-Type", "application/json")
			_, _ = w.Write([]byte(`[]`))
			return
		}

		assert.Equal(t, "/vessel-schedules", r.URL.Path)
		assert.Equal(t, "9811000", r.URL.Query().Get("vesselIMONumber"))

		w.Header().Set("Content-Type", "application/json")
		w.WriteHeader(http.StatusOK)
		_, _ = w.Write([]byte(`{
			"schedules": [
				{
					"carrierServiceCode": "IP1",
					"universalServiceReference": "SR-IP1-2026",
					"carrierVoyageNumber": "2401W",
					"universalVoyageReference": "VR-2401W-MSCU",
					"vesselSchedules": [
						{
							"vessel": { "vesselIMONumber": "9811000", "vesselName": "MSC GULSUN" },
							"transportCalls": [
								{
									"transportCallReference": "TC-001",
									"location": { "UNLocationCode": "INNSA", "locationName": "Nhava Sheva" },
									"timestamps": [
										{ "eventTypeCode": "DEPA", "eventClassifierCode": "ACT", "eventDateTime": "2026-11-10T08:00:00Z" }
									]
								},
								{
									"transportCallReference": "TC-002",
									"location": { "UNLocationCode": "EGSUZ", "locationName": "Port Said" },
									"timestamps": [
										{ "eventTypeCode": "ARRI", "eventClassifierCode": "EST", "eventDateTime": "2026-11-18T14:00:00Z" }
									]
								},
								{
									"transportCallReference": "TC-003",
									"location": { "UNLocationCode": "NLRTM", "locationName": "Rotterdam" },
									"timestamps": [
										{ "eventTypeCode": "ARRI", "eventClassifierCode": "EST", "eventDateTime": "2026-11-28T14:00:00Z" }
									]
								}
							]
						}
					]
				}
			]
		}`))
	}))
	defer mscServer.Close()

	repo := carrierRepo.NewCarrierRepository(db)
	svc := carrierService.NewCarrierService(repo, encKey)

	connectReq := domain.ConnectCarrierRequest{
		CarrierSCAC: "MSCU",
		Environment: "PRODUCTION",
		Credentials: map[string]interface{}{
			"api_key":  "vessel_test_key",
			"base_url": mscServer.URL,
		},
		Capabilities: []string{"TRACKING", "BOOKING", "COMMERCIAL_SCHEDULES"},
	}
	_, err := svc.ConnectCarrier(context.Background(), orgID, 1, connectReq)
	require.NoError(t, err)

	handler := carrierTransport.NewCarrierHandler(svc)

	r := chi.NewRouter()
	r.Use(func(next http.Handler) http.Handler {
		return http.HandlerFunc(func(w http.ResponseWriter, req *http.Request) {
			ctx := context.WithValue(req.Context(), middleware.UserContextKey, middleware.UserContext{
				UserID: 1,
				OrgID:  orgID,
				Role:   "ADMIN",
			})
			next.ServeHTTP(w, req.WithContext(ctx))
		})
	})
	r.Get("/carriers/{carrier}/commercial-schedules/vessels", handler.HandleGetVesselSchedulesByCarrier)

	t.Run("E2E Vessel Search: Full voyage rotation preserved without dropping intermediate calls", func(t *testing.T) {
		req := httptest.NewRequest("GET", "/carriers/msc/commercial-schedules/vessels?vesselIMONumber=9811000", nil)
		rec := httptest.NewRecorder()
		r.ServeHTTP(rec, req)

		assert.Equal(t, http.StatusOK, rec.Code)
		var body struct {
			Success bool                        `json:"success"`
			Data    domain.VesselSchedulesResult `json:"data"`
		}
		require.NoError(t, json.Unmarshal(rec.Body.Bytes(), &body))
		assert.True(t, body.Success)
		require.Len(t, body.Data.Schedules, 1)

		vs := body.Data.Schedules[0]
		assert.Equal(t, "IP1", vs.CarrierServiceCode)
		require.Len(t, vs.VesselSchedules, 1)
		vesselCall := vs.VesselSchedules[0]
		assert.Equal(t, "MSC GULSUN", vesselCall.Vessel.VesselName)
		assert.Equal(t, "9811000", vesselCall.Vessel.VesselIMONumber)

		// Full rotation preserved (3 calls: INNSA -> EGSUZ -> NLRTM)
		require.Len(t, vesselCall.TransportCalls, 3)
		assert.Equal(t, "INNSA", vesselCall.TransportCalls[0].Location.UNLocationCode)
		assert.Equal(t, "EGSUZ", vesselCall.TransportCalls[1].Location.UNLocationCode)
		assert.Equal(t, "NLRTM", vesselCall.TransportCalls[2].Location.UNLocationCode)
	})

	t.Run("Validation: Missing identifying filter returns 400 Bad Request", func(t *testing.T) {
		req := httptest.NewRequest("GET", "/carriers/msc/commercial-schedules/vessels?startDate=2026-11-01", nil)
		rec := httptest.NewRecorder()
		r.ServeHTTP(rec, req)

		assert.Equal(t, http.StatusBadRequest, rec.Code)
		assert.Contains(t, rec.Body.String(), "at least one identifying filter")
	})
}

func TestMSCCommercialSchedules_E2E_FullWorkflow_Ports(t *testing.T) {
	db, encKey := setupSecurityTestDB(t)
	defer db.Close()

	orgID := int64(99963)
	cleanup := ensureTestOrg(t, db, orgID)
	defer cleanup()

	mscServer := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		if r.URL.Path == "/events" {
			w.Header().Set("Content-Type", "application/json")
			_, _ = w.Write([]byte(`[]`))
			return
		}

		assert.Equal(t, "/port-schedules", r.URL.Path)
		assert.Equal(t, "NLRTM", r.URL.Query().Get("UNLocationCode"))
		assert.Equal(t, "2026-11-15", r.URL.Query().Get("date"))

		w.Header().Set("Content-Type", "application/json")
		w.WriteHeader(http.StatusOK)
		_, _ = w.Write([]byte(`{
			"location": { "UNLocationCode": "NLRTM", "locationName": "Rotterdam" },
			"vesselSchedules": [
				{
					"vessel": { "vesselName": "MSC MAYA", "vesselIMONumber": "9708679" },
					"isDummyVessel": false,
					"carrierServiceCode": "LION",
					"carrierVoyageNumber": "2410W",
					"terminal": { "facilitySMDGLCode": "ECT", "facilityName": "ECT Delta Terminal" },
					"arrival": { "dateTime": "2026-11-15T06:00:00Z", "eventClassifierCode": "EST" }
				},
				{
					"vessel": { "vesselName": "FEEDER DUMMY 01", "vesselIMONumber": "0000000" },
					"isDummyVessel": true,
					"carrierServiceCode": "FEEDER",
					"carrierVoyageNumber": "FD001",
					"terminal": { "facilitySMDGLCode": "RWG", "facilityName": "Rotterdam World Gateway" },
					"departure": { "dateTime": "2026-11-15T18:00:00Z", "eventClassifierCode": "ACT" }
				}
			]
		}`))
	}))
	defer mscServer.Close()

	repo := carrierRepo.NewCarrierRepository(db)
	svc := carrierService.NewCarrierService(repo, encKey)

	connectReq := domain.ConnectCarrierRequest{
		CarrierSCAC: "MSCU",
		Environment: "PRODUCTION",
		Credentials: map[string]interface{}{
			"api_key":  "ports_test_key",
			"base_url": mscServer.URL,
		},
		Capabilities: []string{"TRACKING", "BOOKING", "COMMERCIAL_SCHEDULES"},
	}
	_, err := svc.ConnectCarrier(context.Background(), orgID, 1, connectReq)
	require.NoError(t, err)

	handler := carrierTransport.NewCarrierHandler(svc)

	r := chi.NewRouter()
	r.Use(func(next http.Handler) http.Handler {
		return http.HandlerFunc(func(w http.ResponseWriter, req *http.Request) {
			ctx := context.WithValue(req.Context(), middleware.UserContextKey, middleware.UserContext{
				UserID: 1,
				OrgID:  orgID,
				Role:   "ADMIN",
			})
			next.ServeHTTP(w, req.WithContext(ctx))
		})
	})
	r.Get("/carriers/{carrier}/commercial-schedules/ports", handler.HandleGetPortSchedulesByCarrier)

	t.Run("E2E Port Search: Renders movements, actual/estimated tags, and dummy vessel flags", func(t *testing.T) {
		req := httptest.NewRequest("GET", "/carriers/msc/commercial-schedules/ports?UNLocationCode=NLRTM&date=2026-11-15", nil)
		rec := httptest.NewRecorder()
		r.ServeHTTP(rec, req)

		assert.Equal(t, http.StatusOK, rec.Code)
		var body struct {
			Success bool                      `json:"success"`
			Data    domain.PortSchedulesResult `json:"data"`
		}
		require.NoError(t, json.Unmarshal(rec.Body.Bytes(), &body))
		assert.True(t, body.Success)
		require.Len(t, body.Data.Schedules, 1)

		ps := body.Data.Schedules[0]
		assert.Equal(t, "NLRTM", ps.Location.UNLocationCode)
		require.Len(t, ps.VesselSchedules, 2)

		// Event 1: Normal arrival
		call1 := ps.VesselSchedules[0]
		assert.Equal(t, "MSC MAYA", call1.Vessel.VesselName)
		assert.False(t, call1.IsDummyVessel)

		// Event 2: Feeder dummy departure
		call2 := ps.VesselSchedules[1]
		assert.Equal(t, "FEEDER DUMMY 01", call2.Vessel.VesselName)
		assert.True(t, call2.IsDummyVessel)
	})

	t.Run("Validation: Missing UNLocationCode returns 400 Bad Request", func(t *testing.T) {
		req := httptest.NewRequest("GET", "/carriers/msc/commercial-schedules/ports?date=2026-11-15", nil)
		rec := httptest.NewRecorder()
		r.ServeHTTP(rec, req)

		assert.Equal(t, http.StatusBadRequest, rec.Code)
	})
}

// ─────────────────────────────────────────────────────────────────────────────
// SECURITY & TENANT ISOLATION VALIDATION
// ─────────────────────────────────────────────────────────────────────────────

func TestMSCCommercialSchedules_Security_TenantIsolationAndRBAC(t *testing.T) {
	db, encKey := setupSecurityTestDB(t)
	defer db.Close()

	alphaOrg := int64(99964)
	cleanupAlpha := ensureTestOrg(t, db, alphaOrg)
	defer cleanupAlpha()

	betaOrg := int64(99965)
	cleanupBeta := ensureTestOrg(t, db, betaOrg)
	defer cleanupBeta()

	repo := carrierRepo.NewCarrierRepository(db)
	svc := carrierService.NewCarrierService(repo, encKey)

	// Connect MSC for Tenant Alpha ONLY
	connectReq := domain.ConnectCarrierRequest{
		CarrierSCAC: "MSCU",
		Environment: "PRODUCTION",
		Credentials: map[string]interface{}{
			"api_key":  "alpha_secret_msc_key_9999",
			"base_url": "https://portal.api.msc.com/dpo/commercialschedule/v1",
		},
		Capabilities: []string{"COMMERCIAL_SCHEDULES"},
	}
	intViewAlpha, err := svc.ConnectCarrier(context.Background(), alphaOrg, 1, connectReq)
	require.NoError(t, err)
	require.NotNil(t, intViewAlpha)

	handler := carrierTransport.NewCarrierHandler(svc)

	t.Run("Security: Missing authentication context returns 401 Unauthorized", func(t *testing.T) {
		r := chi.NewRouter()
		r.Get("/routes", handler.HandleGetPointToPointRoutesByCarrier)

		req := httptest.NewRequest("GET", "/routes?placeOfReceipt=INNSA&placeOfDelivery=NLRTM", nil)
		rec := httptest.NewRecorder()
		r.ServeHTTP(rec, req)

		assert.Equal(t, http.StatusUnauthorized, rec.Code)
	})

	t.Run("Security: Tenant Beta cannot access Tenant Alpha integration or schedules", func(t *testing.T) {
		r := chi.NewRouter()
		r.Use(func(next http.Handler) http.Handler {
			return http.HandlerFunc(func(w http.ResponseWriter, req *http.Request) {
				ctx := context.WithValue(req.Context(), middleware.UserContextKey, middleware.UserContext{
					UserID: 2,
					OrgID:  betaOrg,
					Role:   "ADMIN",
				})
				next.ServeHTTP(w, req.WithContext(ctx))
			})
		})
		r.Get("/routes", handler.HandleGetPointToPointRoutesByCarrier)
		r.Get("/integrations/{id}/routes", handler.HandleGetPointToPointRoutes)

		// 1. By carrier identifier (Beta has no MSC integration)
		req := httptest.NewRequest("GET", "/routes?placeOfReceipt=INNSA&placeOfDelivery=NLRTM", nil)
		rec := httptest.NewRecorder()
		r.ServeHTTP(rec, req)
		assert.Equal(t, http.StatusNotFound, rec.Code)

		// 2. Direct by integration ID (Beta tries accessing Alpha's integration ID)
		reqDirect := httptest.NewRequest("GET", fmt.Sprintf("/integrations/%d/routes?placeOfReceipt=INNSA&placeOfDelivery=NLRTM", intViewAlpha.ID), nil)
		recDirect := httptest.NewRecorder()
		r.ServeHTTP(recDirect, reqDirect)
		assert.Equal(t, http.StatusNotFound, recDirect.Code)
	})

	t.Run("Security: Credentials (subscription_key / api_key) never leak in JSON API response", func(t *testing.T) {
		mscMock := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
			w.Header().Set("Content-Type", "application/json")
			_, _ = w.Write([]byte(`[]`))
		}))
		defer mscMock.Close()

		// Update base_url to mock server
		updateReq := domain.UpdateCarrierRequest{
			Credentials: map[string]interface{}{
				"api_key":  "alpha_secret_msc_key_9999",
				"base_url": mscMock.URL,
			},
		}
		_, err := svc.UpdateCarrier(context.Background(), alphaOrg, 1, intViewAlpha.ID, updateReq)
		require.NoError(t, err)

		r := chi.NewRouter()
		r.Use(func(next http.Handler) http.Handler {
			return http.HandlerFunc(func(w http.ResponseWriter, req *http.Request) {
				ctx := context.WithValue(req.Context(), middleware.UserContextKey, middleware.UserContext{
					UserID: 1,
					OrgID:  alphaOrg,
					Role:   "ADMIN",
				})
				next.ServeHTTP(w, req.WithContext(ctx))
			})
		})
		r.Get("/routes", handler.HandleGetPointToPointRoutesByCarrier)

		req := httptest.NewRequest("GET", "/routes?placeOfReceipt=INNSA&placeOfDelivery=NLRTM", nil)
		rec := httptest.NewRecorder()
		r.ServeHTTP(rec, req)

		responseBody := rec.Body.String()
		assert.NotContains(t, responseBody, "alpha_secret_msc_key_9999")
		assert.NotContains(t, responseBody, "api_key")
		assert.NotContains(t, responseBody, "subscription_key")
	})
}

// ─────────────────────────────────────────────────────────────────────────────
// PERFORMANCE, CONCURRENCY & CACHE ISOLATION VALIDATION
// ─────────────────────────────────────────────────────────────────────────────

func TestMSCCommercialSchedules_Performance_ConcurrencyAndCache(t *testing.T) {
	db, encKey := setupSecurityTestDB(t)
	defer db.Close()

	orgID := int64(99966)
	cleanup := ensureTestOrg(t, db, orgID)
	defer cleanup()

	var upstreamCallCount int
	var mu sync.Mutex

	mscServer := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		if r.URL.Path == "/events" {
			w.Header().Set("Content-Type", "application/json")
			_, _ = w.Write([]byte(`[]`))
			return
		}

		mu.Lock()
		upstreamCallCount++
		mu.Unlock()

		time.Sleep(20 * time.Millisecond) // Simulate upstream carrier network latency
		w.Header().Set("Content-Type", "application/json")
		_, _ = w.Write([]byte(`[{ "solutionNumber": 1, "legs": [] }]`))
	}))
	defer mscServer.Close()

	repo := carrierRepo.NewCarrierRepository(db)
	svc := carrierService.NewCarrierService(repo, encKey)

	connectReq := domain.ConnectCarrierRequest{
		CarrierSCAC: "MSCU",
		Environment: "PRODUCTION",
		Credentials: map[string]interface{}{
			"api_key":  "test_perf_key",
			"base_url": mscServer.URL,
		},
		Capabilities: []string{"COMMERCIAL_SCHEDULES"},
	}
	_, err := svc.ConnectCarrier(context.Background(), orgID, 1, connectReq)
	require.NoError(t, err)

	// Reset upstream call count so only schedule API calls are counted
	mu.Lock()
	upstreamCallCount = 0
	mu.Unlock()

	handler := carrierTransport.NewCarrierHandler(svc)

	r := chi.NewRouter()
	r.Use(func(next http.Handler) http.Handler {
		return http.HandlerFunc(func(w http.ResponseWriter, req *http.Request) {
			ctx := context.WithValue(req.Context(), middleware.UserContextKey, middleware.UserContext{
				UserID: 1,
				OrgID:  orgID,
				Role:   "ADMIN",
			})
			next.ServeHTTP(w, req.WithContext(ctx))
		})
	})
	r.Get("/routes", handler.HandleGetPointToPointRoutesByCarrier)

	t.Run("Concurrency & Caching: 20 concurrent requests execute safely and serve from cache", func(t *testing.T) {
		// Warm the cache with 1 initial request
		initialReq := httptest.NewRequest("GET", "/routes?placeOfReceipt=INNSA&placeOfDelivery=NLRTM", nil)
		initialRec := httptest.NewRecorder()
		r.ServeHTTP(initialRec, initialReq)
		assert.Equal(t, http.StatusOK, initialRec.Code)
		assert.Equal(t, 1, upstreamCallCount)

		const numWorkers = 20
		var wg sync.WaitGroup
		statusCodes := make([]int, numWorkers)

		startTime := time.Now()
		for i := 0; i < numWorkers; i++ {
			wg.Add(1)
			go func(idx int) {
				defer wg.Done()
				req := httptest.NewRequest("GET", "/routes?placeOfReceipt=INNSA&placeOfDelivery=NLRTM", nil)
				rec := httptest.NewRecorder()
				r.ServeHTTP(rec, req)
				statusCodes[idx] = rec.Code
			}(i)
		}
		wg.Wait()
		duration := time.Since(startTime)

		// All 20 requests must return 200 OK
		for _, code := range statusCodes {
			assert.Equal(t, http.StatusOK, code)
		}

		t.Logf("Completed %d concurrent schedule requests in %v. Total upstream hits: %d", numWorkers, duration, upstreamCallCount)
		// Upstream hits must remain 1 because all 20 concurrent reads are served directly from cache!
		assert.Equal(t, 1, upstreamCallCount)
	})

	t.Run("Cache Isolation: Different search parameters generate distinct cache partitions", func(t *testing.T) {
		reqRotterdam := httptest.NewRequest("GET", "/routes?placeOfReceipt=INNSA&placeOfDelivery=NLRTM", nil)
		recRotterdam := httptest.NewRecorder()
		r.ServeHTTP(recRotterdam, reqRotterdam)

		callsBeforeHamburg := upstreamCallCount

		reqHamburg := httptest.NewRequest("GET", "/routes?placeOfReceipt=INNSA&placeOfDelivery=DEHAM", nil)
		recHamburg := httptest.NewRecorder()
		r.ServeHTTP(recHamburg, reqHamburg)

		// Must hit upstream because destination DEHAM is a different corridor
		assert.Equal(t, callsBeforeHamburg+1, upstreamCallCount)
	})
}
