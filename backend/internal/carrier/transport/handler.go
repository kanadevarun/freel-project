package transport

import (
	"encoding/json"
	"errors"
	"io"
	"log"
	"net/http"
	"strconv"
	"strings"
	"time"

	"github.com/freel/backend/internal/carrier/domain"
	"github.com/freel/backend/internal/carrier/service"
	"github.com/freel/backend/internal/middleware"
	"github.com/freel/backend/internal/utils"
	"github.com/go-chi/chi/v5"
)

type CarrierHandler struct {
	svc service.CarrierService
}

func NewCarrierHandler(svc service.CarrierService) *CarrierHandler {
	return &CarrierHandler{svc: svc}
}

// HandleListProviders returns the global supported shipping lines.
// GET /api/v1/carrier-providers
func (h *CarrierHandler) HandleListProviders(w http.ResponseWriter, r *http.Request) {
	providers, err := h.svc.GetProviders(r.Context())
	if err != nil {
		utils.Error(w, http.StatusInternalServerError, err.Error(), "FETCH_PROVIDERS_ERROR")
		return
	}
	utils.Success(w, http.StatusOK, "Carrier providers retrieved successfully", providers)
}

// HandleListIntegrations returns all carrier integrations configured for the authenticated tenant.
// GET /api/v1/carrier-integrations
func (h *CarrierHandler) HandleListIntegrations(w http.ResponseWriter, r *http.Request) {
	userCtx, ok := middleware.GetUserContext(r.Context())
	if !ok || userCtx.OrgID <= 0 {
		utils.Error(w, http.StatusUnauthorized, "Unauthorized", "AUTH_REQUIRED")
		return
	}

	integrations, err := h.svc.GetIntegrations(r.Context(), userCtx.OrgID)
	if err != nil {
		utils.Error(w, http.StatusInternalServerError, err.Error(), "FETCH_INTEGRATIONS_ERROR")
		return
	}
	utils.Success(w, http.StatusOK, "Carrier integrations retrieved successfully", integrations)
}

// HandleGetIntegration returns a single integration by ID for the authenticated tenant.
// GET /api/v1/carrier-integrations/{id}
func (h *CarrierHandler) HandleGetIntegration(w http.ResponseWriter, r *http.Request) {
	userCtx, ok := middleware.GetUserContext(r.Context())
	if !ok || userCtx.OrgID <= 0 {
		utils.Error(w, http.StatusUnauthorized, "Unauthorized", "AUTH_REQUIRED")
		return
	}

	idStr := chi.URLParam(r, "id")
	id, err := strconv.ParseInt(idStr, 10, 64)
	if err != nil {
		utils.Error(w, http.StatusBadRequest, "Invalid carrier integration ID", "INVALID_ID")
		return
	}

	integration, err := h.svc.GetIntegration(r.Context(), userCtx.OrgID, id)
	if err != nil {
		utils.Error(w, http.StatusNotFound, err.Error(), "INTEGRATION_NOT_FOUND")
		return
	}
	utils.Success(w, http.StatusOK, "Carrier integration retrieved successfully", integration)
}

// HandleConnectCarrier registers a new carrier integration for the tenant.
// POST /api/v1/carrier-integrations
func (h *CarrierHandler) HandleConnectCarrier(w http.ResponseWriter, r *http.Request) {
	userCtx, ok := middleware.GetUserContext(r.Context())
	if !ok || userCtx.OrgID <= 0 {
		utils.Error(w, http.StatusUnauthorized, "Unauthorized", "AUTH_REQUIRED")
		return
	}

	var req domain.ConnectCarrierRequest
	if err := json.NewDecoder(r.Body).Decode(&req); err != nil {
		utils.Error(w, http.StatusBadRequest, "Invalid request payload", "BAD_PAYLOAD")
		return
	}

	created, err := h.svc.ConnectCarrier(r.Context(), userCtx.OrgID, userCtx.UserID, req)
	if err != nil {
		if err == service.ErrDuplicateIntegration {
			utils.Error(w, http.StatusConflict, "An active integration already exists for this carrier in this environment", "DUPLICATE_INTEGRATION")
			return
		}
		utils.Error(w, http.StatusBadRequest, err.Error(), "CONNECT_CARRIER_ERROR")
		return
	}
	utils.Success(w, http.StatusCreated, "Carrier connected successfully", created)
}

// HandleUpdateCarrier updates an existing integration's credentials, capabilities, or environment.
// PUT /api/v1/carrier-integrations/{id}
func (h *CarrierHandler) HandleUpdateCarrier(w http.ResponseWriter, r *http.Request) {
	userCtx, ok := middleware.GetUserContext(r.Context())
	if !ok || userCtx.OrgID <= 0 {
		utils.Error(w, http.StatusUnauthorized, "Unauthorized", "AUTH_REQUIRED")
		return
	}

	idStr := chi.URLParam(r, "id")
	id, err := strconv.ParseInt(idStr, 10, 64)
	if err != nil {
		utils.Error(w, http.StatusBadRequest, "Invalid carrier integration ID", "INVALID_ID")
		return
	}

	var req domain.UpdateCarrierRequest
	if err := json.NewDecoder(r.Body).Decode(&req); err != nil {
		utils.Error(w, http.StatusBadRequest, "Invalid request payload", "BAD_PAYLOAD")
		return
	}

	updated, err := h.svc.UpdateCarrier(r.Context(), userCtx.OrgID, userCtx.UserID, id, req)
	if err != nil {
		utils.Error(w, http.StatusBadRequest, err.Error(), "UPDATE_CARRIER_ERROR")
		return
	}
	utils.Success(w, http.StatusOK, "Carrier integration updated successfully", updated)
}

// HandleToggleCarrier toggles active/disabled state of an integration.
// PATCH /api/v1/carrier-integrations/{id}/toggle
func (h *CarrierHandler) HandleToggleCarrier(w http.ResponseWriter, r *http.Request) {
	userCtx, ok := middleware.GetUserContext(r.Context())
	if !ok || userCtx.OrgID <= 0 {
		utils.Error(w, http.StatusUnauthorized, "Unauthorized", "AUTH_REQUIRED")
		return
	}

	idStr := chi.URLParam(r, "id")
	id, err := strconv.ParseInt(idStr, 10, 64)
	if err != nil {
		utils.Error(w, http.StatusBadRequest, "Invalid carrier integration ID", "INVALID_ID")
		return
	}

	var body struct {
		IsActive bool `json:"is_active"`
	}
	if err := json.NewDecoder(r.Body).Decode(&body); err != nil {
		utils.Error(w, http.StatusBadRequest, "Invalid request payload", "BAD_PAYLOAD")
		return
	}

	toggled, err := h.svc.ToggleCarrier(r.Context(), userCtx.OrgID, userCtx.UserID, id, body.IsActive)
	if err != nil {
		utils.Error(w, http.StatusBadRequest, err.Error(), "TOGGLE_CARRIER_ERROR")
		return
	}
	utils.Success(w, http.StatusOK, "Carrier status updated successfully", toggled)
}

// HandleDisconnectCarrier removes the tenant's carrier integration.
// DELETE /api/v1/carrier-integrations/{id}
func (h *CarrierHandler) HandleDisconnectCarrier(w http.ResponseWriter, r *http.Request) {
	userCtx, ok := middleware.GetUserContext(r.Context())
	if !ok || userCtx.OrgID <= 0 {
		utils.Error(w, http.StatusUnauthorized, "Unauthorized", "AUTH_REQUIRED")
		return
	}

	idStr := chi.URLParam(r, "id")
	id, err := strconv.ParseInt(idStr, 10, 64)
	if err != nil {
		utils.Error(w, http.StatusBadRequest, "Invalid carrier integration ID", "INVALID_ID")
		return
	}

	if err := h.svc.DisconnectCarrier(r.Context(), userCtx.OrgID, userCtx.UserID, id); err != nil {
		utils.Error(w, http.StatusBadRequest, err.Error(), "DISCONNECT_CARRIER_ERROR")
		return
	}
	utils.Success(w, http.StatusOK, "Carrier disconnected successfully", map[string]bool{"disconnected": true})
}

// HandleTestConnection tests connectivity and credentials for an existing integration.
// POST /api/v1/carrier-integrations/{id}/test
func (h *CarrierHandler) HandleTestConnection(w http.ResponseWriter, r *http.Request) {
	userCtx, ok := middleware.GetUserContext(r.Context())
	if !ok || userCtx.OrgID <= 0 {
		utils.Error(w, http.StatusUnauthorized, "Unauthorized", "AUTH_REQUIRED")
		return
	}

	idStr := chi.URLParam(r, "id")
	id, err := strconv.ParseInt(idStr, 10, 64)
	if err != nil {
		utils.Error(w, http.StatusBadRequest, "Invalid carrier integration ID", "INVALID_ID")
		return
	}

	res, err := h.svc.TestConnection(r.Context(), userCtx.OrgID, id)
	if err != nil {
		utils.Error(w, http.StatusBadRequest, err.Error(), "TEST_CONNECTION_FAILED")
		return
	}
	utils.Success(w, http.StatusOK, res.Message, res)
}

// HandleTestDirectConnection tests credentials before saving an integration record.
// POST /api/v1/carrier-integrations/test-direct
func (h *CarrierHandler) HandleTestDirectConnection(w http.ResponseWriter, r *http.Request) {
	userCtx, ok := middleware.GetUserContext(r.Context())
	if !ok || userCtx.OrgID <= 0 {
		utils.Error(w, http.StatusUnauthorized, "Unauthorized", "AUTH_REQUIRED")
		return
	}

	var req domain.TestDirectRequest
	if err := json.NewDecoder(r.Body).Decode(&req); err != nil {
		utils.Error(w, http.StatusBadRequest, "Invalid request payload", "BAD_PAYLOAD")
		return
	}

	res, err := h.svc.TestDirectConnection(r.Context(), userCtx.OrgID, req)
	if err != nil {
		utils.Error(w, http.StatusBadRequest, err.Error(), "TEST_CONNECTION_FAILED")
		return
	}
	utils.Success(w, http.StatusOK, res.Message, res)
}

// HandleSyncCarrier triggers manual synchronization for an integration.
// POST /api/v1/carrier-integrations/{id}/sync
func (h *CarrierHandler) HandleSyncCarrier(w http.ResponseWriter, r *http.Request) {
	userCtx, ok := middleware.GetUserContext(r.Context())
	if !ok || userCtx.OrgID <= 0 {
		utils.Error(w, http.StatusUnauthorized, "Unauthorized", "AUTH_REQUIRED")
		return
	}

	idStr := chi.URLParam(r, "id")
	id, err := strconv.ParseInt(idStr, 10, 64)
	if err != nil {
		utils.Error(w, http.StatusBadRequest, "Invalid carrier integration ID", "INVALID_ID")
		return
	}

	var req domain.SyncNowRequest
	if r.Body != nil {
		_ = json.NewDecoder(r.Body).Decode(&req)
	}

	jobView, err := h.svc.SyncNow(r.Context(), userCtx.OrgID, id, req)
	if err != nil {
		if errors.Is(err, service.ErrSyncInProgress) {
			utils.Error(w, http.StatusConflict, "Sync already in progress.", "SYNC_IN_PROGRESS")
			return
		}
		if errors.Is(err, service.ErrIntegrationNotFound) {
			utils.Error(w, http.StatusNotFound, "Carrier integration not found", "NOT_FOUND")
			return
		}
		utils.Error(w, http.StatusBadRequest, err.Error(), "SYNC_CARRIER_ERROR")
		return
	}
	utils.Success(w, http.StatusOK, "Carrier synchronization completed", jobView)
}

// HandleGetSyncHistory returns paginated sync logs for an integration.
// GET /api/v1/carrier-integrations/{id}/sync-history
func (h *CarrierHandler) HandleGetSyncHistory(w http.ResponseWriter, r *http.Request) {
	userCtx, ok := middleware.GetUserContext(r.Context())
	if !ok || userCtx.OrgID <= 0 {
		utils.Error(w, http.StatusUnauthorized, "Unauthorized", "AUTH_REQUIRED")
		return
	}

	idStr := chi.URLParam(r, "id")
	id, err := strconv.ParseInt(idStr, 10, 64)
	if err != nil {
		utils.Error(w, http.StatusBadRequest, "Invalid carrier integration ID", "INVALID_ID")
		return
	}

	limit := 20
	if lStr := r.URL.Query().Get("limit"); lStr != "" {
		if l, err := strconv.Atoi(lStr); err == nil && l > 0 {
			limit = l
		}
	}
	offset := 0
	if oStr := r.URL.Query().Get("offset"); oStr != "" {
		if o, err := strconv.Atoi(oStr); err == nil && o >= 0 {
			offset = o
		}
	}

	items, total, err := h.svc.GetSyncHistory(r.Context(), userCtx.OrgID, id, limit, offset)
	if err != nil {
		utils.Error(w, http.StatusInternalServerError, err.Error(), "FETCH_SYNC_HISTORY_ERROR")
		return
	}

	utils.Success(w, http.StatusOK, "Sync history retrieved successfully", map[string]interface{}{
		"items":  items,
		"total":  total,
		"limit":  limit,
		"offset": offset,
	})
}

// HandleGetSyncJob returns a single sync job log with technical diagnostics.
// GET /api/v1/carrier-integrations/{id}/sync-history/{syncId}
func (h *CarrierHandler) HandleGetSyncJob(w http.ResponseWriter, r *http.Request) {
	userCtx, ok := middleware.GetUserContext(r.Context())
	if !ok || userCtx.OrgID <= 0 {
		utils.Error(w, http.StatusUnauthorized, "Unauthorized", "AUTH_REQUIRED")
		return
	}

	syncIDStr := chi.URLParam(r, "syncId")
	syncID, err := strconv.ParseInt(syncIDStr, 10, 64)
	if err != nil {
		utils.Error(w, http.StatusBadRequest, "Invalid sync job ID", "INVALID_ID")
		return
	}

	job, err := h.svc.GetSyncJob(r.Context(), userCtx.OrgID, syncID)
	if err != nil {
		utils.Error(w, http.StatusNotFound, err.Error(), "SYNC_JOB_NOT_FOUND")
		return
	}

	utils.Success(w, http.StatusOK, "Sync job details retrieved successfully", job)
}

// HandleGetIntegrationHealth returns operational health metrics for an integration.
// GET /api/v1/carrier-integrations/{id}/health
func (h *CarrierHandler) HandleGetIntegrationHealth(w http.ResponseWriter, r *http.Request) {
	userCtx, ok := middleware.GetUserContext(r.Context())
	if !ok || userCtx.OrgID <= 0 {
		utils.Error(w, http.StatusUnauthorized, "Unauthorized", "AUTH_REQUIRED")
		return
	}

	idStr := chi.URLParam(r, "id")
	id, err := strconv.ParseInt(idStr, 10, 64)
	if err != nil {
		utils.Error(w, http.StatusBadRequest, "Invalid carrier integration ID", "INVALID_ID")
		return
	}

	health, err := h.svc.GetIntegrationHealth(r.Context(), userCtx.OrgID, id)
	if err != nil {
		utils.Error(w, http.StatusNotFound, err.Error(), "INTEGRATION_NOT_FOUND")
		return
	}

	utils.Success(w, http.StatusOK, "Carrier integration health retrieved successfully", health)
}

