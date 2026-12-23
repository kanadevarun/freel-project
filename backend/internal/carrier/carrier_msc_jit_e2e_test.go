package carrier_test

import (
	"bytes"
	"context"
	"encoding/json"
	"fmt"
	"net/http"
	"net/http/httptest"
	"sync"
	"sync/atomic"
	"testing"
	"time"

	"github.com/freel/backend/internal/carrier/adapters"
	"github.com/freel/backend/internal/carrier/domain"
	carrierRepo "github.com/freel/backend/internal/carrier/repository"
	carrierService "github.com/freel/backend/internal/carrier/service"
	carrierTransport "github.com/freel/backend/internal/carrier/transport"
	"github.com/freel/backend/internal/common/crypto"
	"github.com/freel/backend/internal/middleware"
	"github.com/go-chi/chi/v5"
	"github.com/stretchr/testify/assert"
	"github.com/stretchr/testify/require"
)

// ─────────────────────────────────────────────────────────────────────────────
// TASK 5: In-Memory Carrier Repository for E2E, Security & Concurrency Testing
// Implements carrierRepo.CarrierRepository with full thread-safe isolation,
// encrypted credential persistence, and real 10-minute duplicate window checks.
// ─────────────────────────────────────────────────────────────────────────────

type inMemoryCarrierRepo struct {
	carrierRepo.CarrierRepository
	mu           sync.RWMutex
	providers    map[string]domain.CarrierProvider
	integrations map[int64]domain.CarrierIntegration // id -> integration
	idCounter    int64

	submissions map[int64]domain.JitTimestampSubmissionRecord // id -> record
	subCounter  int64
	auditLogs   []map[string]interface{}
}

func newInMemoryCarrierRepo() *inMemoryCarrierRepo {
	repo := &inMemoryCarrierRepo{
		providers:    make(map[string]domain.CarrierProvider),
		integrations: make(map[int64]domain.CarrierIntegration),
		submissions:  make(map[int64]domain.JitTimestampSubmissionRecord),
	}

	// Seed default providers
	repo.providers["MSC"] = domain.CarrierProvider{
		ID:        1,
		Code:      "MSC",
		Name:      "MSC Mediterranean Shipping Company",
		SCAC:      "MSCU",
		IsActive:  true,
		CreatedAt: time.Now(),
		UpdatedAt: time.Now(),
	}
	repo.providers["MAERSK"] = domain.CarrierProvider{
		ID:        2,
		Code:      "MAERSK",
		Name:      "Maersk Line",
		SCAC:      "MAEU",
		IsActive:  true,
		CreatedAt: time.Now(),
		UpdatedAt: time.Now(),
	}
	repo.providers["HAPAG"] = domain.CarrierProvider{
		ID:        3,
		Code:      "HAPAG",
		Name:      "Hapag-Lloyd",
		SCAC:      "HLCU",
		IsActive:  true,
		CreatedAt: time.Now(),
		UpdatedAt: time.Now(),
	}
	return repo
}

func (r *inMemoryCarrierRepo) ListProviders(ctx context.Context) ([]domain.CarrierProvider, error) {
	r.mu.RLock()
	defer r.mu.RUnlock()
	res := make([]domain.CarrierProvider, 0, len(r.providers))
	for _, p := range r.providers {
		res = append(res, p)
	}
	return res, nil
}

func (r *inMemoryCarrierRepo) GetProviderByCode(ctx context.Context, code string) (*domain.CarrierProvider, error) {
	r.mu.RLock()
	defer r.mu.RUnlock()
	for _, p := range r.providers {
		if p.Code == code {
			cp := p
			return &cp, nil
		}
	}
	return nil, carrierRepo.ErrNotFound
}

func (r *inMemoryCarrierRepo) GetProviderBySCAC(ctx context.Context, scac string) (*domain.CarrierProvider, error) {
	r.mu.RLock()
	defer r.mu.RUnlock()
	for _, p := range r.providers {
		if p.SCAC == scac {
			cp := p
			return &cp, nil
		}
	}
	return nil, carrierRepo.ErrNotFound
}

func (r *inMemoryCarrierRepo) ListIntegrations(ctx context.Context, orgID int64) ([]domain.CarrierIntegration, error) {
	r.mu.RLock()
	defer r.mu.RUnlock()
	var res []domain.CarrierIntegration
	for _, ci := range r.integrations {
		if ci.OrgID == orgID {
			res = append(res, ci)
		}
	}
	return res, nil
}

func (r *inMemoryCarrierRepo) GetIntegrationByID(ctx context.Context, orgID int64, id int64) (*domain.CarrierIntegration, error) {
	r.mu.RLock()
	defer r.mu.RUnlock()
	ci, ok := r.integrations[id]
	if !ok || ci.OrgID != orgID {
		return nil, carrierRepo.ErrNotFound
	}
	cp := ci
	return &cp, nil
}

func (r *inMemoryCarrierRepo) GetIntegrationBySCAC(ctx context.Context, orgID int64, scac string, env domain.Environment) (*domain.CarrierIntegration, error) {
	r.mu.RLock()
	defer r.mu.RUnlock()
	for _, ci := range r.integrations {
		if ci.OrgID == orgID && ci.CarrierSCAC == scac && ci.Environment == env {
			cp := ci
			return &cp, nil
		}
	}
	return nil, carrierRepo.ErrNotFound
}

func (r *inMemoryCarrierRepo) CreateIntegration(ctx context.Context, ci *domain.CarrierIntegration) error {
	r.mu.Lock()
	defer r.mu.Unlock()
	r.idCounter++
	ci.ID = r.idCounter
	ci.CreatedAt = time.Now()
	ci.UpdatedAt = time.Now()
	r.integrations[ci.ID] = *ci
	return nil
}

func (r *inMemoryCarrierRepo) UpdateIntegration(ctx context.Context, ci *domain.CarrierIntegration) error {
	r.mu.Lock()
	defer r.mu.Unlock()
	existing, ok := r.integrations[ci.ID]
	if !ok || existing.OrgID != ci.OrgID {
		return carrierRepo.ErrNotFound
	}
	ci.UpdatedAt = time.Now()
	r.integrations[ci.ID] = *ci
	return nil
}

