package carrier_test

import (
	"context"
	"encoding/json"
	"fmt"
	"net/http"
	"net/http/httptest"
	"strings"
	"sync"
	"sync/atomic"
	"testing"
	"time"

	"github.com/go-chi/chi/v5"
	"github.com/stretchr/testify/assert"
	"github.com/stretchr/testify/require"

	"github.com/freel/backend/internal/carrier/domain"
	carrierRepo "github.com/freel/backend/internal/carrier/repository"
	carrierService "github.com/freel/backend/internal/carrier/service"
	carrierTransport "github.com/freel/backend/internal/carrier/transport"
	"github.com/freel/backend/internal/common/crypto"
	"github.com/freel/backend/internal/middleware"
)

// ─────────────────────────────────────────────────────────────────────────────
// In-Memory Consumption Repository for End-to-End Integration & Security
// ─────────────────────────────────────────────────────────────────────────────

type consumptionMemoryRepo struct {
	*inMemoryCarrierRepo
	mu           sync.RWMutex
	snapshots    map[string]domain.ConsumptionSnapshotRecord
	endpoints    map[int64][]domain.APIEndpointMetricRecord
	syncMetadata map[string]domain.ConsumptionSyncMetadataRecord
	snapCounter  int64
	endCounter   int64
	metaCounter  int64
}

func newConsumptionMemoryRepo() *consumptionMemoryRepo {
	return &consumptionMemoryRepo{
		inMemoryCarrierRepo: newInMemoryCarrierRepo(),
		snapshots:           make(map[string]domain.ConsumptionSnapshotRecord),
		endpoints:           make(map[int64][]domain.APIEndpointMetricRecord),
		syncMetadata:        make(map[string]domain.ConsumptionSyncMetadataRecord),
	}
}

func (r *consumptionMemoryRepo) SaveConsumptionSnapshot(ctx context.Context, snapshot *domain.ConsumptionSnapshotRecord) error {
	r.mu.Lock()
	defer r.mu.Unlock()

	var sDate, eDate string
	if snapshot.StartDate != nil {
		sDate = *snapshot.StartDate
	}
	if snapshot.EndDate != nil {
		eDate = *snapshot.EndDate
	}

	key := fmt.Sprintf("%d:%s:%s:%s:%s:%s",
		snapshot.OrgID, snapshot.CarrierCode, snapshot.ReportingSource, snapshot.Period, sDate, eDate)

	now := time.Now().UTC()
	if snapshot.FetchedAt.IsZero() {
		snapshot.FetchedAt = now
	}
	if existing, ok := r.snapshots[key]; ok {
		snapshot.ID = existing.ID
		snapshot.CreatedAt = existing.CreatedAt
		snapshot.UpdatedAt = now
	} else {
		r.snapCounter++
		snapshot.ID = r.snapCounter
		snapshot.CreatedAt = now
		snapshot.UpdatedAt = now
	}

	r.snapshots[key] = *snapshot
	return nil
}

func (r *consumptionMemoryRepo) GetConsumptionSnapshot(ctx context.Context, orgID int64, carrierCode string, source domain.ReportingSource, period domain.ConsumptionPeriod, startDate, endDate *string) (*domain.ConsumptionSnapshotRecord, error) {
	r.mu.RLock()
	defer r.mu.RUnlock()

	for _, snap := range r.snapshots {
		if snap.OrgID == orgID && strings.EqualFold(snap.CarrierCode, carrierCode) && snap.ReportingSource == source && snap.Period == period {
			if period == domain.PeriodCustom {
				if startDate != nil && (snap.StartDate == nil || *snap.StartDate != *startDate) {
					continue
				}
				if endDate != nil && (snap.EndDate == nil || *snap.EndDate != *endDate) {
					continue
				}
			}
			cp := snap
			return &cp, nil
		}
	}
	return nil, carrierRepo.ErrNotFound
}