// HandleInboundWebhook handles external unauthenticated carrier webhooks securely.
// POST /api/v1/carrier-integrations/webhooks/{providerCode}
func (h *CarrierHandler) HandleInboundWebhook(w http.ResponseWriter, r *http.Request) {
	providerCode := chi.URLParam(r, "providerCode")
	if providerCode == "" {
		utils.Error(w, http.StatusBadRequest, "Carrier provider code is required", "MISSING_PROVIDER")
		return
	}

	rawBody, err := io.ReadAll(r.Body)
	if err != nil {
		utils.Error(w, http.StatusBadRequest, "Failed to read request body", "BAD_REQUEST_BODY")
		return
	}
	defer r.Body.Close()

	headers := make(map[string]string)
	for k, v := range r.Header {
		if len(v) > 0 {
			headers[k] = v[0]
		}
	}

	evt, err := h.svc.ProcessWebhook(r.Context(), providerCode, rawBody, headers)
	if err != nil {
		utils.Error(w, http.StatusBadRequest, err.Error(), "WEBHOOK_PROCESSING_FAILED")
		return
	}

	utils.Success(w, http.StatusOK, "Carrier webhook accepted and queued for ingestion", map[string]interface{}{
		"received":       true,
		"event_id":       evt.ID,
		"status":         evt.Status,
		"correlation_id": evt.CorrelationID,
	})
}

// HandleGetTracking fetches real-time normalized tracking milestones from the carrier adapter.
// POST /api/v1/carrier-integrations/{id}/tracking
func (h *CarrierHandler) HandleGetTracking(w http.ResponseWriter, r *http.Request) {
	userCtx, ok := middleware.GetUserContext(r.Context())
	if !ok || userCtx.OrgID <= 0 {
		utils.Error(w, http.StatusUnauthorized, "Unauthorized", "AUTH_REQUIRED")
		return
	}

	idStr := chi.URLParam(r, "id")
	id, err := strconv.ParseInt(idStr, 10, 64)
	if err != nil {
		utils.Error(w, http.StatusBadRequest, "Invalid carrier integration ID", "INVALID_ID")
		return
	}

	var req domain.TrackingRequest
	if err := json.NewDecoder(r.Body).Decode(&req); err != nil {
		utils.Error(w, http.StatusBadRequest, "Invalid tracking request payload", "BAD_PAYLOAD")
		return
	}

	result, err := h.svc.GetTracking(r.Context(), userCtx.OrgID, id, req)
	if err != nil {
		utils.Error(w, http.StatusBadRequest, err.Error(), "CARRIER_TRACKING_FAILED")
		return
	}
	utils.Success(w, http.StatusOK, "Tracking events retrieved successfully", result)
}

// HandleGetRates queries live or contracted rates from the carrier adapter.
// POST /api/v1/carrier-integrations/{id}/rates
func (h *CarrierHandler) HandleGetRates(w http.ResponseWriter, r *http.Request) {
	userCtx, ok := middleware.GetUserContext(r.Context())
	if !ok || userCtx.OrgID <= 0 {
		utils.Error(w, http.StatusUnauthorized, "Unauthorized", "AUTH_REQUIRED")
		return
	}

	idStr := chi.URLParam(r, "id")
	id, err := strconv.ParseInt(idStr, 10, 64)
	if err != nil {
		utils.Error(w, http.StatusBadRequest, "Invalid carrier integration ID", "INVALID_ID")
		return
	}

	var req domain.RateRequest
	if err := json.NewDecoder(r.Body).Decode(&req); err != nil {
		utils.Error(w, http.StatusBadRequest, "Invalid rate request payload", "BAD_PAYLOAD")
		return
	}

	result, err := h.svc.GetRates(r.Context(), userCtx.OrgID, id, req)
	if err != nil {
		utils.Error(w, http.StatusBadRequest, err.Error(), "CARRIER_RATES_FAILED")
		return
	}
	utils.Success(w, http.StatusOK, "Carrier rates retrieved successfully", result)
}

// HandleCreateBooking initiates a container space booking with the carrier adapter.
// POST /api/v1/carrier-integrations/{id}/booking
func (h *CarrierHandler) HandleCreateBooking(w http.ResponseWriter, r *http.Request) {
	userCtx, ok := middleware.GetUserContext(r.Context())
	if !ok || userCtx.OrgID <= 0 {
		utils.Error(w, http.StatusUnauthorized, "Unauthorized", "AUTH_REQUIRED")
		return
	}

	idStr := chi.URLParam(r, "id")
	id, err := strconv.ParseInt(idStr, 10, 64)
	if err != nil {
		utils.Error(w, http.StatusBadRequest, "Invalid carrier integration ID", "INVALID_ID")
		return
	}

	var req domain.BookingRequest
	if err := json.NewDecoder(r.Body).Decode(&req); err != nil {
		utils.Error(w, http.StatusBadRequest, "Invalid booking request payload", "BAD_PAYLOAD")
		return
	}

	result, err := h.svc.CreateBooking(r.Context(), userCtx.OrgID, id, req)
	if err != nil {
		utils.Error(w, http.StatusBadRequest, err.Error(), "CARRIER_BOOKING_FAILED")
		return
	}
	utils.Success(w, http.StatusCreated, "Carrier booking initiated successfully", result)
}

// HandleGetDocuments fetches carrier transport documents from the carrier adapter.
// POST /api/v1/carrier-integrations/{id}/documents
// GET  /api/v1/carrier-integrations/{id}/documents
func (h *CarrierHandler) HandleGetDocuments(w http.ResponseWriter, r *http.Request) {
	userCtx, ok := middleware.GetUserContext(r.Context())
	if !ok || userCtx.OrgID <= 0 {
		utils.Error(w, http.StatusUnauthorized, "Unauthorized", "AUTH_REQUIRED")
		return
	}

	idStr := chi.URLParam(r, "id")
	id, err := strconv.ParseInt(idStr, 10, 64)
	if err != nil {
		utils.Error(w, http.StatusBadRequest, "Invalid carrier integration ID", "INVALID_ID")
		return
	}

	var req domain.DocumentRequest
	if r.Method == http.MethodPost && r.Body != nil {
		_ = json.NewDecoder(r.Body).Decode(&req)
	}
	if req.BookingNumber == "" {
		req.BookingNumber = r.URL.Query().Get("booking_number")
	}
	if req.BookingNumber == "" {
		req.BookingNumber = r.URL.Query().Get("ref")
	}
	if req.DocumentType == "" {
		req.DocumentType = r.URL.Query().Get("document_type")
	}

	if strings.TrimSpace(req.BookingNumber) == "" {
		utils.Error(w, http.StatusBadRequest, "Booking number or document reference is required", "MISSING_REFERENCE")
		return
	}

	result, err := h.svc.GetDocuments(r.Context(), userCtx.OrgID, id, req)
	if err != nil {
		var intErr *domain.IntegrationError
		if errors.As(err, &intErr) {
			utils.Error(w, intErr.HTTPStatus, intErr.UserMessage, intErr.ErrorCode)
			return
		}
		if errors.Is(err, service.ErrIntegrationNotFound) {
			utils.Error(w, http.StatusNotFound, "Carrier integration not found", "NOT_FOUND")
			return
		}
		utils.Error(w, http.StatusBadRequest, err.Error(), "CARRIER_DOCUMENTS_FAILED")
		return
	}
	utils.Success(w, http.StatusOK, "Carrier documents retrieved successfully", result)
}

// HandleGetPointToPointRoutes queries point-to-point routing solutions from the carrier adapter.
// GET /api/v1/carrier-integrations/{id}/schedules/routes
func (h *CarrierHandler) HandleGetPointToPointRoutes(w http.ResponseWriter, r *http.Request) {
	userCtx, ok := middleware.GetUserContext(r.Context())
	if !ok || userCtx.OrgID <= 0 {
		utils.Error(w, http.StatusUnauthorized, "Unauthorized", "AUTH_REQUIRED")
		return
	}

	idStr := chi.URLParam(r, "id")
	id, err := strconv.ParseInt(idStr, 10, 64)
	if err != nil {
		utils.Error(w, http.StatusBadRequest, "Invalid carrier integration ID", "INVALID_ID")
		return
	}

	q := r.URL.Query()
	req := domain.PointToPointRoutesRequest{
		PlaceOfReceipt:            strings.TrimSpace(q.Get("placeOfReceipt")),
		PlaceOfDelivery:           strings.TrimSpace(q.Get("placeOfDelivery")),
		DepartureStartDate:        strings.TrimSpace(q.Get("departureStartDate")),
		DepartureEndDate:          strings.TrimSpace(q.Get("departureEndDate")),
		ArrivalStartDate:          strings.TrimSpace(q.Get("arrivalStartDate")),
		ArrivalEndDate:            strings.TrimSpace(q.Get("arrivalEndDate")),
		ReceiptTypeAtOrigin:       strings.TrimSpace(q.Get("receiptTypeAtOrigin")),
		DeliveryTypeAtDestination: strings.TrimSpace(q.Get("deliveryTypeAtDestination")),
		Cursor:                    strings.TrimSpace(q.Get("cursor")),
		CargoType:                 strings.TrimSpace(q.Get("cargoType")),
	}

	if mtStr := strings.TrimSpace(q.Get("maxTranshipment")); mtStr != "" {
		if mt, err := strconv.Atoi(mtStr); err == nil {
			req.MaxTranshipment = &mt
		} else {
			utils.Error(w, http.StatusBadRequest, "maxTranshipment must be an integer", "INVALID_PARAMETER")
			return
		}
	}

	if limStr := strings.TrimSpace(q.Get("limit")); limStr != "" {
		if lim, err := strconv.Atoi(limStr); err == nil {
			req.Limit = lim
		} else {
			utils.Error(w, http.StatusBadRequest, "limit must be an integer", "INVALID_PARAMETER")
			return
		}
	}

	result, err := h.svc.GetPointToPointRoutes(r.Context(), userCtx.OrgID, id, req)
	if err != nil {
		var intErr *domain.IntegrationError
		if errors.As(err, &intErr) {
			utils.Error(w, intErr.HTTPStatus, intErr.UserMessage, intErr.ErrorCode)
			return
		}
		if errors.Is(err, service.ErrIntegrationNotFound) {
			utils.Error(w, http.StatusNotFound, "Carrier integration not found", "NOT_FOUND")
			return
		}
		if errors.Is(err, service.ErrCapabilityDisabled) || errors.Is(err, service.ErrCapabilityNotSupported) {
			utils.Error(w, http.StatusBadRequest, err.Error(), "CAPABILITY_ERROR")
			return
		}
		utils.Error(w, http.StatusBadRequest, err.Error(), "CARRIER_SCHEDULES_FAILED")
		return
	}

	utils.Success(w, http.StatusOK, "Point-to-point routes retrieved successfully", result)
}

// HandleGetVesselSchedules queries vessel and voyage schedules from the carrier adapter.
// GET /api/v1/carrier-integrations/{id}/schedules/vessels
func (h *CarrierHandler) HandleGetVesselSchedules(w http.ResponseWriter, r *http.Request) {
	userCtx, ok := middleware.GetUserContext(r.Context())
	if !ok || userCtx.OrgID <= 0 {
		utils.Error(w, http.StatusUnauthorized, "Unauthorized", "AUTH_REQUIRED")
		return
	}

	idStr := chi.URLParam(r, "id")
	id, err := strconv.ParseInt(idStr, 10, 64)
	if err != nil {
		utils.Error(w, http.StatusBadRequest, "Invalid carrier integration ID", "INVALID_ID")
		return
	}

	q := r.URL.Query()
	req := domain.VesselSchedulesRequest{
		VesselIMONumber:           strings.TrimSpace(q.Get("vesselIMONumber")),
		VesselName:                strings.TrimSpace(q.Get("vesselName")),
		CarrierServiceCode:        strings.TrimSpace(q.Get("carrierServiceCode")),
		UniversalServiceReference: strings.TrimSpace(q.Get("universalServiceReference")),
		CarrierVoyageNumber:       strings.TrimSpace(q.Get("carrierVoyageNumber")),
		UniversalVoyageReference:  strings.TrimSpace(q.Get("universalVoyageReference")),
		UNLocationCode:            strings.TrimSpace(q.Get("UNLocationCode")),
		FacilitySMDGCode:          strings.TrimSpace(q.Get("facilitySMDGCode")),
		VesselOperatorCarrierCode: strings.TrimSpace(q.Get("vesselOperatorCarrierCode")),
		StartDate:                 strings.TrimSpace(q.Get("startDate")),
		EndDate:                   strings.TrimSpace(q.Get("endDate")),
		Cursor:                    strings.TrimSpace(q.Get("cursor")),
	}

	if limStr := strings.TrimSpace(q.Get("limit")); limStr != "" {
		if lim, err := strconv.Atoi(limStr); err == nil {
			req.Limit = lim
		} else {
			utils.Error(w, http.StatusBadRequest, "limit must be an integer", "INVALID_PARAMETER")
			return
		}
	}

	result, err := h.svc.GetVesselSchedules(r.Context(), userCtx.OrgID, id, req)
	if err != nil {
		var intErr *domain.IntegrationError
		if errors.As(err, &intErr) {
			utils.Error(w, intErr.HTTPStatus, intErr.UserMessage, intErr.ErrorCode)
			return
		}
		if errors.Is(err, service.ErrIntegrationNotFound) {
			utils.Error(w, http.StatusNotFound, "Carrier integration not found", "NOT_FOUND")
			return
		}
		if errors.Is(err, service.ErrCapabilityDisabled) || errors.Is(err, service.ErrCapabilityNotSupported) {
			utils.Error(w, http.StatusBadRequest, err.Error(), "CAPABILITY_ERROR")
			return
		}
		utils.Error(w, http.StatusBadRequest, err.Error(), "CARRIER_SCHEDULES_FAILED")
		return
	}

	utils.Success(w, http.StatusOK, "Vessel schedules retrieved successfully", result)
}

// HandleGetPortSchedules queries port arrival/departure schedules from the carrier adapter.
// GET /api/v1/carrier-integrations/{id}/schedules/ports
func (h *CarrierHandler) HandleGetPortSchedules(w http.ResponseWriter, r *http.Request) {
	userCtx, ok := middleware.GetUserContext(r.Context())
	if !ok || userCtx.OrgID <= 0 {
		utils.Error(w, http.StatusUnauthorized, "Unauthorized", "AUTH_REQUIRED")
		return
	}

	idStr := chi.URLParam(r, "id")
	id, err := strconv.ParseInt(idStr, 10, 64)
	if err != nil {
		utils.Error(w, http.StatusBadRequest, "Invalid carrier integration ID", "INVALID_ID")
		return
	}

	q := r.URL.Query()
	req := domain.PortSchedulesRequest{
		UNLocationCode: strings.TrimSpace(q.Get("UNLocationCode")),
		Date:           strings.TrimSpace(q.Get("date")),
		Cursor:         strings.TrimSpace(q.Get("cursor")),
	}

	if limStr := strings.TrimSpace(q.Get("limit")); limStr != "" {
		if lim, err := strconv.Atoi(limStr); err == nil {
			req.Limit = lim
		} else {
			utils.Error(w, http.StatusBadRequest, "limit must be an integer", "INVALID_PARAMETER")
			return
		}
	}

	result, err := h.svc.GetPortSchedules(r.Context(), userCtx.OrgID, id, req)
	if err != nil {
		var intErr *domain.IntegrationError
		if errors.As(err, &intErr) {
			utils.Error(w, intErr.HTTPStatus, intErr.UserMessage, intErr.ErrorCode)
			return
		}
		if errors.Is(err, service.ErrIntegrationNotFound) {
			utils.Error(w, http.StatusNotFound, "Carrier integration not found", "NOT_FOUND")
			return
		}
		if errors.Is(err, service.ErrCapabilityDisabled) || errors.Is(err, service.ErrCapabilityNotSupported) {
			utils.Error(w, http.StatusBadRequest, err.Error(), "CAPABILITY_ERROR")
			return
		}
		utils.Error(w, http.StatusBadRequest, err.Error(), "CARRIER_SCHEDULES_FAILED")
		return
	}

	utils.Success(w, http.StatusOK, "Port schedules retrieved successfully", result)
}