func (r *inMemoryCarrierRepo) DeleteIntegration(ctx context.Context, orgID int64, id int64) error {
	r.mu.Lock()
	defer r.mu.Unlock()
	existing, ok := r.integrations[id]
	if !ok || existing.OrgID != orgID {
		return carrierRepo.ErrNotFound
	}
	delete(r.integrations, id)
	return nil
}

func (r *inMemoryCarrierRepo) UpdateStatus(ctx context.Context, orgID int64, id int64, status domain.ConnectionStatus, lastError *string) error {
	r.mu.Lock()
	defer r.mu.Unlock()
	ci, ok := r.integrations[id]
	if !ok || ci.OrgID != orgID {
		return carrierRepo.ErrNotFound
	}
	ci.ConnectionStatus = status
	ci.LastError = lastError
	ci.UpdatedAt = time.Now()
	r.integrations[id] = ci
	return nil
}

func (r *inMemoryCarrierRepo) UpdateSyncMetadata(ctx context.Context, orgID int64, id int64, syncStatus string, success bool, lastErr *string) error {
	r.mu.Lock()
	defer r.mu.Unlock()
	ci, ok := r.integrations[id]
	if !ok || ci.OrgID != orgID {
		return carrierRepo.ErrNotFound
	}
	now := time.Now()
	ci.LastSyncedAt = &now
	ci.SyncStatus = &syncStatus
	ci.LastError = lastErr
	r.integrations[id] = ci
	return nil
}

func (r *inMemoryCarrierRepo) RecordAuditLog(ctx context.Context, orgID int64, userID *int64, action string, resourceID int64, details map[string]interface{}) error {
	r.mu.Lock()
	defer r.mu.Unlock()
	r.auditLogs = append(r.auditLogs, map[string]interface{}{
		"org_id":      orgID,
		"user_id":     userID,
		"action":      action,
		"resource_id": resourceID,
		"details":     details,
		"created_at":  time.Now(),
	})
	return nil
}

// JIT Timestamp Submissions Implementation
func (r *inMemoryCarrierRepo) CreateJitSubmission(ctx context.Context, sub *domain.JitTimestampSubmissionRecord) error {
	r.mu.Lock()
	defer r.mu.Unlock()
	r.subCounter++
	sub.ID = r.subCounter
	sub.CreatedAt = time.Now()
	sub.UpdatedAt = time.Now()
	r.submissions[sub.ID] = *sub
	return nil
}

func (r *inMemoryCarrierRepo) GetJitSubmissionByFingerprint(ctx context.Context, orgID int64, fingerprint string, since time.Time) (*domain.JitTimestampSubmissionRecord, error) {
	r.mu.RLock()
	defer r.mu.RUnlock()
	var latest *domain.JitTimestampSubmissionRecord
	for _, sub := range r.submissions {
		if sub.OrgID == orgID && sub.IdempotencyFingerprint == fingerprint && sub.CreatedAt.After(since) {
			if latest == nil || sub.CreatedAt.After(latest.CreatedAt) {
				cp := sub
				latest = &cp
			}
		}
	}
	if latest == nil {
		return nil, carrierRepo.ErrNotFound
	}
	return latest, nil
}

func (r *inMemoryCarrierRepo) GetJitSubmissionByID(ctx context.Context, orgID int64, id int64) (*domain.JitTimestampSubmissionRecord, error) {
	r.mu.RLock()
	defer r.mu.RUnlock()
	sub, ok := r.submissions[id]
	if !ok || sub.OrgID != orgID {
		return nil, carrierRepo.ErrNotFound
	}
	cp := sub
	return &cp, nil
}

func (r *inMemoryCarrierRepo) ListJitSubmissions(ctx context.Context, orgID int64, limit, offset int) ([]domain.JitTimestampSubmissionRecord, int, error) {
	r.mu.RLock()
	defer r.mu.RUnlock()
	var matching []domain.JitTimestampSubmissionRecord
	for _, sub := range r.submissions {
		if sub.OrgID == orgID {
			matching = append(matching, sub)
		}
	}
	total := len(matching)
	if offset >= total {
		return []domain.JitTimestampSubmissionRecord{}, total, nil
	}
	end := offset + limit
	if end > total {
		end = total
	}
	return matching[offset:end], total, nil
}

func (r *inMemoryCarrierRepo) UpdateJitSubmissionStatus(ctx context.Context, orgID int64, id int64, status string, providerStatusCode *int, responseJSON []byte, errMsg *string) error {
	r.mu.Lock()
	defer r.mu.Unlock()
	sub, ok := r.submissions[id]
	if !ok || sub.OrgID != orgID {
		return carrierRepo.ErrNotFound
	}
	sub.Status = status
	sub.ProviderStatusCode = providerStatusCode
	if len(responseJSON) > 0 {
		respStr := string(responseJSON)
		sub.ResponseJSON = &respStr
	}
	sub.ErrorMessage = errMsg
	sub.UpdatedAt = time.Now()
	r.submissions[id] = sub
	return nil
}

