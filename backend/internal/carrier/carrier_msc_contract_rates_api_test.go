package carrier_test

import (
	"bytes"
	"context"
	"encoding/json"
	"net/http"
	"net/http/httptest"
	"testing"
	"time"

	"github.com/go-chi/chi/v5"
	"github.com/jmoiron/sqlx"
	"github.com/stretchr/testify/assert"
	"github.com/stretchr/testify/require"

	"github.com/freel/backend/internal/carrier/adapters"
	"github.com/freel/backend/internal/carrier/domain"
	carrierService "github.com/freel/backend/internal/carrier/service"
	carrierTransport "github.com/freel/backend/internal/carrier/transport"
	"github.com/freel/backend/internal/middleware"
)

// =============================================================================
// Task 3: MSC Contract Rates Internal APIs, Security & Database Test Suite
// =============================================================================

// mockContractRatesCarrierService provides a lightweight, controlled mock of CarrierService
type mockContractRatesCarrierService struct {
	carrierService.CarrierService
	searchFn          func(ctx context.Context, orgID int64, integrationID int64, query domain.MscContractRateQuery, persist bool, bypassCache bool) (*domain.MscCustomerOfferResult, *domain.MscContractRateRecord, error)
	searchByCarrierFn func(ctx context.Context, orgID int64, carrierCodeOrSCAC string, query domain.MscContractRateQuery, persist bool, bypassCache bool) (*domain.MscCustomerOfferResult, *domain.MscContractRateRecord, error)
	getByIDFn         func(ctx context.Context, orgID int64, id int64) (*domain.ContractRateOfferDetails, error)
	listOffersFn      func(ctx context.Context, orgID int64, filter domain.ContractRateOfferFilter) ([]domain.MscContractRateRecord, int, error)
	listVersionsFn    func(ctx context.Context, orgID int64, offerReference string) ([]domain.MscContractRateRecord, error)
}