func (r *consumptionMemoryRepo) ListConsumptionSnapshots(ctx context.Context, orgID int64, filter domain.ConsumptionFilter) ([]domain.ConsumptionSnapshotRecord, error) {
	r.mu.RLock()
	defer r.mu.RUnlock()

	var list []domain.ConsumptionSnapshotRecord
	for _, snap := range r.snapshots {
		if snap.OrgID == orgID {
			if filter.Period != "" && snap.Period != filter.Period {
				continue
			}
			if filter.Carrier != "" && snap.CarrierCode != filter.Carrier {
				continue
			}
			list = append(list, snap)
		}
	}
	return list, nil
}

func (r *consumptionMemoryRepo) ListEndpointMetrics(ctx context.Context, orgID int64, filter domain.ConsumptionFilter) ([]domain.APIEndpointMetricRecord, error) {
	r.mu.RLock()
	defer r.mu.RUnlock()

	var all []domain.APIEndpointMetricRecord
	for _, snap := range r.snapshots {
		if snap.OrgID == orgID {
			if filter.Period != "" && snap.Period != filter.Period {
				continue
			}
			if filter.Carrier != "" && snap.CarrierCode != filter.Carrier {
				continue
			}
			all = append(all, snap.Endpoints...)
		}
	}
	return all, nil
}

func (r *consumptionMemoryRepo) UpdateConsumptionSyncMetadata(ctx context.Context, meta *domain.ConsumptionSyncMetadataRecord) error {
	r.mu.Lock()
	defer r.mu.Unlock()

	key := fmt.Sprintf("%d:%s:%s", meta.OrgID, meta.CarrierCode, meta.ReportingSource)
	now := time.Now().UTC()

	meta.UpdatedAt = now
	if existing, ok := r.syncMetadata[key]; ok {
		meta.ID = existing.ID
		meta.CreatedAt = existing.CreatedAt
	} else {
		r.metaCounter++
		meta.ID = r.metaCounter
		meta.CreatedAt = now
	}

	r.syncMetadata[key] = *meta
	return nil
}

func (r *consumptionMemoryRepo) GetConsumptionSyncMetadata(ctx context.Context, orgID int64, carrierCode string, source domain.ReportingSource) (*domain.ConsumptionSyncMetadataRecord, error) {
	r.mu.RLock()
	defer r.mu.RUnlock()

	key := fmt.Sprintf("%d:%s:%s", orgID, carrierCode, source)
	if meta, ok := r.syncMetadata[key]; ok {
		cp := meta
		return &cp, nil
	}
	return nil, carrierRepo.ErrNotFound
}

func (r *consumptionMemoryRepo) ListConsumptionSyncMetadata(ctx context.Context, orgID int64) ([]domain.ConsumptionSyncMetadataRecord, error) {
	r.mu.RLock()
	defer r.mu.RUnlock()

	var res []domain.ConsumptionSyncMetadataRecord
	for _, meta := range r.syncMetadata {
		if meta.OrgID == orgID {
			res = append(res, meta)
		}
	}
	return res, nil
}

// ─────────────────────────────────────────────────────────────────────────────
// E2E Test Fixtures & Setup Helpers
// ─────────────────────────────────────────────────────────────────────────────

