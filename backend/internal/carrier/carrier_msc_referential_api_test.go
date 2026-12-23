package carrier_test

import (
	"context"
	"encoding/json"
	"net/http"
	"net/http/httptest"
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
	"github.com/freel/backend/internal/middleware"
)

// =============================================================================
// Mock Service for Referential API Tests
// =============================================================================

type mockReferentialCarrierService struct {
	carrierService.CarrierService
	listActivitiesFn   func(ctx context.Context, orgID int64, carrier string, filter domain.ActivitySearchFilter) ([]domain.ReferentialActivityRecord, int, error)
	syncActivitiesFn   func(ctx context.Context, orgID int64, carrier string) (*domain.ReferentialSyncResponse, error)
	searchVesselsFn    func(ctx context.Context, orgID int64, carrier string, filter domain.VesselSearchFilter, liveLookup bool) ([]domain.ReferentialVesselRecord, int, error)
	getVesselFn        func(ctx context.Context, orgID int64, carrier string, identifier string) (*domain.ReferentialVesselRecord, error)
	searchUNLocodesFn  func(ctx context.Context, orgID int64, carrier string, filter domain.UNLocationFilter, liveLookup bool) ([]domain.ReferentialUNLocationRecord, int, error)
	getUNLocodeFn      func(ctx context.Context, orgID int64, carrier string, unLocode string) (*domain.ReferentialUNLocationRecord, error)
	searchHSCodesFn    func(ctx context.Context, orgID int64, carrier string, filter domain.HSCodeFilter, liveLookup bool) ([]domain.ReferentialHSCodeRecord, int, error)
	getHSCodeFn        func(ctx context.Context, orgID int64, carrier string, hsCode string) (*domain.ReferentialHSCodeRecord, error)
	getSyncStatusFn    func(ctx context.Context, orgID int64, carrier string) ([]domain.ReferentialSyncMetadataRecord, error)
}

func (m *mockReferentialCarrierService) ListEquipmentActivities(ctx context.Context, orgID int64, carrier string, filter domain.ActivitySearchFilter) ([]domain.ReferentialActivityRecord, int, error) {
	if m.listActivitiesFn != nil {
		return m.listActivitiesFn(ctx, orgID, carrier, filter)
	}
	return nil, 0, nil
}

func (m *mockReferentialCarrierService) SyncEquipmentActivities(ctx context.Context, orgID int64, carrier string) (*domain.ReferentialSyncResponse, error) {
	if m.syncActivitiesFn != nil {
		return m.syncActivitiesFn(ctx, orgID, carrier)
	}
	return &domain.ReferentialSyncResponse{Status: "SUCCESS"}, nil
}

func (m *mockReferentialCarrierService) SearchVessels(ctx context.Context, orgID int64, carrier string, filter domain.VesselSearchFilter, liveLookup bool) ([]domain.ReferentialVesselRecord, int, error) {
	if m.searchVesselsFn != nil {
		return m.searchVesselsFn(ctx, orgID, carrier, filter, liveLookup)
	}
	return nil, 0, nil
}

func (m *mockReferentialCarrierService) GetVessel(ctx context.Context, orgID int64, carrier string, identifier string) (*domain.ReferentialVesselRecord, error) {
	if m.getVesselFn != nil {
		return m.getVesselFn(ctx, orgID, carrier, identifier)
	}
	return nil, carrierRepo.ErrNotFound
}

func (m *mockReferentialCarrierService) SearchUNLocationCodes(ctx context.Context, orgID int64, carrier string, filter domain.UNLocationFilter, liveLookup bool) ([]domain.ReferentialUNLocationRecord, int, error) {
	if m.searchUNLocodesFn != nil {
		return m.searchUNLocodesFn(ctx, orgID, carrier, filter, liveLookup)
	}
	return nil, 0, nil
}

