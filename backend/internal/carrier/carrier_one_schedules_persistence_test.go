package carrier_test

import (
	"context"
	"database/sql"
	"encoding/json"
	"net/http"
	"net/http/httptest"
	"sync/atomic"
	"testing"
	"time"

	"github.com/DATA-DOG/go-sqlmock"
	"github.com/freel/backend/internal/carrier/domain"
	carrierRepo "github.com/freel/backend/internal/carrier/repository"
	carrierService "github.com/freel/backend/internal/carrier/service"
	"github.com/freel/backend/internal/common/crypto"
	"github.com/jmoiron/sqlx"
	"github.com/stretchr/testify/assert"
	"github.com/stretchr/testify/require"
)

// =============================================================================
// Helper setup for ONE Commercial Schedules persistence & sync testing
// =============================================================================

func setupOneSchedulesTestEnvironment(t *testing.T) (*sqlx.DB, sqlmock.Sqlmock, carrierRepo.CarrierRepository, carrierService.CarrierService, string) {
	mockDB, mock, err := sqlmock.New()
	require.NoError(t, err)

	db := sqlx.NewDb(mockDB, "sqlmock")
	encKey := "TestCarrierKey32BytesLongSecret!"
	repo := carrierRepo.NewCarrierRepository(db)
	svc := carrierService.NewCarrierService(repo, encKey)
	svc.SetDB(db)

	return db, mock, repo, svc, encKey
}

func mockOneIntegrationRows(orgID, integrationID int64, encKey string, baseURL string) *sqlmock.Rows {
	creds := map[string]interface{}{
		"client_id":     "one-test-client-id",
		"client_secret": "one-test-client-secret",
		"api_key":       "one-test-api-key",
		"oauth_url":     baseURL + "/v1/oauth/accesstoken",
		"base_url":      baseURL,
	}
	credsJSON, _ := json.Marshal(creds)
	encryptedCreds, _ := crypto.Encrypt(string(credsJSON), encKey)
	capsJSON := `["COMMERCIAL_SCHEDULES", "TRACKING"]`

	return sqlmock.NewRows([]string{
		"id", "org_id", "carrier_provider_id", "carrier_scac", "carrier_name", "connection_method",
		"environment", "connection_status", "is_active", "credentials_json", "encrypted_credentials",
		"credential_mask", "capabilities", "config_options", "sync_status", "last_synced_at",
		"last_success_at", "last_failure_at", "last_error", "failed_attempts", "error_details",
		"next_retry_time", "created_at", "updated_at",
	}).AddRow(
		integrationID, orgID, nil, "ONEY", "Ocean Network Express", "API",
		"SANDBOX", "CONNECTED", true, nil, encryptedCreds,
		nil, capsJSON, nil, "IDLE", nil,
		nil, nil, nil, 0, nil,
		nil, time.Now(), time.Now(),
	)
}

// =============================================================================
// 1. Persistence Tests: Point-to-Point Routes
// =============================================================================

