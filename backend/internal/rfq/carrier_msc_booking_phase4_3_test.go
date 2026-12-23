package rfq_test

import (
	"context"
	"net/http"
	"testing"
	"time"

	carrierDomain "github.com/freel/backend/internal/carrier/domain"
	"github.com/freel/backend/internal/rfq"
	"github.com/freel/backend/internal/rfq/spec"
	"github.com/stretchr/testify/assert"
	"github.com/stretchr/testify/require"
)

// =============================================================================
// MSC DCSA Booking API v2.0 — Phase 4.3 Webhook Synchronization Tests
// =============================================================================

// Test 1: Booking matched by carrierBookingReference -> updates status to CONFIRMED
func TestMSCBookingPhase4_3_Webhook_MatchByCarrierBookingReference(t *testing.T) {
	ctx := context.Background()
	testOrgID := int32(18133)
	bookingID := int64(9101)
	mscConfirmedRef := "MSCU11223344"
	mscRequestRef := "REQ-MSC-9101"

	engine, dl, server, _ := setupMSCBookingEngine(t, func(w http.ResponseWriter, r *http.Request) {})
	defer server.Close()

	scac := "MSCU"
	carrierStatus := "SUBMITTED"
	dl.bookings[bookingID] = &spec.RFQBooking{
		ID:                             bookingID,
		OrgID:                          int64(testOrgID),
		BookingNumber:                  "BKG-18133-9101",
		CarrierName:                    "MSC Mediterranean Shipping",
		CarrierSCAC:                    &scac,
		Status:                         spec.BookingStatusPendingConfirmation,
		CarrierBookingStatus:           &carrierStatus,
		CarrierBookingReference:        &mscConfirmedRef,
		CarrierBookingRequestReference: &mscRequestRef,
	}

	notif := &carrierDomain.BookingNotification{
		SpecVersion: "1.0",
		ID:          "evt-phase43-001",
		Source:      "https://api.msc.com/v2/bookings",
		Type:        "org.dcsa.booking.v2",
		Time:        time.Now().UTC(),
		Data: carrierDomain.BookingNotificationData{
			CarrierBookingReference:        mscConfirmedRef,
			CarrierBookingRequestReference: mscRequestRef,
			BookingStatus:                  "CONFIRMED",
		},
	}

	matchedID, err := engine.ProcessCarrierBookingNotification(ctx, testOrgID, notif)
	require.NoError(t, err)
	assert.Equal(t, bookingID, matchedID)

	b := dl.bookings[bookingID]
	assert.Equal(t, spec.BookingStatusConfirmed, b.Status)
	assert.Equal(t, "CONFIRMED", *b.CarrierBookingStatus)
	assert.Equal(t, mscConfirmedRef, *b.CarrierBookingReference)
}

// Test 2: Booking matched by carrierBookingRequestReference -> promotes booking and persists carrierBookingReference
func TestMSCBookingPhase4_3_Webhook_MatchByRequestReference_PromotesBooking(t *testing.T) {
	ctx := context.Background()
	testOrgID := int32(18133)
	bookingID := int64(9102)
	mscRequestRef := "REQ-MSC-9102"
	newConfirmedRef := "MSCU55667788"

	engine, dl, server, _ := setupMSCBookingEngine(t, func(w http.ResponseWriter, r *http.Request) {})
	defer server.Close()

	scac := "MSCU"
	carrierStatus := "SUBMITTED"
	dl.bookings[bookingID] = &spec.RFQBooking{
		ID:                             bookingID,
		OrgID:                          int64(testOrgID),
		BookingNumber:                  "BKG-18133-9102",
		CarrierName:                    "MSC Mediterranean Shipping",
		CarrierSCAC:                    &scac,
		Status:                         spec.BookingStatusPendingConfirmation,
		CarrierBookingStatus:           &carrierStatus,
		CarrierBookingReference:        nil, // Not yet confirmed
		CarrierBookingRequestReference: &mscRequestRef,
	}

	notif := &carrierDomain.BookingNotification{
		SpecVersion: "1.0",
		ID:          "evt-phase43-002",
		Source:      "https://api.msc.com/v2/bookings",
		Type:        "org.dcsa.booking.v2",
		Time:        time.Now().UTC(),
		Data: carrierDomain.BookingNotificationData{
			CarrierBookingReference:        newConfirmedRef,
			CarrierBookingRequestReference: mscRequestRef,
			BookingStatus:                  "CONFIRMED",
		},
	}

	matchedID, err := engine.ProcessCarrierBookingNotification(ctx, testOrgID, notif)
	require.NoError(t, err)
	assert.Equal(t, bookingID, matchedID)

	b := dl.bookings[bookingID]
	assert.Equal(t, spec.BookingStatusConfirmed, b.Status)
	assert.Equal(t, "CONFIRMED", *b.CarrierBookingStatus)
	require.NotNil(t, b.CarrierBookingReference)
	assert.Equal(t, newConfirmedRef, *b.CarrierBookingReference, "Confirmed reference received in webhook must be recorded")
}

