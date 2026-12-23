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
	"github.com/stretchr/testify/assert"
	"github.com/stretchr/testify/require"

	"github.com/freel/backend/internal/carrier/domain"
	carrierService "github.com/freel/backend/internal/carrier/service"
	carrierTransport "github.com/freel/backend/internal/carrier/transport"
	"github.com/freel/backend/internal/middleware"
)

// mockOneContractRatesCarrierService provides mock CarrierService functions for ONE Contract Rates
type mockOneContractRatesCarrierService struct {
	carrierService.CarrierService
	searchOneFn          func(ctx context.Context, orgID int64, integrationID int64, req domain.OneContractRateRequest, persist bool, bypassCache bool) (*domain.OneContractRateResponse, []domain.OneContractRateFullRecord, error)
	searchOneByCarrierFn func(ctx context.Context, orgID int64, carrierCodeOrSCAC string, req domain.OneContractRateRequest, persist bool, bypassCache bool) (*domain.OneContractRateResponse, []domain.OneContractRateFullRecord, error)
	getOneByIDFn         func(ctx context.Context, orgID int64, id int64) (*domain.OneContractRateFullRecord, error)
	getOneByInquiryFn    func(ctx context.Context, orgID int64, inquiryID string) ([]domain.OneContractRateFullRecord, error)
	listOneFn            func(ctx context.Context, orgID int64, filter domain.OneContractRateFilter) ([]domain.OneContractRateFullRecord, int, error)
}

func (m *mockOneContractRatesCarrierService) SearchOneContractRates(ctx context.Context, orgID int64, integrationID int64, req domain.OneContractRateRequest, persist bool, bypassCache bool) (*domain.OneContractRateResponse, []domain.OneContractRateFullRecord, error) {
	if m.searchOneFn != nil {
		return m.searchOneFn(ctx, orgID, integrationID, req, persist, bypassCache)
	}
	return nil, nil, nil
}

func (m *mockOneContractRatesCarrierService) SearchOneContractRatesByCarrier(ctx context.Context, orgID int64, carrierCodeOrSCAC string, req domain.OneContractRateRequest, persist bool, bypassCache bool) (*domain.OneContractRateResponse, []domain.OneContractRateFullRecord, error) {
	if m.searchOneByCarrierFn != nil {
		return m.searchOneByCarrierFn(ctx, orgID, carrierCodeOrSCAC, req, persist, bypassCache)
	}
	return nil, nil, nil
}

func (m *mockOneContractRatesCarrierService) GetOneContractRateByID(ctx context.Context, orgID int64, id int64) (*domain.OneContractRateFullRecord, error) {
	if m.getOneByIDFn != nil {
		return m.getOneByIDFn(ctx, orgID, id)
	}
	return nil, nil
}

func (m *mockOneContractRatesCarrierService) GetOneContractRatesByInquiry(ctx context.Context, orgID int64, inquiryID string) ([]domain.OneContractRateFullRecord, error) {
	if m.getOneByInquiryFn != nil {
		return m.getOneByInquiryFn(ctx, orgID, inquiryID)
	}
	return nil, nil
}

func (m *mockOneContractRatesCarrierService) ListOneContractRates(ctx context.Context, orgID int64, filter domain.OneContractRateFilter) ([]domain.OneContractRateFullRecord, int, error) {
	if m.listOneFn != nil {
		return m.listOneFn(ctx, orgID, filter)
	}
	return nil, 0, nil
}

