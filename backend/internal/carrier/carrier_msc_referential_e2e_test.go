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
// In-Memory Carrier Repository supporting MSC Referential Master Data
// Embeds inMemoryCarrierRepo for provider/integration management and implements
// all referential persistence and sync metadata methods with thread-safe isolation.
// ─────────────────────────────────────────────────────────────────────────────

type referentialMemoryRepo struct {
	*inMemoryCarrierRepo
	mu           sync.RWMutex
	activities   map[string]domain.ReferentialActivityRecord     // key: carrier:activity_code
	vessels      map[string]domain.ReferentialVesselRecord       // key: carrier:imo
	unlocodes    map[string]domain.ReferentialUNLocationRecord   // key: carrier:unlocode
	hsCodes      map[string]domain.ReferentialHSCodeRecord       // key: carrier:hs_code
	syncMetadata map[string]domain.ReferentialSyncMetadataRecord // key: carrier:dataset
	idCounter    int64
}

func newReferentialMemoryRepo() *referentialMemoryRepo {
	return &referentialMemoryRepo{
		inMemoryCarrierRepo: newInMemoryCarrierRepo(),
		activities:          make(map[string]domain.ReferentialActivityRecord),
		vessels:             make(map[string]domain.ReferentialVesselRecord),
		unlocodes:           make(map[string]domain.ReferentialUNLocationRecord),
		hsCodes:             make(map[string]domain.ReferentialHSCodeRecord),
		syncMetadata:        make(map[string]domain.ReferentialSyncMetadataRecord),
	}
}

// UpsertEquipmentActivities inserts or updates equipment activity codes.
func (r *referentialMemoryRepo) UpsertEquipmentActivities(ctx context.Context, carrierCode string, activities []domain.EquipmentActivityCode) error {
	r.mu.Lock()
	defer r.mu.Unlock()

	for idx, act := range activities {
		var eventType, eventClassifier, transportMode, facilityType, equipStatus, shipStatus, glossary *string
		if act.Glossary != "" {
			g := act.Glossary
			glossary = &g
		}
		if act.DcsaSetup != nil {
			if act.DcsaSetup.EventType != "" {
				et := act.DcsaSetup.EventType
				eventType = &et
			}
			if act.DcsaSetup.EventClassifier != "" {
				ec := act.DcsaSetup.EventClassifier
				eventClassifier = &ec
			}
			if act.DcsaSetup.TransportMode != "" {
				tm := act.DcsaSetup.TransportMode
				transportMode = &tm
			}
			if act.DcsaSetup.FacilityType != "" {
				ft := act.DcsaSetup.FacilityType
				facilityType = &ft
			}
			if act.DcsaSetup.EquipmentStatus != "" {
				es := act.DcsaSetup.EquipmentStatus
				equipStatus = &es
			}
			if act.DcsaSetup.ShipmentStatus != nil {
				shipStatus = act.DcsaSetup.ShipmentStatus
			}
		}

		activityCode := fmt.Sprintf("ACT_%03d", idx+1)

		key := fmt.Sprintf("%s:%s", carrierCode, activityCode)
		ediJSON, _ := json.Marshal(act.EdiMappings)
		rawJSON, _ := json.Marshal(act)

		record := domain.ReferentialActivityRecord{
			CarrierCode:     carrierCode,
			ActivityCode:    activityCode,
			Description:     act.Description,
			Glossary:        glossary,
			EventType:       eventType,
			EventClassifier: eventClassifier,
			TransportMode:   transportMode,
			FacilityType:    facilityType,
			EquipmentStatus: equipStatus,
			ShipmentStatus:  shipStatus,
			EdiMappingsJSON: ediJSON,
			RawPayload:      rawJSON,
		}

		if existing, ok := r.activities[key]; ok {
			record.ID = existing.ID
			record.CreatedAt = existing.CreatedAt
			record.UpdatedAt = time.Now()
		} else {
			r.idCounter++
			record.ID = r.idCounter
			record.CreatedAt = time.Now()
			record.UpdatedAt = time.Now()
		}
		r.activities[key] = record
	}
	return nil
}

// ListEquipmentActivities queries equipment activity codes with filters and pagination.
func (r *referentialMemoryRepo) ListEquipmentActivities(ctx context.Context, carrierCode string, filter domain.ActivitySearchFilter) ([]domain.ReferentialActivityRecord, int, error) {
	r.mu.RLock()
	defer r.mu.RUnlock()

	var matches []domain.ReferentialActivityRecord
	for _, act := range r.activities {
		if !strings.EqualFold(act.CarrierCode, carrierCode) {
			continue
		}
		if filter.Search != "" {
			s := strings.ToLower(filter.Search)
			if !strings.Contains(strings.ToLower(act.ActivityCode), s) &&
				!strings.Contains(strings.ToLower(act.Description), s) {
				continue
			}
		}
		if filter.EventType != "" && (act.EventType == nil || !strings.EqualFold(*act.EventType, filter.EventType)) {
			continue
		}
		if filter.EquipmentStatus != "" && (act.EquipmentStatus == nil || !strings.EqualFold(*act.EquipmentStatus, filter.EquipmentStatus)) {
			continue
		}
		matches = append(matches, act)
	}

	total := len(matches)
	start := filter.Offset
	if start > total {
		return []domain.ReferentialActivityRecord{}, total, nil
	}
	end := start + filter.Limit
	if end > total || filter.Limit <= 0 {
		end = total
	}

	return matches[start:end], total, nil
}

