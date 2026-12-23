package carrier_test

import (
	"bytes"
	"context"
	"encoding/json"
	"fmt"
	"net/http"
	"net/http/httptest"
	"testing"

	"github.com/freel/backend/internal/carrier/adapters"
	"github.com/freel/backend/internal/carrier/domain"
	carrierService "github.com/freel/backend/internal/carrier/service"
	carrierTransport "github.com/freel/backend/internal/carrier/transport"
	"github.com/freel/backend/internal/middleware"
	"github.com/go-chi/chi/v5"
	"github.com/jmoiron/sqlx"
	"github.com/stretchr/testify/assert"
	"github.com/stretchr/testify/require"
)

// =============================================================================
// Task 3: MSC DCSA Just-in-Time (JIT) Internal APIs, Security & Database Test Suite
// =============================================================================

// ─────────────────────────────────────────────────────────────────────────────
// 1. Caching & Exclusivity Tests
// ─────────────────────────────────────────────────────────────────────────────

func TestJit_ScheduleCache_KeyGenerationAndCursorBypass(t *testing.T) {
	cache := carrierService.NewScheduleCache(true)

	t.Run("Builds consistent cache key for GET /events without cursor", func(t *testing.T) {
		req := domain.JitEventsRequest{
			VesselIMONumber:         "9321483",
			UNLocationCode:          "BEANR",
			OperationsEventTypeCode: "ARRI",
			EventClassifierCode:     "ACT",
			Limit:                   50,
		}

		key1 := cache.BuildJitEventsKey("MSCU", req)
		key2 := cache.BuildJitEventsKey("MSCU", req)
		assert.NotEmpty(t, key1)
		assert.Equal(t, key1, key2, "Cache key must be deterministic")
		assert.Contains(t, key1, "jit:MSCU:")
		assert.Contains(t, key1, "9321483")
		assert.Contains(t, key1, "BEANR")
	})

	t.Run("Bypasses cache when cursor is supplied", func(t *testing.T) {
		reqWithCursor := domain.JitEventsRequest{
			Cursor: "1",
		}
		key := cache.BuildJitEventsKey("MSCU", reqWithCursor)
		assert.Empty(t, key, "Cache key must be empty when cursor is present (cache bypass)")
	})

	t.Run("Builds consistent cache key for GET /last/{unLocationCode}", func(t *testing.T) {
		req := domain.LatestJitEventsRequest{
			UNLocationCode: "BEANR",
			Limit:          25,
		}
		key := cache.BuildLatestJitEventsKey("MSCU", req)
		assert.NotEmpty(t, key)
		assert.Contains(t, key, "jit_last:MSCU:BEANR:25")
	})

	t.Run("Bypasses cache for latest events when cursor is supplied", func(t *testing.T) {
		reqWithCursor := domain.LatestJitEventsRequest{
			UNLocationCode: "BEANR",
			Cursor:         "2",
		}
		key := cache.BuildLatestJitEventsKey("MSCU", reqWithCursor)
		assert.Empty(t, key, "Cache key must be empty when cursor is present")
	})

	t.Run("Cache Store, Hit and Expiry", func(t *testing.T) {
		mockResult := &domain.JitEventsResult{
			BerthEvents: []domain.BerthEvent{
				{
					EventID:       "evt-12345",
					EventDateTime: "2026-11-03T10:00:00Z",
				},
			},
		}

		testKey := "test:jit:key"
		// Miss initially
		val, hit := cache.GetJitEvents(testKey)
		assert.False(t, hit)
		assert.Nil(t, val)

		// Set cache with 3-minute TTL
		cache.SetJitEvents(testKey, mockResult, carrierService.DefaultJitEventsCacheTTL)

		// Hit
		cachedVal, hit := cache.GetJitEvents(testKey)
		assert.True(t, hit)
		require.NotNil(t, cachedVal)
		assert.Equal(t, 1, len(cachedVal.BerthEvents))
		assert.Equal(t, "evt-12345", cachedVal.BerthEvents[0].EventID)
	})
}

// ─────────────────────────────────────────────────────────────────────────────
// 2. Deterministic Idempotency Fingerprint & Tenant Isolation Tests
// ─────────────────────────────────────────────────────────────────────────────

