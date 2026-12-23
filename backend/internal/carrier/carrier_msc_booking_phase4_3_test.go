package carrier_test

import (
	"context"
	"crypto/hmac"
	"crypto/sha256"
	"encoding/hex"
	"testing"
	"time"

	"github.com/DATA-DOG/go-sqlmock"
	"github.com/freel/backend/internal/carrier/domain"
	carrierRepo "github.com/freel/backend/internal/carrier/repository"
	carrierService "github.com/freel/backend/internal/carrier/service"
	"github.com/jmoiron/sqlx"
	"github.com/stretchr/testify/assert"
	"github.com/stretchr/testify/require"
)

// =============================================================================
// Phase 4.3: MSC DCSA Booking Webhook Ingestion & CloudEvents Decoder Tests
// =============================================================================

// Test 1: Valid CloudEvents Booking Notification Decoding
func TestMSCBookingPhase4_3_Decoder_ValidBookingNotification(t *testing.T) {
	raw := []byte(`{
		"specversion": "1.0",
		"id": "3cecb101-7a1a-43a4-9d62-e88a131651e2",
		"source": "https://portal.api.msc.com/dpo/ovconnectbooking/v2.0",
		"type": "org.dcsa.booking.v2",
		"time": "2026-10-31T08:30:00Z",
		"datacontenttype": "application/json",
		"subscriptionReference": "sub-msc-999",
		"data": {
			"bookingStatus": "CONFIRMED",
			"carrierBookingRequestReference": "24595eb0-5cfc-4381-9c3a-cedc1975e9aa",
			"carrierBookingReference": "MSCU1234567"
		}
	}`)

	norm, notif, err := domain.DecodeBookingNotification(raw)
	require.NoError(t, err)
	require.NotNil(t, norm)
	require.NotNil(t, notif)

	assert.Equal(t, "3cecb101-7a1a-43a4-9d62-e88a131651e2", norm.EventID)
	assert.Equal(t, "org.dcsa.booking.v2", norm.EventType)
	assert.Equal(t, "CONFIRMED", norm.BookingStatus)
	assert.Equal(t, "MSCU1234567", norm.CarrierBookingReference)
	assert.Equal(t, "24595eb0-5cfc-4381-9c3a-cedc1975e9aa", norm.CarrierBookingRequestReference)
	assert.Equal(t, "sub-msc-999", norm.SubscriptionReference)
}

// Test 2: Valid Amendment Notification Decoding
func TestMSCBookingPhase4_3_Decoder_ValidAmendmentNotification(t *testing.T) {
	raw := []byte(`{
		"specversion": "1.0",
		"id": "evt-amend-001",
		"source": "https://portal.api.msc.com/booking",
		"type": "org.dcsa.booking.v2",
		"time": "2026-10-31T09:00:00Z",
		"datacontenttype": "application/json",
		"data": {
			"bookingStatus": "CONFIRMED",
			"amendedBookingStatus": "AMENDMENT_CONFIRMED",
			"carrierBookingReference": "MSCU9988776"
		}
	}`)

	norm, notif, err := domain.DecodeBookingNotification(raw)
	require.NoError(t, err)
	require.NotNil(t, norm)
	assert.Equal(t, "CONFIRMED", norm.BookingStatus)
	assert.Equal(t, "AMENDMENT_CONFIRMED", norm.AmendedBookingStatus)
	assert.Equal(t, "MSCU9988776", notif.Data.CarrierBookingReference)
}