func setupConsumptionE2E(t *testing.T, mscServerURL string, orgID int64) (*consumptionMemoryRepo, carrierService.CarrierService, *chi.Mux) {
	repo := newConsumptionMemoryRepo()
	svc := carrierService.NewCarrierService(repo, testEncryptionKey)

	// Encrypted credentials for MSC with reporting base URL pointing to test mock server
	creds := map[string]interface{}{
		"api_key":      "ocp-apim-test-key-reporting-999",
		"base_url":     mscServerURL,
		"route_family": "STANDARD",
		"api_version":  "1",
	}
	credBytes, err := json.Marshal(creds)
	require.NoError(t, err)

	encCreds, err := crypto.Encrypt(string(credBytes), testEncryptionKey)
	require.NoError(t, err)

	cName := "MSC Mediterranean Shipping Company"
	capsJSON := `["REPORTING","REFERENTIAL","JUST_IN_TIME","CONTRACT_RATES","TRACKING","COMMERCIAL_SCHEDULES"]`
	mscIntegration := &domain.CarrierIntegration{
		OrgID:                orgID,
		CarrierSCAC:          "MSCU",
		CarrierName:          &cName,
		Environment:          domain.EnvProduction,
		EncryptedCredentials: &encCreds,
		CapabilitiesJSON:     &capsJSON,
		Capabilities: []domain.Capability{
			domain.CapReporting,
			domain.CapReferential,
			domain.CapJustInTime,
			domain.CapContractRates,
			domain.CapTracking,
			domain.CapCommercialSchedules,
		},
		ConnectionStatus: domain.StatusConnected,
		IsEnabled:        true,
	}
	err = repo.CreateIntegration(context.Background(), mscIntegration)
	require.NoError(t, err)

	// Also add Maersk integration (Observed Internal telemetry only)
	mName := "Maersk Line"
	maerskIntegration := &domain.CarrierIntegration{
		OrgID:            orgID,
		CarrierSCAC:      "MAEU",
		CarrierName:      &mName,
		Environment:      domain.EnvProduction,
		ConnectionStatus: domain.StatusConnected,
		IsEnabled:        true,
		Capabilities:     []domain.Capability{domain.CapTracking, domain.CapBooking},
	}
	err = repo.CreateIntegration(context.Background(), maerskIntegration)
	require.NoError(t, err)

	handler := carrierTransport.NewCarrierHandler(svc)

	router := chi.NewRouter()
	router.Use(func(next http.Handler) http.Handler {
		return http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
			if r.Header.Get("X-No-Auth") == "true" {
				next.ServeHTTP(w, r)
				return
			}
			role := "ADMIN"
			if r.Header.Get("X-Test-Role") != "" {
				role = r.Header.Get("X-Test-Role")
			}
			reqOrg := orgID
			if r.Header.Get("X-Override-Org-ID") != "" {
				var customOrg int64
				fmt.Sscanf(r.Header.Get("X-Override-Org-ID"), "%d", &customOrg)
				if customOrg != 0 {
					reqOrg = customOrg
				}
			}
			ctx := context.WithValue(r.Context(), middleware.UserContextKey, middleware.UserContext{
				UserID: 1,
				OrgID:  reqOrg,
				Role:   role,
			})
			next.ServeHTTP(w, r.WithContext(ctx))
		})
	})

	// Mount all 7 consumption internal endpoints under /api/v1/carriers
	router.Route("/api/v1/carriers", func(r chi.Router) {
		r.Get("/consumption/overview", handler.HandleGetConsumptionOverview)
		r.Get("/consumption/apis", handler.HandleGetConsumptionAPIBreakdown)
		r.Get("/consumption/sync-status", handler.HandleGetConsumptionSyncStatus)
		r.Get("/{carrier}/consumption", handler.HandleGetCarrierConsumption)
		r.Get("/{carrier}/consumption/apis", handler.HandleGetConsumptionAPIBreakdown)
		r.Get("/{carrier}/consumption/sync-status", handler.HandleGetConsumptionSyncStatus)
		r.Post("/{carrier}/consumption/sync", handler.HandleSyncCarrierConsumption)
	})

	return repo, svc, router
}

// ─────────────────────────────────────────────────────────────────────────────
// Test Suite 1: Full Flow Predefined Periods & Response Normalization
// ─────────────────────────────────────────────────────────────────────────────

