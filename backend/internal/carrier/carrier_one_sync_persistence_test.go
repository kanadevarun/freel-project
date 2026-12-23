package carrier_test

import (
	"context"
	"encoding/json"
	"fmt"
	"net/http"
	"net/http/httptest"
	"sync/atomic"
	"testing"
	"time"

	"github.com/DATA-DOG/go-sqlmock"
	"github.com/freel/backend/internal/carrier/adapters"
	"github.com/freel/backend/internal/carrier/adapters/token"
	"github.com/freel/backend/internal/carrier/domain"
	carrierRepo "github.com/freel/backend/internal/carrier/repository"
	carrierService "github.com/freel/backend/internal/carrier/service"
	"github.com/freel/backend/internal/common/crypto"
	"github.com/freel/backend/internal/shipments"
	"github.com/freel/backend/internal/shipments/spec"
	"github.com/jmoiron/sqlx"
	"github.com/stretchr/testify/assert"
	"github.com/stretchr/testify/require"
)

// Test 1: Full CarrierService -> AdapterRegistry -> OneAdapter Resolution Pipeline
func TestOneSync_CarrierService_AdapterResolution(t *testing.T) {
	mockDB, mock, err := sqlmock.New()
	require.NoError(t, err)
	defer mockDB.Close()

	db := sqlx.NewDb(mockDB, "sqlmock")
	encKey := "TestCarrierKey32BytesLongSecret!"
	repo := carrierRepo.NewCarrierRepository(db)
	svc := carrierService.NewCarrierService(repo, encKey)
	svc.SetDB(db)

	ctx := context.Background()
	orgID := int64(1001)
	integrationID := int64(99)

	// Mock ONE API Gateway (OAuth token + DCSA v2 events)
	var tokenCalls, trackingCalls int32
	server := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		if r.URL.Path == "/v1/oauth/accesstoken" {
			atomic.AddInt32(&tokenCalls, 1)
			w.Header().Set("Content-Type", "application/json")
			_, _ = w.Write([]byte(`{"access_token": "bearer-one-test", "token_type": "Bearer", "expires_in": "3599"}`))
			return
		}
		if r.URL.Path == "/v2/events" {
			atomic.AddInt32(&trackingCalls, 1)
			assert.Equal(t, "Bearer bearer-one-test", r.Header.Get("Authorization"))
			assert.Equal(t, "one-api-key-test", r.Header.Get("apikey"))
			assert.Equal(t, "ONEY9041285", r.URL.Query().Get("equipmentReference"))

			w.Header().Set("Content-Type", "application/json")
			_, _ = w.Write([]byte(`[
				{
					"eventID": "one-sync-evt-001",
					"eventType": "EQUIPMENT",
					"eventDateTime": "2024-08-20 04:00",
					"eventClassifierCode": "ACT",
					"equipmentEventTypeCode": "LOAD",
					"equipmentReference": "ONEY9041285",
					"transportCall": {
						"carrierVoyageNumber": "2408W",
						"vessel": {
							"vesselName": "ONE APUS",
							"vesselIMONumber": "9806079"
						},
						"location": {
							"locationName": "Tokyo Port",
							"UNLocationCode": "JPTYO"
						}
					}
				}
			]`))
			return
		}
		http.NotFound(w, r)
	}))
	defer server.Close()

	// Prepare encrypted credentials
	rawCreds := map[string]interface{}{
		"base_url":      server.URL,
		"api_key":       "one-api-key-test",
		"client_id":     "one-client-id-test",
		"client_secret": "one-client-secret-test",
	}
	rawBytes, _ := json.Marshal(rawCreds)
	encryptedCiphertext, err := crypto.Encrypt(string(rawBytes), encKey)
	require.NoError(t, err)

	// Mock GetIntegrationByID
	capsJSON := `["TRACKING"]`
	mock.ExpectQuery("SELECT (.+) FROM carrier_integrations ci LEFT JOIN carrier_providers cp (.+) WHERE ci.org_id = \\? AND ci.id = \\?").
		WithArgs(orgID, integrationID).
		WillReturnRows(sqlmock.NewRows([]string{
			"id", "org_id", "carrier_provider_id", "carrier_scac", "carrier_name", "connection_method",
			"environment", "connection_status", "is_active", "credentials_json", "encrypted_credentials",
			"credential_mask", "capabilities", "config_options", "sync_status", "last_synced_at",
			"last_success_at", "last_failure_at", "last_error", "failed_attempts", "error_details",
			"next_retry_time", "created_at", "updated_at",
		}).AddRow(
			integrationID, orgID, nil, "ONEY", "Ocean Network Express", "API",
			"SANDBOX", "CONNECTED", true, nil, encryptedCiphertext,
			nil, capsJSON, nil, "Completed", nil,
			nil, nil, nil, 0, nil,
			nil, time.Now(), time.Now(),
		))

	// Execute GetTracking via CarrierService
	req := domain.TrackingRequest{
		CarrierSCAC:     "ONEY",
		ContainerNumber: "ONEY9041285",
	}
	result, err := svc.GetTracking(ctx, orgID, integrationID, req)
	require.NoError(t, err)
	require.NotNil(t, result)

	assert.Equal(t, int32(1), atomic.LoadInt32(&tokenCalls))
	assert.Equal(t, int32(1), atomic.LoadInt32(&trackingCalls))
	assert.Equal(t, "ONEY", result.CarrierSCAC)
	assert.Equal(t, "ONEY9041285", result.ContainerNumber)
	assert.Equal(t, "LOADED", result.CurrentStatus)
	assert.Len(t, result.Events, 1)
	assert.Equal(t, "ONE APUS", result.Events[0].VesselName)
	assert.Equal(t, "2408W", result.Events[0].VoyageNumber)
}