// GetEquipmentActivity retrieves an equipment activity by code.
func (r *referentialMemoryRepo) GetEquipmentActivity(ctx context.Context, carrierCode string, activityCode string) (*domain.ReferentialActivityRecord, error) {
	r.mu.RLock()
	defer r.mu.RUnlock()

	key := fmt.Sprintf("%s:%s", carrierCode, activityCode)
	if act, ok := r.activities[key]; ok {
		c := act
		return &c, nil
	}
	return nil, carrierRepo.ErrNotFound
}

// UpsertVessels inserts or updates vessel fleet records.
func (r *referentialMemoryRepo) UpsertVessels(ctx context.Context, carrierCode string, vessels []domain.Vessel) error {
	r.mu.Lock()
	defer r.mu.Unlock()

	for _, v := range vessels {
		key := fmt.Sprintf("%s:%s", carrierCode, v.VesselImoNumber)
		var flag, callSign, status *string
		if v.VesselFlag != "" {
			f := v.VesselFlag
			flag = &f
		}
		if v.VesselCallSignNumber != "" {
			cs := v.VesselCallSignNumber
			callSign = &cs
		}
		if v.Status != "" {
			st := v.Status
			status = &st
		}

		rawJSON, _ := json.Marshal(v)
		record := domain.ReferentialVesselRecord{
			CarrierCode:     carrierCode,
			VesselImoNumber: v.VesselImoNumber,
			VesselName:      v.VesselName,
			VesselFlag:      flag,
			VesselCallSign:  callSign,
			Status:          status,
			RawPayload:      rawJSON,
		}

		if existing, ok := r.vessels[key]; ok {
			record.ID = existing.ID
			record.CreatedAt = existing.CreatedAt
			record.UpdatedAt = time.Now()
		} else {
			r.idCounter++
			record.ID = r.idCounter
			record.CreatedAt = time.Now()
			record.UpdatedAt = time.Now()
		}
		r.vessels[key] = record
	}
	return nil
}

// ListVessels searches vessels with filters and pagination.
func (r *referentialMemoryRepo) ListVessels(ctx context.Context, carrierCode string, filter domain.VesselSearchFilter) ([]domain.ReferentialVesselRecord, int, error) {
	r.mu.RLock()
	defer r.mu.RUnlock()

	var matches []domain.ReferentialVesselRecord
	for _, v := range r.vessels {
		if !strings.EqualFold(v.CarrierCode, carrierCode) {
			continue
		}
		if filter.Search != "" {
			s := strings.ToLower(filter.Search)
			if !strings.Contains(strings.ToLower(v.VesselName), s) &&
				!strings.Contains(strings.ToLower(v.VesselImoNumber), s) &&
				(v.VesselCallSign == nil || !strings.Contains(strings.ToLower(*v.VesselCallSign), s)) {
				continue
			}
		}
		if filter.VesselName != "" && !strings.Contains(strings.ToLower(v.VesselName), strings.ToLower(filter.VesselName)) {
			continue
		}
		if filter.VesselImoNumber != "" && v.VesselImoNumber != filter.VesselImoNumber {
			continue
		}
		if filter.VesselCallSign != "" && (v.VesselCallSign == nil || !strings.EqualFold(*v.VesselCallSign, filter.VesselCallSign)) {
			continue
		}
		matches = append(matches, v)
	}

	total := len(matches)
	start := filter.Offset
	if start > total {
		return []domain.ReferentialVesselRecord{}, total, nil
	}
	end := start + filter.Limit
	if end > total || filter.Limit <= 0 {
		end = total
	}

	return matches[start:end], total, nil
}

// GetVesselByIMO retrieves a vessel by 7-digit IMO number.
func (r *referentialMemoryRepo) GetVesselByIMO(ctx context.Context, carrierCode string, imoNumber string) (*domain.ReferentialVesselRecord, error) {
	r.mu.RLock()
	defer r.mu.RUnlock()

	key := fmt.Sprintf("%s:%s", carrierCode, imoNumber)
	if v, ok := r.vessels[key]; ok {
		c := v
		return &c, nil
	}
	return nil, carrierRepo.ErrNotFound
}

// GetVesselByName retrieves a vessel by exact name.
func (r *referentialMemoryRepo) GetVesselByName(ctx context.Context, carrierCode string, vesselName string) (*domain.ReferentialVesselRecord, error) {
	r.mu.RLock()
	defer r.mu.RUnlock()

	for _, v := range r.vessels {
		if strings.EqualFold(v.CarrierCode, carrierCode) && strings.EqualFold(v.VesselName, vesselName) {
			c := v
			return &c, nil
		}
	}
	return nil, carrierRepo.ErrNotFound
}

// GetVesselByCallSign retrieves a vessel by radio call sign.
func (r *referentialMemoryRepo) GetVesselByCallSign(ctx context.Context, carrierCode string, callSign string) (*domain.ReferentialVesselRecord, error) {
	r.mu.RLock()
	defer r.mu.RUnlock()

	for _, v := range r.vessels {
		if strings.EqualFold(v.CarrierCode, carrierCode) && v.VesselCallSign != nil && strings.EqualFold(*v.VesselCallSign, callSign) {
			c := v
			return &c, nil
		}
	}
	return nil, carrierRepo.ErrNotFound
}

// UpsertUNLocationCodes inserts or updates UN/LOCODE locations.
func (r *referentialMemoryRepo) UpsertUNLocationCodes(ctx context.Context, carrierCode string, unLocodes []domain.UNLocationCode) error {
	r.mu.Lock()
	defer r.mu.Unlock()

	for _, loc := range unLocodes {
		key := fmt.Sprintf("%s:%s", carrierCode, loc.UNLocationCode)
		var status *string
		if loc.Status != "" {
			st := loc.Status
			status = &st
		}

		rawJSON, _ := json.Marshal(loc)
		record := domain.ReferentialUNLocationRecord{
			CarrierCode:    carrierCode,
			UNLocationCode: loc.UNLocationCode,
			CountryCode:    loc.CountryCode,
			LocationCode:   loc.LocationCode,
			LocationName:   loc.LocationName,
			Status:         status,
			RawPayload:     rawJSON,
		}

		if existing, ok := r.unlocodes[key]; ok {
			record.ID = existing.ID
			record.CreatedAt = existing.CreatedAt
			record.UpdatedAt = time.Now()
		} else {
			r.idCounter++
			record.ID = r.idCounter
			record.CreatedAt = time.Now()
			record.UpdatedAt = time.Now()
		}
		r.unlocodes[key] = record
	}
	return nil
}