// HandleGetPointToPointRoutesByCarrier queries point-to-point routes for a carrier code (e.g. MSC) resolving tenant credentials.
// GET /api/v1/carriers/{carrier}/commercial-schedules/routes
func (h *CarrierHandler) HandleGetPointToPointRoutesByCarrier(w http.ResponseWriter, r *http.Request) {
	userCtx, ok := middleware.GetUserContext(r.Context())
	if !ok || userCtx.OrgID <= 0 {
		utils.Error(w, http.StatusUnauthorized, "Unauthorized", "AUTH_REQUIRED")
		return
	}

	carrier := chi.URLParam(r, "carrier")
	if strings.TrimSpace(carrier) == "" {
		carrier = "msc" // Default to MSC for dedicated msc routes
	}

	q := r.URL.Query()
	req := domain.PointToPointRoutesRequest{
		PlaceOfReceipt:            strings.TrimSpace(q.Get("placeOfReceipt")),
		PlaceOfDelivery:           strings.TrimSpace(q.Get("placeOfDelivery")),
		DepartureStartDate:        strings.TrimSpace(q.Get("departureStartDate")),
		DepartureEndDate:          strings.TrimSpace(q.Get("departureEndDate")),
		ArrivalStartDate:          strings.TrimSpace(q.Get("arrivalStartDate")),
		ArrivalEndDate:            strings.TrimSpace(q.Get("arrivalEndDate")),
		ReceiptTypeAtOrigin:       strings.TrimSpace(q.Get("receiptTypeAtOrigin")),
		DeliveryTypeAtDestination: strings.TrimSpace(q.Get("deliveryTypeAtDestination")),
		Cursor:                    strings.TrimSpace(q.Get("cursor")),
		CargoType:                 strings.TrimSpace(q.Get("cargoType")),
	}

	if mtStr := strings.TrimSpace(q.Get("maxTranshipment")); mtStr != "" {
		if mt, err := strconv.Atoi(mtStr); err == nil {
			req.MaxTranshipment = &mt
		} else {
			utils.Error(w, http.StatusBadRequest, "maxTranshipment must be an integer", "INVALID_PARAMETER")
			return
		}
	}

	if limStr := strings.TrimSpace(q.Get("limit")); limStr != "" {
		if lim, err := strconv.Atoi(limStr); err == nil {
			req.Limit = lim
		} else {
			utils.Error(w, http.StatusBadRequest, "limit must be an integer", "INVALID_PARAMETER")
			return
		}
	}

	result, err := h.svc.GetPointToPointRoutesByCarrier(r.Context(), userCtx.OrgID, carrier, req)
	if err != nil {
		var intErr *domain.IntegrationError
		if errors.As(err, &intErr) {
			utils.Error(w, intErr.HTTPStatus, intErr.UserMessage, intErr.ErrorCode)
			return
		}
		if errors.Is(err, service.ErrIntegrationNotFound) {
			utils.Error(w, http.StatusNotFound, err.Error(), "NOT_FOUND")
			return
		}
		if errors.Is(err, service.ErrCapabilityDisabled) || errors.Is(err, service.ErrCapabilityNotSupported) {
			utils.Error(w, http.StatusBadRequest, err.Error(), "CAPABILITY_ERROR")
			return
		}
		utils.Error(w, http.StatusBadRequest, err.Error(), "CARRIER_SCHEDULES_FAILED")
		return
	}

	utils.Success(w, http.StatusOK, "Point-to-point routes retrieved successfully", result)
}

// HandleGetVesselSchedulesByCarrier queries vessel schedules for a carrier code (e.g. MSC) resolving tenant credentials.
// GET /api/v1/carriers/{carrier}/commercial-schedules/vessels
func (h *CarrierHandler) HandleGetVesselSchedulesByCarrier(w http.ResponseWriter, r *http.Request) {
	userCtx, ok := middleware.GetUserContext(r.Context())
	if !ok || userCtx.OrgID <= 0 {
		utils.Error(w, http.StatusUnauthorized, "Unauthorized", "AUTH_REQUIRED")
		return
	}

	carrier := chi.URLParam(r, "carrier")
	if strings.TrimSpace(carrier) == "" {
		carrier = "msc"
	}

	q := r.URL.Query()
	vesselUnLoc := strings.TrimSpace(q.Get("UNLocationCode"))
	if vesselUnLoc == "" {
		vesselUnLoc = strings.TrimSpace(q.Get("unLocationCode"))
	}
	req := domain.VesselSchedulesRequest{
		VesselIMONumber:           strings.TrimSpace(q.Get("vesselIMONumber")),
		VesselName:                strings.TrimSpace(q.Get("vesselName")),
		CarrierServiceCode:        strings.TrimSpace(q.Get("carrierServiceCode")),
		UniversalServiceReference: strings.TrimSpace(q.Get("universalServiceReference")),
		CarrierVoyageNumber:       strings.TrimSpace(q.Get("carrierVoyageNumber")),
		UniversalVoyageReference:  strings.TrimSpace(q.Get("universalVoyageReference")),
		UNLocationCode:            vesselUnLoc,
		FacilitySMDGCode:          strings.TrimSpace(q.Get("facilitySMDGCode")),
		VesselOperatorCarrierCode: strings.TrimSpace(q.Get("vesselOperatorCarrierCode")),
		StartDate:                 strings.TrimSpace(q.Get("startDate")),
		EndDate:                   strings.TrimSpace(q.Get("endDate")),
		Cursor:                    strings.TrimSpace(q.Get("cursor")),
	}

	if limStr := strings.TrimSpace(q.Get("limit")); limStr != "" {
		if lim, err := strconv.Atoi(limStr); err == nil {
			req.Limit = lim
		} else {
			utils.Error(w, http.StatusBadRequest, "limit must be an integer", "INVALID_PARAMETER")
			return
		}
	}

	result, err := h.svc.GetVesselSchedulesByCarrier(r.Context(), userCtx.OrgID, carrier, req)
	if err != nil {
		var intErr *domain.IntegrationError
		if errors.As(err, &intErr) {
			utils.Error(w, intErr.HTTPStatus, intErr.UserMessage, intErr.ErrorCode)
			return
		}
		if errors.Is(err, service.ErrIntegrationNotFound) {
			utils.Error(w, http.StatusNotFound, err.Error(), "NOT_FOUND")
			return
		}
		if errors.Is(err, service.ErrCapabilityDisabled) || errors.Is(err, service.ErrCapabilityNotSupported) {
			utils.Error(w, http.StatusBadRequest, err.Error(), "CAPABILITY_ERROR")
			return
		}
		utils.Error(w, http.StatusBadRequest, err.Error(), "CARRIER_SCHEDULES_FAILED")
		return
	}

	utils.Success(w, http.StatusOK, "Vessel schedules retrieved successfully", result)
}

// HandleGetPortSchedulesByCarrier queries port schedules for a carrier code (e.g. MSC) resolving tenant credentials.
// GET /api/v1/carriers/{carrier}/commercial-schedules/ports
func (h *CarrierHandler) HandleGetPortSchedulesByCarrier(w http.ResponseWriter, r *http.Request) {
	userCtx, ok := middleware.GetUserContext(r.Context())
	if !ok || userCtx.OrgID <= 0 {
		utils.Error(w, http.StatusUnauthorized, "Unauthorized", "AUTH_REQUIRED")
		return
	}

	carrier := chi.URLParam(r, "carrier")
	if strings.TrimSpace(carrier) == "" {
		carrier = "msc"
	}

	q := r.URL.Query()
	portUnLoc := strings.TrimSpace(q.Get("UNLocationCode"))
	if portUnLoc == "" {
		portUnLoc = strings.TrimSpace(q.Get("unLocationCode"))
	}
	req := domain.PortSchedulesRequest{
		UNLocationCode: portUnLoc,
		Date:           strings.TrimSpace(q.Get("date")),
		Cursor:         strings.TrimSpace(q.Get("cursor")),
	}

	if limStr := strings.TrimSpace(q.Get("limit")); limStr != "" {
		if lim, err := strconv.Atoi(limStr); err == nil {
			req.Limit = lim
		} else {
			utils.Error(w, http.StatusBadRequest, "limit must be an integer", "INVALID_PARAMETER")
			return
		}
	}

	result, err := h.svc.GetPortSchedulesByCarrier(r.Context(), userCtx.OrgID, carrier, req)
	if err != nil {
		var intErr *domain.IntegrationError
		if errors.As(err, &intErr) {
			utils.Error(w, intErr.HTTPStatus, intErr.UserMessage, intErr.ErrorCode)
			return
		}
		if errors.Is(err, service.ErrIntegrationNotFound) {
			utils.Error(w, http.StatusNotFound, err.Error(), "NOT_FOUND")
			return
		}
		if errors.Is(err, service.ErrCapabilityDisabled) || errors.Is(err, service.ErrCapabilityNotSupported) {
			utils.Error(w, http.StatusBadRequest, err.Error(), "CAPABILITY_ERROR")
			return
		}
		utils.Error(w, http.StatusBadRequest, err.Error(), "CARRIER_SCHEDULES_FAILED")
		return
	}

	utils.Success(w, http.StatusOK, "Port schedules retrieved successfully", result)
}

// HandleGetScheduleSyncStatus retrieves sync metadata for commercial schedules by carrier.
// GET /api/v1/carriers/{carrier}/commercial-schedules/sync-status
func (h *CarrierHandler) HandleGetScheduleSyncStatus(w http.ResponseWriter, r *http.Request) {
	userCtx, ok := middleware.GetUserContext(r.Context())
	if !ok || userCtx.OrgID <= 0 {
		utils.Error(w, http.StatusUnauthorized, "Unauthorized", "AUTH_REQUIRED")
		return
	}

	carrier := chi.URLParam(r, "carrier")
	if strings.TrimSpace(carrier) == "" {
		carrier = "ONE"
	}

	scheduleType := r.URL.Query().Get("scheduleType")
	if scheduleType != "" {
		meta, err := h.svc.GetScheduleSyncMetadata(r.Context(), userCtx.OrgID, carrier, scheduleType)
		if err != nil {
			utils.Error(w, http.StatusNotFound, "Sync metadata not found", "NOT_FOUND")
			return
		}
		utils.Success(w, http.StatusOK, "Schedule sync metadata retrieved successfully", meta)
		return
	}

	list, err := h.svc.ListScheduleSyncMetadata(r.Context(), userCtx.OrgID, carrier)
	if err != nil {
		utils.Error(w, http.StatusInternalServerError, err.Error(), "DATABASE_ERROR")
		return
	}
	utils.Success(w, http.StatusOK, "Schedule sync metadata list retrieved successfully", list)
}

// HandleSyncCommercialSchedules triggers an on-demand commercial schedules synchronization.
// POST /api/v1/carriers/{carrier}/commercial-schedules/sync
// POST /api/v1/carrier-integrations/{id}/schedules/sync
func (h *CarrierHandler) HandleSyncCommercialSchedules(w http.ResponseWriter, r *http.Request) {
	userCtx, ok := middleware.GetUserContext(r.Context())
	if !ok || userCtx.OrgID <= 0 {
		utils.Error(w, http.StatusUnauthorized, "Unauthorized", "AUTH_REQUIRED")
		return
	}

	var integrationID int64
	if idStr := chi.URLParam(r, "id"); idStr != "" {
		var parseErr error
		integrationID, parseErr = strconv.ParseInt(idStr, 10, 64)
		if parseErr != nil {
			utils.Error(w, http.StatusBadRequest, "Invalid integration ID", "INVALID_ID")
			return
		}
	} else {
		carrier := chi.URLParam(r, "carrier")
		if strings.TrimSpace(carrier) == "" {
			carrier = "ONE"
		}
		integrations, err := h.svc.GetIntegrations(r.Context(), userCtx.OrgID)
		if err != nil {
			utils.Error(w, http.StatusInternalServerError, "Failed to resolve integrations", "INTERNAL_ERROR")
			return
		}
		for _, ci := range integrations {
			if strings.EqualFold(ci.CarrierCode, carrier) || strings.EqualFold(ci.CarrierSCAC, carrier) {
				integrationID = ci.ID
				break
			}
		}
		if integrationID == 0 {
			utils.Error(w, http.StatusNotFound, "Active integration for carrier not found", "NOT_FOUND")
			return
		}
	}

	var reqBody struct {
		ScheduleType string                 `json:"scheduleType"`
		Options      map[string]interface{} `json:"options"`
	}
	_ = json.NewDecoder(r.Body).Decode(&reqBody)

	meta, err := h.svc.SyncCommercialSchedules(r.Context(), userCtx.OrgID, integrationID, reqBody.ScheduleType, reqBody.Options)
	if err != nil {
		if errors.Is(err, service.ErrSyncInProgress) {
			utils.Error(w, http.StatusConflict, err.Error(), "SYNC_IN_PROGRESS")
			return
		}
		utils.Error(w, http.StatusBadRequest, err.Error(), "SYNC_FAILED")
		return
	}

	utils.Success(w, http.StatusOK, "Commercial schedules synchronization completed", meta)
}

// HandleListPersistedPointToPointRoutes returns stored P2P routes from MySQL.
// GET /api/v1/carriers/{carrier}/commercial-schedules/routes/persisted
func (h *CarrierHandler) HandleListPersistedPointToPointRoutes(w http.ResponseWriter, r *http.Request) {
	userCtx, ok := middleware.GetUserContext(r.Context())
	if !ok || userCtx.OrgID <= 0 {
		utils.Error(w, http.StatusUnauthorized, "Unauthorized", "AUTH_REQUIRED")
		return
	}

	carrier := chi.URLParam(r, "carrier")
	limit, _ := strconv.Atoi(r.URL.Query().Get("limit"))
	offset, _ := strconv.Atoi(r.URL.Query().Get("offset"))
	if limit <= 0 {
		limit = 20
	}

	records, total, err := h.svc.ListPersistedPointToPointRoutes(r.Context(), userCtx.OrgID, carrier, limit, offset)
	if err != nil {
		utils.Error(w, http.StatusInternalServerError, err.Error(), "DATABASE_ERROR")
		return
	}

	utils.Success(w, http.StatusOK, "Persisted point-to-point routes retrieved", map[string]interface{}{
		"items":  records,
		"total":  total,
		"limit":  limit,
		"offset": offset,
	})
}

// HandleListPersistedPortSchedules returns stored Port schedules from MySQL.
// GET /api/v1/carriers/{carrier}/commercial-schedules/ports/persisted
func (h *CarrierHandler) HandleListPersistedPortSchedules(w http.ResponseWriter, r *http.Request) {
	userCtx, ok := middleware.GetUserContext(r.Context())
	if !ok || userCtx.OrgID <= 0 {
		utils.Error(w, http.StatusUnauthorized, "Unauthorized", "AUTH_REQUIRED")
		return
	}

	carrier := chi.URLParam(r, "carrier")
	limit, _ := strconv.Atoi(r.URL.Query().Get("limit"))
	offset, _ := strconv.Atoi(r.URL.Query().Get("offset"))
	if limit <= 0 {
		limit = 20
	}

	records, total, err := h.svc.ListPersistedPortSchedules(r.Context(), userCtx.OrgID, carrier, limit, offset)
	if err != nil {
		utils.Error(w, http.StatusInternalServerError, err.Error(), "DATABASE_ERROR")
		return
	}

	utils.Success(w, http.StatusOK, "Persisted port schedules retrieved", map[string]interface{}{
		"items":  records,
		"total":  total,
		"limit":  limit,
		"offset": offset,
	})
}