func (m *mockContractRatesCarrierService) GetProviders(ctx context.Context) ([]domain.CarrierProvider, error) {
	return nil, nil
}
func (m *mockContractRatesCarrierService) GetIntegrations(ctx context.Context, orgID int64) ([]domain.CarrierIntegrationView, error) {
	return nil, nil
}
func (m *mockContractRatesCarrierService) GetIntegration(ctx context.Context, orgID int64, id int64) (*domain.CarrierIntegrationView, error) {
	return nil, nil
}
func (m *mockContractRatesCarrierService) ConnectCarrier(ctx context.Context, orgID int64, userID int64, req domain.ConnectCarrierRequest) (*domain.CarrierIntegrationView, error) {
	return nil, nil
}
func (m *mockContractRatesCarrierService) UpdateCarrier(ctx context.Context, orgID int64, userID int64, id int64, req domain.UpdateCarrierRequest) (*domain.CarrierIntegrationView, error) {
	return nil, nil
}
func (m *mockContractRatesCarrierService) ToggleCarrier(ctx context.Context, orgID int64, userID int64, id int64, enable bool) (*domain.CarrierIntegrationView, error) {
	return nil, nil
}
func (m *mockContractRatesCarrierService) DisconnectCarrier(ctx context.Context, orgID int64, userID int64, id int64) error {
	return nil
}
func (m *mockContractRatesCarrierService) TestConnection(ctx context.Context, orgID int64, integrationID int64) (*domain.TestConnectionResult, error) {
	return nil, nil
}
func (m *mockContractRatesCarrierService) TestDirectConnection(ctx context.Context, orgID int64, req domain.TestDirectRequest) (*domain.TestConnectionResult, error) {
	return nil, nil
}
func (m *mockContractRatesCarrierService) SyncCarrier(ctx context.Context, orgID int64, id int64) error {
	return nil
}
func (m *mockContractRatesCarrierService) SyncNow(ctx context.Context, orgID int64, integrationID int64, req domain.SyncNowRequest) (*domain.IntegrationSyncJobView, error) {
	return nil, nil
}
func (m *mockContractRatesCarrierService) GetSyncHistory(ctx context.Context, orgID int64, integrationID int64, limit, offset int) ([]domain.IntegrationSyncJobView, int, error) {
	return nil, 0, nil
}
func (m *mockContractRatesCarrierService) GetSyncJob(ctx context.Context, orgID int64, jobID int64) (*domain.IntegrationSyncJobView, error) {
	return nil, nil
}
func (m *mockContractRatesCarrierService) GetIntegrationHealth(ctx context.Context, orgID int64, integrationID int64) (*domain.IntegrationHealthDetail, error) {
	return nil, nil
}
func (m *mockContractRatesCarrierService) ProcessWebhook(ctx context.Context, providerCode string, rawBody []byte, headers map[string]string) (*domain.CarrierWebhookEvent, error) {
	return nil, nil
}
func (m *mockContractRatesCarrierService) SyncCapabilities(ctx context.Context, orgID int64, integrationID int64) ([]domain.Capability, error) {
	return nil, nil
}
func (m *mockContractRatesCarrierService) SetTrackingSyncer(handler carrierService.TrackingSyncHandler) {}
func (m *mockContractRatesCarrierService) SetBookingSyncer(handler carrierService.BookingSyncHandler)   {}
func (m *mockContractRatesCarrierService) SetBookingNotificationHandler(handler carrierService.BookingNotificationHandler) {
}
func (m *mockContractRatesCarrierService) SetDB(db *sqlx.DB) {}
func (m *mockContractRatesCarrierService) GetTracking(ctx context.Context, orgID int64, integrationID int64, req domain.TrackingRequest) (*domain.NormalizedTrackingResult, error) {
	return nil, nil
}
func (m *mockContractRatesCarrierService) GetRates(ctx context.Context, orgID int64, integrationID int64, req domain.RateRequest) ([]domain.NormalizedCarrierRate, error) {
	return nil, nil
}
func (m *mockContractRatesCarrierService) GetContractRates(ctx context.Context, orgID int64, integrationID int64, req domain.ContractRateRequest) ([]domain.NormalizedCarrierRate, error) {
	return nil, nil
}
func (m *mockContractRatesCarrierService) GetSpotRates(ctx context.Context, orgID int64, integrationID int64, req domain.SpotRateRequest) ([]domain.NormalizedCarrierRate, error) {
	return nil, nil
}
func (m *mockContractRatesCarrierService) CreateBooking(ctx context.Context, orgID int64, integrationID int64, req domain.BookingRequest) (*domain.NormalizedBookingResult, error) {
	return nil, nil
}
func (m *mockContractRatesCarrierService) GetBooking(ctx context.Context, orgID int64, integrationID int64, bookingRef string) (*domain.NormalizedBookingResult, error) {
	return nil, nil
}
func (m *mockContractRatesCarrierService) AmendBooking(ctx context.Context, orgID int64, integrationID int64, req domain.AmendBookingRequest) (*domain.NormalizedAmendmentResult, error) {
	return nil, nil
}
func (m *mockContractRatesCarrierService) CancelBooking(ctx context.Context, orgID int64, integrationID int64, req domain.CancelBookingRequestContract) (*domain.NormalizedCancellationResult, error) {
	return nil, nil
}
func (m *mockContractRatesCarrierService) GetDocuments(ctx context.Context, orgID int64, integrationID int64, req domain.DocumentRequest) ([]domain.NormalizedDocumentResult, error) {
	return nil, nil
}
func (m *mockContractRatesCarrierService) GetPointToPointRoutes(ctx context.Context, orgID int64, integrationID int64, req domain.PointToPointRoutesRequest) (*domain.PointToPointRoutesResult, error) {
	return nil, nil
}
func (m *mockContractRatesCarrierService) GetVesselSchedules(ctx context.Context, orgID int64, integrationID int64, req domain.VesselSchedulesRequest) (*domain.VesselSchedulesResult, error) {
	return nil, nil
}
func (m *mockContractRatesCarrierService) GetPortSchedules(ctx context.Context, orgID int64, integrationID int64, req domain.PortSchedulesRequest) (*domain.PortSchedulesResult, error) {
	return nil, nil
}
func (m *mockContractRatesCarrierService) GetPointToPointRoutesByCarrier(ctx context.Context, orgID int64, carrierCodeOrSCAC string, req domain.PointToPointRoutesRequest) (*domain.PointToPointRoutesResult, error) {
	return nil, nil
}
func (m *mockContractRatesCarrierService) GetVesselSchedulesByCarrier(ctx context.Context, orgID int64, carrierCodeOrSCAC string, req domain.VesselSchedulesRequest) (*domain.VesselSchedulesResult, error) {
	return nil, nil
}
func (m *mockContractRatesCarrierService) GetPortSchedulesByCarrier(ctx context.Context, orgID int64, carrierCodeOrSCAC string, req domain.PortSchedulesRequest) (*domain.PortSchedulesResult, error) {
	return nil, nil
}
func (m *mockContractRatesCarrierService) GetOperationalVesselSchedules(ctx context.Context, orgID int64, integrationID int64, req domain.OperationalVesselSchedulesRequest) (*domain.OperationalVesselSchedulesResult, error) {
	return nil, nil
}
func (m *mockContractRatesCarrierService) GetOperationalVesselSchedulesByCarrier(ctx context.Context, orgID int64, carrierCodeOrSCAC string, req domain.OperationalVesselSchedulesRequest) (*domain.OperationalVesselSchedulesResult, error) {
	return nil, nil
}
func (m *mockContractRatesCarrierService) GetJitEvents(ctx context.Context, orgID int64, integrationID int64, req domain.JitEventsRequest) (*domain.JitEventsResult, error) {
	return nil, nil
}
func (m *mockContractRatesCarrierService) GetJitEventsByCarrier(ctx context.Context, orgID int64, carrierCodeOrSCAC string, req domain.JitEventsRequest) (*domain.JitEventsResult, error) {
	return nil, nil
}
func (m *mockContractRatesCarrierService) GetLatestJitEventsByPort(ctx context.Context, orgID int64, integrationID int64, req domain.LatestJitEventsRequest) (*domain.JitEventsResult, error) {
	return nil, nil
}
func (m *mockContractRatesCarrierService) GetLatestJitEventsByPortByCarrier(ctx context.Context, orgID int64, carrierCodeOrSCAC string, req domain.LatestJitEventsRequest) (*domain.JitEventsResult, error) {
	return nil, nil
}
func (m *mockContractRatesCarrierService) SubmitJitTimestamp(ctx context.Context, orgID int64, userID int64, integrationID int64, req domain.SubmitJitTimestampRequest) (*domain.SubmitJitTimestampResult, error) {
	return nil, nil
}
func (m *mockContractRatesCarrierService) SubmitJitTimestampByCarrier(ctx context.Context, orgID int64, userID int64, carrierCodeOrSCAC string, req domain.SubmitJitTimestampRequest) (*domain.SubmitJitTimestampResult, error) {
	return nil, nil
}
func (m *mockContractRatesCarrierService) ListJitSubmissions(ctx context.Context, orgID int64, limit, offset int) ([]domain.JitTimestampSubmissionRecord, int, error) {
	return nil, 0, nil
}
func (m *mockContractRatesCarrierService) GetJitSubmission(ctx context.Context, orgID int64, id int64) (*domain.JitTimestampSubmissionRecord, error) {
	return nil, nil
}
func (m *mockContractRatesCarrierService) GetAdapterForIntegration(ctx context.Context, orgID int64, scac string, env domain.Environment) (adapters.CarrierAdapter, domain.DecryptedCredentials, error) {
	return nil, domain.DecryptedCredentials{}, nil
}