// Test 3: Valid Cancellation Notification Decoding
func TestMSCBookingPhase4_3_Decoder_ValidCancellationNotification(t *testing.T) {
	raw := []byte(`{
		"specversion": "1.0",
		"id": "evt-cancel-001",
		"source": "https://portal.api.msc.com/booking",
		"type": "org.dcsa.booking.v2",
		"time": "2026-10-31T09:15:00Z",
		"datacontenttype": "application/json",
		"data": {
			"bookingStatus": "CANCELLED",
			"bookingCancellationStatus": "CANCELLATION_CONFIRMED",
			"carrierBookingReference": "MSCU9988776"
		}
	}`)

	norm, _, err := domain.DecodeBookingNotification(raw)
	require.NoError(t, err)
	require.NotNil(t, norm)
	assert.Equal(t, "CANCELLED", norm.BookingStatus)
	assert.Equal(t, "CANCELLATION_CONFIRMED", norm.BookingCancellationStatus)
}

// Test 4: Missing Required CloudEvents Fields
func TestMSCBookingPhase4_3_Decoder_MissingRequiredFields(t *testing.T) {
	// Missing specversion
	_, _, err := domain.DecodeBookingNotification([]byte(`{
		"id": "evt-1", "source": "https://api.msc.com", "type": "org.dcsa.booking.v2", "time": "2026-10-31T00:00:00Z",
		"data": {"bookingStatus": "CONFIRMED", "carrierBookingReference": "REF1"}
	}`))
	require.Error(t, err)
	assert.Contains(t, err.Error(), "specversion")

	// Missing id
	_, _, err = domain.DecodeBookingNotification([]byte(`{
		"specversion": "1.0", "source": "https://api.msc.com", "type": "org.dcsa.booking.v2", "time": "2026-10-31T00:00:00Z",
		"data": {"bookingStatus": "CONFIRMED", "carrierBookingReference": "REF1"}
	}`))
	require.Error(t, err)
	assert.Contains(t, err.Error(), "missing required CloudEvents field: id")

	// Missing source
	_, _, err = domain.DecodeBookingNotification([]byte(`{
		"specversion": "1.0", "id": "evt-1", "type": "org.dcsa.booking.v2", "time": "2026-10-31T00:00:00Z",
		"data": {"bookingStatus": "CONFIRMED", "carrierBookingReference": "REF1"}
	}`))
	require.Error(t, err)
	assert.Contains(t, err.Error(), "missing required CloudEvents field: source")

	// Missing time
	_, _, err = domain.DecodeBookingNotification([]byte(`{
		"specversion": "1.0", "id": "evt-1", "source": "https://api.msc.com", "type": "org.dcsa.booking.v2",
		"data": {"bookingStatus": "CONFIRMED", "carrierBookingReference": "REF1"}
	}`))
	require.Error(t, err)
	assert.Contains(t, err.Error(), "missing required CloudEvents field: time")

	// Missing data.bookingStatus
	_, _, err = domain.DecodeBookingNotification([]byte(`{
		"specversion": "1.0", "id": "evt-1", "source": "https://api.msc.com", "type": "org.dcsa.booking.v2", "time": "2026-10-31T00:00:00Z",
		"data": {"carrierBookingReference": "REF1"}
	}`))
	require.Error(t, err)
	assert.Contains(t, err.Error(), "missing required booking status")

	// Missing all carrier references
	_, _, err = domain.DecodeBookingNotification([]byte(`{
		"specversion": "1.0", "id": "evt-1", "source": "https://api.msc.com", "type": "org.dcsa.booking.v2", "time": "2026-10-31T00:00:00Z",
		"data": {"bookingStatus": "CONFIRMED"}
	}`))
	require.Error(t, err)
	assert.Contains(t, err.Error(), "must provide at least one of carrierBookingReference, carrierBookingRequestReference")
}