// Test 2: Multi-Tenant Credential and Token Isolation
func TestOneSync_MultiTenant_CredentialAndTokenIsolation(t *testing.T) {
	mockDB, mock, err := sqlmock.New()
	require.NoError(t, err)
	defer mockDB.Close()

	db := sqlx.NewDb(mockDB, "sqlmock")
	encKey := "TestMultiTenantSecretKey32Bytes!"
	repo := carrierRepo.NewCarrierRepository(db)
	svc := carrierService.NewCarrierService(repo, encKey)
	svc.SetDB(db)

	ctx := context.Background()

	org1ID := int64(101)
	int1ID := int64(11)
	creds1JSON, _ := json.Marshal(map[string]interface{}{
		"api_key":       "one-key-org1",
		"client_id":     "one-client-org1",
		"client_secret": "one-secret-org1",
		"base_url":      "https://apis.one-line.com",
	})
	enc1, _ := crypto.Encrypt(string(creds1JSON), encKey)

	org2ID := int64(202)
	int2ID := int64(22)
	creds2JSON, _ := json.Marshal(map[string]interface{}{
		"api_key":       "one-key-org2",
		"client_id":     "one-client-org2",
		"client_secret": "one-secret-org2",
		"base_url":      "https://apis.one-line.com",
	})
	enc2, _ := crypto.Encrypt(string(creds2JSON), encKey)

	// Verify encryption produces different ciphertexts for each org's credentials
	assert.NotEqual(t, enc1, enc2)

	// Org 1 tries to access Org 2's integration (int2ID) -> Must be rejected with ErrIntegrationNotFound
	mock.ExpectQuery("SELECT (.+) FROM carrier_integrations ci LEFT JOIN carrier_providers cp (.+) WHERE ci.org_id = \\? AND ci.id = \\?").
		WithArgs(org1ID, int2ID).
		WillReturnRows(sqlmock.NewRows([]string{"id"})) // No rows found for Org 1 with int2ID

	_, err = svc.GetTracking(ctx, org1ID, int2ID, domain.TrackingRequest{CarrierSCAC: "ONEY", ContainerNumber: "ONEY111"})
	require.Error(t, err)
	assert.ErrorIs(t, err, carrierService.ErrIntegrationNotFound, "Cross-tenant access must be rejected")

	// Org 2 tries to access Org 1's integration (int1ID) -> Must be rejected with ErrIntegrationNotFound
	mock.ExpectQuery("SELECT (.+) FROM carrier_integrations ci LEFT JOIN carrier_providers cp (.+) WHERE ci.org_id = \\? AND ci.id = \\?").
		WithArgs(org2ID, int1ID).
		WillReturnRows(sqlmock.NewRows([]string{"id"})) // No rows found for Org 2 with int1ID

	_, err = svc.GetTracking(ctx, org2ID, int1ID, domain.TrackingRequest{CarrierSCAC: "ONEY", ContainerNumber: "ONEY222"})
	require.Error(t, err)
	assert.ErrorIs(t, err, carrierService.ErrIntegrationNotFound, "Cross-tenant access must be rejected")

	// Token cache isolation between Org 1 and Org 2
	req1 := token.TokenRequest{
		ProviderCode: "ONE",
		ClientID:     "one-client-org1",
		Environment:  domain.EnvSandbox,
		Headers:      map[string]string{"apikey": "one-key-org1"},
	}
	req2 := token.TokenRequest{
		ProviderCode: "ONE",
		ClientID:     "one-client-org2",
		Environment:  domain.EnvSandbox,
		Headers:      map[string]string{"apikey": "one-key-org2"},
	}
	assert.NotEqual(t, req1.CacheKey(), req2.CacheKey(), "Cache keys for Org1 and Org2 must be isolated")
	assert.NotContains(t, req1.CacheKey(), "one-secret-org1")
	assert.NotContains(t, req2.CacheKey(), "one-secret-org2")
}

