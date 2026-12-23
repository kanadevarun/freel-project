package carrier_test

import (
	"context"
	"fmt"
	"net/http"
	"net/http/httptest"
	"testing"

	"github.com/stretchr/testify/assert"
	"github.com/stretchr/testify/require"

	"github.com/freel/backend/internal/carrier/domain"
	carrierRepo "github.com/freel/backend/internal/carrier/repository"
	carrierService "github.com/freel/backend/internal/carrier/service"
	"github.com/freel/backend/internal/common/crypto"
)

// mockAggregationRepo implements CarrierRepository for service & aggregation testing.
type mockAggregationRepo struct {
	carrierRepo.CarrierRepository
	integrations []domain.CarrierIntegration
	snapshots    map[string]*domain.ConsumptionSnapshotRecord
	syncMeta     map[string]*domain.ConsumptionSyncMetadataRecord
	syncJobs     []domain.IntegrationSyncJob
}

func newMockAggregationRepo() *mockAggregationRepo {
	return &mockAggregationRepo{
		snapshots: make(map[string]*domain.ConsumptionSnapshotRecord),
		syncMeta:  make(map[string]*domain.ConsumptionSyncMetadataRecord),
	}
}

func (m *mockAggregationRepo) ListIntegrations(ctx context.Context, orgID int64) ([]domain.CarrierIntegration, error) {
	var res []domain.CarrierIntegration
	for _, ci := range m.integrations {
		if ci.OrgID == orgID {
			res = append(res, ci)
		}
	}
	return res, nil
}

func (m *mockAggregationRepo) GetIntegrationBySCAC(ctx context.Context, orgID int64, scac string, env domain.Environment) (*domain.CarrierIntegration, error) {
	for _, ci := range m.integrations {
		if ci.OrgID == orgID && ci.CarrierSCAC == scac && ci.Environment == env {
			return &ci, nil
		}
	}
	return nil, carrierRepo.ErrNotFound
}

func (m *mockAggregationRepo) ListSyncJobs(ctx context.Context, orgID int64, filter domain.SyncHistoryFilter) ([]domain.IntegrationSyncJob, int, error) {
	return m.syncJobs, len(m.syncJobs), nil
}

func (m *mockAggregationRepo) SaveConsumptionSnapshot(ctx context.Context, snapshot *domain.ConsumptionSnapshotRecord) error {
	key := fmt.Sprintf("%d:%s:%s:%s", snapshot.OrgID, snapshot.CarrierCode, snapshot.ReportingSource, snapshot.Period)
	m.snapshots[key] = snapshot
	return nil
}

func (m *mockAggregationRepo) GetConsumptionSnapshot(ctx context.Context, orgID int64, carrierCode string, source domain.ReportingSource, period domain.ConsumptionPeriod, startDate, endDate *string) (*domain.ConsumptionSnapshotRecord, error) {
	key := fmt.Sprintf("%d:%s:%s:%s", orgID, carrierCode, source, period)
	if s, ok := m.snapshots[key]; ok {
		return s, nil
	}
	return nil, carrierRepo.ErrNotFound
}

func (m *mockAggregationRepo) ListConsumptionSnapshots(ctx context.Context, orgID int64, filter domain.ConsumptionFilter) ([]domain.ConsumptionSnapshotRecord, error) {
	var list []domain.ConsumptionSnapshotRecord
	for _, s := range m.snapshots {
		if s.OrgID == orgID {
			if filter.Carrier == "" || filter.Carrier == s.CarrierCode {
				list = append(list, *s)
			}
		}
	}
	return list, nil
}

func (m *mockAggregationRepo) ListEndpointMetrics(ctx context.Context, orgID int64, filter domain.ConsumptionFilter) ([]domain.APIEndpointMetricRecord, error) {
	var list []domain.APIEndpointMetricRecord
	for _, s := range m.snapshots {
		if s.OrgID == orgID {
			if filter.Carrier == "" || filter.Carrier == s.CarrierCode {
				list = append(list, s.Endpoints...)
			}
		}
	}
	return list, nil
}

func (m *mockAggregationRepo) UpdateConsumptionSyncMetadata(ctx context.Context, meta *domain.ConsumptionSyncMetadataRecord) error {
	key := fmt.Sprintf("%d:%s:%s", meta.OrgID, meta.CarrierCode, meta.ReportingSource)
	m.syncMeta[key] = meta
	return nil
}

func (m *mockAggregationRepo) GetConsumptionSyncMetadata(ctx context.Context, orgID int64, carrierCode string, source domain.ReportingSource) (*domain.ConsumptionSyncMetadataRecord, error) {
	key := fmt.Sprintf("%d:%s:%s", orgID, carrierCode, source)
	if meta, ok := m.syncMeta[key]; ok {
		return meta, nil
	}
	return nil, carrierRepo.ErrNotFound
}

