package carrier_test

import (
	"context"
	"testing"
	"time"

	"github.com/DATA-DOG/go-sqlmock"
	"github.com/jmoiron/sqlx"
	"github.com/stretchr/testify/assert"
	"github.com/stretchr/testify/require"

	"github.com/freel/backend/internal/carrier/domain"
	carrierRepo "github.com/freel/backend/internal/carrier/repository"
)

func setupConsumptionRepoTestDB(t *testing.T) (*sqlx.DB, sqlmock.Sqlmock, carrierRepo.CarrierRepository) {
	mockDB, mock, err := sqlmock.New()
	require.NoError(t, err)

	db := sqlx.NewDb(mockDB, "sqlmock")
	repo := carrierRepo.NewCarrierRepository(db)
	return db, mock, repo
}

func TestConsumptionRepository_SaveConsumptionSnapshot(t *testing.T) {
	db, mock, repo := setupConsumptionRepoTestDB(t)
	defer db.Close()

	startDate := "2026-11-01"
	endDate := "2026-11-04"
	caller := "LogisticsHQ-Core"
	clientID := "msc-client-guid"

	snapshot := &domain.ConsumptionSnapshotRecord{
		OrgID:              1001,
		CarrierCode:        "MSC",
		ReportingSource:    domain.SourceProviderReported,
		Period:             domain.PeriodCustom,
		StartDate:          &startDate,
		EndDate:            &endDate,
		TotalRequests:      150,
		SuccessfulRequests: 140,
		FailedRequests:     10,
		SuccessPercentage:  93.33,
		ErrorPercentage:    6.67,
		SyncStatus:         "SUCCESS",
		FetchedAt:          time.Now().UTC(),
		Endpoints: []domain.APIEndpointMetricRecord{
			{
				APIName:           "TrackAndTrace",
				ClientID:          &clientID,
				Caller:            &caller,
				TotalCount:        100,
				SuccessCount:      95,
				FailedCount:       5,
				SuccessPercentage: 95.0,
				ErrorPercentage:   5.0,
			},
			{
				APIName:           "Booking",
				TotalCount:        50,
				SuccessCount:      45,
				FailedCount:       5,
				SuccessPercentage: 90.0,
				ErrorPercentage:   10.0,
			},
		},
	}

	mock.ExpectBegin()
	mock.ExpectExec("INSERT INTO carrier_consumption_snapshots").
		WithArgs(
			snapshot.OrgID,
			snapshot.CarrierCode,
			string(snapshot.ReportingSource),
			string(snapshot.Period),
			snapshot.StartDate,
			snapshot.EndDate,
			snapshot.TotalRequests,
			snapshot.SuccessfulRequests,
			snapshot.FailedRequests,
			snapshot.SuccessPercentage,
			snapshot.ErrorPercentage,
			snapshot.SyncStatus,
			snapshot.LastError,
			snapshot.RawPayload,
			snapshot.FetchedAt,
		).
		WillReturnResult(sqlmock.NewResult(55, 1))

	mock.ExpectExec("DELETE FROM carrier_consumption_endpoint_metrics WHERE snapshot_id = ?").
		WithArgs(int64(55)).
		WillReturnResult(sqlmock.NewResult(0, 0))

	mock.ExpectPrepare("INSERT INTO carrier_consumption_endpoint_metrics").
		ExpectExec().
		WithArgs(
			int64(55),
			snapshot.OrgID,
			snapshot.CarrierCode,
			"TrackAndTrace",
			snapshot.Endpoints[0].ClientID,
			snapshot.Endpoints[0].Caller,
			int64(100),
			int64(95),
			int64(5),
			95.0,
			5.0,
		).
		WillReturnResult(sqlmock.NewResult(1, 1))

	mock.ExpectExec("INSERT INTO carrier_consumption_endpoint_metrics").
		WithArgs(
			int64(55),
			snapshot.OrgID,
			snapshot.CarrierCode,
			"Booking",
			nil,
			nil,
			int64(50),
			int64(45),
			int64(5),
			90.0,
			10.0,
		).
		WillReturnResult(sqlmock.NewResult(2, 1))

	mock.ExpectCommit()

	err := repo.SaveConsumptionSnapshot(context.Background(), snapshot)
	require.NoError(t, err)
	assert.Equal(t, int64(55), snapshot.ID)
	assert.NoError(t, mock.ExpectationsWereMet())
}

