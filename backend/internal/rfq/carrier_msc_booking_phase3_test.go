package rfq_test

import (
	"context"
	"fmt"
	"net/http"
	"net/http/httptest"
	"strings"
	"sync"
	"sync/atomic"
	"testing"
	"time"

	carrierDomain "github.com/freel/backend/internal/carrier/domain"
	carrierService "github.com/freel/backend/internal/carrier/service"
	"github.com/freel/backend/internal/common/crypto"
	"github.com/freel/backend/internal/middleware"
	"github.com/freel/backend/internal/rfq"
	"github.com/freel/backend/internal/rfq/spec"
	"github.com/freel/backend/internal/svcerror"
	"github.com/stretchr/testify/assert"
	"github.com/stretchr/testify/require"
)

func setupMSCBookingEngine(t *testing.T, handler http.HandlerFunc) (*rfq.CarrierBookingEngine, *memoryBookingDL, *httptest.Server, string) {
	mockServer := httptest.NewServer(handler)

	encryptionKey := "12345678901234567890123456789012"
	carrierName := "MSC Mediterranean Shipping"
	// Config MSC adapter creds with subscription key and mock base url
	rawCreds := fmt.Sprintf(`{"api_key":"test-msc-sub-key","base_url":"%s"}`, mockServer.URL)
	encCreds, err := crypto.Encrypt(rawCreds, encryptionKey)
	require.NoError(t, err)
	capsJSON := `["TRACKING", "BOOKING"]`

	testOrgID := int64(18133)
	repo := &mockCarrierRepoForRFQ{
		integrations: []carrierDomain.CarrierIntegration{
			{
				ID:                   201,
				OrgID:                testOrgID,
				CarrierSCAC:          "MSCU",
				CarrierName:          &carrierName,
				ConnectionStatus:     carrierDomain.StatusConnected,
				Environment:          carrierDomain.EnvSandbox,
				EncryptedCredentials: &encCreds,
				CapabilitiesJSON:     &capsJSON,
				IsEnabled:            true,
				CreatedAt:            time.Now(),
				UpdatedAt:            time.Now(),
			},
		},
	}

	carrierSvc := carrierService.NewCarrierService(repo, encryptionKey)
	dl := newMemoryBookingDL()
	engine := rfq.NewCarrierBookingEngine(dl, carrierSvc)

	return engine, dl, mockServer, encryptionKey
}

// ─────────────────────────────────────────────────────────────────────────────
// Tests 1-3: MSC HTTP 202 persists request reference, does not confirm prematurely
// ─────────────────────────────────────────────────────────────────────────────
func TestMSCBookingPhase3_Test1_2_3_HTTP202_PersistsRequestRef_NotPrematurelyConfirmed(t *testing.T) {
	ctx := context.Background()
	testOrgID := int32(18133)
	bookingID := int64(8001)
	mscRequestRef := "c0f994a5-1234-5678-90ab-cdef12345678"

	engine, dl, server, _ := setupMSCBookingEngine(t, func(w http.ResponseWriter, r *http.Request) {
		if r.Method == http.MethodPost && strings.Contains(r.URL.Path, "/v2/bookings") {
			w.Header().Set("Content-Type", "application/json")
			w.WriteHeader(http.StatusAccepted) // HTTP 202
			w.Write([]byte(fmt.Sprintf(`{"carrierBookingRequestReference": "%s"}`, mscRequestRef)))
			return
		}
		w.WriteHeader(http.StatusNotFound)
	})
	defer server.Close()

	scac := "MSCU"
	dl.bookings[bookingID] = &spec.RFQBooking{
		ID:              bookingID,
		OrgID:           int64(testOrgID),
		RFQID:           12001,
		BookingNumber:   "BKG-18133-8001",
		CarrierName:     "MSC Mediterranean Shipping",
		CarrierSCAC:     &scac,
		Status:          spec.BookingStatusRequested,
		OriginPort:      "INNSA",
		DestinationPort: "NLRTM",
	}

	resp, err := engine.SubmitCarrierBooking(ctx, testOrgID, bookingID, spec.BookWithCarrierRequest{BookingID: bookingID}, "Test Officer")
	require.NoError(t, err)
	require.NotNil(t, resp)

	b := dl.bookings[bookingID]

	// 1. MSC HTTP 202 persists request reference
	require.NotNil(t, b.CarrierBookingRequestReference, "carrier_booking_request_reference must be populated")
	assert.Equal(t, mscRequestRef, *b.CarrierBookingRequestReference)

	// 2. Request reference is NOT stored as confirmed booking reference
	assert.Nil(t, b.CarrierBookingReference, "carrier_booking_reference must remain nil on HTTP 202")

	// 3. Booking is not prematurely marked CONFIRMED
	assert.NotEqual(t, spec.BookingStatusConfirmed, b.Status, "Internal status must NOT be CONFIRMED upon HTTP 202")
	assert.Equal(t, spec.BookingStatusPendingConfirmation, b.Status, "Internal status must be PENDING_CONFIRMATION")
	require.NotNil(t, b.CarrierBookingStatus)
	assert.Equal(t, "AWAITING_CARRIER_INTAKE", *b.CarrierBookingStatus, "Carrier booking status must be AWAITING_CARRIER_INTAKE")
}

// ─────────────────────────────────────────────────────────────────────────────
// Test 4: MSC GET CONFIRMED promotes internal status correctly
// ─────────────────────────────────────────────────────────────────────────────
func TestMSCBookingPhase3_Test4_SyncPromotesToConfirmed(t *testing.T) {
	ctx := context.Background()
	testOrgID := int32(18133)
	bookingID := int64(8004)
	mscRequestRef := "c0f994a5-1234-5678-90ab-cdef12345678"
	mscConfirmedRef := "MSC-CONF-889900"

	engine, dl, server, _ := setupMSCBookingEngine(t, func(w http.ResponseWriter, r *http.Request) {
		if r.Method == http.MethodGet && strings.Contains(r.URL.Path, "/v2/bookings/") {
			w.Header().Set("Content-Type", "application/json")
			w.WriteHeader(http.StatusOK)
			w.Write([]byte(fmt.Sprintf(`{
				"carrierBookingRequestReference": "%s",
				"carrierBookingReference": "%s",
				"bookingStatus": "CONFIRMED",
				"transportPlan": [
					{
						"transportPlanStageCode": "MNC",
						"vesselName": "MSC OSCAR",
						"carrierVoyageNumber": "2608W"
					}
				]
			}`, mscRequestRef, mscConfirmedRef)))
			return
		}
		w.WriteHeader(http.StatusNotFound)
	})
	defer server.Close()

	scac := "MSCU"
	carrierStatus := "AWAITING_CARRIER_INTAKE"
	dl.bookings[bookingID] = &spec.RFQBooking{
		ID:                             bookingID,
		OrgID:                          int64(testOrgID),
		BookingNumber:                  "BKG-18133-8004",
		CarrierName:                    "MSC",
		CarrierSCAC:                    &scac,
		Status:                         spec.BookingStatusPendingConfirmation,
		CarrierBookingRequestReference: &mscRequestRef,
		CarrierBookingReference:        nil, // Not yet confirmed
		CarrierBookingStatus:           &carrierStatus,
	}

	resp, err := engine.SyncCarrierBooking(ctx, testOrgID, bookingID, "Sync Worker")
	require.NoError(t, err)
	require.NotNil(t, resp)

	b := dl.bookings[bookingID]

	// Confirmed reference is now populated
	require.NotNil(t, b.CarrierBookingReference)
	assert.Equal(t, mscConfirmedRef, *b.CarrierBookingReference)
	// Original request reference is preserved
	require.NotNil(t, b.CarrierBookingRequestReference)
	assert.Equal(t, mscRequestRef, *b.CarrierBookingRequestReference)
	// Internal status promoted to CONFIRMED
	assert.Equal(t, spec.BookingStatusConfirmed, b.Status)
	assert.Equal(t, "CONFIRMED", *b.CarrierBookingStatus)
	require.NotNil(t, b.VesselName)
	assert.Equal(t, "MSC OSCAR", *b.VesselName)
}

