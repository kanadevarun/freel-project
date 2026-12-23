package carrier_test

import (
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

type mockConsumptionCarrierService struct {
	carrierService.CarrierService
	getConsumptionFn func(ctx context.Context, orgID int64, carrierCode string, filter domain.ConsumptionFilter) (*domain.NormalizedConsumptionReport, error)
	getOverviewFn    func(ctx context.Context, orgID int64, filter domain.ConsumptionFilter) (*domain.ConsumptionOverview, error)
	getAPIBreakdownFn func(ctx context.Context, orgID int64, filter domain.ConsumptionFilter) (*domain.ConsumptionAPIBreakdownResponse, error)
	getSyncStatusFn  func(ctx context.Context, orgID int64, carrierCode string) ([]domain.ConsumptionSyncMetadataRecord, error)
	syncCarrierFn    func(ctx context.Context, orgID int64, carrierCode string, filter domain.ConsumptionFilter) (*domain.ConsumptionSyncResponse, error)
}

func (m *mockConsumptionCarrierService) GetCarrierConsumption(ctx context.Context, orgID int64, carrierCode string, filter domain.ConsumptionFilter) (*domain.NormalizedConsumptionReport, error) {
	if m.getConsumptionFn != nil {
		return m.getConsumptionFn(ctx, orgID, carrierCode, filter)
	}
	return &domain.NormalizedConsumptionReport{
		CarrierCode:     carrierCode,
		ReportingSource: domain.SourceProviderReported,
		Period:          domain.PeriodToday,
		TotalRequests:   100,
	}, nil
}

func (m *mockConsumptionCarrierService) GetConsumptionOverview(ctx context.Context, orgID int64, filter domain.ConsumptionFilter) (*domain.ConsumptionOverview, error) {
	if m.getOverviewFn != nil {
		return m.getOverviewFn(ctx, orgID, filter)
	}
	return &domain.ConsumptionOverview{
		TotalRequests: 100,
		Period:        domain.PeriodToday,
	}, nil
}

func (m *mockConsumptionCarrierService) GetConsumptionAPIBreakdown(ctx context.Context, orgID int64, filter domain.ConsumptionFilter) (*domain.ConsumptionAPIBreakdownResponse, error) {
	if m.getAPIBreakdownFn != nil {
		return m.getAPIBreakdownFn(ctx, orgID, filter)
	}
	return &domain.ConsumptionAPIBreakdownResponse{
		Period:        domain.PeriodToday,
		TotalAPIs:     1,
		TotalRequests: 100,
		APIs: []domain.APIBreakdownItem{
			{CarrierCode: "MSC", APIName: "TrackAndTrace", TotalRequests: 100, SuccessfulRequests: 100, SuccessPercentage: 100.0},
		},
	}, nil
}

func (m *mockConsumptionCarrierService) GetConsumptionSyncStatus(ctx context.Context, orgID int64, carrierCode string) ([]domain.ConsumptionSyncMetadataRecord, error) {
	if m.getSyncStatusFn != nil {
		return m.getSyncStatusFn(ctx, orgID, carrierCode)
	}
	now := time.Now().UTC()
	return []domain.ConsumptionSyncMetadataRecord{
		{OrgID: orgID, CarrierCode: carrierCode, ReportingSource: domain.SourceProviderReported, Status: "SUCCESS", LastSyncedAt: &now},
	}, nil
}

func (m *mockConsumptionCarrierService) SyncCarrierConsumption(ctx context.Context, orgID int64, carrierCode string, filter domain.ConsumptionFilter) (*domain.ConsumptionSyncResponse, error) {
	if m.syncCarrierFn != nil {
		return m.syncCarrierFn(ctx, orgID, carrierCode, filter)
	}
	return &domain.ConsumptionSyncResponse{
		Status:          "SUCCESS",
		CarrierCode:     carrierCode,
		ReportingSource: domain.SourceProviderReported,
		TotalRequests:   112,
		Message:         "Synchronized successfully",
		SyncedAt:        time.Now().UTC(),
	}, nil
}

func setupConsumptionTestRouter(svc carrierService.CarrierService) *chi.Mux {
	r := chi.NewRouter()
	handler := carrierTransport.NewCarrierHandler(svc)

	r.Route("/api/v1/carriers", func(sub chi.Router) {
		sub.Get("/consumption/overview", handler.HandleGetConsumptionOverview)
		sub.Get("/consumption/apis", handler.HandleGetConsumptionAPIBreakdown)
		sub.Get("/consumption/sync-status", handler.HandleGetConsumptionSyncStatus)
		sub.Get("/{carrier}/consumption", handler.HandleGetCarrierConsumption)
		sub.Get("/{carrier}/consumption/apis", handler.HandleGetConsumptionAPIBreakdown)
		sub.Get("/{carrier}/consumption/sync-status", handler.HandleGetConsumptionSyncStatus)
		sub.Post("/{carrier}/consumption/sync", handler.HandleSyncCarrierConsumption)
	})

	return r
}

func TestHandleGetCarrierConsumption_Unauthorized(t *testing.T) {
	svc := &mockConsumptionCarrierService{}
	router := setupConsumptionTestRouter(svc)

	req := httptest.NewRequest(http.MethodGet, "/api/v1/carriers/MSC/consumption", nil)
	w := httptest.NewRecorder()

	router.ServeHTTP(w, req)
	assert.Equal(t, http.StatusUnauthorized, w.Code)
}

func TestHandleGetCarrierConsumption_ForbiddenNonAdmin(t *testing.T) {
	svc := &mockConsumptionCarrierService{}
	router := setupConsumptionTestRouter(svc)

	forbiddenRoles := []string{"CUSTOMER", "SHIPPER", "CONSIGNEE", "SALES", "GUEST", "VENDOR"}

	for _, role := range forbiddenRoles {
		t.Run(role, func(t *testing.T) {
			req := httptest.NewRequest(http.MethodGet, "/api/v1/carriers/MSC/consumption", nil)
			ctx := context.WithValue(req.Context(), middleware.UserContextKey, middleware.UserContext{
				OrgID:  100,
				UserID: 50,
				Role:   role,
			})
			req = req.WithContext(ctx)
			w := httptest.NewRecorder()

			router.ServeHTTP(w, req)
			assert.Equal(t, http.StatusForbidden, w.Code)

			var resp map[string]interface{}
			err := json.Unmarshal(w.Body.Bytes(), &resp)
			require.NoError(t, err)
			assert.False(t, resp["success"].(bool))
		})
	}
}

func TestHandleGetCarrierConsumption_AuthorizedSuperAdmin(t *testing.T) {
	svc := &mockConsumptionCarrierService{
		getConsumptionFn: func(ctx context.Context, orgID int64, carrierCode string, filter domain.ConsumptionFilter) (*domain.NormalizedConsumptionReport, error) {
			assert.Equal(t, int64(100), orgID)
			assert.Equal(t, "MSC", carrierCode)
			assert.Equal(t, domain.PeriodToday, filter.Period)

			return &domain.NormalizedConsumptionReport{
				CarrierCode:        "MSC",
				CarrierName:        "Mediterranean Shipping Company",
				ReportingSource:    domain.SourceProviderReported,
				Period:             domain.PeriodToday,
				TotalRequests:      112,
				SuccessfulRequests: 79,
				FailedRequests:     33,
				SuccessPercentage:  70.54,
				ErrorPercentage:    29.46,
				LastUpdated:        time.Now().UTC(),
			}, nil
		},
	}
	router := setupConsumptionTestRouter(svc)

	req := httptest.NewRequest(http.MethodGet, "/api/v1/carriers/MSC/consumption?period=TODAY", nil)
	ctx := context.WithValue(req.Context(), middleware.UserContextKey, middleware.UserContext{
		OrgID:  100,
		UserID: 1,
		Role:   "SUPER_ADMIN",
	})
	req = req.WithContext(ctx)
	w := httptest.NewRecorder()

	router.ServeHTTP(w, req)
	assert.Equal(t, http.StatusOK, w.Code)

	var resp struct {
		Success bool                                `json:"success"`
		Data    domain.NormalizedConsumptionReport `json:"data"`
	}
	err := json.Unmarshal(w.Body.Bytes(), &resp)
	require.NoError(t, err)
	assert.True(t, resp.Success)
	assert.Equal(t, "MSC", resp.Data.CarrierCode)
	assert.Equal(t, int64(112), resp.Data.TotalRequests)

	// Security Verification: Zero secret exposure in response
	rawJSON := w.Body.String()
	assert.NotContains(t, rawJSON, "Ocp-Apim-Subscription-Key")
	assert.NotContains(t, rawJSON, "CARRIER_ENCRYPTION_KEY")
	assert.NotContains(t, rawJSON, "secret")
}

func TestHandleGetConsumptionOverview_Authorized(t *testing.T) {
	svc := &mockConsumptionCarrierService{
		getOverviewFn: func(ctx context.Context, orgID int64, filter domain.ConsumptionFilter) (*domain.ConsumptionOverview, error) {
			assert.Equal(t, int64(100), orgID)
			return &domain.ConsumptionOverview{
				TotalRequests:      200,
				SuccessfulRequests: 180,
				FailedRequests:     20,
				SuccessPercentage:  90.0,
				ErrorPercentage:    10.0,
				Period:             domain.PeriodCurrentWeek,
				LastUpdated:        time.Now().UTC(),
			}, nil
		},
	}
	router := setupConsumptionTestRouter(svc)

	req := httptest.NewRequest(http.MethodGet, "/api/v1/carriers/consumption/overview?period=CURRENT_WEEK", nil)
	ctx := context.WithValue(req.Context(), middleware.UserContextKey, middleware.UserContext{
		OrgID:  100,
		UserID: 1,
		Role:   "ADMIN",
	})
	req = req.WithContext(ctx)
	w := httptest.NewRecorder()

	router.ServeHTTP(w, req)
	assert.Equal(t, http.StatusOK, w.Code)

	var resp struct {
		Success bool                       `json:"success"`
		Data    domain.ConsumptionOverview `json:"data"`
	}
	err := json.Unmarshal(w.Body.Bytes(), &resp)
	require.NoError(t, err)
	assert.True(t, resp.Success)
	assert.Equal(t, int64(200), resp.Data.TotalRequests)
	assert.Equal(t, 90.0, resp.Data.SuccessPercentage)
}

func TestHandleGetConsumptionAPIBreakdown_Authorized(t *testing.T) {
	svc := &mockConsumptionCarrierService{
		getAPIBreakdownFn: func(ctx context.Context, orgID int64, filter domain.ConsumptionFilter) (*domain.ConsumptionAPIBreakdownResponse, error) {
			assert.Equal(t, int64(100), orgID)
			assert.Equal(t, "MSC", filter.Carrier)
			return &domain.ConsumptionAPIBreakdownResponse{
				Period:             domain.PeriodToday,
				ReportingSource:    domain.SourceProviderReported,
				TotalAPIs:          1,
				TotalRequests:      79,
				SuccessfulRequests: 79,
				SuccessPercentage:  100.0,
				APIs: []domain.APIBreakdownItem{
					{CarrierCode: "MSC", APIName: "TrackAndTrace", TotalRequests: 79, SuccessfulRequests: 79, SuccessPercentage: 100.0},
				},
				LastUpdated: time.Now().UTC(),
			}, nil
		},
	}
	router := setupConsumptionTestRouter(svc)

	req := httptest.NewRequest(http.MethodGet, "/api/v1/carriers/MSC/consumption/apis?period=TODAY", nil)
	ctx := context.WithValue(req.Context(), middleware.UserContextKey, middleware.UserContext{
		OrgID:  100,
		UserID: 1,
		Role:   "CARRIER_MANAGER",
	})
	req = req.WithContext(ctx)
	w := httptest.NewRecorder()

	router.ServeHTTP(w, req)
	assert.Equal(t, http.StatusOK, w.Code)

	var resp struct {
		Success bool                                   `json:"success"`
		Data    domain.ConsumptionAPIBreakdownResponse `json:"data"`
	}
	err := json.Unmarshal(w.Body.Bytes(), &resp)
	require.NoError(t, err)
	assert.True(t, resp.Success)
	assert.Equal(t, 1, resp.Data.TotalAPIs)
	assert.Equal(t, "TrackAndTrace", resp.Data.APIs[0].APIName)
}

func TestHandleSyncCarrierConsumption_Authorized(t *testing.T) {
	svc := &mockConsumptionCarrierService{
		syncCarrierFn: func(ctx context.Context, orgID int64, carrierCode string, filter domain.ConsumptionFilter) (*domain.ConsumptionSyncResponse, error) {
			assert.Equal(t, int64(100), orgID)
			assert.Equal(t, "MSC", carrierCode)
			return &domain.ConsumptionSyncResponse{
				Status:          "SUCCESS",
				CarrierCode:     "MSC",
				ReportingSource: domain.SourceProviderReported,
				TotalRequests:   112,
				Message:         "Synchronized successfully",
				SyncedAt:        time.Now().UTC(),
			}, nil
		},
	}
	router := setupConsumptionTestRouter(svc)

	req := httptest.NewRequest(http.MethodPost, "/api/v1/carriers/MSC/consumption/sync", nil)
	ctx := context.WithValue(req.Context(), middleware.UserContextKey, middleware.UserContext{
		OrgID:  100,
		UserID: 1,
		Role:   "OWNER",
	})
	req = req.WithContext(ctx)
	w := httptest.NewRecorder()

	router.ServeHTTP(w, req)
	assert.Equal(t, http.StatusOK, w.Code)

	var resp struct {
		Success bool                           `json:"success"`
		Data    domain.ConsumptionSyncResponse `json:"data"`
	}
	err := json.Unmarshal(w.Body.Bytes(), &resp)
	require.NoError(t, err)
	assert.True(t, resp.Success)
	assert.Equal(t, "SUCCESS", resp.Data.Status)
	assert.Equal(t, int64(112), resp.Data.TotalRequests)
}

func TestHandleSyncCarrierConsumption_ForbiddenNonAdmin(t *testing.T) {
	svc := &mockConsumptionCarrierService{}
	router := setupConsumptionTestRouter(svc)

	req := httptest.NewRequest(http.MethodPost, "/api/v1/carriers/MSC/consumption/sync", nil)
	ctx := context.WithValue(req.Context(), middleware.UserContextKey, middleware.UserContext{
		OrgID:  100,
		UserID: 50,
		Role:   "CUSTOMER",
	})
	req = req.WithContext(ctx)
	w := httptest.NewRecorder()

	router.ServeHTTP(w, req)
	assert.Equal(t, http.StatusForbidden, w.Code)
}

func TestHandleGetConsumptionSyncStatus_Authorized(t *testing.T) {
	svc := &mockConsumptionCarrierService{}
	router := setupConsumptionTestRouter(svc)

	req := httptest.NewRequest(http.MethodGet, "/api/v1/carriers/MSC/consumption/sync-status", nil)
	ctx := context.WithValue(req.Context(), middleware.UserContextKey, middleware.UserContext{
		OrgID:  100,
		UserID: 1,
		Role:   "ADMIN",
	})
	req = req.WithContext(ctx)
	w := httptest.NewRecorder()

	router.ServeHTTP(w, req)
	assert.Equal(t, http.StatusOK, w.Code)

	var resp struct {
		Success bool                                   `json:"success"`
		Data    []domain.ConsumptionSyncMetadataRecord `json:"data"`
	}
	err := json.Unmarshal(w.Body.Bytes(), &resp)
	require.NoError(t, err)
	assert.True(t, resp.Success)
	assert.Len(t, resp.Data, 1)
	assert.Equal(t, "SUCCESS", resp.Data[0].Status)
}