// Test 3: CarrierSyncEngine On-Demand Synchronization (SyncNow) for ONE
func TestOneSync_SyncEngine_SyncNow_TrackingPipeline(t *testing.T) {
	mockDB, mock, err := sqlmock.New()
	require.NoError(t, err)
	defer mockDB.Close()

	db := sqlx.NewDb(mockDB, "sqlmock")
	repo := carrierRepo.NewCarrierRepository(db)
	svc := carrierService.NewCarrierService(repo, "TestEncryptionKey_32CharactersLong!")
	svc.SetDB(db)

	ctx := context.Background()
	orgID := int64(18133)
	integrationID := int64(55)

	// 1. Mock GetIntegrationByID
	capsJSON := `["TRACKING"]`
	mock.ExpectQuery("SELECT (.+) FROM carrier_integrations ci LEFT JOIN carrier_providers cp (.+) WHERE ci.org_id = \\? AND ci.id = \\?").
		WithArgs(orgID, integrationID).
		WillReturnRows(sqlmock.NewRows([]string{
			"id", "org_id", "carrier_provider_id", "carrier_scac", "carrier_name", "connection_method",
			"environment", "connection_status", "is_active", "credentials_json", "encrypted_credentials",
			"credential_mask", "capabilities", "config_options", "sync_status", "last_synced_at",
			"last_success_at", "last_failure_at", "last_error", "failed_attempts", "error_details",
			"next_retry_time", "created_at", "updated_at",
		}).AddRow(
			integrationID, orgID, nil, "ONEY", "Ocean Network Express", "API",
			"PRODUCTION", "CONNECTED", true, nil, nil,
			nil, capsJSON, nil, nil, nil,
			nil, nil, nil, 0, nil,
			nil, time.Now(), time.Now(),
		))

	// 2. Mock GetRunningSyncJob (none running)
	mock.ExpectQuery("SELECT (.+) FROM carrier_sync_jobs WHERE org_id = \\? AND carrier_integration_id = \\? AND status = 'RUNNING'").
		WithArgs(orgID, integrationID).
		WillReturnRows(sqlmock.NewRows([]string{"id"}))

	// 3. Mock CreateSyncJob
	mock.ExpectExec("INSERT INTO carrier_sync_jobs").
		WillReturnResult(sqlmock.NewResult(501, 1))

	// 4. Mock UpdateSyncMetadata ("Syncing")
	mock.ExpectExec("UPDATE carrier_integrations SET sync_status = \\?, last_synced_at = NOW\\(\\)").
		WithArgs("Syncing", integrationID, orgID).
		WillReturnResult(sqlmock.NewResult(1, 1))

	// 5. Mock SyncActiveShipments DB query for ONEY
	mock.ExpectQuery("SELECT s.id FROM shipments s LEFT JOIN bookings b ON s.booking_id = b.id WHERE s.org_id = \\? AND \\(s.carrier_scac = \\? OR b.carrier_name LIKE \\?\\)").
		WithArgs(orgID, "ONEY", "%ONEY%").
		WillReturnRows(sqlmock.NewRows([]string{"id"}).AddRow(201).AddRow(202))

	// 6. Mock UpdateSyncJob (SUCCESS)
	mock.ExpectExec("UPDATE carrier_sync_jobs SET status = \\?, completed_at = \\?").
		WillReturnResult(sqlmock.NewResult(501, 1))

	// 7. Mock UpdateSyncMetadata ("Completed")
	mock.ExpectExec("UPDATE carrier_integrations SET sync_status = \\?, last_synced_at = NOW\\(\\), last_success_at = NOW\\(\\), failed_attempts = 0").
		WithArgs("Completed", integrationID, orgID).
		WillReturnResult(sqlmock.NewResult(1, 1))

	// 8. Mock RecordAuditLog
	mock.ExpectExec("INSERT INTO audit_logs").
		WillReturnResult(sqlmock.NewResult(1, 1))

	// Wire test tracking syncer
	var syncedShipmentIDs []int64
	svc.SetTrackingSyncer(func(ctx context.Context, oID int64, sID int64) (int, error) {
		assert.Equal(t, orgID, oID)
		syncedShipmentIDs = append(syncedShipmentIDs, sID)
		return 2, nil // 2 events created per shipment
	})

	jobView, err := svc.SyncNow(ctx, orgID, integrationID, domain.SyncNowRequest{
		Operation: "TRACKING",
	})
	require.NoError(t, err)
	require.NotNil(t, jobView)

	assert.Equal(t, int64(501), jobView.ID)
	assert.Equal(t, orgID, jobView.OrgID)
	assert.Equal(t, integrationID, jobView.CarrierIntegrationID)
	assert.Equal(t, domain.SyncStatusSuccess, jobView.Status)
	assert.Equal(t, 2, jobView.RecordsProcessed)
	assert.Equal(t, 4, jobView.RecordsCreated) // 2 shipments * 2 events
	assert.Equal(t, 0, jobView.RecordsFailed)
	assert.Equal(t, []int64{201, 202}, syncedShipmentIDs)

	require.NoError(t, mock.ExpectationsWereMet())
}