func (m *mockContractRatesCarrierService) SearchMscContractRates(ctx context.Context, orgID int64, integrationID int64, query domain.MscContractRateQuery, persist bool, bypassCache bool) (*domain.MscCustomerOfferResult, *domain.MscContractRateRecord, error) {
	if m.searchFn != nil {
		return m.searchFn(ctx, orgID, integrationID, query, persist, bypassCache)
	}
	return nil, nil, nil
}
func (m *mockContractRatesCarrierService) SearchMscContractRatesByCarrier(ctx context.Context, orgID int64, carrierCodeOrSCAC string, query domain.MscContractRateQuery, persist bool, bypassCache bool) (*domain.MscCustomerOfferResult, *domain.MscContractRateRecord, error) {
	if m.searchByCarrierFn != nil {
		return m.searchByCarrierFn(ctx, orgID, carrierCodeOrSCAC, query, persist, bypassCache)
	}
	return nil, nil, nil
}
func (m *mockContractRatesCarrierService) GetContractRateOfferByID(ctx context.Context, orgID int64, id int64) (*domain.ContractRateOfferDetails, error) {
	if m.getByIDFn != nil {
		return m.getByIDFn(ctx, orgID, id)
	}
	return nil, nil
}
func (m *mockContractRatesCarrierService) ListContractRateOffers(ctx context.Context, orgID int64, filter domain.ContractRateOfferFilter) ([]domain.MscContractRateRecord, int, error) {
	if m.listOffersFn != nil {
		return m.listOffersFn(ctx, orgID, filter)
	}
	return nil, 0, nil
}
func (m *mockContractRatesCarrierService) ListContractRateOfferVersions(ctx context.Context, orgID int64, offerReference string) ([]domain.MscContractRateRecord, error) {
	if m.listVersionsFn != nil {
		return m.listVersionsFn(ctx, orgID, offerReference)
	}
	return nil, nil
}