func TestJit_IdempotencyFingerprint(t *testing.T) {
	reqA := domain.SubmitJitTimestampRequest{
		VesselIMONumber:         "9321483",
		UNLocationCode:          "BEANR",
		FacilityTypeCode:        "BRTH",
		OperationsEventTypeCode: "ARRI",
		EventClassifierCode:     "ACT",
		EventDateTime:           "2026-11-03T10:00:00Z",
		CarrierVoyageNumber:     "2401W",
	}

	reqB := domain.SubmitJitTimestampRequest{
		VesselIMONumber:         "9321483",
		UNLocationCode:          "BEANR",
		FacilityTypeCode:        "BRTH",
		OperationsEventTypeCode: "ARRI",
		EventClassifierCode:     "ACT",
		EventDateTime:           "2026-11-03T10:00:00Z",
		CarrierVoyageNumber:     "2401W",
	}

	fpA := domain.CalculateJitFingerprint(1001, "MSC", reqA)
	fpB := domain.CalculateJitFingerprint(1001, "MSC", reqB)
	assert.NotEmpty(t, fpA)
	assert.Equal(t, fpA, fpB, "Identical submission parameters for same tenant must produce exact same SHA-256 fingerprint")

	// Multi-tenant isolation: Different OrgID must produce completely different fingerprints
	fpDifferentOrg := domain.CalculateJitFingerprint(2002, "MSC", reqA)
	assert.NotEqual(t, fpA, fpDifferentOrg, "Different OrgIDs must produce distinct fingerprints to prevent cross-tenant interference")

	// Difference in EventDateTime
	reqDifferentTime := reqA
	reqDifferentTime.EventDateTime = "2026-11-03T11:00:00Z"
	fpDiffTime := domain.CalculateJitFingerprint(1001, "MSC", reqDifferentTime)
	assert.NotEqual(t, fpA, fpDiffTime, "Different event timestamps must produce different fingerprints")

	// Difference in OperationsEventTypeCode (ARRI vs DEPA)
	reqDiffType := reqA
	reqDiffType.OperationsEventTypeCode = "DEPA"
	fpDiffType := domain.CalculateJitFingerprint(1001, "MSC", reqDiffType)
	assert.NotEqual(t, fpA, fpDiffType, "Different event types must produce different fingerprints")
}

// ─────────────────────────────────────────────────────────────────────────────
// 3. Mock Carrier Service for Transport & Routing Validation
// ─────────────────────────────────────────────────────────────────────────────

type mockJitCarrierService struct {
	carrierService.CarrierService
	getJitEventsFn              func(ctx context.Context, orgID int64, integrationID int64, req domain.JitEventsRequest) (*domain.JitEventsResult, error)
	getJitEventsByCarrierFn     func(ctx context.Context, orgID int64, carrierCodeOrSCAC string, req domain.JitEventsRequest) (*domain.JitEventsResult, error)
	getLatestJitEventsByPortFn  func(ctx context.Context, orgID int64, integrationID int64, req domain.LatestJitEventsRequest) (*domain.JitEventsResult, error)
	getLatestByPortByCarrierFn  func(ctx context.Context, orgID int64, carrierCodeOrSCAC string, req domain.LatestJitEventsRequest) (*domain.JitEventsResult, error)
	submitJitTimestampFn        func(ctx context.Context, orgID int64, userID int64, integrationID int64, req domain.SubmitJitTimestampRequest) (*domain.SubmitJitTimestampResult, error)
	submitJitTimestampCarrierFn func(ctx context.Context, orgID int64, userID int64, carrierCodeOrSCAC string, req domain.SubmitJitTimestampRequest) (*domain.SubmitJitTimestampResult, error)
	listJitSubmissionsFn        func(ctx context.Context, orgID int64, limit, offset int) ([]domain.JitTimestampSubmissionRecord, int, error)
	getJitSubmissionFn          func(ctx context.Context, orgID int64, id int64) (*domain.JitTimestampSubmissionRecord, error)
}

func (m *mockJitCarrierService) GetJitEvents(ctx context.Context, orgID int64, integrationID int64, req domain.JitEventsRequest) (*domain.JitEventsResult, error) {
	if m.getJitEventsFn != nil {
		return m.getJitEventsFn(ctx, orgID, integrationID, req)
	}
	return &domain.JitEventsResult{}, nil
}

func (m *mockJitCarrierService) GetJitEventsByCarrier(ctx context.Context, orgID int64, carrierCodeOrSCAC string, req domain.JitEventsRequest) (*domain.JitEventsResult, error) {
	if m.getJitEventsByCarrierFn != nil {
		return m.getJitEventsByCarrierFn(ctx, orgID, carrierCodeOrSCAC, req)
	}
	return &domain.JitEventsResult{}, nil
}

func (m *mockJitCarrierService) GetLatestJitEventsByPort(ctx context.Context, orgID int64, integrationID int64, req domain.LatestJitEventsRequest) (*domain.JitEventsResult, error) {
	if m.getLatestJitEventsByPortFn != nil {
		return m.getLatestJitEventsByPortFn(ctx, orgID, integrationID, req)
	}
	return &domain.JitEventsResult{}, nil
}

func (m *mockJitCarrierService) GetLatestJitEventsByPortByCarrier(ctx context.Context, orgID int64, carrierCodeOrSCAC string, req domain.LatestJitEventsRequest) (*domain.JitEventsResult, error) {
	if m.getLatestByPortByCarrierFn != nil {
		return m.getLatestByPortByCarrierFn(ctx, orgID, carrierCodeOrSCAC, req)
	}
	return &domain.JitEventsResult{}, nil
}