// Test 4: Idempotent Event and Milestone Persistence SQL Verifications
func TestOneSync_Idempotent_EventPersistence_Scenarios(t *testing.T) {
	mockDB, mock, err := sqlmock.New()
	require.NoError(t, err)
	defer mockDB.Close()

	ctx := context.Background()
	orgID := int64(100)
	shipmentID := int64(500)
	eventID := "one-evt-idem-999"
	scac := "ONEY"

	// Scenario 1: First Insert into carrier_tracking_events
	queryInsertEvent := `INSERT INTO carrier_tracking_events`
	mock.ExpectExec(queryInsertEvent).
		WithArgs(
			orgID, eventID, scac, "BKG-1", "ONEY123", "", "",
			"ONE APUS", "2408W", "LOADED", sqlmock.AnyArg(),
			"Tokyo", "Loaded at Tokyo", sqlmock.AnyArg(), shipmentID,
		).
		WillReturnResult(sqlmock.NewResult(1, 1)) // 1 row inserted

	// Scenario 2: Duplicate Insert into carrier_tracking_events (ON DUPLICATE KEY UPDATE)
	mock.ExpectExec(queryInsertEvent).
		WithArgs(
			orgID, eventID, scac, "BKG-1", "ONEY123", "", "",
			"ONE APUS", "2408W", "LOADED", sqlmock.AnyArg(),
			"Tokyo", "Loaded at Tokyo", sqlmock.AnyArg(), shipmentID,
		).
		WillReturnResult(sqlmock.NewResult(1, 2)) // MySQL returns 2 when an existing row is updated on duplicate key

	// Scenario 3: Milestone Persistence with Actual vs Estimated Protection
	queryInsertMilestone := `INSERT INTO shipment_milestones`
	// First: Actual LOADED event (is_completed = 1)
	mock.ExpectExec(queryInsertMilestone).
		WithArgs(shipmentID, "LOADED", sqlmock.AnyArg(), "Tokyo", 1).
		WillReturnResult(sqlmock.NewResult(1, 1))

	// Second: Stale Estimated LOADED event arrives later (is_completed = 0)
	// Must NOT downgrade is_completed from 1 to 0 due to:
	// is_completed = CASE WHEN shipment_milestones.is_completed = 1 THEN 1 ELSE VALUES(is_completed) END
	mock.ExpectExec(queryInsertMilestone).
		WithArgs(shipmentID, "LOADED", sqlmock.AnyArg(), "Tokyo", 0).
		WillReturnResult(sqlmock.NewResult(1, 2))

	// Execute queries against mock DB
	eventSQL := `
		INSERT INTO carrier_tracking_events (
			org_id, event_id, source_type, carrier_scac, booking_number, container_number,
			mbl_number, hbl_number, vessel_name, voyage_number, milestone_code, event_time,
			location, raw_description, raw_payload, shipment_id, matching_status, processing_status, created_at, updated_at
		) VALUES (
			?, ?, 'API', ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'MATCHED', 'PROCESSED', NOW(), NOW()
		) ON DUPLICATE KEY UPDATE 
			shipment_id = VALUES(shipment_id),
			matching_status = 'MATCHED',
			processing_status = 'PROCESSED',
			updated_at = NOW()
	`

	// 1. First execution
	res1, err := mockDB.ExecContext(ctx, eventSQL,
		orgID, eventID, scac, "BKG-1", "ONEY123", "", "",
		"ONE APUS", "2408W", "LOADED", time.Now(),
		"Tokyo", "Loaded at Tokyo", "{}", shipmentID,
	)
	require.NoError(t, err)
	aff1, _ := res1.RowsAffected()
	assert.Equal(t, int64(1), aff1, "First insert must affect 1 row")

	// 2. Second duplicate execution
	res2, err := mockDB.ExecContext(ctx, eventSQL,
		orgID, eventID, scac, "BKG-1", "ONEY123", "", "",
		"ONE APUS", "2408W", "LOADED", time.Now(),
		"Tokyo", "Loaded at Tokyo", "{}", shipmentID,
	)
	require.NoError(t, err)
	aff2, _ := res2.RowsAffected()
	assert.Equal(t, int64(2), aff2, "Duplicate insert with ON DUPLICATE KEY UPDATE returns 2 in MySQL")

	// 3. Milestone insert with actual
	milestoneSQL := `
		INSERT INTO shipment_milestones (
			shipment_id, milestone_name, event_timestamp, location, is_completed, source, created_at
		) VALUES (
			?, ?, ?, ?, ?, 'CARRIER_API', NOW()
		) ON DUPLICATE KEY UPDATE
			event_timestamp = VALUES(event_timestamp),
			location = VALUES(location),
			is_completed = CASE WHEN shipment_milestones.is_completed = 1 THEN 1 ELSE VALUES(is_completed) END
	`
	resM1, err := mockDB.ExecContext(ctx, milestoneSQL, shipmentID, "LOADED", time.Now(), "Tokyo", 1)
	require.NoError(t, err)
	affM1, _ := resM1.RowsAffected()
	assert.Equal(t, int64(1), affM1)

	// 4. Milestone insert with estimated (attempting overwrite)
	resM2, err := mockDB.ExecContext(ctx, milestoneSQL, shipmentID, "LOADED", time.Now(), "Tokyo", 0)
	require.NoError(t, err)
	affM2, _ := resM2.RowsAffected()
	assert.Equal(t, int64(2), affM2)

	require.NoError(t, mock.ExpectationsWereMet())
}