func TestOneCommercialSchedules_Persistence_P2PRoutes_InsertAndUpsert(t *testing.T) {
	db, mock, repo, _, _ := setupOneSchedulesTestEnvironment(t)
	defer db.Close()
	ctx := context.Background()
	orgID := int64(101)

	// Sample nested solution payload
	sampleSolutions := []domain.PointToPointRouteSolution{
		{
			SolutionNumber: 1,
			TransitTime:    float64Ptr(14.5),
			PlaceOfReceipt: domain.SchedulePlace{
				DateTime: "2026-11-15T08:00:00Z",
				Location: domain.ScheduleLocation{UNLocationCode: "DEFBG"},
			},
			PlaceOfDelivery: domain.SchedulePlace{
				DateTime: "2026-11-29T18:00:00Z",
				Location: domain.ScheduleLocation{UNLocationCode: "BEANR"},
			},
			Legs: []domain.ScheduleLeg{
				{
					SequenceNumber: 1,
					Transport: domain.ScheduleTransport{
						ModeOfTransport: "VESSEL",
						Vessel: &domain.VesselDetails{
							VesselIMONumber: "9792682",
							Name:            "ONE APUS",
						},
					},
					Departure: domain.SchedulePlace{
						DateTime: "2026-11-15T12:00:00Z",
						Location: domain.ScheduleLocation{UNLocationCode: "DEFBG"},
					},
					Arrival: domain.SchedulePlace{
						DateTime: "2026-11-29T18:00:00Z",
						Location: domain.ScheduleLocation{UNLocationCode: "BEANR"},
					},
				},
			},
		},
	}
	solJSON, _ := json.Marshal(sampleSolutions)

	rec := &domain.CarrierPointToPointRouteRecord{
		OrgID:            orgID,
		CarrierCode:      "ONE",
		CarrierSCAC:      "ONEY",
		PlaceOfReceipt:   "DEFBG",
		PlaceOfDelivery:  "BEANR",
		TotalSolutions:   1,
		Solutions:        sampleSolutions,
		SolutionsPayload: string(solJSON),
		SyncStatus:       domain.DataStatusFresh,
		FetchedAt:        time.Now().UTC(),
	}

	// 1. Expect INSERT ... ON DUPLICATE KEY UPDATE
	mock.ExpectExec("INSERT INTO carrier_schedule_point_to_point_routes").
		WithArgs(
			orgID,
			rec.CarrierIntegrationID,
			"ONE",
			"ONEY",
			"DEFBG",
			"BEANR",
			rec.DepartureStartDate,
			rec.DepartureEndDate,
			rec.ArrivalStartDate,
			rec.ArrivalEndDate,
			rec.ReceiptTypeAtOrigin,
			rec.DeliveryTypeAtDestination,
			1,
			string(solJSON),
			domain.DataStatusFresh,
			rec.LastError,
			rec.FetchedAt,
		).
		WillReturnResult(sqlmock.NewResult(1, 1))

	err := repo.SavePointToPointRoutes(ctx, rec)
	require.NoError(t, err)

	// 2. Expect GetPointToPointRoutes retrieval
	p2pRows := sqlmock.NewRows([]string{
		"id", "org_id", "carrier_integration_id", "carrier_code", "carrier_scac",
		"place_of_receipt", "place_of_delivery", "departure_start_date", "departure_end_date",
		"arrival_start_date", "arrival_end_date", "receipt_type_at_origin", "delivery_type_at_destination",
		"total_solutions", "solutions_payload", "sync_status", "last_error", "fetched_at", "created_at", "updated_at",
	}).AddRow(
		int64(1), orgID, nil, "ONE", "ONEY",
		"DEFBG", "BEANR", nil, nil,
		nil, nil, nil, nil,
		1, string(solJSON), domain.DataStatusFresh, nil, rec.FetchedAt, time.Now(), time.Now(),
	)

	mock.ExpectQuery("SELECT (.+) FROM carrier_schedule_point_to_point_routes WHERE org_id = \\? AND carrier_code = \\? AND place_of_receipt = \\? AND place_of_delivery = \\?").
		WithArgs(orgID, "ONE", "DEFBG", "BEANR").
		WillReturnRows(p2pRows)

	retrieved, err := repo.GetPointToPointRoutes(ctx, orgID, "ONE", "DEFBG", "BEANR")
	require.NoError(t, err)
	require.NotNil(t, retrieved)
	assert.Equal(t, "DEFBG", retrieved.PlaceOfReceipt)
	assert.Equal(t, "BEANR", retrieved.PlaceOfDelivery)
	assert.Equal(t, 1, len(retrieved.Solutions))
	assert.Equal(t, "ONE APUS", retrieved.Solutions[0].Legs[0].Transport.Vessel.Name)
	assert.Equal(t, "9792682", retrieved.Solutions[0].Legs[0].Transport.Vessel.VesselIMONumber)

	require.NoError(t, mock.ExpectationsWereMet())
}

// =============================================================================
// 2. Persistence Tests: Port Schedules
// =============================================================================