// ─────────────────────────────────────────────────────────────────────────────
// Test 5: MSC GET REJECTED maps correctly
// ─────────────────────────────────────────────────────────────────────────────
func TestMSCBookingPhase3_Test5_SyncMapsRejected(t *testing.T) {
	ctx := context.Background()
	testOrgID := int32(18133)
	bookingID := int64(8005)
	mscRequestRef := "c0f994a5-1234-5678-90ab-cdef12345678"

	engine, dl, server, _ := setupMSCBookingEngine(t, func(w http.ResponseWriter, r *http.Request) {
		if r.Method == http.MethodGet && strings.Contains(r.URL.Path, "/v2/bookings/") {
			w.Header().Set("Content-Type", "application/json")
			w.WriteHeader(http.StatusOK)
			w.Write([]byte(fmt.Sprintf(`{
				"carrierBookingRequestReference": "%s",
				"bookingStatus": "REJECTED"
			}`, mscRequestRef)))
			return
		}
		w.WriteHeader(http.StatusNotFound)
	})
	defer server.Close()

	scac := "MSCU"
	carrierStatus := "AWAITING_CARRIER_INTAKE"
	dl.bookings[bookingID] = &spec.RFQBooking{
		ID:                             bookingID,
		OrgID:                          int64(testOrgID),
		BookingNumber:                  "BKG-18133-8005",
		CarrierName:                    "MSC",
		CarrierSCAC:                    &scac,
		Status:                         spec.BookingStatusPendingConfirmation,
		CarrierBookingRequestReference: &mscRequestRef,
		CarrierBookingStatus:           &carrierStatus,
	}

	resp, err := engine.SyncCarrierBooking(ctx, testOrgID, bookingID, "Sync Worker")
	require.NoError(t, err)
	require.NotNil(t, resp)

	b := dl.bookings[bookingID]
	assert.Equal(t, spec.BookingStatusRejected, b.Status)
	assert.Equal(t, "REJECTED", *b.CarrierBookingStatus)
}

// ─────────────────────────────────────────────────────────────────────────────
// Test 6: MSC GET transitional 404 does not reject the booking
// ─────────────────────────────────────────────────────────────────────────────
func TestMSCBookingPhase3_Test6_Transitional404DoesNotReject(t *testing.T) {
	ctx := context.Background()
	testOrgID := int32(18133)
	bookingID := int64(8006)
	mscRequestRef := "c0f994a5-1234-5678-90ab-cdef12345678"

	engine, dl, server, _ := setupMSCBookingEngine(t, func(w http.ResponseWriter, r *http.Request) {
		if r.Method == http.MethodGet && strings.Contains(r.URL.Path, "/v2/bookings/") {
			// Immediate GET 404 after 202 as MSC async intake is in progress
			w.WriteHeader(http.StatusNotFound)
			w.Write([]byte(`{"message": "Booking not yet indexed in cache"}`))
			return
		}
		w.WriteHeader(http.StatusBadRequest)
	})
	defer server.Close()

	scac := "MSCU"
	carrierStatus := "AWAITING_CARRIER_INTAKE"
	dl.bookings[bookingID] = &spec.RFQBooking{
		ID:                             bookingID,
		OrgID:                          int64(testOrgID),
		BookingNumber:                  "BKG-18133-8006",
		CarrierName:                    "MSC",
		CarrierSCAC:                    &scac,
		Status:                         spec.BookingStatusPendingConfirmation,
		CarrierBookingRequestReference: &mscRequestRef,
		CarrierBookingStatus:           &carrierStatus,
	}

	resp, err := engine.SyncCarrierBooking(ctx, testOrgID, bookingID, "Sync Worker")
	require.NoError(t, err, "Transitional 404 must not return an unhandled error")
	require.NotNil(t, resp)

	b := dl.bookings[bookingID]
	// Booking must NOT be rejected or failed
	assert.NotEqual(t, spec.BookingStatusRejected, b.Status)
	assert.Equal(t, spec.BookingStatusPendingConfirmation, b.Status)
	assert.Equal(t, "AWAITING_CARRIER_INTAKE", *b.CarrierBookingStatus)
	assert.Nil(t, b.CarrierBookingError, "No rejection error should be recorded for transitional 404")
}

// ─────────────────────────────────────────────────────────────────────────────
// Test 7: Empty carrier status does not default to CONFIRMED
// ─────────────────────────────────────────────────────────────────────────────
func TestMSCBookingPhase3_Test7_EmptyStatusDoesNotDefaultToConfirmed(t *testing.T) {
	ctx := context.Background()
	testOrgID := int32(18133)
	bookingID := int64(8007)
	mscRequestRef := "c0f994a5-1234-5678-90ab-cdef12345678"

	// Carrier returns 200 OK with empty bookingStatus
	engine, dl, server, _ := setupMSCBookingEngine(t, func(w http.ResponseWriter, r *http.Request) {
		if r.Method == http.MethodGet {
			w.Header().Set("Content-Type", "application/json")
			w.WriteHeader(http.StatusOK)
			w.Write([]byte(fmt.Sprintf(`{
				"carrierBookingRequestReference": "%s",
				"bookingStatus": ""
			}`, mscRequestRef)))
			return
		}
		w.WriteHeader(http.StatusNotFound)
	})
	defer server.Close()

	scac := "MSCU"
	carrierStatus := "AWAITING_CARRIER_INTAKE"
	dl.bookings[bookingID] = &spec.RFQBooking{
		ID:                             bookingID,
		OrgID:                          int64(testOrgID),
		BookingNumber:                  "BKG-18133-8007",
		CarrierName:                    "MSC",
		CarrierSCAC:                    &scac,
		Status:                         spec.BookingStatusPendingConfirmation,
		CarrierBookingRequestReference: &mscRequestRef,
		CarrierBookingStatus:           &carrierStatus,
	}

	resp, err := engine.SyncCarrierBooking(ctx, testOrgID, bookingID, "Sync Worker")
	require.NoError(t, err)
	require.NotNil(t, resp)

	b := dl.bookings[bookingID]
	// Booking must NOT be CONFIRMED
	assert.NotEqual(t, spec.BookingStatusConfirmed, b.Status)
	assert.Equal(t, spec.BookingStatusPendingConfirmation, b.Status)
}

// ─────────────────────────────────────────────────────────────────────────────
// Test 8: Unknown carrier statuses are handled safely
// ─────────────────────────────────────────────────────────────────────────────
func TestMSCBookingPhase3_Test8_UnknownCarrierStatusHandledSafely(t *testing.T) {
	ctx := context.Background()
	testOrgID := int32(18133)
	bookingID := int64(8008)
	mscRequestRef := "c0f994a5-1234-5678-90ab-cdef12345678"

	engine, dl, server, _ := setupMSCBookingEngine(t, func(w http.ResponseWriter, r *http.Request) {
		if r.Method == http.MethodGet {
			w.Header().Set("Content-Type", "application/json")
			w.WriteHeader(http.StatusOK)
			w.Write([]byte(fmt.Sprintf(`{
				"carrierBookingRequestReference": "%s",
				"bookingStatus": "CUSTOM_CARRIER_STATE_99"
			}`, mscRequestRef)))
			return
		}
		w.WriteHeader(http.StatusNotFound)
	})
	defer server.Close()

	scac := "MSCU"
	carrierStatus := "AWAITING_CARRIER_INTAKE"
	dl.bookings[bookingID] = &spec.RFQBooking{
		ID:                             bookingID,
		OrgID:                          int64(testOrgID),
		BookingNumber:                  "BKG-18133-8008",
		CarrierName:                    "MSC",
		CarrierSCAC:                    &scac,
		Status:                         spec.BookingStatusPendingConfirmation,
		CarrierBookingRequestReference: &mscRequestRef,
		CarrierBookingStatus:           &carrierStatus,
	}

	resp, err := engine.SyncCarrierBooking(ctx, testOrgID, bookingID, "Sync Worker")
	require.NoError(t, err)
	require.NotNil(t, resp)

	b := dl.bookings[bookingID]
	// Current internal status is preserved rather than corrupted
	assert.Equal(t, spec.BookingStatusPendingConfirmation, b.Status)
	// Raw carrier status is preserved
	assert.Equal(t, "CUSTOM_CARRIER_STATE_99", *b.CarrierBookingStatus)
}