func (m *mockReferentialCarrierService) GetUNLocationCode(ctx context.Context, orgID int64, carrier string, unLocode string) (*domain.ReferentialUNLocationRecord, error) {
	if m.getUNLocodeFn != nil {
		return m.getUNLocodeFn(ctx, orgID, carrier, unLocode)
	}
	return nil, carrierRepo.ErrNotFound
}

func (m *mockReferentialCarrierService) SearchHarmonizedSystemCodes(ctx context.Context, orgID int64, carrier string, filter domain.HSCodeFilter, liveLookup bool) ([]domain.ReferentialHSCodeRecord, int, error) {
	if m.searchHSCodesFn != nil {
		return m.searchHSCodesFn(ctx, orgID, carrier, filter, liveLookup)
	}
	return nil, 0, nil
}

func (m *mockReferentialCarrierService) GetHarmonizedSystemCode(ctx context.Context, orgID int64, carrier string, hsCode string) (*domain.ReferentialHSCodeRecord, error) {
	if m.getHSCodeFn != nil {
		return m.getHSCodeFn(ctx, orgID, carrier, hsCode)
	}
	return nil, carrierRepo.ErrNotFound
}

func (m *mockReferentialCarrierService) GetReferentialSyncStatus(ctx context.Context, orgID int64, carrier string) ([]domain.ReferentialSyncMetadataRecord, error) {
	if m.getSyncStatusFn != nil {
		return m.getSyncStatusFn(ctx, orgID, carrier)
	}
	return nil, nil
}

func setupReferentialTestRouter(svc carrierService.CarrierService, role string, orgID int64) *chi.Mux {
	handler := carrierTransport.NewCarrierHandler(svc)
	r := chi.NewRouter()

	r.Use(func(next http.Handler) http.Handler {
		return http.HandlerFunc(func(w http.ResponseWriter, req *http.Request) {
			if req.Header.Get("X-No-Auth") == "true" {
				next.ServeHTTP(w, req)
				return
			}
			currentRole := role
			if rHeader := req.Header.Get("X-Role"); rHeader != "" {
				currentRole = rHeader
			}
			currentOrgID := orgID
			if req.Header.Get("X-Zero-Org") == "true" {
				currentOrgID = 0
			}

			ctx := context.WithValue(req.Context(), middleware.UserContextKey, middleware.UserContext{
				UserID: 101,
				OrgID:  currentOrgID,
				Role:   currentRole,
			})
			next.ServeHTTP(w, req.WithContext(ctx))
		})
	})

	// Mount Referential endpoints matching LogisticsHQ routing
	r.Get("/api/v1/carriers/{carrier}/referential/equipment-activities", handler.HandleListEquipmentActivityCodes)
	r.Post("/api/v1/carriers/{carrier}/referential/equipment-activities/sync", handler.HandleSyncEquipmentActivityCodes)
	r.Get("/api/v1/carriers/{carrier}/referential/vessels", handler.HandleSearchVessels)
	r.Get("/api/v1/carriers/{carrier}/referential/vessels/{vesselId}", handler.HandleGetVessel)
	r.Get("/api/v1/carriers/{carrier}/referential/unlocationcodes", handler.HandleSearchUNLocationCodes)
	r.Get("/api/v1/carriers/{carrier}/referential/unlocationcodes/{unLocode}", handler.HandleGetUNLocationCode)
	r.Get("/api/v1/carriers/{carrier}/referential/hs-codes", handler.HandleSearchHarmonizedSystemCodes)
	r.Get("/api/v1/carriers/{carrier}/referential/hs-codes/{hsCode}", handler.HandleGetHarmonizedSystemCode)
	r.Get("/api/v1/carriers/{carrier}/referential/sync-status", handler.HandleGetReferentialSyncStatus)

	return r
}

// =============================================================================
// 1. Authentication & RBAC Tests
// =============================================================================