func (m *mockContractRatesCarrierService) ListEquipmentActivities(ctx context.Context, orgID int64, carrier string, filter domain.ActivitySearchFilter) ([]domain.ReferentialActivityRecord, int, error) {
	return nil, 0, nil
}
func (m *mockContractRatesCarrierService) SyncEquipmentActivities(ctx context.Context, orgID int64, carrier string) (*domain.ReferentialSyncResponse, error) {
	return nil, nil
}
func (m *mockContractRatesCarrierService) SearchVessels(ctx context.Context, orgID int64, carrier string, filter domain.VesselSearchFilter, liveLookup bool) ([]domain.ReferentialVesselRecord, int, error) {
	return nil, 0, nil
}
func (m *mockContractRatesCarrierService) GetVessel(ctx context.Context, orgID int64, carrier string, identifier string) (*domain.ReferentialVesselRecord, error) {
	return nil, nil
}
func (m *mockContractRatesCarrierService) SearchUNLocationCodes(ctx context.Context, orgID int64, carrier string, filter domain.UNLocationFilter, liveLookup bool) ([]domain.ReferentialUNLocationRecord, int, error) {
	return nil, 0, nil
}
func (m *mockContractRatesCarrierService) GetUNLocationCode(ctx context.Context, orgID int64, carrier string, unLocode string) (*domain.ReferentialUNLocationRecord, error) {
	return nil, nil
}
func (m *mockContractRatesCarrierService) SearchHarmonizedSystemCodes(ctx context.Context, orgID int64, carrier string, filter domain.HSCodeFilter, liveLookup bool) ([]domain.ReferentialHSCodeRecord, int, error) {
	return nil, 0, nil
}
func (m *mockContractRatesCarrierService) GetHarmonizedSystemCode(ctx context.Context, orgID int64, carrier string, hsCode string) (*domain.ReferentialHSCodeRecord, error) {
	return nil, nil
}
func (m *mockContractRatesCarrierService) GetReferentialSyncStatus(ctx context.Context, orgID int64, carrier string) ([]domain.ReferentialSyncMetadataRecord, error) {
	return nil, nil
}

// setupContractRatesRouter creates a test router with auth middleware
func setupContractRatesRouter(svc carrierService.CarrierService, defaultOrgID int64) *chi.Mux {
	handler := carrierTransport.NewCarrierHandler(svc)
	r := chi.NewRouter()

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
				UserID: 101,
				OrgID:  orgID,
				Role:   "ADMIN",
			})
			next.ServeHTTP(w, req.WithContext(ctx))
		})
	})

	// Mount contract rates routes
	r.Post("/carrier-integrations/{id}/contract-rates/search", handler.HandleSearchContractRates)
	r.Post("/carriers/{carrier}/contract-rates/search", handler.HandleSearchContractRatesByCarrier)
	r.Get("/carriers/{carrier}/contract-rates", handler.HandleListContractRateOffers)
	r.Get("/carriers/{carrier}/contract-rates/{offerId}", handler.HandleGetContractRateOffer)
	r.Get("/carriers/{carrier}/contract-rates/offers/{offerReference}/versions", handler.HandleListContractRateOfferVersions)

	return r
}

// ─────────────────────────────────────────────────────────────────────────────
// 1. Caching & Tenant Isolation Strategy Tests
// ─────────────────────────────────────────────────────────────────────────────

func TestContractRates_CacheStrategy(t *testing.T) {
	cache := carrierService.NewScheduleCache(true)

	t.Run("DeterministicCacheKeyWithTenantIsolation", func(t *testing.T) {
		q1 := domain.MscContractRateQuery{
			OfferReference: "FYKWYM47X.00004",
			RateHolderCode: "RH-10023",
			Reason:         "RateInquiry",
		}

		keyOrg1 := cache.BuildContractRatesKey(1001, "MSCU", q1)
		keyOrg2 := cache.BuildContractRatesKey(2002, "MSCU", q1)

		assert.NotEmpty(t, keyOrg1)
		assert.NotEmpty(t, keyOrg2)
		assert.NotEqual(t, keyOrg1, keyOrg2, "Cache keys for different orgs must never collide")
		assert.Contains(t, keyOrg1, "cr:1001:MSCU:FYKWYM47X.00004:RH-10023:RateInquiry")
		assert.Contains(t, keyOrg2, "cr:2002:MSCU:FYKWYM47X.00004:RH-10023:RateInquiry")
	})

	t.Run("EmptyCacheKeyForMissingParameters", func(t *testing.T) {
		q := domain.MscContractRateQuery{
			OfferReference: "",
			RateHolderCode: "RH-10023",
		}
		key := cache.BuildContractRatesKey(1001, "MSCU", q)
		assert.Empty(t, key, "Incomplete queries must return empty cache key")
	})

	t.Run("CacheHitAndExpiry", func(t *testing.T) {
		key := "cr:1001:MSCU:TEST_OFFER:RH-1:Inquiry"
		mockResult := &domain.MscCustomerOfferResult{
			Offers: []domain.MscCustomerOffer{
				{
					Reference: "TEST_OFFER",
					FrtAmount: 5000,
				},
			},
			OffersCount: 1,
		}

		// Initial miss
		val, hit := cache.GetContractRates(key)
		assert.False(t, hit)
		assert.Nil(t, val)

		// Set with 5 min TTL
		cache.SetContractRates(key, mockResult, 5*time.Minute)

		// Hit
		cached, hit := cache.GetContractRates(key)
		assert.True(t, hit)
		require.NotNil(t, cached)
		assert.Equal(t, 1, cached.OffersCount)
		assert.Equal(t, "TEST_OFFER", cached.Offers[0].Reference)

		// Test TTL expiration with a short duration
		cache.SetContractRates(key, mockResult, 10*time.Millisecond)
		time.Sleep(20 * time.Millisecond)
		_, hitExpired := cache.GetContractRates(key)
		assert.False(t, hitExpired, "Expired cache entry must return miss")
	})
}