// ListUNLocationCodes searches UN/LOCODEs with pagination.
func (r *referentialMemoryRepo) ListUNLocationCodes(ctx context.Context, carrierCode string, filter domain.UNLocationFilter) ([]domain.ReferentialUNLocationRecord, int, error) {
	r.mu.RLock()
	defer r.mu.RUnlock()

	var matches []domain.ReferentialUNLocationRecord
	for _, loc := range r.unlocodes {
		if !strings.EqualFold(loc.CarrierCode, carrierCode) {
			continue
		}
		if filter.Search != "" {
			s := strings.ToLower(filter.Search)
			if !strings.Contains(strings.ToLower(loc.UNLocationCode), s) &&
				!strings.Contains(strings.ToLower(loc.LocationName), s) {
				continue
			}
		}
		if filter.CountryCode != "" && !strings.EqualFold(loc.CountryCode, filter.CountryCode) {
			continue
		}
		matches = append(matches, loc)
	}

	total := len(matches)
	start := filter.Offset
	if start > total {
		return []domain.ReferentialUNLocationRecord{}, total, nil
	}
	end := start + filter.Limit
	if end > total || filter.Limit <= 0 {
		end = total
	}

	return matches[start:end], total, nil
}

// GetUNLocationCode retrieves a specific UN/LOCODE.
func (r *referentialMemoryRepo) GetUNLocationCode(ctx context.Context, carrierCode string, unLocode string) (*domain.ReferentialUNLocationRecord, error) {
	r.mu.RLock()
	defer r.mu.RUnlock()

	key := fmt.Sprintf("%s:%s", carrierCode, strings.ToUpper(unLocode))
	if loc, ok := r.unlocodes[key]; ok {
		c := loc
		return &c, nil
	}
	return nil, carrierRepo.ErrNotFound
}

// UpsertHarmonizedSystemCodes inserts or updates Harmonized System commodity codes.
func (r *referentialMemoryRepo) UpsertHarmonizedSystemCodes(ctx context.Context, carrierCode string, hsCodes []domain.HarmonizedSystemCode) error {
	r.mu.Lock()
	defer r.mu.Unlock()

	for _, hs := range hsCodes {
		key := fmt.Sprintf("%s:%s", carrierCode, hs.HarmonizedSystemCode)
		var status *string
		if hs.Status != "" {
			st := hs.Status
			status = &st
		}

		rawJSON, _ := json.Marshal(hs)
		record := domain.ReferentialHSCodeRecord{
			CarrierCode:     carrierCode,
			HSCode:          hs.HarmonizedSystemCode,
			CodeDescription: hs.CodeDescription,
			Status:          status,
			RawPayload:      rawJSON,
		}

		if existing, ok := r.hsCodes[key]; ok {
			record.ID = existing.ID
			record.CreatedAt = existing.CreatedAt
			record.UpdatedAt = time.Now()
		} else {
			r.idCounter++
			record.ID = r.idCounter
			record.CreatedAt = time.Now()
			record.UpdatedAt = time.Now()
		}
		r.hsCodes[key] = record
	}
	return nil
}

// ListHarmonizedSystemCodes searches HS codes with pagination.
func (r *referentialMemoryRepo) ListHarmonizedSystemCodes(ctx context.Context, carrierCode string, filter domain.HSCodeFilter) ([]domain.ReferentialHSCodeRecord, int, error) {
	r.mu.RLock()
	defer r.mu.RUnlock()

	var matches []domain.ReferentialHSCodeRecord
	for _, hs := range r.hsCodes {
		if !strings.EqualFold(hs.CarrierCode, carrierCode) {
			continue
		}
		if filter.Search != "" {
			s := strings.ToLower(filter.Search)
			if !strings.Contains(strings.ToLower(hs.HSCode), s) &&
				!strings.Contains(strings.ToLower(hs.CodeDescription), s) {
				continue
			}
		}
		if filter.Prefix != "" && !strings.HasPrefix(hs.HSCode, filter.Prefix) {
			continue
		}
		matches = append(matches, hs)
	}

	total := len(matches)
	start := filter.Offset
	if start > total {
		return []domain.ReferentialHSCodeRecord{}, total, nil
	}
	end := start + filter.Limit
	if end > total || filter.Limit <= 0 {
		end = total
	}

	return matches[start:end], total, nil
}

// GetHarmonizedSystemCode retrieves a specific 6-digit Harmonized System code.
func (r *referentialMemoryRepo) GetHarmonizedSystemCode(ctx context.Context, carrierCode string, hsCode string) (*domain.ReferentialHSCodeRecord, error) {
	r.mu.RLock()
	defer r.mu.RUnlock()

	key := fmt.Sprintf("%s:%s", carrierCode, hsCode)
	if hs, ok := r.hsCodes[key]; ok {
		c := hs
		return &c, nil
	}
	return nil, carrierRepo.ErrNotFound
}