// Stubs for sync and webhook methods to fulfill CarrierRepository interface
func (r *inMemoryCarrierRepo) CreateSyncJob(ctx context.Context, job *domain.IntegrationSyncJob) error {
	return nil
}
func (r *inMemoryCarrierRepo) UpdateSyncJob(ctx context.Context, job *domain.IntegrationSyncJob) error {
	return nil
}
func (r *inMemoryCarrierRepo) GetSyncJobByID(ctx context.Context, orgID int64, jobID int64) (*domain.IntegrationSyncJob, error) {
	return nil, carrierRepo.ErrNotFound
}
func (r *inMemoryCarrierRepo) GetRunningSyncJob(ctx context.Context, orgID int64, integrationID int64) (*domain.IntegrationSyncJob, error) {
	return nil, carrierRepo.ErrNotFound
}
func (r *inMemoryCarrierRepo) ListSyncJobs(ctx context.Context, orgID int64, filter domain.SyncHistoryFilter) ([]domain.IntegrationSyncJob, int, error) {
	return nil, 0, nil
}
func (r *inMemoryCarrierRepo) CreateWebhookEvent(ctx context.Context, evt *domain.CarrierWebhookEvent) error {
	return nil
}
func (r *inMemoryCarrierRepo) GetWebhookEventByFingerprint(ctx context.Context, orgID int64, fingerprint string) (*domain.CarrierWebhookEvent, error) {
	return nil, carrierRepo.ErrNotFound
}
func (r *inMemoryCarrierRepo) UpdateWebhookEventStatus(ctx context.Context, orgID int64, eventID int64, status domain.WebhookEventStatus, errMsg *string) error {
	return nil
}
func (r *inMemoryCarrierRepo) ListWebhookEvents(ctx context.Context, orgID int64, integrationID *int64, limit int) ([]domain.CarrierWebhookEvent, error) {
	return nil, nil
}
func (r *inMemoryCarrierRepo) SaveContractRateOffer(ctx context.Context, record *domain.MscContractRateRecord, charges []domain.MscContractRateChargeRecord) error {
	return nil
}
func (r *inMemoryCarrierRepo) GetContractRateOfferByID(ctx context.Context, orgID int64, id int64) (*domain.MscContractRateRecord, []domain.MscContractRateChargeRecord, error) {
	return nil, nil, carrierRepo.ErrNotFound
}
func (r *inMemoryCarrierRepo) GetContractRateOfferByReference(ctx context.Context, orgID int64, offerReference string, version *int) (*domain.MscContractRateRecord, []domain.MscContractRateChargeRecord, error) {
	return nil, nil, carrierRepo.ErrNotFound
}
func (r *inMemoryCarrierRepo) ListContractRateOffers(ctx context.Context, orgID int64, filter domain.ContractRateOfferFilter) ([]domain.MscContractRateRecord, int, error) {
	return nil, 0, nil
}
func (r *inMemoryCarrierRepo) ListContractRateOfferVersions(ctx context.Context, orgID int64, offerReference string) ([]domain.MscContractRateRecord, error) {
	return nil, nil
}
func (r *inMemoryCarrierRepo) UpsertEquipmentActivities(ctx context.Context, carrierCode string, activities []domain.EquipmentActivityCode) error {
	return nil
}
func (r *inMemoryCarrierRepo) ListEquipmentActivities(ctx context.Context, carrierCode string, filter domain.ActivitySearchFilter) ([]domain.ReferentialActivityRecord, int, error) {
	return nil, 0, nil
}
func (r *inMemoryCarrierRepo) GetEquipmentActivity(ctx context.Context, carrierCode string, activityCode string) (*domain.ReferentialActivityRecord, error) {
	return nil, carrierRepo.ErrNotFound
}
func (r *inMemoryCarrierRepo) UpsertVessels(ctx context.Context, carrierCode string, vessels []domain.Vessel) error {
	return nil
}
func (r *inMemoryCarrierRepo) ListVessels(ctx context.Context, carrierCode string, filter domain.VesselSearchFilter) ([]domain.ReferentialVesselRecord, int, error) {
	return nil, 0, nil
}
func (r *inMemoryCarrierRepo) GetVesselByIMO(ctx context.Context, carrierCode string, imoNumber string) (*domain.ReferentialVesselRecord, error) {
	return nil, carrierRepo.ErrNotFound
}
func (r *inMemoryCarrierRepo) GetVesselByName(ctx context.Context, carrierCode string, vesselName string) (*domain.ReferentialVesselRecord, error) {
	return nil, carrierRepo.ErrNotFound
}
func (r *inMemoryCarrierRepo) GetVesselByCallSign(ctx context.Context, carrierCode string, callSign string) (*domain.ReferentialVesselRecord, error) {
	return nil, carrierRepo.ErrNotFound
}
func (r *inMemoryCarrierRepo) UpsertUNLocationCodes(ctx context.Context, carrierCode string, unLocodes []domain.UNLocationCode) error {
	return nil
}
func (r *inMemoryCarrierRepo) ListUNLocationCodes(ctx context.Context, carrierCode string, filter domain.UNLocationFilter) ([]domain.ReferentialUNLocationRecord, int, error) {
	return nil, 0, nil
}
func (r *inMemoryCarrierRepo) GetUNLocationCode(ctx context.Context, carrierCode string, unLocode string) (*domain.ReferentialUNLocationRecord, error) {
	return nil, carrierRepo.ErrNotFound
}
func (r *inMemoryCarrierRepo) UpsertHarmonizedSystemCodes(ctx context.Context, carrierCode string, hsCodes []domain.HarmonizedSystemCode) error {
	return nil
}
func (r *inMemoryCarrierRepo) ListHarmonizedSystemCodes(ctx context.Context, carrierCode string, filter domain.HSCodeFilter) ([]domain.ReferentialHSCodeRecord, int, error) {
	return nil, 0, nil
}
func (r *inMemoryCarrierRepo) GetHarmonizedSystemCode(ctx context.Context, carrierCode string, hsCode string) (*domain.ReferentialHSCodeRecord, error) {
	return nil, carrierRepo.ErrNotFound
}
func (r *inMemoryCarrierRepo) GetReferentialSyncMetadata(ctx context.Context, carrierCode string, datasetType string) (*domain.ReferentialSyncMetadataRecord, error) {
	return nil, nil
}
func (r *inMemoryCarrierRepo) ListReferentialSyncMetadata(ctx context.Context, carrierCode string) ([]domain.ReferentialSyncMetadataRecord, error) {
	return nil, nil
}
func (r *inMemoryCarrierRepo) UpdateReferentialSyncMetadata(ctx context.Context, carrierCode string, datasetType string, status string, count int, err *string) error {
	return nil
}

func (r *inMemoryCarrierRepo) SaveConsumptionSnapshot(ctx context.Context, snapshot *domain.ConsumptionSnapshotRecord) error {
	return nil
}
func (r *inMemoryCarrierRepo) GetConsumptionSnapshot(ctx context.Context, orgID int64, carrierCode string, source domain.ReportingSource, period domain.ConsumptionPeriod, startDate, endDate *string) (*domain.ConsumptionSnapshotRecord, error) {
	return nil, carrierRepo.ErrNotFound
}
func (r *inMemoryCarrierRepo) ListConsumptionSnapshots(ctx context.Context, orgID int64, filter domain.ConsumptionFilter) ([]domain.ConsumptionSnapshotRecord, error) {
	return nil, nil
}
func (r *inMemoryCarrierRepo) ListEndpointMetrics(ctx context.Context, orgID int64, filter domain.ConsumptionFilter) ([]domain.APIEndpointMetricRecord, error) {
	return nil, nil
}
func (r *inMemoryCarrierRepo) UpdateConsumptionSyncMetadata(ctx context.Context, meta *domain.ConsumptionSyncMetadataRecord) error {
	return nil
}
func (r *inMemoryCarrierRepo) GetConsumptionSyncMetadata(ctx context.Context, orgID int64, carrierCode string, source domain.ReportingSource) (*domain.ConsumptionSyncMetadataRecord, error) {
	return nil, carrierRepo.ErrNotFound
}
func (r *inMemoryCarrierRepo) ListConsumptionSyncMetadata(ctx context.Context, orgID int64) ([]domain.ConsumptionSyncMetadataRecord, error) {
	return nil, nil
}