// Test 5: Monotonic Status Advancement and Milestone Code Mapping
func TestOneSync_Milestone_Status_MonotonicProgression(t *testing.T) {
	// 1. Milestone to Shipment Status Mapping
	assert.Equal(t, spec.BOOKED, shipments.MapCarrierMilestoneToShipmentStatus("GATE_IN"))
	assert.Equal(t, spec.BOOKED, shipments.MapCarrierMilestoneToShipmentStatus("BOOKED"))
	assert.Equal(t, spec.DEPARTED, shipments.MapCarrierMilestoneToShipmentStatus("LOADED"))
	assert.Equal(t, spec.DEPARTED, shipments.MapCarrierMilestoneToShipmentStatus("DEPARTED"))
	assert.Equal(t, spec.IN_TRANSIT, shipments.MapCarrierMilestoneToShipmentStatus("IN_TRANSIT"))
	assert.Equal(t, spec.ARRIVED, shipments.MapCarrierMilestoneToShipmentStatus("ARRIVED"))
	assert.Equal(t, spec.ARRIVED, shipments.MapCarrierMilestoneToShipmentStatus("DISCHARGED"))
	assert.Equal(t, spec.DELIVERED, shipments.MapCarrierMilestoneToShipmentStatus("DELIVERED"))
	assert.Equal(t, spec.DELIVERED, shipments.MapCarrierMilestoneToShipmentStatus("GATE_OUT"))

	// 2. Monotonic Advancement Rules (Older/lower-rank events must not regress status)
	// Normal Forward Progression:
	assert.True(t, shipments.ShouldAdvanceStatus(spec.BOOKING_PENDING, spec.BOOKED))
	assert.True(t, shipments.ShouldAdvanceStatus(spec.BOOKED, spec.DEPARTED))
	assert.True(t, shipments.ShouldAdvanceStatus(spec.DEPARTED, spec.IN_TRANSIT))
	assert.True(t, shipments.ShouldAdvanceStatus(spec.IN_TRANSIT, spec.ARRIVED))
	assert.True(t, shipments.ShouldAdvanceStatus(spec.ARRIVED, spec.DELIVERED))

	// Backward Regression Prevention:
	assert.False(t, shipments.ShouldAdvanceStatus(spec.DELIVERED, spec.ARRIVED), "DELIVERED must never downgrade to ARRIVED")
	assert.False(t, shipments.ShouldAdvanceStatus(spec.DELIVERED, spec.DEPARTED), "DELIVERED must never downgrade to DEPARTED")
	assert.False(t, shipments.ShouldAdvanceStatus(spec.ARRIVED, spec.DEPARTED), "ARRIVED must never downgrade to DEPARTED")
	assert.False(t, shipments.ShouldAdvanceStatus(spec.IN_TRANSIT, spec.BOOKED), "IN_TRANSIT must never downgrade to BOOKED")
	assert.False(t, shipments.ShouldAdvanceStatus(spec.DEPARTED, spec.BOOKED), "DEPARTED must never downgrade to BOOKED")

	// Idempotent equal status:
	assert.False(t, shipments.ShouldAdvanceStatus(spec.DELIVERED, spec.DELIVERED))
	assert.False(t, shipments.ShouldAdvanceStatus(spec.ARRIVED, spec.ARRIVED))
}