func TestMSC_Consumption_E2E_FullFlow_PredefinedPeriods(t *testing.T) {
	var mscCalls int32
	mockMSC := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		atomic.AddInt32(&mscCalls, 1)

		// Assert subscription key in header
		assert.Equal(t, "ocp-apim-test-key-reporting-999", r.Header.Get("Ocp-Apim-Subscription-Key"))

		// Mock response for predefined period CurrentMonth (e.g. GET /report/CurrentMonth or GET /report/4)
		respJSON := `[
			{
				"apiName": "Tracking API",
				"clientId": "msc-client-prod-001",
				"caller": "LogisticsHQ Gateway",
				"totalCount": "60",
				"successCount": "55",
				"percentageOfSuccess": "91.67",
				"failedRequestsCount": "5",
				"percentageOfError": "8.33"
			},
			{
				"apiName": "Booking API",
				"clientId": "msc-client-prod-001",
				"caller": "LogisticsHQ Gateway",
				"totalCount": "40",
				"successCount": "35",
				"percentageOfSuccess": "87.50",
				"failedRequestsCount": "5",
				"percentageOfError": "12.50"
			}
		]`

		w.Header().Set("Content-Type", "application/json")
		w.WriteHeader(http.StatusOK)
		w.Write([]byte(respJSON))
	}))
	defer mockMSC.Close()

	_, _, router := setupConsumptionE2E(t, mockMSC.URL, 100)

	// Step 1: Query MSC carrier consumption for CURRENT_MONTH
	req := httptest.NewRequest(http.MethodGet, "/api/v1/carriers/MSC/consumption?period=CURRENT_MONTH", nil)
	rec := httptest.NewRecorder()
	router.ServeHTTP(rec, req)

	assert.Equal(t, http.StatusOK, rec.Code)

	var res map[string]interface{}
	err := json.Unmarshal(rec.Body.Bytes(), &res)
	require.NoError(t, err)
	assert.True(t, res["success"].(bool))

	data := res["data"].(map[string]interface{})
	assert.Equal(t, "MSC", data["carrier_code"])
	assert.Equal(t, "Mediterranean Shipping Company", data["carrier_name"])
	assert.Equal(t, "PROVIDER_REPORTED", data["reporting_source"])
	assert.Equal(t, float64(100), data["total_requests"])
	assert.Equal(t, float64(90), data["successful_requests"])
	assert.Equal(t, float64(10), data["failed_requests"])
	assert.Equal(t, float64(90), data["success_percentage"])

	endpoints := data["endpoints"].([]interface{})
	require.Len(t, endpoints, 2)

	api0 := endpoints[0].(map[string]interface{})
	assert.Equal(t, "Tracking API", api0["api_name"])
	assert.Equal(t, float64(60), api0["total_count"])
	assert.Equal(t, float64(55), api0["success_count"])
	assert.Equal(t, float64(5), api0["failed_count"])
	assert.Equal(t, float64(91.67), api0["success_percentage"])

	assert.Equal(t, int32(1), atomic.LoadInt32(&mscCalls), "Upstream MSC reporting endpoint should be invoked once")
}

// ─────────────────────────────────────────────────────────────────────────────
// Test Suite 2: Full Flow Custom Date Ranges & Date Validation
// ─────────────────────────────────────────────────────────────────────────────

func TestMSC_Consumption_E2E_FullFlow_CustomDateRange(t *testing.T) {
	mockMSC := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		assert.Equal(t, "/report", r.URL.Path)
		assert.Equal(t, "2026-11-01", r.URL.Query().Get("StartDate"))
		assert.Equal(t, "2026-11-04", r.URL.Query().Get("EndDate"))

		w.Header().Set("Content-Type", "application/json")
		w.WriteHeader(http.StatusOK)
		w.Write([]byte(`[
			{
				"apiName": "Referential API",
				"totalCount": "50",
				"successCount": "48",
				"failedRequestsCount": "2"
			}
		]`))
	}))
	defer mockMSC.Close()

	_, _, router := setupConsumptionE2E(t, mockMSC.URL, 100)

	// Step 1: Query custom date range
	req := httptest.NewRequest(http.MethodGet, "/api/v1/carriers/MSC/consumption?period=CUSTOM&start_date=2026-11-01&end_date=2026-11-04", nil)
	rec := httptest.NewRecorder()
	router.ServeHTTP(rec, req)

	assert.Equal(t, http.StatusOK, rec.Code)
	var res map[string]interface{}
	err := json.Unmarshal(rec.Body.Bytes(), &res)
	require.NoError(t, err)

	data := res["data"].(map[string]interface{})
	assert.Equal(t, float64(50), data["total_requests"])
	assert.Equal(t, float64(48), data["successful_requests"])
	assert.Equal(t, float64(2), data["failed_requests"])
	assert.Equal(t, float64(96), data["success_percentage"])
}

// ─────────────────────────────────────────────────────────────────────────────
// Test Suite 3: Multi-Carrier Heterogeneous Integration & Mathematical Aggregation
// ─────────────────────────────────────────────────────────────────────────────