// GetReferentialSyncMetadata returns sync metadata for a dataset.
func (r *referentialMemoryRepo) GetReferentialSyncMetadata(ctx context.Context, carrierCode string, datasetType string) (*domain.ReferentialSyncMetadataRecord, error) {
	r.mu.RLock()
	defer r.mu.RUnlock()

	key := fmt.Sprintf("%s:%s", carrierCode, datasetType)
	if meta, ok := r.syncMetadata[key]; ok {
		c := meta
		return &c, nil
	}
	return nil, nil
}

// ListReferentialSyncMetadata returns all sync metadata for a carrier.
func (r *referentialMemoryRepo) ListReferentialSyncMetadata(ctx context.Context, carrierCode string) ([]domain.ReferentialSyncMetadataRecord, error) {
	r.mu.RLock()
	defer r.mu.RUnlock()

	var list []domain.ReferentialSyncMetadataRecord
	for _, s := range r.syncMetadata {
		if strings.EqualFold(s.CarrierCode, carrierCode) {
			list = append(list, s)
		}
	}
	return list, nil
}

// UpdateReferentialSyncMetadata updates metadata record.
func (r *referentialMemoryRepo) UpdateReferentialSyncMetadata(ctx context.Context, carrierCode string, datasetType string, status string, count int, err *string) error {
	r.mu.Lock()
	defer r.mu.Unlock()

	key := fmt.Sprintf("%s:%s", carrierCode, datasetType)
	now := time.Now()
	record := domain.ReferentialSyncMetadataRecord{
		CarrierCode:  carrierCode,
		DatasetType:  datasetType,
		Status:       status,
		RecordCount:  count,
		LastSyncedAt: &now,
		LastError:    err,
		UpdatedAt:    now,
	}
	r.syncMetadata[key] = record
	return nil
}

// ─────────────────────────────────────────────────────────────────────────────
// E2E Test Fixtures & Setup Helpers
// ─────────────────────────────────────────────────────────────────────────────