func (m *mockJitCarrierService) SubmitJitTimestamp(ctx context.Context, orgID int64, userID int64, integrationID int64, req domain.SubmitJitTimestampRequest) (*domain.SubmitJitTimestampResult, error) {
	if m.submitJitTimestampFn != nil {
		return m.submitJitTimestampFn(ctx, orgID, userID, integrationID, req)
	}
	return &domain.SubmitJitTimestampResult{}, nil
}

func (m *mockJitCarrierService) SubmitJitTimestampByCarrier(ctx context.Context, orgID int64, userID int64, carrierCodeOrSCAC string, req domain.SubmitJitTimestampRequest) (*domain.SubmitJitTimestampResult, error) {
	if m.submitJitTimestampCarrierFn != nil {
		return m.submitJitTimestampCarrierFn(ctx, orgID, userID, carrierCodeOrSCAC, req)
	}
	return &domain.SubmitJitTimestampResult{}, nil
}

func (m *mockJitCarrierService) ListJitSubmissions(ctx context.Context, orgID int64, limit, offset int) ([]domain.JitTimestampSubmissionRecord, int, error) {
	if m.listJitSubmissionsFn != nil {
		return m.listJitSubmissionsFn(ctx, orgID, limit, offset)
	}
	return nil, 0, nil
}

func (m *mockJitCarrierService) GetJitSubmission(ctx context.Context, orgID int64, id int64) (*domain.JitTimestampSubmissionRecord, error) {
	if m.getJitSubmissionFn != nil {
		return m.getJitSubmissionFn(ctx, orgID, id)
	}
	return nil, nil
}