// Test 3: Booking matched by bookingChannelReference (nested in data.booking)
func TestMSCBookingPhase4_3_Webhook_MatchByBookingChannelReference(t *testing.T) {
	ctx := context.Background()
	testOrgID := int32(18133)
	bookingID := int64(9103)
	bookingNumber := "BKG-18133-9103"
	mscConfirmedRef := "MSCU99001122"

	engine, dl, server, _ := setupMSCBookingEngine(t, func(w http.ResponseWriter, r *http.Request) {})
	defer server.Close()

	scac := "MSCU"
	carrierStatus := "SUBMITTED"
	dl.bookings[bookingID] = &spec.RFQBooking{
		ID:                   bookingID,
		OrgID:                int64(testOrgID),
		BookingNumber:        bookingNumber,
		CarrierName:          "MSC Mediterranean Shipping",
		CarrierSCAC:          &scac,
		Status:               spec.BookingStatusPendingConfirmation,
		CarrierBookingStatus: &carrierStatus,
	}

	notif := &carrierDomain.BookingNotification{
		SpecVersion: "1.0",
		ID:          "evt-phase43-003",
		Source:      "https://api.msc.com/v2/bookings",
		Type:        "org.dcsa.booking.v2",
		Time:        time.Now().UTC(),
		Data: carrierDomain.BookingNotificationData{
			BookingStatus: "CONFIRMED",
			Booking: &carrierDomain.BookingResponse{
				CarrierBookingReference: mscConfirmedRef,
				BookingChannelReference: bookingNumber,
				BookingStatus:           "CONFIRMED",
			},
		},
	}

	matchedID, err := engine.ProcessCarrierBookingNotification(ctx, testOrgID, notif)
	require.NoError(t, err)
	assert.Equal(t, bookingID, matchedID)

	b := dl.bookings[bookingID]
	assert.Equal(t, spec.BookingStatusConfirmed, b.Status)
	assert.Equal(t, "CONFIRMED", *b.CarrierBookingStatus)
	assert.Equal(t, mscConfirmedRef, *b.CarrierBookingReference)
}

// Test 4: Unmatched booking -> event returns 0 without error, no booking state mutated
func TestMSCBookingPhase4_3_Webhook_UnmatchedBooking(t *testing.T) {
	ctx := context.Background()
	testOrgID := int32(18133)
	unknownRef := "UNKNOWN-REF-999"

	engine, dl, server, _ := setupMSCBookingEngine(t, func(w http.ResponseWriter, r *http.Request) {})
	defer server.Close()

	notif := &carrierDomain.BookingNotification{
		SpecVersion: "1.0",
		ID:          "evt-phase43-004",
		Source:      "https://api.msc.com/v2/bookings",
		Type:        "org.dcsa.booking.v2",
		Time:        time.Now().UTC(),
		Data: carrierDomain.BookingNotificationData{
			CarrierBookingReference: unknownRef,
			BookingStatus:           "CONFIRMED",
		},
	}

	matchedID, err := engine.ProcessCarrierBookingNotification(ctx, testOrgID, notif)
	require.Error(t, err)
	require.ErrorIs(t, err, rfq.ErrNoMatchingBooking, "Unmatched webhook should return ErrNoMatchingBooking")
	assert.Equal(t, int64(0), matchedID)
	assert.Empty(t, dl.bookings)
}