func setupReferentialE2E(t *testing.T, mscServerURL string, orgID int64) (*referentialMemoryRepo, carrierService.CarrierService, *chi.Mux) {
	repo := newReferentialMemoryRepo()
	svc := carrierService.NewCarrierService(repo, testEncryptionKey)

	// Encrypted credentials for MSC with referential base URL pointing to test mock server
	creds := map[string]interface{}{
		"api_key":      "ocp-apim-test-key-referential-999",
		"base_url":     mscServerURL,
		"route_family": "STANDARD",
		"api_version":  "1",
	}
	credBytes, err := json.Marshal(creds)
	require.NoError(t, err)

	encCreds, err := crypto.Encrypt(string(credBytes), testEncryptionKey)
	require.NoError(t, err)

	cName := "MSC Mediterranean Shipping Company"
	capsJSON := `["REFERENTIAL","JUST_IN_TIME","CONTRACT_RATES","TRACKING","COMMERCIAL_SCHEDULES"]`
	integration := &domain.CarrierIntegration{
		OrgID:                orgID,
		CarrierSCAC:          "MSCU",
		CarrierName:          &cName,
		Environment:          domain.EnvProduction,
		EncryptedCredentials: &encCreds,
		CapabilitiesJSON:     &capsJSON,
		Capabilities: []domain.Capability{
			domain.CapReferential,
			domain.CapJustInTime,
			domain.CapContractRates,
			domain.CapTracking,
			domain.CapCommercialSchedules,
		},
		ConnectionStatus: domain.StatusConnected,
		IsEnabled:        true,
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

	// Mount all 9 referential internal endpoints
	router.Route("/api/v1/carriers/{carrier}/referential", func(r chi.Router) {
		r.Get("/equipment-activities", handler.HandleListEquipmentActivityCodes)
		r.Post("/equipment-activities/sync", handler.HandleSyncEquipmentActivityCodes)
		r.Get("/vessels", handler.HandleSearchVessels)
		r.Get("/vessels/{vesselId}", handler.HandleGetVessel)
		r.Get("/unlocationcodes", handler.HandleSearchUNLocationCodes)
		r.Get("/unlocationcodes/{unLocode}", handler.HandleGetUNLocationCode)
		r.Get("/hs-codes", handler.HandleSearchHarmonizedSystemCodes)
		r.Get("/hs-codes/{hsCode}", handler.HandleGetHarmonizedSystemCode)
		r.Get("/sync-status", handler.HandleGetReferentialSyncStatus)
	})

	return repo, svc, router
}

// ─────────────────────────────────────────────────────────────────────────────
// Test Suite 1: Full Flow — Equipment Activity Codes
// ─────────────────────────────────────────────────────────────────────────────

func TestMSC_Referential_E2E_FullFlow_EquipmentActivities(t *testing.T) {
	var mscCallCount int32
	mockMSC := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		atomic.AddInt32(&mscCallCount, 1)

		// Verify authentication header
		assert.Equal(t, "ocp-apim-test-key-referential-999", r.Header.Get("Ocp-Apim-Subscription-Key"))
		assert.Equal(t, "/equipment-activity-codes", r.URL.Path)

		// Official MSC Swagger 200 response example with nested DCSA setup & EDI mappings
		respJSON := `[
			{
				"description": "Loaded on ocean vessel for transit",
				"glossary": "Loading container into cellular bay",
				"dcsaSetup": {
					"eventType": "EQUIPMENT",
					"eventClassifier": "ACT",
					"transportMode": "VESSEL",
					"facilityType": "POTE",
					"equipmentStatus": "LADEN",
					"shipmentStatus": "IN_TRANSIT"
				},
				"ediMappings": [
					{
						"carrierEquipmentActivityCode": "AL",
						"equipmentStatusCode": "L",
						"shipmentStatusCode": "AE"
					},
					{
						"carrierEquipmentActivityCode": "LOAD",
						"equipmentStatusCode": "LADEN",
						"shipmentStatusCode": "OA"
					}
				]
			},
			{
				"description": "Discharged from vessel to terminal",
				"glossary": "Discharging container from vessel",
				"dcsaSetup": {
					"eventType": "EQUIPMENT",
					"eventClassifier": "ACT",
					"transportMode": "VESSEL",
					"facilityType": "POTE",
					"equipmentStatus": "LADEN",
					"shipmentStatus": "ARRIVED"
				},
				"ediMappings": [
					{
						"carrierEquipmentActivityCode": "UV",
						"equipmentStatusCode": "L",
						"shipmentStatusCode": "UV"
					}
				]
			}
		]`
		w.Header().Set("Content-Type", "application/json")
		w.WriteHeader(http.StatusOK)
		w.Write([]byte(respJSON))
	}))
	defer mockMSC.Close()

	repo, _, router := setupReferentialE2E(t, mockMSC.URL, 100)

	// Step 1: Trigger Administrative Synchronization (POST /sync)
	reqSync := httptest.NewRequest(http.MethodPost, "/api/v1/carriers/MSC/referential/equipment-activities/sync", nil)
	reqSync.Header.Set("X-Test-Role", "ADMIN")
	recSync := httptest.NewRecorder()
	router.ServeHTTP(recSync, reqSync)

	assert.Equal(t, http.StatusOK, recSync.Code)
	var syncRes map[string]interface{}
	err := json.Unmarshal(recSync.Body.Bytes(), &syncRes)
	require.NoError(t, err)
	data := syncRes["data"].(map[string]interface{})
	assert.Equal(t, "SUCCESS", data["status"])
	assert.Equal(t, float64(2), data["recordCount"])
	assert.Equal(t, int32(1), atomic.LoadInt32(&mscCallCount), "MSC should have been called once for sync")

	// Step 2: Query Equipment Activities (GET /equipment-activities)
	reqList := httptest.NewRequest(http.MethodGet, "/api/v1/carriers/MSC/referential/equipment-activities", nil)
	recList := httptest.NewRecorder()
	router.ServeHTTP(recList, reqList)

	assert.Equal(t, http.StatusOK, recList.Code)
	var listRes map[string]interface{}
	err = json.Unmarshal(recList.Body.Bytes(), &listRes)
	require.NoError(t, err)

	listData := listRes["data"].(map[string]interface{})
	items := listData["items"].([]interface{})
	assert.Len(t, items, 2)
	assert.Equal(t, float64(2), listData["total"])

	// Verify nested DCSA and EDI mappings are completely intact. The table is
	// shared reference data, so row order depends on earlier syncs: find the
	// row by its description rather than its position.
	var firstItem map[string]interface{}
	for _, it := range items {
		if m, ok := it.(map[string]interface{}); ok && m["description"] == "Loaded on ocean vessel for transit" {
			firstItem = m
		}
	}
	require.NotNil(t, firstItem, "the loaded-on-vessel activity must be listed")
	assert.Equal(t, "Loaded on ocean vessel for transit", firstItem["description"])
	assert.Equal(t, "EQUIPMENT", firstItem["event_type"])
	assert.Equal(t, "LADEN", firstItem["equipment_status"])

	// Verify EDI mappings were properly decoded
	ediRaw := firstItem["edi_mappings"]
	require.NotNil(t, ediRaw)

	// Step 3: Query with Keyword Search Filter
	reqFilter := httptest.NewRequest(http.MethodGet, "/api/v1/carriers/MSC/referential/equipment-activities?search=Discharged", nil)
	recFilter := httptest.NewRecorder()
	router.ServeHTTP(recFilter, reqFilter)

	assert.Equal(t, http.StatusOK, recFilter.Code)
	var filterRes map[string]interface{}
	json.Unmarshal(recFilter.Body.Bytes(), &filterRes)
	filterItems := filterRes["data"].(map[string]interface{})["items"].([]interface{})
	assert.Len(t, filterItems, 1)

	// Step 4: Verify sync metadata recorded in repository
	syncStatusList, err := repo.ListReferentialSyncMetadata(context.Background(), "MSC")
	require.NoError(t, err)
	assert.NotEmpty(t, syncStatusList)
	assert.Equal(t, "EQUIPMENT_ACTIVITIES", syncStatusList[0].DatasetType)
	assert.Equal(t, "SUCCESS", syncStatusList[0].Status)
	assert.Equal(t, 2, syncStatusList[0].RecordCount)
}

// ─────────────────────────────────────────────────────────────────────────────
// Test Suite 2: Full Flow — Fleet Vessels & Live Fallback
// ─────────────────────────────────────────────────────────────────────────────