// Test 5: Malformed JSON, Unsupported Event Type & Oversized Payloads
func TestMSCBookingPhase4_3_Decoder_InvalidPayloads(t *testing.T) {
	// Malformed JSON
	_, _, err := domain.DecodeBookingNotification([]byte(`{broken-json`))
	require.Error(t, err)
	assert.Contains(t, err.Error(), "malformed CloudEvents JSON")

	// Unsupported Event Type
	_, _, err = domain.DecodeBookingNotification([]byte(`{
		"specversion": "1.0", "id": "evt-1", "source": "https://api.msc.com", "type": "com.unknown.event", "time": "2026-10-31T00:00:00Z",
		"data": {"bookingStatus": "CONFIRMED", "carrierBookingReference": "REF1"}
	}`))
	require.Error(t, err)
	assert.Contains(t, err.Error(), "unsupported CloudEvents event type")

	// Oversized payload (>1MB)
	oversized := make([]byte, domain.MaxWebhookPayloadBytes+10)
	for i := range oversized {
		oversized[i] = 'A'
	}
	_, _, err = domain.DecodeBookingNotification(oversized)
	require.Error(t, err)
	assert.Contains(t, err.Error(), "exceeds maximum allowed size")
}

// =============================================================================
// Webhook Authentication Tests (HMAC, Security, Idempotency)
// =============================================================================

func setupTestSyncEngine(t *testing.T) (*sqlx.DB, sqlmock.Sqlmock, carrierRepo.CarrierRepository, carrierService.CarrierService) {
	mockDB, mock, err := sqlmock.New()
	require.NoError(t, err)

	db := sqlx.NewDb(mockDB, "sqlmock")
	repo := carrierRepo.NewCarrierRepository(db)
	svc := carrierService.NewCarrierService(repo, "TestEncryptionKey_32CharactersLong!")
	svc.SetDB(db)

	return db, mock, repo, svc
}