// HandleListPersistedVesselSchedules returns stored Vessel schedules from MySQL.
// GET /api/v1/carriers/{carrier}/commercial-schedules/vessels/persisted
func (h *CarrierHandler) HandleListPersistedVesselSchedules(w http.ResponseWriter, r *http.Request) {
	userCtx, ok := middleware.GetUserContext(r.Context())
	if !ok || userCtx.OrgID <= 0 {
		utils.Error(w, http.StatusUnauthorized, "Unauthorized", "AUTH_REQUIRED")
		return
	}

	carrier := chi.URLParam(r, "carrier")
	limit, _ := strconv.Atoi(r.URL.Query().Get("limit"))
	offset, _ := strconv.Atoi(r.URL.Query().Get("offset"))
	if limit <= 0 {
		limit = 20
	}

	records, total, err := h.svc.ListPersistedVesselSchedules(r.Context(), userCtx.OrgID, carrier, limit, offset)
	if err != nil {
		utils.Error(w, http.StatusInternalServerError, err.Error(), "DATABASE_ERROR")
		return
	}

	utils.Success(w, http.StatusOK, "Persisted vessel schedules retrieved", map[string]interface{}{
		"items":  records,
		"total":  total,
		"limit":  limit,
		"offset": offset,
	})
}

// HandleGetOperationalVesselSchedules queries operational vessel service schedules from an integration ID.
// GET /api/v1/carrier-integrations/{id}/operational-vessel-schedules
// GET /api/v1/carrier-integrations/{id}/operational-schedules
func (h *CarrierHandler) HandleGetOperationalVesselSchedules(w http.ResponseWriter, r *http.Request) {
	userCtx, ok := middleware.GetUserContext(r.Context())
	if !ok || userCtx.OrgID <= 0 {
		utils.Error(w, http.StatusUnauthorized, "Unauthorized", "AUTH_REQUIRED")
		return
	}

	idStr := chi.URLParam(r, "id")
	id, err := strconv.ParseInt(idStr, 10, 64)
	if err != nil {
		utils.Error(w, http.StatusBadRequest, "Invalid carrier integration ID", "INVALID_ID")
		return
	}

	q := r.URL.Query()
	req := domain.OperationalVesselSchedulesRequest{
		VesselIMONumber:           strings.TrimSpace(q.Get("vesselIMONumber")),
		VesselName:                strings.TrimSpace(q.Get("vesselName")),
		CarrierServiceCode:        strings.TrimSpace(q.Get("carrierServiceCode")),
		UniversalServiceReference: strings.TrimSpace(q.Get("universalServiceReference")),
		StartDate:                 strings.TrimSpace(q.Get("startDate")),
		EndDate:                   strings.TrimSpace(q.Get("endDate")),
		Cursor:                    strings.TrimSpace(q.Get("cursor")),
	}

	if limStr := strings.TrimSpace(q.Get("limit")); limStr != "" {
		if lim, err := strconv.Atoi(limStr); err == nil {
			req.Limit = lim
		} else {
			utils.Error(w, http.StatusBadRequest, "limit must be an integer", "INVALID_PARAMETER")
			return
		}
	}

	// Boundary cursor exclusivity check: when cursor is supplied, it must be the only query parameter
	if req.Cursor != "" && len(q) > 1 {
		utils.Error(w, http.StatusBadRequest, "cursor must not be combined with other parameters; when cursor is supplied it must be the only query parameter used", "INVALID_REQUEST")
		return
	}

	// Early boundary request validation against Swagger contracts
	if err := req.Validate(); err != nil {
		var intErr *domain.IntegrationError
		if errors.As(err, &intErr) {
			utils.Error(w, intErr.HTTPStatus, intErr.UserMessage, intErr.ErrorCode)
			return
		}
		utils.Error(w, http.StatusBadRequest, err.Error(), "INVALID_REQUEST")
		return
	}

	start := time.Now()
	result, err := h.svc.GetOperationalVesselSchedules(r.Context(), userCtx.OrgID, id, req)
	duration := time.Since(start)

	if err != nil {
		log.Printf("[OperationalVesselSchedule] org_id=%d integration_id=%d duration_ms=%d error=%v", userCtx.OrgID, id, duration.Milliseconds(), err)
		var intErr *domain.IntegrationError
		if errors.As(err, &intErr) {
			utils.Error(w, intErr.HTTPStatus, intErr.UserMessage, intErr.ErrorCode)
			return
		}
		if errors.Is(err, service.ErrIntegrationNotFound) {
			utils.Error(w, http.StatusNotFound, err.Error(), "NOT_FOUND")
			return
		}
		if errors.Is(err, service.ErrCapabilityDisabled) || errors.Is(err, service.ErrCapabilityNotSupported) {
			utils.Error(w, http.StatusBadRequest, err.Error(), "CAPABILITY_ERROR")
			return
		}
		utils.Error(w, http.StatusBadRequest, err.Error(), "OPERATIONAL_SCHEDULES_FAILED")
		return
	}

	log.Printf("[OperationalVesselSchedule] org_id=%d integration_id=%d duration_ms=%d status=200 count=%d", userCtx.OrgID, id, duration.Milliseconds(), len(result.Schedules))
	utils.Success(w, http.StatusOK, "Operational vessel schedules retrieved successfully", result)
}

// HandleGetOperationalVesselSchedulesByCarrier queries operational vessel schedules by carrier code (e.g. MSC).
// GET /api/carriers/{carrier}/operational-vessel-schedules
// GET /api/v1/carriers/{carrier}/operational-vessel-schedules
func (h *CarrierHandler) HandleGetOperationalVesselSchedulesByCarrier(w http.ResponseWriter, r *http.Request) {
	userCtx, ok := middleware.GetUserContext(r.Context())
	if !ok || userCtx.OrgID <= 0 {
		utils.Error(w, http.StatusUnauthorized, "Unauthorized", "AUTH_REQUIRED")
		return
	}

	carrier := chi.URLParam(r, "carrier")
	if strings.TrimSpace(carrier) == "" {
		carrier = "msc"
	}

	q := r.URL.Query()
	req := domain.OperationalVesselSchedulesRequest{
		VesselIMONumber:           strings.TrimSpace(q.Get("vesselIMONumber")),
		VesselName:                strings.TrimSpace(q.Get("vesselName")),
		CarrierServiceCode:        strings.TrimSpace(q.Get("carrierServiceCode")),
		UniversalServiceReference: strings.TrimSpace(q.Get("universalServiceReference")),
		StartDate:                 strings.TrimSpace(q.Get("startDate")),
		EndDate:                   strings.TrimSpace(q.Get("endDate")),
		Cursor:                    strings.TrimSpace(q.Get("cursor")),
	}

	if limStr := strings.TrimSpace(q.Get("limit")); limStr != "" {
		if lim, err := strconv.Atoi(limStr); err == nil {
			req.Limit = lim
		} else {
			utils.Error(w, http.StatusBadRequest, "limit must be an integer", "INVALID_PARAMETER")
			return
		}
	}

	// Boundary cursor exclusivity check: when cursor is supplied, it must be the only query parameter
	if req.Cursor != "" && len(q) > 1 {
		utils.Error(w, http.StatusBadRequest, "cursor must not be combined with other parameters; when cursor is supplied it must be the only query parameter used", "INVALID_REQUEST")
		return
	}

	// Early boundary request validation against Swagger contracts
	if err := req.Validate(); err != nil {
		var intErr *domain.IntegrationError
		if errors.As(err, &intErr) {
			utils.Error(w, intErr.HTTPStatus, intErr.UserMessage, intErr.ErrorCode)
			return
		}
		utils.Error(w, http.StatusBadRequest, err.Error(), "INVALID_REQUEST")
		return
	}

	start := time.Now()
	result, err := h.svc.GetOperationalVesselSchedulesByCarrier(r.Context(), userCtx.OrgID, carrier, req)
	duration := time.Since(start)

	if err != nil {
		log.Printf("[OperationalVesselSchedule] org_id=%d carrier=%s duration_ms=%d error=%v", userCtx.OrgID, carrier, duration.Milliseconds(), err)
		var intErr *domain.IntegrationError
		if errors.As(err, &intErr) {
			utils.Error(w, intErr.HTTPStatus, intErr.UserMessage, intErr.ErrorCode)
			return
		}
		if errors.Is(err, service.ErrIntegrationNotFound) {
			utils.Error(w, http.StatusNotFound, err.Error(), "NOT_FOUND")
			return
		}
		if errors.Is(err, service.ErrCapabilityDisabled) || errors.Is(err, service.ErrCapabilityNotSupported) {
			utils.Error(w, http.StatusBadRequest, err.Error(), "CAPABILITY_ERROR")
			return
		}
		utils.Error(w, http.StatusBadRequest, err.Error(), "OPERATIONAL_SCHEDULES_FAILED")
		return
	}

	log.Printf("[OperationalVesselSchedule] org_id=%d carrier=%s duration_ms=%d status=200 count=%d", userCtx.OrgID, carrier, duration.Milliseconds(), len(result.Schedules))
	utils.Success(w, http.StatusOK, "Operational vessel schedules retrieved successfully", result)
}

// ----------------------------------------------------------------------
// Just-in-Time (JIT) Port Call Operations (Task 3)
// ----------------------------------------------------------------------

// HandleGetJitEvents queries JIT port call events by integration ID.
// GET /api/v1/carrier-integrations/{id}/jit/events
func (h *CarrierHandler) HandleGetJitEvents(w http.ResponseWriter, r *http.Request) {
	userCtx, ok := middleware.GetUserContext(r.Context())
	if !ok || userCtx.OrgID <= 0 {
		utils.Error(w, http.StatusUnauthorized, "Unauthorized", "AUTH_REQUIRED")
		return
	}

	idStr := chi.URLParam(r, "id")
	id, err := strconv.ParseInt(idStr, 10, 64)
	if err != nil {
		utils.Error(w, http.StatusBadRequest, "Invalid carrier integration ID", "INVALID_ID")
		return
	}

	q := r.URL.Query()
	req := domain.JitEventsRequest{
		TransportCallID:           strings.TrimSpace(q.Get("transportCallId")),
		VesselIMONumber:           strings.TrimSpace(q.Get("vesselImoNumber")),
		CarrierExportVoyageNumber: strings.TrimSpace(q.Get("carrierExportVoyageNumber")),
		CarrierServiceCode:        strings.TrimSpace(q.Get("carrierServiceCode")),
		UNLocationCode:            strings.TrimSpace(q.Get("unLocationCode")),
		OperationsEventTypeCode:   strings.TrimSpace(q.Get("operationsEventTypeCode")),
		EventCreatedDateTime:      strings.TrimSpace(q.Get("eventCreatedDateTime")),
		EventClassifierCode:       strings.TrimSpace(q.Get("eventClassifierCode")),
		Cursor:                    strings.TrimSpace(q.Get("cursor")),
	}

	if limStr := strings.TrimSpace(q.Get("limit")); limStr != "" {
		if lim, err := strconv.Atoi(limStr); err == nil {
			req.Limit = int32(lim)
		} else {
			utils.Error(w, http.StatusBadRequest, "limit must be an integer", "INVALID_PARAMETER")
			return
		}
	}

	if req.Cursor != "" && len(q) > 1 {
		utils.Error(w, http.StatusBadRequest, "cursor must not be combined with other parameters; when cursor is supplied it must be the only query parameter used", "INVALID_REQUEST")
		return
	}

	if err := req.Validate(); err != nil {
		var intErr *domain.IntegrationError
		if errors.As(err, &intErr) {
			utils.Error(w, intErr.HTTPStatus, intErr.UserMessage, intErr.ErrorCode)
			return
		}
		utils.Error(w, http.StatusBadRequest, err.Error(), "INVALID_REQUEST")
		return
	}

	start := time.Now()
	result, err := h.svc.GetJitEvents(r.Context(), userCtx.OrgID, id, req)
	duration := time.Since(start)

	if err != nil {
		log.Printf("[JitEvents] org_id=%d integration_id=%d duration_ms=%d error=%v", userCtx.OrgID, id, duration.Milliseconds(), err)
		var intErr *domain.IntegrationError
		if errors.As(err, &intErr) {
			utils.Error(w, intErr.HTTPStatus, intErr.UserMessage, intErr.ErrorCode)
			return
		}
		if errors.Is(err, service.ErrIntegrationNotFound) {
			utils.Error(w, http.StatusNotFound, err.Error(), "NOT_FOUND")
			return
		}
		if errors.Is(err, service.ErrCapabilityDisabled) || errors.Is(err, service.ErrCapabilityNotSupported) {
			utils.Error(w, http.StatusBadRequest, err.Error(), "CAPABILITY_ERROR")
			return
		}
		utils.Error(w, http.StatusBadRequest, err.Error(), "JIT_EVENTS_FAILED")
		return
	}

	log.Printf("[JitEvents] org_id=%d integration_id=%d duration_ms=%d status=200 count=%d", userCtx.OrgID, id, duration.Milliseconds(), len(result.BerthEvents))
	utils.Success(w, http.StatusOK, "JIT events retrieved successfully", result)
}

// HandleGetJitEventsByCarrier queries JIT port call events by carrier code (e.g. MSC).
// GET /api/v1/carriers/{carrier}/jit/events
// GET /api/carriers/{carrier}/jit/events
func (h *CarrierHandler) HandleGetJitEventsByCarrier(w http.ResponseWriter, r *http.Request) {
	userCtx, ok := middleware.GetUserContext(r.Context())
	if !ok || userCtx.OrgID <= 0 {
		utils.Error(w, http.StatusUnauthorized, "Unauthorized", "AUTH_REQUIRED")
		return
	}

	carrier := chi.URLParam(r, "carrier")
	if strings.TrimSpace(carrier) == "" {
		carrier = "msc"
	}

	q := r.URL.Query()
	req := domain.JitEventsRequest{
		TransportCallID:           strings.TrimSpace(q.Get("transportCallId")),
		VesselIMONumber:           strings.TrimSpace(q.Get("vesselImoNumber")),
		CarrierExportVoyageNumber: strings.TrimSpace(q.Get("carrierExportVoyageNumber")),
		CarrierServiceCode:        strings.TrimSpace(q.Get("carrierServiceCode")),
		UNLocationCode:            strings.TrimSpace(q.Get("unLocationCode")),
		OperationsEventTypeCode:   strings.TrimSpace(q.Get("operationsEventTypeCode")),
		EventCreatedDateTime:      strings.TrimSpace(q.Get("eventCreatedDateTime")),
		EventClassifierCode:       strings.TrimSpace(q.Get("eventClassifierCode")),
		Cursor:                    strings.TrimSpace(q.Get("cursor")),
	}

	if limStr := strings.TrimSpace(q.Get("limit")); limStr != "" {
		if lim, err := strconv.Atoi(limStr); err == nil {
			req.Limit = int32(lim)
		} else {
			utils.Error(w, http.StatusBadRequest, "limit must be an integer", "INVALID_PARAMETER")
			return
		}
	}

	if req.Cursor != "" && len(q) > 1 {
		utils.Error(w, http.StatusBadRequest, "cursor must not be combined with other parameters; when cursor is supplied it must be the only query parameter used", "INVALID_REQUEST")
		return
	}

	if err := req.Validate(); err != nil {
		var intErr *domain.IntegrationError
		if errors.As(err, &intErr) {
			utils.Error(w, intErr.HTTPStatus, intErr.UserMessage, intErr.ErrorCode)
			return
		}
		utils.Error(w, http.StatusBadRequest, err.Error(), "INVALID_REQUEST")
		return
	}

	start := time.Now()
	result, err := h.svc.GetJitEventsByCarrier(r.Context(), userCtx.OrgID, carrier, req)
	duration := time.Since(start)

	if err != nil {
		log.Printf("[JitEvents] org_id=%d carrier=%s duration_ms=%d error=%v", userCtx.OrgID, carrier, duration.Milliseconds(), err)
		var intErr *domain.IntegrationError
		if errors.As(err, &intErr) {
			utils.Error(w, intErr.HTTPStatus, intErr.UserMessage, intErr.ErrorCode)
			return
		}
		if errors.Is(err, service.ErrIntegrationNotFound) {
			utils.Error(w, http.StatusNotFound, err.Error(), "NOT_FOUND")
			return
		}
		if errors.Is(err, service.ErrCapabilityDisabled) || errors.Is(err, service.ErrCapabilityNotSupported) {
			utils.Error(w, http.StatusBadRequest, err.Error(), "CAPABILITY_ERROR")
			return
		}
		utils.Error(w, http.StatusBadRequest, err.Error(), "JIT_EVENTS_FAILED")
		return
	}

	log.Printf("[JitEvents] org_id=%d carrier=%s duration_ms=%d status=200 count=%d", userCtx.OrgID, carrier, duration.Milliseconds(), len(result.BerthEvents))
	utils.Success(w, http.StatusOK, "JIT events retrieved successfully", result)
}