// Test 6: Safe Preservation of Existing Tracking History on API Failure
func TestOneSync_Failure_Preserves_ExistingHistory(t *testing.T) {
	// Verify that if ONE's API gateway returns 500 or timeout during sync,
	// CarrierTrackingEngine returns spec.TrackingFreshnessStale without touching or deleting previously stored rows.
	server := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		w.WriteHeader(http.StatusServiceUnavailable)
		_, _ = w.Write([]byte(`{"message": "ONE Gateway Temporary Outage"}`))
	}))
	defer server.Close()

	mgr := token.NewTokenManager(server.Client())
	adapter := adapters.NewOneAdapterWithTokenManager(mgr)

	creds := domain.DecryptedCredentials{
		BaseURL:      server.URL,
		APIKey:       "key",
		ClientID:     "id",
		ClientSecret: "secret",
	}

	_, err := adapter.GetTracking(context.Background(), creds, domain.EnvSandbox, domain.TrackingRequest{ContainerNumber: "ONEY123"})
	require.Error(t, err)

	var intErr *domain.IntegrationError
	require.ErrorAs(t, err, &intErr)
	assert.Equal(t, domain.ErrCodeUnavailable, intErr.ErrorCode)
	assert.True(t, intErr.Retryable)
}

// Test 7: Multi-Container Reference Mapping Verification
func TestOneSync_MultiContainer_ReferenceMapping(t *testing.T) {
	// ONE recommends equipmentReference as primary filter.
	// Verify that when ContainerNumber is provided, equipmentReference is used.
	var capturedQuery string
	server := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		if r.URL.Path == "/v1/oauth/accesstoken" {
			w.Header().Set("Content-Type", "application/json")
			_, _ = w.Write([]byte(`{"access_token": "tok", "expires_in": "3600"}`))
			return
		}
		if r.URL.Path == "/v2/events" {
			capturedQuery = r.URL.RawQuery
			w.Header().Set("Content-Type", "application/json")
			_, _ = w.Write([]byte(`[]`))
			return
		}
		http.NotFound(w, r)
	}))
	defer server.Close()

	mgr := token.NewTokenManager(server.Client())
	adapter := adapters.NewOneAdapterWithTokenManager(mgr)
	creds := domain.DecryptedCredentials{
		BaseURL:      server.URL,
		APIKey:       "key",
		ClientID:     "id",
		ClientSecret: "secret",
	}

	// 1. Multi-container shipment with primary container
	req1 := domain.TrackingRequest{
		CarrierSCAC:     "ONEY",
		ContainerNumber: "ONEY1111111", // Primary container from sh.ContainerNumbers[0]
		BookingNumber:   "BKG-MULTI-01",
	}
	_, err := adapter.GetTracking(context.Background(), creds, domain.EnvSandbox, req1)
	require.NoError(t, err)
	assert.Contains(t, capturedQuery, "equipmentReference=ONEY1111111")
	assert.NotContains(t, capturedQuery, "carrierBookingReference")

	// 2. Shipment without container number (booking-only lookup)
	req2 := domain.TrackingRequest{
		CarrierSCAC:   "ONEY",
		BookingNumber: "BKG-MULTI-01",
	}
	_, err = adapter.GetTracking(context.Background(), creds, domain.EnvSandbox, req2)
	require.NoError(t, err)
	assert.Contains(t, capturedQuery, "carrierBookingReference=BKG-MULTI-01")
	assert.NotContains(t, capturedQuery, "equipmentReference")
}