func TestReferential_InternalAPIs_AuthenticationAndRBAC(t *testing.T) {
	mockSvc := &mockReferentialCarrierService{}
	router := setupReferentialTestRouter(mockSvc, "VIEWER", 1001)

	t.Run("Unauthenticated_Returns401", func(t *testing.T) {
		req := httptest.NewRequest(http.MethodGet, "/api/v1/carriers/MSC/referential/equipment-activities", nil)
		req.Header.Set("X-No-Auth", "true")
		rec := httptest.NewRecorder()
		router.ServeHTTP(rec, req)

		assert.Equal(t, http.StatusUnauthorized, rec.Code)
		assert.Contains(t, rec.Body.String(), "Unauthorized")
	})

	t.Run("ZeroOrgID_Returns401", func(t *testing.T) {
		req := httptest.NewRequest(http.MethodGet, "/api/v1/carriers/MSC/referential/vessels", nil)
		req.Header.Set("X-Zero-Org", "true")
		rec := httptest.NewRecorder()
		router.ServeHTTP(rec, req)

		assert.Equal(t, http.StatusUnauthorized, rec.Code)
		assert.Contains(t, rec.Body.String(), "Unauthorized")
	})

	t.Run("ViewerRole_CanReadMasterData", func(t *testing.T) {
		mockSvc.listActivitiesFn = func(ctx context.Context, orgID int64, carrier string, filter domain.ActivitySearchFilter) ([]domain.ReferentialActivityRecord, int, error) {
			return []domain.ReferentialActivityRecord{
				{ID: 1, CarrierCode: "MSC", ActivityCode: "E1", Description: "Gate in empty"},
			}, 1, nil
		}

		req := httptest.NewRequest(http.MethodGet, "/api/v1/carriers/MSC/referential/equipment-activities", nil)
		rec := httptest.NewRecorder()
		router.ServeHTTP(rec, req)

		assert.Equal(t, http.StatusOK, rec.Code)
		assert.Contains(t, rec.Body.String(), "Gate in empty")
	})

	t.Run("ViewerRole_CannotTriggerSync_Returns403", func(t *testing.T) {
		req := httptest.NewRequest(http.MethodPost, "/api/v1/carriers/MSC/referential/equipment-activities/sync", nil)
		req.Header.Set("X-Role", "VIEWER")
		rec := httptest.NewRecorder()
		router.ServeHTTP(rec, req)

		assert.Equal(t, http.StatusForbidden, rec.Code)
		assert.Contains(t, rec.Body.String(), "Only administrators and carrier managers can trigger referential data synchronization")
	})

	t.Run("AdminRole_CanTriggerSync_Returns200", func(t *testing.T) {
		mockSvc.syncActivitiesFn = func(ctx context.Context, orgID int64, carrier string) (*domain.ReferentialSyncResponse, error) {
			return &domain.ReferentialSyncResponse{
				CarrierCode: "MSC",
				DatasetType: "EQUIPMENT_ACTIVITIES",
				Status:      "SUCCESS",
				RecordCount: 98,
			}, nil
		}

		req := httptest.NewRequest(http.MethodPost, "/api/v1/carriers/MSC/referential/equipment-activities/sync", nil)
		req.Header.Set("X-Role", "ADMIN")
		rec := httptest.NewRecorder()
		router.ServeHTTP(rec, req)

		assert.Equal(t, http.StatusOK, rec.Code)
		assert.Contains(t, rec.Body.String(), "SUCCESS")
	})
}

// =============================================================================
// 2. Equipment Activities Internal API Tests
// =============================================================================