func (m *mockAggregationRepo) ListConsumptionSyncMetadata(ctx context.Context, orgID int64) ([]domain.ConsumptionSyncMetadataRecord, error) {
	var list []domain.ConsumptionSyncMetadataRecord
	for _, meta := range m.syncMeta {
		if meta.OrgID == orgID {
			list = append(list, *meta)
		}
	}
	return list, nil
}

// ─────────────────────────────────────────────────────────────────────────────
// 1. Aggregation Calculations & Rule Verification
// ─────────────────────────────────────────────────────────────────────────────

func TestConsumptionAggregation_NeverAddPercentages(t *testing.T) {
	// Rule 1 & Rule 2: Verify that aggregate percentages are NEVER added together,
	// but strictly calculated from underlying counts: (total_success / total_requests) * 100.
	server := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		w.Header().Set("Content-Type", "application/json")
		w.WriteHeader(http.StatusOK)
		_, _ = w.Write([]byte(sampleMSCReportingResponseJSON))
	}))
	defer server.Close()

	repo := newMockAggregationRepo()

	// Carrier 1: MSC (79 success out of 112 requests = 70.54% success)
	mscName := "Mediterranean Shipping Company"
	mscCreds, _ := crypto.Encrypt(fmt.Sprintf(`{"base_url": "%s", "api_key": "test-key"}`, server.URL), testMasterEncryptionKey)
	repo.integrations = append(repo.integrations, domain.CarrierIntegration{
		ID:                   1,
		OrgID:                100,
		CarrierSCAC:          "MSC",
		CarrierName:          &mscName,
		IsEnabled:            true,
		Environment:          domain.EnvProduction,
		EncryptedCredentials: &mscCreds,
	})

	// Carrier 2: Maersk (Observed internal: 15 success, 5 failed out of 20 = 75.0% success)
	maerskName := "Maersk Line"
	maerskCreds, _ := crypto.Encrypt(`{"api_key": "maersk-key"}`, testMasterEncryptionKey)
	repo.integrations = append(repo.integrations, domain.CarrierIntegration{
		ID:                   2,
		OrgID:                100,
		CarrierSCAC:          "MAEU",
		CarrierName:          &maerskName,
		IsEnabled:            true,
		Environment:          domain.EnvProduction,
		EncryptedCredentials: &maerskCreds,
	})

	repo.syncJobs = []domain.IntegrationSyncJob{
		{ID: 1, OrgID: 100, Operation: domain.SyncOpTracking, RecordsProcessed: 15, RecordsCreated: 15, RecordsFailed: 0},
		{ID: 2, OrgID: 100, Operation: domain.SyncOpTracking, RecordsProcessed: 5, RecordsCreated: 0, RecordsFailed: 5},
	}

	svc := carrierService.NewCarrierService(repo, testMasterEncryptionKey)

	overview, err := svc.GetConsumptionOverview(context.Background(), 100, domain.ConsumptionFilter{
		Period: domain.PeriodToday,
		Source: domain.SourceProviderReported,
	})
	require.NoError(t, err)
	require.NotNil(t, overview)

	// MSC: 112 total (79 success, 33 failed)
	// Maersk: 20 total (15 success, 5 failed)
	// Expected Total = 112 + 20 = 132 requests
	// Expected Success = 79 + 15 = 94 requests
	// Expected Failed = 33 + 5 = 38 requests
	assert.Equal(t, int64(132), overview.TotalRequests)
	assert.Equal(t, int64(94), overview.SuccessfulRequests)
	assert.Equal(t, int64(38), overview.FailedRequests)

	// Mathematical check: (94 / 132) * 100 = 71.21%
	// If percentages were naively added: 70.54% + 75.0% = 145.54% (WRONG!)
	// If percentages were averaged: (70.54 + 75.0) / 2 = 72.77% (WRONG, counts are weighted differently!)
	expectedSuccessRate := 71.21
	expectedErrorRate := 28.79
	assert.Equal(t, expectedSuccessRate, overview.SuccessPercentage, "Must calculate percentage from underlying counts, not sum/average")
	assert.Equal(t, expectedErrorRate, overview.ErrorPercentage, "Must calculate error rate from underlying counts")
}

func TestConsumptionAggregation_ZeroDivisionProtection(t *testing.T) {
	server := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		w.Header().Set("Content-Type", "application/json")
		w.WriteHeader(http.StatusOK)
		_, _ = w.Write([]byte(sampleMSCReportingEmptyJSON)) // 0 transactions
	}))
	defer server.Close()

	repo := newMockAggregationRepo()
	mscName := "Mediterranean Shipping Company"
	mscCreds, _ := crypto.Encrypt(fmt.Sprintf(`{"base_url": "%s", "api_key": "test-key"}`, server.URL), testMasterEncryptionKey)
	repo.integrations = append(repo.integrations, domain.CarrierIntegration{
		ID:                   1,
		OrgID:                200,
		CarrierSCAC:          "MSC",
		CarrierName:          &mscName,
		IsEnabled:            true,
		Environment:          domain.EnvProduction,
		EncryptedCredentials: &mscCreds,
	})

	svc := carrierService.NewCarrierService(repo, testMasterEncryptionKey)

	overview, err := svc.GetConsumptionOverview(context.Background(), 200, domain.ConsumptionFilter{
		Period: domain.PeriodToday,
	})
	require.NoError(t, err)
	assert.Equal(t, int64(0), overview.TotalRequests)
	assert.Equal(t, 0.0, overview.SuccessPercentage, "Zero requests must yield 0.0% without division-by-zero panics")
	assert.Equal(t, 0.0, overview.ErrorPercentage)
}