// setupOneRatesRouter initializes a Chi router with ONE Contract Rates endpoints
func setupOneRatesRouter(mockSvc *mockOneContractRatesCarrierService) http.Handler {
	handler := carrierTransport.NewCarrierHandler(mockSvc)
	r := chi.NewRouter()

	r.Post("/carrier-integrations/{id}/contract-rates/one/search", handler.HandleSearchOneContractRates)
	r.Post("/carriers/{carrier}/contract-rates/one/search", handler.HandleSearchOneContractRatesByCarrier)
	r.Post("/carriers/one/contract-rates/search", handler.HandleSearchOneContractRatesByCarrier)
	r.Get("/carriers/{carrier}/contract-rates/one", handler.HandleListSavedOneContractRates)
	r.Get("/carriers/one/contract-rates", handler.HandleListSavedOneContractRates)
	r.Get("/carriers/{carrier}/contract-rates/one/{rateId}", handler.HandleGetSavedOneContractRateByID)
	r.Get("/carriers/one/contract-rates/{rateId}", handler.HandleGetSavedOneContractRateByID)
	r.Get("/carriers/{carrier}/contract-rates/one/inquiry/{inquiryId}", handler.HandleGetSavedOneContractRatesByInquiry)
	r.Get("/carriers/one/contract-rates/inquiry/{inquiryId}", handler.HandleGetSavedOneContractRatesByInquiry)

	return r
}

func withOneAuthContext(req *http.Request, orgID, userID int64) *http.Request {
	ctx := context.WithValue(req.Context(), middleware.UserContextKey, middleware.UserContext{
		UserID: userID,
		OrgID:  orgID,
		Role:   "ADMIN",
	})
	return req.WithContext(ctx)
}

func TestOneContractRates_API_AuthenticationRequired(t *testing.T) {
	mockSvc := &mockOneContractRatesCarrierService{}
	router := setupOneRatesRouter(mockSvc)

	// 1. Unauthenticated Search
	body, _ := json.Marshal(map[string]interface{}{"porCode": "SGSIN"})
	req := httptest.NewRequest("POST", "/carriers/one/contract-rates/search", bytes.NewReader(body))
	w := httptest.NewRecorder()
	router.ServeHTTP(w, req)
	assert.Equal(t, http.StatusUnauthorized, w.Code)

	// 2. Unauthenticated List
	req2 := httptest.NewRequest("GET", "/carriers/one/contract-rates", nil)
	w2 := httptest.NewRecorder()
	router.ServeHTTP(w2, req2)
	assert.Equal(t, http.StatusUnauthorized, w2.Code)

	// 3. Unauthenticated GetByID
	req3 := httptest.NewRequest("GET", "/carriers/one/contract-rates/42", nil)
	w3 := httptest.NewRecorder()
	router.ServeHTTP(w3, req3)
	assert.Equal(t, http.StatusUnauthorized, w3.Code)
}

func TestOneContractRates_API_SearchPreflightValidation(t *testing.T) {
	mockSvc := &mockOneContractRatesCarrierService{}
	router := setupOneRatesRouter(mockSvc)

	tests := []struct {
		name       string
		payload    map[string]interface{}
		expectCode int
	}{
		{
			name:       "Missing porCode",
			payload:    map[string]interface{}{"delCode": "USLAX", "receiveTerm": "CY", "deliveryTerm": "CY", "effectiveDate": "2026-11-06", "cargoType": "GC", "containerSize": []string{"D2"}},
			expectCode: http.StatusBadRequest,
		},
		{
			name:       "Invalid receiveTerm",
			payload:    map[string]interface{}{"porCode": "SGSIN", "delCode": "USLAX", "receiveTerm": "INVALID", "deliveryTerm": "CY", "effectiveDate": "2026-11-06", "cargoType": "GC", "containerSize": []string{"D2"}},
			expectCode: http.StatusBadRequest,
		},
		{
			name:       "Malformed JSON",
			payload:    nil,
			expectCode: http.StatusBadRequest,
		},
	}

	for _, tc := range tests {
		t.Run(tc.name, func(t *testing.T) {
			var body []byte
			if tc.payload != nil {
				body, _ = json.Marshal(tc.payload)
			} else {
				body = []byte("not valid json{")
			}
			req := httptest.NewRequest("POST", "/carriers/one/contract-rates/search", bytes.NewReader(body))
			req = withOneAuthContext(req, 1, 10)
			w := httptest.NewRecorder()
			router.ServeHTTP(w, req)
			assert.Equal(t, tc.expectCode, w.Code)
		})
	}
}