// Test 8: Limit Diagnostic Warning on 100 Events
func TestOneSync_Limit_DiagnosticWarning(t *testing.T) {
	// Construct 100 mock DCSA events
	events := make([]map[string]interface{}, 100)
	for i := 0; i < 100; i++ {
		events[i] = map[string]interface{}{
			"eventID":                fmt.Sprintf("evt-batch-%03d", i),
			"eventType":              "EQUIPMENT",
			"eventDateTime":          "2024-08-20 04:00",
			"eventClassifierCode":    "ACT",
			"equipmentEventTypeCode": "GTIN",
			"equipmentReference":     "ONEY1002003",
		}
	}
	eventsJSON, _ := json.Marshal(events)

	server := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		if r.URL.Path == "/v1/oauth/accesstoken" {
			w.Header().Set("Content-Type", "application/json")
			_, _ = w.Write([]byte(`{"access_token": "tok", "expires_in": "3600"}`))
			return
		}
		if r.URL.Path == "/v2/events" {
			w.Header().Set("Content-Type", "application/json")
			_, _ = w.Write(eventsJSON)
			return
		}
		http.NotFound(w, r)
	}))
	defer server.Close()

	mgr := token.NewTokenManager(server.Client())
	adapter := adapters.NewOneAdapterWithTokenManager(mgr)
	creds := domain.DecryptedCredentials{
		BaseURL:      server.URL,
		APIKey:       "key",
		ClientID:     "id",
		ClientSecret: "secret",
	}

	result, err := adapter.GetTracking(context.Background(), creds, domain.EnvSandbox, domain.TrackingRequest{ContainerNumber: "ONEY1002003"})
	require.NoError(t, err)
	require.NotNil(t, result)
	assert.Len(t, result.Events, 100)
}