// ─────────────────────────────────────────────────────────────────────────────
// E2E Test Fixtures & Setup Helpers
// ─────────────────────────────────────────────────────────────────────────────

const testEncryptionKey = "Test_Carrier_Encryption_Key_32B!"

func setupJitE2E(t *testing.T, mscServerURL string, orgID int64) (*inMemoryCarrierRepo, carrierService.CarrierService, *chi.Mux) {
	repo := newInMemoryCarrierRepo()
	svc := carrierService.NewCarrierService(repo, testEncryptionKey)

	// Encrypt credentials for MSC
	creds := map[string]interface{}{
		"api_key":      "ocp-apim-test-key-xyz-777",
		"base_url":     mscServerURL,
		"route_family": "JIT_FIRST",
		"api_version":  "1",
	}
	credBytes, err := json.Marshal(creds)
	require.NoError(t, err)

	encCreds, err := crypto.Encrypt(string(credBytes), testEncryptionKey)
	require.NoError(t, err)

	cName := "MSC Mediterranean Shipping Company"
	capsJSON := `["JUST_IN_TIME","TRACKING","COMMERCIAL_SCHEDULES","OPERATIONAL_VESSEL_SCHEDULES"]`
	integration := &domain.CarrierIntegration{
		OrgID:                orgID,
		CarrierSCAC:          "MSCU",
		CarrierName:          &cName,
		Environment:          domain.EnvProduction,
		EncryptedCredentials: &encCreds,
		CapabilitiesJSON:     &capsJSON,
		Capabilities:         []domain.Capability{domain.CapJustInTime, domain.CapTracking, domain.CapCommercialSchedules, domain.CapOperationalVesselSchedules},
		ConnectionStatus:     domain.StatusConnected,
		IsEnabled:            true,
	}
	err = repo.CreateIntegration(context.Background(), integration)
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

	// Register official Task 3 internal API routes
	router.Route("/api/v1/carriers/{carrier}/jit", func(r chi.Router) {
		r.Get("/events", handler.HandleGetJitEventsByCarrier)
		r.Get("/ports/{unLocationCode}/latest", handler.HandleGetLatestJitEventsByPortByCarrier)
		r.Post("/timestamps", handler.HandleSubmitJitTimestampByCarrier)
		r.Get("/submissions", handler.HandleListJitSubmissions)
		r.Get("/submissions/{submissionId}", handler.HandleGetJitSubmission)
	})

	return repo, svc, router
}

// ─────────────────────────────────────────────────────────────────────────────
// 1. Full Flow E2E: GET /events with DCSA & MSC Extensions Deserialization
// ─────────────────────────────────────────────────────────────────────────────