func TestReferential_InternalAPIs_EquipmentActivities(t *testing.T) {
	mockSvc := &mockReferentialCarrierService{}
	router := setupReferentialTestRouter(mockSvc, "ADMIN", 1001)

	mockSvc.listActivitiesFn = func(ctx context.Context, orgID int64, carrier string, filter domain.ActivitySearchFilter) ([]domain.ReferentialActivityRecord, int, error) {
		assert.Equal(t, "MSC", carrier)
		assert.Equal(t, 25, filter.Limit)
		assert.Equal(t, 50, filter.Offset)
		assert.Equal(t, "Gate", filter.Search)
		assert.Equal(t, "EQUIPMENT", filter.EventType)

		return []domain.ReferentialActivityRecord{
			{
				ID:           101,
				CarrierCode:  "MSC",
				ActivityCode: "E1_TRUCK",
				Description:  "Gate in empty to terminal",
			},
		}, 1, nil
	}

	req := httptest.NewRequest(http.MethodGet, "/api/v1/carriers/MSC/referential/equipment-activities?limit=25&offset=50&search=Gate&eventType=EQUIPMENT", nil)
	rec := httptest.NewRecorder()
	router.ServeHTTP(rec, req)

	assert.Equal(t, http.StatusOK, rec.Code)

	var resp struct {
		Success bool `json:"success"`
		Data    struct {
			Items  []domain.ReferentialActivityRecord `json:"items"`
			Total  int                                `json:"total"`
			Limit  int                                `json:"limit"`
			Offset int                                `json:"offset"`
		} `json:"data"`
	}
	err := json.Unmarshal(rec.Body.Bytes(), &resp)
	require.NoError(t, err)
	assert.True(t, resp.Success)
	assert.Equal(t, 1, resp.Data.Total)
	assert.Equal(t, 25, resp.Data.Limit)
	assert.Equal(t, 50, resp.Data.Offset)
	require.Len(t, resp.Data.Items, 1)
	assert.Equal(t, "Gate in empty to terminal", resp.Data.Items[0].Description)
}

// =============================================================================
// 3. Vessels Internal API Tests
// =============================================================================

func TestReferential_InternalAPIs_Vessels(t *testing.T) {
	mockSvc := &mockReferentialCarrierService{}
	router := setupReferentialTestRouter(mockSvc, "ADMIN", 1001)

	t.Run("SearchVessels_Success", func(t *testing.T) {
		mockSvc.searchVesselsFn = func(ctx context.Context, orgID int64, carrier string, filter domain.VesselSearchFilter, liveLookup bool) ([]domain.ReferentialVesselRecord, int, error) {
			assert.Equal(t, "MSC ARINA", filter.Search)
			assert.True(t, liveLookup)

			flag := "PA"
			status := "Active"
			return []domain.ReferentialVesselRecord{
				{
					ID:              201,
					CarrierCode:     "MSC",
					VesselImoNumber: "9147095",
					VesselName:      "MSC ARINA",
					VesselFlag:      &flag,
					Status:          &status,
				},
			}, 1, nil
		}

		req := httptest.NewRequest(http.MethodGet, "/api/v1/carriers/MSC/referential/vessels?search=MSC+ARINA&live=true", nil)
		rec := httptest.NewRecorder()
		router.ServeHTTP(rec, req)

		assert.Equal(t, http.StatusOK, rec.Code)
		assert.Contains(t, rec.Body.String(), "9147095")
		assert.Contains(t, rec.Body.String(), "MSC ARINA")
	})

	t.Run("GetVessel_Found", func(t *testing.T) {
		mockSvc.getVesselFn = func(ctx context.Context, orgID int64, carrier string, identifier string) (*domain.ReferentialVesselRecord, error) {
			assert.Equal(t, "9147095", identifier)
			return &domain.ReferentialVesselRecord{
				ID:              201,
				CarrierCode:     "MSC",
				VesselImoNumber: "9147095",
				VesselName:      "MSC ARINA",
			}, nil
		}

		req := httptest.NewRequest(http.MethodGet, "/api/v1/carriers/MSC/referential/vessels/9147095", nil)
		rec := httptest.NewRecorder()
		router.ServeHTTP(rec, req)

		assert.Equal(t, http.StatusOK, rec.Code)
		assert.Contains(t, rec.Body.String(), "MSC ARINA")
	})

	t.Run("GetVessel_NotFound_Returns404", func(t *testing.T) {
		mockSvc.getVesselFn = func(ctx context.Context, orgID int64, carrier string, identifier string) (*domain.ReferentialVesselRecord, error) {
			return nil, carrierRepo.ErrNotFound
		}

		req := httptest.NewRequest(http.MethodGet, "/api/v1/carriers/MSC/referential/vessels/UNKNOWN", nil)
		rec := httptest.NewRecorder()
		router.ServeHTTP(rec, req)

		assert.Equal(t, http.StatusNotFound, rec.Code)
	})
}