func TestOneCommercialSchedules_Persistence_PortSchedules(t *testing.T) {
	db, mock, repo, _, _ := setupOneSchedulesTestEnvironment(t)
	defer db.Close()
	ctx := context.Background()
	orgID := int64(101)

	samplePortSchedules := []domain.PortSchedule{
		{
			Location: domain.ScheduleLocation{UNLocationCode: "NLRTM"},
			VesselSchedules: []domain.PortScheduleVesselSchedule{
				{
					Vessel: domain.VesselDetails{
						VesselIMONumber: "9792682",
						Name:            "ONE APUS",
					},
					IsDummyVessel: false,
				},
			},
		},
	}
	portJSON, _ := json.Marshal(samplePortSchedules)

	rec := &domain.CarrierPortScheduleRecord{
		OrgID:              orgID,
		CarrierCode:        "ONE",
		CarrierSCAC:        "ONEY",
		UNLocationCode:     "NLRTM",
		ScheduleDate:       "2026-11-15",
		TotalPortSchedules: 1,
		Schedules:          samplePortSchedules,
		SchedulesPayload:   string(portJSON),
		SyncStatus:         domain.DataStatusFresh,
		FetchedAt:          time.Now().UTC(),
	}

	// 1. Expect INSERT ... ON DUPLICATE KEY UPDATE
	mock.ExpectExec("INSERT INTO carrier_schedule_port_schedules").
		WithArgs(
			orgID,
			rec.CarrierIntegrationID,
			"ONE",
			"ONEY",
			"NLRTM",
			"2026-11-15",
			1,
			string(portJSON),
			domain.DataStatusFresh,
			rec.LastError,
			rec.FetchedAt,
		).
		WillReturnResult(sqlmock.NewResult(1, 1))

	err := repo.SavePortSchedules(ctx, rec)
	require.NoError(t, err)

	// 2. Expect GetPortSchedules retrieval
	portRows := sqlmock.NewRows([]string{
		"id", "org_id", "carrier_integration_id", "carrier_code", "carrier_scac",
		"un_location_code", "schedule_date", "total_port_schedules",
		"schedules_payload", "sync_status", "last_error", "fetched_at", "created_at", "updated_at",
	}).AddRow(
		int64(1), orgID, nil, "ONE", "ONEY",
		"NLRTM", "2026-11-15", 1,
		string(portJSON), domain.DataStatusFresh, nil, rec.FetchedAt, time.Now(), time.Now(),
	)

	mock.ExpectQuery("SELECT (.+) FROM carrier_schedule_port_schedules WHERE org_id = \\? AND carrier_code = \\? AND un_location_code = \\? AND schedule_date = \\?").
		WithArgs(orgID, "ONE", "NLRTM", "2026-11-15").
		WillReturnRows(portRows)

	retrieved, err := repo.GetPortSchedules(ctx, orgID, "ONE", "NLRTM", "2026-11-15")
	require.NoError(t, err)
	require.NotNil(t, retrieved)
	assert.Equal(t, "NLRTM", retrieved.UNLocationCode)
	assert.Equal(t, "2026-11-15", retrieved.ScheduleDate)
	assert.Equal(t, 1, len(retrieved.Schedules))

	require.NoError(t, mock.ExpectationsWereMet())
}

// =============================================================================
// 3. Persistence Tests: Vessel Schedules
// =============================================================================

