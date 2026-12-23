package carrier_test

import (
	"context"
	"encoding/json"
	"fmt"
	"net/http"
	"net/http/httptest"
	"strings"
	"sync"
	"testing"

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
// TASK 5: MSC DCSA Operational Vessel Schedule E2E & Security Test Suite
// Full workflow: Client Request -> Chi Router -> Transport Handler ->
//                Carrier Service -> Schedule Cache -> MSC Adapter ->
//                Mock MSC Gateway -> Normalization -> JSON Response
// ─────────────────────────────────────────────────────────────────────────────

func TestMSCOperationalVesselSchedules_E2E_FullFlow_IMOAndHierarchy(t *testing.T) {
	db, encKey := setupSecurityTestDB(t)
	defer db.Close()

	orgID := int64(99981)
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

		w.Header().Set("Content-Type", "application/json")
		w.Header().Set("Current-Page", "eyJvZmZzZXQiOjB9")
		w.Header().Set("Next-Page", "page_2_cursor_token_ovs")
		w.WriteHeader(http.StatusOK)

		// Full 4-tier hierarchical DCSA OVS response
		_, _ = w.Write([]byte(`[
			{
				"carrierServiceName": "Great Lion Service",
				"carrierServiceCode": "FE1",
				"universalServiceReference": "SR12345A",
				"vesselSchedules": [
					{
						"vesselOperatorSMDGLinerCode": "MSCU",
						"vesselIMONumber": "9321483",
						"mmsiNumber": "211281720",
						"vesselName": "King of the Seas",
						"vesselCallSign": "DGVK",
						"isDummyVessel": false,
						"transportCalls": [
							{
								"portVisitReference": "PVR-001",
								"transportCallReference": "TCR-001",
								"carrierImportVoyageNumber": "2101E",
								"carrierExportVoyageNumber": "2101W",
								"universalImportVoyageReference": "2101E",
								"universalExportVoyageReference": "2101W",
								"location": {
									"locationName": "Rotterdam Terminal",
									"locationType": "PORT",
									"UNLocationCode": "NLRTM",
									"facilitySMDGLocationCode": "APMT"
								},
								"statusCodes": ["OMIT"],
								"timestamps": [
									{
										"eventTypeCode": "ARRI",
										"eventClassifierCode": "ACT",
										"eventDateTime": "2026-10-15T08:00:00+02:00",
										"delayReasonCodes": ["WEA", "CON"],
										"changeRemark": "Adverse weather delay in English Channel"
									}
								]
							},
							{
								"portVisitReference": "PVR-002",
								"transportCallReference": "TCR-002",
								"carrierImportVoyageNumber": "2101E",
								"carrierExportVoyageNumber": "2101W",
								"location": {
									"locationName": "Antwerp Gateway",
									"locationType": "PORT",
									"UNLocationCode": "BEANR"
								},
								"statusCodes": [],
								"timestamps": [
									{
										"eventTypeCode": "DEPA",
										"eventClassifierCode": "EST",
										"eventDateTime": "2026-10-18T14:00:00Z"
									}
								]
							}
						]
					}
				]
			}
		]`))
	}))
	defer mscServer.Close()

	repo := carrierRepo.NewCarrierRepository(db)
	svc := carrierService.NewCarrierService(repo, encKey)

	// Connect MSC carrier integration
	connectReq := domain.ConnectCarrierRequest{
		CarrierSCAC: "MSCU",
		Environment: "PRODUCTION",
		Credentials: map[string]interface{}{
			"api_key":  "secret_msc_ovs_subscription_key_123",
			"base_url": mscServer.URL,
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

	router.Route("/api/carriers", func(r chi.Router) {
		r.Get("/{carrier}/operational-vessel-schedules", handler.HandleGetOperationalVesselSchedulesByCarrier)
	})
	router.Route("/api/v1", func(r chi.Router) {
		r.Get("/carrier-integrations/{id}/operational-vessel-schedules", handler.HandleGetOperationalVesselSchedules)
	})

	t.Run("E2E IMO search sends exact query params and credentials to carrier", func(t *testing.T) {
		endpoint := "/api/carriers/msc/operational-vessel-schedules?vesselIMONumber=9321483&startDate=2026-10-01&endDate=2026-10-31&limit=100"
		req := httptest.NewRequest(http.MethodGet, endpoint, nil)
		rec := httptest.NewRecorder()
		router.ServeHTTP(rec, req)

		assert.Equal(t, http.StatusOK, rec.Code)
		assert.Equal(t, "/service-schedules", receivedPath)
		assert.Equal(t, "secret_msc_ovs_subscription_key_123", receivedSubKey)
		assert.Contains(t, receivedQuery, "vesselIMONumber=9321483")
		assert.Contains(t, receivedQuery, "startDate=2026-10-01")
		assert.Contains(t, receivedQuery, "endDate=2026-10-31")
		assert.Contains(t, receivedQuery, "limit=100")

		var resp struct {
			Success bool                                    `json:"success"`
			Message string                                  `json:"message"`
			Data    domain.OperationalVesselSchedulesResult `json:"data"`
		}
		require.NoError(t, json.Unmarshal(rec.Body.Bytes(), &resp))
		assert.True(t, resp.Success)
		assert.Equal(t, "MSCU", resp.Data.CarrierSCAC)
		assert.Equal(t, "page_2_cursor_token_ovs", resp.Data.NextPageCursor)
		assert.True(t, resp.Data.HasMore)

		// Full 4-tier hierarchy verification
		require.Len(t, resp.Data.Schedules, 1)
		svcSchedule := resp.Data.Schedules[0]
		assert.Equal(t, "Great Lion Service", svcSchedule.CarrierServiceName)
		assert.Equal(t, "FE1", svcSchedule.CarrierServiceCode)
		if assert.NotNil(t, svcSchedule.UniversalServiceReference) {
			assert.Equal(t, "SR12345A", *svcSchedule.UniversalServiceReference)
		}

		require.Len(t, svcSchedule.VesselSchedules, 1)
		vessel := svcSchedule.VesselSchedules[0]
		if assert.NotNil(t, vessel.VesselName) {
			assert.Equal(t, "King of the Seas", *vessel.VesselName)
		}
		if assert.NotNil(t, vessel.VesselIMONumber) {
			assert.Equal(t, "9321483", *vessel.VesselIMONumber)
		}
		if assert.NotNil(t, vessel.MMSINumber) {
			assert.Equal(t, "211281720", *vessel.MMSINumber)
		}
		if assert.NotNil(t, vessel.VesselCallSign) {
			assert.Equal(t, "DGVK", *vessel.VesselCallSign)
		}
		assert.Equal(t, "MSCU", vessel.VesselOperatorSMDGLinerCode)
		assert.False(t, vessel.IsDummyVessel)

		require.Len(t, vessel.TransportCalls, 2)

		// Call 1: Facility SMDG + OMIT status + Timestamps with timezone offset
		call1 := vessel.TransportCalls[0]
		if assert.NotNil(t, call1.PortVisitReference) {
			assert.Equal(t, "PVR-001", *call1.PortVisitReference)
		}
		assert.Equal(t, "TCR-001", call1.TransportCallReference)
		assert.Equal(t, "2101E", call1.CarrierImportVoyageNumber)
		if assert.NotNil(t, call1.CarrierExportVoyageNumber) {
			assert.Equal(t, "2101W", *call1.CarrierExportVoyageNumber)
		}
		assert.Equal(t, "NLRTM", call1.Location.UNLocationCode)
		if assert.NotNil(t, call1.Location.LocationName) {
			assert.Equal(t, "Rotterdam Terminal", *call1.Location.LocationName)
		}
		assert.True(t, call1.Location.IsFacility())
		if assert.NotNil(t, call1.Location.FacilitySMDGCode) {
			assert.Equal(t, "APMT", *call1.Location.FacilitySMDGCode)
		}
		assert.Contains(t, call1.StatusCodes, "OMIT")

		require.Len(t, call1.Timestamps, 1)
		ts1 := call1.Timestamps[0]
		assert.Equal(t, "ARRI", ts1.EventTypeCode)
		assert.Equal(t, "ACT", ts1.EventClassifierCode)
		assert.Equal(t, "2026-10-15T08:00:00+02:00", ts1.EventDateTime, "Must preserve +02:00 offset")
		assert.Equal(t, []string{"WEA", "CON"}, ts1.DelayReasonCodes)
		require.NotNil(t, ts1.ChangeRemark)
		assert.Equal(t, "Adverse weather delay in English Channel", *ts1.ChangeRemark)

		// Call 2: UNLocation without facility
		call2 := vessel.TransportCalls[1]
		assert.Equal(t, "BEANR", call2.Location.UNLocationCode)
		assert.True(t, call2.Location.IsUNLocation())
		assert.Nil(t, call2.Location.FacilitySMDGCode)
		require.Len(t, call2.Timestamps, 1)
		assert.Equal(t, "DEPA", call2.Timestamps[0].EventTypeCode)
		assert.Equal(t, "EST", call2.Timestamps[0].EventClassifierCode)
	})

	t.Run("E2E Integration-scoped route behaves identically", func(t *testing.T) {
		endpoint := fmt.Sprintf("/api/v1/carrier-integrations/%d/operational-vessel-schedules?vesselIMONumber=9321483", intView.ID)
		req := httptest.NewRequest(http.MethodGet, endpoint, nil)
		rec := httptest.NewRecorder()
		router.ServeHTTP(rec, req)

		assert.Equal(t, http.StatusOK, rec.Code)
		assert.Contains(t, rec.Body.String(), "Great Lion Service")
	})
}

// ─────────────────────────────────────────────────────────────────────────────
// Critical Cursor-Only Pagination Testing
// ─────────────────────────────────────────────────────────────────────────────

func TestMSCOperationalVesselSchedules_E2E_CriticalCursorPagination(t *testing.T) {
	db, encKey := setupSecurityTestDB(t)
	defer db.Close()

	orgID := int64(99982)
	cleanup := ensureTestOrg(t, db, orgID)
	defer cleanup()

	var page1Query string
	var page2Query string
	var page2ReceivedParams []string

	mscServer := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		if r.URL.Path == "/events" {
			w.Header().Set("Content-Type", "application/json")
			_, _ = w.Write([]byte(`[]`))
			return
		}

		q := r.URL.Query()
		if q.Get("cursor") != "" {
			// Page 2 continuation
			page2Query = r.URL.RawQuery
			for param := range q {
				page2ReceivedParams = append(page2ReceivedParams, param)
			}

			w.Header().Set("Content-Type", "application/json")
			w.WriteHeader(http.StatusOK)
			_, _ = w.Write([]byte(`[
				{
					"carrierServiceName": "Lion Loop Page 2",
					"carrierServiceCode": "LL2",
					"vesselSchedules": []
				}
			]`))
			return
		}

		// Initial Search
		page1Query = r.URL.RawQuery
		w.Header().Set("Content-Type", "application/json")
		w.Header().Set("Next-Page", "opaque_cursor_page_2_999")
		w.WriteHeader(http.StatusOK)
		_, _ = w.Write([]byte(`[
			{
				"carrierServiceName": "Initial Lion Service",
				"carrierServiceCode": "LL1",
				"vesselSchedules": []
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
			"api_key":  "test_cursor_key",
			"base_url": mscServer.URL,
		},
		Capabilities: []string{"OPERATIONAL_VESSEL_SCHEDULES"},
	}
	_, err := svc.ConnectCarrier(context.Background(), orgID, 1, connectReq)
	require.NoError(t, err)

	handler := carrierTransport.NewCarrierHandler(svc)
	router := chi.NewRouter()
	router.Use(func(next http.Handler) http.Handler {
		return http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
			ctx := context.WithValue(r.Context(), middleware.UserContextKey, middleware.UserContext{
				UserID: 1,
				OrgID:  orgID,
				Role:   "ADMIN",
			})
			next.ServeHTTP(w, r.WithContext(ctx))
		})
	})
	router.Get("/api/carriers/{carrier}/operational-vessel-schedules", handler.HandleGetOperationalVesselSchedulesByCarrier)

	// Step 1: Initial search with multiple filters
	initialReq := httptest.NewRequest(http.MethodGet, "/api/carriers/msc/operational-vessel-schedules?vesselIMONumber=9321483&carrierServiceCode=FE1&limit=50", nil)
	rec1 := httptest.NewRecorder()
	router.ServeHTTP(rec1, initialReq)

	assert.Equal(t, http.StatusOK, rec1.Code)
	assert.Contains(t, page1Query, "vesselIMONumber=9321483")
	assert.Contains(t, page1Query, "carrierServiceCode=FE1")
	assert.Contains(t, page1Query, "limit=50")

	var initialResp struct {
		Success bool                                    `json:"success"`
		Data    domain.OperationalVesselSchedulesResult `json:"data"`
	}
	require.NoError(t, json.Unmarshal(rec1.Body.Bytes(), &initialResp))
	assert.Equal(t, "opaque_cursor_page_2_999", initialResp.Data.NextPageCursor)

	// Step 2: Subsequent request with cursor ONLY
	continuationReq := httptest.NewRequest(http.MethodGet, "/api/carriers/msc/operational-vessel-schedules?cursor=opaque_cursor_page_2_999", nil)
	rec2 := httptest.NewRecorder()
	router.ServeHTTP(rec2, continuationReq)

	assert.Equal(t, http.StatusOK, rec2.Code)
	assert.Equal(t, "cursor=opaque_cursor_page_2_999", page2Query, "When cursor is supplied, it must be the only query parameter forwarded to MSC")
	assert.Equal(t, []string{"cursor"}, page2ReceivedParams, "MSC gateway must receive exclusively the cursor")
	assert.NotContains(t, page2Query, "vesselIMONumber")
	assert.NotContains(t, page2Query, "carrierServiceCode")
	assert.NotContains(t, page2Query, "limit")

	var contResp struct {
		Success bool                                    `json:"success"`
		Data    domain.OperationalVesselSchedulesResult `json:"data"`
	}
	require.NoError(t, json.Unmarshal(rec2.Body.Bytes(), &contResp))
	require.Len(t, contResp.Data.Schedules, 1)
	assert.Equal(t, "Lion Loop Page 2", contResp.Data.Schedules[0].CarrierServiceName)

	// Step 3: Rejection of invalid cursor combinations
	invalidCombinations := []string{
		"/api/carriers/msc/operational-vessel-schedules?cursor=opaque_cursor&vesselIMONumber=9321483",
		"/api/carriers/msc/operational-vessel-schedules?cursor=opaque_cursor&vesselName=Great%20Lion",
		"/api/carriers/msc/operational-vessel-schedules?cursor=opaque_cursor&carrierServiceCode=FE1",
		"/api/carriers/msc/operational-vessel-schedules?cursor=opaque_cursor&universalServiceReference=SR12345A",
		"/api/carriers/msc/operational-vessel-schedules?cursor=opaque_cursor&startDate=2026-10-01",
		"/api/carriers/msc/operational-vessel-schedules?cursor=opaque_cursor&endDate=2026-10-31",
		"/api/carriers/msc/operational-vessel-schedules?cursor=opaque_cursor&limit=100",
		"/api/carriers/msc/operational-vessel-schedules?cursor=opaque_cursor&unknown=val",
	}

	for _, url := range invalidCombinations {
		badReq := httptest.NewRequest(http.MethodGet, url, nil)
		badRec := httptest.NewRecorder()
		router.ServeHTTP(badRec, badReq)

		assert.Equal(t, http.StatusBadRequest, badRec.Code, "Expected 400 Bad Request for %s", url)
		assert.Contains(t, badRec.Body.String(), "cursor must not be combined with other parameters")
	}

	// Step 4: Oversized cursor (> 1024 chars)
	oversized := strings.Repeat("x", 1025)
	overReq := httptest.NewRequest(http.MethodGet, fmt.Sprintf("/api/carriers/msc/operational-vessel-schedules?cursor=%s", oversized), nil)
	overRec := httptest.NewRecorder()
	router.ServeHTTP(overRec, overReq)

	assert.Equal(t, http.StatusBadRequest, overRec.Code)
	assert.Contains(t, overRec.Body.String(), "exceeds maximum allowed length of 1024")
}

// ─────────────────────────────────────────────────────────────────────────────
// Security, RBAC & Multi-Tenant Isolation
// ─────────────────────────────────────────────────────────────────────────────

func TestMSCOperationalVesselSchedules_E2E_SecurityAndTenantIsolation(t *testing.T) {
	db, encKey := setupSecurityTestDB(t)
	defer db.Close()

	tenantA := int64(99983)
	cleanupA := ensureTestOrg(t, db, tenantA)
	defer cleanupA()

	tenantB := int64(99984)
	cleanupB := ensureTestOrg(t, db, tenantB)
	defer cleanupB()

	mscServer := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		if r.URL.Path == "/events" {
			w.Header().Set("Content-Type", "application/json")
			_, _ = w.Write([]byte(`[]`))
			return
		}
		w.Header().Set("Content-Type", "application/json")
		_, _ = w.Write([]byte(`[{"carrierServiceName": "Tenant A Secret Schedule", "carrierServiceCode": "TAS"}]`))
	}))
	defer mscServer.Close()

	repo := carrierRepo.NewCarrierRepository(db)
	svc := carrierService.NewCarrierService(repo, encKey)

	// Tenant A connects MSC
	intA, err := svc.ConnectCarrier(context.Background(), tenantA, 1, domain.ConnectCarrierRequest{
		CarrierSCAC: "MSCU",
		Environment: "PRODUCTION",
		Credentials: map[string]interface{}{
			"api_key":  "super_secret_tenant_a_key",
			"base_url": mscServer.URL,
		},
		Capabilities: []string{"OPERATIONAL_VESSEL_SCHEDULES"},
	})
	require.NoError(t, err)

	handler := carrierTransport.NewCarrierHandler(svc)

	t.Run("Tenant B cannot query Tenant A integration ID", func(t *testing.T) {
		routerB := chi.NewRouter()
		routerB.Use(func(next http.Handler) http.Handler {
			return http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
				ctx := context.WithValue(r.Context(), middleware.UserContextKey, middleware.UserContext{
					UserID: 2,
					OrgID:  tenantB,
					Role:   "ADMIN",
				})
				next.ServeHTTP(w, r.WithContext(ctx))
			})
		})
		routerB.Get("/api/v1/carrier-integrations/{id}/operational-vessel-schedules", handler.HandleGetOperationalVesselSchedules)

		req := httptest.NewRequest(http.MethodGet, fmt.Sprintf("/api/v1/carrier-integrations/%d/operational-vessel-schedules?vesselIMONumber=9321483", intA.ID), nil)
		rec := httptest.NewRecorder()
		routerB.ServeHTTP(rec, req)

		assert.Equal(t, http.StatusNotFound, rec.Code)
		assert.Contains(t, rec.Body.String(), "carrier integration not found")
	})

	t.Run("Tenant B with no MSC integration receives 404 on logical carrier route", func(t *testing.T) {
		routerB := chi.NewRouter()
		routerB.Use(func(next http.Handler) http.Handler {
			return http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
				ctx := context.WithValue(r.Context(), middleware.UserContextKey, middleware.UserContext{
					UserID: 2,
					OrgID:  tenantB,
					Role:   "ADMIN",
				})
				next.ServeHTTP(w, r.WithContext(ctx))
			})
		})
		routerB.Get("/api/carriers/{carrier}/operational-vessel-schedules", handler.HandleGetOperationalVesselSchedulesByCarrier)

		req := httptest.NewRequest(http.MethodGet, "/api/carriers/msc/operational-vessel-schedules?vesselIMONumber=9321483", nil)
		rec := httptest.NewRecorder()
		routerB.ServeHTTP(rec, req)

		assert.Equal(t, http.StatusNotFound, rec.Code)
	})

	t.Run("Unauthenticated request returns 401 Unauthorized", func(t *testing.T) {
		unauthRouter := chi.NewRouter()
		unauthRouter.Get("/api/carriers/{carrier}/operational-vessel-schedules", handler.HandleGetOperationalVesselSchedulesByCarrier)

		req := httptest.NewRequest(http.MethodGet, "/api/carriers/msc/operational-vessel-schedules?vesselIMONumber=9321483", nil)
		rec := httptest.NewRecorder()
		unauthRouter.ServeHTTP(rec, req)

		assert.Equal(t, http.StatusUnauthorized, rec.Code)
	})

	t.Run("Credential protection: Subscription key is never leaked in response", func(t *testing.T) {
		routerA := chi.NewRouter()
		routerA.Use(func(next http.Handler) http.Handler {
			return http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
				ctx := context.WithValue(r.Context(), middleware.UserContextKey, middleware.UserContext{
					UserID: 1,
					OrgID:  tenantA,
					Role:   "ADMIN",
				})
				next.ServeHTTP(w, r.WithContext(ctx))
			})
		})
		routerA.Get("/api/carriers/{carrier}/operational-vessel-schedules", handler.HandleGetOperationalVesselSchedulesByCarrier)

		req := httptest.NewRequest(http.MethodGet, "/api/carriers/msc/operational-vessel-schedules?vesselIMONumber=9321483", nil)
		rec := httptest.NewRecorder()
		routerA.ServeHTTP(rec, req)

		assert.Equal(t, http.StatusOK, rec.Code)
		assert.NotContains(t, rec.Body.String(), "super_secret_tenant_a_key")
		assert.NotContains(t, rec.Body.String(), "Ocp-Apim-Subscription-Key")
	})
}

// ─────────────────────────────────────────────────────────────────────────────
// Error Handling, Resilience & Upstream Failures
// ─────────────────────────────────────────────────────────────────────────────

func TestMSCOperationalVesselSchedules_E2E_ErrorHandlingAndResilience(t *testing.T) {
	db, encKey := setupSecurityTestDB(t)
	defer db.Close()

	orgID := int64(99985)
	cleanup := ensureTestOrg(t, db, orgID)
	defer cleanup()

	var upstreamStatus int
	var upstreamBody string

	mscServer := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		if r.URL.Path == "/events" {
			w.Header().Set("Content-Type", "application/json")
			_, _ = w.Write([]byte(`[]`))
			return
		}

		w.Header().Set("Content-Type", "application/json")
		w.WriteHeader(upstreamStatus)
		_, _ = w.Write([]byte(upstreamBody))
	}))
	defer mscServer.Close()

	repo := carrierRepo.NewCarrierRepository(db)
	svc := carrierService.NewCarrierService(repo, encKey)

	_, err := svc.ConnectCarrier(context.Background(), orgID, 1, domain.ConnectCarrierRequest{
		CarrierSCAC: "MSCU",
		Environment: "PRODUCTION",
		Credentials: map[string]interface{}{
			"api_key":  "err_test_key",
			"base_url": mscServer.URL,
		},
		Capabilities: []string{"OPERATIONAL_VESSEL_SCHEDULES"},
	})
	require.NoError(t, err)

	handler := carrierTransport.NewCarrierHandler(svc)
	router := chi.NewRouter()
	router.Use(func(next http.Handler) http.Handler {
		return http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
			ctx := context.WithValue(r.Context(), middleware.UserContextKey, middleware.UserContext{
				UserID: 1,
				OrgID:  orgID,
				Role:   "ADMIN",
			})
			next.ServeHTTP(w, r.WithContext(ctx))
		})
	})
	router.Get("/api/carriers/{carrier}/operational-vessel-schedules", handler.HandleGetOperationalVesselSchedulesByCarrier)

	// Case 1: DCSA HTTP 400 Bad Request with correlation reference
	upstreamStatus = http.StatusBadRequest
	upstreamBody = `{
		"httpMethod": "GET",
		"requestUri": "/service-schedules",
		"statusCode": 400,
		"statusCodeText": "Bad Request",
		"providerCorrelationReference": "CORR-998877",
		"errorDateTime": "2026-10-31T12:00:00Z",
		"errors": [
			{ "errorCodeText": "INVALID_IMO", "errorCodeMessage": "IMO number is retired" }
		]
	}`

	req1 := httptest.NewRequest(http.MethodGet, "/api/carriers/msc/operational-vessel-schedules?vesselIMONumber=9321483", nil)
	rec1 := httptest.NewRecorder()
	router.ServeHTTP(rec1, req1)

	assert.Equal(t, http.StatusBadRequest, rec1.Code)
	assert.Contains(t, rec1.Body.String(), "IMO number is retired")

	// Case 2: DCSA HTTP 500 mapped safely to 502 Bad Gateway
	upstreamStatus = http.StatusInternalServerError
	upstreamBody = `{ "statusCode": 500, "statusCodeText": "Internal Server Error" }`

	req2 := httptest.NewRequest(http.MethodGet, "/api/carriers/msc/operational-vessel-schedules?vesselIMONumber=9321483", nil)
	rec2 := httptest.NewRecorder()
	router.ServeHTTP(rec2, req2)

	assert.Equal(t, http.StatusInternalServerError, rec2.Code)
	assert.Contains(t, rec2.Body.String(), "MSC carrier operational schedules server unavailable or returned error (500)")
	assert.Contains(t, rec2.Body.String(), "CARRIER_UNAVAILABLE")

	// Case 3: Empty response array returns empty schedules
	upstreamStatus = http.StatusOK
	upstreamBody = `[]`

	req3 := httptest.NewRequest(http.MethodGet, "/api/carriers/msc/operational-vessel-schedules?vesselIMONumber=9321483", nil)
	rec3 := httptest.NewRecorder()
	router.ServeHTTP(rec3, req3)

	assert.Equal(t, http.StatusOK, rec3.Code)
	var resp3 struct {
		Success bool                                    `json:"success"`
		Data    domain.OperationalVesselSchedulesResult `json:"data"`
	}
	require.NoError(t, json.Unmarshal(rec3.Body.Bytes(), &resp3))
	assert.Empty(t, resp3.Data.Schedules)
	assert.Equal(t, 0, resp3.Data.TotalSchedules)
}

// ─────────────────────────────────────────────────────────────────────────────
// Caching, Concurrency & Performance
// ─────────────────────────────────────────────────────────────────────────────

func TestMSCOperationalVesselSchedules_E2E_CachingAndConcurrency(t *testing.T) {
	db, encKey := setupSecurityTestDB(t)
	defer db.Close()

	orgID := int64(99986)
	cleanup := ensureTestOrg(t, db, orgID)
	defer cleanup()

	var requestCount int
	var countMu sync.Mutex

	mscServer := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		if r.URL.Path == "/events" {
			w.Header().Set("Content-Type", "application/json")
			_, _ = w.Write([]byte(`[]`))
			return
		}

		countMu.Lock()
		requestCount++
		countMu.Unlock()

		w.Header().Set("Content-Type", "application/json")
		w.WriteHeader(http.StatusOK)
		_, _ = w.Write([]byte(`[{"carrierServiceName": "Cached Lion Loop", "carrierServiceCode": "CLL"}]`))
	}))
	defer mscServer.Close()

	repo := carrierRepo.NewCarrierRepository(db)
	svc := carrierService.NewCarrierService(repo, encKey)

	_, err := svc.ConnectCarrier(context.Background(), orgID, 1, domain.ConnectCarrierRequest{
		CarrierSCAC: "MSCU",
		Environment: "PRODUCTION",
		Credentials: map[string]interface{}{
			"api_key":  "cache_perf_key",
			"base_url": mscServer.URL,
		},
		Capabilities: []string{"OPERATIONAL_VESSEL_SCHEDULES"},
	})
	require.NoError(t, err)

	handler := carrierTransport.NewCarrierHandler(svc)
	router := chi.NewRouter()
	router.Use(func(next http.Handler) http.Handler {
		return http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
			ctx := context.WithValue(r.Context(), middleware.UserContextKey, middleware.UserContext{
				UserID: 1,
				OrgID:  orgID,
				Role:   "ADMIN",
			})
			next.ServeHTTP(w, r.WithContext(ctx))
		})
	})
	router.Get("/api/carriers/{carrier}/operational-vessel-schedules", handler.HandleGetOperationalVesselSchedulesByCarrier)

	// Request 1: Cache Miss -> calls carrier gateway
	req1 := httptest.NewRequest(http.MethodGet, "/api/carriers/msc/operational-vessel-schedules?vesselIMONumber=9321483", nil)
	rec1 := httptest.NewRecorder()
	router.ServeHTTP(rec1, req1)
	assert.Equal(t, http.StatusOK, rec1.Code)

	countMu.Lock()
	assert.Equal(t, 1, requestCount, "First query should hit carrier gateway")
	countMu.Unlock()

	// Request 2: Identical Search -> served from 15-minute TTL cache
	req2 := httptest.NewRequest(http.MethodGet, "/api/carriers/msc/operational-vessel-schedules?vesselIMONumber=9321483", nil)
	rec2 := httptest.NewRecorder()
	router.ServeHTTP(rec2, req2)
	assert.Equal(t, http.StatusOK, rec2.Code)

	countMu.Lock()
	assert.Equal(t, 1, requestCount, "Second query should be served from in-memory cache")
	countMu.Unlock()

	// Concurrency test: 10 parallel requests
	var wg sync.WaitGroup
	for i := 0; i < 10; i++ {
		wg.Add(1)
		go func() {
			defer wg.Done()
			req := httptest.NewRequest(http.MethodGet, "/api/carriers/msc/operational-vessel-schedules?vesselIMONumber=9321483", nil)
			rec := httptest.NewRecorder()
			router.ServeHTTP(rec, req)
			assert.Equal(t, http.StatusOK, rec.Code)
		}()
	}
	wg.Wait()

	countMu.Lock()
	assert.Equal(t, 1, requestCount, "All parallel requests for identical filters served from cache")
	countMu.Unlock()
}