// ─────────────────────────────────────────────────────────────────────────────
// 2. HTTP Search Validation Tests
// ─────────────────────────────────────────────────────────────────────────────

func TestContractRates_HTTP_Search_Validation(t *testing.T) {
	mockSvc := &mockContractRatesCarrierService{}
	router := setupContractRatesRouter(mockSvc, 1001)

	tests := []struct {
		name         string
		payload      map[string]interface{}
		expectedCode int
		errSubstring string
	}{
		{
			name: "MissingOfferReference",
			payload: map[string]interface{}{
				"offerReference": "",
				"rateHolderCode": "RH-10023",
				"reason":         "RateInquiry",
			},
			expectedCode: http.StatusBadRequest,
			errSubstring: "offerReference is mandatory",
		},
		{
			name: "MissingRateHolderCode",
			payload: map[string]interface{}{
				"offerReference": "FYKWYM47X.00004",
				"rateHolderCode": "",
				"reason":         "RateInquiry",
			},
			expectedCode: http.StatusBadRequest,
			errSubstring: "rateHolderCode is mandatory",
		},
		{
			name: "MissingReason",
			payload: map[string]interface{}{
				"offerReference": "FYKWYM47X.00004",
				"rateHolderCode": "RH-10023",
				"reason":         "",
			},
			expectedCode: http.StatusBadRequest,
			errSubstring: "reason is mandatory",
		},
	}

	for _, tc := range tests {
		t.Run(tc.name, func(t *testing.T) {
			bodyBytes, _ := json.Marshal(tc.payload)
			req := httptest.NewRequest(http.MethodPost, "/carriers/msc/contract-rates/search", bytes.NewReader(bodyBytes))
			req.Header.Set("Content-Type", "application/json")
			rec := httptest.NewRecorder()

			router.ServeHTTP(rec, req)
			assert.Equal(t, tc.expectedCode, rec.Code)
			assert.Contains(t, rec.Body.String(), tc.errSubstring)
		})
	}

	t.Run("MalformedJSONPayload", func(t *testing.T) {
		req := httptest.NewRequest(http.MethodPost, "/carriers/msc/contract-rates/search", bytes.NewReader([]byte("{ invalid-json")))
		req.Header.Set("Content-Type", "application/json")
		rec := httptest.NewRecorder()

		router.ServeHTTP(rec, req)
		assert.Equal(t, http.StatusBadRequest, rec.Code)
		assert.Contains(t, rec.Body.String(), "INVALID_JSON")
	})
}

// ─────────────────────────────────────────────────────────────────────────────
// 3. HTTP Search Success & Endpoint Routing Tests
// ─────────────────────────────────────────────────────────────────────────────

func TestContractRates_HTTP_Search_Success(t *testing.T) {
	mockResult := &domain.MscCustomerOfferResult{
		Offers: []domain.MscCustomerOffer{
			{
				Reference: "FYKWYM47X.00004",
				Version:   4,
				FrtAmount: 70000,
			},
		},
		OffersCount: 1,
	}

	mockRecord := &domain.MscContractRateRecord{
		ID:             1,
		OrgID:          1001,
		OfferReference: "FYKWYM47X.00004",
		Version:        4,
		FreightAmount:  70000,
	}

	mockSvc := &mockContractRatesCarrierService{
		searchByCarrierFn: func(ctx context.Context, orgID int64, carrierCodeOrSCAC string, query domain.MscContractRateQuery, persist bool, bypassCache bool) (*domain.MscCustomerOfferResult, *domain.MscContractRateRecord, error) {
			assert.Equal(t, int64(1001), orgID)
			assert.Equal(t, "msc", carrierCodeOrSCAC)
			assert.Equal(t, "FYKWYM47X.00004", query.OfferReference)
			return mockResult, mockRecord, nil
		},
		searchFn: func(ctx context.Context, orgID int64, integrationID int64, query domain.MscContractRateQuery, persist bool, bypassCache bool) (*domain.MscCustomerOfferResult, *domain.MscContractRateRecord, error) {
			assert.Equal(t, int64(1001), orgID)
			assert.Equal(t, int64(42), integrationID)
			assert.Equal(t, "FYKWYM47X.00004", query.OfferReference)
			return mockResult, mockRecord, nil
		},
	}

	router := setupContractRatesRouter(mockSvc, 1001)

	t.Run("SearchByCarrierCode_Success", func(t *testing.T) {
		payload := map[string]interface{}{
			"offerReference": "FYKWYM47X.00004",
			"rateHolderCode": "RH-10023",
			"reason":         "RateInquiry",
			"persist":        true,
		}
		bodyBytes, _ := json.Marshal(payload)
		req := httptest.NewRequest(http.MethodPost, "/carriers/msc/contract-rates/search", bytes.NewReader(bodyBytes))
		req.Header.Set("Content-Type", "application/json")
		rec := httptest.NewRecorder()

		router.ServeHTTP(rec, req)
		assert.Equal(t, http.StatusOK, rec.Code)
		assert.Contains(t, rec.Body.String(), "Contract rates retrieved successfully")
		assert.Contains(t, rec.Body.String(), "FYKWYM47X.00004")
	})

	t.Run("SearchByIntegrationID_Success", func(t *testing.T) {
		payload := map[string]interface{}{
			"offerReference": "FYKWYM47X.00004",
			"rateHolderCode": "RH-10023",
			"reason":         "RateInquiry",
			"persist":        true,
		}
		bodyBytes, _ := json.Marshal(payload)
		req := httptest.NewRequest(http.MethodPost, "/carrier-integrations/42/contract-rates/search", bytes.NewReader(bodyBytes))
		req.Header.Set("Content-Type", "application/json")
		rec := httptest.NewRecorder()

		router.ServeHTTP(rec, req)
		assert.Equal(t, http.StatusOK, rec.Code)
		assert.Contains(t, rec.Body.String(), "Contract rates retrieved successfully")
	})
}