func TestMSC_Referential_E2E_FullFlow_Vessels(t *testing.T) {
	var mscCallCount int32
	mockMSC := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		atomic.AddInt32(&mscCallCount, 1)
		assert.Equal(t, "/vessels", r.URL.Path)

		vesselImo := r.URL.Query().Get("vesselImoNumber")
		vesselName := r.URL.Query().Get("vesselName")

		if vesselImo == "9839438" || vesselName == "MSC ARINA" {
			w.Header().Set("Content-Type", "application/json")
			w.WriteHeader(http.StatusOK)
			w.Write([]byte(`{
				"vesselIMONumber": "9839438",
				"vesselName": "MSC ARINA",
				"vesselFlag": "PA",
				"vesselCallSignNumber": "3FGH2"
			}`))
			return
		}

		w.WriteHeader(http.StatusNotFound)
		w.Write([]byte(`{"message": "Vessel not found"}`))
	}))
	defer mockMSC.Close()

	_, _, router := setupReferentialE2E(t, mockMSC.URL, 100)

	// Step 1: Initial search with live lookup fallback (GET /vessels?q=9839438&live=true)
	req1 := httptest.NewRequest(http.MethodGet, "/api/v1/carriers/MSC/referential/vessels?q=9839438&live=true", nil)
	rec1 := httptest.NewRecorder()
	router.ServeHTTP(rec1, req1)

	assert.Equal(t, http.StatusOK, rec1.Code)
	var res1 map[string]interface{}
	json.Unmarshal(rec1.Body.Bytes(), &res1)
	items1 := res1["data"].(map[string]interface{})["items"].([]interface{})
	require.Len(t, items1, 1)

	vessel := items1[0].(map[string]interface{})
	assert.Equal(t, "9839438", vessel["vessel_imo_number"])
	assert.Equal(t, "MSC ARINA", vessel["vessel_name"])
	assert.Equal(t, "PA", vessel["vessel_flag"])
	assert.Equal(t, "3FGH2", vessel["vessel_call_sign"])
	assert.Equal(t, int32(1), atomic.LoadInt32(&mscCallCount), "MSC queried on cache miss")

	// Step 2: Query by single vessel ID endpoint (GET /vessels/9839438) -> served from cache
	reqGet := httptest.NewRequest(http.MethodGet, "/api/v1/carriers/MSC/referential/vessels/9839438", nil)
	recGet := httptest.NewRecorder()
	router.ServeHTTP(recGet, reqGet)

	assert.Equal(t, http.StatusOK, recGet.Code)
	var getRes map[string]interface{}
	json.Unmarshal(recGet.Body.Bytes(), &getRes)
	assert.Equal(t, "9839438", getRes["data"].(map[string]interface{})["vessel_imo_number"])
	assert.Equal(t, int32(1), atomic.LoadInt32(&mscCallCount), "Single vessel fetch should be served from memory cache without upstream call")

	// Step 3: Query unknown vessel (GET /vessels/9999999) -> 404 Not Found
	reqNotFound := httptest.NewRequest(http.MethodGet, "/api/v1/carriers/MSC/referential/vessels/9999999", nil)
	recNotFound := httptest.NewRecorder()
	router.ServeHTTP(recNotFound, reqNotFound)

	assert.Equal(t, http.StatusNotFound, recNotFound.Code)
}

// ─────────────────────────────────────────────────────────────────────────────
// Test Suite 3: Full Flow — UN/LOCODE Locations & Country Filter
// ─────────────────────────────────────────────────────────────────────────────

func TestMSC_Referential_E2E_FullFlow_UNLocationCodes(t *testing.T) {
	var mscCallCount int32
	mockMSC := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		atomic.AddInt32(&mscCallCount, 1)
		assert.Equal(t, "/unlocationcodes", r.URL.Path)

		code := r.URL.Query().Get("UNLocationCode")
		if code == "USNYC" {
			w.Header().Set("Content-Type", "application/json")
			w.WriteHeader(http.StatusOK)
			w.Write([]byte(`{
				"unLocationCode": "USNYC",
				"unLocationName": "New York",
				"countryCode": "US",
				"locationCode": "NYC",
				"status": "AI"
			}`))
			return
		}

		w.WriteHeader(http.StatusNotFound)
		w.Write([]byte(`{"message": "UN/LOCODE not found"}`))
	}))
	defer mockMSC.Close()

	_, _, router := setupReferentialE2E(t, mockMSC.URL, 100)

	// Step 1: Live lookup for UN/LOCODE USNYC
	req := httptest.NewRequest(http.MethodGet, "/api/v1/carriers/MSC/referential/unlocationcodes?q=USNYC&countryCode=US&live=true", nil)
	rec := httptest.NewRecorder()
	router.ServeHTTP(rec, req)

	assert.Equal(t, http.StatusOK, rec.Code)
	var res map[string]interface{}
	json.Unmarshal(rec.Body.Bytes(), &res)
	items := res["data"].(map[string]interface{})["items"].([]interface{})
	require.Len(t, items, 1)

	loc := items[0].(map[string]interface{})
	assert.Equal(t, "USNYC", loc["un_location_code"])
	assert.Equal(t, "New York", loc["location_name"])
	assert.Equal(t, "US", loc["country_code"])
	assert.Equal(t, int32(1), atomic.LoadInt32(&mscCallCount))

	// Step 2: Direct lookup by path (GET /unlocationcodes/USNYC) -> served from local cache
	reqDirect := httptest.NewRequest(http.MethodGet, "/api/v1/carriers/MSC/referential/unlocationcodes/USNYC", nil)
	recDirect := httptest.NewRecorder()
	router.ServeHTTP(recDirect, reqDirect)

	assert.Equal(t, http.StatusOK, recDirect.Code)
	assert.Equal(t, int32(1), atomic.LoadInt32(&mscCallCount), "Should be served from local cache")
}

// ─────────────────────────────────────────────────────────────────────────────
// Test Suite 4: Full Flow — Harmonized System (HS) Codes & Hierarchy
// ─────────────────────────────────────────────────────────────────────────────

