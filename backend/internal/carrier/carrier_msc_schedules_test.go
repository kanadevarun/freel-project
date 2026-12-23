package carrier_test

import (
	"context"
	"encoding/json"
	"errors"
	"fmt"
	"net/http"
	"net/http/httptest"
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

// ─────────────────────────────────────────────────────────────────────────────
// 1. Adapter Point-to-Point Tests (Single & Array Decoders, Headers, Cursors)
// ─────────────────────────────────────────────────────────────────────────────

func TestMSCCommercialSchedules_Adapter_P2PRoutes_SingleAndArrayDecoders(t *testing.T) {
	singleSolutionJSON := `{
		"solutionNumber": 101,
		"placeOfReceipt": {
			"facilityTypeCode": "POTE",
			"location": {
				"locationName": "ROTTERDAM",
				"UNLocationCode": "NLRTM"
			},
			"dateTime": "2026-06-15T10:00:00Z"
		},
		"placeOfDelivery": {
			"facilityTypeCode": "POTE",
			"location": {
				"locationName": "NEW YORK",
				"UNLocationCode": "USNYC"
			},
			"dateTime": "2026-06-25T14:00:00Z"
		},
		"legs": [
			{
				"sequenceNumber": 1,
				"transport": {
					"modeOfTransport": "VESSEL",
					"vessel": {
						"vesselIMONumber": "9305300",
						"vesselName": "MSC GULSUN",
						"carrierServiceCode": "TA1",
						"universalServiceReference": "SR12345A"
					}
				},
				"departure": {
					"location": { "UNLocationCode": "NLRTM", "locationName": "ROTTERDAM" },
					"dateTime": "2026-06-16T08:00:00Z"
				},
				"arrival": {
					"location": { "UNLocationCode": "USNYC", "locationName": "NEW YORK" },
					"dateTime": "2026-06-25T14:00:00Z"
				}
			}
		]
	}`

	arraySolutionsJSON := fmt.Sprintf("[%s, %s]", singleSolutionJSON, singleSolutionJSON)

	t.Run("Decodes single object response envelope", func(t *testing.T) {
		server := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
			assert.Equal(t, "/point-to-point-routes", r.URL.Path)
			assert.Equal(t, "NLRTM", r.URL.Query().Get("placeOfReceipt"))
			assert.Equal(t, "USNYC", r.URL.Query().Get("placeOfDelivery"))
			assert.Equal(t, "test-msc-secret-key", r.Header.Get("Ocp-Apim-Subscription-Key"))

			w.Header().Set("Content-Type", "application/json")
			w.Header().Set("Next-Page", "cursor-token-page-2")
			w.WriteHeader(http.StatusOK)
			_, _ = w.Write([]byte(singleSolutionJSON))
		}))
		defer server.Close()

		adapter := adapters.NewMscAdapter()
		creds := domain.DecryptedCredentials{
			BaseURL: server.URL,
			APIKey:  "test-msc-secret-key",
		}

		res, err := adapter.GetPointToPointRoutes(context.Background(), creds, domain.EnvProduction, domain.PointToPointRoutesRequest{
			PlaceOfReceipt:  "NLRTM",
			PlaceOfDelivery: "USNYC",
		})
		require.NoError(t, err)
		require.NotNil(t, res)
		assert.Equal(t, "MSC", res.CarrierCode)
		assert.Equal(t, "MSCU", res.CarrierSCAC)
		assert.Len(t, res.Solutions, 1)
		assert.Equal(t, int32(101), res.Solutions[0].SolutionNumber)
		assert.Equal(t, "NLRTM", res.Solutions[0].PlaceOfReceipt.Location.UNLocationCode)
		assert.Equal(t, "USNYC", res.Solutions[0].PlaceOfDelivery.Location.UNLocationCode)
		assert.Equal(t, "cursor-token-page-2", res.NextPageCursor)
		assert.True(t, res.HasMore)
	})

	t.Run("Decodes array of solutions response envelope", func(t *testing.T) {
		server := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
			w.Header().Set("Content-Type", "application/json")
			w.WriteHeader(http.StatusOK)
			_, _ = w.Write([]byte(arraySolutionsJSON))
		}))
		defer server.Close()

		adapter := adapters.NewMscAdapter()
		creds := domain.DecryptedCredentials{
			BaseURL: server.URL,
			APIKey:  "test-msc-secret-key",
		}

		res, err := adapter.GetPointToPointRoutes(context.Background(), creds, domain.EnvProduction, domain.PointToPointRoutesRequest{
			PlaceOfReceipt:  "NLRTM",
			PlaceOfDelivery: "USNYC",
		})
		require.NoError(t, err)
		require.NotNil(t, res)
		assert.Len(t, res.Solutions, 2)
		assert.Equal(t, 2, res.TotalSolutions)
	})
}