func TestMSC_Consumption_E2E_MultiCarrier_AggregationAccuracy(t *testing.T) {
	mockMSC := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		w.Header().Set("Content-Type", "application/json")
		w.WriteHeader(http.StatusOK)
		// MSC: 100 requests, 90 success (90.00%)
		w.Write([]byte(`[
			{
				"apiName": "Tracking API",
				"totalCount": "100",
				"successCount": "90",
				"failedRequestsCount": "10",
				"percentageOfSuccess": "90.00"
			}
		]`))
	}))
	defer mockMSC.Close()

	repo, _, router := setupConsumptionE2E(t, mockMSC.URL, 100)

	// Seed observed metrics for Maersk (32 requests, 4 success = 12.50%)
	startDate := "2026-11-01"
	endDate := "2026-11-04"
	maerskSnap := &domain.ConsumptionSnapshotRecord{
		OrgID:              100,
		CarrierCode:        "MAEU",
		ReportingSource:    domain.SourceObservedInternal,
		Period:             domain.PeriodCurrentMonth,
		StartDate:          &startDate,
		EndDate:            &endDate,
		TotalRequests:      32,
		SuccessfulRequests: 4,
		FailedRequests:     28,
		SuccessPercentage:  12.50,
		ErrorPercentage:    87.50,
		SyncStatus:         "SUCCESS",
		FetchedAt:          time.Now().UTC(),
		Endpoints: []domain.APIEndpointMetricRecord{
			{
				OrgID:             100,
				CarrierCode:       "MAEU",
				APIName:           "Track & Trace API",
				TotalCount:        32,
				SuccessCount:      4,
				FailedCount:       28,
				SuccessPercentage: 12.50,
				ErrorPercentage:   87.50,
			},
		},
	}
	err := repo.SaveConsumptionSnapshot(context.Background(), maerskSnap)
	require.NoError(t, err)

	// Execute Consolidated Overview: GET /api/v1/carriers/consumption/overview
	req := httptest.NewRequest(http.MethodGet, "/api/v1/carriers/consumption/overview?period=CURRENT_MONTH", nil)
	rec := httptest.NewRecorder()
	router.ServeHTTP(rec, req)

	assert.Equal(t, http.StatusOK, rec.Code)
	var res map[string]interface{}
	err = json.Unmarshal(rec.Body.Bytes(), &res)
	require.NoError(t, err)

	overview := res["data"].(map[string]interface{})

	// Mathematical Assertions:
	// Total Requests: 100 + 32 = 132
	// Successful Requests: 90 + 4 = 94
	// Failed Requests: 10 + 28 = 38
	assert.Equal(t, float64(132), overview["total_requests"])
	assert.Equal(t, float64(94), overview["successful_requests"])
	assert.Equal(t, float64(38), overview["failed_requests"])

	// STRICT PERCENTAGE CALCULATION:
	// True: (94 / 132) * 100 = 71.21%
	// Naive Average: (90.00 + 12.50) / 2 = 51.25% (MUST NOT BE 51.25%!)
	// Sum of Percentages: 90.00 + 12.50 = 102.50% (MUST NOT BE 102.50%!)
	assert.Equal(t, 71.21, overview["success_percentage"], "Overview success rate MUST strictly equal (94/132)*100 = 71.21%")

	carriers := overview["carrier_summaries"].([]interface{})
	require.Len(t, carriers, 2)

	// Validate Source Tagging
	for _, c := range carriers {
		cm := c.(map[string]interface{})
		if cm["carrier_code"] == "MSC" {
			assert.Equal(t, "PROVIDER_REPORTED", cm["reporting_source"])
			assert.Equal(t, float64(90), cm["success_percentage"])
		} else if cm["carrier_code"] == "MAEU" {
			assert.Equal(t, "OBSERVED_INTERNAL", cm["reporting_source"])
			assert.Equal(t, float64(12.5), cm["success_percentage"])
		}
	}
}

// ─────────────────────────────────────────────────────────────────────────────
// Test Suite 4: Singleflight Deduplication & 3-Tier Caching
// ─────────────────────────────────────────────────────────────────────────────