func TestMSC_JIT_E2E_FullFlow_GetEvents(t *testing.T) {
	var receivedSubKey string
	var receivedPath string
	var receivedQuery string

	mscServer := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		receivedSubKey = r.Header.Get("Ocp-Apim-Subscription-Key")
		receivedPath = r.URL.Path
		receivedQuery = r.URL.RawQuery

		w.Header().Set("Content-Type", "application/json")
		w.Header().Set("Current-Page", "eyJvZmZzZXQiOjB9")
		w.Header().Set("Next-Page", "jit_next_cursor_token_page2")
		w.WriteHeader(http.StatusOK)

		_, _ = w.Write([]byte(`[
			{
				"eventId": "evt-dcsa-jit-001",
				"eventCreatedDateTime": "2026-11-03T07:15:00Z",
				"eventType": "OPERATIONS",
				"eventClassifierCode": "ACT",
				"eventDateTime": "2026-11-03T08:30:00+01:00",
				"operationsEventTypeCode": "ARRI",
				"publisherRole": "TERMINAL_OPERATOR",
				"publisher": { "publisherName": "Antwerp Noordzee PSA" },
				"eventLocation": {
					"UNLocationCode": "BEANR",
					"locationName": "Antwerp Noordzee",
					"facilitySMDGCode": "PSA913",
					"facilityTypeCode": "BRTH",
					"berthLocation": "Quay 913"
				},
				"transportCall": {
					"transportCallID": "tc-jit-991",
					"carrierServiceCode": "LION",
					"carrierExportVoyageNumber": "2411W",
					"vessel": {
						"vesselIMONumber": "9839272",
						"vesselName": "MSC ISABELLA",
						"vesselFlag": "PA",
						"vesselCallSign": "3FDA2"
					}
				},
				"extensionsMsc": {
					"ucId": 881203,
					"routing": {
						"previousPortCode": "NLRTM",
						"previousPortEtd": "2026-11-02T22:00:00Z",
						"nextPortCode": "FRLEH",
						"nextPortEta": "2026-11-05T06:00:00Z"
					},
					"move": {
						"moveDischargeFull": 1420,
						"moveDischargeEmpty": 120,
						"moveLoadFull": 1850,
						"moveLoadEmpty": 90,
						"moveRestowFull": 12,
						"moveRestowEmpty": 0
					},
					"terminal": {
						"terminalName": "Noordzee Terminal",
						"mscTerminalCode": "NZT913"
					},
					"operatedBy": {
						"vesselOperator": "MSC Mediterranean Shipping Company"
					},
					"pilotOnBoardTimeStamp": {
						"piloteOnBoard": "2026-11-03T06:45:00+01:00"
					},
					"callStatus": {
						"statusCode": "CONFIRMED",
						"description": "Berth Confirmed"
					},
					"vesselDraft": {
						"draftOnArrivalForward": 14.5,
						"draftOnArrivalAfter": 15.2,
						"airDraftAtArrivalInMeter": 48.0
					},
					"isFakeCall": false
				}
			}
		]`))
	}))
	defer mscServer.Close()

	orgID := int64(1001)
	_, _, router := setupJitE2E(t, mscServer.URL, orgID)

	req := httptest.NewRequest("GET", "/api/v1/carriers/msc/jit/events?vesselImoNumber=9839272&unLocationCode=BEANR&operationsEventTypeCode=ARRI&eventClassifierCode=ACT&limit=25", nil)
	rec := httptest.NewRecorder()

	router.ServeHTTP(rec, req)

	// Assert HTTP Status & upstream call
	assert.Equal(t, http.StatusOK, rec.Code)
	assert.Equal(t, "ocp-apim-test-key-xyz-777", receivedSubKey)
	assert.Equal(t, "/Jit/v1/events", receivedPath)
	assert.Contains(t, receivedQuery, "vesselImoNumber=9839272")
	assert.Contains(t, receivedQuery, "unLocationCode=BEANR")
	assert.Contains(t, receivedQuery, "operationsEventTypeCode=ARRI")
	assert.Contains(t, receivedQuery, "eventClassifierCode=ACT")

	// Assert response body & deserialization
	var envelope struct {
		Success bool                   `json:"success"`
		Message string                 `json:"message"`
		Data    domain.JitEventsResult `json:"data"`
	}
	err := json.Unmarshal(rec.Body.Bytes(), &envelope)
	require.NoError(t, err)
	result := envelope.Data
	require.Len(t, result.BerthEvents, 1)

	evt := result.BerthEvents[0]
	assert.Equal(t, "evt-dcsa-jit-001", evt.EventID)
	assert.Equal(t, "2026-11-03T08:30:00+01:00", evt.EventDateTime, "Timezone offset must be preserved exactly")
	assert.Equal(t, "ARRI", *evt.OperationsEventTypeCode)
	assert.Equal(t, "ACT", *evt.EventClassifierCode)
	assert.Equal(t, "BEANR", *evt.EventLocation.UNLocationCode)

	// Assert transport call & vessel
	assert.Equal(t, int32(9839272), evt.TransportCall.Vessel.VesselIMONumber)
	assert.Equal(t, "MSC ISABELLA", *evt.TransportCall.Vessel.VesselName)
	assert.Equal(t, "LION", *evt.TransportCall.CarrierServiceCode)

	// Assert MSC proprietary extensions
	require.NotNil(t, evt.ExtensionsMSC)
	assert.Equal(t, int32(881203), evt.ExtensionsMSC.UCID)
	assert.Equal(t, "Noordzee Terminal", *evt.ExtensionsMSC.Terminal.TerminalName)
	assert.Equal(t, int32(1420), *evt.ExtensionsMSC.Move.MoveDischargeFull)
	assert.Equal(t, int32(1850), *evt.ExtensionsMSC.Move.MoveLoadFull)
	assert.False(t, evt.ExtensionsMSC.IsFakeCall)
	assert.Equal(t, "2026-11-03T06:45:00+01:00", *evt.ExtensionsMSC.PilotOnBoardTimeStamp.PiloteOnBoard)
}

// ─────────────────────────────────────────────────────────────────────────────
// 2. Cursor Pagination & Parameter Exclusivity E2E
// ─────────────────────────────────────────────────────────────────────────────

func TestMSC_JIT_E2E_CursorPagination_ExclusiveParameter(t *testing.T) {
	var receivedRawQuery string

	mscServer := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		receivedRawQuery = r.URL.RawQuery

		w.Header().Set("Content-Type", "application/json")
		w.WriteHeader(http.StatusOK)
		_, _ = w.Write([]byte(`[
			{
				"eventId": "evt-dcsa-jit-002",
				"eventDateTime": "2026-11-03T14:00:00+01:00",
				"operationsEventTypeCode": "STRT"
			}
		]`))
	}))
	defer mscServer.Close()

	orgID := int64(1001)
	_, _, router := setupJitE2E(t, mscServer.URL, orgID)

	// Test A: Request with cursor alone -> Must pass through cleanly
	req := httptest.NewRequest("GET", "/api/v1/carriers/msc/jit/events?cursor=2", nil)
	rec := httptest.NewRecorder()
	router.ServeHTTP(rec, req)

	assert.Equal(t, http.StatusOK, rec.Code)
	assert.Equal(t, "cursor=2", receivedRawQuery, "Cursor parameter must be forwarded as the sole query param")

	// Test B: Client erroneously combining cursor with vessel IMO -> Must return 400 Bad Request
	reqInvalid := httptest.NewRequest("GET", "/api/v1/carriers/msc/jit/events?cursor=token123&vesselImoNumber=9839272", nil)
	recInvalid := httptest.NewRecorder()
	router.ServeHTTP(recInvalid, reqInvalid)

	assert.Equal(t, http.StatusBadRequest, recInvalid.Code)
	assert.Contains(t, recInvalid.Body.String(), "cursor must not be combined with other parameters")
}

// ─────────────────────────────────────────────────────────────────────────────
// 3. Latest Port Events E2E: GET /ports/{unLocationCode}/latest
// ─────────────────────────────────────────────────────────────────────────────