func TestConsumptionAggregation_GetConsumptionAPIBreakdown(t *testing.T) {
	server := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		w.Header().Set("Content-Type", "application/json")
		w.WriteHeader(http.StatusOK)
		_, _ = w.Write([]byte(sampleMSCReportingResponseJSON))
	}))
	defer server.Close()

	repo := newMockAggregationRepo()
	mscName := "Mediterranean Shipping Company"
	mscCreds, _ := crypto.Encrypt(fmt.Sprintf(`{"base_url": "%s", "api_key": "test-key"}`, server.URL), testMasterEncryptionKey)
	repo.integrations = append(repo.integrations, domain.CarrierIntegration{
		ID:                   1,
		OrgID:                300,
		CarrierSCAC:          "MSC",
		CarrierName:          &mscName,
		IsEnabled:            true,
		Environment:          domain.EnvProduction,
		EncryptedCredentials: &mscCreds,
	})

	svc := carrierService.NewCarrierService(repo, testMasterEncryptionKey)

	breakdown, err := svc.GetConsumptionAPIBreakdown(context.Background(), 300, domain.ConsumptionFilter{
		Carrier: "MSC",
		Period:  domain.PeriodToday,
	})
	require.NoError(t, err)
	require.NotNil(t, breakdown)

	assert.Equal(t, domain.PeriodToday, breakdown.Period)
	assert.Equal(t, int64(112), breakdown.TotalRequests)
	assert.Equal(t, 2, breakdown.TotalAPIs) // TrackAndTrace and MSCRoutingSailings

	// Verify TrackAndTrace item
	var foundTrack bool
	for _, api := range breakdown.APIs {
		if api.APIName == "TrackAndTrace" {
			foundTrack = true
			assert.Equal(t, int64(79), api.TotalRequests)
			assert.Equal(t, int64(79), api.SuccessfulRequests)
			assert.Equal(t, 100.0, api.SuccessPercentage)
			assert.Equal(t, 0.0, api.ErrorPercentage)
		}
	}
	assert.True(t, foundTrack)
}

func TestConsumptionAggregation_SyncCarrierConsumption_OnDemand(t *testing.T) {
	var networkCalls int
	server := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		networkCalls++
		w.Header().Set("Content-Type", "application/json")
		w.WriteHeader(http.StatusOK)
		_, _ = w.Write([]byte(sampleMSCReportingResponseJSON))
	}))
	defer server.Close()

	repo := newMockAggregationRepo()
	mscName := "Mediterranean Shipping Company"
	mscCreds, _ := crypto.Encrypt(fmt.Sprintf(`{"base_url": "%s", "api_key": "test-key"}`, server.URL), testMasterEncryptionKey)
	repo.integrations = append(repo.integrations, domain.CarrierIntegration{
		ID:                   1,
		OrgID:                400,
		CarrierSCAC:          "MSC",
		CarrierName:          &mscName,
		IsEnabled:            true,
		Environment:          domain.EnvProduction,
		EncryptedCredentials: &mscCreds,
	})

	svc := carrierService.NewCarrierService(repo, testMasterEncryptionKey)

	// Trigger on-demand synchronization
	syncResp, err := svc.SyncCarrierConsumption(context.Background(), 400, "MSC", domain.ConsumptionFilter{
		Period: domain.PeriodToday,
	})
	require.NoError(t, err)
	require.NotNil(t, syncResp)

	assert.Equal(t, "SUCCESS", syncResp.Status)
	assert.Equal(t, "MSC", syncResp.CarrierCode)
	assert.Equal(t, int64(112), syncResp.TotalRequests)
	assert.Equal(t, 1, networkCalls)

	// Verify sync metadata updated in repository
	meta, err := svc.GetConsumptionSyncStatus(context.Background(), 400, "MSC")
	require.NoError(t, err)
	require.Len(t, meta, 1)
	assert.Equal(t, "SUCCESS", meta[0].Status)
	assert.NotNil(t, meta[0].LastSyncedAt)

	// Verify snapshot persisted in database repository
	snapshotKey := "400:MSC:PROVIDER_REPORTED:TODAY"
	snap, exists := repo.snapshots[snapshotKey]
	require.True(t, exists)
	assert.Equal(t, int64(112), snap.TotalRequests)
	assert.Len(t, snap.Endpoints, 2)
}