// ─────────────────────────────────────────────────────────────────────────────
// 2. Adapter Vessel Schedules Tests (Multi-Shape Decoders)
// ─────────────────────────────────────────────────────────────────────────────

func TestMSCCommercialSchedules_Adapter_VesselSchedules_MultiShapeDecoders(t *testing.T) {
	serviceScheduleJSON := `{
		"carrierServiceName": "EMPIRE EXPRESS",
		"carrierServiceCode": "TA1",
		"universalServiceReference": "SR12345A",
		"vesselSchedules": [
			{
				"vessel": {
					"vesselIMONumber": "9305300",
					"vesselName": "MSC GULSUN",
					"vesselFlag": "PA"
				},
				"isDummyVessel": false,
				"transportCalls": [
					{
						"transportCallReference": "TC-901",
						"carrierVoyageNumber": "2601E",
						"universalVoyageReference": "2601E",
						"location": { "UNLocationCode": "NLRTM", "locationName": "ROTTERDAM" },
						"timestamps": [
							{
								"eventTypeCode": "DEPA",
								"eventDateTime": "2026-06-16T12:00:00Z"
							}
						]
					}
				]
			}
		]
	}`

	wrappedSchemaJSON := fmt.Sprintf(`{"schedules": [%s]}`, serviceScheduleJSON)

	t.Run("Decodes schema wrapped {'schedules': [...]} structure", func(t *testing.T) {
		server := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
			assert.Equal(t, "/vessel-schedules", r.URL.Path)
			assert.Equal(t, "9305300", r.URL.Query().Get("vesselIMONumber"))

			w.Header().Set("Content-Type", "application/json")
			w.WriteHeader(http.StatusOK)
			_, _ = w.Write([]byte(wrappedSchemaJSON))
		}))
		defer server.Close()

		adapter := adapters.NewMscAdapter()
		creds := domain.DecryptedCredentials{BaseURL: server.URL, APIKey: "test-key"}

		res, err := adapter.GetVesselSchedules(context.Background(), creds, domain.EnvProduction, domain.VesselSchedulesRequest{
			VesselIMONumber: "9305300",
		})
		require.NoError(t, err)
		require.NotNil(t, res)
		assert.Len(t, res.Schedules, 1)
		assert.Equal(t, "TA1", res.Schedules[0].CarrierServiceCode)
		assert.Equal(t, "MSC GULSUN", res.Schedules[0].VesselSchedules[0].Vessel.VesselName)
	})

	t.Run("Decodes unwrapped single object example structure", func(t *testing.T) {
		server := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
			w.Header().Set("Content-Type", "application/json")
			w.WriteHeader(http.StatusOK)
			_, _ = w.Write([]byte(serviceScheduleJSON))
		}))
		defer server.Close()

		adapter := adapters.NewMscAdapter()
		creds := domain.DecryptedCredentials{BaseURL: server.URL, APIKey: "test-key"}

		res, err := adapter.GetVesselSchedules(context.Background(), creds, domain.EnvProduction, domain.VesselSchedulesRequest{
			VesselIMONumber: "9305300",
		})
		require.NoError(t, err)
		require.NotNil(t, res)
		assert.Len(t, res.Schedules, 1)
		assert.Equal(t, "EMPIRE EXPRESS", res.Schedules[0].CarrierServiceName)
	})
}

// ─────────────────────────────────────────────────────────────────────────────
// 3. Adapter Port Schedules Tests (Array and Single Object Decoders)
// ─────────────────────────────────────────────────────────────────────────────