// HandleGetLatestJitEventsByPort queries latest JIT events for a port by integration ID.
// GET /api/v1/carrier-integrations/{id}/jit/ports/{unLocationCode}/latest
// GET /api/v1/carrier-integrations/{id}/jit/last/{unLocationCode}
func (h *CarrierHandler) HandleGetLatestJitEventsByPort(w http.ResponseWriter, r *http.Request) {
	userCtx, ok := middleware.GetUserContext(r.Context())
	if !ok || userCtx.OrgID <= 0 {
		utils.Error(w, http.StatusUnauthorized, "Unauthorized", "AUTH_REQUIRED")
		return
	}

	idStr := chi.URLParam(r, "id")
	id, err := strconv.ParseInt(idStr, 10, 64)
	if err != nil {
		utils.Error(w, http.StatusBadRequest, "Invalid carrier integration ID", "INVALID_ID")
		return
	}

	unLoc := chi.URLParam(r, "unLocationCode")
	q := r.URL.Query()
	req := domain.LatestJitEventsRequest{
		UNLocationCode: strings.TrimSpace(unLoc),
		Cursor:         strings.TrimSpace(q.Get("cursor")),
	}

	if limStr := strings.TrimSpace(q.Get("limit")); limStr != "" {
		if lim, err := strconv.Atoi(limStr); err == nil {
			req.Limit = int32(lim)
		} else {
			utils.Error(w, http.StatusBadRequest, "limit must be an integer", "INVALID_PARAMETER")
			return
		}
	}

	if req.Cursor != "" && len(q) > 1 {
		utils.Error(w, http.StatusBadRequest, "cursor must not be combined with other parameters; when cursor is supplied it must be the only query parameter used", "INVALID_REQUEST")
		return
	}

	if err := req.Validate(); err != nil {
		var intErr *domain.IntegrationError
		if errors.As(err, &intErr) {
			utils.Error(w, intErr.HTTPStatus, intErr.UserMessage, intErr.ErrorCode)
			return
		}
		utils.Error(w, http.StatusBadRequest, err.Error(), "INVALID_REQUEST")
		return
	}

	start := time.Now()
	result, err := h.svc.GetLatestJitEventsByPort(r.Context(), userCtx.OrgID, id, req)
	duration := time.Since(start)

	if err != nil {
		log.Printf("[LatestJitEvents] org_id=%d integration_id=%d port=%s duration_ms=%d error=%v", userCtx.OrgID, id, unLoc, duration.Milliseconds(), err)
		var intErr *domain.IntegrationError
		if errors.As(err, &intErr) {
			utils.Error(w, intErr.HTTPStatus, intErr.UserMessage, intErr.ErrorCode)
			return
		}
		if errors.Is(err, service.ErrIntegrationNotFound) {
			utils.Error(w, http.StatusNotFound, err.Error(), "NOT_FOUND")
			return
		}
		if errors.Is(err, service.ErrCapabilityDisabled) || errors.Is(err, service.ErrCapabilityNotSupported) {
			utils.Error(w, http.StatusBadRequest, err.Error(), "CAPABILITY_ERROR")
			return
		}
		utils.Error(w, http.StatusBadRequest, err.Error(), "LATEST_JIT_EVENTS_FAILED")
		return
	}

	log.Printf("[LatestJitEvents] org_id=%d integration_id=%d port=%s duration_ms=%d status=200 count=%d", userCtx.OrgID, id, unLoc, duration.Milliseconds(), len(result.BerthEvents))
	utils.Success(w, http.StatusOK, "Latest JIT events retrieved successfully", result)
}

// HandleGetLatestJitEventsByPortByCarrier queries latest JIT events for a port by carrier code (e.g. MSC).
// GET /api/v1/carriers/{carrier}/jit/ports/{unLocationCode}/latest
// GET /api/v1/carriers/{carrier}/jit/last/{unLocationCode}
// GET /api/carriers/{carrier}/jit/last/{unLocationCode}
func (h *CarrierHandler) HandleGetLatestJitEventsByPortByCarrier(w http.ResponseWriter, r *http.Request) {
	userCtx, ok := middleware.GetUserContext(r.Context())
	if !ok || userCtx.OrgID <= 0 {
		utils.Error(w, http.StatusUnauthorized, "Unauthorized", "AUTH_REQUIRED")
		return
	}

	carrier := chi.URLParam(r, "carrier")
	if strings.TrimSpace(carrier) == "" {
		carrier = "msc"
	}

	unLoc := chi.URLParam(r, "unLocationCode")
	q := r.URL.Query()
	req := domain.LatestJitEventsRequest{
		UNLocationCode: strings.TrimSpace(unLoc),
		Cursor:         strings.TrimSpace(q.Get("cursor")),
	}

	if limStr := strings.TrimSpace(q.Get("limit")); limStr != "" {
		if lim, err := strconv.Atoi(limStr); err == nil {
			req.Limit = int32(lim)
		} else {
			utils.Error(w, http.StatusBadRequest, "limit must be an integer", "INVALID_PARAMETER")
			return
		}
	}

	if req.Cursor != "" && len(q) > 1 {
		utils.Error(w, http.StatusBadRequest, "cursor must not be combined with other parameters; when cursor is supplied it must be the only query parameter used", "INVALID_REQUEST")
		return
	}

	if err := req.Validate(); err != nil {
		var intErr *domain.IntegrationError
		if errors.As(err, &intErr) {
			utils.Error(w, intErr.HTTPStatus, intErr.UserMessage, intErr.ErrorCode)
			return
		}
		utils.Error(w, http.StatusBadRequest, err.Error(), "INVALID_REQUEST")
		return
	}

	start := time.Now()
	result, err := h.svc.GetLatestJitEventsByPortByCarrier(r.Context(), userCtx.OrgID, carrier, req)
	duration := time.Since(start)

	if err != nil {
		log.Printf("[LatestJitEvents] org_id=%d carrier=%s port=%s duration_ms=%d error=%v", userCtx.OrgID, carrier, unLoc, duration.Milliseconds(), err)
		var intErr *domain.IntegrationError
		if errors.As(err, &intErr) {
			utils.Error(w, intErr.HTTPStatus, intErr.UserMessage, intErr.ErrorCode)
			return
		}
		if errors.Is(err, service.ErrIntegrationNotFound) {
			utils.Error(w, http.StatusNotFound, err.Error(), "NOT_FOUND")
			return
		}
		if errors.Is(err, service.ErrCapabilityDisabled) || errors.Is(err, service.ErrCapabilityNotSupported) {
			utils.Error(w, http.StatusBadRequest, err.Error(), "CAPABILITY_ERROR")
			return
		}
		utils.Error(w, http.StatusBadRequest, err.Error(), "LATEST_JIT_EVENTS_FAILED")
		return
	}

	log.Printf("[LatestJitEvents] org_id=%d carrier=%s port=%s duration_ms=%d status=200 count=%d", userCtx.OrgID, carrier, unLoc, duration.Milliseconds(), len(result.BerthEvents))
	utils.Success(w, http.StatusOK, "Latest JIT events retrieved successfully", result)
}

// HandleSubmitJitTimestamp submits an operational timestamp to a carrier integration.
// POST /api/v1/carrier-integrations/{id}/jit/timestamps
func (h *CarrierHandler) HandleSubmitJitTimestamp(w http.ResponseWriter, r *http.Request) {
	userCtx, ok := middleware.GetUserContext(r.Context())
	if !ok || userCtx.OrgID <= 0 {
		utils.Error(w, http.StatusUnauthorized, "Unauthorized", "AUTH_REQUIRED")
		return
	}

	idStr := chi.URLParam(r, "id")
	id, err := strconv.ParseInt(idStr, 10, 64)
	if err != nil {
		utils.Error(w, http.StatusBadRequest, "Invalid carrier integration ID", "INVALID_ID")
		return
	}

	r.Body = http.MaxBytesReader(w, r.Body, 1024*1024)
	var req domain.SubmitJitTimestampRequest
	if err := json.NewDecoder(r.Body).Decode(&req); err != nil {
		utils.Error(w, http.StatusBadRequest, "Invalid JSON payload: "+err.Error(), "INVALID_PAYLOAD")
		return
	}

	if err := req.Validate(); err != nil {
		var intErr *domain.IntegrationError
		if errors.As(err, &intErr) {
			utils.Error(w, intErr.HTTPStatus, intErr.UserMessage, intErr.ErrorCode)
			return
		}
		utils.Error(w, http.StatusBadRequest, err.Error(), "INVALID_REQUEST")
		return
	}

	start := time.Now()
	result, err := h.svc.SubmitJitTimestamp(r.Context(), userCtx.OrgID, userCtx.UserID, id, req)
	duration := time.Since(start)

	if err != nil {
		log.Printf("[SubmitJitTimestamp] org_id=%d integration_id=%d duration_ms=%d error=%v", userCtx.OrgID, id, duration.Milliseconds(), err)
		var intErr *domain.IntegrationError
		if errors.As(err, &intErr) {
			utils.Error(w, intErr.HTTPStatus, intErr.UserMessage, intErr.ErrorCode)
			return
		}
		if errors.Is(err, service.ErrIntegrationNotFound) {
			utils.Error(w, http.StatusNotFound, err.Error(), "NOT_FOUND")
			return
		}
		if errors.Is(err, service.ErrCapabilityDisabled) || errors.Is(err, service.ErrCapabilityNotSupported) {
			utils.Error(w, http.StatusBadRequest, err.Error(), "CAPABILITY_ERROR")
			return
		}
		utils.Error(w, http.StatusBadRequest, err.Error(), "SUBMIT_JIT_TIMESTAMP_FAILED")
		return
	}

	log.Printf("[SubmitJitTimestamp] org_id=%d integration_id=%d submission_id=%d duration_ms=%d status=201", userCtx.OrgID, id, result.SubmissionID, duration.Milliseconds())
	utils.Success(w, http.StatusCreated, "JIT timestamp submitted successfully", result)
}

// HandleSubmitJitTimestampByCarrier submits an operational timestamp by carrier code (e.g. MSC).
// POST /api/v1/carriers/{carrier}/jit/timestamps
// POST /api/carriers/{carrier}/jit/timestamps
func (h *CarrierHandler) HandleSubmitJitTimestampByCarrier(w http.ResponseWriter, r *http.Request) {
	userCtx, ok := middleware.GetUserContext(r.Context())
	if !ok || userCtx.OrgID <= 0 {
		utils.Error(w, http.StatusUnauthorized, "Unauthorized", "AUTH_REQUIRED")
		return
	}

	carrier := chi.URLParam(r, "carrier")
	if strings.TrimSpace(carrier) == "" {
		carrier = "msc"
	}

	r.Body = http.MaxBytesReader(w, r.Body, 1024*1024)
	var req domain.SubmitJitTimestampRequest
	if err := json.NewDecoder(r.Body).Decode(&req); err != nil {
		utils.Error(w, http.StatusBadRequest, "Invalid JSON payload: "+err.Error(), "INVALID_PAYLOAD")
		return
	}

	if err := req.Validate(); err != nil {
		var intErr *domain.IntegrationError
		if errors.As(err, &intErr) {
			utils.Error(w, intErr.HTTPStatus, intErr.UserMessage, intErr.ErrorCode)
			return
		}
		utils.Error(w, http.StatusBadRequest, err.Error(), "INVALID_REQUEST")
		return
	}

	start := time.Now()
	result, err := h.svc.SubmitJitTimestampByCarrier(r.Context(), userCtx.OrgID, userCtx.UserID, carrier, req)
	duration := time.Since(start)

	if err != nil {
		log.Printf("[SubmitJitTimestamp] org_id=%d carrier=%s duration_ms=%d error=%v", userCtx.OrgID, carrier, duration.Milliseconds(), err)
		var intErr *domain.IntegrationError
		if errors.As(err, &intErr) {
			utils.Error(w, intErr.HTTPStatus, intErr.UserMessage, intErr.ErrorCode)
			return
		}
		if errors.Is(err, service.ErrIntegrationNotFound) {
			utils.Error(w, http.StatusNotFound, err.Error(), "NOT_FOUND")
			return
		}
		if errors.Is(err, service.ErrCapabilityDisabled) || errors.Is(err, service.ErrCapabilityNotSupported) {
			utils.Error(w, http.StatusBadRequest, err.Error(), "CAPABILITY_ERROR")
			return
		}
		utils.Error(w, http.StatusBadRequest, err.Error(), "SUBMIT_JIT_TIMESTAMP_FAILED")
		return
	}

	log.Printf("[SubmitJitTimestamp] org_id=%d carrier=%s submission_id=%d duration_ms=%d status=201", userCtx.OrgID, carrier, result.SubmissionID, duration.Milliseconds())
	utils.Success(w, http.StatusCreated, "JIT timestamp submitted successfully", result)
}

// HandleListJitSubmissions lists historical timestamp submissions for the authenticated tenant.
// GET /api/v1/carrier-integrations/jit/submissions
// GET /api/v1/carriers/jit/submissions
func (h *CarrierHandler) HandleListJitSubmissions(w http.ResponseWriter, r *http.Request) {
	userCtx, ok := middleware.GetUserContext(r.Context())
	if !ok || userCtx.OrgID <= 0 {
		utils.Error(w, http.StatusUnauthorized, "Unauthorized", "AUTH_REQUIRED")
		return
	}

	limit := 20
	offset := 0
	q := r.URL.Query()
	if lStr := q.Get("limit"); lStr != "" {
		if l, err := strconv.Atoi(lStr); err == nil && l > 0 {
			if l > 100 {
				limit = 100
			} else {
				limit = l
			}
		}
	}
	if oStr := q.Get("offset"); oStr != "" {
		if o, err := strconv.Atoi(oStr); err == nil && o >= 0 {
			offset = o
		}
	}

	submissions, total, err := h.svc.ListJitSubmissions(r.Context(), userCtx.OrgID, limit, offset)
	if err != nil {
		utils.Error(w, http.StatusInternalServerError, err.Error(), "LIST_SUBMISSIONS_FAILED")
		return
	}

	utils.Success(w, http.StatusOK, "JIT submissions retrieved successfully", map[string]interface{}{
		"items":  submissions,
		"total":  total,
		"limit":  limit,
		"offset": offset,
	})
}