func TestOneContractRates_API_SearchByCarrier_Success(t *testing.T) {
	mockSvc := &mockOneContractRatesCarrierService{
		searchOneByCarrierFn: func(ctx context.Context, orgID int64, carrierCodeOrSCAC string, req domain.OneContractRateRequest, persist bool, bypassCache bool) (*domain.OneContractRateResponse, []domain.OneContractRateFullRecord, error) {
			assert.Equal(t, int64(100), orgID)
			assert.Equal(t, "one", carrierCodeOrSCAC)
			assert.Equal(t, "SGSIN", req.PorCode)
			assert.Equal(t, "USLAX", req.DelCode)
			assert.True(t, persist)

			resp := &domain.OneContractRateResponse{
				Contents: [][]domain.OneContractRateRecord{
					{
						{
							Contract: domain.OneContractInfo{
								ContractNumber: "CON-2026-ONE",
							},
							Route: domain.OneContractRoute{
								PlaceOfReceipt: "SGSIN",
								Delivery:       "USLAX",
							},
							Rate: []domain.OneContractRateDetail{
								{
									RatingUnit:   "D2",
									OceanFreight: 1850.0,
									OftCurrency:  "USD",
								},
							},
						},
					},
				},
			}
			saved := []domain.OneContractRateFullRecord{
				{
					Rate: domain.OneContractRateDbRecord{
						ID:              123,
						OrgID:           orgID,
						ContractNumber:  "CON-2026-ONE",
						PlaceOfReceipt:  "SGSIN",
						PlaceOfDelivery: "USLAX",
						CreatedAt:       time.Now(),
					},
				},
			}
			return resp, saved, nil
		},
	}
	router := setupOneRatesRouter(mockSvc)

	reqPayload := domain.OneContractRateSearchRequest{
		OneContractRateRequest: domain.OneContractRateRequest{
			PorCode:       "SGSIN",
			DelCode:       "USLAX",
			ReceiveTerm:   "CY",
			DeliveryTerm:  "CY",
			EffectiveDate: "2026-11-06",
			CargoType:     "GC",
			ContainerSize: []string{"D2"},
		},
		Persist: true,
	}
	body, _ := json.Marshal(reqPayload)
	req := httptest.NewRequest("POST", "/carriers/one/contract-rates/search", bytes.NewReader(body))
	req = withOneAuthContext(req, 100, 10)
	w := httptest.NewRecorder()
	router.ServeHTTP(w, req)

	assert.Equal(t, http.StatusOK, w.Code)
	var resp map[string]interface{}
	err := json.Unmarshal(w.Body.Bytes(), &resp)
	require.NoError(t, err)
	assert.True(t, resp["success"].(bool))
	data := resp["data"].(map[string]interface{})
	assert.NotNil(t, data["result"])
	assert.NotNil(t, data["savedRecords"])
}

func TestOneContractRates_API_SearchByIntegrationID_Success(t *testing.T) {
	mockSvc := &mockOneContractRatesCarrierService{
		searchOneFn: func(ctx context.Context, orgID int64, integrationID int64, req domain.OneContractRateRequest, persist bool, bypassCache bool) (*domain.OneContractRateResponse, []domain.OneContractRateFullRecord, error) {
			assert.Equal(t, int64(200), orgID)
			assert.Equal(t, int64(45), integrationID)
			return &domain.OneContractRateResponse{Contents: [][]domain.OneContractRateRecord{}}, nil, nil
		},
	}
	router := setupOneRatesRouter(mockSvc)

	reqPayload := domain.OneContractRateSearchRequest{
		OneContractRateRequest: domain.OneContractRateRequest{
			PorCode:       "SGSIN",
			DelCode:       "NLRTM",
			ReceiveTerm:   "CY",
			DeliveryTerm:  "CY",
			EffectiveDate: "2026-11-06",
			CargoType:     "GC",
			ContainerSize: []string{"D4"},
		},
	}
	body, _ := json.Marshal(reqPayload)
	req := httptest.NewRequest("POST", "/carrier-integrations/45/contract-rates/one/search", bytes.NewReader(body))
	req = withOneAuthContext(req, 200, 10)
	w := httptest.NewRecorder()
	router.ServeHTTP(w, req)

	assert.Equal(t, http.StatusOK, w.Code)
}