// Test 5: Ambiguous booking (>1 matches) -> returns error and rejects state update
func TestMSCBookingPhase4_3_Webhook_AmbiguousBooking_RejectsUpdate(t *testing.T) {
	ctx := context.Background()
	testOrgID := int32(18133)
	sharedRef := "DUPLICATE-REF-123"

	engine, dl, server, _ := setupMSCBookingEngine(t, func(w http.ResponseWriter, r *http.Request) {})
	defer server.Close()

	scac := "MSCU"
	status1 := "SUBMITTED"
	dl.bookings[9105] = &spec.RFQBooking{
		ID:                      9105,
		OrgID:                   int64(testOrgID),
		BookingNumber:           "BKG-18133-9105",
		CarrierSCAC:             &scac,
		CarrierBookingReference: &sharedRef,
		Status:                  spec.BookingStatusPendingConfirmation,
		CarrierBookingStatus:    &status1,
	}
	dl.bookings[9106] = &spec.RFQBooking{
		ID:                      9106,
		OrgID:                   int64(testOrgID),
		BookingNumber:           "BKG-18133-9106",
		CarrierSCAC:             &scac,
		CarrierBookingReference: &sharedRef,
		Status:                  spec.BookingStatusPendingConfirmation,
		CarrierBookingStatus:    &status1,
	}

	notif := &carrierDomain.BookingNotification{
		SpecVersion: "1.0",
		ID:          "evt-phase43-005",
		Source:      "https://api.msc.com/v2/bookings",
		Type:        "org.dcsa.booking.v2",
		Time:        time.Now().UTC(),
		Data: carrierDomain.BookingNotificationData{
			CarrierBookingReference: sharedRef,
			BookingStatus:           "CONFIRMED",
		},
	}

	matchedID, err := engine.ProcessCarrierBookingNotification(ctx, testOrgID, notif)
	require.Error(t, err, "Ambiguous match must be rejected")
	require.ErrorIs(t, err, rfq.ErrAmbiguousBookingMatch)
	assert.Equal(t, int64(0), matchedID)

	// Neither booking mutated
	assert.Equal(t, spec.BookingStatusPendingConfirmation, dl.bookings[9105].Status)
	assert.Equal(t, spec.BookingStatusPendingConfirmation, dl.bookings[9106].Status)
}

// Test 6: Cross-tenant isolation -> webhook for Org A cannot mutate Org B's booking
func TestMSCBookingPhase4_3_Webhook_CrossTenantIsolation(t *testing.T) {
	ctx := context.Background()
	orgA := int32(1001)
	orgB := int32(2002)
	bookingID := int64(9107)
	targetRef := "MSCU-TENANT-SECRET"

	engine, dl, server, _ := setupMSCBookingEngine(t, func(w http.ResponseWriter, r *http.Request) {})
	defer server.Close()

	scac := "MSCU"
	statusOrgB := "SUBMITTED"
	dl.bookings[bookingID] = &spec.RFQBooking{
		ID:                      bookingID,
		OrgID:                   int64(orgB), // Belongs to Org B
		BookingNumber:           "BKG-ORG-B-9107",
		CarrierSCAC:             &scac,
		CarrierBookingReference: &targetRef,
		Status:                  spec.BookingStatusPendingConfirmation,
		CarrierBookingStatus:    &statusOrgB,
	}

	// Incoming webhook processed in context of Org A
	notif := &carrierDomain.BookingNotification{
		SpecVersion: "1.0",
		ID:          "evt-phase43-006",
		Source:      "https://api.msc.com/v2/bookings",
		Type:        "org.dcsa.booking.v2",
		Time:        time.Now().UTC(),
		Data: carrierDomain.BookingNotificationData{
			CarrierBookingReference: targetRef,
			BookingStatus:           "CONFIRMED",
		},
	}

	matchedID, err := engine.ProcessCarrierBookingNotification(ctx, orgA, notif)
	require.Error(t, err)
	require.ErrorIs(t, err, rfq.ErrNoMatchingBooking, "Org A must not match Org B's booking")
	assert.Equal(t, int64(0), matchedID)

	// Org B's booking remains strictly unchanged
	assert.Equal(t, spec.BookingStatusPendingConfirmation, dl.bookings[bookingID].Status)
	assert.Equal(t, "SUBMITTED", *dl.bookings[bookingID].CarrierBookingStatus)
}