func TestOneCommercialSchedules_Persistence_VesselSchedules(t *testing.T) {
	db, mock, repo, _, _ := setupOneSchedulesTestEnvironment(t)
	defer db.Close()
	ctx := context.Background()
	orgID := int64(101)

	sampleVesselSched := []domain.CommercialServiceSchedule{
		{
			CarrierServiceName: "Asia-Europe Express",
			VesselSchedules: []domain.CommercialVesselSchedule{
				{
					Vessel: domain.VesselDetails{
						VesselIMONumber: "9792682",
						Name:            "ONE APUS",
					},
					TransportCalls: []domain.ScheduleTransportCall{
						{
							Location: domain.ScheduleLocation{UNLocationCode: "BEANR"},
							Timestamps: []domain.ScheduleTimestamp{
								{EventTypeCode: "ARRI", EventClassifierCode: "PLN", EventDateTime: "2026-11-20T10:00:00Z"},
							},
						},
					},
				},
			},
		},
	}
	vesselJSON, _ := json.Marshal(sampleVesselSched)
	imo := "9792682"
	name := "ONE APUS"

	rec := &domain.CarrierVesselScheduleRecord{
		OrgID:            orgID,
		CarrierCode:      "ONE",
		CarrierSCAC:      "ONEY",
		VesselIMONumber:  &imo,
		VesselName:       &name,
		SearchQueryKey:   "imo:9792682",
		TotalSchedules:   1,
		Schedules:        sampleVesselSched,
		SchedulesPayload: string(vesselJSON),
		SyncStatus:       domain.DataStatusFresh,
		FetchedAt:        time.Now().UTC(),
	}

	// 1. Expect SaveVesselSchedules INSERT ... ON DUPLICATE KEY UPDATE
	mock.ExpectExec("INSERT INTO carrier_schedule_vessel_schedules").
		WithArgs(
			orgID,
			rec.CarrierIntegrationID,
			"ONE",
			"ONEY",
			&imo,
			&name,
			rec.CarrierServiceCode,
			rec.StartDate,
			rec.EndDate,
			"imo:9792682",
			1,
			string(vesselJSON),
			domain.DataStatusFresh,
			rec.LastError,
			rec.FetchedAt,
		).
		WillReturnResult(sqlmock.NewResult(1, 1))

	err := repo.SaveVesselSchedules(ctx, rec)
	require.NoError(t, err)

	// 2. Expect GetVesselSchedules
	vRows := sqlmock.NewRows([]string{
		"id", "org_id", "carrier_integration_id", "carrier_code", "carrier_scac",
		"vessel_imo_number", "vessel_name", "carrier_service_code", "start_date", "end_date",
		"search_query_key", "total_schedules", "schedules_payload", "sync_status", "last_error",
		"fetched_at", "created_at", "updated_at",
	}).AddRow(
		int64(1), orgID, nil, "ONE", "ONEY",
		&imo, &name, nil, nil, nil,
		"imo:9792682", 1, string(vesselJSON), domain.DataStatusFresh, nil,
		rec.FetchedAt, time.Now(), time.Now(),
	)

	mock.ExpectQuery("SELECT (.+) FROM carrier_schedule_vessel_schedules WHERE org_id = \\? AND carrier_code = \\? AND search_query_key = \\?").
		WithArgs(orgID, "ONE", "imo:9792682").
		WillReturnRows(vRows)

	retrieved, err := repo.GetVesselSchedules(ctx, orgID, "ONE", "imo:9792682")
	require.NoError(t, err)
	require.NotNil(t, retrieved)
	assert.Equal(t, "imo:9792682", retrieved.SearchQueryKey)
	assert.Equal(t, 1, len(retrieved.Schedules))
	assert.Equal(t, "Asia-Europe Express", retrieved.Schedules[0].CarrierServiceName)

	require.NoError(t, mock.ExpectationsWereMet())
}

// =============================================================================
// 4. Persistence Tests: Metadata Tracking & Diagnostics
// =============================================================================

func TestOneCommercialSchedules_Persistence_SyncMetadata(t *testing.T) {
	db, mock, repo, _, _ := setupOneSchedulesTestEnvironment(t)
	defer db.Close()
	ctx := context.Background()
	orgID := int64(101)
	now := time.Now().UTC()

	meta := &domain.CarrierScheduleSyncMetadata{
		OrgID:        orgID,
		CarrierCode:  "ONE",
		ScheduleType: domain.ScheduleTypeP2PRoutes,
		Status:       domain.DataStatusFresh,
		RecordCount:  12,
		LastSyncedAt: &now,
	}

	// 1. Expect UpdateScheduleSyncMetadata INSERT ... ON DUPLICATE KEY UPDATE
	mock.ExpectExec("INSERT INTO carrier_schedule_sync_metadata").
		WithArgs(
			orgID,
			meta.CarrierIntegrationID,
			"ONE",
			domain.ScheduleTypeP2PRoutes,
			domain.DataStatusFresh,
			12,
			&now,
			meta.LastError,
			int64(0),
		).
		WillReturnResult(sqlmock.NewResult(1, 1))

	err := repo.UpdateScheduleSyncMetadata(ctx, meta)
	require.NoError(t, err)

	// 2. Expect GetScheduleSyncMetadata
	metaRows := sqlmock.NewRows([]string{
		"id", "org_id", "carrier_integration_id", "carrier_code", "schedule_type",
		"status", "record_count", "last_synced_at", "last_error", "sync_duration_ms", "created_at", "updated_at",
	}).AddRow(
		int64(1), orgID, nil, "ONE", domain.ScheduleTypeP2PRoutes,
		domain.DataStatusFresh, 12, &now, nil, int64(0), now, now,
	)

	mock.ExpectQuery("SELECT (.+) FROM carrier_schedule_sync_metadata WHERE org_id = \\? AND carrier_code = \\? AND schedule_type = \\?").
		WithArgs(orgID, "ONE", domain.ScheduleTypeP2PRoutes).
		WillReturnRows(metaRows)

	retrieved, err := repo.GetScheduleSyncMetadata(ctx, orgID, "ONE", domain.ScheduleTypeP2PRoutes)
	require.NoError(t, err)
	require.NotNil(t, retrieved)
	assert.Equal(t, domain.DataStatusFresh, retrieved.Status)
	assert.Equal(t, 12, retrieved.RecordCount)

	require.NoError(t, mock.ExpectationsWereMet())
}