// ─────────────────────────────────────────────────────────────────────────────
// Test 9: Amendment and cancellation statuses remain independent
// ─────────────────────────────────────────────────────────────────────────────
func TestMSCBookingPhase3_Test9_AmendmentAndCancellationRemainIndependent(t *testing.T) {
	ctx := context.Background()
	testOrgID := int32(18133)
	bookingID := int64(8009)
	mscRequestRef := "c0f994a5-1234-5678-90ab-cdef12345678"
	mscConfirmedRef := "MSC-BKG-8899"

	engine, dl, server, _ := setupMSCBookingEngine(t, func(w http.ResponseWriter, r *http.Request) {
		if r.Method == http.MethodGet {
			w.Header().Set("Content-Type", "application/json")
			w.WriteHeader(http.StatusOK)
			// Carrier returns bookingStatus: CONFIRMED, and an amendmentStatus: AMENDMENT_RECEIVED
			w.Write([]byte(fmt.Sprintf(`{
				"carrierBookingRequestReference": "%s",
				"carrierBookingReference": "%s",
				"bookingStatus": "CONFIRMED",
				"amendmentStatus": "AMENDMENT_RECEIVED"
			}`, mscRequestRef, mscConfirmedRef)))
			return
		}
		w.WriteHeader(http.StatusNotFound)
	})
	defer server.Close()

	scac := "MSCU"
	carrierStatus := "CONFIRMED"
	dl.bookings[bookingID] = &spec.RFQBooking{
		ID:                             bookingID,
		OrgID:                          int64(testOrgID),
		BookingNumber:                  "BKG-18133-8009",
		CarrierName:                    "MSC",
		CarrierSCAC:                    &scac,
		Status:                         spec.BookingStatusConfirmed,
		CarrierBookingRequestReference: &mscRequestRef,
		CarrierBookingReference:        &mscConfirmedRef,
		CarrierBookingStatus:           &carrierStatus,
	}

	resp, err := engine.SyncCarrierBooking(ctx, testOrgID, bookingID, "Sync Worker")
	require.NoError(t, err)
	require.NotNil(t, resp)

	b := dl.bookings[bookingID]
	// Main status must stay CONFIRMED
	assert.Equal(t, spec.BookingStatusConfirmed, b.Status)
	assert.Equal(t, "CONFIRMED", *b.CarrierBookingStatus)
	// Amendment status is stored independently
	if b.CarrierAmendmentStatus != nil {
		assert.Equal(t, "AMENDMENT_RECEIVED", *b.CarrierAmendmentStatus)
	}
}

// ─────────────────────────────────────────────────────────────────────────────
// Test 10-11: Concurrent submissions cannot create duplicate requests
// ─────────────────────────────────────────────────────────────────────────────
func TestMSCBookingPhase3_Test10_11_ConcurrentSubmissionsBlocked(t *testing.T) {
	ctx := context.Background()
	testOrgID := int32(18133)
	bookingID := int64(8010)

	var postCount int32
	engine, dl, server, _ := setupMSCBookingEngine(t, func(w http.ResponseWriter, r *http.Request) {
		if r.Method == http.MethodPost {
			atomic.AddInt32(&postCount, 1)
			time.Sleep(50 * time.Millisecond) // simulate remote latency
			w.Header().Set("Content-Type", "application/json")
			w.WriteHeader(http.StatusAccepted)
			w.Write([]byte(`{"carrierBookingRequestReference": "c0f994a5-concurrent-1"}`))
			return
		}
		w.WriteHeader(http.StatusNotFound)
	})
	defer server.Close()

	scac := "MSCU"
	dl.bookings[bookingID] = &spec.RFQBooking{
		ID:              bookingID,
		OrgID:           int64(testOrgID),
		BookingNumber:   "BKG-18133-8010",
		CarrierName:     "MSC",
		CarrierSCAC:     &scac,
		Status:          spec.BookingStatusRequested,
		OriginPort:      "INNSA",
		DestinationPort: "NLRTM",
	}

	const concurrency = 10
	var wg sync.WaitGroup
	errCount := int32(0)
	successCount := int32(0)

	for i := 0; i < concurrency; i++ {
		wg.Add(1)
		go func() {
			defer wg.Done()
			req := spec.BookWithCarrierRequest{BookingID: bookingID}
			_, err := engine.SubmitCarrierBooking(ctx, testOrgID, bookingID, req, "Concurrent User")
			if err != nil {
				atomic.AddInt32(&errCount, 1)
			} else {
				atomic.AddInt32(&successCount, 1)
			}
		}()
	}
	wg.Wait()

	// Exactly 1 submission to remote carrier can succeed
	assert.Equal(t, int32(1), atomic.LoadInt32(&postCount), "Remote MSC carrier POST must be invoked exactly ONCE")
	assert.Equal(t, int32(1), successCount, "Exactly 1 concurrent request should succeed")
	assert.Equal(t, int32(concurrency-1), errCount, "All other concurrent attempts must be rejected by locking")
}

// ─────────────────────────────────────────────────────────────────────────────
// Test 12-13: Uncertain POST outcome enters safe recovery state SUBMISSION_UNKNOWN
// ─────────────────────────────────────────────────────────────────────────────
func TestMSCBookingPhase3_Test12_13_UncertainPOSTOutcome_EntersSubmissionUnknown(t *testing.T) {
	ctx := context.Background()
	testOrgID := int32(18133)
	bookingID := int64(8012)

	var attemptCount int32
	engine, dl, server, _ := setupMSCBookingEngine(t, func(w http.ResponseWriter, r *http.Request) {
		if r.Method == http.MethodPost {
			atomic.AddInt32(&attemptCount, 1)
			// Sleep longer than the client timeout to trigger network timeout
			time.Sleep(300 * time.Millisecond)
			w.WriteHeader(http.StatusAccepted)
			return
		}
		w.WriteHeader(http.StatusNotFound)
	})
	defer server.Close()

	scac := "MSCU"
	dl.bookings[bookingID] = &spec.RFQBooking{
		ID:              bookingID,
		OrgID:           int64(testOrgID),
		BookingNumber:   "BKG-18133-8012",
		CarrierName:     "MSC",
		CarrierSCAC:     &scac,
		Status:          spec.BookingStatusRequested,
		OriginPort:      "INNSA",
		DestinationPort: "NLRTM",
	}

	// Create a short timeout context to simulate network disconnect/timeout
	shortCtx, cancel := context.WithTimeout(ctx, 80*time.Millisecond)
	defer cancel()

	req := spec.BookWithCarrierRequest{BookingID: bookingID}
	resp, err := engine.SubmitCarrierBooking(shortCtx, testOrgID, bookingID, req, "Officer")
	assert.Error(t, err)
	assert.Nil(t, resp)

	b := dl.bookings[bookingID]
	// 12. Enters safe recovery state SUBMISSION_UNKNOWN
	require.NotNil(t, b.CarrierBookingStatus)
	assert.Equal(t, "SUBMISSION_UNKNOWN", *b.CarrierBookingStatus)
	// Must NOT be marked REJECTED or CONFIRMED
	assert.NotEqual(t, spec.BookingStatusRejected, b.Status)
	assert.NotEqual(t, spec.BookingStatusConfirmed, b.Status)

	// 13. Uncertain submission is NOT automatically retried by backend
	assert.Equal(t, int32(1), atomic.LoadInt32(&attemptCount), "Timeout must not trigger automatic POST retry")
}