// Test 6: Webhook HMAC Signature Verification
func TestMSCBookingPhase4_3_Auth_SignatureVerification(t *testing.T) {
	db, mock, _, svc := setupTestSyncEngine(t)
	defer db.Close()

	ctx := context.Background()
	webhookSecret := "MSC_SUPER_SECRET_WEBHOOK_KEY_123"
	rawBody := []byte(`{
		"specversion": "1.0",
		"id": "evt-auth-100",
		"source": "https://portal.api.msc.com",
		"type": "org.dcsa.booking.v2",
		"time": "2026-10-31T10:00:00Z",
		"data": {
			"bookingStatus": "CONFIRMED",
			"carrierBookingReference": "MSCU881122"
		}
	}`)

	// Compute expected HMAC-SHA256 signature
	mac := hmac.New(sha256.New, []byte(webhookSecret))
	mac.Write(rawBody)
	validSig := hex.EncodeToString(mac.Sum(nil))

	// 1. Missing signature header when secret is configured must be rejected
	mock.ExpectQuery("SELECT (.+) FROM carrier_providers WHERE code = \\?").
		WithArgs("MSC").
		WillReturnRows(sqlmock.NewRows([]string{
			"id", "code", "name", "scac", "modes", "adapter_key", "is_active", "supported_capabilities", "created_at", "updated_at",
		}).AddRow(1, "MSC", "MSC Mediterranean Shipping", "MSCU", `["OCEAN"]`, "MSC_ADAPTER", true, `["BOOKING"]`, time.Now(), time.Now()))

	mock.ExpectQuery("SELECT (.+) FROM carrier_integrations WHERE carrier_scac = \\? AND is_active = 1 AND connection_status = 'CONNECTED'").
		WithArgs("MSCU").
		WillReturnRows(sqlmock.NewRows([]string{
			"id", "org_id", "carrier_scac", "carrier_name", "connection_method",
			"environment", "connection_status", "is_active", "capabilities", "config_options", "failed_attempts", "created_at", "updated_at",
		}).AddRow(
			501, int64(18133), "MSCU", "MSC", "API",
			"PRODUCTION", "CONNECTED", true, `["BOOKING"]`, `{"webhook_secret":"MSC_SUPER_SECRET_WEBHOOK_KEY_123"}`, 0, time.Now(), time.Now(),
		))

	_, errMissing := svc.ProcessWebhook(ctx, "MSC", rawBody, map[string]string{})
	require.Error(t, errMissing)
	assert.Contains(t, errMissing.Error(), "missing required carrier webhook signature")

	// 2. Tampered / invalid signature must be rejected
	mock.ExpectQuery("SELECT (.+) FROM carrier_providers WHERE code = \\?").
		WithArgs("MSC").
		WillReturnRows(sqlmock.NewRows([]string{
			"id", "code", "name", "scac", "modes", "adapter_key", "is_active", "supported_capabilities", "created_at", "updated_at",
		}).AddRow(1, "MSC", "MSC Mediterranean Shipping", "MSCU", `["OCEAN"]`, "MSC_ADAPTER", true, `["BOOKING"]`, time.Now(), time.Now()))

	mock.ExpectQuery("SELECT (.+) FROM carrier_integrations WHERE carrier_scac = \\? AND is_active = 1 AND connection_status = 'CONNECTED'").
		WithArgs("MSCU").
		WillReturnRows(sqlmock.NewRows([]string{
			"id", "org_id", "carrier_scac", "carrier_name", "connection_method",
			"environment", "connection_status", "is_active", "capabilities", "config_options", "failed_attempts", "created_at", "updated_at",
		}).AddRow(
			501, int64(18133), "MSCU", "MSC", "API",
			"PRODUCTION", "CONNECTED", true, `["BOOKING"]`, `{"webhook_secret":"MSC_SUPER_SECRET_WEBHOOK_KEY_123"}`, 0, time.Now(), time.Now(),
		))

	_, errTampered := svc.ProcessWebhook(ctx, "MSC", rawBody, map[string]string{"X-Carrier-Signature": "tampered_signature_hex_value"})
	require.Error(t, errTampered)
	assert.Contains(t, errTampered.Error(), "invalid carrier webhook signature")

	// 3. Valid signature succeeds
	mock.ExpectQuery("SELECT (.+) FROM carrier_providers WHERE code = \\?").
		WithArgs("MSC").
		WillReturnRows(sqlmock.NewRows([]string{
			"id", "code", "name", "scac", "modes", "adapter_key", "is_active", "supported_capabilities", "created_at", "updated_at",
		}).AddRow(1, "MSC", "MSC Mediterranean Shipping", "MSCU", `["OCEAN"]`, "MSC_ADAPTER", true, `["BOOKING"]`, time.Now(), time.Now()))

	mock.ExpectQuery("SELECT (.+) FROM carrier_integrations WHERE carrier_scac = \\? AND is_active = 1 AND connection_status = 'CONNECTED'").
		WithArgs("MSCU").
		WillReturnRows(sqlmock.NewRows([]string{
			"id", "org_id", "carrier_scac", "carrier_name", "connection_method",
			"environment", "connection_status", "is_active", "capabilities", "config_options", "failed_attempts", "created_at", "updated_at",
		}).AddRow(
			501, int64(18133), "MSCU", "MSC", "API",
			"PRODUCTION", "CONNECTED", true, `["BOOKING"]`, `{"webhook_secret":"MSC_SUPER_SECRET_WEBHOOK_KEY_123"}`, 0, time.Now(), time.Now(),
		))
	mock.ExpectQuery("SELECT (.+) FROM carrier_webhook_events WHERE org_id = \\? AND event_fingerprint = \\?").
		WithArgs(int64(18133), sqlmock.AnyArg()).
		WillReturnRows(sqlmock.NewRows([]string{"id"}))

	mock.ExpectExec("INSERT INTO carrier_webhook_events").
		WillReturnResult(sqlmock.NewResult(777, 1))

	mock.ExpectExec("UPDATE carrier_webhook_events SET status = \\?, error_message = \\?, processed_at = NOW\\(\\) WHERE id = \\? AND org_id = \\?").
		WithArgs(domain.WebhookStatusProcessed, nil, int64(777), int64(18133)).
		WillReturnResult(sqlmock.NewResult(1, 1))

	var notifHandled bool
	svc.SetBookingNotificationHandler(func(ctx context.Context, oID int64, notif *domain.BookingNotification) (int64, error) {
		assert.Equal(t, int64(18133), oID)
		assert.Equal(t, "MSCU881122", notif.Data.CarrierBookingReference)
		notifHandled = true
		return 9099, nil
	})

	evt, errValid := svc.ProcessWebhook(ctx, "MSC", rawBody, map[string]string{"X-Carrier-Signature": validSig})
	require.NoError(t, errValid)
	require.NotNil(t, evt)
	assert.True(t, notifHandled)
	assert.Equal(t, domain.WebhookStatusProcessed, evt.Status)
}