func TestMSC_Referential_E2E_FullFlow_HarmonizedSystemCodes(t *testing.T) {
	var mscCallCount int32
	mockMSC := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		atomic.AddInt32(&mscCallCount, 1)
		assert.Equal(t, "/harmonizedsystemcodes", r.URL.Path)

		code := r.URL.Query().Get("harmonizedSystemCode")
		if code == "090121" {
			w.Header().Set("Content-Type", "application/json")
			w.WriteHeader(http.StatusOK)
			w.Write([]byte(`{
				"harmonizedSystemCode": "090121",
				"codeDescription": "Coffee, roasted: Not decaffeinated",
				"status": "ACTIVE"
			}`))
			return
		}

		w.WriteHeader(http.StatusNotFound)
		w.Write([]byte(`{"message": "HS code not found"}`))
	}))
	defer mockMSC.Close()

	_, _, router := setupReferentialE2E(t, mockMSC.URL, 100)

	// Step 1: Live lookup for HS code 090121
	req := httptest.NewRequest(http.MethodGet, "/api/v1/carriers/MSC/referential/hs-codes?search=090121&live=true", nil)
	rec := httptest.NewRecorder()
	router.ServeHTTP(rec, req)

	assert.Equal(t, http.StatusOK, rec.Code)
	var res map[string]interface{}
	json.Unmarshal(rec.Body.Bytes(), &res)
	items := res["data"].(map[string]interface{})["items"].([]interface{})
	require.Len(t, items, 1)

	hs := items[0].(map[string]interface{})
	assert.Equal(t, "090121", hs["hs_code"])
	assert.Equal(t, "Coffee, roasted: Not decaffeinated", hs["code_description"])
	assert.Equal(t, int32(1), atomic.LoadInt32(&mscCallCount))

	// Step 2: Query single HS code by route (GET /hs-codes/090121)
	reqGet := httptest.NewRequest(http.MethodGet, "/api/v1/carriers/MSC/referential/hs-codes/090121", nil)
	recGet := httptest.NewRecorder()
	router.ServeHTTP(recGet, reqGet)

	assert.Equal(t, http.StatusOK, recGet.Code)
	assert.Equal(t, int32(1), atomic.LoadInt32(&mscCallCount), "Should be served from local cache")
}

// ─────────────────────────────────────────────────────────────────────────────
// Test Suite 5: Database Integration & Idempotent Upsert
// ─────────────────────────────────────────────────────────────────────────────

func TestMSC_Referential_E2E_Database_UpsertAndIntegrity(t *testing.T) {
	repo := newReferentialMemoryRepo()

	// 1. Initial insert of activity
	act1 := domain.EquipmentActivityCode{
		Description: "Initial description",
		DcsaSetup: &domain.DcsaSetup{
			EventType: "LOAD",
		},
	}
	err := repo.UpsertEquipmentActivities(context.Background(), "MSC", []domain.EquipmentActivityCode{act1})
	require.NoError(t, err)

	list1, total1, err := repo.ListEquipmentActivities(context.Background(), "MSC", domain.ActivitySearchFilter{})
	require.NoError(t, err)
	assert.Equal(t, 1, total1)
	assert.Equal(t, "Initial description", list1[0].Description)

	// 2. Updated upsert with identical (CarrierCode, ActivityCode) -> updates in place without duplicating
	act2 := domain.EquipmentActivityCode{
		Description: "Updated description v2",
		DcsaSetup: &domain.DcsaSetup{
			EventType: "LOAD",
		},
	}
	err = repo.UpsertEquipmentActivities(context.Background(), "MSC", []domain.EquipmentActivityCode{act2})
	require.NoError(t, err)

	list2, total2, err := repo.ListEquipmentActivities(context.Background(), "MSC", domain.ActivitySearchFilter{})
	require.NoError(t, err)
	assert.Equal(t, 1, total2, "Total records must remain 1 after upsert")
	assert.Equal(t, "Updated description v2", list2[0].Description, "Description must be updated")

	// 3. Sync metadata tracking
	err = repo.UpdateReferentialSyncMetadata(context.Background(), "MSC", "EQUIPMENT_ACTIVITIES", "SUCCESS", 1, nil)
	require.NoError(t, err)

	status, err := repo.ListReferentialSyncMetadata(context.Background(), "MSC")
	require.NoError(t, err)
	require.Len(t, status, 1)
	assert.Equal(t, "SUCCESS", status[0].Status)
	assert.Equal(t, 1, status[0].RecordCount)
}

// ─────────────────────────────────────────────────────────────────────────────
// Test Suite 6: Security, Authentication & RBAC Authorization
// ─────────────────────────────────────────────────────────────────────────────

func TestMSC_Referential_E2E_Security_AuthenticationAndRBAC(t *testing.T) {
	mockMSC := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		w.WriteHeader(http.StatusOK)
		w.Write([]byte(`[]`))
	}))
	defer mockMSC.Close()

	_, _, router := setupReferentialE2E(t, mockMSC.URL, 100)

	t.Run("MissingAuth_Returns401", func(t *testing.T) {
		req := httptest.NewRequest(http.MethodGet, "/api/v1/carriers/MSC/referential/equipment-activities", nil)
		req.Header.Set("X-No-Auth", "true")
		rec := httptest.NewRecorder()
		router.ServeHTTP(rec, req)

		assert.Equal(t, http.StatusUnauthorized, rec.Code)
	})

	t.Run("ViewerRole_CanReadMasterData", func(t *testing.T) {
		req := httptest.NewRequest(http.MethodGet, "/api/v1/carriers/MSC/referential/equipment-activities", nil)
		req.Header.Set("X-Test-Role", "VIEWER")
		rec := httptest.NewRecorder()
		router.ServeHTTP(rec, req)

		assert.Equal(t, http.StatusOK, rec.Code)
	})

	t.Run("ViewerRole_CannotTriggerSync_Returns403", func(t *testing.T) {
		req := httptest.NewRequest(http.MethodPost, "/api/v1/carriers/MSC/referential/equipment-activities/sync", nil)
		req.Header.Set("X-Test-Role", "VIEWER")
		rec := httptest.NewRecorder()
		router.ServeHTTP(rec, req)

		assert.Equal(t, http.StatusForbidden, rec.Code)
	})

	t.Run("AdminRole_CanTriggerSync_Returns200", func(t *testing.T) {
		req := httptest.NewRequest(http.MethodPost, "/api/v1/carriers/MSC/referential/equipment-activities/sync", nil)
		req.Header.Set("X-Test-Role", "ADMIN")
		rec := httptest.NewRecorder()
		router.ServeHTTP(rec, req)

		assert.Equal(t, http.StatusOK, rec.Code)
	})
}