// =============================================================================
// 5. Tenant Isolation: Organizations Cannot Read or Modify Other Tenant Schedules
// =============================================================================

func TestOneCommercialSchedules_TenantIsolation_EnforcedAtDBLevel(t *testing.T) {
	db, mock, repo, _, _ := setupOneSchedulesTestEnvironment(t)
	defer db.Close()
	ctx := context.Background()

	orgA := int64(101)
	orgB := int64(202)

	// Org A searches for P2P routes: returns Org A's record
	mock.ExpectQuery("SELECT (.+) FROM carrier_schedule_point_to_point_routes WHERE org_id = \\? AND carrier_code = \\? AND place_of_receipt = \\? AND place_of_delivery = \\?").
		WithArgs(orgA, "ONE", "DEFBG", "BEANR").
		WillReturnRows(sqlmock.NewRows([]string{
			"id", "org_id", "carrier_integration_id", "carrier_code", "carrier_scac",
			"place_of_receipt", "place_of_delivery", "departure_start_date", "departure_end_date",
			"arrival_start_date", "arrival_end_date", "receipt_type_at_origin", "delivery_type_at_destination",
			"total_solutions", "solutions_payload", "sync_status", "last_error", "fetched_at", "created_at", "updated_at",
		}).AddRow(
			int64(1), orgA, nil, "ONE", "ONEY",
			"DEFBG", "BEANR", nil, nil,
			nil, nil, nil, nil,
			1, "[]", domain.DataStatusFresh, nil, time.Now(), time.Now(), time.Now(),
		))

	recA, errA := repo.GetPointToPointRoutes(ctx, orgA, "ONE", "DEFBG", "BEANR")
	require.NoError(t, errA)
	require.NotNil(t, recA)
	assert.Equal(t, orgA, recA.OrgID)

	// Org B searches for identical pair: returns ErrNotFound (sql.ErrNoRows)
	mock.ExpectQuery("SELECT (.+) FROM carrier_schedule_point_to_point_routes WHERE org_id = \\? AND carrier_code = \\? AND place_of_receipt = \\? AND place_of_delivery = \\?").
		WithArgs(orgB, "ONE", "DEFBG", "BEANR").
		WillReturnError(sql.ErrNoRows)

	recB, errB := repo.GetPointToPointRoutes(ctx, orgB, "ONE", "DEFBG", "BEANR")
	assert.ErrorIs(t, errB, carrierRepo.ErrNotFound)
	assert.Nil(t, recB)

	require.NoError(t, mock.ExpectationsWereMet())
}

// =============================================================================
// 6. Failure Preservation: Failed Provider Refreshes Never Erase Existing Data
// =============================================================================