func TestMSCCommercialSchedules_Adapter_PortSchedules_DualFormatDecoders(t *testing.T) {
	portScheduleJSON := `{
		"location": {
			"locationName": "ROTTERDAM",
			"UNLocationCode": "NLRTM"
		},
		"vesselSchedules": [
			{
				"vessel": {
					"vesselIMONumber": "9305300",
					"vesselName": "MSC GULSUN"
				},
				"isDummyVessel": false,
				"timestamps": [
					{
						"eventTypeCode": "ARRI",
						"eventDateTime": "2026-06-15T08:00:00Z"
					}
				]
			}
		]
	}`

	arrayPortScheduleJSON := fmt.Sprintf("[%s]", portScheduleJSON)

	t.Run("Decodes array of port schedules", func(t *testing.T) {
		server := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
			assert.Equal(t, "/port-schedules", r.URL.Path)
			assert.Equal(t, "NLRTM", r.URL.Query().Get("UNLocationCode"))
			assert.Equal(t, "2026-06-15", r.URL.Query().Get("date"))

			w.Header().Set("Content-Type", "application/json")
			w.WriteHeader(http.StatusOK)
			_, _ = w.Write([]byte(arrayPortScheduleJSON))
		}))
		defer server.Close()

		adapter := adapters.NewMscAdapter()
		creds := domain.DecryptedCredentials{BaseURL: server.URL, APIKey: "test-key"}

		res, err := adapter.GetPortSchedules(context.Background(), creds, domain.EnvProduction, domain.PortSchedulesRequest{
			UNLocationCode: "NLRTM",
			Date:           "2026-06-15",
		})
		require.NoError(t, err)
		require.NotNil(t, res)
		assert.Len(t, res.Schedules, 1)
		assert.Equal(t, "NLRTM", res.Schedules[0].Location.UNLocationCode)
	})

	t.Run("Decodes single object port schedule", func(t *testing.T) {
		server := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
			w.Header().Set("Content-Type", "application/json")
			w.WriteHeader(http.StatusOK)
			_, _ = w.Write([]byte(portScheduleJSON))
		}))
		defer server.Close()

		adapter := adapters.NewMscAdapter()
		creds := domain.DecryptedCredentials{BaseURL: server.URL, APIKey: "test-key"}

		res, err := adapter.GetPortSchedules(context.Background(), creds, domain.EnvProduction, domain.PortSchedulesRequest{
			UNLocationCode: "NLRTM",
			Date:           "2026-06-15",
		})
		require.NoError(t, err)
		require.NotNil(t, res)
		assert.Len(t, res.Schedules, 1)
	})
}

// ─────────────────────────────────────────────────────────────────────────────
// 4. Request Validation Rules & Mutual Exclusivity
// ─────────────────────────────────────────────────────────────────────────────

func TestMSCCommercialSchedules_ValidationRules(t *testing.T) {
	t.Run("PointToPoint requires location codes or cursor", func(t *testing.T) {
		req := domain.PointToPointRoutesRequest{}
		err := req.Validate()
		assert.Error(t, err)
		assert.Contains(t, err.Error(), "placeOfReceipt (UNLocationCode) is mandatory")

		req.PlaceOfReceipt = "INVALID"
		err = req.Validate()
		assert.Error(t, err)
		assert.Contains(t, err.Error(), "must be 5-character UNLocationCode")

		req.PlaceOfReceipt = "NLRTM"
		err = req.Validate()
		assert.Error(t, err)
		assert.Contains(t, err.Error(), "placeOfDelivery (UNLocationCode) is mandatory")

		req.PlaceOfDelivery = "USNYC"
		err = req.Validate()
		assert.NoError(t, err)
	})

	t.Run("PointToPoint forbids mixing departure dates and arrival dates", func(t *testing.T) {
		req := domain.PointToPointRoutesRequest{
			PlaceOfReceipt:     "NLRTM",
			PlaceOfDelivery:    "USNYC",
			DepartureStartDate: "2026-06-01",
			ArrivalStartDate:   "2026-06-15",
		}
		err := req.Validate()
		assert.Error(t, err)
		assert.Contains(t, err.Error(), "must not be mixed with arrival date filters")
	})

	t.Run("PointToPoint validates CY/SD/CFS and cargoType", func(t *testing.T) {
		req := domain.PointToPointRoutesRequest{
			PlaceOfReceipt:      "NLRTM",
			PlaceOfDelivery:     "USNYC",
			ReceiptTypeAtOrigin: "INVALID",
		}
		err := req.Validate()
		assert.Error(t, err)
		assert.Contains(t, err.Error(), "allowed values: CY, SD, CFS")

		req.ReceiptTypeAtOrigin = "CY"
		req.CargoType = "RADIOACTIVE"
		err = req.Validate()
		assert.Error(t, err)
		assert.Contains(t, err.Error(), "allowed values: DRY, REEFER")

		req.CargoType = "REEFER"
		assert.NoError(t, req.Validate())
	})

	t.Run("Vessel schedules requires identifying filter", func(t *testing.T) {
		req := domain.VesselSchedulesRequest{}
		err := req.Validate()
		assert.Error(t, err)
		assert.Contains(t, err.Error(), "requires at least one identifying filter")

		req.VesselIMONumber = "123" // Too short
		err = req.Validate()
		assert.Error(t, err)
		assert.Contains(t, err.Error(), "must be 7 or 8 digits")

		req.VesselIMONumber = "9305300"
		assert.NoError(t, req.Validate())
	})

	t.Run("Port schedules requires UNLocationCode and Date", func(t *testing.T) {
		req := domain.PortSchedulesRequest{}
		err := req.Validate()
		assert.Error(t, err)
		assert.Contains(t, err.Error(), "UNLocationCode is mandatory")

		req.UNLocationCode = "NLRTM"
		err = req.Validate()
		assert.Error(t, err)
		assert.Contains(t, err.Error(), "date is mandatory")

		req.Date = "invalid-date"
		err = req.Validate()
		assert.Error(t, err)
		assert.Contains(t, err.Error(), "must be in YYYY-MM-DD format")

		req.Date = "2026-06-15"
		assert.NoError(t, req.Validate())
	})
}

