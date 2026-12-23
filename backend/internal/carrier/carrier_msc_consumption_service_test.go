package carrier_test

import (
	"context"
	"fmt"
	"net/http"
	"net/http/httptest"
	"sync"
	"sync/atomic"
	"testing"
	"time"

	"github.com/stretchr/testify/assert"
	"github.com/stretchr/testify/require"

	"github.com/freel/backend/internal/carrier/domain"
	carrierRepo "github.com/freel/backend/internal/carrier/repository"
	carrierService "github.com/freel/backend/internal/carrier/service"
	"github.com/freel/backend/internal/common/crypto"
)

const testMasterEncryptionKey = "test-master-encryption-key-32bytes"

type mockCarrierRepository struct {
	carrierRepo.CarrierRepository
	integrations []domain.CarrierIntegration
}

func (m *mockCarrierRepository) ListIntegrations(ctx context.Context, orgID int64) ([]domain.CarrierIntegration, error) {
	var result []domain.CarrierIntegration
	for _, ci := range m.integrations {
		if ci.OrgID == orgID {
			result = append(result, ci)
		}
	}
	return result, nil
}

func (m *mockCarrierRepository) GetIntegrationBySCAC(ctx context.Context, orgID int64, scac string, env domain.Environment) (*domain.CarrierIntegration, error) {
	for _, ci := range m.integrations {
		if ci.OrgID == orgID && ci.CarrierSCAC == scac && ci.Environment == env {
			return &ci, nil
		}
	}
	return nil, carrierRepo.ErrNotFound
}

func (m *mockCarrierRepository) ListSyncJobs(ctx context.Context, orgID int64, filter domain.SyncHistoryFilter) ([]domain.IntegrationSyncJob, int, error) {
	jobs := []domain.IntegrationSyncJob{
		{
			ID:               1,
			OrgID:            orgID,
			Operation:        domain.SyncOpTracking,
			Status:           domain.SyncStatusSuccess,
			RecordsProcessed: 15,
			RecordsCreated:   12,
			RecordsFailed:    0,
		},
		{
			ID:               2,
			OrgID:            orgID,
			Operation:        domain.SyncOpTracking,
			Status:           domain.SyncStatusFailed,
			RecordsProcessed: 5,
			RecordsFailed:    5,
		},
	}
	return jobs, len(jobs), nil
}

func (m *mockCarrierRepository) SaveConsumptionSnapshot(ctx context.Context, snapshot *domain.ConsumptionSnapshotRecord) error {
	return nil
}

func (m *mockCarrierRepository) GetConsumptionSnapshot(ctx context.Context, orgID int64, carrierCode string, source domain.ReportingSource, period domain.ConsumptionPeriod, startDate, endDate *string) (*domain.ConsumptionSnapshotRecord, error) {
	return nil, carrierRepo.ErrNotFound
}

func (m *mockCarrierRepository) ListConsumptionSnapshots(ctx context.Context, orgID int64, filter domain.ConsumptionFilter) ([]domain.ConsumptionSnapshotRecord, error) {
	return nil, nil
}

func (m *mockCarrierRepository) ListEndpointMetrics(ctx context.Context, orgID int64, filter domain.ConsumptionFilter) ([]domain.APIEndpointMetricRecord, error) {
	return nil, nil
}

func (m *mockCarrierRepository) UpdateConsumptionSyncMetadata(ctx context.Context, meta *domain.ConsumptionSyncMetadataRecord) error {
	return nil
}

func (m *mockCarrierRepository) GetConsumptionSyncMetadata(ctx context.Context, orgID int64, carrierCode string, source domain.ReportingSource) (*domain.ConsumptionSyncMetadataRecord, error) {
	return nil, carrierRepo.ErrNotFound
}

func (m *mockCarrierRepository) ListConsumptionSyncMetadata(ctx context.Context, orgID int64) ([]domain.ConsumptionSyncMetadataRecord, error) {
	return nil, nil
}

func TestCarrierService_GetCarrierConsumption_SuccessWithCache(t *testing.T) {
	var callCount int32
	server := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		atomic.AddInt32(&callCount, 1)
		w.Header().Set("Content-Type", "application/json")
		w.WriteHeader(http.StatusOK)
		_, _ = w.Write([]byte(sampleMSCReportingResponseJSON))
	}))
	defer server.Close()

	carrierName := "MSC Mediterranean Shipping Company"
	credsJSON := fmt.Sprintf(`{"base_url": "%s", "api_key": "test-key"}`, server.URL)
	encCreds, err := crypto.Encrypt(credsJSON, testMasterEncryptionKey)
	require.NoError(t, err)

	repo := &mockCarrierRepository{
		integrations: []domain.CarrierIntegration{
			{
				ID:                   1,
				OrgID:                100,
				CarrierSCAC:          "MSC",
				CarrierName:          &carrierName,
				IsEnabled:            true,
				Environment:          domain.EnvSandbox,
				EncryptedCredentials: &encCreds,
			},
		},
	}

	svc := carrierService.NewCarrierService(repo, testMasterEncryptionKey)

	filter := domain.ConsumptionFilter{
		Carrier: "MSC",
		Period:  domain.PeriodToday,
		Source:  domain.SourceProviderReported,
	}

	// First call -> Hits mock HTTP server
	report1, err := svc.GetCarrierConsumption(context.Background(), 100, "MSC", filter)
	require.NoError(t, err)
	require.NotNil(t, report1)
	assert.Equal(t, int32(1), atomic.LoadInt32(&callCount))
	assert.Equal(t, int64(112), report1.TotalRequests)

	// Second identical call -> Served from in-memory cache, HTTP server callCount unchanged
	report2, err := svc.GetCarrierConsumption(context.Background(), 100, "MSC", filter)
	require.NoError(t, err)
	require.NotNil(t, report2)
	assert.Equal(t, int32(1), atomic.LoadInt32(&callCount)) // zero additional network requests
	assert.Equal(t, report1.TotalRequests, report2.TotalRequests)
}