// =============================================================================
// 4. UN/LOCODE Internal API Tests
// =============================================================================

func TestReferential_InternalAPIs_UNLocationCodes(t *testing.T) {
	mockSvc := &mockReferentialCarrierService{}
	router := setupReferentialTestRouter(mockSvc, "ADMIN", 1001)

	t.Run("SearchUNLocations_Success", func(t *testing.T) {
		mockSvc.searchUNLocodesFn = func(ctx context.Context, orgID int64, carrier string, filter domain.UNLocationFilter, liveLookup bool) ([]domain.ReferentialUNLocationRecord, int, error) {
			assert.Equal(t, "US", filter.CountryCode)
			return []domain.ReferentialUNLocationRecord{
				{
					ID:             301,
					CarrierCode:    "MSC",
					UNLocationCode: "USNYC",
					CountryCode:    "US",
					LocationCode:   "NYC",
					LocationName:   "New York",
				},
			}, 1, nil
		}

		req := httptest.NewRequest(http.MethodGet, "/api/v1/carriers/MSC/referential/unlocationcodes?countryCode=US", nil)
		rec := httptest.NewRecorder()
		router.ServeHTTP(rec, req)

		assert.Equal(t, http.StatusOK, rec.Code)
		assert.Contains(t, rec.Body.String(), "USNYC")
		assert.Contains(t, rec.Body.String(), "New York")
	})

	t.Run("GetUNLocationCode_Found", func(t *testing.T) {
		mockSvc.getUNLocodeFn = func(ctx context.Context, orgID int64, carrier string, unLocode string) (*domain.ReferentialUNLocationRecord, error) {
			assert.Equal(t, "USNYC", unLocode)
			return &domain.ReferentialUNLocationRecord{
				ID:             301,
				CarrierCode:    "MSC",
				UNLocationCode: "USNYC",
				LocationName:   "New York",
			}, nil
		}

		req := httptest.NewRequest(http.MethodGet, "/api/v1/carriers/MSC/referential/unlocationcodes/USNYC", nil)
		rec := httptest.NewRecorder()
		router.ServeHTTP(rec, req)

		assert.Equal(t, http.StatusOK, rec.Code)
		assert.Contains(t, rec.Body.String(), "USNYC")
	})
}

// =============================================================================
// 5. Harmonized System (HS) Codes Internal API Tests
// =============================================================================