// ─────────────────────────────────────────────────────────────────────────────
// 5. HTTP Error Mapping & Secret Redaction
// ─────────────────────────────────────────────────────────────────────────────

func TestMSCCommercialSchedules_HTTPErrorMapping(t *testing.T) {
	tests := []struct {
		name       string
		statusCode int
		respBody   string
		expectedCode string
	}{
		{"400 Bad Request", http.StatusBadRequest, `{"message":"Bad request params"}`, domain.ErrCodeInvalidRequest},
		{"401 Unauthorized", http.StatusUnauthorized, `{"message":"Invalid key"}`, domain.ErrCodeAuthFailed},
		{"403 Forbidden", http.StatusForbidden, `{"message":"Out of scope"}`, domain.ErrCodeForbidden},
		{"404 Not Found", http.StatusNotFound, `{"message":"No schedules"}`, domain.ErrCodeNotFound},
		{"429 Rate Limited", http.StatusTooManyRequests, `{"message":"Too many calls"}`, domain.ErrCodeRateLimited},
		{"500 Gateway Error", http.StatusInternalServerError, `{"message":"Internal error"}`, domain.ErrCodeUnavailable},
	}

	for _, tt := range tests {
		t.Run(tt.name, func(t *testing.T) {
			server := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
				w.WriteHeader(tt.statusCode)
				_, _ = w.Write([]byte(tt.respBody))
			}))
			defer server.Close()

			adapter := adapters.NewMscAdapter()
			creds := domain.DecryptedCredentials{BaseURL: server.URL, APIKey: "SUPER_SECRET_MSC_KEY"}

			_, err := adapter.GetPointToPointRoutes(context.Background(), creds, domain.EnvProduction, domain.PointToPointRoutesRequest{
				PlaceOfReceipt:  "NLRTM",
				PlaceOfDelivery: "USNYC",
			})
			require.Error(t, err)

			var intErr *domain.IntegrationError
			require.True(t, errors.As(err, &intErr))
			assert.Equal(t, tt.expectedCode, intErr.ErrorCode)
			// Crucial security requirement: Secret key must never leak into error message
			assert.NotContains(t, intErr.UserMessage, "SUPER_SECRET_MSC_KEY")
			assert.NotContains(t, intErr.Error(), "SUPER_SECRET_MSC_KEY")
		})
	}
}

// ─────────────────────────────────────────────────────────────────────────────
// 6. ScheduleCache In-Memory TTL & Bypass Tests
// ─────────────────────────────────────────────────────────────────────────────