// ─────────────────────────────────────────────────────────────────────────────
// Test 14: Existing request reference is not overwritten by a duplicate operation
// ─────────────────────────────────────────────────────────────────────────────
func TestMSCBookingPhase3_Test14_ExistingRequestRefNotOverwritten(t *testing.T) {
	ctx := context.Background()
	testOrgID := int32(18133)
	bookingID := int64(8014)
	existingRef := "c0f994a5-original-ref"

	engine, dl, server, _ := setupMSCBookingEngine(t, func(w http.ResponseWriter, r *http.Request) {
		t.Fatalf("Remote carrier should not be called when booking already has an active reference")
	})
	defer server.Close()

	scac := "MSCU"
	carrierStatus := "AWAITING_CARRIER_INTAKE"
	dl.bookings[bookingID] = &spec.RFQBooking{
		ID:                             bookingID,
		OrgID:                          int64(testOrgID),
		BookingNumber:                  "BKG-18133-8014",
		CarrierName:                    "MSC",
		CarrierSCAC:                    &scac,
		Status:                         spec.BookingStatusPendingConfirmation,
		CarrierBookingRequestReference: &existingRef,
		CarrierBookingStatus:           &carrierStatus,
	}

	req := spec.BookWithCarrierRequest{BookingID: bookingID}
	resp, err := engine.SubmitCarrierBooking(ctx, testOrgID, bookingID, req, "Duplicate Clicker")
	require.NoError(t, err)
	require.NotNil(t, resp)

	b := dl.bookings[bookingID]
	assert.Equal(t, existingRef, *b.CarrierBookingRequestReference)
}

// ─────────────────────────────────────────────────────────────────────────────
// Test 15: Stale synchronization responses cannot regress confirmed state
// ─────────────────────────────────────────────────────────────────────────────
func TestMSCBookingPhase3_Test15_StaleSyncCannotRegressConfirmed(t *testing.T) {
	ctx := context.Background()
	testOrgID := int32(18133)
	bookingID := int64(8015)
	confirmedRef := "MSC-CONFIRMED-9999"
	requestRef := "c0f994a5-req-1"

	// Carrier returns a stale PENDING or RECEIVED status from an outdated cache
	engine, dl, server, _ := setupMSCBookingEngine(t, func(w http.ResponseWriter, r *http.Request) {
		if r.Method == http.MethodGet {
			w.Header().Set("Content-Type", "application/json")
			w.WriteHeader(http.StatusOK)
			w.Write([]byte(fmt.Sprintf(`{
				"carrierBookingRequestReference": "%s",
				"bookingStatus": "RECEIVED"
			}`, requestRef)))
			return
		}
		w.WriteHeader(http.StatusNotFound)
	})
	defer server.Close()

	scac := "MSCU"
	carrierStatus := "CONFIRMED"
	dl.bookings[bookingID] = &spec.RFQBooking{
		ID:                             bookingID,
		OrgID:                          int64(testOrgID),
		BookingNumber:                  "BKG-18133-8015",
		CarrierName:                    "MSC",
		CarrierSCAC:                    &scac,
		Status:                         spec.BookingStatusConfirmed,
		CarrierBookingRequestReference: &requestRef,
		CarrierBookingReference:        &confirmedRef,
		CarrierBookingStatus:           &carrierStatus,
	}

	resp, err := engine.SyncCarrierBooking(ctx, testOrgID, bookingID, "Sync Worker")
	require.NoError(t, err)
	require.NotNil(t, resp)

	b := dl.bookings[bookingID]
	// Booking must remain CONFIRMED and confirmed reference must not be wiped out
	assert.Equal(t, spec.BookingStatusConfirmed, b.Status)
	assert.Equal(t, "CONFIRMED", *b.CarrierBookingStatus)
	assert.Equal(t, confirmedRef, *b.CarrierBookingReference)
}

// ─────────────────────────────────────────────────────────────────────────────
// Test 16-18: Multi-carrier regression (Maersk, Hapag-Lloyd, Capability checks)
// ─────────────────────────────────────────────────────────────────────────────
func TestMSCBookingPhase3_Test16_17_18_MultiCarrierRegression(t *testing.T) {
	ctx := context.Background()
	testOrgID := int32(18133)

	// 16. Maersk booking lifecycle remains unchanged
	maerskBookingID := int64(9001)
	maerskMockServer := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		w.Header().Set("Content-Type", "application/json")
		if strings.Contains(r.URL.Path, "/booking/v1/bookings") {
			w.WriteHeader(http.StatusOK)
			w.Write([]byte(`{
				"booking_number": "MSK-BKG-PHASE3-001",
				"status": "CONFIRMED",
				"vessel_name": "MAERSK MC-KINNEY"
			}`))
			return
		}
		w.WriteHeader(http.StatusNotFound)
	}))
	defer maerskMockServer.Close()

	encryptionKey := "12345678901234567890123456789012"
	maerskName := "A.P. Moller – Maersk"
	rawCreds := fmt.Sprintf(`{"api_key":"test-key","base_url":"%s"}`, maerskMockServer.URL)
	encCreds, err := crypto.Encrypt(rawCreds, encryptionKey)
	require.NoError(t, err)
	capsJSON := `["TRACKING", "BOOKING"]`

	repo := &mockCarrierRepoForRFQ{
		integrations: []carrierDomain.CarrierIntegration{
			{
				ID:                   301,
				OrgID:                int64(testOrgID),
				CarrierSCAC:          "MAEU",
				CarrierName:          &maerskName,
				ConnectionStatus:     carrierDomain.StatusConnected,
				Environment:          carrierDomain.EnvSandbox,
				EncryptedCredentials: &encCreds,
				CapabilitiesJSON:     &capsJSON,
				IsEnabled:            true,
			},
		},
	}
	carrierSvc := carrierService.NewCarrierService(repo, encryptionKey)
	dl := newMemoryBookingDL()
	engine := rfq.NewCarrierBookingEngine(dl, carrierSvc)

	maerskSCAC := "MAEU"
	dl.bookings[maerskBookingID] = &spec.RFQBooking{
		ID:              maerskBookingID,
		OrgID:           int64(testOrgID),
		BookingNumber:   "BKG-18133-9001",
		CarrierName:     "Maersk",
		CarrierSCAC:     &maerskSCAC,
		Status:          spec.BookingStatusRequested,
		OriginPort:      "INNSA",
		DestinationPort: "NLRTM",
	}

	resp, err := engine.SubmitCarrierBooking(ctx, testOrgID, maerskBookingID, spec.BookWithCarrierRequest{BookingID: maerskBookingID}, "User")
	require.NoError(t, err)
	assert.Equal(t, spec.BookingStatusConfirmed, resp.Booking.Status)
	assert.Equal(t, "MSK-BKG-PHASE3-001", *resp.Booking.CarrierBookingReference)

	// 17. Hapag-Lloyd behavior remains unchanged (unconnected returns explicit error)
	hlcuBookingID := int64(9002)
	hlcuSCAC := "HLCU"
	dl.bookings[hlcuBookingID] = &spec.RFQBooking{
		ID:              hlcuBookingID,
		OrgID:           int64(testOrgID),
		BookingNumber:   "BKG-18133-9002",
		CarrierName:     "Hapag-Lloyd AG",
		CarrierSCAC:     &hlcuSCAC,
		Status:          spec.BookingStatusDraft,
		OriginPort:      "INNSA",
		DestinationPort: "DEHAM",
	}

	hlResp, hlErr := engine.SubmitCarrierBooking(ctx, testOrgID, hlcuBookingID, spec.BookWithCarrierRequest{BookingID: hlcuBookingID}, "User")
	assert.Error(t, hlErr)
	assert.Nil(t, hlResp)
	assert.Contains(t, hlErr.Error(), "not configured")

	// 18. Capability checks work
	assert.Equal(t, "MAEU", rfq.ResolveCarrierSCAC("MAEU", ""))
	assert.Equal(t, "MSCU", rfq.ResolveCarrierSCAC("", "MSC Mediterranean Shipping Company"))
}