// Unused stub methods to fulfill CarrierService interface
func (m *mockJitCarrierService) GetProviders(ctx context.Context) ([]domain.CarrierProvider, error) {
	return nil, nil
}
func (m *mockJitCarrierService) GetIntegrations(ctx context.Context, orgID int64) ([]domain.CarrierIntegrationView, error) {
	return nil, nil
}
func (m *mockJitCarrierService) GetIntegration(ctx context.Context, orgID int64, id int64) (*domain.CarrierIntegrationView, error) {
	return nil, nil
}
func (m *mockJitCarrierService) ConnectCarrier(ctx context.Context, orgID int64, userID int64, req domain.ConnectCarrierRequest) (*domain.CarrierIntegrationView, error) {
	return nil, nil
}
func (m *mockJitCarrierService) UpdateCarrier(ctx context.Context, orgID int64, userID int64, id int64, req domain.UpdateCarrierRequest) (*domain.CarrierIntegrationView, error) {
	return nil, nil
}
func (m *mockJitCarrierService) ToggleCarrier(ctx context.Context, orgID int64, userID int64, id int64, enable bool) (*domain.CarrierIntegrationView, error) {
	return nil, nil
}
func (m *mockJitCarrierService) DisconnectCarrier(ctx context.Context, orgID int64, userID int64, id int64) error {
	return nil
}
func (m *mockJitCarrierService) TestConnection(ctx context.Context, orgID int64, id int64) (*domain.TestConnectionResult, error) {
	return nil, nil
}
func (m *mockJitCarrierService) TestDirectConnection(ctx context.Context, orgID int64, req domain.TestDirectRequest) (*domain.TestConnectionResult, error) {
	return nil, nil
}
func (m *mockJitCarrierService) SyncCarrier(ctx context.Context, orgID int64, id int64) error {
	return nil
}
func (m *mockJitCarrierService) SyncNow(ctx context.Context, orgID int64, integrationID int64, req domain.SyncNowRequest) (*domain.IntegrationSyncJobView, error) {
	return nil, nil
}
func (m *mockJitCarrierService) GetSyncHistory(ctx context.Context, orgID int64, integrationID int64, limit, offset int) ([]domain.IntegrationSyncJobView, int, error) {
	return nil, 0, nil
}
func (m *mockJitCarrierService) GetSyncJob(ctx context.Context, orgID int64, jobID int64) (*domain.IntegrationSyncJobView, error) {
	return nil, nil
}
func (m *mockJitCarrierService) GetIntegrationHealth(ctx context.Context, orgID int64, integrationID int64) (*domain.IntegrationHealthDetail, error) {
	return nil, nil
}
func (m *mockJitCarrierService) ProcessWebhook(ctx context.Context, providerCode string, rawBody []byte, headers map[string]string) (*domain.CarrierWebhookEvent, error) {
	return nil, nil
}
func (m *mockJitCarrierService) SetTrackingSyncer(handler carrierService.TrackingSyncHandler) {}
func (m *mockJitCarrierService) SetBookingSyncer(handler carrierService.BookingSyncHandler)   {}
func (m *mockJitCarrierService) SetBookingNotificationHandler(handler carrierService.BookingNotificationHandler) {
}
func (m *mockJitCarrierService) SetDB(db *sqlx.DB) {}
func (m *mockJitCarrierService) GetTracking(ctx context.Context, orgID int64, integrationID int64, req domain.TrackingRequest) (*domain.NormalizedTrackingResult, error) {
	return nil, nil
}
func (m *mockJitCarrierService) GetRates(ctx context.Context, orgID int64, integrationID int64, req domain.RateRequest) ([]domain.NormalizedCarrierRate, error) {
	return nil, nil
}
func (m *mockJitCarrierService) GetContractRates(ctx context.Context, orgID int64, integrationID int64, req domain.ContractRateRequest) ([]domain.NormalizedCarrierRate, error) {
	return nil, nil
}
func (m *mockJitCarrierService) GetSpotRates(ctx context.Context, orgID int64, integrationID int64, req domain.SpotRateRequest) ([]domain.NormalizedCarrierRate, error) {
	return nil, nil
}
func (m *mockJitCarrierService) CreateBooking(ctx context.Context, orgID int64, integrationID int64, req domain.BookingRequest) (*domain.NormalizedBookingResult, error) {
	return nil, nil
}
func (m *mockJitCarrierService) GetBooking(ctx context.Context, orgID int64, integrationID int64, bookingRef string) (*domain.NormalizedBookingResult, error) {
	return nil, nil
}
func (m *mockJitCarrierService) AmendBooking(ctx context.Context, orgID int64, integrationID int64, req domain.AmendBookingRequest) (*domain.NormalizedAmendmentResult, error) {
	return nil, nil
}
func (m *mockJitCarrierService) CancelBooking(ctx context.Context, orgID int64, integrationID int64, req domain.CancelBookingRequestContract) (*domain.NormalizedCancellationResult, error) {
	return nil, nil
}
func (m *mockJitCarrierService) GetDocuments(ctx context.Context, orgID int64, integrationID int64, req domain.DocumentRequest) ([]domain.NormalizedDocumentResult, error) {
	return nil, nil
}
func (m *mockJitCarrierService) GetPointToPointRoutes(ctx context.Context, orgID int64, integrationID int64, req domain.PointToPointRoutesRequest) (*domain.PointToPointRoutesResult, error) {
	return nil, nil
}
func (m *mockJitCarrierService) GetVesselSchedules(ctx context.Context, orgID int64, integrationID int64, req domain.VesselSchedulesRequest) (*domain.VesselSchedulesResult, error) {
	return nil, nil
}
func (m *mockJitCarrierService) GetPortSchedules(ctx context.Context, orgID int64, integrationID int64, req domain.PortSchedulesRequest) (*domain.PortSchedulesResult, error) {
	return nil, nil
}
func (m *mockJitCarrierService) GetPointToPointRoutesByCarrier(ctx context.Context, orgID int64, carrierCodeOrSCAC string, req domain.PointToPointRoutesRequest) (*domain.PointToPointRoutesResult, error) {
	return nil, nil
}
func (m *mockJitCarrierService) GetVesselSchedulesByCarrier(ctx context.Context, orgID int64, carrierCodeOrSCAC string, req domain.VesselSchedulesRequest) (*domain.VesselSchedulesResult, error) {
	return nil, nil
}
func (m *mockJitCarrierService) GetPortSchedulesByCarrier(ctx context.Context, orgID int64, carrierCodeOrSCAC string, req domain.PortSchedulesRequest) (*domain.PortSchedulesResult, error) {
	return nil, nil
}
func (m *mockJitCarrierService) GetOperationalVesselSchedules(ctx context.Context, orgID int64, integrationID int64, req domain.OperationalVesselSchedulesRequest) (*domain.OperationalVesselSchedulesResult, error) {
	return nil, nil
}
func (m *mockJitCarrierService) GetOperationalVesselSchedulesByCarrier(ctx context.Context, orgID int64, carrierCodeOrSCAC string, req domain.OperationalVesselSchedulesRequest) (*domain.OperationalVesselSchedulesResult, error) {
	return nil, nil
}
func (m *mockJitCarrierService) GetAdapterForIntegration(ctx context.Context, orgID int64, scac string, env domain.Environment) (adapters.CarrierAdapter, domain.DecryptedCredentials, error) {
	return nil, domain.DecryptedCredentials{}, nil
}
func (m *mockJitCarrierService) SearchMscContractRates(ctx context.Context, orgID int64, integrationID int64, query domain.MscContractRateQuery, persist bool, bypassCache bool) (*domain.MscCustomerOfferResult, *domain.MscContractRateRecord, error) {
	return nil, nil, nil
}
func (m *mockJitCarrierService) SearchMscContractRatesByCarrier(ctx context.Context, orgID int64, carrierCodeOrSCAC string, query domain.MscContractRateQuery, persist bool, bypassCache bool) (*domain.MscCustomerOfferResult, *domain.MscContractRateRecord, error) {
	return nil, nil, nil
}
func (m *mockJitCarrierService) GetContractRateOfferByID(ctx context.Context, orgID int64, id int64) (*domain.ContractRateOfferDetails, error) {
	return nil, nil
}
func (m *mockJitCarrierService) ListContractRateOffers(ctx context.Context, orgID int64, filter domain.ContractRateOfferFilter) ([]domain.MscContractRateRecord, int, error) {
	return nil, 0, nil
}
func (m *mockJitCarrierService) ListContractRateOfferVersions(ctx context.Context, orgID int64, offerReference string) ([]domain.MscContractRateRecord, error) {
	return nil, nil
}
func (m *mockJitCarrierService) ListEquipmentActivities(ctx context.Context, orgID int64, carrier string, filter domain.ActivitySearchFilter) ([]domain.ReferentialActivityRecord, int, error) {
	return nil, 0, nil
}
func (m *mockJitCarrierService) SyncEquipmentActivities(ctx context.Context, orgID int64, carrier string) (*domain.ReferentialSyncResponse, error) {
	return nil, nil
}
func (m *mockJitCarrierService) SearchVessels(ctx context.Context, orgID int64, carrier string, filter domain.VesselSearchFilter, liveLookup bool) ([]domain.ReferentialVesselRecord, int, error) {
	return nil, 0, nil
}
func (m *mockJitCarrierService) GetVessel(ctx context.Context, orgID int64, carrier string, identifier string) (*domain.ReferentialVesselRecord, error) {
	return nil, nil
}
func (m *mockJitCarrierService) SearchUNLocationCodes(ctx context.Context, orgID int64, carrier string, filter domain.UNLocationFilter, liveLookup bool) ([]domain.ReferentialUNLocationRecord, int, error) {
	return nil, 0, nil
}
func (m *mockJitCarrierService) GetUNLocationCode(ctx context.Context, orgID int64, carrier string, unLocode string) (*domain.ReferentialUNLocationRecord, error) {
	return nil, nil
}
func (m *mockJitCarrierService) SearchHarmonizedSystemCodes(ctx context.Context, orgID int64, carrier string, filter domain.HSCodeFilter, liveLookup bool) ([]domain.ReferentialHSCodeRecord, int, error) {
	return nil, 0, nil
}
func (m *mockJitCarrierService) GetHarmonizedSystemCode(ctx context.Context, orgID int64, carrier string, hsCode string) (*domain.ReferentialHSCodeRecord, error) {
	return nil, nil
}
func (m *mockJitCarrierService) GetReferentialSyncStatus(ctx context.Context, orgID int64, carrier string) ([]domain.ReferentialSyncMetadataRecord, error) {
	return nil, nil
}