// ─────────────────────────────────────────────────────────────────────────────
// Test Suite 7: Tenant & Credential Isolation
// ─────────────────────────────────────────────────────────────────────────────

func TestMSC_Referential_E2E_Security_TenantAndCredentialIsolation(t *testing.T) {
	mockMSC := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		w.Header().Set("Content-Type", "application/json")
		w.WriteHeader(http.StatusOK)
		w.Write([]byte(`{"vesselIMONumber": "9839438", "vesselName": "MSC ARINA"}`))
	}))
	defer mockMSC.Close()

	// Setup with credentials configured only for Org 100
	_, _, router := setupReferentialE2E(t, mockMSC.URL, 100)

	t.Run("OrgWithoutCredentials_FailsLiveLookupSecurely", func(t *testing.T) {
		// Attempt sync from Org 200 (which has no integration in DB)
		req := httptest.NewRequest(http.MethodPost, "/api/v1/carriers/MSC/referential/equipment-activities/sync", nil)
		req.Header.Set("X-Override-Org-ID", "200")
		rec := httptest.NewRecorder()
		router.ServeHTTP(rec, req)

		assert.Equal(t, http.StatusBadGateway, rec.Code)

		// Ensure sensitive credentials or internal keys are never leaked in response
		assert.NotContains(t, rec.Body.String(), "ocp-apim-test-key")
		assert.NotContains(t, rec.Body.String(), testEncryptionKey)
	})
}

// ─────────────────────────────────────────────────────────────────────────────
// Test Suite 8: Caching, Thundering-Herd Protection & Negative Caching
// ─────────────────────────────────────────────────────────────────────────────

func TestMSC_Referential_E2E_Caching_DeduplicationAndNegativeCaching(t *testing.T) {
	var mscLookupCount int32
	mockMSC := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		atomic.AddInt32(&mscLookupCount, 1)
		time.Sleep(50 * time.Millisecond) // Simulate network roundtrip latency

		w.Header().Set("Content-Type", "application/json")
		w.WriteHeader(http.StatusOK)
		w.Write([]byte(`{"vesselIMONumber": "9839438", "vesselName": "MSC ARINA"}`))
	}))
	defer mockMSC.Close()

	_, _, router := setupReferentialE2E(t, mockMSC.URL, 100)

	// Test: Thundering Herd Protection (10 concurrent requests for same uncached vessel)
	concurrency := 10
	var wg sync.WaitGroup
	wg.Add(concurrency)

	for i := 0; i < concurrency; i++ {
		go func() {
			defer wg.Done()
			req := httptest.NewRequest(http.MethodGet, "/api/v1/carriers/MSC/referential/vessels?q=9839438&live=true", nil)
			rec := httptest.NewRecorder()
			router.ServeHTTP(rec, req)
			assert.Equal(t, http.StatusOK, rec.Code)
		}()
	}

	wg.Wait()

	// Upstream MSC endpoint should have been invoked exactly ONCE thanks to singleflight deduplication
	assert.Equal(t, int32(1), atomic.LoadInt32(&mscLookupCount), "Deduplication must execute upstream fetch only once for concurrent requests")
}

// ─────────────────────────────────────────────────────────────────────────────
// Test Suite 9: Error Handling, Retries & Upstream Resilience
// ─────────────────────────────────────────────────────────────────────────────

func TestMSC_Referential_E2E_ErrorHandling_StatusTranslationAndRetries(t *testing.T) {
	var transientCalls int32
	mockTransientMSC := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		calls := atomic.AddInt32(&transientCalls, 1)
		if calls == 1 {
			// First call fails with transient 503
			w.WriteHeader(http.StatusServiceUnavailable)
			w.Write([]byte(`{"error": "Upstream service temporarily overloaded"}`))
			return
		}
		// Second call succeeds after backoff retry
		w.Header().Set("Content-Type", "application/json")
		w.WriteHeader(http.StatusOK)
		w.Write([]byte(`[{"description": "Recovered activity", "dcsaSetup": {"eventType": "EQUIPMENT"}}]`))
	}))
	defer mockTransientMSC.Close()

	_, _, router := setupReferentialE2E(t, mockTransientMSC.URL, 100)

	// Trigger sync which will encounter transient 503 and retry
	req := httptest.NewRequest(http.MethodPost, "/api/v1/carriers/MSC/referential/equipment-activities/sync", nil)
	rec := httptest.NewRecorder()
	router.ServeHTTP(rec, req)

	assert.Equal(t, http.StatusOK, rec.Code)
	assert.Equal(t, int32(2), atomic.LoadInt32(&transientCalls), "Provider should retry on transient 503 and succeed")
}

// ─────────────────────────────────────────────────────────────────────────────
// Test Suite 10: Performance & Latency Benchmarks
// ─────────────────────────────────────────────────────────────────────────────

func BenchmarkMSC_Referential_CacheHit(b *testing.B) {
	repo := newReferentialMemoryRepo()
	svc := carrierService.NewCarrierService(repo, testEncryptionKey)

	// Seed cache
	vessel := domain.Vessel{
		VesselImoNumber: "9839438",
		VesselName:      "MSC ARINA",
	}
	repo.UpsertVessels(context.Background(), "MSC", []domain.Vessel{vessel})

	b.ResetTimer()
	b.RunParallel(func(pb *testing.PB) {
		for pb.Next() {
			_, err := svc.GetVessel(context.Background(), 100, "MSC", "9839438")
			if err != nil {
				b.Fatalf("failed to get vessel from cache: %v", err)
			}
		}
	})
}