func TestMSC_JIT_E2E_LatestPortEvents(t *testing.T) {
	var receivedPath string

	mscServer := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		receivedPath = r.URL.Path
		w.Header().Set("Content-Type", "application/json")
		w.WriteHeader(http.StatusOK)
		_, _ = w.Write([]byte(`[
			{
				"eventId": "evt-port-beanr-01",
				"eventDateTime": "2026-11-03T07:00:00+01:00",
				"operationsEventTypeCode": "PBTH",
				"eventLocation": { "UNLocationCode": "BEANR" }
			},
			{
				"eventId": "evt-port-beanr-02",
				"eventDateTime": "2026-11-03T08:30:00+01:00",
				"operationsEventTypeCode": "ARRI",
				"eventLocation": { "UNLocationCode": "BEANR" }
			}
		]`))
	}))
	defer mscServer.Close()

	orgID := int64(1001)
	_, _, router := setupJitE2E(t, mscServer.URL, orgID)

	// Valid UN/LOCODE
	req := httptest.NewRequest("GET", "/api/v1/carriers/msc/jit/ports/BEANR/latest?limit=25", nil)
	rec := httptest.NewRecorder()
	router.ServeHTTP(rec, req)

	assert.Equal(t, http.StatusOK, rec.Code)
	assert.Equal(t, "/Jit/v1/last/BEANR", receivedPath)

	var envelope struct {
		Success bool                   `json:"success"`
		Message string                 `json:"message"`
		Data    domain.JitEventsResult `json:"data"`
	}
	err := json.Unmarshal(rec.Body.Bytes(), &envelope)
	require.NoError(t, err)
	result := envelope.Data
	assert.Len(t, result.BerthEvents, 2)
	assert.Equal(t, "PBTH", *result.BerthEvents[0].OperationsEventTypeCode)
	assert.Equal(t, "ARRI", *result.BerthEvents[1].OperationsEventTypeCode)

	// Invalid UN/LOCODE length in path
	reqBad := httptest.NewRequest("GET", "/api/v1/carriers/msc/jit/ports/INVALID_LONG_CODE/latest", nil)
	recBad := httptest.NewRecorder()
	router.ServeHTTP(recBad, reqBad)
	assert.Equal(t, http.StatusBadRequest, recBad.Code)
}

// ─────────────────────────────────────────────────────────────────────────────
// 4. Timestamp Submission E2E: Positive Flow & Persistence Verification
// ─────────────────────────────────────────────────────────────────────────────

func TestMSC_JIT_E2E_SubmitTimestamp_PositiveFlow(t *testing.T) {
	var receivedMethod string
	var receivedPath string
	var receivedBody map[string]interface{}

	mscServer := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		receivedMethod = r.Method
		receivedPath = r.URL.Path
		_ = json.NewDecoder(r.Body).Decode(&receivedBody)

		w.Header().Set("Content-Type", "application/json")
		w.WriteHeader(http.StatusCreated)
		_, _ = w.Write([]byte(`{
			"submission_id": "msc_sub_ref_12345",
			"status": "CONFIRMED"
		}`))
	}))
	defer mscServer.Close()

	orgID := int64(1001)
	repo, _, router := setupJitE2E(t, mscServer.URL, orgID)

	payload := domain.SubmitJitTimestampRequest{
		VesselIMONumber:         "9839272",
		UNLocationCode:          "BEANR",
		FacilityTypeCode:        "BRTH",
		OperationsEventTypeCode: "ARRI",
		EventClassifierCode:     "ACT",
		EventDateTime:           "2026-11-03T10:00:00Z",
		CarrierVoyageNumber:     "2411W",
		CarrierServiceCode:      "LION",
		PublisherRole:           "CARRIER",
	}
	bodyBytes, err := json.Marshal(payload)
	require.NoError(t, err)

	req := httptest.NewRequest("POST", "/api/v1/carriers/msc/jit/timestamps", bytes.NewReader(bodyBytes))
	req.Header.Set("Content-Type", "application/json")
	rec := httptest.NewRecorder()

	router.ServeHTTP(rec, req)

	// Assert response
	assert.Equal(t, http.StatusCreated, rec.Code)
	assert.Equal(t, "POST", receivedMethod)
	assert.Equal(t, "/Jit/v1/timestamps", receivedPath)
	assert.Equal(t, "9839272", receivedBody["vesselImoNumber"])
	assert.Equal(t, "BEANR", receivedBody["unLocationCode"])
	assert.Equal(t, "ARRI", receivedBody["operationsEventTypeCode"])

	// Verify persistence in audit table
	subs, total, err := repo.ListJitSubmissions(context.Background(), orgID, 10, 0)
	require.NoError(t, err)
	assert.Equal(t, 1, total)
	assert.Len(t, subs, 1)

	saved := subs[0]
	assert.Equal(t, orgID, saved.OrgID)
	assert.Equal(t, "9839272", saved.VesselIMONumber)
	assert.Equal(t, "BEANR", saved.UNLocationCode)
	assert.Equal(t, "SUBMITTED", saved.Status)
	assert.Equal(t, 201, *saved.ProviderStatusCode)
	assert.NotEmpty(t, saved.IdempotencyFingerprint)
}

// ─────────────────────────────────────────────────────────────────────────────
// 5. Timestamp Submission: 10-Minute Duplicate Suppression Window E2E
// ─────────────────────────────────────────────────────────────────────────────

func TestMSC_JIT_E2E_SubmitTimestamp_DuplicateSuppression(t *testing.T) {
	var mscCallCount int32

	mscServer := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		atomic.AddInt32(&mscCallCount, 1)
		w.Header().Set("Content-Type", "application/json")
		w.WriteHeader(http.StatusCreated)
		_, _ = w.Write([]byte(`{"status": "CONFIRMED"}`))
	}))
	defer mscServer.Close()

	orgID := int64(1001)
	_, _, router := setupJitE2E(t, mscServer.URL, orgID)

	payload := domain.SubmitJitTimestampRequest{
		VesselIMONumber:         "9839272",
		UNLocationCode:          "BEANR",
		OperationsEventTypeCode: "ARRI",
		EventClassifierCode:     "ACT",
		EventDateTime:           "2026-11-03T11:00:00Z",
	}
	bodyBytes, err := json.Marshal(payload)
	require.NoError(t, err)

	// Attempt 1: First submission -> Must succeed
	req1 := httptest.NewRequest("POST", "/api/v1/carriers/msc/jit/timestamps", bytes.NewReader(bodyBytes))
	req1.Header.Set("Content-Type", "application/json")
	rec1 := httptest.NewRecorder()
	router.ServeHTTP(rec1, req1)

	assert.Equal(t, http.StatusCreated, rec1.Code)
	assert.Equal(t, int32(1), atomic.LoadInt32(&mscCallCount))

	// Attempt 2: Identical submission 5 seconds later -> Must be blocked as 409 Conflict
	req2 := httptest.NewRequest("POST", "/api/v1/carriers/msc/jit/timestamps", bytes.NewReader(bodyBytes))
	req2.Header.Set("Content-Type", "application/json")
	rec2 := httptest.NewRecorder()
	router.ServeHTTP(rec2, req2)

	assert.Equal(t, http.StatusConflict, rec2.Code)
	assert.Contains(t, rec2.Body.String(), "DUPLICATE_SUBMISSION")
	assert.Contains(t, rec2.Body.String(), "within 10 minutes")

	// Upstream MSC provider must NOT have received a 2nd call (Safety Guarantee!)
	assert.Equal(t, int32(1), atomic.LoadInt32(&mscCallCount), "MSC Gateway must NOT receive duplicate submission")
}