func TestMSC_Consumption_E2E_CachingAndSingleflight(t *testing.T) {
	var mscCalls int32
	mockMSC := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		atomic.AddInt32(&mscCalls, 1)
		time.Sleep(50 * time.Millisecond) // Simulate upstream network roundtrip

		w.Header().Set("Content-Type", "application/json")
		w.WriteHeader(http.StatusOK)
		w.Write([]byte(`[{"apiName": "Tracking API", "totalCount": "50", "successCount": "50"}]`))
	}))
	defer mockMSC.Close()

	_, _, router := setupConsumptionE2E(t, mockMSC.URL, 100)

	// Test Concurrent Singleflight: 10 concurrent requests for same period
	concurrency := 10
	var wg sync.WaitGroup
	wg.Add(concurrency)

	for i := 0; i < concurrency; i++ {
		go func() {
			defer wg.Done()
			req := httptest.NewRequest(http.MethodGet, "/api/v1/carriers/MSC/consumption?period=CURRENT_MONTH", nil)
			rec := httptest.NewRecorder()
			router.ServeHTTP(rec, req)
			assert.Equal(t, http.StatusOK, rec.Code)
		}()
	}

	wg.Wait()

	// Upstream should have been called ONCE due to singleflight coalescing
	assert.Equal(t, int32(1), atomic.LoadInt32(&mscCalls), "Singleflight MUST coalesce concurrent requests into exactly 1 upstream call")

	// Subsequent request within cache TTL should hit cache (0 additional network calls)
	reqCached := httptest.NewRequest(http.MethodGet, "/api/v1/carriers/MSC/consumption?period=CURRENT_MONTH", nil)
	recCached := httptest.NewRecorder()
	router.ServeHTTP(recCached, reqCached)

	assert.Equal(t, http.StatusOK, recCached.Code)
	assert.Equal(t, int32(1), atomic.LoadInt32(&mscCalls), "Cache hit MUST not invoke upstream carrier APIM")
}

// ─────────────────────────────────────────────────────────────────────────────
// Test Suite 5: On-Demand Synchronization Trigger
// ─────────────────────────────────────────────────────────────────────────────

func TestMSC_Consumption_E2E_OnDemandSync(t *testing.T) {
	var mscCalls int32
	mockMSC := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		atomic.AddInt32(&mscCalls, 1)
		w.Header().Set("Content-Type", "application/json")
		w.WriteHeader(http.StatusOK)
		w.Write([]byte(`[
			{"apiName": "Track & Trace", "totalCount": "25", "successCount": "25"},
			{"apiName": "JIT Events", "totalCount": "15", "successCount": "15"}
		]`))
	}))
	defer mockMSC.Close()

	repo, _, router := setupConsumptionE2E(t, mockMSC.URL, 100)

	// Trigger on-demand sync: POST /api/v1/carriers/MSC/consumption/sync
	req := httptest.NewRequest(http.MethodPost, "/api/v1/carriers/MSC/consumption/sync?period=CURRENT_MONTH", nil)
	rec := httptest.NewRecorder()
	router.ServeHTTP(rec, req)

	assert.Equal(t, http.StatusOK, rec.Code)
	var res map[string]interface{}
	err := json.Unmarshal(rec.Body.Bytes(), &res)
	require.NoError(t, err)

	syncResp := res["data"].(map[string]interface{})
	assert.Equal(t, "MSC", syncResp["carrier_code"])
	assert.Equal(t, "SUCCESS", syncResp["status"])
	assert.Equal(t, float64(40), syncResp["total_requests"])

	// Verify sync metadata updated in DB repository
	meta, err := repo.GetConsumptionSyncMetadata(context.Background(), 100, "MSC", domain.SourceProviderReported)
	require.NoError(t, err)
	require.NotNil(t, meta)
	assert.Equal(t, "SUCCESS", meta.Status)
}

// ─────────────────────────────────────────────────────────────────────────────
// Test Suite 6: Security, Authentication & Role-Based Access Control (RBAC)
// ─────────────────────────────────────────────────────────────────────────────