// ─────────────────────────────────────────────────────────────────────────────
// Tenant Isolation and Security
// ─────────────────────────────────────────────────────────────────────────────
func TestMSCBookingPhase3_TenantIsolation(t *testing.T) {
	ctx := context.Background()
	orgA := int32(18133)
	orgB := int32(99999)
	bookingID := int64(8099)

	engine, dl, server, _ := setupMSCBookingEngine(t, func(w http.ResponseWriter, r *http.Request) {
		w.WriteHeader(http.StatusOK)
	})
	defer server.Close()

	scac := "MSCU"
	dl.bookings[bookingID] = &spec.RFQBooking{
		ID:            bookingID,
		OrgID:         int64(orgA),
		BookingNumber: "BKG-18133-8099",
		CarrierName:   "MSC",
		CarrierSCAC:   &scac,
		Status:        spec.BookingStatusRequested,
	}

	// OrgB attempts to submit booking owned by OrgA
	resp, err := engine.SubmitCarrierBooking(ctx, orgB, bookingID, spec.BookWithCarrierRequest{BookingID: bookingID}, "Malicious Actor")
	assert.Error(t, err)
	assert.Nil(t, resp)
	assert.Contains(t, err.Error(), "not found")

	// OrgB attempts to sync booking owned by OrgA
	syncResp, syncErr := engine.SyncCarrierBooking(ctx, orgB, bookingID, "Malicious Actor")
	assert.Error(t, syncErr)
	assert.Nil(t, syncResp)
	assert.Contains(t, syncErr.Error(), "not found")
}

// ─────────────────────────────────────────────────────────────────────────────
// Safety Audit: SUBMISSION_UNKNOWN Lifecycle, Lock Safety & Authorized Resolution
// ─────────────────────────────────────────────────────────────────────────────
func TestMSCBookingPhase3_SafetyAudit_SubmissionUnknownLifecycle(t *testing.T) {
	ctx := context.Background()
	testOrgID := int32(18133)
	bookingID := int64(8020)

	var postCount int32
	engine, dl, server, _ := setupMSCBookingEngine(t, func(w http.ResponseWriter, r *http.Request) {
		if r.Method == http.MethodPost {
			atomic.AddInt32(&postCount, 1)
			w.Header().Set("Content-Type", "application/json")
			w.WriteHeader(http.StatusAccepted)
			w.Write([]byte(`{"carrierBookingRequestReference": "c0f994a5-after-resolution"}`))
			return
		}
		// If GET is called without valid MSC reference, return 404
		w.WriteHeader(http.StatusNotFound)
	})
	defer server.Close()

	scac := "MSCU"
	submissionUnknown := "SUBMISSION_UNKNOWN"
	dl.bookings[bookingID] = &spec.RFQBooking{
		ID:                   bookingID,
		OrgID:                int64(testOrgID),
		BookingNumber:        "BKG-18133-8020",
		CarrierName:          "MSC",
		CarrierSCAC:          &scac,
		Status:               "SUBMISSION_UNKNOWN",
		OriginPort:           "INNSA",
		DestinationPort:      "NLRTM",
		CarrierBookingStatus: &submissionUnknown,
	}

	// 1. SUBMISSION_UNKNOWN blocks another POST attempt
	resp, err := engine.SubmitCarrierBooking(ctx, testOrgID, bookingID, spec.BookWithCarrierRequest{BookingID: bookingID}, "User")
	assert.Error(t, err, "SubmitCarrierBooking must be blocked when status is SUBMISSION_UNKNOWN")
	assert.Nil(t, resp)
	assert.Contains(t, err.Error(), "previous submission outcome is unknown")

	// 2. Even with ForceRetry=true, submission is blocked by lock safety
	respForce, errForce := engine.SubmitCarrierBooking(ctx, testOrgID, bookingID, spec.BookWithCarrierRequest{BookingID: bookingID, ForceRetry: true}, "User")
	assert.Error(t, errForce, "ForceRetry must NOT bypass SUBMISSION_UNKNOWN safety guard")
	assert.Nil(t, respForce)

	// 3. Failed sync preserves SUBMISSION_UNKNOWN and does not clear it
	syncResp, syncErr := engine.SyncCarrierBooking(ctx, testOrgID, bookingID, "User")
	assert.Error(t, syncErr, "SyncCarrierBooking must reject sync without MSC reference")
	assert.Nil(t, syncResp)
	b := dl.bookings[bookingID]
	assert.Equal(t, "SUBMISSION_UNKNOWN", *b.CarrierBookingStatus, "Failed sync must preserve SUBMISSION_UNKNOWN status")

	// 4. Authorized operator resolution requires justification
	badResResp, badResErr := engine.ResolveUnknownSubmission(ctx, testOrgID, bookingID, spec.ResolveUnknownSubmissionRequest{
		BookingID:  bookingID,
		Resolution: "NOT_ACCEPTED_BY_CARRIER",
		Notes:      "short", // too short, < 10 chars
	}, "Operator")
	assert.Error(t, badResErr)
	assert.Nil(t, badResResp)
	assert.Contains(t, badResErr.Error(), "minimum 10 characters")

	// 5. Authorized resolution with valid justification unlocks resubmission
	validResResp, validResErr := engine.ResolveUnknownSubmission(ctx, testOrgID, bookingID, spec.ResolveUnknownSubmissionRequest{
		BookingID:  bookingID,
		Resolution: "NOT_ACCEPTED_BY_CARRIER",
		Notes:      "Verified via MSC portal: no booking request was registered for channel ref BKG-18133-8020.",
	}, "Audit Officer")
	require.NoError(t, validResErr)
	require.NotNil(t, validResResp)
	assert.Equal(t, "NOT_ACCEPTED", *dl.bookings[bookingID].CarrierBookingStatus)
	assert.Equal(t, spec.BookingStatusRequested, dl.bookings[bookingID].Status)

	// 6. Resubmission now succeeds cleanly after authorized resolution
	resubmitResp, resubmitErr := engine.SubmitCarrierBooking(ctx, testOrgID, bookingID, spec.BookWithCarrierRequest{BookingID: bookingID}, "User")
	require.NoError(t, resubmitErr)
	require.NotNil(t, resubmitResp)
	assert.Equal(t, int32(1), atomic.LoadInt32(&postCount), "Remote MSC carrier POST must now be invoked after resolution")
	assert.Equal(t, "c0f994a5-after-resolution", *dl.bookings[bookingID].CarrierBookingRequestReference)
	assert.Equal(t, "AWAITING_CARRIER_INTAKE", *dl.bookings[bookingID].CarrierBookingStatus)

	// 7. Tenant isolation for resolution
	orgB := int32(99999)
	dl.bookings[bookingID].CarrierBookingStatus = &submissionUnknown
	dl.bookings[bookingID].Status = "SUBMISSION_UNKNOWN"
	tenantResp, tenantErr := engine.ResolveUnknownSubmission(ctx, orgB, bookingID, spec.ResolveUnknownSubmissionRequest{
		BookingID:  bookingID,
		Resolution: "NOT_ACCEPTED_BY_CARRIER",
		Notes:      "Unauthorized tenant attempt to resolve booking.",
	}, "Malicious Actor")
	assert.Error(t, tenantErr)
	assert.Nil(t, tenantResp)
	assert.Contains(t, tenantErr.Error(), "not found")
}

// ─────────────────────────────────────────────────────────────────────────────
// Verification Item 1: ResolveUnknownSubmission Authorization & RBAC
// ─────────────────────────────────────────────────────────────────────────────
type dummyBLForAuthTest struct {
	rfq.BusinessLogic
	capturedUser string
	capturedReq  spec.ResolveUnknownSubmissionRequest
}