func TestMSCCommercialSchedules_ScheduleCache(t *testing.T) {
	cache := carrierService.NewScheduleCache(true)

	req := domain.PointToPointRoutesRequest{
		PlaceOfReceipt:  "NLRTM",
		PlaceOfDelivery: "USNYC",
		Limit:           10,
	}

	key := cache.BuildP2PKey("MSCU", req)
	assert.NotEmpty(t, key)

	// Miss initially
	_, hit := cache.GetPointToPoint(key)
	assert.False(t, hit)

	// Store
	mockRes := &domain.PointToPointRoutesResult{
		CarrierCode:    "MSC",
		TotalSolutions: 1,
	}
	cache.SetPointToPoint(key, mockRes, 100*time.Millisecond)

	// Hit
	cached, hit := cache.GetPointToPoint(key)
	assert.True(t, hit)
	assert.Equal(t, 1, cached.TotalSolutions)

	// Cursor request bypasses cache key generation
	cursorReq := req
	cursorReq.Cursor = "opaque-next-token"
	cursorKey := cache.BuildP2PKey("MSCU", cursorReq)
	assert.Empty(t, cursorKey, "Cursor requests must return empty key to bypass caching")

	// TTL Expiration
	time.Sleep(120 * time.Millisecond)
	_, hitAfterExpire := cache.GetPointToPoint(key)
	assert.False(t, hitAfterExpire, "Entry must expire after TTL")
}

// ─────────────────────────────────────────────────────────────────────────────
// 7. HTTP Transport Handlers & RBAC Verification Tests
// ─────────────────────────────────────────────────────────────────────────────