func TestCarrierService_GetCarrierConsumption_ObservedInternalMetrics(t *testing.T) {
	carrierName := "Maersk Line"
	encCreds, err := crypto.Encrypt(`{"api_key": "maersk-key"}`, testMasterEncryptionKey)
	require.NoError(t, err)

	repo := &mockCarrierRepository{
		integrations: []domain.CarrierIntegration{
			{
				ID:                   2,
				OrgID:                100,
				CarrierSCAC:          "MAEU",
				CarrierName:          &carrierName,
				IsEnabled:            true,
				Environment:          domain.EnvProduction,
				EncryptedCredentials: &encCreds,
			},
		},
	}

	svc := carrierService.NewCarrierService(repo, testMasterEncryptionKey)

	filter := domain.ConsumptionFilter{
		Carrier: "MAEU",
		Period:  domain.PeriodToday,
		Source:  domain.SourceObservedInternal,
	}

	report, err := svc.GetCarrierConsumption(context.Background(), 100, "MAEU", filter)
	require.NoError(t, err)
	require.NotNil(t, report)

	assert.Equal(t, "MAEU", report.CarrierCode)
	assert.Equal(t, domain.SourceObservedInternal, report.ReportingSource)
	assert.Equal(t, int64(20), report.TotalRequests) // 15 + 5 from mock sync jobs
	assert.Equal(t, int64(15), report.SuccessfulRequests)
	assert.Equal(t, int64(5), report.FailedRequests)
	assert.Equal(t, 75.0, report.SuccessPercentage)
	assert.Equal(t, 25.0, report.ErrorPercentage)
}

func TestCarrierService_GetConsumptionOverview_MultiCarrierAggregation(t *testing.T) {
	server := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		w.Header().Set("Content-Type", "application/json")
		w.WriteHeader(http.StatusOK)
		_, _ = w.Write([]byte(sampleMSCReportingResponseJSON))
	}))
	defer server.Close()

	mscName := "Mediterranean Shipping Company"
	maerskName := "Maersk Line"

	mscCredsJSON := fmt.Sprintf(`{"base_url": "%s", "api_key": "test-key"}`, server.URL)
	mscEncCreds, err := crypto.Encrypt(mscCredsJSON, testMasterEncryptionKey)
	require.NoError(t, err)

	maerskEncCreds, err := crypto.Encrypt(`{"api_key": "maersk-key"}`, testMasterEncryptionKey)
	require.NoError(t, err)

	repo := &mockCarrierRepository{
		integrations: []domain.CarrierIntegration{
			{
				ID:                   1,
				OrgID:                200,
				CarrierSCAC:          "MSC",
				CarrierName:          &mscName,
				IsEnabled:            true,
				Environment:          domain.EnvSandbox,
				EncryptedCredentials: &mscEncCreds,
			},
			{
				ID:                   2,
				OrgID:                200,
				CarrierSCAC:          "MAEU",
				CarrierName:          &maerskName,
				IsEnabled:            true,
				Environment:          domain.EnvProduction,
				EncryptedCredentials: &maerskEncCreds,
			},
		},
	}

	svc := carrierService.NewCarrierService(repo, testMasterEncryptionKey)

	overview, err := svc.GetConsumptionOverview(context.Background(), 200, domain.ConsumptionFilter{
		Period: domain.PeriodToday,
		Source: domain.SourceProviderReported,
	})
	require.NoError(t, err)
	require.NotNil(t, overview)

	assert.Equal(t, domain.PeriodToday, overview.Period)
	assert.Len(t, overview.CarrierSummaries, 2)
	assert.Greater(t, overview.TotalRequests, int64(0))
}

func TestCarrierService_DateValidation(t *testing.T) {
	repo := &mockCarrierRepository{}
	svc := carrierService.NewCarrierService(repo, "test-key")

	// Invalid period
	_, err := svc.GetCarrierConsumption(context.Background(), 100, "MSC", domain.ConsumptionFilter{
		Period: "INVALID_PERIOD",
	})
	require.Error(t, err)

	// Custom period missing start date
	_, err = svc.GetCarrierConsumption(context.Background(), 100, "MSC", domain.ConsumptionFilter{
		Period:  domain.PeriodCustom,
		EndDate: "2026-11-04",
	})
	require.Error(t, err)

	// Start date after end date
	_, err = svc.GetCarrierConsumption(context.Background(), 100, "MSC", domain.ConsumptionFilter{
		Period:    domain.PeriodCustom,
		StartDate: "2026-11-10",
		EndDate:   "2026-11-04",
	})
	require.Error(t, err)
}

func TestConsumptionCache_SingleflightDeduplication(t *testing.T) {
	cache := carrierService.NewConsumptionCache(true, 5*time.Minute)
	var executionCount int32

	var wg sync.WaitGroup
	concurrentCallers := 10

	for i := 0; i < concurrentCallers; i++ {
		wg.Add(1)
		go func() {
			defer wg.Done()
			_, _ = cache.Do("test-shared-key", func() (*domain.NormalizedConsumptionReport, error) {
				time.Sleep(50 * time.Millisecond) // simulate network latency
				atomic.AddInt32(&executionCount, 1)
				return &domain.NormalizedConsumptionReport{TotalRequests: 100}, nil
			})
		}()
	}

	wg.Wait()
	// Singleflight must ensure only 1 real network execution took place across all 10 callers
	assert.Equal(t, int32(1), atomic.LoadInt32(&executionCount))
}