func (d *dummyBLForAuthTest) ResolveUnknownSubmission(ctx context.Context, orgID int32, bookingID int64, req spec.ResolveUnknownSubmissionRequest, user string) (*spec.BookingDetailResponse, error) {
	d.capturedUser = user
	d.capturedReq = req
	return &spec.BookingDetailResponse{}, nil
}

func TestMSCBookingPhase3_SafetyAudit_AuthorizationAndRBAC(t *testing.T) {
	dummyBL := &dummyBLForAuthTest{}
	endpoints := rfq.NewAllRFQEndpoints(dummyBL)
	ep := endpoints.ResolveUnknownSubmissionEP

	testOrgID := int32(18133)
	bookingID := int64(8030)

	// 1. Unauthenticated request (no UserContext) is rejected with 401/access error
	ctxNoAuth := context.WithValue(context.Background(), "org_id", testOrgID)
	_, errNoAuth := ep(ctxNoAuth, &spec.ResolveUnknownSubmissionRequest{
		BookingID:  bookingID,
		Resolution: "NOT_ACCEPTED_BY_CARRIER",
		Notes:      "Attempt without authentication context",
	})
	require.Error(t, errNoAuth, "Unauthenticated request must be rejected")
	svcErr, ok := errNoAuth.(*svcerror.ServiceError)
	require.True(t, ok)
	assert.Equal(t, svcerror.ErrInsufficientResourceAccess, svcErr.Code)

	// 2. Ordinary role (VIEWER / CUSTOMER / SALES / HR) is rejected with RBAC permission error
	unauthorizedRoles := []string{"VIEWER", "CUSTOMER", "SALES", "HR", "READONLY", "GUEST"}
	for _, role := range unauthorizedRoles {
		ctxUnauth := context.WithValue(context.Background(), "org_id", testOrgID)
		ctxUnauth = context.WithValue(ctxUnauth, middleware.UserContextKey, middleware.UserContext{
			UserID: 501,
			OrgID:  int64(testOrgID),
			Role:   role,
		})

		_, errRole := ep(ctxUnauth, &spec.ResolveUnknownSubmissionRequest{
			BookingID:  bookingID,
			Resolution: "NOT_ACCEPTED_BY_CARRIER",
			Notes:      "Attempt with unauthorized role",
		})
		require.Error(t, errRole, "Role %s must be rejected by RBAC", role)
		svcErrRole, okRole := errRole.(*svcerror.ServiceError)
		require.True(t, okRole)
		assert.Equal(t, svcerror.ErrInsufficientResourceAccess, svcErrRole.Code)
		assert.Contains(t, svcErrRole.Error(), "not authorized")
	}

	// 3. Authorized operations roles (OPERATIONS, ADMIN, SUPER_ADMIN, LOGISTICS_COORDINATOR) succeed
	authorizedRoles := []string{"OPERATIONS", "ADMIN", "SUPER_ADMIN", "LOGISTICS_COORDINATOR", "LOGISTICS_OPERATOR"}
	for idx, role := range authorizedRoles {
		userID := int64(601 + idx)
		ctxAuth := context.WithValue(context.Background(), "org_id", testOrgID)
		ctxAuth = context.WithValue(ctxAuth, middleware.UserContextKey, middleware.UserContext{
			UserID: userID,
			OrgID:  int64(testOrgID),
			Role:   role,
		})

		res, errAuth := ep(ctxAuth, &spec.ResolveUnknownSubmissionRequest{
			BookingID:  bookingID,
			Resolution: "NOT_ACCEPTED_BY_CARRIER",
			Notes:      "Verified via carrier operations desk",
		})
		require.NoError(t, errAuth, "Authorized role %s must succeed", role)
		require.NotNil(t, res)

		// Verify operator identity is captured with user ID and role
		expectedIdentity := fmt.Sprintf("User #%d (%s)", userID, role)
		assert.Equal(t, expectedIdentity, dummyBL.capturedUser)
		assert.Equal(t, userID, dummyBL.capturedReq.UserID)
	}
}

// ─────────────────────────────────────────────────────────────────────────────
// Verification Item 2: Atomic Resolution and Audit Logging
// ─────────────────────────────────────────────────────────────────────────────
func TestMSCBookingPhase3_SafetyAudit_AtomicResolutionAndAudit(t *testing.T) {
	ctx := context.Background()
	testOrgID := int32(18133)
	bookingID := int64(8031)

	engine, dl, server, _ := setupMSCBookingEngine(t, func(w http.ResponseWriter, r *http.Request) {
		w.WriteHeader(http.StatusNotFound)
	})
	defer server.Close()

	scac := "MSCU"
	submissionUnknown := "SUBMISSION_UNKNOWN"
	dl.bookings[bookingID] = &spec.RFQBooking{
		ID:                   bookingID,
		OrgID:                int64(testOrgID),
		BookingNumber:        "BKG-18133-8031",
		CarrierName:          "MSC",
		CarrierSCAC:          &scac,
		Status:               "SUBMISSION_UNKNOWN",
		OriginPort:           "INNSA",
		DestinationPort:      "NLRTM",
		CarrierBookingStatus: &submissionUnknown,
	}

	// 1. Failed audit insertion rolls back the state transition
	dl.simulateActivityFailure = true
	resFail, errFail := engine.ResolveUnknownSubmission(ctx, testOrgID, bookingID, spec.ResolveUnknownSubmissionRequest{
		BookingID:  bookingID,
		Resolution: "NOT_ACCEPTED_BY_CARRIER",
		Notes:      "Valid notes that should roll back if activity insert fails",
	}, "Operator #1")
	assert.Error(t, errFail)
	assert.Nil(t, resFail)
	assert.Contains(t, errFail.Error(), "simulated activity insertion failure")
	// State must remain SUBMISSION_UNKNOWN
	assert.Equal(t, "SUBMISSION_UNKNOWN", *dl.bookings[bookingID].CarrierBookingStatus, "Failed audit insertion must rollback state transition")
	assert.Equal(t, "SUBMISSION_UNKNOWN", dl.bookings[bookingID].Status)

	// Disable failure simulation
	dl.simulateActivityFailure = false

	// 2. Concurrent resolution requests cannot both succeed
	concurrencyBookingID := int64(8032)
	dl.bookings[concurrencyBookingID] = &spec.RFQBooking{
		ID:                   concurrencyBookingID,
		OrgID:                int64(testOrgID),
		BookingNumber:        "BKG-18133-8032",
		CarrierName:          "MSC",
		CarrierSCAC:          &scac,
		Status:               "SUBMISSION_UNKNOWN",
		OriginPort:           "INNSA",
		DestinationPort:      "NLRTM",
		CarrierBookingStatus: &submissionUnknown,
	}

	var successCount int32
	var failCount int32
	var wg sync.WaitGroup
	numWorkers := 10

	for i := 0; i < numWorkers; i++ {
		wg.Add(1)
		go func(workerID int) {
			defer wg.Done()
			_, err := engine.ResolveUnknownSubmission(ctx, testOrgID, concurrencyBookingID, spec.ResolveUnknownSubmissionRequest{
				BookingID:  concurrencyBookingID,
				Resolution: "NOT_ACCEPTED_BY_CARRIER",
				Notes:      fmt.Sprintf("Concurrent resolution attempt from worker %d", workerID),
			}, fmt.Sprintf("Worker-%d", workerID))
			if err == nil {
				atomic.AddInt32(&successCount, 1)
			} else {
				atomic.AddInt32(&failCount, 1)
			}
		}(i)
	}
	wg.Wait()

	assert.Equal(t, int32(1), atomic.LoadInt32(&successCount), "Exactly one concurrent resolution transaction must commit")
	assert.Equal(t, int32(numWorkers-1), atomic.LoadInt32(&failCount), "All other concurrent resolution transactions must be rolled back")

	// 3. A previously resolved booking cannot be resolved again
	repeatRes, repeatErr := engine.ResolveUnknownSubmission(ctx, testOrgID, concurrencyBookingID, spec.ResolveUnknownSubmissionRequest{
		BookingID:  concurrencyBookingID,
		Resolution: "NOT_ACCEPTED_BY_CARRIER",
		Notes:      "Attempt to resolve an already resolved booking",
	}, "Operator #2")
	assert.Error(t, repeatErr)
	assert.Nil(t, repeatRes)
	assert.Contains(t, repeatErr.Error(), "not in SUBMISSION_UNKNOWN status")

	// 4. Audit history cannot be silently overwritten
	assert.NotEmpty(t, dl.activities)
	var resolvedActivities []spec.TimelineEvent
	for _, act := range dl.activities {
		if act.Action == "CARRIER_SUBMISSION_RESOLVED" {
			resolvedActivities = append(resolvedActivities, act)
		}
	}
	assert.Equal(t, 1, len(resolvedActivities), "Audit history must record exactly one immutable resolution entry")
}