func TestConsumptionRepository_GetConsumptionSnapshot(t *testing.T) {
	db, mock, repo := setupConsumptionRepoTestDB(t)
	defer db.Close()

	now := time.Now().UTC()
	startDate := "2026-11-01"
	endDate := "2026-11-04"

	snapCols := []string{
		"id", "org_id", "carrier_code", "reporting_source", "period", "start_date", "end_date",
		"total_requests", "successful_requests", "failed_requests", "success_percentage",
		"error_percentage", "sync_status", "last_error", "raw_payload", "fetched_at", "created_at", "updated_at",
	}

	snapRows := sqlmock.NewRows(snapCols).AddRow(
		int64(77), int64(1001), "MSC", "PROVIDER_REPORTED", "CUSTOM", startDate, endDate,
		int64(200), int64(180), int64(20), 90.0, 10.0, "SUCCESS", nil, nil, now, now, now,
	)

	mock.ExpectQuery("SELECT id, org_id, carrier_code, reporting_source, period, start_date, end_date").
		WithArgs(int64(1001), "MSC", "PROVIDER_REPORTED", "CUSTOM", &startDate, &startDate, &endDate, &endDate).
		WillReturnRows(snapRows)

	epCols := []string{
		"id", "snapshot_id", "org_id", "carrier_code", "api_name", "client_id", "caller",
		"total_count", "success_count", "failed_count", "success_percentage", "error_percentage", "created_at",
	}
	epRows := sqlmock.NewRows(epCols).AddRow(
		int64(1), int64(77), int64(1001), "MSC", "TrackAndTrace", "guid-1", "Postman",
		int64(200), int64(180), int64(20), 90.0, 10.0, now,
	)

	mock.ExpectQuery("SELECT id, snapshot_id, org_id, carrier_code, api_name, client_id, caller").
		WithArgs(int64(77)).
		WillReturnRows(epRows)

	record, err := repo.GetConsumptionSnapshot(context.Background(), 1001, "MSC", domain.SourceProviderReported, domain.PeriodCustom, &startDate, &endDate)
	require.NoError(t, err)
	require.NotNil(t, record)

	assert.Equal(t, int64(77), record.ID)
	assert.Equal(t, int64(200), record.TotalRequests)
	assert.Len(t, record.Endpoints, 1)
	assert.Equal(t, "TrackAndTrace", record.Endpoints[0].APIName)
	assert.NoError(t, mock.ExpectationsWereMet())
}

func TestConsumptionRepository_ListEndpointMetrics(t *testing.T) {
	db, mock, repo := setupConsumptionRepoTestDB(t)
	defer db.Close()

	now := time.Now().UTC()
	epCols := []string{
		"id", "snapshot_id", "org_id", "carrier_code", "api_name", "client_id", "caller",
		"total_count", "success_count", "failed_count", "success_percentage", "error_percentage", "created_at",
	}
	epRows := sqlmock.NewRows(epCols).
		AddRow(int64(1), int64(10), int64(500), "MSC", "TrackAndTrace", "guid-1", "App", int64(80), int64(80), int64(0), 100.0, 0.0, now).
		AddRow(int64(2), int64(10), int64(500), "MSC", "Booking", "guid-1", "App", int64(40), int64(35), int64(5), 87.5, 12.5, now)

	mock.ExpectQuery("SELECT e.id AS id, e.snapshot_id AS snapshot_id").
		WithArgs(int64(500), "MSC").
		WillReturnRows(epRows)

	metrics, err := repo.ListEndpointMetrics(context.Background(), 500, domain.ConsumptionFilter{
		Carrier: "MSC",
	})
	require.NoError(t, err)
	assert.Len(t, metrics, 2)
	assert.Equal(t, "TrackAndTrace", metrics[0].APIName)
	assert.Equal(t, "Booking", metrics[1].APIName)
	assert.NoError(t, mock.ExpectationsWereMet())
}

func TestConsumptionRepository_SyncMetadata(t *testing.T) {
	db, mock, repo := setupConsumptionRepoTestDB(t)
	defer db.Close()

	now := time.Now().UTC()

	// 1. Update Sync Metadata
	mock.ExpectExec("INSERT INTO carrier_consumption_sync_metadata").
		WithArgs(int64(300), "MSC", "PROVIDER_REPORTED", "SUCCESS", &now, nil).
		WillReturnResult(sqlmock.NewResult(1, 1))

	err := repo.UpdateConsumptionSyncMetadata(context.Background(), &domain.ConsumptionSyncMetadataRecord{
		OrgID:           300,
		CarrierCode:     "MSC",
		ReportingSource: domain.SourceProviderReported,
		Status:          "SUCCESS",
		LastSyncedAt:    &now,
	})
	require.NoError(t, err)

	// 2. Get Sync Metadata
	metaCols := []string{"id", "org_id", "carrier_code", "reporting_source", "status", "last_synced_at", "last_error", "created_at", "updated_at"}
	metaRows := sqlmock.NewRows(metaCols).AddRow(int64(1), int64(300), "MSC", "PROVIDER_REPORTED", "SUCCESS", now, nil, now, now)

	mock.ExpectQuery("SELECT id, org_id, carrier_code, reporting_source, status, last_synced_at, last_error").
		WithArgs(int64(300), "MSC", "PROVIDER_REPORTED").
		WillReturnRows(metaRows)

	meta, err := repo.GetConsumptionSyncMetadata(context.Background(), 300, "MSC", domain.SourceProviderReported)
	require.NoError(t, err)
	require.NotNil(t, meta)
	assert.Equal(t, "SUCCESS", meta.Status)
	assert.Equal(t, "MSC", meta.CarrierCode)

	assert.NoError(t, mock.ExpectationsWereMet())
}