// ─────────────────────────────────────────────────────────────────────────────
// 6. Concurrency Testing: Concurrent Duplicate Submissions Under Load
// ─────────────────────────────────────────────────────────────────────────────

func TestMSC_JIT_E2E_Concurrency_DuplicateSubmissions(t *testing.T) {
	var mscCallCount int32

	mscServer := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		atomic.AddInt32(&mscCallCount, 1)
		time.Sleep(15 * time.Millisecond) // Simulate gateway latency
		w.Header().Set("Content-Type", "application/json")
		w.WriteHeader(http.StatusCreated)
		_, _ = w.Write([]byte(`{"status": "CONFIRMED"}`))
	}))
	defer mscServer.Close()

	orgID := int64(1001)
	_, _, router := setupJitE2E(t, mscServer.URL, orgID)

	payload := domain.SubmitJitTimestampRequest{
		VesselIMONumber:         "9839272",
		UNLocationCode:          "BEANR",
		OperationsEventTypeCode: "DEPA",
		EventClassifierCode:     "ACT",
		EventDateTime:           "2026-11-03T18:00:00Z",
	}
	bodyBytes, err := json.Marshal(payload)
	require.NoError(t, err)

	const concurrencyCount = 10
	var wg sync.WaitGroup
	statusCodes := make([]int, concurrencyCount)

	for i := 0; i < concurrencyCount; i++ {
		wg.Add(1)
		go func(idx int) {
			defer wg.Done()
			req := httptest.NewRequest("POST", "/api/v1/carriers/msc/jit/timestamps", bytes.NewReader(bodyBytes))
			req.Header.Set("Content-Type", "application/json")
			rec := httptest.NewRecorder()
			router.ServeHTTP(rec, req)
			statusCodes[idx] = rec.Code
		}(i)
	}
	wg.Wait()

	// Analysis: Exactly one or very few requests reach the gateway before suppression kicks in
	var count201, count409 int
	for _, code := range statusCodes {
		if code == http.StatusCreated {
			count201++
		} else if code == http.StatusConflict {
			count409++
		}
	}

	assert.GreaterOrEqual(t, count201, 1, "At least 1 request must succeed")
	assert.GreaterOrEqual(t, count409, 1, "Duplicate requests must be rejected with HTTP 409 Conflict")
	assert.Equal(t, concurrencyCount, count201+count409, "All requests must complete with either 201 or 409")
}

// ─────────────────────────────────────────────────────────────────────────────
// 7. Ambiguous Submission Outcome (504 Gateway Timeout) Handling E2E
// ─────────────────────────────────────────────────────────────────────────────

func TestMSC_JIT_E2E_SubmitTimestamp_AmbiguousTimeoutHandling(t *testing.T) {
	var mscCalls int32

	mscServer := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		atomic.AddInt32(&mscCalls, 1)
		// Simulate APIM 504 Gateway Timeout
		w.Header().Set("Content-Type", "application/json")
		w.WriteHeader(http.StatusGatewayTimeout)
		_, _ = w.Write([]byte(`{
			"title": "Gateway Timeout",
			"status": 504,
			"detail": "APIM timed out waiting for MSC backend response"
		}`))
	}))
	defer mscServer.Close()

	orgID := int64(1001)
	repo, _, router := setupJitE2E(t, mscServer.URL, orgID)

	payload := domain.SubmitJitTimestampRequest{
		VesselIMONumber:         "9839272",
		UNLocationCode:          "BEANR",
		OperationsEventTypeCode: "STRT",
		EventClassifierCode:     "ACT",
		EventDateTime:           "2026-11-03T12:00:00Z",
	}
	bodyBytes, err := json.Marshal(payload)
	require.NoError(t, err)

	req := httptest.NewRequest("POST", "/api/v1/carriers/msc/jit/timestamps", bytes.NewReader(bodyBytes))
	req.Header.Set("Content-Type", "application/json")
	rec := httptest.NewRecorder()

	router.ServeHTTP(rec, req)

	// Assert: Application returns 504 with AMBIGUOUS_TIMEOUT
	assert.Equal(t, http.StatusGatewayTimeout, rec.Code)
	assert.Contains(t, rec.Body.String(), "AMBIGUOUS_TIMEOUT")

	// Verify that DisableRetries was respected (no automatic retries on write operations!)
	assert.Equal(t, int32(1), atomic.LoadInt32(&mscCalls), "Timestamp writes must NOT be automatically retried")

	// Verify audit status in database is AMBIGUOUS_TIMEOUT, not SUBMITTED or FAILED
	subs, _, err := repo.ListJitSubmissions(context.Background(), orgID, 10, 0)
	require.NoError(t, err)
	require.Len(t, subs, 1)
	assert.Equal(t, "AMBIGUOUS_TIMEOUT", subs[0].Status, "Audit status must be AMBIGUOUS_TIMEOUT")
}

// ─────────────────────────────────────────────────────────────────────────────
// 8. Negative Scenarios: Validation & Error Propagation
// ─────────────────────────────────────────────────────────────────────────────