func TestReferential_InternalAPIs_HarmonizedSystemCodes(t *testing.T) {
	mockSvc := &mockReferentialCarrierService{}
	router := setupReferentialTestRouter(mockSvc, "ADMIN", 1001)

	t.Run("SearchHSCodes_Success", func(t *testing.T) {
		mockSvc.searchHSCodesFn = func(ctx context.Context, orgID int64, carrier string, filter domain.HSCodeFilter, liveLookup bool) ([]domain.ReferentialHSCodeRecord, int, error) {
			assert.Equal(t, "01", filter.Prefix)
			return []domain.ReferentialHSCodeRecord{
				{
					ID:              401,
					CarrierCode:     "MSC",
					HSCode:          "010121",
					CodeDescription: "Pure-bred breeding horses",
				},
			}, 1, nil
		}

		req := httptest.NewRequest(http.MethodGet, "/api/v1/carriers/MSC/referential/hs-codes?prefix=01", nil)
		rec := httptest.NewRecorder()
		router.ServeHTTP(rec, req)

		assert.Equal(t, http.StatusOK, rec.Code)
		assert.Contains(t, rec.Body.String(), "010121")
		assert.Contains(t, rec.Body.String(), "Pure-bred breeding horses")
	})

	t.Run("GetHSCode_Found", func(t *testing.T) {
		mockSvc.getHSCodeFn = func(ctx context.Context, orgID int64, carrier string, hsCode string) (*domain.ReferentialHSCodeRecord, error) {
			assert.Equal(t, "010121", hsCode)
			return &domain.ReferentialHSCodeRecord{
				ID:              401,
				CarrierCode:     "MSC",
				HSCode:          "010121",
				CodeDescription: "Pure-bred breeding horses",
			}, nil
		}

		req := httptest.NewRequest(http.MethodGet, "/api/v1/carriers/MSC/referential/hs-codes/010121", nil)
		rec := httptest.NewRecorder()
		router.ServeHTTP(rec, req)

		assert.Equal(t, http.StatusOK, rec.Code)
		assert.Contains(t, rec.Body.String(), "010121")
	})
}

// =============================================================================
// 6. Caching & Concurrent Deduplication Tests
// =============================================================================

func TestReferential_CacheAndDeduplication(t *testing.T) {
	cache := carrierService.NewReferentialCache(true)

	t.Run("CacheHitAndMiss", func(t *testing.T) {
		_, _, hit := cache.Get("activities:MSC")
		assert.False(t, hit, "Initial cache lookup must be a miss")

		cache.Set("activities:MSC", "data-payload", 10*time.Minute)

		val, isNeg, hit := cache.Get("activities:MSC")
		assert.True(t, hit, "Cache lookup should hit")
		assert.False(t, isNeg)
		assert.Equal(t, "data-payload", val)
	})

	t.Run("NegativeCaching", func(t *testing.T) {
		cache.SetNegative("vessel:MSC:9999999", 5*time.Minute)

		val, isNeg, hit := cache.Get("vessel:MSC:9999999")
		assert.True(t, hit)
		assert.True(t, isNeg)
		assert.Nil(t, val)
	})

	t.Run("CacheInvalidation", func(t *testing.T) {
		cache.Set("activities:MSC:1", "item1", 10*time.Minute)
		cache.Set("activities:MSC:2", "item2", 10*time.Minute)
		cache.Set("vessels:MSC", "vesselData", 10*time.Minute)

		cache.Invalidate("activities:MSC")

		_, _, hit1 := cache.Get("activities:MSC:1")
		assert.False(t, hit1)
		_, _, hit2 := cache.Get("activities:MSC:2")
		assert.False(t, hit2)

		_, _, hitV := cache.Get("vessels:MSC")
		assert.True(t, hitV, "Unrelated cache key should remain valid")
	})

	t.Run("ConcurrentDeduplication_ThunderingHerdProtection", func(t *testing.T) {
		var execCount int32
		var wg sync.WaitGroup

		concurrency := 10
		results := make([]string, concurrency)

		for i := 0; i < concurrency; i++ {
			wg.Add(1)
			go func(idx int) {
				defer wg.Done()
				res, err := cache.Deduplicate("fetch:vessel:MSC_ARINA", func() (interface{}, error) {
					atomic.AddInt32(&execCount, 1)
					time.Sleep(50 * time.Millisecond) // Simulate network latency
					return "vessel-result-from-msc", nil
				})
				if err == nil && res != nil {
					results[idx] = res.(string)
				}
			}(i)
		}

		wg.Wait()

		// The slow provider function should only have been called once despite 10 concurrent requests!
		assert.Equal(t, int32(1), atomic.LoadInt32(&execCount), "Expensive lookup should execute exactly once for concurrent requests")
		for _, r := range results {
			assert.Equal(t, "vessel-result-from-msc", r)
		}
	})
}