// Test 7: Amendment webhook (AMENDMENT_CONFIRMED) updates carrier_amendment_status independently and resolves AMENDMENT_UNKNOWN
func TestMSCBookingPhase4_3_Webhook_AmendmentConfirmed_ResolvesUnknown(t *testing.T) {
	ctx := context.Background()
	testOrgID := int32(18133)
	bookingID := int64(9108)
	mscConfirmedRef := "MSCU33445566"

	engine, dl, server, _ := setupMSCBookingEngine(t, func(w http.ResponseWriter, r *http.Request) {})
	defer server.Close()

	scac := "MSCU"
	carrierStatus := "CONFIRMED"
	amendmentStatus := "AMENDMENT_UNKNOWN" // Waiting for carrier resolution
	cancellationStatus := "CANCELLATION_DECLINED"
	dl.bookings[bookingID] = &spec.RFQBooking{
		ID:                        bookingID,
		OrgID:                     int64(testOrgID),
		BookingNumber:             "BKG-18133-9108",
		CarrierSCAC:               &scac,
		CarrierBookingReference:   &mscConfirmedRef,
		Status:                    spec.BookingStatusConfirmed,
		CarrierBookingStatus:      &carrierStatus,
		CarrierAmendmentStatus:    &amendmentStatus,
		CarrierCancellationStatus: &cancellationStatus,
	}

	notif := &carrierDomain.BookingNotification{
		SpecVersion: "1.0",
		ID:          "evt-phase43-007",
		Source:      "https://api.msc.com/v2/bookings",
		Type:        "org.dcsa.booking.v2",
		Time:        time.Now().UTC(),
		Data: carrierDomain.BookingNotificationData{
			CarrierBookingReference: mscConfirmedRef,
			BookingStatus:           "CONFIRMED",
			AmendedBookingStatus:    "AMENDMENT_CONFIRMED",
		},
	}

	matchedID, err := engine.ProcessCarrierBookingNotification(ctx, testOrgID, notif)
	require.NoError(t, err)
	assert.Equal(t, bookingID, matchedID)

	b := dl.bookings[bookingID]
	// 1. carrier_amendment_status resolved to AMENDMENT_CONFIRMED
	require.NotNil(t, b.CarrierAmendmentStatus)
	assert.Equal(t, "AMENDMENT_CONFIRMED", *b.CarrierAmendmentStatus)

	// 2. Main and carrier booking status preserved as CONFIRMED
	assert.Equal(t, spec.BookingStatusConfirmed, b.Status)
	assert.Equal(t, "CONFIRMED", *b.CarrierBookingStatus)

	// 3. Independent cancellation status preserved
	require.NotNil(t, b.CarrierCancellationStatus)
	assert.Equal(t, "CANCELLATION_DECLINED", *b.CarrierCancellationStatus)
}