// ─────────────────────────────────────────────────────────────────────────────
// 4. HTTP Transport Handler & Security & Route Tests
// ─────────────────────────────────────────────────────────────────────────────

func setupJitTestRouter(svc carrierService.CarrierService, defaultOrgID int64) *chi.Mux {
	handler := carrierTransport.NewCarrierHandler(svc)
	r := chi.NewRouter()

	// Auth middleware
	r.Use(func(next http.Handler) http.Handler {
		return http.HandlerFunc(func(w http.ResponseWriter, req *http.Request) {
			if req.Header.Get("X-No-Auth") == "true" {
				next.ServeHTTP(w, req)
				return
			}
			orgID := defaultOrgID
			if req.Header.Get("X-Zero-Org") == "true" {
				orgID = 0
			}
			ctx := context.WithValue(req.Context(), middleware.UserContextKey, middleware.UserContext{
				UserID: 42,
				OrgID:  orgID,
				Role:   "ADMIN",
			})
			next.ServeHTTP(w, req.WithContext(ctx))
		})
	})

	// Mount JIT routes
	r.Get("/carrier-integrations/{id}/jit/events", handler.HandleGetJitEvents)
	r.Get("/carrier-integrations/{id}/jit/ports/{unLocationCode}/latest", handler.HandleGetLatestJitEventsByPort)
	r.Get("/carrier-integrations/{id}/jit/last/{unLocationCode}", handler.HandleGetLatestJitEventsByPort)
	r.Post("/carrier-integrations/{id}/jit/timestamps", handler.HandleSubmitJitTimestamp)

	r.Get("/carriers/{carrier}/jit/events", handler.HandleGetJitEventsByCarrier)
	r.Get("/carriers/{carrier}/jit/ports/{unLocationCode}/latest", handler.HandleGetLatestJitEventsByPortByCarrier)
	r.Get("/carriers/{carrier}/jit/last/{unLocationCode}", handler.HandleGetLatestJitEventsByPortByCarrier)
	r.Post("/carriers/{carrier}/jit/timestamps", handler.HandleSubmitJitTimestampByCarrier)
	r.Get("/carriers/{carrier}/jit/submissions", handler.HandleListJitSubmissions)
	r.Get("/carriers/{carrier}/jit/submissions/{submissionId}", handler.HandleGetJitSubmission)

	return r
}