func TestMSC_Consumption_E2E_Security_AuthenticationAndRBAC(t *testing.T) {
	mockMSC := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		w.WriteHeader(http.StatusOK)
		w.Write([]byte(`[]`))
	}))
	defer mockMSC.Close()

	_, _, router := setupConsumptionE2E(t, mockMSC.URL, 100)

	t.Run("ScenarioB_MissingAuthentication_Returns401", func(t *testing.T) {
		req := httptest.NewRequest(http.MethodGet, "/api/v1/carriers/consumption/overview", nil)
		req.Header.Set("X-No-Auth", "true")
		rec := httptest.NewRecorder()
		router.ServeHTTP(rec, req)

		assert.Equal(t, http.StatusUnauthorized, rec.Code)
	})

	t.Run("ScenarioC_D_NonAdminRoles_RejectedWith403", func(t *testing.T) {
		forbiddenRoles := []string{"CUSTOMER", "SHIPPER", "CONSIGNEE", "SALES", "GUEST", "VENDOR"}
		for _, role := range forbiddenRoles {
			req := httptest.NewRequest(http.MethodGet, "/api/v1/carriers/consumption/overview", nil)
			req.Header.Set("X-Test-Role", role)
			rec := httptest.NewRecorder()
			router.ServeHTTP(rec, req)

			assert.Equal(t, http.StatusForbidden, rec.Code, "Role %s MUST be forbidden from accessing API consumption", role)

			// Direct carrier consumption endpoint
			reqCarrier := httptest.NewRequest(http.MethodGet, "/api/v1/carriers/MSC/consumption", nil)
			reqCarrier.Header.Set("X-Test-Role", role)
			recCarrier := httptest.NewRecorder()
			router.ServeHTTP(recCarrier, reqCarrier)
			assert.Equal(t, http.StatusForbidden, recCarrier.Code)

			// Sync trigger endpoint
			reqSync := httptest.NewRequest(http.MethodPost, "/api/v1/carriers/MSC/consumption/sync", nil)
			reqSync.Header.Set("X-Test-Role", role)
			recSync := httptest.NewRecorder()
			router.ServeHTTP(recSync, reqSync)
			assert.Equal(t, http.StatusForbidden, recSync.Code)
		}
	})

	t.Run("ScenarioA_AuthorizedAdminRoles_Permitted200", func(t *testing.T) {
		allowedRoles := []string{"ADMIN", "SUPER_ADMIN", "CARRIER_MANAGER", "OWNER"}
		for _, role := range allowedRoles {
			req := httptest.NewRequest(http.MethodGet, "/api/v1/carriers/consumption/overview", nil)
			req.Header.Set("X-Test-Role", role)
			rec := httptest.NewRecorder()
			router.ServeHTTP(rec, req)

			assert.Equal(t, http.StatusOK, rec.Code, "Role %s MUST be permitted access", role)
		}
	})
}

// ─────────────────────────────────────────────────────────────────────────────
// Test Suite 7: Tenant & Credential Isolation
// ─────────────────────────────────────────────────────────────────────────────

func TestMSC_Consumption_E2E_Security_TenantAndCredentialIsolation(t *testing.T) {
	mockMSC := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		w.Header().Set("Content-Type", "application/json")
		w.WriteHeader(http.StatusOK)
		w.Write([]byte(`[{"apiName": "Tracking API", "totalCount": "10", "successCount": "10"}]`))
	}))
	defer mockMSC.Close()

	// Org 100 has valid MSC integration
	_, _, router := setupConsumptionE2E(t, mockMSC.URL, 100)

	t.Run("CrossTenant_OrgWithoutCredentials_FailsSafelyWithoutCredentialLeak", func(t *testing.T) {
		// Org 200 has no credentials configured
		req := httptest.NewRequest(http.MethodGet, "/api/v1/carriers/MSC/consumption", nil)
		req.Header.Set("X-Override-Org-ID", "200")
		rec := httptest.NewRecorder()
		router.ServeHTTP(rec, req)

		// Must fail cleanly
		assert.Equal(t, http.StatusNotFound, rec.Code)

		// Assert zero secrets, keys, or internal ciphertexts leaked in response body
		body := rec.Body.String()
		assert.NotContains(t, body, "ocp-apim-test-key")
		assert.NotContains(t, body, testEncryptionKey)
	})
}

// ─────────────────────────────────────────────────────────────────────────────
// Test Suite 8: Error Handling, Status Translation & Upstream Retries
// ─────────────────────────────────────────────────────────────────────────────