func TestOneCommercialSchedules_FailureHandling_PreservesPreviousData(t *testing.T) {
	db, mock, _, svc, encKey := setupOneSchedulesTestEnvironment(t)
	defer db.Close()
	ctx := context.Background()
	orgID := int64(101)
	integrationID := int64(12)

	// Mock ONE API Server that fails with HTTP 503 Service Unavailable
	server := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		if r.URL.Path == "/v1/oauth/accesstoken" {
			w.Header().Set("Content-Type", "application/json")
			_, _ = w.Write([]byte(`{"access_token": "bearer-test-token", "token_type": "Bearer", "expires_in": "3599"}`))
			return
		}
		if r.URL.Path == "/v1/point-to-point-routes" {
			w.Header().Set("Content-Type", "application/json")
			w.WriteHeader(http.StatusServiceUnavailable)
			_, _ = w.Write([]byte(`{"httpStatusCode": 503, "message": "ONE Gateway Temporary Outage"}`))
			return
		}
		http.NotFound(w, r)
	}))
	defer server.Close()

	// 1. Mock DB Integration lookup
	mock.ExpectQuery("SELECT (.+) FROM carrier_integrations ci (.+) WHERE ci.org_id = \\? AND ci.id = \\?").
		WithArgs(orgID, integrationID).
		WillReturnRows(mockOneIntegrationRows(orgID, integrationID, encKey, server.URL))

	// 2. Mock existing DB record lookup (stale record fetched 14h ago)
	existingSol := []domain.PointToPointRouteSolution{
		{
			SolutionNumber: 1,
			TransitTime:    float64Ptr(12.0),
			PlaceOfReceipt: domain.SchedulePlace{Location: domain.ScheduleLocation{UNLocationCode: "DEFBG"}},
			PlaceOfDelivery: domain.SchedulePlace{Location: domain.ScheduleLocation{UNLocationCode: "BEANR"}},
		},
	}
	existingJSON, _ := json.Marshal(existingSol)
	staleFetchedAt := time.Now().Add(-14 * time.Hour)

	mock.ExpectQuery("SELECT (.+) FROM carrier_schedule_point_to_point_routes WHERE org_id = \\? AND carrier_code = \\? AND place_of_receipt = \\? AND place_of_delivery = \\?").
		WithArgs(orgID, "ONE", "DEFBG", "BEANR").
		WillReturnRows(sqlmock.NewRows([]string{
			"id", "org_id", "carrier_integration_id", "carrier_code", "carrier_scac",
			"place_of_receipt", "place_of_delivery", "departure_start_date", "departure_end_date",
			"arrival_start_date", "arrival_end_date", "receipt_type_at_origin", "delivery_type_at_destination",
			"total_solutions", "solutions_payload", "sync_status", "last_error", "fetched_at", "created_at", "updated_at",
		}).AddRow(
			int64(1), orgID, &integrationID, "ONE", "ONEY",
			"DEFBG", "BEANR", nil, nil,
			nil, nil, nil, nil,
			1, string(existingJSON), domain.DataStatusFresh, nil, staleFetchedAt, staleFetchedAt, staleFetchedAt,
		))

	// 3. Since provider call returns 503, service preserves existing data and marks status as STALE
	mock.ExpectExec("INSERT INTO carrier_schedule_point_to_point_routes").
		WillReturnResult(sqlmock.NewResult(1, 1))

	// 4. Metadata updated to FAILED with error diagnostic
	mock.ExpectExec("INSERT INTO carrier_schedule_sync_metadata").
		WillReturnResult(sqlmock.NewResult(1, 1))

	req := domain.PointToPointRoutesRequest{
		PlaceOfReceipt:  "DEFBG",
		PlaceOfDelivery: "BEANR",
	}

	result, err := svc.GetPointToPointRoutes(ctx, orgID, integrationID, req)
	// Graceful degradation: returns the previously stored schedule result rather than hard outage
	require.NoError(t, err)
	require.NotNil(t, result)
	assert.Equal(t, 1, len(result.Solutions))
	assert.Equal(t, "DEFBG", result.Solutions[0].PlaceOfReceipt.Location.UNLocationCode)

	require.NoError(t, mock.ExpectationsWereMet())
}

// =============================================================================
// 7. Synchronization Engine: End-to-End Sync Pipeline & Concurrency Lockout
// =============================================================================