func TestMSC_JIT_E2E_NegativeScenarios_Validation(t *testing.T) {
	orgID := int64(1001)
	_, _, router := setupJitE2E(t, "http://127.0.0.1:9099", orgID)

	testCases := []struct {
		name         string
		method       string
		path         string
		body         string
		expectedCode int
		expectedMsg  string
	}{
		{
			name:         "Malformed JSON body on timestamp submit",
			method:       "POST",
			path:         "/api/v1/carriers/msc/jit/timestamps",
			body:         `{"vesselImoNumber": 9839272, invalid json...`,
			expectedCode: http.StatusBadRequest,
			expectedMsg:  "Invalid JSON payload",
		},
		{
			name:         "Missing mandatory fields on timestamp submit",
			method:       "POST",
			path:         "/api/v1/carriers/msc/jit/timestamps",
			body:         `{"vesselImoNumber": "9839272"}`,
			expectedCode: http.StatusBadRequest,
			expectedMsg:  "is mandatory",
		},
		{
			name:         "Invalid IMO number length on search",
			method:       "GET",
			path:         "/api/v1/carriers/msc/jit/events?vesselImoNumber=123",
			expectedCode: http.StatusBadRequest,
			expectedMsg:  "7-digit IMO number",
		},
		{
			name:         "Invalid UN/LOCODE on search",
			method:       "GET",
			path:         "/api/v1/carriers/msc/jit/events?unLocationCode=XYZ",
			expectedCode: http.StatusBadRequest,
			expectedMsg:  "5-character UN/LOCODE",
		},
	}

	for _, tc := range testCases {
		t.Run(tc.name, func(t *testing.T) {
			var req *http.Request
			if tc.body != "" {
				req = httptest.NewRequest(tc.method, tc.path, bytes.NewBufferString(tc.body))
				req.Header.Set("Content-Type", "application/json")
			} else {
				req = httptest.NewRequest(tc.method, tc.path, nil)
			}
			rec := httptest.NewRecorder()
			router.ServeHTTP(rec, req)

			assert.Equal(t, tc.expectedCode, rec.Code)
			assert.Contains(t, rec.Body.String(), tc.expectedMsg)
		})
	}
}

// ─────────────────────────────────────────────────────────────────────────────
// 9. Security, Authentication & Tenant Isolation E2E
// ─────────────────────────────────────────────────────────────────────────────

func TestMSC_JIT_E2E_Security_AuthAndTenantIsolation(t *testing.T) {
	orgA := int64(1001)
	orgB := int64(2002)

	mscServer := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		w.Header().Set("Content-Type", "application/json")
		w.WriteHeader(http.StatusOK)
		_, _ = w.Write([]byte(`[]`))
	}))
	defer mscServer.Close()

	repo, _, router := setupJitE2E(t, mscServer.URL, orgA)

	// Seed a submission in Org A
	arri := "ARRI"
	act := "ACT"
	subA := &domain.JitTimestampSubmissionRecord{
		OrgID:                   orgA,
		UserID:                  1,
		CarrierCode:             "MSC",
		CarrierSCAC:             "MSCU",
		VesselIMONumber:         "9839272",
		UNLocationCode:          "BEANR",
		OperationsEventTypeCode: &arri,
		EventClassifierCode:     &act,
		EventDateTime:           "2026-11-03T10:00:00Z",
		IdempotencyFingerprint:  "fingerprint_org_a",
		Status:                  "CONFIRMED",
		PayloadJSON:             "{}",
	}
	err := repo.CreateJitSubmission(context.Background(), subA)
	require.NoError(t, err)

	t.Run("401 Unauthorized when request lacks authentication context", func(t *testing.T) {
		req := httptest.NewRequest("GET", "/api/v1/carriers/msc/jit/events", nil)
		req.Header.Set("X-No-Auth", "true")
		rec := httptest.NewRecorder()
		router.ServeHTTP(rec, req)

		assert.Equal(t, http.StatusUnauthorized, rec.Code)
	})

	t.Run("Cross-tenant isolation: Org B cannot access Org A submission by ID", func(t *testing.T) {
		// Request authenticated as Org B attempting to inspect Org A's submission
		req := httptest.NewRequest("GET", fmt.Sprintf("/api/v1/carriers/msc/jit/submissions/%d", subA.ID), nil)
		req.Header.Set("X-Override-Org-ID", fmt.Sprintf("%d", orgB))
		rec := httptest.NewRecorder()
		router.ServeHTTP(rec, req)

		assert.Equal(t, http.StatusNotFound, rec.Code)
	})

	t.Run("Cross-tenant isolation: Org B submission listing does not leak Org A records", func(t *testing.T) {
		req := httptest.NewRequest("GET", "/api/v1/carriers/msc/jit/submissions", nil)
		req.Header.Set("X-Override-Org-ID", fmt.Sprintf("%d", orgB))
		rec := httptest.NewRecorder()
		router.ServeHTTP(rec, req)

		assert.Equal(t, http.StatusOK, rec.Code)
		var listResp struct {
			Success bool `json:"success"`
			Data    struct {
				Items []interface{} `json:"items"`
				Total int           `json:"total"`
			} `json:"data"`
		}
		_ = json.Unmarshal(rec.Body.Bytes(), &listResp)
		assert.Len(t, listResp.Data.Items, 0, "Org B must have 0 submissions")
	})

	t.Run("Frontend parameter cannot override authenticated tenant context", func(t *testing.T) {
		// Authenticated as Org A, but query string maliciously contains ?org_id=2002
		req := httptest.NewRequest("GET", fmt.Sprintf("/api/v1/carriers/msc/jit/submissions/%d?org_id=2002", subA.ID), nil)
		rec := httptest.NewRecorder()
		router.ServeHTTP(rec, req)

		// Context Org A (1001) is used, so Org A's own record IS returned successfully
		assert.Equal(t, http.StatusOK, rec.Code)
	})
}

// ─────────────────────────────────────────────────────────────────────────────
// 10. Existing Carrier Integrations Regression Verification
// ─────────────────────────────────────────────────────────────────────────────

func TestMSC_JIT_E2E_Regression_CarrierProviders(t *testing.T) {
	repo := newInMemoryCarrierRepo()
	svc := carrierService.NewCarrierService(repo, testEncryptionKey)

	providers, err := svc.GetProviders(context.Background())
	require.NoError(t, err)
	assert.Len(t, providers, 3)

	providerCodes := make(map[string]bool)
	for _, p := range providers {
		providerCodes[p.Code] = true
	}

	assert.True(t, providerCodes["MSC"], "MSC provider must exist")
	assert.True(t, providerCodes["MAERSK"], "Maersk provider must exist without conflict")
	assert.True(t, providerCodes["HAPAG"], "Hapag-Lloyd provider must exist without conflict")

	// Verify adapter registry has MSC
	reg := adapters.GetDefaultRegistry()
	require.NotNil(t, reg)
	mscAdapter := reg.GetAdapterBySCAC("MSCU")
	require.NotNil(t, mscAdapter)
	assert.Equal(t, "MSCU", mscAdapter.SCAC())
}