// Test 8: Cancellation webhooks: CANCELLATION_CONFIRMED, CANCELLATION_DECLINED, CANCELLATION_RECEIVED
func TestMSCBookingPhase4_3_Webhook_CancellationLifecycle(t *testing.T) {
	ctx := context.Background()
	testOrgID := int32(18133)
	bookingID := int64(9109)
	mscConfirmedRef := "MSCU77889900"

	engine, dl, server, _ := setupMSCBookingEngine(t, func(w http.ResponseWriter, r *http.Request) {})
	defer server.Close()

	scac := "MSCU"
	carrierStatus := "CONFIRMED"
	cancellationUnknown := "CANCELLATION_UNKNOWN"
	dl.bookings[bookingID] = &spec.RFQBooking{
		ID:                        bookingID,
		OrgID:                     int64(testOrgID),
		BookingNumber:             "BKG-18133-9109",
		CarrierSCAC:               &scac,
		CarrierBookingReference:   &mscConfirmedRef,
		Status:                    spec.BookingStatusConfirmed,
		CarrierBookingStatus:      &carrierStatus,
		CarrierCancellationStatus: &cancellationUnknown,
	}

	// Sub-test A: CANCELLATION_RECEIVED does NOT mark booking CANCELLED
	notifReceived := &carrierDomain.BookingNotification{
		SpecVersion: "1.0",
		ID:          "evt-phase43-008a",
		Source:      "https://api.msc.com/v2/bookings",
		Type:        "org.dcsa.booking.v2",
		Time:        time.Now().UTC(),
		Data: carrierDomain.BookingNotificationData{
			CarrierBookingReference:   mscConfirmedRef,
			BookingStatus:             "CONFIRMED",
			BookingCancellationStatus: "CANCELLATION_RECEIVED",
		},
	}
	_, err := engine.ProcessCarrierBookingNotification(ctx, testOrgID, notifReceived)
	require.NoError(t, err)

	b := dl.bookings[bookingID]
	assert.Equal(t, spec.BookingStatusConfirmed, b.Status, "CANCELLATION_RECEIVED must NOT cancel main booking")
	assert.Equal(t, "CANCELLATION_RECEIVED", *b.CarrierCancellationStatus)

	// Sub-test B: CANCELLATION_DECLINED leaves main status CONFIRMED
	notifDeclined := &carrierDomain.BookingNotification{
		SpecVersion: "1.0",
		ID:          "evt-phase43-008b",
		Source:      "https://api.msc.com/v2/bookings",
		Type:        "org.dcsa.booking.v2",
		Time:        time.Now().UTC(),
		Data: carrierDomain.BookingNotificationData{
			CarrierBookingReference:   mscConfirmedRef,
			BookingStatus:             "CONFIRMED",
			BookingCancellationStatus: "CANCELLATION_DECLINED",
		},
	}
	_, err = engine.ProcessCarrierBookingNotification(ctx, testOrgID, notifDeclined)
	require.NoError(t, err)

	b = dl.bookings[bookingID]
	assert.Equal(t, spec.BookingStatusConfirmed, b.Status, "CANCELLATION_DECLINED leaves main booking CONFIRMED")
	assert.Equal(t, "CANCELLATION_DECLINED", *b.CarrierCancellationStatus)

	// Sub-test C: CANCELLATION_CONFIRMED transitions main status to CANCELLED and resolves CANCELLATION_UNKNOWN
	notifConfirmed := &carrierDomain.BookingNotification{
		SpecVersion: "1.0",
		ID:          "evt-phase43-008c",
		Source:      "https://api.msc.com/v2/bookings",
		Type:        "org.dcsa.booking.v2",
		Time:        time.Now().UTC(),
		Data: carrierDomain.BookingNotificationData{
			CarrierBookingReference:   mscConfirmedRef,
			BookingStatus:             "CANCELLED",
			BookingCancellationStatus: "CANCELLATION_CONFIRMED",
		},
	}
	_, err = engine.ProcessCarrierBookingNotification(ctx, testOrgID, notifConfirmed)
	require.NoError(t, err)

	b = dl.bookings[bookingID]
	assert.Equal(t, spec.BookingStatusCancelled, b.Status, "CANCELLATION_CONFIRMED transitions main booking to CANCELLED")
	assert.Equal(t, "CANCELLED", *b.CarrierBookingStatus)
	assert.Equal(t, "CANCELLATION_CONFIRMED", *b.CarrierCancellationStatus)
}