func TestMSC_Consumption_E2E_ErrorHandling_StatusTranslation(t *testing.T) {
	tests := []struct {
		name               string
		upstreamStatus     int
		upstreamBody       string
		expectedHTTPStatus int
	}{
		{
			name:               "400_Bad_Request",
			upstreamStatus:     http.StatusBadRequest,
			upstreamBody:       `{"message": "Invalid date range parameters"}`,
			expectedHTTPStatus: http.StatusBadRequest,
		},
		{
			name:               "401_Authentication_Failure",
			upstreamStatus:     http.StatusUnauthorized,
			upstreamBody:       `{"message": "Invalid APIM subscription key"}`,
			expectedHTTPStatus: http.StatusUnauthorized,
		},
		{
			name:               "403_Forbidden_Quota_Depleted",
			upstreamStatus:     http.StatusForbidden,
			upstreamBody:       `{"message": "Out of call quota for this subscription"}`,
			expectedHTTPStatus: http.StatusForbidden,
		},
		{
			name:               "404_Report_Not_Found",
			upstreamStatus:     http.StatusNotFound,
			upstreamBody:       `{"message": "No reporting statistics found for period"}`,
			expectedHTTPStatus: http.StatusNotFound,
		},
	}

	for _, tt := range tests {
		t.Run(tt.name, func(t *testing.T) {
			mockUpstream := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
				w.Header().Set("Content-Type", "application/json")
				w.WriteHeader(tt.upstreamStatus)
				w.Write([]byte(tt.upstreamBody))
			}))
			defer mockUpstream.Close()

			_, _, router := setupConsumptionE2E(t, mockUpstream.URL, 100)

			req := httptest.NewRequest(http.MethodGet, "/api/v1/carriers/MSC/consumption?period=YESTERDAY", nil)
			rec := httptest.NewRecorder()
			router.ServeHTTP(rec, req)

			assert.Equal(t, tt.expectedHTTPStatus, rec.Code)
		})
	}
}

// ─────────────────────────────────────────────────────────────────────────────
// Test Suite 9: Partial Failure & Realistic Multi-Carrier Scenarios
// ─────────────────────────────────────────────────────────────────────────────

func TestMSC_Consumption_E2E_PartialFailures_Resilience(t *testing.T) {
	t.Run("OneCarrierFails_OtherCarriersRemainAccessible", func(t *testing.T) {
		// MSC upstream APIM fails with 500 server error
		mockMSC := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
			w.WriteHeader(http.StatusInternalServerError)
			w.Write([]byte(`{"message": "Internal gateway failure"}`))
		}))
		defer mockMSC.Close()

		repo, _, router := setupConsumptionE2E(t, mockMSC.URL, 100)

		// Seed Maersk observed metrics in database
		sDate := "2026-11-01"
		eDate := "2026-11-04"
		maerskSnap := &domain.ConsumptionSnapshotRecord{
			OrgID:              100,
			CarrierCode:        "MAEU",
			ReportingSource:    domain.SourceObservedInternal,
			Period:             domain.PeriodCurrentMonth,
			StartDate:          &sDate,
			EndDate:            &eDate,
			TotalRequests:      45,
			SuccessfulRequests: 40,
			FailedRequests:     5,
			SuccessPercentage:  88.89,
			ErrorPercentage:    11.11,
			SyncStatus:         "SUCCESS",
			FetchedAt:          time.Now().UTC(),
		}
		_ = repo.SaveConsumptionSnapshot(context.Background(), maerskSnap)

		// Overview query should still succeed and return available Maersk metrics
		req := httptest.NewRequest(http.MethodGet, "/api/v1/carriers/consumption/overview?period=CURRENT_MONTH", nil)
		rec := httptest.NewRecorder()
		router.ServeHTTP(rec, req)

		assert.Equal(t, http.StatusOK, rec.Code)
		var res map[string]interface{}
		err := json.Unmarshal(rec.Body.Bytes(), &res)
		require.NoError(t, err)

		overview := res["data"].(map[string]interface{})
		assert.Equal(t, float64(45), overview["total_requests"])
		assert.Equal(t, float64(40), overview["successful_requests"])
		assert.Equal(t, 88.89, overview["success_percentage"])
	})
}