// HandleGetJitSubmission returns a single timestamp submission record by ID for the tenant.
// GET /api/v1/carrier-integrations/jit/submissions/{submissionId}
// GET /api/v1/carriers/jit/submissions/{submissionId}
func (h *CarrierHandler) HandleGetJitSubmission(w http.ResponseWriter, r *http.Request) {
	userCtx, ok := middleware.GetUserContext(r.Context())
	if !ok || userCtx.OrgID <= 0 {
		utils.Error(w, http.StatusUnauthorized, "Unauthorized", "AUTH_REQUIRED")
		return
	}

	idStr := chi.URLParam(r, "submissionId")
	id, err := strconv.ParseInt(idStr, 10, 64)
	if err != nil {
		utils.Error(w, http.StatusBadRequest, "Invalid submission ID", "INVALID_ID")
		return
	}

	submission, err := h.svc.GetJitSubmission(r.Context(), userCtx.OrgID, id)
	if err != nil {
		if errors.Is(err, service.ErrJitSubmissionNotFound) {
			utils.Error(w, http.StatusNotFound, "JIT timestamp submission not found", "NOT_FOUND")
			return
		}
		utils.Error(w, http.StatusInternalServerError, err.Error(), "GET_SUBMISSION_FAILED")
		return
	}

	utils.Success(w, http.StatusOK, "JIT submission retrieved successfully", submission)
}

// ----------------------------------------------------------------------
// MSC Contract Rates (Task 3)
// ----------------------------------------------------------------------

// HandleSearchContractRates executes an MSC contract rate inquiry by carrier integration ID.
// POST /api/v1/carrier-integrations/{id}/contract-rates/search
func (h *CarrierHandler) HandleSearchContractRates(w http.ResponseWriter, r *http.Request) {
	userCtx, ok := middleware.GetUserContext(r.Context())
	if !ok || userCtx.OrgID <= 0 {
		utils.Error(w, http.StatusUnauthorized, "Unauthorized", "AUTH_REQUIRED")
		return
	}

	idStr := chi.URLParam(r, "id")
	id, err := strconv.ParseInt(idStr, 10, 64)
	if err != nil {
		utils.Error(w, http.StatusBadRequest, "Invalid carrier integration ID", "INVALID_ID")
		return
	}

	var req domain.ContractRateSearchRequest
	if err := json.NewDecoder(r.Body).Decode(&req); err != nil {
		utils.Error(w, http.StatusBadRequest, "Malformed request payload", "INVALID_JSON")
		return
	}

	query := domain.MscContractRateQuery{
		OfferReference: req.OfferReference,
		RateHolderCode: req.RateHolderCode,
		Reason:         req.Reason,
	}

	if _, err := domain.ValidateMscContractRateQuery(query); err != nil {
		var intErr *domain.IntegrationError
		if errors.As(err, &intErr) {
			utils.Error(w, intErr.HTTPStatus, intErr.UserMessage, intErr.ErrorCode)
			return
		}
		utils.Error(w, http.StatusBadRequest, err.Error(), "INVALID_REQUEST")
		return
	}

	start := time.Now()
	result, savedRecord, err := h.svc.SearchMscContractRates(r.Context(), userCtx.OrgID, id, query, req.Persist, req.BypassCache)
	duration := time.Since(start)

	if err != nil {
		log.Printf("[ContractRates] org_id=%d integration_id=%d duration_ms=%d error=%v", userCtx.OrgID, id, duration.Milliseconds(), err)
		var intErr *domain.IntegrationError
		if errors.As(err, &intErr) {
			utils.Error(w, intErr.HTTPStatus, intErr.UserMessage, intErr.ErrorCode)
			return
		}
		if errors.Is(err, service.ErrIntegrationNotFound) {
			utils.Error(w, http.StatusNotFound, err.Error(), "NOT_FOUND")
			return
		}
		if errors.Is(err, service.ErrCapabilityDisabled) || errors.Is(err, service.ErrCapabilityNotSupported) {
			utils.Error(w, http.StatusBadRequest, err.Error(), "CAPABILITY_ERROR")
			return
		}
		utils.Error(w, http.StatusBadRequest, err.Error(), "CONTRACT_RATES_FAILED")
		return
	}

	log.Printf("[ContractRates] org_id=%d integration_id=%d duration_ms=%d status=200 offers=%d", userCtx.OrgID, id, duration.Milliseconds(), len(result.Offers))
	utils.Success(w, http.StatusOK, "Contract rates retrieved successfully", map[string]interface{}{
		"result":      result,
		"savedRecord": savedRecord,
	})
}

// HandleSearchContractRatesByCarrier executes an MSC contract rate inquiry by carrier code (e.g. MSC).
// POST /api/v1/carriers/{carrier}/contract-rates/search
// POST /api/carriers/{carrier}/contract-rates/search
func (h *CarrierHandler) HandleSearchContractRatesByCarrier(w http.ResponseWriter, r *http.Request) {
	userCtx, ok := middleware.GetUserContext(r.Context())
	if !ok || userCtx.OrgID <= 0 {
		utils.Error(w, http.StatusUnauthorized, "Unauthorized", "AUTH_REQUIRED")
		return
	}

	carrier := chi.URLParam(r, "carrier")
	if strings.TrimSpace(carrier) == "" {
		carrier = "msc"
	}

	var req domain.ContractRateSearchRequest
	if err := json.NewDecoder(r.Body).Decode(&req); err != nil {
		utils.Error(w, http.StatusBadRequest, "Malformed request payload", "INVALID_JSON")
		return
	}

	query := domain.MscContractRateQuery{
		OfferReference: req.OfferReference,
		RateHolderCode: req.RateHolderCode,
		Reason:         req.Reason,
	}

	if _, err := domain.ValidateMscContractRateQuery(query); err != nil {
		var intErr *domain.IntegrationError
		if errors.As(err, &intErr) {
			utils.Error(w, intErr.HTTPStatus, intErr.UserMessage, intErr.ErrorCode)
			return
		}
		utils.Error(w, http.StatusBadRequest, err.Error(), "INVALID_REQUEST")
		return
	}

	start := time.Now()
	result, savedRecord, err := h.svc.SearchMscContractRatesByCarrier(r.Context(), userCtx.OrgID, carrier, query, req.Persist, req.BypassCache)
	duration := time.Since(start)

	if err != nil {
		log.Printf("[ContractRates] org_id=%d carrier=%s duration_ms=%d error=%v", userCtx.OrgID, carrier, duration.Milliseconds(), err)
		var intErr *domain.IntegrationError
		if errors.As(err, &intErr) {
			utils.Error(w, intErr.HTTPStatus, intErr.UserMessage, intErr.ErrorCode)
			return
		}
		if errors.Is(err, service.ErrIntegrationNotFound) {
			utils.Error(w, http.StatusNotFound, err.Error(), "NOT_FOUND")
			return
		}
		if errors.Is(err, service.ErrCapabilityDisabled) || errors.Is(err, service.ErrCapabilityNotSupported) {
			utils.Error(w, http.StatusBadRequest, err.Error(), "CAPABILITY_ERROR")
			return
		}
		utils.Error(w, http.StatusBadRequest, err.Error(), "CONTRACT_RATES_FAILED")
		return
	}

	log.Printf("[ContractRates] org_id=%d carrier=%s duration_ms=%d status=200 offers=%d", userCtx.OrgID, carrier, duration.Milliseconds(), len(result.Offers))
	utils.Success(w, http.StatusOK, "Contract rates retrieved successfully", map[string]interface{}{
		"result":      result,
		"savedRecord": savedRecord,
	})
}

// HandleListContractRateOffers lists saved contract rate offers for the authenticated organization.
// GET /api/v1/carriers/{carrier}/contract-rates
func (h *CarrierHandler) HandleListContractRateOffers(w http.ResponseWriter, r *http.Request) {
	userCtx, ok := middleware.GetUserContext(r.Context())
	if !ok || userCtx.OrgID <= 0 {
		utils.Error(w, http.StatusUnauthorized, "Unauthorized", "AUTH_REQUIRED")
		return
	}

	q := r.URL.Query()
	limit := 20
	if lStr := q.Get("limit"); lStr != "" {
		if l, err := strconv.Atoi(lStr); err == nil && l > 0 {
			limit = l
		}
	}
	offset := 0
	if oStr := q.Get("offset"); oStr != "" {
		if o, err := strconv.Atoi(oStr); err == nil && o >= 0 {
			offset = o
		}
	}

	filter := domain.ContractRateOfferFilter{
		OfferReference: strings.TrimSpace(q.Get("offerReference")),
		RateHolderCode: strings.TrimSpace(q.Get("rateHolderCode")),
		Search:         strings.TrimSpace(q.Get("search")),
		Limit:          limit,
		Offset:         offset,
	}

	offers, total, err := h.svc.ListContractRateOffers(r.Context(), userCtx.OrgID, filter)
	if err != nil {
		utils.Error(w, http.StatusInternalServerError, err.Error(), "LIST_OFFERS_FAILED")
		return
	}

	utils.Success(w, http.StatusOK, "Contract rate offers retrieved successfully", map[string]interface{}{
		"items":  offers,
		"total":  total,
		"limit":  limit,
		"offset": offset,
	})
}

// HandleGetContractRateOffer retrieves details and accessorial charges for a saved contract rate offer.
// GET /api/v1/carriers/{carrier}/contract-rates/{offerId}
func (h *CarrierHandler) HandleGetContractRateOffer(w http.ResponseWriter, r *http.Request) {
	userCtx, ok := middleware.GetUserContext(r.Context())
	if !ok || userCtx.OrgID <= 0 {
		utils.Error(w, http.StatusUnauthorized, "Unauthorized", "AUTH_REQUIRED")
		return
	}

	idStr := chi.URLParam(r, "offerId")
	id, err := strconv.ParseInt(idStr, 10, 64)
	if err != nil {
		utils.Error(w, http.StatusBadRequest, "Invalid offer ID", "INVALID_ID")
		return
	}

	details, err := h.svc.GetContractRateOfferByID(r.Context(), userCtx.OrgID, id)
	if err != nil {
		if errors.Is(err, service.ErrContractRateOfferNotFound) {
			utils.Error(w, http.StatusNotFound, "Contract rate offer not found", "NOT_FOUND")
			return
		}
		utils.Error(w, http.StatusInternalServerError, err.Error(), "GET_OFFER_FAILED")
		return
	}

	utils.Success(w, http.StatusOK, "Contract rate offer details retrieved successfully", details)
}

// HandleListContractRateOfferVersions lists all saved versions of an offer reference.
// GET /api/v1/carriers/{carrier}/contract-rates/offers/{offerReference}/versions
func (h *CarrierHandler) HandleListContractRateOfferVersions(w http.ResponseWriter, r *http.Request) {
	userCtx, ok := middleware.GetUserContext(r.Context())
	if !ok || userCtx.OrgID <= 0 {
		utils.Error(w, http.StatusUnauthorized, "Unauthorized", "AUTH_REQUIRED")
		return
	}

	offerRef := strings.TrimSpace(chi.URLParam(r, "offerReference"))
	if offerRef == "" {
		utils.Error(w, http.StatusBadRequest, "offerReference parameter is required", "INVALID_REQUEST")
		return
	}

	versions, err := h.svc.ListContractRateOfferVersions(r.Context(), userCtx.OrgID, offerRef)
	if err != nil {
		utils.Error(w, http.StatusInternalServerError, err.Error(), "LIST_VERSIONS_FAILED")
		return
	}

	utils.Success(w, http.StatusOK, "Contract rate offer versions retrieved successfully", versions)
}

// ----------------------------------------------------------------------
// ONE Contract Rates (Task 5)
// ----------------------------------------------------------------------

// HandleSearchOneContractRates executes a ONE contract rate inquiry by carrier integration ID.
// POST /api/v1/carrier-integrations/{id}/contract-rates/one/search
func (h *CarrierHandler) HandleSearchOneContractRates(w http.ResponseWriter, r *http.Request) {
	userCtx, ok := middleware.GetUserContext(r.Context())
	if !ok || userCtx.OrgID <= 0 {
		utils.Error(w, http.StatusUnauthorized, "Unauthorized", "AUTH_REQUIRED")
		return
	}

	idStr := chi.URLParam(r, "id")
	id, err := strconv.ParseInt(idStr, 10, 64)
	if err != nil {
		utils.Error(w, http.StatusBadRequest, "Invalid carrier integration ID", "INVALID_ID")
		return
	}

	var req domain.OneContractRateSearchRequest
	if err := json.NewDecoder(r.Body).Decode(&req); err != nil {
		utils.Error(w, http.StatusBadRequest, "Malformed request payload", "INVALID_JSON")
		return
	}

	validatedReq, err := domain.ValidateOneContractRateRequest(req.OneContractRateRequest)
	if err != nil {
		var intErr *domain.IntegrationError
		if errors.As(err, &intErr) {
			utils.Error(w, intErr.HTTPStatus, intErr.UserMessage, intErr.ErrorCode)
			return
		}
		utils.Error(w, http.StatusBadRequest, err.Error(), "INVALID_REQUEST")
		return
	}

	start := time.Now()
	result, savedRecords, err := h.svc.SearchOneContractRates(r.Context(), userCtx.OrgID, id, *validatedReq, req.Persist, req.BypassCache)
	duration := time.Since(start)

	if err != nil {
		log.Printf("[ONE ContractRates] org_id=%d integration_id=%d duration_ms=%d error=%v", userCtx.OrgID, id, duration.Milliseconds(), err)
		var intErr *domain.IntegrationError
		if errors.As(err, &intErr) {
			utils.Error(w, intErr.HTTPStatus, intErr.UserMessage, intErr.ErrorCode)
			return
		}
		if errors.Is(err, service.ErrIntegrationNotFound) {
			utils.Error(w, http.StatusNotFound, err.Error(), "NOT_FOUND")
			return
		}
		if errors.Is(err, service.ErrCapabilityDisabled) || errors.Is(err, service.ErrCapabilityNotSupported) {
			utils.Error(w, http.StatusBadRequest, err.Error(), "CAPABILITY_ERROR")
			return
		}
		utils.Error(w, http.StatusBadRequest, err.Error(), "ONE_CONTRACT_RATES_FAILED")
		return
	}

	offerCount := 0
	if result != nil {
		offerCount = len(result.Contents)
	}
	log.Printf("[ONE ContractRates] org_id=%d integration_id=%d duration_ms=%d status=200 contents=%d", userCtx.OrgID, id, duration.Milliseconds(), offerCount)
	utils.Success(w, http.StatusOK, "ONE contract rates retrieved successfully", map[string]interface{}{
		"result":       result,
		"savedRecords": savedRecords,
	})
}