// Test 7: Idempotency & Deduplication
func TestMSCBookingPhase4_3_Idempotency_DuplicateEvent(t *testing.T) {
	db, mock, _, svc := setupTestSyncEngine(t)
	defer db.Close()

	ctx := context.Background()
	rawBody := []byte(`{
		"specversion": "1.0",
		"id": "evt-dup-999",
		"source": "https://portal.api.msc.com",
		"type": "org.dcsa.booking.v2",
		"time": "2026-10-31T10:00:00Z",
		"data": {
			"bookingStatus": "CONFIRMED",
			"carrierBookingReference": "MSCU111222"
		}
	}`)

	mock.ExpectQuery("SELECT (.+) FROM carrier_providers WHERE code = \\?").
		WithArgs("MSC").
		WillReturnRows(sqlmock.NewRows([]string{
			"id", "code", "name", "scac", "modes", "adapter_key", "is_active", "supported_capabilities", "created_at", "updated_at",
		}).AddRow(1, "MSC", "MSC", "MSCU", `["OCEAN"]`, "MSC_ADAPTER", true, `["BOOKING"]`, time.Now(), time.Now()))

	mock.ExpectQuery("SELECT (.+) FROM carrier_integrations WHERE carrier_scac = \\? AND is_active = 1 AND connection_status = 'CONNECTED'").
		WithArgs("MSCU").
		WillReturnRows(sqlmock.NewRows([]string{
			"id", "org_id", "carrier_scac", "carrier_name", "connection_method",
			"environment", "connection_status", "is_active", "capabilities", "config_options", "failed_attempts", "created_at", "updated_at",
		}).AddRow(501, int64(18133), "MSCU", "MSC", "API", "PRODUCTION", "CONNECTED", true, `["BOOKING"]`, nil, 0, time.Now(), time.Now()))

	// Mock that this event fingerprint ALREADY exists in DB
	mock.ExpectQuery("SELECT (.+) FROM carrier_webhook_events WHERE org_id = \\? AND event_fingerprint = \\?").
		WithArgs(int64(18133), sqlmock.AnyArg()).
		WillReturnRows(sqlmock.NewRows([]string{
			"id", "org_id", "carrier_integration_id", "booking_id", "carrier_scac", "provider_event_id",
			"event_type", "event_fingerprint", "received_at", "processed_at", "status", "error_message", "correlation_id", "created_at",
		}).AddRow(888, int64(18133), int64(501), int64(9099), "MSCU", "evt-dup-999", "org.dcsa.booking.v2", "fingerprint123", time.Now(), time.Now(), "PROCESSED", nil, "corr-1", time.Now()))

	var handlerInvoked bool
	svc.SetBookingNotificationHandler(func(ctx context.Context, oID int64, notif *domain.BookingNotification) (int64, error) {
		handlerInvoked = true
		return 0, nil
	})

	evt, err := svc.ProcessWebhook(ctx, "MSC", rawBody, map[string]string{})
	require.NoError(t, err)
	require.NotNil(t, evt)
	assert.Equal(t, domain.WebhookStatusDuplicate, evt.Status, "Duplicate event must be marked with DUPLICATE status")
	assert.False(t, handlerInvoked, "Duplicate event must NEVER trigger re-processing or duplicate state updates")
}