func TestOneContractRates_API_ListSavedOffers(t *testing.T) {
	mockSvc := &mockOneContractRatesCarrierService{
		listOneFn: func(ctx context.Context, orgID int64, filter domain.OneContractRateFilter) ([]domain.OneContractRateFullRecord, int, error) {
			assert.Equal(t, int64(300), orgID)
			assert.Equal(t, "SGSIN", filter.PlaceOfReceipt)
			assert.Equal(t, 10, filter.Limit)
			assert.Equal(t, 20, filter.Offset)

			items := []domain.OneContractRateFullRecord{
				{
					Rate: domain.OneContractRateDbRecord{
						ID:             55,
						ContractNumber: "CON-99",
					},
				},
			}
			return items, 1, nil
		},
	}
	router := setupOneRatesRouter(mockSvc)

	req := httptest.NewRequest("GET", "/carriers/one/contract-rates?placeOfReceipt=SGSIN&limit=10&offset=20", nil)
	req = withOneAuthContext(req, 300, 10)
	w := httptest.NewRecorder()
	router.ServeHTTP(w, req)

	assert.Equal(t, http.StatusOK, w.Code)
	var resp map[string]interface{}
	err := json.Unmarshal(w.Body.Bytes(), &resp)
	require.NoError(t, err)
	data := resp["data"].(map[string]interface{})
	assert.Equal(t, float64(1), data["total"])
}

func TestOneContractRates_API_GetByID_NotFoundAndFound(t *testing.T) {
	mockSvc := &mockOneContractRatesCarrierService{
		getOneByIDFn: func(ctx context.Context, orgID int64, id int64) (*domain.OneContractRateFullRecord, error) {
			if id == 999 {
				return nil, carrierService.ErrContractRateOfferNotFound
			}
			return &domain.OneContractRateFullRecord{
				Rate: domain.OneContractRateDbRecord{
					ID:             id,
					ContractNumber: "CON-123",
				},
			}, nil
		},
	}
	router := setupOneRatesRouter(mockSvc)

	// 1. Not Found
	reqNF := httptest.NewRequest("GET", "/carriers/one/contract-rates/999", nil)
	reqNF = withOneAuthContext(reqNF, 400, 10)
	wNF := httptest.NewRecorder()
	router.ServeHTTP(wNF, reqNF)
	assert.Equal(t, http.StatusNotFound, wNF.Code)

	// 2. Found
	reqF := httptest.NewRequest("GET", "/carriers/one/contract-rates/123", nil)
	reqF = withOneAuthContext(reqF, 400, 10)
	wF := httptest.NewRecorder()
	router.ServeHTTP(wF, reqF)
	assert.Equal(t, http.StatusOK, wF.Code)
}

func TestOneContractRates_API_GetByInquiry(t *testing.T) {
	mockSvc := &mockOneContractRatesCarrierService{
		getOneByInquiryFn: func(ctx context.Context, orgID int64, inquiryID string) ([]domain.OneContractRateFullRecord, error) {
			assert.Equal(t, "INQ-ONE-TEST", inquiryID)
			return []domain.OneContractRateFullRecord{
				{
					Rate: domain.OneContractRateDbRecord{
						ID:        77,
						InquiryID: inquiryID,
					},
				},
			}, nil
		},
	}
	router := setupOneRatesRouter(mockSvc)

	req := httptest.NewRequest("GET", "/carriers/one/contract-rates/inquiry/INQ-ONE-TEST", nil)
	req = withOneAuthContext(req, 500, 10)
	w := httptest.NewRecorder()
	router.ServeHTTP(w, req)

	assert.Equal(t, http.StatusOK, w.Code)
	var resp map[string]interface{}
	err := json.Unmarshal(w.Body.Bytes(), &resp)
	require.NoError(t, err)
	data := resp["data"].([]interface{})
	assert.Len(t, data, 1)
}