// ─────────────────────────────────────────────────────────────────────────────
// Verification Item 3: Reference and State Validation (8 Independent Cases)
// ─────────────────────────────────────────────────────────────────────────────
func TestMSCBookingPhase3_SafetyAudit_ReferenceAndStateValidation(t *testing.T) {
	ctx := context.Background()
	testOrgID := int32(18133)
	scac := "MSCU"
	submissionUnknown := "SUBMISSION_UNKNOWN"

	engine, dl, server, _ := setupMSCBookingEngine(t, func(w http.ResponseWriter, r *http.Request) {
		w.WriteHeader(http.StatusNotFound)
	})
	defer server.Close()

	// Helper to init a booking in SUBMISSION_UNKNOWN
	initBooking := func(id int64) {
		dl.bookings[id] = &spec.RFQBooking{
			ID:                   id,
			OrgID:                int64(testOrgID),
			BookingNumber:        fmt.Sprintf("BKG-18133-%d", id),
			CarrierName:          "MSC",
			CarrierSCAC:          &scac,
			Status:               "SUBMISSION_UNKNOWN",
			OriginPort:           "INNSA",
			DestinationPort:      "NLRTM",
			CarrierBookingStatus: &submissionUnknown,
		}
	}

	// Case 1: NOT_ACCEPTED_BY_CARRIER with valid audit notes
	// Expect: internal = REQUESTED, carrier = NOT_ACCEPTED
	b1 := int64(8041)
	initBooking(b1)
	resp1, err1 := engine.ResolveUnknownSubmission(ctx, testOrgID, b1, spec.ResolveUnknownSubmissionRequest{
		BookingID:  b1,
		Resolution: "NOT_ACCEPTED_BY_CARRIER",
		Notes:      "Confirmed via MSC customer service: no intake request received.",
	}, "Operator")
	require.NoError(t, err1)
	require.NotNil(t, resp1)
	assert.Equal(t, spec.BookingStatusRequested, dl.bookings[b1].Status, "Case 1 internal status must be REQUESTED")
	assert.Equal(t, "NOT_ACCEPTED", *dl.bookings[b1].CarrierBookingStatus, "Case 1 carrier status must be NOT_ACCEPTED")

	// Case 2: CONFIRMED_BY_CARRIER with carrier request reference
	// Expect: internal = PENDING_CONFIRMATION, carrier = AWAITING_CARRIER_INTAKE
	b2 := int64(8042)
	initBooking(b2)
	reqRef2 := "c0f994a5-1234-5678-90ab-cdef12345678"
	resp2, err2 := engine.ResolveUnknownSubmission(ctx, testOrgID, b2, spec.ResolveUnknownSubmissionRequest{
		BookingID:                      b2,
		Resolution:                     "CONFIRMED_BY_CARRIER",
		CarrierBookingRequestReference: &reqRef2,
		Notes:                          "Located request reference in MSC EDI logs",
	}, "Operator")
	require.NoError(t, err2)
	require.NotNil(t, resp2)
	assert.Equal(t, spec.BookingStatusPendingConfirmation, dl.bookings[b2].Status, "Case 2 internal status must be PENDING_CONFIRMATION")
	assert.Equal(t, "AWAITING_CARRIER_INTAKE", *dl.bookings[b2].CarrierBookingStatus, "Case 2 carrier status must be AWAITING_CARRIER_INTAKE")
	assert.Equal(t, reqRef2, *dl.bookings[b2].CarrierBookingRequestReference)
	assert.Nil(t, dl.bookings[b2].CarrierBookingReference)

	// Case 3: CONFIRMED_BY_CARRIER with confirmed carrier reference
	// Expect: internal = CONFIRMED, carrier = CONFIRMED
	b3 := int64(8043)
	initBooking(b3)
	confRef3 := "MSC1813399"
	resp3, err3 := engine.ResolveUnknownSubmission(ctx, testOrgID, b3, spec.ResolveUnknownSubmissionRequest{
		BookingID:               b3,
		Resolution:              "CONFIRMED_BY_CARRIER",
		CarrierBookingReference: &confRef3,
		Notes:                   "Carrier booking confirmed directly by MSC line agent",
	}, "Operator")
	require.NoError(t, err3)
	require.NotNil(t, resp3)
	assert.Equal(t, spec.BookingStatusConfirmed, dl.bookings[b3].Status, "Case 3 internal status must be CONFIRMED")
	assert.Equal(t, "CONFIRMED", *dl.bookings[b3].CarrierBookingStatus, "Case 3 carrier status must be CONFIRMED")
	assert.Equal(t, confRef3, *dl.bookings[b3].CarrierBookingReference)

	// Case 4: Both references missing
	// Expect: Error requiring at least one carrier reference
	b4 := int64(8044)
	initBooking(b4)
	resp4, err4 := engine.ResolveUnknownSubmission(ctx, testOrgID, b4, spec.ResolveUnknownSubmissionRequest{
		BookingID:  b4,
		Resolution: "CONFIRMED_BY_CARRIER",
		Notes:      "Attempt to confirm carrier acceptance without providing any reference",
	}, "Operator")
	assert.Error(t, err4)
	assert.Nil(t, resp4)
	assert.Contains(t, err4.Error(), "at least one carrier reference")
	assert.Equal(t, "SUBMISSION_UNKNOWN", *dl.bookings[b4].CarrierBookingStatus, "Case 4 status must remain untouched")

	// Case 5: Both references supplied with contradictory information (identical)
	// Expect: Error rejecting contradictory references
	b5 := int64(8045)
	initBooking(b5)
	identicalRef := "MSC-CONTRADICTORY-REF"
	resp5, err5 := engine.ResolveUnknownSubmission(ctx, testOrgID, b5, spec.ResolveUnknownSubmissionRequest{
		BookingID:                      b5,
		Resolution:                     "CONFIRMED_BY_CARRIER",
		CarrierBookingRequestReference: &identicalRef,
		CarrierBookingReference:        &identicalRef,
		Notes:                          "Supplying same value for both request ref and confirmed ref",
	}, "Operator")
	assert.Error(t, err5)
	assert.Nil(t, resp5)
	assert.Contains(t, err5.Error(), "contradictory reference information")
	assert.Equal(t, "SUBMISSION_UNKNOWN", *dl.bookings[b5].CarrierBookingStatus, "Case 5 status must remain untouched")

	// Case 6: Attempt to overwrite an existing carrier reference
	// Expect: Error preventing overwrite of existing confirmed reference
	b6 := int64(8046)
	initBooking(b6)
	existingRef := "MSC-EXISTING-1234"
	dl.bookings[b6].CarrierBookingReference = &existingRef
	differentRef := "MSC-DIFFERENT-9999"
	resp6, err6 := engine.ResolveUnknownSubmission(ctx, testOrgID, b6, spec.ResolveUnknownSubmissionRequest{
		BookingID:               b6,
		Resolution:              "CONFIRMED_BY_CARRIER",
		CarrierBookingReference: &differentRef,
		Notes:                   "Attempting to overwrite existing reference",
	}, "Operator")
	assert.Error(t, err6)
	assert.Nil(t, resp6)
	assert.Contains(t, err6.Error(), "cannot overwrite existing carrier booking reference")
	assert.Equal(t, existingRef, *dl.bookings[b6].CarrierBookingReference, "Existing reference must be preserved")

	// Case 7: Attempt to resolve an already confirmed booking
	// Expect: Error rejecting resolution on already confirmed booking
	b7 := int64(8047)
	confirmedStatus := "CONFIRMED"
	dl.bookings[b7] = &spec.RFQBooking{
		ID:                   b7,
		OrgID:                int64(testOrgID),
		BookingNumber:        "BKG-18133-8047",
		Status:               spec.BookingStatusConfirmed,
		CarrierBookingStatus: &confirmedStatus,
	}
	resp7, err7 := engine.ResolveUnknownSubmission(ctx, testOrgID, b7, spec.ResolveUnknownSubmissionRequest{
		BookingID:  b7,
		Resolution: "NOT_ACCEPTED_BY_CARRIER",
		Notes:      "Attempting to resolve already confirmed booking",
	}, "Operator")
	assert.Error(t, err7)
	assert.Nil(t, resp7)
	assert.Contains(t, err7.Error(), "already confirmed and cannot be resolved")

	// Case 8: Attempt to resolve from another organization
	// Expect: Error rejecting cross-tenant resolution
	b8 := int64(8048)
	initBooking(b8)
	foreignOrgID := int32(77777)
	resp8, err8 := engine.ResolveUnknownSubmission(ctx, foreignOrgID, b8, spec.ResolveUnknownSubmissionRequest{
		BookingID:  b8,
		Resolution: "NOT_ACCEPTED_BY_CARRIER",
		Notes:      "Cross-tenant unauthorized resolution attempt",
	}, "Operator")
	assert.Error(t, err8)
	assert.Nil(t, resp8)
	assert.Contains(t, err8.Error(), "not found for organization")
	assert.Equal(t, "SUBMISSION_UNKNOWN", *dl.bookings[b8].CarrierBookingStatus, "Cross-tenant attempt must not alter booking")
}