// ─────────────────────────────────────────────────────────────────────────────
// 4. HTTP List, Get, and Versions Tests
// ─────────────────────────────────────────────────────────────────────────────

func TestContractRates_HTTP_ListAndGetOffers(t *testing.T) {
	mockOffers := []domain.MscContractRateRecord{
		{
			ID:             1,
			OrgID:          1001,
			OfferReference: "FYKWYM47X.00004",
			Version:        4,
			FreightAmount:  70000,
		},
		{
			ID:             2,
			OrgID:          1001,
			OfferReference: "FYKWYM47X.00004",
			Version:        3,
			FreightAmount:  68000,
		},
	}

	mockDetails := &domain.ContractRateOfferDetails{
		Offer: &mockOffers[0],
		Charges: []domain.MscContractRateChargeRecord{
			{
				ID:             1,
				ContractRateID: 1,
				ChargeCode:     "CSF",
				Currency:       "USD",
				Amount:         11,
			},
			{
				ID:             2,
				ContractRateID: 1,
				ChargeCode:     "THC",
				Currency:       "GBP",
				Amount:         152,
			},
		},
	}

	mockSvc := &mockContractRatesCarrierService{
		listOffersFn: func(ctx context.Context, orgID int64, filter domain.ContractRateOfferFilter) ([]domain.MscContractRateRecord, int, error) {
			assert.Equal(t, int64(1001), orgID)
			return mockOffers, 2, nil
		},
		getByIDFn: func(ctx context.Context, orgID int64, id int64) (*domain.ContractRateOfferDetails, error) {
			assert.Equal(t, int64(1001), orgID)
			if id == 1 {
				return mockDetails, nil
			}
			return nil, carrierService.ErrContractRateOfferNotFound
		},
		listVersionsFn: func(ctx context.Context, orgID int64, offerReference string) ([]domain.MscContractRateRecord, error) {
			assert.Equal(t, int64(1001), orgID)
			assert.Equal(t, "FYKWYM47X.00004", offerReference)
			return mockOffers, nil
		},
	}

	router := setupContractRatesRouter(mockSvc, 1001)

	t.Run("ListOffers_Success", func(t *testing.T) {
		req := httptest.NewRequest(http.MethodGet, "/carriers/msc/contract-rates?limit=10&offset=0", nil)
		rec := httptest.NewRecorder()

		router.ServeHTTP(rec, req)
		assert.Equal(t, http.StatusOK, rec.Code)
		assert.Contains(t, rec.Body.String(), "Contract rate offers retrieved successfully")
		assert.Contains(t, rec.Body.String(), `"total":2`)
	})

	t.Run("GetOfferByID_Found", func(t *testing.T) {
		req := httptest.NewRequest(http.MethodGet, "/carriers/msc/contract-rates/1", nil)
		rec := httptest.NewRecorder()

		router.ServeHTTP(rec, req)
		assert.Equal(t, http.StatusOK, rec.Code)
		assert.Contains(t, rec.Body.String(), "Contract rate offer details retrieved successfully")
		assert.Contains(t, rec.Body.String(), `"charge_code":"CSF"`)
		assert.Contains(t, rec.Body.String(), `"charge_code":"THC"`)
	})

	t.Run("GetOfferByID_NotFound", func(t *testing.T) {
		req := httptest.NewRequest(http.MethodGet, "/carriers/msc/contract-rates/999", nil)
		rec := httptest.NewRecorder()

		router.ServeHTTP(rec, req)
		assert.Equal(t, http.StatusNotFound, rec.Code)
		assert.Contains(t, rec.Body.String(), "Contract rate offer not found")
	})

	t.Run("ListOfferVersions_Success", func(t *testing.T) {
		req := httptest.NewRequest(http.MethodGet, "/carriers/msc/contract-rates/offers/FYKWYM47X.00004/versions", nil)
		rec := httptest.NewRecorder()

		router.ServeHTTP(rec, req)
		assert.Equal(t, http.StatusOK, rec.Code)
		assert.Contains(t, rec.Body.String(), "Contract rate offer versions retrieved successfully")
		assert.Contains(t, rec.Body.String(), `"version":4`)
		assert.Contains(t, rec.Body.String(), `"version":3`)
	})
}