// HandleSearchOneContractRatesByCarrier executes a ONE contract rate inquiry by carrier code (e.g. ONE or ONEY).
// POST /api/v1/carriers/{carrier}/contract-rates/one/search
// POST /api/v1/carriers/one/contract-rates/search
func (h *CarrierHandler) HandleSearchOneContractRatesByCarrier(w http.ResponseWriter, r *http.Request) {
	userCtx, ok := middleware.GetUserContext(r.Context())
	if !ok || userCtx.OrgID <= 0 {
		utils.Error(w, http.StatusUnauthorized, "Unauthorized", "AUTH_REQUIRED")
		return
	}

	carrier := chi.URLParam(r, "carrier")
	if strings.TrimSpace(carrier) == "" {
		carrier = "one"
	}

	var req domain.OneContractRateSearchRequest
	if err := json.NewDecoder(r.Body).Decode(&req); err != nil {
		utils.Error(w, http.StatusBadRequest, "Malformed request payload", "INVALID_JSON")
		return
	}

	validatedReq, err := domain.ValidateOneContractRateRequest(req.OneContractRateRequest)
	if err != nil {
		var intErr *domain.IntegrationError
		if errors.As(err, &intErr) {
			utils.Error(w, intErr.HTTPStatus, intErr.UserMessage, intErr.ErrorCode)
			return
		}
		utils.Error(w, http.StatusBadRequest, err.Error(), "INVALID_REQUEST")
		return
	}

	start := time.Now()
	result, savedRecords, err := h.svc.SearchOneContractRatesByCarrier(r.Context(), userCtx.OrgID, carrier, *validatedReq, req.Persist, req.BypassCache)
	duration := time.Since(start)

	if err != nil {
		log.Printf("[ONE ContractRates] org_id=%d carrier=%s duration_ms=%d error=%v", userCtx.OrgID, carrier, duration.Milliseconds(), err)
		var intErr *domain.IntegrationError
		if errors.As(err, &intErr) {
			utils.Error(w, intErr.HTTPStatus, intErr.UserMessage, intErr.ErrorCode)
			return
		}
		if errors.Is(err, service.ErrIntegrationNotFound) {
			utils.Error(w, http.StatusNotFound, err.Error(), "NOT_FOUND")
			return
		}
		if errors.Is(err, service.ErrCapabilityDisabled) || errors.Is(err, service.ErrCapabilityNotSupported) {
			utils.Error(w, http.StatusBadRequest, err.Error(), "CAPABILITY_ERROR")
			return
		}
		utils.Error(w, http.StatusBadRequest, err.Error(), "ONE_CONTRACT_RATES_FAILED")
		return
	}

	offerCount := 0
	if result != nil {
		offerCount = len(result.Contents)
	}
	log.Printf("[ONE ContractRates] org_id=%d carrier=%s duration_ms=%d status=200 contents=%d", userCtx.OrgID, carrier, duration.Milliseconds(), offerCount)
	utils.Success(w, http.StatusOK, "ONE contract rates retrieved successfully", map[string]interface{}{
		"result":       result,
		"savedRecords": savedRecords,
	})
}

// HandleListSavedOneContractRates lists saved ONE contract rate records for the authenticated organization.
// GET /api/v1/carriers/{carrier}/contract-rates/one
// GET /api/v1/carriers/one/contract-rates
func (h *CarrierHandler) HandleListSavedOneContractRates(w http.ResponseWriter, r *http.Request) {
	userCtx, ok := middleware.GetUserContext(r.Context())
	if !ok || userCtx.OrgID <= 0 {
		utils.Error(w, http.StatusUnauthorized, "Unauthorized", "AUTH_REQUIRED")
		return
	}

	q := r.URL.Query()
	limit := 20
	if lStr := q.Get("limit"); lStr != "" {
		if l, err := strconv.Atoi(lStr); err == nil && l > 0 {
			limit = l
		}
	}
	offset := 0
	if oStr := q.Get("offset"); oStr != "" {
		if o, err := strconv.Atoi(oStr); err == nil && o >= 0 {
			offset = o
		}
	}

	contractNumber := strings.TrimSpace(q.Get("contractNumber"))
	if contractNumber == "" {
		contractNumber = strings.TrimSpace(q.Get("contract_number"))
	}
	por := strings.TrimSpace(q.Get("placeOfReceipt"))
	if por == "" {
		por = strings.TrimSpace(q.Get("place_of_receipt"))
	}
	del := strings.TrimSpace(q.Get("placeOfDelivery"))
	if del == "" {
		del = strings.TrimSpace(q.Get("place_of_delivery"))
	}
	inquiryID := strings.TrimSpace(q.Get("inquiryId"))
	if inquiryID == "" {
		inquiryID = strings.TrimSpace(q.Get("inquiry_id"))
	}
	activeOnly := q.Get("activeOnly") == "true" || q.Get("active_only") == "true"

	filter := domain.OneContractRateFilter{
		ContractNumber:  contractNumber,
		PlaceOfReceipt:  por,
		PlaceOfDelivery: del,
		InquiryID:       inquiryID,
		ActiveOnly:      activeOnly,
		Limit:           limit,
		Offset:          offset,
	}

	records, total, err := h.svc.ListOneContractRates(r.Context(), userCtx.OrgID, filter)
	if err != nil {
		utils.Error(w, http.StatusInternalServerError, err.Error(), "LIST_ONE_RATES_FAILED")
		return
	}

	utils.Success(w, http.StatusOK, "ONE contract rate records retrieved successfully", map[string]interface{}{
		"items":  records,
		"total":  total,
		"limit":  limit,
		"offset": offset,
	})
}

// HandleGetSavedOneContractRateByID retrieves details and accessorial charges for a saved ONE contract rate record.
// GET /api/v1/carriers/{carrier}/contract-rates/one/{rateId}
// GET /api/v1/carriers/one/contract-rates/{rateId}
func (h *CarrierHandler) HandleGetSavedOneContractRateByID(w http.ResponseWriter, r *http.Request) {
	userCtx, ok := middleware.GetUserContext(r.Context())
	if !ok || userCtx.OrgID <= 0 {
		utils.Error(w, http.StatusUnauthorized, "Unauthorized", "AUTH_REQUIRED")
		return
	}

	idStr := chi.URLParam(r, "rateId")
	if idStr == "" {
		idStr = chi.URLParam(r, "id")
	}
	id, err := strconv.ParseInt(idStr, 10, 64)
	if err != nil {
		utils.Error(w, http.StatusBadRequest, "Invalid ONE rate ID", "INVALID_ID")
		return
	}

	record, err := h.svc.GetOneContractRateByID(r.Context(), userCtx.OrgID, id)
	if err != nil {
		if errors.Is(err, service.ErrContractRateOfferNotFound) {
			utils.Error(w, http.StatusNotFound, "ONE contract rate record not found", "NOT_FOUND")
			return
		}
		utils.Error(w, http.StatusInternalServerError, err.Error(), "GET_ONE_RATE_FAILED")
		return
	}

	utils.Success(w, http.StatusOK, "ONE contract rate details retrieved successfully", record)
}

// HandleGetSavedOneContractRatesByInquiry retrieves all rate records associated with an inquiry batch ID.
// GET /api/v1/carriers/{carrier}/contract-rates/one/inquiry/{inquiryId}
// GET /api/v1/carriers/one/contract-rates/inquiry/{inquiryId}
func (h *CarrierHandler) HandleGetSavedOneContractRatesByInquiry(w http.ResponseWriter, r *http.Request) {
	userCtx, ok := middleware.GetUserContext(r.Context())
	if !ok || userCtx.OrgID <= 0 {
		utils.Error(w, http.StatusUnauthorized, "Unauthorized", "AUTH_REQUIRED")
		return
	}

	inquiryID := strings.TrimSpace(chi.URLParam(r, "inquiryId"))
	if inquiryID == "" {
		utils.Error(w, http.StatusBadRequest, "inquiryId parameter is required", "INVALID_REQUEST")
		return
	}

	records, err := h.svc.GetOneContractRatesByInquiry(r.Context(), userCtx.OrgID, inquiryID)
	if err != nil {
		utils.Error(w, http.StatusInternalServerError, err.Error(), "GET_INQUIRY_FAILED")
		return
	}

	utils.Success(w, http.StatusOK, "ONE contract rate records for inquiry retrieved successfully", records)
}

// =============================================================================
// Carrier Referential Master Data Handlers (Task 3)
// =============================================================================

// HandleListEquipmentActivityCodes lists equipment activity codes with DCSA & EDI mappings.
// GET /api/v1/carriers/{carrier}/referential/equipment-activities
func (h *CarrierHandler) HandleListEquipmentActivityCodes(w http.ResponseWriter, r *http.Request) {
	userCtx, ok := middleware.GetUserContext(r.Context())
	if !ok || userCtx.OrgID <= 0 {
		utils.Error(w, http.StatusUnauthorized, "Unauthorized", "AUTH_REQUIRED")
		return
	}

	carrier := chi.URLParam(r, "carrier")
	q := r.URL.Query()

	limit := 50
	if lStr := q.Get("limit"); lStr != "" {
		if l, err := strconv.Atoi(lStr); err == nil && l > 0 {
			limit = l
		}
	}
	offset := 0
	if oStr := q.Get("offset"); oStr != "" {
		if o, err := strconv.Atoi(oStr); err == nil && o >= 0 {
			offset = o
		}
	}

	searchTerm := strings.TrimSpace(q.Get("search"))
	if searchTerm == "" {
		searchTerm = strings.TrimSpace(q.Get("q"))
	}

	filter := domain.ActivitySearchFilter{
		Search:          searchTerm,
		EventType:       strings.TrimSpace(q.Get("eventType")),
		EquipmentStatus: strings.TrimSpace(q.Get("equipmentStatus")),
		Limit:           limit,
		Offset:          offset,
	}

	activities, total, err := h.svc.ListEquipmentActivities(r.Context(), userCtx.OrgID, carrier, filter)
	if err != nil {
		utils.Error(w, http.StatusInternalServerError, err.Error(), "LIST_ACTIVITIES_FAILED")
		return
	}

	utils.Success(w, http.StatusOK, "Equipment activity codes retrieved successfully", map[string]interface{}{
		"items":  activities,
		"total":  total,
		"limit":  limit,
		"offset": offset,
	})
}

// HandleSyncEquipmentActivityCodes triggers administrative synchronization of equipment activity codes.
// POST /api/v1/carriers/{carrier}/referential/equipment-activities/sync
func (h *CarrierHandler) HandleSyncEquipmentActivityCodes(w http.ResponseWriter, r *http.Request) {
	userCtx, ok := middleware.GetUserContext(r.Context())
	if !ok || userCtx.OrgID <= 0 {
		utils.Error(w, http.StatusUnauthorized, "Unauthorized", "AUTH_REQUIRED")
		return
	}

	// RBAC check: sync requires ADMIN or CARRIER_MANAGER
	role := strings.ToUpper(strings.TrimSpace(userCtx.Role))
	if role != "ADMIN" && role != "SUPER_ADMIN" && role != "CARRIER_MANAGER" && role != "OWNER" {
		utils.Error(w, http.StatusForbidden, "Only administrators and carrier managers can trigger referential data synchronization", "FORBIDDEN")
		return
	}

	carrier := chi.URLParam(r, "carrier")
	resp, err := h.svc.SyncEquipmentActivities(r.Context(), userCtx.OrgID, carrier)
	if err != nil {
		utils.Error(w, http.StatusBadGateway, err.Error(), "SYNC_ACTIVITIES_FAILED")
		return
	}

	utils.Success(w, http.StatusOK, "Equipment activity codes synchronized successfully", resp)
}

// HandleSearchVessels searches vessels in local cache with optional live carrier lookup fallback.
// GET /api/v1/carriers/{carrier}/referential/vessels
func (h *CarrierHandler) HandleSearchVessels(w http.ResponseWriter, r *http.Request) {
	userCtx, ok := middleware.GetUserContext(r.Context())
	if !ok || userCtx.OrgID <= 0 {
		utils.Error(w, http.StatusUnauthorized, "Unauthorized", "AUTH_REQUIRED")
		return
	}

	carrier := chi.URLParam(r, "carrier")
	q := r.URL.Query()

	limit := 50
	if lStr := q.Get("limit"); lStr != "" {
		if l, err := strconv.Atoi(lStr); err == nil && l > 0 {
			limit = l
		}
	}
	offset := 0
	if oStr := q.Get("offset"); oStr != "" {
		if o, err := strconv.Atoi(oStr); err == nil && o >= 0 {
			offset = o
		}
	}

	liveLookup := q.Get("live") == "true" || q.Get("liveLookup") == "true"

	searchTerm := strings.TrimSpace(q.Get("search"))
	if searchTerm == "" {
		searchTerm = strings.TrimSpace(q.Get("q"))
	}

	filter := domain.VesselSearchFilter{
		Search:          searchTerm,
		VesselName:      strings.TrimSpace(q.Get("vesselName")),
		VesselImoNumber: strings.TrimSpace(q.Get("vesselImoNumber")),
		VesselCallSign:  strings.TrimSpace(q.Get("vesselCallSign")),
		Status:          strings.TrimSpace(q.Get("status")),
		Limit:           limit,
		Offset:          offset,
	}

	vessels, total, err := h.svc.SearchVessels(r.Context(), userCtx.OrgID, carrier, filter, liveLookup)
	if err != nil {
		utils.Error(w, http.StatusInternalServerError, err.Error(), "SEARCH_VESSELS_FAILED")
		return
	}

	utils.Success(w, http.StatusOK, "Vessels retrieved successfully", map[string]interface{}{
		"items":  vessels,
		"total":  total,
		"limit":  limit,
		"offset": offset,
	})
}

// HandleGetVessel retrieves vessel details by IMO number, call sign, or name.
// GET /api/v1/carriers/{carrier}/referential/vessels/{vesselId}
func (h *CarrierHandler) HandleGetVessel(w http.ResponseWriter, r *http.Request) {
	userCtx, ok := middleware.GetUserContext(r.Context())
	if !ok || userCtx.OrgID <= 0 {
		utils.Error(w, http.StatusUnauthorized, "Unauthorized", "AUTH_REQUIRED")
		return
	}

	carrier := chi.URLParam(r, "carrier")
	vesselID := strings.TrimSpace(chi.URLParam(r, "vesselId"))
	if vesselID == "" {
		utils.Error(w, http.StatusBadRequest, "vesselId parameter is required", "INVALID_REQUEST")
		return
	}

	vessel, err := h.svc.GetVessel(r.Context(), userCtx.OrgID, carrier, vesselID)
	if err != nil {
		utils.Error(w, http.StatusNotFound, "Vessel not found", "NOT_FOUND")
		return
	}

	utils.Success(w, http.StatusOK, "Vessel retrieved successfully", vessel)
}

// HandleSearchUNLocationCodes searches UN/LOCODEs in local cache with optional live carrier lookup fallback.
// GET /api/v1/carriers/{carrier}/referential/unlocationcodes
func (h *CarrierHandler) HandleSearchUNLocationCodes(w http.ResponseWriter, r *http.Request) {
	userCtx, ok := middleware.GetUserContext(r.Context())
	if !ok || userCtx.OrgID <= 0 {
		utils.Error(w, http.StatusUnauthorized, "Unauthorized", "AUTH_REQUIRED")
		return
	}

	carrier := chi.URLParam(r, "carrier")
	q := r.URL.Query()

	limit := 50
	if lStr := q.Get("limit"); lStr != "" {
		if l, err := strconv.Atoi(lStr); err == nil && l > 0 {
			limit = l
		}
	}
	offset := 0
	if oStr := q.Get("offset"); oStr != "" {
		if o, err := strconv.Atoi(oStr); err == nil && o >= 0 {
			offset = o
		}
	}

	liveLookup := q.Get("live") == "true" || q.Get("liveLookup") == "true"

	searchTerm := strings.TrimSpace(q.Get("search"))
	if searchTerm == "" {
		searchTerm = strings.TrimSpace(q.Get("q"))
	}

	filter := domain.UNLocationFilter{
		Search:      searchTerm,
		CountryCode: strings.TrimSpace(q.Get("countryCode")),
		Status:      strings.TrimSpace(q.Get("status")),
		Limit:       limit,
		Offset:      offset,
	}

	locations, total, err := h.svc.SearchUNLocationCodes(r.Context(), userCtx.OrgID, carrier, filter, liveLookup)
	if err != nil {
		utils.Error(w, http.StatusInternalServerError, err.Error(), "SEARCH_UNLOCODE_FAILED")
		return
	}

	utils.Success(w, http.StatusOK, "UN Location codes retrieved successfully", map[string]interface{}{
		"items":  locations,
		"total":  total,
		"limit":  limit,
		"offset": offset,
	})
}