func TestMSCCommercialSchedules_HTTPHandlers_RoutesAndSecurity(t *testing.T) {
	db, encKey := setupSecurityTestDB(t)
	defer db.Close()

	orgID := int64(99950)
	cleanup := ensureTestOrg(t, db, orgID)
	defer cleanup()

	// Connect MSC carrier integration for orgID with CapCommercialSchedules enabled
	repo := carrierRepo.NewCarrierRepository(db)
	svc := carrierService.NewCarrierService(repo, encKey)

	// Start a mock MSC gateway
	mscMockServer := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		w.Header().Set("Content-Type", "application/json")
		switch r.URL.Path {
		case "/point-to-point-routes":
			_, _ = w.Write([]byte(`[{"solutionNumber": 1, "placeOfReceipt": {"location": {"UNLocationCode": "NLRTM"}}, "placeOfDelivery": {"location": {"UNLocationCode": "USNYC"}}}]`))
		case "/vessel-schedules":
			_, _ = w.Write([]byte(`{"schedules": [{"carrierServiceCode": "TA1", "vesselSchedules": [{"vessel": {"vesselIMONumber": "9305300"}}]}]}`))
		case "/port-schedules":
			_, _ = w.Write([]byte(`[{"location": {"UNLocationCode": "NLRTM"}, "vesselSchedules": []}]`))
		default:
			w.WriteHeader(http.StatusNotFound)
		}
	}))
	defer mscMockServer.Close()

	// Connect MSC for test org
	connectReq := domain.ConnectCarrierRequest{
		CarrierSCAC: "MSCU",
		Environment: "PRODUCTION",
		Credentials: map[string]interface{}{
			"api_key":  "test-msc-api-key",
			"base_url": mscMockServer.URL,
		},
		Capabilities: []string{"TRACKING", "BOOKING", "COMMERCIAL_SCHEDULES"},
	}
	intView, err := svc.ConnectCarrier(context.Background(), orgID, 1, connectReq)
	require.NoError(t, err)
	require.NotNil(t, intView)

	handler := carrierTransport.NewCarrierHandler(svc)

	router := chi.NewRouter()
	// Middleware injecting user context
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

	// Mount routes
	router.Get("/carrier-integrations/{id}/schedules/routes", handler.HandleGetPointToPointRoutes)
	router.Get("/carrier-integrations/{id}/schedules/vessels", handler.HandleGetVesselSchedules)
	router.Get("/carrier-integrations/{id}/schedules/ports", handler.HandleGetPortSchedules)
	router.Get("/carriers/{carrier}/commercial-schedules/routes", handler.HandleGetPointToPointRoutesByCarrier)
	router.Get("/carriers/{carrier}/commercial-schedules/vessels", handler.HandleGetVesselSchedulesByCarrier)
	router.Get("/carriers/{carrier}/commercial-schedules/ports", handler.HandleGetPortSchedulesByCarrier)

	t.Run("GET /carrier-integrations/{id}/schedules/routes returns 200 with solutions", func(t *testing.T) {
		req := httptest.NewRequest(http.MethodGet, fmt.Sprintf("/carrier-integrations/%d/schedules/routes?placeOfReceipt=NLRTM&placeOfDelivery=USNYC", intView.ID), nil)
		rec := httptest.NewRecorder()
		router.ServeHTTP(rec, req)

		assert.Equal(t, http.StatusOK, rec.Code)
		var resp struct {
			Success bool                           `json:"success"`
			Data    domain.PointToPointRoutesResult `json:"data"`
		}
		err := json.Unmarshal(rec.Body.Bytes(), &resp)
		require.NoError(t, err)
		assert.True(t, resp.Success)
		assert.Len(t, resp.Data.Solutions, 1)
	})

	t.Run("GET /carriers/msc/commercial-schedules/routes returns 200 resolving tenant credentials", func(t *testing.T) {
		req := httptest.NewRequest(http.MethodGet, "/carriers/msc/commercial-schedules/routes?placeOfReceipt=NLRTM&placeOfDelivery=USNYC", nil)
		rec := httptest.NewRecorder()
		router.ServeHTTP(rec, req)

		assert.Equal(t, http.StatusOK, rec.Code)
		var resp struct {
			Success bool                           `json:"success"`
			Data    domain.PointToPointRoutesResult `json:"data"`
		}
		err := json.Unmarshal(rec.Body.Bytes(), &resp)
		require.NoError(t, err)
		assert.True(t, resp.Success)
		assert.Equal(t, "MSCU", resp.Data.CarrierSCAC)
	})

	t.Run("GET /carriers/msc/commercial-schedules/vessels returns 200", func(t *testing.T) {
		req := httptest.NewRequest(http.MethodGet, "/carriers/msc/commercial-schedules/vessels?vesselIMONumber=9305300", nil)
		rec := httptest.NewRecorder()
		router.ServeHTTP(rec, req)

		assert.Equal(t, http.StatusOK, rec.Code)
		var resp struct {
			Success bool                         `json:"success"`
			Data    domain.VesselSchedulesResult `json:"data"`
		}
		err := json.Unmarshal(rec.Body.Bytes(), &resp)
		require.NoError(t, err)
		assert.True(t, resp.Success)
		assert.Len(t, resp.Data.Schedules, 1)
	})

	t.Run("GET /carriers/msc/commercial-schedules/ports returns 200", func(t *testing.T) {
		req := httptest.NewRequest(http.MethodGet, "/carriers/msc/commercial-schedules/ports?UNLocationCode=NLRTM&date=2026-06-15", nil)
		rec := httptest.NewRecorder()
		router.ServeHTTP(rec, req)

		assert.Equal(t, http.StatusOK, rec.Code)
		var resp struct {
			Success bool                       `json:"success"`
			Data    domain.PortSchedulesResult `json:"data"`
		}
		err := json.Unmarshal(rec.Body.Bytes(), &resp)
		require.NoError(t, err)
		assert.True(t, resp.Success)
		assert.Len(t, resp.Data.Schedules, 1)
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
		isolatedRouter.Get("/carrier-integrations/{id}/schedules/routes", handler.HandleGetPointToPointRoutes)

		req := httptest.NewRequest(http.MethodGet, fmt.Sprintf("/carrier-integrations/%d/schedules/routes?placeOfReceipt=NLRTM&placeOfDelivery=USNYC", intView.ID), nil)
		rec := httptest.NewRecorder()
		isolatedRouter.ServeHTTP(rec, req)

		assert.Equal(t, http.StatusNotFound, rec.Code)
	})

	t.Run("Security: Missing auth returns 401", func(t *testing.T) {
		req := httptest.NewRequest(http.MethodGet, fmt.Sprintf("/carrier-integrations/%d/schedules/routes?placeOfReceipt=NLRTM&placeOfDelivery=USNYC", intView.ID), nil)
		req.Header.Set("X-Test-No-Auth", "true")
		rec := httptest.NewRecorder()
		router.ServeHTTP(rec, req)

		assert.Equal(t, http.StatusUnauthorized, rec.Code)
	})
}