func TestJit_HTTPTransport_AuthAndTenantIsolation(t *testing.T) {
	mockSvc := &mockJitCarrierService{}
	router := setupJitTestRouter(mockSvc, 1001)

	t.Run("401 Unauthorized when no user context present", func(t *testing.T) {
		req := httptest.NewRequest(http.MethodGet, "/carrier-integrations/12/jit/events", nil)
		req.Header.Set("X-No-Auth", "true")
		rec := httptest.NewRecorder()
		router.ServeHTTP(rec, req)

		assert.Equal(t, http.StatusUnauthorized, rec.Code)
		assert.Contains(t, rec.Body.String(), "AUTH_REQUIRED")
	})

	t.Run("401 Unauthorized when OrgID is 0", func(t *testing.T) {
		req := httptest.NewRequest(http.MethodGet, "/carrier-integrations/12/jit/events", nil)
		req.Header.Set("X-Zero-Org", "true")
		rec := httptest.NewRecorder()
		router.ServeHTTP(rec, req)

		assert.Equal(t, http.StatusUnauthorized, rec.Code)
		assert.Contains(t, rec.Body.String(), "AUTH_REQUIRED")
	})

	t.Run("400 Bad Request when integration ID is non-numeric", func(t *testing.T) {
		req := httptest.NewRequest(http.MethodGet, "/carrier-integrations/abc/jit/events", nil)
		rec := httptest.NewRecorder()
		router.ServeHTTP(rec, req)

		assert.Equal(t, http.StatusBadRequest, rec.Code)
		assert.Contains(t, rec.Body.String(), "INVALID_ID")
	})
}

func TestJit_HTTPTransport_GetEvents_ValidationAndExclusivity(t *testing.T) {
	mockSvc := &mockJitCarrierService{}
	router := setupJitTestRouter(mockSvc, 1001)

	t.Run("400 Bad Request when cursor is combined with other query parameters", func(t *testing.T) {
		req := httptest.NewRequest(http.MethodGet, "/carrier-integrations/12/jit/events?cursor=1&unLocationCode=BEANR", nil)
		rec := httptest.NewRecorder()
		router.ServeHTTP(rec, req)

		assert.Equal(t, http.StatusBadRequest, rec.Code)
		assert.Contains(t, rec.Body.String(), "cursor must not be combined with other parameters")
	})

	t.Run("400 Bad Request when vesselImoNumber is invalid format", func(t *testing.T) {
		req := httptest.NewRequest(http.MethodGet, "/carrier-integrations/12/jit/events?vesselImoNumber=123", nil)
		rec := httptest.NewRecorder()
		router.ServeHTTP(rec, req)

		assert.Equal(t, http.StatusBadRequest, rec.Code)
		assert.Contains(t, rec.Body.String(), "Must be a 7-digit IMO number")
	})

	t.Run("400 Bad Request when unLocationCode is invalid format", func(t *testing.T) {
		req := httptest.NewRequest(http.MethodGet, "/carrier-integrations/12/jit/events?unLocationCode=ANTWERP", nil)
		rec := httptest.NewRecorder()
		router.ServeHTTP(rec, req)

		assert.Equal(t, http.StatusBadRequest, rec.Code)
		assert.Contains(t, rec.Body.String(), "Must be a 5-character UN/LOCODE")
	})

	t.Run("200 OK on valid GET /events request forwarding params", func(t *testing.T) {
		var receivedOrgID int64
		var receivedReq domain.JitEventsRequest
		mockSvc.getJitEventsFn = func(ctx context.Context, orgID int64, integrationID int64, req domain.JitEventsRequest) (*domain.JitEventsResult, error) {
			receivedOrgID = orgID
			receivedReq = req
			return &domain.JitEventsResult{
				BerthEvents: []domain.BerthEvent{
					{
						EventID:       "tc-999",
						EventDateTime: "2026-11-03T10:00:00Z",
					},
				},
			}, nil
		}

		req := httptest.NewRequest(http.MethodGet, "/carrier-integrations/12/jit/events?unLocationCode=BEANR&vesselImoNumber=9321483&limit=25", nil)
		rec := httptest.NewRecorder()
		router.ServeHTTP(rec, req)

		assert.Equal(t, http.StatusOK, rec.Code)
		assert.Equal(t, int64(1001), receivedOrgID)
		assert.Equal(t, "BEANR", receivedReq.UNLocationCode)
		assert.Equal(t, "9321483", receivedReq.VesselIMONumber)
		assert.Equal(t, int32(25), receivedReq.Limit)

		var resp struct {
			Success bool                   `json:"success"`
			Data    domain.JitEventsResult `json:"data"`
		}
		err := json.Unmarshal(rec.Body.Bytes(), &resp)
		require.NoError(t, err)
		assert.True(t, resp.Success)
		assert.Equal(t, 1, len(resp.Data.BerthEvents))
		assert.Equal(t, "tc-999", resp.Data.BerthEvents[0].EventID)
	})
}

