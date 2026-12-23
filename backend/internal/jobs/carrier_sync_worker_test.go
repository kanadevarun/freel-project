package jobs

import (
	"context"
	"fmt"
	"testing"

	"github.com/DATA-DOG/go-sqlmock"
	"github.com/freel/backend/internal/carrier/domain"
	carrierService "github.com/freel/backend/internal/carrier/service"
	"github.com/jmoiron/sqlx"
	"github.com/stretchr/testify/assert"
	"github.com/stretchr/testify/require"
)

// mockCarrierSyncService satisfies carrierService.CarrierService interface for worker tests.
type mockCarrierSyncService struct {
	carrierService.CarrierService
	syncNowFunc func(ctx context.Context, orgID int64, integrationID int64, req domain.SyncNowRequest) (*domain.IntegrationSyncJobView, error)
}

func (m *mockCarrierSyncService) SyncNow(ctx context.Context, orgID int64, integrationID int64, req domain.SyncNowRequest) (*domain.IntegrationSyncJobView, error) {
	if m.syncNowFunc != nil {
		return m.syncNowFunc(ctx, orgID, integrationID, req)
	}
	return nil, nil
}

func TestCarrierSyncWorker_ProcessDueIntegrations_ONE_Success(t *testing.T) {
	mockDB, mock, err := sqlmock.New()
	require.NoError(t, err)
	defer mockDB.Close()

	db := sqlx.NewDb(mockDB, "sqlmock")
	orgID := int64(1001)
	integrationID := int64(88)

	// 1. Mock query selecting due ONE integration
	mock.ExpectQuery("SELECT id, org_id, carrier_scac, failed_attempts FROM carrier_integrations WHERE is_active = 1").
		WillReturnRows(sqlmock.NewRows([]string{"id", "org_id", "carrier_scac", "failed_attempts"}).
			AddRow(integrationID, orgID, "ONEY", 0))

	// 2. Mock DB update on success: next_retry_time scheduled in 4 HOURS
	mock.ExpectExec("UPDATE carrier_integrations SET failed_attempts = 0, error_details = NULL, next_retry_time = DATE_ADD\\(NOW\\(\\), INTERVAL 4 HOUR\\), sync_status = 'Completed'").
		WithArgs(integrationID).
		WillReturnResult(sqlmock.NewResult(1, 1))

	var calledOrg, calledInt int64
	var calledOp string
	mockSvc := &mockCarrierSyncService{
		syncNowFunc: func(ctx context.Context, oID int64, iID int64, req domain.SyncNowRequest) (*domain.IntegrationSyncJobView, error) {
			calledOrg = oID
			calledInt = iID
			calledOp = req.Operation
			return &domain.IntegrationSyncJobView{Status: domain.SyncStatusSuccess}, nil
		},
	}

	worker := NewCarrierSyncWorker(db, mockSvc)
	worker.processDueIntegrations()

	assert.Equal(t, orgID, calledOrg)
	assert.Equal(t, integrationID, calledInt)
	assert.Equal(t, string(domain.SyncOpFullSync), calledOp)
	require.NoError(t, mock.ExpectationsWereMet())
}

func TestCarrierSyncWorker_ProcessDueIntegrations_ONE_BackoffOnFailure(t *testing.T) {
	mockDB, mock, err := sqlmock.New()
	require.NoError(t, err)
	defer mockDB.Close()

	db := sqlx.NewDb(mockDB, "sqlmock")
	orgID := int64(1001)
	integrationID := int64(88)

	// 1. Mock query selecting due ONE integration with 1 previous failure
	mock.ExpectQuery("SELECT id, org_id, carrier_scac, failed_attempts FROM carrier_integrations WHERE is_active = 1").
		WillReturnRows(sqlmock.NewRows([]string{"id", "org_id", "carrier_scac", "failed_attempts"}).
			AddRow(integrationID, orgID, "ONEY", 1))

	// 2. Mock DB update on failure: attempt 2 -> 5m * 2^1 = 10m backoff
	mock.ExpectExec("UPDATE carrier_integrations SET failed_attempts = \\?, error_details = \\?, next_retry_time = DATE_ADD\\(NOW\\(\\), INTERVAL \\? MINUTE\\)").
		WithArgs(2, "ONE Gateway Outage", 10, integrationID).
		WillReturnResult(sqlmock.NewResult(1, 1))

	mockSvc := &mockCarrierSyncService{
		syncNowFunc: func(ctx context.Context, oID int64, iID int64, req domain.SyncNowRequest) (*domain.IntegrationSyncJobView, error) {
			return nil, fmt.Errorf("ONE Gateway Outage")
		},
	}

	worker := NewCarrierSyncWorker(db, mockSvc)
	worker.processDueIntegrations()

	require.NoError(t, mock.ExpectationsWereMet())
}

func TestCarrierSyncWorker_Isolated_FromOtherCarriers(t *testing.T) {
	// Verify that if ONE sync fails, a subsequent MSC or Maersk integration continues processing
	mockDB, mock, err := sqlmock.New()
	require.NoError(t, err)
	defer mockDB.Close()

	db := sqlx.NewDb(mockDB, "sqlmock")

	// Query returns ONE (will fail) and MSC (will succeed)
	mock.ExpectQuery("SELECT id, org_id, carrier_scac, failed_attempts FROM carrier_integrations WHERE is_active = 1").
		WillReturnRows(sqlmock.NewRows([]string{"id", "org_id", "carrier_scac", "failed_attempts"}).
			AddRow(1, int64(100), "ONEY", 0).
			AddRow(2, int64(100), "MSCU", 0))

	// Update failure for ONE (ID 1)
	mock.ExpectExec("UPDATE carrier_integrations SET failed_attempts = \\?, error_details = \\?, next_retry_time = DATE_ADD\\(NOW\\(\\), INTERVAL \\? MINUTE\\)").
		WithArgs(1, "ONE 503 Service Unavailable", 5, int64(1)).
		WillReturnResult(sqlmock.NewResult(1, 1))

	// Update success for MSC (ID 2)
	mock.ExpectExec("UPDATE carrier_integrations SET failed_attempts = 0, error_details = NULL, next_retry_time = DATE_ADD\\(NOW\\(\\), INTERVAL 4 HOUR\\)").
		WithArgs(int64(2)).
		WillReturnResult(sqlmock.NewResult(1, 1))

	mockSvc := &mockCarrierSyncService{
		syncNowFunc: func(ctx context.Context, oID int64, iID int64, req domain.SyncNowRequest) (*domain.IntegrationSyncJobView, error) {
			if iID == 1 {
				return nil, fmt.Errorf("ONE 503 Service Unavailable")
			}
			return &domain.IntegrationSyncJobView{Status: domain.SyncStatusSuccess}, nil
		},
	}

	worker := NewCarrierSyncWorker(db, mockSvc)
	worker.processDueIntegrations()

	require.NoError(t, mock.ExpectationsWereMet())
}