func TestOneCommercialSchedules_Sync_ConcurrencyLockout(t *testing.T) {
	db, mock, _, svc, _ := setupOneSchedulesTestEnvironment(t)
	defer db.Close()
	ctx := context.Background()
	orgID := int64(101)
	integrationID := int64(12)

	// Mock integration lookup
	mock.ExpectQuery("SELECT (.+) FROM carrier_integrations ci (.+) WHERE ci.org_id = \\? AND ci.id = \\?").
		WithArgs(orgID, integrationID).
		WillReturnRows(mockOneIntegrationRows(orgID, integrationID, "TestCarrierKey32BytesLongSecret!", "http://127.0.0.1:9999"))

	// Mock metadata lookup showing active sync in progress 1 minute ago
	activeSyncTime := time.Now().Add(-1 * time.Minute)
	mock.ExpectQuery("SELECT (.+) FROM carrier_schedule_sync_metadata WHERE org_id = \\? AND carrier_code = \\? AND schedule_type = \\?").
		WithArgs(orgID, "ONE", "ALL").
		WillReturnRows(sqlmock.NewRows([]string{
			"id", "org_id", "carrier_integration_id", "carrier_code", "schedule_type",
			"status", "record_count", "last_synced_at", "last_error", "sync_duration_ms", "created_at", "updated_at",
		}).AddRow(
			int64(1), orgID, &integrationID, "ONE", "ALL",
			domain.DataStatusSyncing, 0, &activeSyncTime, nil, int64(0), activeSyncTime, activeSyncTime,
		))

	// Trigger sync should be rejected with ErrSyncInProgress
	meta, err := svc.SyncCommercialSchedules(ctx, orgID, integrationID, "ALL", nil)
	assert.Error(t, err)
	assert.ErrorIs(t, err, carrierService.ErrSyncInProgress)
	assert.Nil(t, meta)

	require.NoError(t, mock.ExpectationsWereMet())
}

func TestOneCommercialSchedules_Sync_SuccessfulExecution(t *testing.T) {
	db, mock, _, svc, encKey := setupOneSchedulesTestEnvironment(t)
	defer db.Close()
	ctx := context.Background()
	orgID := int64(101)
	integrationID := int64(12)

	var p2pCalls, portCalls, vesselCalls int32

	server := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		if r.URL.Path == "/v1/oauth/accesstoken" {
			w.Header().Set("Content-Type", "application/json")
			_, _ = w.Write([]byte(`{"access_token": "bearer-test-token", "token_type": "Bearer", "expires_in": "3599"}`))
			return
		}
		if r.URL.Path == "/v1/point-to-point-routes" {
			atomic.AddInt32(&p2pCalls, 1)
			w.Header().Set("Content-Type", "application/json")
			_, _ = w.Write([]byte(`[{"solutionNumber": 1, "placeOfReceipt": {"location": {"UNLocationCode": "DEFBG"}}, "placeOfDelivery": {"location": {"UNLocationCode": "BEANR"}}, "legs": []}]`))
			return
		}
		if r.URL.Path == "/v1/port-schedules" {
			atomic.AddInt32(&portCalls, 1)
			w.Header().Set("Content-Type", "application/json")
			_, _ = w.Write([]byte(`[{"location": {"UNLocationCode": "NLRTM"}, "vesselSchedules": []}]`))
			return
		}
		if r.URL.Path == "/v1/vessel-schedules" {
			atomic.AddInt32(&vesselCalls, 1)
			w.Header().Set("Content-Type", "application/json")
			_, _ = w.Write([]byte(`{"schedules": [{"carrierServiceName": "AEX", "vesselSchedules": []}]}`))
			return
		}
		http.NotFound(w, r)
	}))
	defer server.Close()

	// 1. Integration lookup
	mock.ExpectQuery("SELECT (.+) FROM carrier_integrations ci (.+) WHERE ci.org_id = \\? AND ci.id = \\?").
		WithArgs(orgID, integrationID).
		WillReturnRows(mockOneIntegrationRows(orgID, integrationID, encKey, server.URL))

	// 2. Concurrency check (no active sync)
	mock.ExpectQuery("SELECT (.+) FROM carrier_schedule_sync_metadata WHERE org_id = \\? AND carrier_code = \\? AND schedule_type = \\?").
		WithArgs(orgID, "ONE", "ALL").
		WillReturnError(sql.ErrNoRows)

	// 3. Mark SYNCING in metadata
	mock.ExpectExec("INSERT INTO carrier_schedule_sync_metadata").
		WillReturnResult(sqlmock.NewResult(1, 1))

	// 4. ListPointToPointRoutes (return empty so default route DEFBG->BEANR is synced)
	mock.ExpectQuery("SELECT COUNT(.+) FROM carrier_schedule_point_to_point_routes").
		WillReturnRows(sqlmock.NewRows([]string{"count"}).AddRow(0))
	mock.ExpectQuery("SELECT (.+) FROM carrier_schedule_point_to_point_routes").
		WillReturnRows(sqlmock.NewRows([]string{"id"}))

	// Expect save point-to-point route
	mock.ExpectExec("INSERT INTO carrier_schedule_point_to_point_routes").
		WillReturnResult(sqlmock.NewResult(1, 1))

	// 5. ListPortSchedules (return empty so default port NLRTM is synced)
	mock.ExpectQuery("SELECT COUNT(.+) FROM carrier_schedule_port_schedules").
		WillReturnRows(sqlmock.NewRows([]string{"count"}).AddRow(0))
	mock.ExpectQuery("SELECT (.+) FROM carrier_schedule_port_schedules").
		WillReturnRows(sqlmock.NewRows([]string{"id"}))

	// Expect save port schedule
	mock.ExpectExec("INSERT INTO carrier_schedule_port_schedules").
		WillReturnResult(sqlmock.NewResult(1, 1))

	// 6. ListVesselSchedules (return empty so default vessel IMO 9792682 is synced)
	mock.ExpectQuery("SELECT COUNT(.+) FROM carrier_schedule_vessel_schedules").
		WillReturnRows(sqlmock.NewRows([]string{"count"}).AddRow(0))
	mock.ExpectQuery("SELECT (.+) FROM carrier_schedule_vessel_schedules").
		WillReturnRows(sqlmock.NewRows([]string{"id"}))

	// Expect save vessel schedule
	mock.ExpectExec("INSERT INTO carrier_schedule_vessel_schedules").
		WillReturnResult(sqlmock.NewResult(1, 1))

	// 7. Finalize metadata to FRESH
	mock.ExpectExec("INSERT INTO carrier_schedule_sync_metadata").
		WillReturnResult(sqlmock.NewResult(1, 1))

	meta, err := svc.SyncCommercialSchedules(ctx, orgID, integrationID, "ALL", nil)
	require.NoError(t, err)
	require.NotNil(t, meta)
	assert.Equal(t, domain.DataStatusFresh, meta.Status)
	assert.Equal(t, 3, meta.RecordCount) // 1 P2P solution + 1 Port schedule + 1 Vessel schedule

	assert.Equal(t, int32(1), atomic.LoadInt32(&p2pCalls))
	assert.Equal(t, int32(1), atomic.LoadInt32(&portCalls))
	assert.Equal(t, int32(1), atomic.LoadInt32(&vesselCalls))

	require.NoError(t, mock.ExpectationsWereMet())
}