func TestJit_HTTPTransport_GetLatestByPort(t *testing.T) {
	mockSvc := &mockJitCarrierService{}
	router := setupJitTestRouter(mockSvc, 1001)

	t.Run("400 Bad Request when port code in path is invalid", func(t *testing.T) {
		req := httptest.NewRequest(http.MethodGet, "/carrier-integrations/12/jit/ports/INVALID/latest", nil)
		rec := httptest.NewRecorder()
		router.ServeHTTP(rec, req)

		assert.Equal(t, http.StatusBadRequest, rec.Code)
		assert.Contains(t, rec.Body.String(), "UN/LOCODE")
	})

	t.Run("200 OK on valid GET /last/{unLocationCode}", func(t *testing.T) {
		mockSvc.getLatestJitEventsByPortFn = func(ctx context.Context, orgID int64, integrationID int64, req domain.LatestJitEventsRequest) (*domain.JitEventsResult, error) {
			assert.Equal(t, "BEANR", req.UNLocationCode)
			return &domain.JitEventsResult{
				BerthEvents: []domain.BerthEvent{
					{
						EventID:       "tc-latest-1",
						EventDateTime: "2026-11-03T10:00:00Z",
					},
				},
			}, nil
		}

		req := httptest.NewRequest(http.MethodGet, "/carrier-integrations/12/jit/last/BEANR", nil)
		rec := httptest.NewRecorder()
		router.ServeHTTP(rec, req)

		assert.Equal(t, http.StatusOK, rec.Code)
		assert.Contains(t, rec.Body.String(), "tc-latest-1")
	})
}

func TestJit_HTTPTransport_SubmitTimestamp(t *testing.T) {
	mockSvc := &mockJitCarrierService{}
	router := setupJitTestRouter(mockSvc, 1001)

	t.Run("400 Bad Request on malformed JSON payload", func(t *testing.T) {
		req := httptest.NewRequest(http.MethodPost, "/carrier-integrations/12/jit/timestamps", bytes.NewBufferString("{invalid-json"))
		req.Header.Set("Content-Type", "application/json")
		rec := httptest.NewRecorder()
		router.ServeHTTP(rec, req)

		assert.Equal(t, http.StatusBadRequest, rec.Code)
		assert.Contains(t, rec.Body.String(), "INVALID_PAYLOAD")
	})

	t.Run("400 Bad Request when required fields are missing", func(t *testing.T) {
		payload := domain.SubmitJitTimestampRequest{
			VesselIMONumber: "9321483",
			// missing unLocationCode, eventDateTime, classifier, eventTypeCode, etc.
		}
		bodyBytes, _ := json.Marshal(payload)
		req := httptest.NewRequest(http.MethodPost, "/carrier-integrations/12/jit/timestamps", bytes.NewBuffer(bodyBytes))
		req.Header.Set("Content-Type", "application/json")
		rec := httptest.NewRecorder()
		router.ServeHTTP(rec, req)

		assert.Equal(t, http.StatusBadRequest, rec.Code)
		assert.Contains(t, rec.Body.String(), "eventDateTime")
	})

	t.Run("409 Conflict when duplicate submission is detected", func(t *testing.T) {
		mockSvc.submitJitTimestampFn = func(ctx context.Context, orgID int64, userID int64, integrationID int64, req domain.SubmitJitTimestampRequest) (*domain.SubmitJitTimestampResult, error) {
			return nil, domain.NewIntegrationError(
				"MSC",
				"SUBMIT_JIT_TIMESTAMP",
				"DUPLICATE_SUBMISSION",
				"A matching operational timestamp for vessel 9321483 at BEANR was already submitted recently (within 10 minutes). Submission ID: 88, Status: SUBMITTED.",
				http.StatusConflict,
				false,
				fmt.Errorf("duplicate submission blocked"),
			)
		}

		payload := domain.SubmitJitTimestampRequest{
			VesselIMONumber:         "9321483",
			UNLocationCode:          "BEANR",
			FacilityTypeCode:        "BRTH",
			OperationsEventTypeCode: "ARRI",
			EventClassifierCode:     "ACT",
			EventDateTime:           "2026-11-03T10:00:00Z",
		}
		bodyBytes, _ := json.Marshal(payload)
		req := httptest.NewRequest(http.MethodPost, "/carrier-integrations/12/jit/timestamps", bytes.NewBuffer(bodyBytes))
		req.Header.Set("Content-Type", "application/json")
		rec := httptest.NewRecorder()
		router.ServeHTTP(rec, req)

		assert.Equal(t, http.StatusConflict, rec.Code)
		assert.Contains(t, rec.Body.String(), "DUPLICATE_SUBMISSION")
		assert.Contains(t, rec.Body.String(), "Submission ID: 88")
	})

	t.Run("201 Created on valid submission", func(t *testing.T) {
		mockSvc.submitJitTimestampFn = func(ctx context.Context, orgID int64, userID int64, integrationID int64, req domain.SubmitJitTimestampRequest) (*domain.SubmitJitTimestampResult, error) {
			rawResp := []byte(`{"status": "ACK"}`)
			return &domain.SubmitJitTimestampResult{
				StatusCode:   200,
				SubmissionID: 99,
				RawResponse:  rawResp,
			}, nil
		}

		payload := domain.SubmitJitTimestampRequest{
			VesselIMONumber:         "9321483",
			UNLocationCode:          "BEANR",
			FacilityTypeCode:        "BRTH",
			OperationsEventTypeCode: "ARRI",
			EventClassifierCode:     "ACT",
			EventDateTime:           "2026-11-03T10:00:00Z",
		}
		bodyBytes, _ := json.Marshal(payload)
		req := httptest.NewRequest(http.MethodPost, "/carrier-integrations/12/jit/timestamps", bytes.NewBuffer(bodyBytes))
		req.Header.Set("Content-Type", "application/json")
		rec := httptest.NewRecorder()
		router.ServeHTTP(rec, req)

		assert.Equal(t, http.StatusCreated, rec.Code)
		assert.Contains(t, rec.Body.String(), `"submission_id":99`)
	})
}