// ─────────────────────────────────────────────────────────────────────────────
// 5. Authentication & RBAC Security Tests
// ─────────────────────────────────────────────────────────────────────────────

func TestContractRates_HTTP_AuthAndRBAC(t *testing.T) {
	mockSvc := &mockContractRatesCarrierService{}
	router := setupContractRatesRouter(mockSvc, 1001)

	t.Run("401_WhenUnauthenticated", func(t *testing.T) {
		req := httptest.NewRequest(http.MethodGet, "/carriers/msc/contract-rates", nil)
		req.Header.Set("X-No-Auth", "true")
		rec := httptest.NewRecorder()

		router.ServeHTTP(rec, req)
		assert.Equal(t, http.StatusUnauthorized, rec.Code)
		assert.Contains(t, rec.Body.String(), "AUTH_REQUIRED")
	})

	t.Run("401_WhenZeroOrgID", func(t *testing.T) {
		req := httptest.NewRequest(http.MethodGet, "/carriers/msc/contract-rates", nil)
		req.Header.Set("X-Zero-Org", "true")
		rec := httptest.NewRecorder()

		router.ServeHTTP(rec, req)
		assert.Equal(t, http.StatusUnauthorized, rec.Code)
		assert.Contains(t, rec.Body.String(), "AUTH_REQUIRED")
	})
}

// ─────────────────────────────────────────────────────────────────────────────
// 6. Tenant Isolation Tests
// ─────────────────────────────────────────────────────────────────────────────

func TestContractRates_HTTP_TenantIsolation(t *testing.T) {
	// Org 1001 owns offer ID 1
	// Org 2002 attempts to retrieve offer ID 1
	mockSvc := &mockContractRatesCarrierService{
		getByIDFn: func(ctx context.Context, orgID int64, id int64) (*domain.ContractRateOfferDetails, error) {
			if orgID == 1001 && id == 1 {
				return &domain.ContractRateOfferDetails{
					Offer: &domain.MscContractRateRecord{ID: 1, OrgID: 1001, OfferReference: "SECRET_CONTRACT_A"},
				}, nil
			}
			// When queried with another orgID, repository returns ErrNotFound
			return nil, carrierService.ErrContractRateOfferNotFound
		},
	}

	routerOrg2 := setupContractRatesRouter(mockSvc, 2002)

	req := httptest.NewRequest(http.MethodGet, "/carriers/msc/contract-rates/1", nil)
	rec := httptest.NewRecorder()

	routerOrg2.ServeHTTP(rec, req)
	assert.Equal(t, http.StatusNotFound, rec.Code, "Cross-tenant access must be rejected as NOT_FOUND")
	assert.NotContains(t, rec.Body.String(), "SECRET_CONTRACT_A")
}

// ─────────────────────────────────────────────────────────────────────────────
// 7. Error Translation Tests
// ─────────────────────────────────────────────────────────────────────────────