// ─────────────────────────────────────────────────────────────────────────────
// Verification Item 4: Submission Lock and Concurrency Safety
// ─────────────────────────────────────────────────────────────────────────────
func TestMSCBookingPhase3_SafetyAudit_SubmissionLockAndConcurrency(t *testing.T) {
	ctx := context.Background()
	testOrgID := int32(18133)
	bookingID := int64(8050)
	scac := "MSCU"
	submissionUnknown := "SUBMISSION_UNKNOWN"

	var mscPostCount int32
	engine, dl, server, _ := setupMSCBookingEngine(t, func(w http.ResponseWriter, r *http.Request) {
		if r.Method == http.MethodPost {
			atomic.AddInt32(&mscPostCount, 1)
			w.Header().Set("Content-Type", "application/json")
			w.WriteHeader(http.StatusAccepted)
			w.Write([]byte(`{"carrierBookingRequestReference": "c0f994a5-concurrent-msc"}`))
			return
		}
		w.WriteHeader(http.StatusNotFound)
	})
	defer server.Close()

	dl.bookings[bookingID] = &spec.RFQBooking{
		ID:                   bookingID,
		OrgID:                int64(testOrgID),
		BookingNumber:        "BKG-18133-8050",
		CarrierName:          "MSC",
		CarrierSCAC:          &scac,
		Status:               "SUBMISSION_UNKNOWN",
		OriginPort:           "INNSA",
		DestinationPort:      "NLRTM",
		CarrierBookingStatus: &submissionUnknown,
	}

	// 1. SUBMISSION_UNKNOWN cannot acquire a new submission lock
	locked, errLock := dl.SetBookingSubmitting(ctx, testOrgID, bookingID)
	require.NoError(t, errLock)
	assert.False(t, locked, "SUBMISSION_UNKNOWN status must NOT acquire submission lock")

	// 2. ForceRetry cannot bypass the lock
	resForce, errForce := engine.SubmitCarrierBooking(ctx, testOrgID, bookingID, spec.BookWithCarrierRequest{
		BookingID:  bookingID,
		ForceRetry: true,
	}, "Operator")
	assert.Error(t, errForce, "ForceRetry must NOT bypass SUBMISSION_UNKNOWN lock guard")
	assert.Nil(t, resForce)
	assert.Equal(t, int32(0), atomic.LoadInt32(&mscPostCount), "No remote MSC POST must be sent when locked")

	// 3. Two concurrent requests cannot both submit (concurrency race test)
	freshBookingID := int64(8051)
	dl.bookings[freshBookingID] = &spec.RFQBooking{
		ID:              freshBookingID,
		OrgID:           int64(testOrgID),
		BookingNumber:   "BKG-18133-8051",
		CarrierName:     "MSC",
		CarrierSCAC:     &scac,
		Status:          spec.BookingStatusRequested,
		OriginPort:      "INNSA",
		DestinationPort: "NLRTM",
	}

	var submitSuccess int32
	var submitFail int32
	var wg sync.WaitGroup
	workers := 10

	for i := 0; i < workers; i++ {
		wg.Add(1)
		go func(workerID int) {
			defer wg.Done()
			_, err := engine.SubmitCarrierBooking(ctx, testOrgID, freshBookingID, spec.BookWithCarrierRequest{
				BookingID: freshBookingID,
			}, fmt.Sprintf("Worker-%d", workerID))
			if err == nil {
				atomic.AddInt32(&submitSuccess, 1)
			} else {
				atomic.AddInt32(&submitFail, 1)
			}
		}(i)
	}
	wg.Wait()

	assert.Equal(t, int32(1), atomic.LoadInt32(&submitSuccess), "Exactly one concurrent submission must succeed")
	assert.Equal(t, int32(workers-1), atomic.LoadInt32(&submitFail), "All other concurrent submissions must be blocked by the submission lock")
	assert.Equal(t, int32(1), atomic.LoadInt32(&mscPostCount), "Remote MSC POST must be invoked exactly once across all concurrent calls")

	// 4. Failed sync cannot reset SUBMISSION_UNKNOWN
	syncResp, syncErr := engine.SyncCarrierBooking(ctx, testOrgID, bookingID, "Sync Worker")
	assert.Error(t, syncErr)
	assert.Nil(t, syncResp)
	assert.Equal(t, "SUBMISSION_UNKNOWN", *dl.bookings[bookingID].CarrierBookingStatus, "Failed sync must NOT reset SUBMISSION_UNKNOWN")

	// 5. Existing MSC references are preserved
	existingRefBookingID := int64(8052)
	existingReqRef := "c0f994a5-existing-req"
	existingStatus := "AWAITING_CARRIER_INTAKE"
	dl.bookings[existingRefBookingID] = &spec.RFQBooking{
		ID:                             existingRefBookingID,
		OrgID:                          int64(testOrgID),
		BookingNumber:                  "BKG-18133-8052",
		CarrierName:                    "MSC",
		CarrierSCAC:                    &scac,
		Status:                         spec.BookingStatusPendingConfirmation,
		CarrierBookingRequestReference: &existingReqRef,
		CarrierBookingStatus:           &existingStatus,
		OriginPort:                     "INNSA",
		DestinationPort:                "NLRTM",
	}

	resExist, errExist := engine.SubmitCarrierBooking(ctx, testOrgID, existingRefBookingID, spec.BookWithCarrierRequest{
		BookingID: existingRefBookingID,
	}, "Operator")
	require.NoError(t, errExist, "Duplicate submit on existing booking should return existing without re-POST")
	require.NotNil(t, resExist)
	assert.Equal(t, existingReqRef, *dl.bookings[existingRefBookingID].CarrierBookingRequestReference, "Existing MSC reference must not be overwritten")
}