// HandleGetUNLocationCode retrieves UN/LOCODE reference details for a 5-character code.
// GET /api/v1/carriers/{carrier}/referential/unlocationcodes/{unLocode}
func (h *CarrierHandler) HandleGetUNLocationCode(w http.ResponseWriter, r *http.Request) {
	userCtx, ok := middleware.GetUserContext(r.Context())
	if !ok || userCtx.OrgID <= 0 {
		utils.Error(w, http.StatusUnauthorized, "Unauthorized", "AUTH_REQUIRED")
		return
	}

	carrier := chi.URLParam(r, "carrier")
	unLocode := strings.TrimSpace(chi.URLParam(r, "unLocode"))
	if unLocode == "" {
		utils.Error(w, http.StatusBadRequest, "unLocode parameter is required", "INVALID_REQUEST")
		return
	}

	location, err := h.svc.GetUNLocationCode(r.Context(), userCtx.OrgID, carrier, unLocode)
	if err != nil {
		utils.Error(w, http.StatusNotFound, "UN Location code not found", "NOT_FOUND")
		return
	}

	utils.Success(w, http.StatusOK, "UN Location code retrieved successfully", location)
}

// HandleSearchHarmonizedSystemCodes searches Harmonized System commodity codes.
// GET /api/v1/carriers/{carrier}/referential/hs-codes
func (h *CarrierHandler) HandleSearchHarmonizedSystemCodes(w http.ResponseWriter, r *http.Request) {
	userCtx, ok := middleware.GetUserContext(r.Context())
	if !ok || userCtx.OrgID <= 0 {
		utils.Error(w, http.StatusUnauthorized, "Unauthorized", "AUTH_REQUIRED")
		return
	}

	carrier := chi.URLParam(r, "carrier")
	q := r.URL.Query()

	limit := 50
	if lStr := q.Get("limit"); lStr != "" {
		if l, err := strconv.Atoi(lStr); err == nil && l > 0 {
			limit = l
		}
	}
	offset := 0
	if oStr := q.Get("offset"); oStr != "" {
		if o, err := strconv.Atoi(oStr); err == nil && o >= 0 {
			offset = o
		}
	}

	liveLookup := q.Get("live") == "true" || q.Get("liveLookup") == "true"

	searchTerm := strings.TrimSpace(q.Get("search"))
	if searchTerm == "" {
		searchTerm = strings.TrimSpace(q.Get("q"))
	}

	filter := domain.HSCodeFilter{
		Search: searchTerm,
		Prefix: strings.TrimSpace(q.Get("prefix")),
		Status: strings.TrimSpace(q.Get("status")),
		Limit:  limit,
		Offset: offset,
	}

	hsCodes, total, err := h.svc.SearchHarmonizedSystemCodes(r.Context(), userCtx.OrgID, carrier, filter, liveLookup)
	if err != nil {
		utils.Error(w, http.StatusInternalServerError, err.Error(), "SEARCH_HSCODE_FAILED")
		return
	}

	utils.Success(w, http.StatusOK, "Harmonized System codes retrieved successfully", map[string]interface{}{
		"items":  hsCodes,
		"total":  total,
		"limit":  limit,
		"offset": offset,
	})
}

// HandleGetHarmonizedSystemCode retrieves HS commodity details for a 6-digit code.
// GET /api/v1/carriers/{carrier}/referential/hs-codes/{hsCode}
func (h *CarrierHandler) HandleGetHarmonizedSystemCode(w http.ResponseWriter, r *http.Request) {
	userCtx, ok := middleware.GetUserContext(r.Context())
	if !ok || userCtx.OrgID <= 0 {
		utils.Error(w, http.StatusUnauthorized, "Unauthorized", "AUTH_REQUIRED")
		return
	}

	carrier := chi.URLParam(r, "carrier")
	hsCode := strings.TrimSpace(chi.URLParam(r, "hsCode"))
	if hsCode == "" {
		utils.Error(w, http.StatusBadRequest, "hsCode parameter is required", "INVALID_REQUEST")
		return
	}

	codeRecord, err := h.svc.GetHarmonizedSystemCode(r.Context(), userCtx.OrgID, carrier, hsCode)
	if err != nil {
		utils.Error(w, http.StatusNotFound, "Harmonized System code not found", "NOT_FOUND")
		return
	}

	utils.Success(w, http.StatusOK, "Harmonized System code retrieved successfully", codeRecord)
}

// HandleGetReferentialSyncStatus returns synchronization timestamps and health per dataset.
// GET /api/v1/carriers/{carrier}/referential/sync-status
func (h *CarrierHandler) HandleGetReferentialSyncStatus(w http.ResponseWriter, r *http.Request) {
	userCtx, ok := middleware.GetUserContext(r.Context())
	if !ok || userCtx.OrgID <= 0 {
		utils.Error(w, http.StatusUnauthorized, "Unauthorized", "AUTH_REQUIRED")
		return
	}

	carrier := chi.URLParam(r, "carrier")
	statusList, err := h.svc.GetReferentialSyncStatus(r.Context(), userCtx.OrgID, carrier)
	if err != nil {
		utils.Error(w, http.StatusInternalServerError, err.Error(), "GET_SYNC_STATUS_FAILED")
		return
	}

	utils.Success(w, http.StatusOK, "Referential sync status retrieved successfully", map[string]interface{}{
		"carrier": carrier,
		"sync":    statusList,
	})
}

// HandleGetCarrierConsumption returns API consumption metrics for a specific shipping line.
// GET /api/v1/carriers/{carrier}/consumption
func (h *CarrierHandler) HandleGetCarrierConsumption(w http.ResponseWriter, r *http.Request) {
	userCtx, ok := middleware.GetUserContext(r.Context())
	if !ok || userCtx.OrgID <= 0 {
		utils.Error(w, http.StatusUnauthorized, "Unauthorized", "AUTH_REQUIRED")
		return
	}

	// RBAC check: internal SuperPortal administrators only
	role := strings.ToUpper(strings.TrimSpace(userCtx.Role))
	if role != "ADMIN" && role != "SUPER_ADMIN" && role != "CARRIER_MANAGER" && role != "OWNER" {
		utils.Error(w, http.StatusForbidden, "Only administrators and carrier managers can access carrier API consumption data", "FORBIDDEN")
		return
	}

	carrier := chi.URLParam(r, "carrier")
	q := r.URL.Query()

	filter := domain.ConsumptionFilter{
		Carrier:   carrier,
		Period:    domain.ConsumptionPeriod(strings.ToUpper(strings.TrimSpace(q.Get("period")))),
		StartDate: strings.TrimSpace(q.Get("start_date")),
		EndDate:   strings.TrimSpace(q.Get("end_date")),
		Source:    domain.ParseReportingSource(q.Get("source")),
	}

	report, err := h.svc.GetCarrierConsumption(r.Context(), userCtx.OrgID, carrier, filter)
	if err != nil {
		var intErr *domain.IntegrationError
		if errors.As(err, &intErr) {
			utils.Error(w, intErr.HTTPStatus, intErr.UserMessage, intErr.ErrorCode)
			return
		}
		utils.Error(w, http.StatusInternalServerError, err.Error(), "GET_CONSUMPTION_FAILED")
		return
	}

	utils.Success(w, http.StatusOK, "Carrier API consumption retrieved successfully", report)
}

// HandleGetConsumptionOverview returns consolidated consumption metrics across all active carrier integrations.
// GET /api/v1/carriers/consumption/overview
func (h *CarrierHandler) HandleGetConsumptionOverview(w http.ResponseWriter, r *http.Request) {
	userCtx, ok := middleware.GetUserContext(r.Context())
	if !ok || userCtx.OrgID <= 0 {
		utils.Error(w, http.StatusUnauthorized, "Unauthorized", "AUTH_REQUIRED")
		return
	}

	// RBAC check: internal SuperPortal administrators only
	role := strings.ToUpper(strings.TrimSpace(userCtx.Role))
	if role != "ADMIN" && role != "SUPER_ADMIN" && role != "CARRIER_MANAGER" && role != "OWNER" {
		utils.Error(w, http.StatusForbidden, "Only administrators and carrier managers can access carrier API consumption data", "FORBIDDEN")
		return
	}

	q := r.URL.Query()
	filter := domain.ConsumptionFilter{
		Period:    domain.ConsumptionPeriod(strings.ToUpper(strings.TrimSpace(q.Get("period")))),
		StartDate: strings.TrimSpace(q.Get("start_date")),
		EndDate:   strings.TrimSpace(q.Get("end_date")),
		Source:    domain.ParseReportingSource(q.Get("source")),
	}

	overview, err := h.svc.GetConsumptionOverview(r.Context(), userCtx.OrgID, filter)
	if err != nil {
		var intErr *domain.IntegrationError
		if errors.As(err, &intErr) {
			utils.Error(w, intErr.HTTPStatus, intErr.UserMessage, intErr.ErrorCode)
			return
		}
		utils.Error(w, http.StatusInternalServerError, err.Error(), "GET_CONSUMPTION_OVERVIEW_FAILED")
		return
	}

	utils.Success(w, http.StatusOK, "Carrier API consumption overview retrieved successfully", overview)
}

// HandleGetConsumptionAPIBreakdown returns per-API endpoint consumption metrics.
// GET /api/v1/carriers/consumption/apis
// GET /api/v1/carriers/{carrier}/consumption/apis
func (h *CarrierHandler) HandleGetConsumptionAPIBreakdown(w http.ResponseWriter, r *http.Request) {
	userCtx, ok := middleware.GetUserContext(r.Context())
	if !ok || userCtx.OrgID <= 0 {
		utils.Error(w, http.StatusUnauthorized, "Unauthorized", "AUTH_REQUIRED")
		return
	}

	// RBAC check: internal SuperPortal administrators only
	role := strings.ToUpper(strings.TrimSpace(userCtx.Role))
	if role != "ADMIN" && role != "SUPER_ADMIN" && role != "CARRIER_MANAGER" && role != "OWNER" {
		utils.Error(w, http.StatusForbidden, "Only administrators and carrier managers can access carrier API consumption data", "FORBIDDEN")
		return
	}

	carrier := chi.URLParam(r, "carrier")
	q := r.URL.Query()
	filter := domain.ConsumptionFilter{
		Carrier:     carrier,
		Period:      domain.ConsumptionPeriod(strings.ToUpper(strings.TrimSpace(q.Get("period")))),
		StartDate:   strings.TrimSpace(q.Get("start_date")),
		EndDate:     strings.TrimSpace(q.Get("end_date")),
		Source:      domain.ParseReportingSource(q.Get("source")),
		APIName:     strings.TrimSpace(q.Get("api_name")),
		Environment: domain.Environment(strings.TrimSpace(q.Get("environment"))),
	}

	breakdown, err := h.svc.GetConsumptionAPIBreakdown(r.Context(), userCtx.OrgID, filter)
	if err != nil {
		var intErr *domain.IntegrationError
		if errors.As(err, &intErr) {
			utils.Error(w, intErr.HTTPStatus, intErr.UserMessage, intErr.ErrorCode)
			return
		}
		utils.Error(w, http.StatusInternalServerError, err.Error(), "GET_CONSUMPTION_APIS_FAILED")
		return
	}

	utils.Success(w, http.StatusOK, "Carrier API consumption breakdown retrieved successfully", breakdown)
}

// HandleGetConsumptionSyncStatus returns synchronization status and metadata.
// GET /api/v1/carriers/consumption/sync-status
// GET /api/v1/carriers/{carrier}/consumption/sync-status
func (h *CarrierHandler) HandleGetConsumptionSyncStatus(w http.ResponseWriter, r *http.Request) {
	userCtx, ok := middleware.GetUserContext(r.Context())
	if !ok || userCtx.OrgID <= 0 {
		utils.Error(w, http.StatusUnauthorized, "Unauthorized", "AUTH_REQUIRED")
		return
	}

	// RBAC check: internal SuperPortal administrators only
	role := strings.ToUpper(strings.TrimSpace(userCtx.Role))
	if role != "ADMIN" && role != "SUPER_ADMIN" && role != "CARRIER_MANAGER" && role != "OWNER" {
		utils.Error(w, http.StatusForbidden, "Only administrators and carrier managers can access carrier API consumption data", "FORBIDDEN")
		return
	}

	carrier := chi.URLParam(r, "carrier")
	status, err := h.svc.GetConsumptionSyncStatus(r.Context(), userCtx.OrgID, carrier)
	if err != nil {
		var intErr *domain.IntegrationError
		if errors.As(err, &intErr) {
			utils.Error(w, intErr.HTTPStatus, intErr.UserMessage, intErr.ErrorCode)
			return
		}
		utils.Error(w, http.StatusInternalServerError, err.Error(), "GET_CONSUMPTION_SYNC_STATUS_FAILED")
		return
	}

	utils.Success(w, http.StatusOK, "Carrier consumption sync status retrieved successfully", status)
}

// HandleSyncCarrierConsumption triggers an on-demand synchronization of carrier consumption metrics.
// POST /api/v1/carriers/{carrier}/consumption/sync
func (h *CarrierHandler) HandleSyncCarrierConsumption(w http.ResponseWriter, r *http.Request) {
	userCtx, ok := middleware.GetUserContext(r.Context())
	if !ok || userCtx.OrgID <= 0 {
		utils.Error(w, http.StatusUnauthorized, "Unauthorized", "AUTH_REQUIRED")
		return
	}

	// RBAC check: internal SuperPortal administrators only
	role := strings.ToUpper(strings.TrimSpace(userCtx.Role))
	if role != "ADMIN" && role != "SUPER_ADMIN" && role != "CARRIER_MANAGER" && role != "OWNER" {
		utils.Error(w, http.StatusForbidden, "Only administrators and carrier managers can trigger consumption synchronization", "FORBIDDEN")
		return
	}

	carrier := chi.URLParam(r, "carrier")
	if carrier == "" {
		utils.Error(w, http.StatusBadRequest, "Carrier parameter is required", "INVALID_REQUEST")
		return
	}

	q := r.URL.Query()
	filter := domain.ConsumptionFilter{
		Carrier:     carrier,
		Period:      domain.ConsumptionPeriod(strings.ToUpper(strings.TrimSpace(q.Get("period")))),
		StartDate:   strings.TrimSpace(q.Get("start_date")),
		EndDate:     strings.TrimSpace(q.Get("end_date")),
		Source:      domain.ParseReportingSource(q.Get("source")),
		BypassCache: true,
	}

	// Also allow JSON body if provided
	if r.Body != nil {
		var reqBody struct {
			Period    string `json:"period"`
			StartDate string `json:"start_date"`
			EndDate   string `json:"end_date"`
		}
		if err := json.NewDecoder(r.Body).Decode(&reqBody); err == nil {
			if reqBody.Period != "" {
				filter.Period = domain.ConsumptionPeriod(strings.ToUpper(strings.TrimSpace(reqBody.Period)))
			}
			if reqBody.StartDate != "" {
				filter.StartDate = strings.TrimSpace(reqBody.StartDate)
			}
			if reqBody.EndDate != "" {
				filter.EndDate = strings.TrimSpace(reqBody.EndDate)
			}
		}
	}

	syncResp, err := h.svc.SyncCarrierConsumption(r.Context(), userCtx.OrgID, carrier, filter)
	if err != nil {
		var intErr *domain.IntegrationError
		if errors.As(err, &intErr) {
			utils.Error(w, intErr.HTTPStatus, intErr.UserMessage, intErr.ErrorCode)
			return
		}
		utils.Error(w, http.StatusBadGateway, err.Error(), "SYNC_CONSUMPTION_FAILED")
		return
	}

	utils.Success(w, http.StatusOK, "Carrier consumption synchronized successfully", syncResp)
}