func TestContractRates_HTTP_ErrorTranslation(t *testing.T) {
	tests := []struct {
		name         string
		simulatedErr error
		expectedHTTP int
		errSubstring string
	}{
		{
			name:         "401_AuthFailed",
			simulatedErr: domain.NewIntegrationError("MSC", "GET_OFFER", domain.ErrCodeAuthFailed, "MSC authentication failed", http.StatusUnauthorized, false, nil),
			expectedHTTP: http.StatusUnauthorized,
			errSubstring: "MSC authentication failed",
		},
		{
			name:         "403_Forbidden",
			simulatedErr: domain.NewIntegrationError("MSC", "GET_OFFER", domain.ErrCodeForbidden, "Account lacks contract rate scope", http.StatusForbidden, false, nil),
			expectedHTTP: http.StatusForbidden,
			errSubstring: "Account lacks contract rate scope",
		},
		{
			name:         "404_NotFound",
			simulatedErr: domain.NewIntegrationError("MSC", "GET_OFFER", domain.ErrCodeNotFound, "Offer reference not found", http.StatusNotFound, false, nil),
			expectedHTTP: http.StatusNotFound,
			errSubstring: "Offer reference not found",
		},
		{
			name:         "424_FailedDependency",
			simulatedErr: domain.NewIntegrationError("MSC", "GET_OFFER", domain.ErrCodeUnavailable, "MSC pricing service dependency failure", 424, true, nil),
			expectedHTTP: 424,
			errSubstring: "MSC pricing service dependency failure",
		},
		{
			name:         "429_RateLimited",
			simulatedErr: domain.NewIntegrationError("MSC", "GET_OFFER", domain.ErrCodeRateLimited, "Rate limit exceeded", http.StatusTooManyRequests, true, nil),
			expectedHTTP: http.StatusTooManyRequests,
			errSubstring: "Rate limit exceeded",
		},
		{
			name:         "500_InternalGatewayError",
			simulatedErr: domain.NewIntegrationError("MSC", "GET_OFFER", domain.ErrCodeInternal, "MSC internal gateway failure", http.StatusInternalServerError, true, nil),
			expectedHTTP: http.StatusInternalServerError,
			errSubstring: "MSC internal gateway failure",
		},
	}

	for _, tc := range tests {
		t.Run(tc.name, func(t *testing.T) {
			mockSvc := &mockContractRatesCarrierService{
				searchByCarrierFn: func(ctx context.Context, orgID int64, carrierCodeOrSCAC string, query domain.MscContractRateQuery, persist bool, bypassCache bool) (*domain.MscCustomerOfferResult, *domain.MscContractRateRecord, error) {
					return nil, nil, tc.simulatedErr
				},
			}
			router := setupContractRatesRouter(mockSvc, 1001)

			payload := map[string]interface{}{
				"offerReference": "FYKWYM47X.00004",
				"rateHolderCode": "RH-10023",
				"reason":         "RateInquiry",
			}
			bodyBytes, _ := json.Marshal(payload)
			req := httptest.NewRequest(http.MethodPost, "/carriers/msc/contract-rates/search", bytes.NewReader(bodyBytes))
			req.Header.Set("Content-Type", "application/json")
			rec := httptest.NewRecorder()

			router.ServeHTTP(rec, req)
			assert.Equal(t, tc.expectedHTTP, rec.Code)
			assert.Contains(t, rec.Body.String(), tc.errSubstring)
		})
	}
}

// ─────────────────────────────────────────────────────────────────────────────
// 8. Model Mapping & Multi-Currency Accessorial Persistence Tests
// ─────────────────────────────────────────────────────────────────────────────

func TestContractRates_ModelMapping(t *testing.T) {
	// Parse sample swagger response
	parsedResult, err := domain.ParseMscOfferResponse([]byte(sampleMscOfferSwaggerArray))
	require.NoError(t, err)
	require.Len(t, parsedResult.Offers, 1)

	offer := parsedResult.Offers[0]
	intID := int64(15)

	record, charges := carrierService.ExportMapMscOfferToRecord(1001, &intID, "MSC", "MSCU", offer, parsedResult.RawJSON)
	require.NotNil(t, record)

	// Verify root offer fields
	assert.Equal(t, int64(1001), record.OrgID)
	assert.Equal(t, &intID, record.CarrierIntegrationID)
	assert.Equal(t, "MSC", record.CarrierCode)
	assert.Equal(t, "MSCU", record.CarrierSCAC)
	assert.Equal(t, "FYKWYM47X.00004", record.OfferReference)
	assert.Equal(t, 4, record.Version)
	assert.Equal(t, "RH-10023", record.RateHolderCode)
	assert.Equal(t, "USD", record.FreightCurrency)
	assert.Equal(t, 70000.0, record.FreightAmount)

	require.NotNil(t, record.OriginPort)
	assert.Equal(t, "CNSHA", *record.OriginPort)
	require.NotNil(t, record.DestinationPort)
	assert.Equal(t, "USLAX", *record.DestinationPort)
	require.NotNil(t, record.EquipmentType)
	assert.Equal(t, "40HC", *record.EquipmentType)

	// Verify accessorial charges mapping & multi-currency isolation
	require.Len(t, charges, 5)

	currencies := make(map[string]bool)
	for _, ch := range charges {
		currencies[ch.Currency] = true
	}
	assert.True(t, currencies["USD"], "Must preserve USD freight accessorial charge")
	assert.True(t, currencies["GBP"], "Must preserve GBP origin charges independently")
	assert.True(t, currencies["MYR"], "Must preserve MYR destination charge independently")

	// Verify BRC charge details
	var brcCharge *domain.MscContractRateChargeRecord
	for i := range charges {
		if charges[i].ChargeCode == "BRC" {
			brcCharge = &charges[i]
			break
		}
	}
	require.NotNil(t, brcCharge)
	assert.Equal(t, "USD", brcCharge.Currency)
	assert.Equal(t, "Teu", *brcCharge.ChargeLevel)
	assert.NotEmpty(t, brcCharge.RatesDetailJSON, "Must preserve discrete time-series rates breakdown")
}