// Test 9: Independent status dimensions: amendment webhook does not alter cancellation status and vice versa
func TestMSCBookingPhase4_3_Webhook_IndependentStatusDimensions(t *testing.T) {
	ctx := context.Background()
	testOrgID := int32(18133)
	bookingID := int64(9110)
	mscConfirmedRef := "MSCU22334455"

	engine, dl, server, _ := setupMSCBookingEngine(t, func(w http.ResponseWriter, r *http.Request) {})
	defer server.Close()

	scac := "MSCU"
	carrierStatus := "CONFIRMED"
	amendmentConfirmed := "AMENDMENT_CONFIRMED"
	cancellationReceived := "CANCELLATION_RECEIVED"
	dl.bookings[bookingID] = &spec.RFQBooking{
		ID:                        bookingID,
		OrgID:                     int64(testOrgID),
		BookingNumber:             "BKG-18133-9110",
		CarrierSCAC:               &scac,
		CarrierBookingReference:   &mscConfirmedRef,
		Status:                    spec.BookingStatusConfirmed,
		CarrierBookingStatus:      &carrierStatus,
		CarrierAmendmentStatus:    &amendmentConfirmed,
		CarrierCancellationStatus: &cancellationReceived,
	}

	// Webhook reports an amendment event only
	notifAmend := &carrierDomain.BookingNotification{
		SpecVersion: "1.0",
		ID:          "evt-phase43-009a",
		Source:      "https://api.msc.com/v2/bookings",
		Type:        "org.dcsa.booking.v2",
		Time:        time.Now().UTC(),
		Data: carrierDomain.BookingNotificationData{
			CarrierBookingReference: mscConfirmedRef,
			BookingStatus:           "CONFIRMED",
			AmendedBookingStatus:    "AMENDMENT_DECLINED",
		},
	}
	_, err := engine.ProcessCarrierBookingNotification(ctx, testOrgID, notifAmend)
	require.NoError(t, err)

	b := dl.bookings[bookingID]
	assert.Equal(t, "AMENDMENT_DECLINED", *b.CarrierAmendmentStatus)
	assert.Equal(t, "CANCELLATION_RECEIVED", *b.CarrierCancellationStatus, "Cancellation status must remain untouched")

	// Webhook reports cancellation event only
	notifCancel := &carrierDomain.BookingNotification{
		SpecVersion: "1.0",
		ID:          "evt-phase43-009b",
		Source:      "https://api.msc.com/v2/bookings",
		Type:        "org.dcsa.booking.v2",
		Time:        time.Now().UTC(),
		Data: carrierDomain.BookingNotificationData{
			CarrierBookingReference:   mscConfirmedRef,
			BookingStatus:             "CONFIRMED",
			BookingCancellationStatus: "CANCELLATION_DECLINED",
		},
	}
	_, err = engine.ProcessCarrierBookingNotification(ctx, testOrgID, notifCancel)
	require.NoError(t, err)

	b = dl.bookings[bookingID]
	assert.Equal(t, "AMENDMENT_DECLINED", *b.CarrierAmendmentStatus, "Amendment status must remain untouched")
	assert.Equal(t, "CANCELLATION_DECLINED", *b.CarrierCancellationStatus)
}