// =============================================================================
// 8. Cache Strategy: Tenant-Isolated Cache Keys
// =============================================================================

func TestOneCommercialSchedules_Cache_TenantIsolation(t *testing.T) {
	cache := carrierService.NewScheduleCache(true)

	req := domain.PointToPointRoutesRequest{
		PlaceOfReceipt:  "DEFBG",
		PlaceOfDelivery: "BEANR",
	}

	keyTenant101 := cache.BuildTenantP2PKey(101, "ONE", req)
	keyTenant202 := cache.BuildTenantP2PKey(202, "ONE", req)

	assert.NotEqual(t, keyTenant101, keyTenant202)
	assert.Contains(t, keyTenant101, "t:101:p2p:ONE:DEFBG:BEANR")
	assert.Contains(t, keyTenant202, "t:202:p2p:ONE:DEFBG:BEANR")

	// Set value for Tenant 101
	res101 := &domain.PointToPointRoutesResult{CarrierCode: "ONE", TotalSolutions: 5}
	cache.SetPointToPoint(keyTenant101, res101, 10*time.Minute)

	// Hit for 101
	cached101, hit101 := cache.GetPointToPoint(keyTenant101)
	assert.True(t, hit101)
	assert.Equal(t, 5, cached101.TotalSolutions)

	// Miss for 202
	_, hit202 := cache.GetPointToPoint(keyTenant202)
	assert.False(t, hit202, "tenant 202 MUST NOT be able to read tenant 101 cached schedule")
}

func float64Ptr(v float64) *float64 {
	return &v
}