func TestJit_HTTPTransport_SubmissionsListingAndDetail(t *testing.T) {
	mockSvc := &mockJitCarrierService{}
	router := setupJitTestRouter(mockSvc, 1001)

	t.Run("GET /submissions returns paginated list", func(t *testing.T) {
		mockSvc.listJitSubmissionsFn = func(ctx context.Context, orgID int64, limit, offset int) ([]domain.JitTimestampSubmissionRecord, int, error) {
			assert.Equal(t, int64(1001), orgID)
			assert.Equal(t, 10, limit)
			assert.Equal(t, 20, offset)
			return []domain.JitTimestampSubmissionRecord{
				{
					ID:              1,
					OrgID:           orgID,
					CarrierCode:     "MSC",
					VesselIMONumber: "9321483",
					UNLocationCode:  "BEANR",
					Status:          "SUBMITTED",
				},
			}, 1, nil
		}

		req := httptest.NewRequest(http.MethodGet, "/carriers/msc/jit/submissions?limit=10&offset=20", nil)
		rec := httptest.NewRecorder()
		router.ServeHTTP(rec, req)

		assert.Equal(t, http.StatusOK, rec.Code)
		assert.Contains(t, rec.Body.String(), `"total":1`)
		assert.Contains(t, rec.Body.String(), `"limit":10`)
		assert.Contains(t, rec.Body.String(), `"offset":20`)
	})

	t.Run("GET /submissions/{submissionId} returns 404 when not found", func(t *testing.T) {
		mockSvc.getJitSubmissionFn = func(ctx context.Context, orgID int64, id int64) (*domain.JitTimestampSubmissionRecord, error) {
			return nil, carrierService.ErrJitSubmissionNotFound
		}

		req := httptest.NewRequest(http.MethodGet, "/carriers/msc/jit/submissions/999", nil)
		rec := httptest.NewRecorder()
		router.ServeHTTP(rec, req)

		assert.Equal(t, http.StatusNotFound, rec.Code)
		assert.Contains(t, rec.Body.String(), "NOT_FOUND")
	})

	t.Run("GET /submissions/{submissionId} returns 200 on success", func(t *testing.T) {
		mockSvc.getJitSubmissionFn = func(ctx context.Context, orgID int64, id int64) (*domain.JitTimestampSubmissionRecord, error) {
			assert.Equal(t, int64(45), id)
			return &domain.JitTimestampSubmissionRecord{
				ID:              45,
				OrgID:           orgID,
				CarrierCode:     "MSC",
				VesselIMONumber: "9321483",
				UNLocationCode:  "BEANR",
				Status:          "SUBMITTED",
			}, nil
		}

		req := httptest.NewRequest(http.MethodGet, "/carriers/msc/jit/submissions/45", nil)
		rec := httptest.NewRecorder()
		router.ServeHTTP(rec, req)

		assert.Equal(t, http.StatusOK, rec.Code)
		assert.Contains(t, rec.Body.String(), `"id":45`)
		assert.Contains(t, rec.Body.String(), "SUBMITTED")
	})
}