// Test 10: Out-of-order event protection: stale RECEIVED cannot regress CONFIRMED or CANCELLED status
func TestMSCBookingPhase4_3_Webhook_OutOfOrderProtection(t *testing.T) {
	ctx := context.Background()
	testOrgID := int32(18133)
	bookingID := int64(9111)
	mscConfirmedRef := "MSCU66778899"

	engine, dl, server, _ := setupMSCBookingEngine(t, func(w http.ResponseWriter, r *http.Request) {})
	defer server.Close()

	scac := "MSCU"
	carrierStatus := "CONFIRMED"
	amendmentConfirmed := "AMENDMENT_CONFIRMED"
	dl.bookings[bookingID] = &spec.RFQBooking{
		ID:                      bookingID,
		OrgID:                   int64(testOrgID),
		BookingNumber:           "BKG-18133-9111",
		CarrierSCAC:             &scac,
		CarrierBookingReference: &mscConfirmedRef,
		Status:                  spec.BookingStatusConfirmed,
		CarrierBookingStatus:    &carrierStatus,
		CarrierAmendmentStatus:  &amendmentConfirmed,
	}

	// 1. Stale event delivers bookingStatus = RECEIVED
	staleNotif := &carrierDomain.BookingNotification{
		SpecVersion: "1.0",
		ID:          "evt-phase43-010-stale",
		Source:      "https://api.msc.com/v2/bookings",
		Type:        "org.dcsa.booking.v2",
		Time:        time.Now().Add(-1 * time.Hour).UTC(),
		Data: carrierDomain.BookingNotificationData{
			CarrierBookingReference: mscConfirmedRef,
			BookingStatus:           "RECEIVED",
			AmendedBookingStatus:    "AMENDMENT_RECEIVED",
		},
	}

	_, err := engine.ProcessCarrierBookingNotification(ctx, testOrgID, staleNotif)
	require.NoError(t, err)

	b := dl.bookings[bookingID]
	// Main status and carrier status must NOT regress to RECEIVED
	assert.Equal(t, spec.BookingStatusConfirmed, b.Status, "CONFIRMED booking must not regress to RECEIVED from stale event")
	assert.Equal(t, "CONFIRMED", *b.CarrierBookingStatus)
	// Amendment status must NOT regress to AMENDMENT_RECEIVED
	assert.Equal(t, "AMENDMENT_CONFIRMED", *b.CarrierAmendmentStatus, "AMENDMENT_CONFIRMED must not regress to AMENDMENT_RECEIVED")
}

// Test 11: GET synchronization fallback remains operational alongside webhooks
func TestMSCBookingPhase4_3_Webhook_GETSyncFallbackOperational(t *testing.T) {
	ctx := context.Background()
	testOrgID := int32(18133)
	bookingID := int64(9112)
	mscConfirmedRef := "MSCU44556677"

	var mscGetResponse string
	engine, dl, server, _ := setupMSCBookingEngine(t, func(w http.ResponseWriter, r *http.Request) {
		if r.Method == http.MethodGet {
			w.Header().Set("Content-Type", "application/json")
			w.WriteHeader(http.StatusOK)
			_, _ = w.Write([]byte(mscGetResponse))
			return
		}
		w.WriteHeader(http.StatusNotFound)
	})
	defer server.Close()

	scac := "MSCU"
	carrierStatus := "SUBMITTED"
	dl.bookings[bookingID] = &spec.RFQBooking{
		ID:                      bookingID,
		OrgID:                   int64(testOrgID),
		BookingNumber:           "BKG-18133-9112",
		CarrierSCAC:             &scac,
		CarrierBookingReference: &mscConfirmedRef,
		Status:                  spec.BookingStatusPendingConfirmation,
		CarrierBookingStatus:    &carrierStatus,
	}

	// Authoritative GET response reconciling state
	mscGetResponse = `{
		"carrierBookingReference": "MSCU44556677",
		"bookingStatus": "CONFIRMED",
		"amendedBookingStatus": "AMENDMENT_CONFIRMED",
		"bookingCancellationStatus": "CANCELLATION_DECLINED"
	}`

	detail, err := engine.SyncCarrierBooking(ctx, testOrgID, bookingID, "GET Sync Reconciler")
	require.NoError(t, err)
	require.NotNil(t, detail)

	b := dl.bookings[bookingID]
	assert.Equal(t, spec.BookingStatusConfirmed, b.Status)
	assert.Equal(t, "CONFIRMED", *b.CarrierBookingStatus)
	assert.Equal(t, "AMENDMENT_CONFIRMED", *b.CarrierAmendmentStatus)
	assert.Equal(t, "CANCELLATION_DECLINED", *b.CarrierCancellationStatus)
}
