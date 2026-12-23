package rfq_test

import (
	"context"
	"fmt"
	"net/http"
	"strings"
	"sync"
	"sync/atomic"
	"testing"
	"time"

	"github.com/freel/backend/internal/middleware"
	carrierDomain "github.com/freel/backend/internal/carrier/domain"
	"github.com/freel/backend/internal/rfq"
	"github.com/freel/backend/internal/rfq/spec"
	"github.com/freel/backend/internal/svcerror"
	"github.com/stretchr/testify/assert"
	"github.com/stretchr/testify/require"
)

// =============================================================================
// MSC DCSA Booking API v2.0 — Stage 4.1 Service & Engine Integration Tests
// Verifies:
// 1. AmendCarrierBooking executes PUT /v2/bookings/{bookingReference}
// 2. HTTP 202 records AMENDMENT_RECEIVED independently
// 3. Original carrier booking references remain strictly unchanged
// 4. Original booking status remains strictly unchanged
// 5. Uncertain timeouts transition to AMENDMENT_UNKNOWN without retry
// 6. 4xx/5xx errors transition to AMENDMENT_FAILED
// 7. Concurrent amendment attempts are safely locked
// 8. Ineligible bookings (CANCELLED, COMPLETED, no carrier ref) rejected
// 9. Tenant isolation and RBAC checks enforced
// =============================================================================

// Test 1: Successful amendment PUT returning HTTP 202
func TestMSCBookingPhase4_Amend_HTTP202Accepted(t *testing.T) {
	ctx := context.Background()
	testOrgID := int32(18133)
	bookingID := int64(9001)
	mscConfirmedRef := "MSCU99887766"
	mscRequestRef := "REQ-MSC-112233"

	var capturedMethod string
	var capturedPath string

	engine, dl, server, _ := setupMSCBookingEngine(t, func(w http.ResponseWriter, r *http.Request) {
		capturedMethod = r.Method
		capturedPath = r.URL.Path
		if r.Method == http.MethodPut && strings.Contains(r.URL.Path, "/v2/bookings/") {
			w.WriteHeader(http.StatusAccepted) // HTTP 202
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
		BookingNumber:                  "BKG-18133-9001",
		CarrierName:                    "MSC Mediterranean Shipping",
		CarrierSCAC:                    &scac,
		Status:                         spec.BookingStatusConfirmed,
		CarrierBookingStatus:           &carrierStatus,
		CarrierBookingReference:        &mscConfirmedRef,
		CarrierBookingRequestReference: &mscRequestRef,
		OriginPort:                     "NLRTM",
		DestinationPort:                "USNYC",
	}

	newQty := 4
	notes := "Increased container quantity to 4"
	amendReq := spec.AmendCarrierBookingRequest{
		BookingID: bookingID,
		Quantity:  &newQty,
		Notes:     &notes,
	}

	resp, err := engine.AmendCarrierBooking(ctx, testOrgID, bookingID, amendReq, "Test Officer")
	require.NoError(t, err)
	require.NotNil(t, resp)

	assert.Equal(t, "PUT", capturedMethod)
	assert.Equal(t, fmt.Sprintf("/v2/bookings/%s", mscConfirmedRef), capturedPath)

	b := dl.bookings[bookingID]

	// 1. carrier_amendment_status is updated to AMENDMENT_RECEIVED
	require.NotNil(t, b.CarrierAmendmentStatus)
	assert.Equal(t, "AMENDMENT_RECEIVED", *b.CarrierAmendmentStatus)

	// 2. Original carrier booking references remain untouched
	require.NotNil(t, b.CarrierBookingReference)
	assert.Equal(t, mscConfirmedRef, *b.CarrierBookingReference, "carrier_booking_reference MUST NOT be altered by amendment")
	require.NotNil(t, b.CarrierBookingRequestReference)
	assert.Equal(t, mscRequestRef, *b.CarrierBookingRequestReference, "carrier_booking_request_reference MUST NOT be altered by amendment")

	// 3. Main status and carrier_booking_status remain CONFIRMED
	assert.Equal(t, spec.BookingStatusConfirmed, b.Status, "Internal status MUST remain CONFIRMED upon amendment intake")
	require.NotNil(t, b.CarrierBookingStatus)
	assert.Equal(t, "CONFIRMED", *b.CarrierBookingStatus, "carrier_booking_status MUST remain CONFIRMED")

	// 4. Audit activity recorded
	assert.NotEmpty(t, dl.activities)
	foundActivity := false
	for _, act := range dl.activities {
		if act.Action == "CARRIER_BOOKING_AMENDED" {
			foundActivity = true
			assert.Contains(t, act.Description, "AMENDMENT_RECEIVED")
			break
		}
	}
	assert.True(t, foundActivity, "Timeline event CARRIER_BOOKING_AMENDED must be logged")
}

// Test 2: Timeout after dispatch enters AMENDMENT_UNKNOWN without retry
func TestMSCBookingPhase4_Amend_TimeoutDoesNotRetry_EntersAmendmentUnknown(t *testing.T) {
	ctx := context.Background()
	testOrgID := int32(18133)
	bookingID := int64(9002)
	mscConfirmedRef := "MSCU44556677"

	var requestAttempts int32
	engine, dl, server, _ := setupMSCBookingEngine(t, func(w http.ResponseWriter, r *http.Request) {
		atomic.AddInt32(&requestAttempts, 1)
		// Simulate network freeze / timeout
		time.Sleep(150 * time.Millisecond)
		w.WriteHeader(http.StatusAccepted)
	})
	defer server.Close()

	scac := "MSCU"
	carrierStatus := "CONFIRMED"
	dl.bookings[bookingID] = &spec.RFQBooking{
		ID:                      bookingID,
		OrgID:                   int64(testOrgID),
		BookingNumber:           "BKG-18133-9002",
		CarrierName:             "MSC Mediterranean Shipping",
		CarrierSCAC:             &scac,
		Status:                  spec.BookingStatusConfirmed,
		CarrierBookingStatus:    &carrierStatus,
		CarrierBookingReference: &mscConfirmedRef,
		OriginPort:              "NLRTM",
		DestinationPort:         "USNYC",
	}

	timeoutCtx, cancel := context.WithTimeout(ctx, 40*time.Millisecond)
	defer cancel()

	amendReq := spec.AmendCarrierBookingRequest{
		BookingID: bookingID,
	}

	_, err := engine.AmendCarrierBooking(timeoutCtx, testOrgID, bookingID, amendReq, "Test Officer")
	require.Error(t, err)
	assert.Contains(t, err.Error(), "timed out with uncertain outcome")

	// Verify strictly 1 attempt (no automatic retries on PUT)
	assert.Equal(t, int32(1), atomic.LoadInt32(&requestAttempts), "PUT amendments MUST NOT be automatically retried")

	b := dl.bookings[bookingID]

	// 1. carrier_amendment_status is AMENDMENT_UNKNOWN
	require.NotNil(t, b.CarrierAmendmentStatus)
	assert.Equal(t, "AMENDMENT_UNKNOWN", *b.CarrierAmendmentStatus)

	// 2. Original references and status strictly preserved
	assert.Equal(t, mscConfirmedRef, *b.CarrierBookingReference)
	assert.Equal(t, spec.BookingStatusConfirmed, b.Status)
}

// Test 3: Carrier 4xx/5xx enters AMENDMENT_FAILED
func TestMSCBookingPhase4_Amend_CarrierError_EntersAmendmentFailed(t *testing.T) {
	ctx := context.Background()
	testOrgID := int32(18133)
	bookingID := int64(9003)
	mscConfirmedRef := "MSCU11223344"

	engine, dl, server, _ := setupMSCBookingEngine(t, func(w http.ResponseWriter, r *http.Request) {
		w.WriteHeader(http.StatusBadRequest) // 400 Bad Request
		_, _ = w.Write([]byte(`{"error": "Equipment code not available on vessel"}`))
	})
	defer server.Close()

	scac := "MSCU"
	carrierStatus := "CONFIRMED"
	dl.bookings[bookingID] = &spec.RFQBooking{
		ID:                      bookingID,
		OrgID:                   int64(testOrgID),
		BookingNumber:           "BKG-18133-9003",
		CarrierName:             "MSC Mediterranean Shipping",
		CarrierSCAC:             &scac,
		Status:                  spec.BookingStatusConfirmed,
		CarrierBookingStatus:    &carrierStatus,
		CarrierBookingReference: &mscConfirmedRef,
		OriginPort:              "NLRTM",
		DestinationPort:         "USNYC",
	}

	amendReq := spec.AmendCarrierBookingRequest{
		BookingID: bookingID,
	}

	_, err := engine.AmendCarrierBooking(ctx, testOrgID, bookingID, amendReq, "Test Officer")
	require.Error(t, err)
	assert.Contains(t, err.Error(), "carrier amendment rejected")

	b := dl.bookings[bookingID]

	// 1. carrier_amendment_status is AMENDMENT_FAILED
	require.NotNil(t, b.CarrierAmendmentStatus)
	assert.Equal(t, "AMENDMENT_FAILED", *b.CarrierAmendmentStatus)

	// 2. Original references and status strictly preserved
	assert.Equal(t, mscConfirmedRef, *b.CarrierBookingReference)
	assert.Equal(t, spec.BookingStatusConfirmed, b.Status)
	require.NotNil(t, b.CarrierBookingError)
	assert.Contains(t, *b.CarrierBookingError, "invalid (400)")
}

// Test 4: Concurrency control blocks concurrent amendment attempts
func TestMSCBookingPhase4_Amend_ConcurrentAttemptsBlocked(t *testing.T) {
	ctx := context.Background()
	testOrgID := int32(18133)
	bookingID := int64(9004)
	mscConfirmedRef := "MSCU55667788"

	// Add slight delay to hold lock in carrierSvc
	engine, dl, server, _ := setupMSCBookingEngine(t, func(w http.ResponseWriter, r *http.Request) {
		time.Sleep(50 * time.Millisecond)
		w.WriteHeader(http.StatusAccepted)
	})
	defer server.Close()

	scac := "MSCU"
	carrierStatus := "CONFIRMED"
	dl.bookings[bookingID] = &spec.RFQBooking{
		ID:                      bookingID,
		OrgID:                   int64(testOrgID),
		BookingNumber:           "BKG-18133-9004",
		CarrierName:             "MSC Mediterranean Shipping",
		CarrierSCAC:             &scac,
		Status:                  spec.BookingStatusConfirmed,
		CarrierBookingStatus:    &carrierStatus,
		CarrierBookingReference: &mscConfirmedRef,
		OriginPort:              "NLRTM",
		DestinationPort:         "USNYC",
	}

	amendReq := spec.AmendCarrierBookingRequest{
		BookingID: bookingID,
	}

	var wg sync.WaitGroup
	var successCount int32
	var blockCount int32

	for i := 0; i < 2; i++ {
		wg.Add(1)
		go func(workerID int) {
			defer wg.Done()
			_, err := engine.AmendCarrierBooking(ctx, testOrgID, bookingID, amendReq, fmt.Sprintf("Officer %d", workerID))
			if err == nil {
				atomic.AddInt32(&successCount, 1)
			} else if strings.Contains(err.Error(), "already in progress") || strings.Contains(err.Error(), "already in flight") {
				atomic.AddInt32(&blockCount, 1)
			}
		}(i)
	}

	wg.Wait()

	assert.Equal(t, int32(1), atomic.LoadInt32(&successCount), "Exactly one amendment request must succeed")
	assert.Equal(t, int32(1), atomic.LoadInt32(&blockCount), "Second concurrent attempt must be blocked by concurrency guard")
}

// Test 5: Ineligible bookings rejected before dispatch
func TestMSCBookingPhase4_Amend_IneligibleBookingsRejected(t *testing.T) {
	ctx := context.Background()
	testOrgID := int32(18133)
	engine, dl, server, _ := setupMSCBookingEngine(t, func(w http.ResponseWriter, r *http.Request) {
		w.WriteHeader(http.StatusAccepted)
	})
	defer server.Close()

	scac := "MSCU"
	carrierRef := "MSCU123"

	// 1. CANCELLED booking
	dl.bookings[9010] = &spec.RFQBooking{
		ID:                      9010,
		OrgID:                   int64(testOrgID),
		CarrierSCAC:             &scac,
		Status:                  "CANCELLED",
		CarrierBookingReference: &carrierRef,
	}
	_, err := engine.AmendCarrierBooking(ctx, testOrgID, 9010, spec.AmendCarrierBookingRequest{BookingID: 9010}, "User")
	require.Error(t, err)
	assert.Contains(t, err.Error(), "cannot amend booking in CANCELLED status")

	// 2. COMPLETED booking
	dl.bookings[9011] = &spec.RFQBooking{
		ID:                      9011,
		OrgID:                   int64(testOrgID),
		CarrierSCAC:             &scac,
		Status:                  "COMPLETED",
		CarrierBookingReference: &carrierRef,
	}
	_, err = engine.AmendCarrierBooking(ctx, testOrgID, 9011, spec.AmendCarrierBookingRequest{BookingID: 9011}, "User")
	require.Error(t, err)
	assert.Contains(t, err.Error(), "cannot amend booking in COMPLETED status")

	// 3. No carrier reference
	dl.bookings[9012] = &spec.RFQBooking{
		ID:          9012,
		OrgID:       int64(testOrgID),
		CarrierSCAC: &scac,
		Status:      "CONFIRMED",
	}
	_, err = engine.AmendCarrierBooking(ctx, testOrgID, 9012, spec.AmendCarrierBookingRequest{BookingID: 9012}, "User")
	require.Error(t, err)
	assert.Contains(t, err.Error(), "cannot amend booking without an active carrier booking reference")

	// 4. Amendment already in flight (AMENDMENT_RECEIVED)
	amenReceived := "AMENDMENT_RECEIVED"
	dl.bookings[9013] = &spec.RFQBooking{
		ID:                      9013,
		OrgID:                   int64(testOrgID),
		CarrierSCAC:             &scac,
		Status:                  "CONFIRMED",
		CarrierBookingReference: &carrierRef,
		CarrierAmendmentStatus:  &amenReceived,
	}
	_, err = engine.AmendCarrierBooking(ctx, testOrgID, 9013, spec.AmendCarrierBookingRequest{BookingID: 9013}, "User")
	require.Error(t, err)
	assert.Contains(t, err.Error(), "already in flight")
}

// Test 6: Tenant isolation - cannot amend booking belonging to another organization
func TestMSCBookingPhase4_Amend_TenantIsolation(t *testing.T) {
	ctx := context.Background()
	engine, dl, server, _ := setupMSCBookingEngine(t, func(w http.ResponseWriter, r *http.Request) {
		w.WriteHeader(http.StatusAccepted)
	})
	defer server.Close()

	scac := "MSCU"
	carrierRef := "MSCU123"

	// Booking belongs to tenant 9999
	dl.bookings[9020] = &spec.RFQBooking{
		ID:                      9020,
		OrgID:                   int64(9999),
		CarrierSCAC:             &scac,
		Status:                  "CONFIRMED",
		CarrierBookingReference: &carrierRef,
	}

	// Tenant 18133 attempts to amend tenant 9999's booking
	_, err := engine.AmendCarrierBooking(ctx, int32(18133), 9020, spec.AmendCarrierBookingRequest{BookingID: 9020}, "User")
	require.Error(t, err)
	assert.Contains(t, err.Error(), "not found for organization")
}

type mockDummyBLPhase4 struct {
	rfq.BusinessLogic
	capturedReq        spec.AmendCarrierBookingRequest
	capturedUser       string
	capturedCancelReq  spec.CancelCarrierBookingRequest
	capturedCancelUser string
}

func (m *mockDummyBLPhase4) AmendCarrierBooking(ctx context.Context, orgID int32, bookingID int64, req spec.AmendCarrierBookingRequest, user string) (*spec.BookingDetailResponse, error) {
	m.capturedReq = req
	m.capturedUser = user
	return &spec.BookingDetailResponse{
		Booking: spec.RFQBooking{
			ID:    bookingID,
			OrgID: int64(orgID),
		},
	}, nil
}

func (m *mockDummyBLPhase4) CancelCarrierBooking(ctx context.Context, orgID int32, bookingID int64, req spec.CancelCarrierBookingRequest, user string) (*spec.BookingDetailResponse, error) {
	m.capturedCancelReq = req
	m.capturedCancelUser = user
	return &spec.BookingDetailResponse{
		Booking: spec.RFQBooking{
			ID:    bookingID,
			OrgID: int64(orgID),
		},
	}, nil
}

func (m *mockDummyBLPhase4) ProcessCarrierBookingNotification(ctx context.Context, orgID int32, notif *carrierDomain.BookingNotification) (int64, error) {
	return 0, nil
}


// Test 7: RBAC Authorization enforcement for AmendCarrierBooking endpoint
func TestMSCBookingPhase4_SafetyAudit_Amend_AuthorizationAndRBAC(t *testing.T) {
	testOrgID := int32(18133)
	bookingID := int64(9030)

	dummyBL := &mockDummyBLPhase4{}
	endpoints := rfq.NewAllRFQEndpoints(dummyBL)
	ep := endpoints.AmendCarrierBookingEP

	// 1. Missing authentication rejected
	ctxNoAuth := context.WithValue(context.Background(), "org_id", testOrgID)
	_, errNoAuth := ep(ctxNoAuth, &spec.AmendCarrierBookingRequest{BookingID: bookingID})
	require.Error(t, errNoAuth)
	svcErr, ok := errNoAuth.(*svcerror.ServiceError)
	require.True(t, ok)
	assert.Equal(t, svcerror.ErrInsufficientResourceAccess, svcErr.Code)

	// 2. Unauthorized roles rejected (VIEWER, CUSTOMER, SALES, HR, READONLY, GUEST)
	unauthorizedRoles := []string{"VIEWER", "CUSTOMER", "SALES", "HR", "READONLY", "GUEST"}
	for _, role := range unauthorizedRoles {
		ctxUnauth := context.WithValue(context.Background(), "org_id", testOrgID)
		ctxUnauth = context.WithValue(ctxUnauth, middleware.UserContextKey, middleware.UserContext{
			UserID: 501,
			OrgID:  int64(testOrgID),
			Role:   role,
		})

		_, errRole := ep(ctxUnauth, &spec.AmendCarrierBookingRequest{BookingID: bookingID})
		require.Error(t, errRole, "Role %s must be rejected by RBAC", role)
		svcErrRole, okRole := errRole.(*svcerror.ServiceError)
		require.True(t, okRole)
		assert.Equal(t, svcerror.ErrInsufficientResourceAccess, svcErrRole.Code)
		assert.Contains(t, svcErrRole.Error(), "not authorized")
	}

	// 3. Authorized roles succeed (OPERATIONS, ADMIN, SUPER_ADMIN, LOGISTICS_COORDINATOR, LOGISTICS_OPERATOR)
	authorizedRoles := []string{"OPERATIONS", "ADMIN", "SUPER_ADMIN", "LOGISTICS_COORDINATOR", "LOGISTICS_OPERATOR"}
	for idx, role := range authorizedRoles {
		userID := int64(601 + idx)
		ctxAuth := context.WithValue(context.Background(), "org_id", testOrgID)
		ctxAuth = context.WithValue(ctxAuth, middleware.UserContextKey, middleware.UserContext{
			UserID: userID,
			OrgID:  int64(testOrgID),
			Role:   role,
		})

		res, errAuth := ep(ctxAuth, &spec.AmendCarrierBookingRequest{BookingID: bookingID})
		require.NoError(t, errAuth, "Authorized role %s must succeed", role)
		require.NotNil(t, res)

		expectedIdentity := fmt.Sprintf("User #%d (%s)", userID, role)
		assert.Equal(t, expectedIdentity, dummyBL.capturedUser)
		assert.Equal(t, userID, dummyBL.capturedReq.UserID)
		assert.Equal(t, testOrgID, dummyBL.capturedReq.OrgID)
	}
}

// Test 8: SyncCarrierBooking parses amendedBookingStatus and persists it independently
func TestMSCBookingPhase4_Sync_ParsesAndPersistsAmendmentStatus(t *testing.T) {
	ctx := context.Background()
	testOrgID := int32(18133)
	bookingID := int64(9008)
	mscConfirmedRef := "MSCU77665544"

	engine, dl, server, _ := setupMSCBookingEngine(t, func(w http.ResponseWriter, r *http.Request) {
		if r.Method == http.MethodGet && strings.Contains(r.URL.Path, "/v2/bookings/") {
			w.Header().Set("Content-Type", "application/json")
			w.WriteHeader(http.StatusOK)
			_, _ = w.Write([]byte(`{
				"carrierBookingReference": "MSCU77665544",
				"bookingStatus": "CONFIRMED",
				"amendedBookingStatus": "AMENDMENT_CONFIRMED"
			}`))
			return
		}
		w.WriteHeader(http.StatusNotFound)
	})
	defer server.Close()

	scac := "MSCU"
	carrierStatus := "CONFIRMED"
	initialAmendmentStatus := "AMENDMENT_RECEIVED"
	dl.bookings[bookingID] = &spec.RFQBooking{
		ID:                      bookingID,
		OrgID:                   int64(testOrgID),
		BookingNumber:           "BKG-18133-9008",
		CarrierName:             "MSC Mediterranean Shipping",
		CarrierSCAC:             &scac,
		Status:                  spec.BookingStatusConfirmed,
		CarrierBookingStatus:    &carrierStatus,
		CarrierBookingReference: &mscConfirmedRef,
		CarrierAmendmentStatus:  &initialAmendmentStatus,
		OriginPort:              "NLRTM",
		DestinationPort:         "USNYC",
	}

	detail, err := engine.SyncCarrierBooking(ctx, testOrgID, bookingID, "Sync Runner")
	require.NoError(t, err)
	require.NotNil(t, detail)

	b := dl.bookings[bookingID]
	require.NotNil(t, b.CarrierAmendmentStatus)
	assert.Equal(t, "AMENDMENT_CONFIRMED", *b.CarrierAmendmentStatus, "amendedBookingStatus from GET must be independently persisted")
	assert.Equal(t, spec.BookingStatusConfirmed, b.Status)
}

// Test 9: An amendment cannot be resubmitted while in AMENDMENT_UNKNOWN state
func TestMSCBookingPhase4_Amend_BlockedWhenAmendmentUnknown(t *testing.T) {
	ctx := context.Background()
	testOrgID := int32(18133)
	bookingID := int64(9009)
	mscConfirmedRef := "MSCU11223344"

	var putAttempted bool
	engine, dl, server, _ := setupMSCBookingEngine(t, func(w http.ResponseWriter, r *http.Request) {
		if r.Method == http.MethodPut {
			putAttempted = true
			w.WriteHeader(http.StatusAccepted)
			return
		}
		w.WriteHeader(http.StatusNotFound)
	})
	defer server.Close()

	scac := "MSCU"
	carrierStatus := "CONFIRMED"
	unknownStatus := "AMENDMENT_UNKNOWN"
	dl.bookings[bookingID] = &spec.RFQBooking{
		ID:                      bookingID,
		OrgID:                   int64(testOrgID),
		BookingNumber:           "BKG-18133-9009",
		CarrierName:             "MSC Mediterranean Shipping",
		CarrierSCAC:             &scac,
		Status:                  spec.BookingStatusConfirmed,
		CarrierBookingStatus:    &carrierStatus,
		CarrierBookingReference: &mscConfirmedRef,
		CarrierAmendmentStatus:  &unknownStatus,
		OriginPort:              "NLRTM",
		DestinationPort:         "USNYC",
	}

	amendReq := spec.AmendCarrierBookingRequest{
		BookingID: bookingID,
	}

	_, err := engine.AmendCarrierBooking(ctx, testOrgID, bookingID, amendReq, "Test Officer")
	require.Error(t, err)
	assert.Contains(t, err.Error(), "uncertain status (AMENDMENT_UNKNOWN)")
	assert.False(t, putAttempted, "PUT must NEVER be automatically resubmitted when amendment status is uncertain")
}

// =============================================================================
// MSC DCSA Booking API v2.0 — Stage 4.2 Cancellation Engine Integration Tests
// Verifies:
// 10. CancelCarrierBooking executes PATCH /v2/bookings/{bookingReference}
// 11. HTTP 202 records CANCELLATION_RECEIVED independently without marking booking CANCELLED
// 12. Original carrier booking references remain strictly unchanged
// 13. Uncertain timeouts transition to CANCELLATION_UNKNOWN without auto-retry
// 14. 4xx/5xx carrier rejections transition to CANCELLATION_FAILED
// 15. Concurrent cancellation attempts are safely locked
// 16. Ineligible bookings (CANCELLED, COMPLETED, AMENDING, no ref) rejected
// 17. Reason validation (required, non-empty, max 5000 chars)
// 18. Tenant isolation and RBAC checks enforced
// 19. SyncCarrierBooking parses bookingCancellationStatus independently
// =============================================================================

// Test 10: Successful cancellation PATCH returning HTTP 202
func TestMSCBookingPhase4_Cancel_HTTP202Accepted(t *testing.T) {
	ctx := context.Background()
	testOrgID := int32(18133)
	bookingID := int64(9040)
	mscConfirmedRef := "MSCU99887766"
	mscRequestRef := "REQ-MSC-112233"

	var capturedMethod string
	var capturedPath string
	var capturedBody string

	engine, dl, server, _ := setupMSCBookingEngine(t, func(w http.ResponseWriter, r *http.Request) {
		capturedMethod = r.Method
		capturedPath = r.URL.Path
		if r.Method == http.MethodPatch && strings.Contains(r.URL.Path, "/v2/bookings/") {
			buf := make([]byte, 1024)
			n, _ := r.Body.Read(buf)
			capturedBody = string(buf[:n])
			w.WriteHeader(http.StatusAccepted) // HTTP 202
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
		BookingNumber:                  "BKG-18133-9040",
		CarrierName:                    "MSC Mediterranean Shipping",
		CarrierSCAC:                    &scac,
		Status:                         spec.BookingStatusConfirmed,
		CarrierBookingStatus:           &carrierStatus,
		CarrierBookingReference:        &mscConfirmedRef,
		CarrierBookingRequestReference: &mscRequestRef,
		OriginPort:                     "NLRTM",
		DestinationPort:                "USNYC",
	}

	cancelReason := "Customer cancelled shipment due to supply chain disruption"
	cancelReq := spec.CancelCarrierBookingRequest{
		BookingID: bookingID,
		Reason:    cancelReason,
	}

	resp, err := engine.CancelCarrierBooking(ctx, testOrgID, bookingID, cancelReq, "Ops Officer")
	require.NoError(t, err)
	require.NotNil(t, resp)

	assert.Equal(t, "PATCH", capturedMethod)
	assert.Equal(t, fmt.Sprintf("/v2/bookings/%s", mscConfirmedRef), capturedPath)
	assert.Contains(t, capturedBody, cancelReason)

	b := dl.bookings[bookingID]

	// 1. carrier_cancellation_status is updated to CANCELLATION_RECEIVED
	require.NotNil(t, b.CarrierCancellationStatus)
	assert.Equal(t, "CANCELLATION_RECEIVED", *b.CarrierCancellationStatus)

	// 2. Original carrier booking references remain untouched
	require.NotNil(t, b.CarrierBookingReference)
	assert.Equal(t, mscConfirmedRef, *b.CarrierBookingReference, "carrier_booking_reference MUST NOT be altered by cancellation request")
	require.NotNil(t, b.CarrierBookingRequestReference)
	assert.Equal(t, mscRequestRef, *b.CarrierBookingRequestReference, "carrier_booking_request_reference MUST NOT be altered by cancellation request")

	// 3. Main status and carrier_booking_status remain CONFIRMED until authoritative confirmation
	assert.Equal(t, spec.BookingStatusConfirmed, b.Status, "Main status MUST NOT be CANCELLED on HTTP 202")
	assert.Equal(t, "CONFIRMED", *b.CarrierBookingStatus, "Carrier booking status MUST NOT be CANCELLED on HTTP 202")
}

// Test 11: Timeout after dispatch transitions to CANCELLATION_UNKNOWN without retry
func TestMSCBookingPhase4_Cancel_TimeoutTransitionsToCancellationUnknown_NoRetry(t *testing.T) {
	ctx := context.Background()
	testOrgID := int32(18133)
	bookingID := int64(9041)
	mscConfirmedRef := "MSCU22334455"

	var patchAttempts int32
	engine, dl, server, _ := setupMSCBookingEngine(t, func(w http.ResponseWriter, r *http.Request) {
		if r.Method == http.MethodPatch {
			atomic.AddInt32(&patchAttempts, 1)
			// Hang to simulate timeout
			time.Sleep(200 * time.Millisecond)
			w.WriteHeader(http.StatusAccepted)
			return
		}
		w.WriteHeader(http.StatusNotFound)
	})
	defer server.Close()

	scac := "MSCU"
	carrierStatus := "CONFIRMED"
	dl.bookings[bookingID] = &spec.RFQBooking{
		ID:                      bookingID,
		OrgID:                   int64(testOrgID),
		BookingNumber:           "BKG-18133-9041",
		CarrierName:             "MSC Mediterranean Shipping",
		CarrierSCAC:             &scac,
		Status:                  spec.BookingStatusConfirmed,
		CarrierBookingStatus:    &carrierStatus,
		CarrierBookingReference: &mscConfirmedRef,
		OriginPort:              "NLRTM",
		DestinationPort:         "USNYC",
	}

	// Short context to force timeout
	timeoutCtx, cancel := context.WithTimeout(ctx, 50*time.Millisecond)
	defer cancel()

	cancelReq := spec.CancelCarrierBookingRequest{
		BookingID: bookingID,
		Reason:    "Operational cancellation",
	}

	_, err := engine.CancelCarrierBooking(timeoutCtx, testOrgID, bookingID, cancelReq, "Ops Officer")
	require.Error(t, err)

	// Verify only 1 attempt was made (DisableRetries: true)
	assert.Equal(t, int32(1), atomic.LoadInt32(&patchAttempts), "Cancellation PATCH must NEVER be retried automatically on timeout")

	// Status transitions to CANCELLATION_UNKNOWN
	b := dl.bookings[bookingID]
	require.NotNil(t, b.CarrierCancellationStatus)
	assert.Equal(t, "CANCELLATION_UNKNOWN", *b.CarrierCancellationStatus)

	// Resubmission blocked while in CANCELLATION_UNKNOWN
	_, err2 := engine.CancelCarrierBooking(ctx, testOrgID, bookingID, cancelReq, "Ops Officer")
	require.Error(t, err2)
	assert.Contains(t, err2.Error(), "uncertain status (CANCELLATION_UNKNOWN)")
	assert.Equal(t, int32(1), atomic.LoadInt32(&patchAttempts), "No new PATCH attempt allowed when in CANCELLATION_UNKNOWN")
}

// Test 12: 4xx Carrier Rejection transitions to CANCELLATION_FAILED
func TestMSCBookingPhase4_Cancel_CarrierRejectionTransitionsToFailed(t *testing.T) {
	ctx := context.Background()
	testOrgID := int32(18133)
	bookingID := int64(9042)
	mscConfirmedRef := "MSCU33445566"

	engine, dl, server, _ := setupMSCBookingEngine(t, func(w http.ResponseWriter, r *http.Request) {
		if r.Method == http.MethodPatch {
			w.WriteHeader(http.StatusBadRequest)
			_, _ = w.Write([]byte(`{"httpMethod":"PATCH","requestUri":"/v2/bookings/MSCU33445566","errors":[{"errorMessage":"Booking cannot be cancelled in current state"}]}`))
			return
		}
		w.WriteHeader(http.StatusNotFound)
	})
	defer server.Close()

	scac := "MSCU"
	carrierStatus := "CONFIRMED"
	dl.bookings[bookingID] = &spec.RFQBooking{
		ID:                      bookingID,
		OrgID:                   int64(testOrgID),
		BookingNumber:           "BKG-18133-9042",
		CarrierName:             "MSC Mediterranean Shipping",
		CarrierSCAC:             &scac,
		Status:                  spec.BookingStatusConfirmed,
		CarrierBookingStatus:    &carrierStatus,
		CarrierBookingReference: &mscConfirmedRef,
		OriginPort:              "NLRTM",
		DestinationPort:         "USNYC",
	}

	cancelReq := spec.CancelCarrierBookingRequest{
		BookingID: bookingID,
		Reason:    "Cargo unavailable",
	}

	_, err := engine.CancelCarrierBooking(ctx, testOrgID, bookingID, cancelReq, "Ops Officer")
	require.Error(t, err)

	b := dl.bookings[bookingID]
	require.NotNil(t, b.CarrierCancellationStatus)
	assert.Equal(t, "CANCELLATION_FAILED", *b.CarrierCancellationStatus)
	// Main status still CONFIRMED
	assert.Equal(t, spec.BookingStatusConfirmed, b.Status)
}

// Test 13: Concurrent cancellation attempts safely locked
func TestMSCBookingPhase4_Cancel_ConcurrentLock(t *testing.T) {
	ctx := context.Background()
	testOrgID := int32(18133)
	bookingID := int64(9043)
	mscConfirmedRef := "MSCU44556677"

	var patchCount int32
	engine, dl, server, _ := setupMSCBookingEngine(t, func(w http.ResponseWriter, r *http.Request) {
		if r.Method == http.MethodPatch {
			atomic.AddInt32(&patchCount, 1)
			time.Sleep(40 * time.Millisecond) // hold to create concurrency window
			w.WriteHeader(http.StatusAccepted)
			return
		}
		w.WriteHeader(http.StatusNotFound)
	})
	defer server.Close()

	scac := "MSCU"
	carrierStatus := "CONFIRMED"
	dl.bookings[bookingID] = &spec.RFQBooking{
		ID:                      bookingID,
		OrgID:                   int64(testOrgID),
		BookingNumber:           "BKG-18133-9043",
		CarrierName:             "MSC Mediterranean Shipping",
		CarrierSCAC:             &scac,
		Status:                  spec.BookingStatusConfirmed,
		CarrierBookingStatus:    &carrierStatus,
		CarrierBookingReference: &mscConfirmedRef,
		OriginPort:              "NLRTM",
		DestinationPort:         "USNYC",
	}

	cancelReq := spec.CancelCarrierBookingRequest{
		BookingID: bookingID,
		Reason:    "Emergency cancellation",
	}

	const concurrentCallers = 5
	var wg sync.WaitGroup
	var successCount int32
	var conflictCount int32

	for i := 0; i < concurrentCallers; i++ {
		wg.Add(1)
		go func(workerID int) {
			defer wg.Done()
			_, err := engine.CancelCarrierBooking(ctx, testOrgID, bookingID, cancelReq, fmt.Sprintf("User-%d", workerID))
			if err == nil {
				atomic.AddInt32(&successCount, 1)
			} else {
				atomic.AddInt32(&conflictCount, 1)
			}
		}(i)
	}

	wg.Wait()

	assert.Equal(t, int32(1), successCount, "Exactly ONE concurrent cancellation must acquire lock and succeed")
	assert.Equal(t, int32(concurrentCallers-1), conflictCount, "All other concurrent callers must be rejected with conflict")
	assert.Equal(t, int32(1), atomic.LoadInt32(&patchCount), "Carrier PATCH endpoint must only receive 1 request")
}

// Test 14: Ineligible bookings rejected
func TestMSCBookingPhase4_Cancel_IneligibleBookings(t *testing.T) {
	ctx := context.Background()
	testOrgID := int32(18133)
	scac := "MSCU"
	carrierRef := "MSCU12345"

	engine, dl, server, _ := setupMSCBookingEngine(t, func(w http.ResponseWriter, r *http.Request) {
		w.WriteHeader(http.StatusAccepted)
	})
	defer server.Close()

	cancelReq := spec.CancelCarrierBookingRequest{Reason: "Test cancellation"}

	// 1. Booking already CANCELLED
	dl.bookings[9050] = &spec.RFQBooking{
		ID:                      9050,
		OrgID:                   int64(testOrgID),
		CarrierSCAC:             &scac,
		Status:                  spec.BookingStatusCancelled,
		CarrierBookingReference: &carrierRef,
	}
	_, err := engine.CancelCarrierBooking(ctx, testOrgID, 9050, cancelReq, "User")
	require.Error(t, err)
	assert.Contains(t, err.Error(), "already cancelled")

	// 2. Booking COMPLETED
	dl.bookings[9051] = &spec.RFQBooking{
		ID:                      9051,
		OrgID:                   int64(testOrgID),
		CarrierSCAC:             &scac,
		Status:                  "COMPLETED",
		CarrierBookingReference: &carrierRef,
	}
	_, err = engine.CancelCarrierBooking(ctx, testOrgID, 9051, cancelReq, "User")
	require.Error(t, err)
	assert.Contains(t, err.Error(), "cannot cancel completed booking")

	// 3. No carrier reference
	dl.bookings[9052] = &spec.RFQBooking{
		ID:          9052,
		OrgID:       int64(testOrgID),
		CarrierSCAC: &scac,
		Status:      spec.BookingStatusConfirmed,
	}
	_, err = engine.CancelCarrierBooking(ctx, testOrgID, 9052, cancelReq, "User")
	require.Error(t, err)
	assert.Contains(t, err.Error(), "without an active carrier booking reference")

	// 4. Cancellation already submitted (CANCELLATION_RECEIVED)
	cancReceived := "CANCELLATION_RECEIVED"
	dl.bookings[9053] = &spec.RFQBooking{
		ID:                       9053,
		OrgID:                    int64(testOrgID),
		CarrierSCAC:              &scac,
		Status:                   spec.BookingStatusConfirmed,
		CarrierBookingReference:  &carrierRef,
		CarrierCancellationStatus: &cancReceived,
	}
	_, err = engine.CancelCarrierBooking(ctx, testOrgID, 9053, cancelReq, "User")
	require.Error(t, err)
	assert.Contains(t, err.Error(), "already in flight or in uncertain status (CANCELLATION_RECEIVED)")

	// 5. Active amendment in progress (AMENDING)
	amenInFlight := "AMENDING"
	dl.bookings[9054] = &spec.RFQBooking{
		ID:                      9054,
		OrgID:                   int64(testOrgID),
		CarrierSCAC:             &scac,
		Status:                  spec.BookingStatusConfirmed,
		CarrierBookingReference: &carrierRef,
		CarrierAmendmentStatus:  &amenInFlight,
	}
	_, err = engine.CancelCarrierBooking(ctx, testOrgID, 9054, cancelReq, "User")
	require.Error(t, err)
	assert.Contains(t, err.Error(), "amendment is actively in flight")
}

// Test 15: Reason validation (required, non-empty, max 5000 chars)
func TestMSCBookingPhase4_Cancel_ReasonValidation(t *testing.T) {
	ctx := context.Background()
	testOrgID := int32(18133)
	bookingID := int64(9060)
	scac := "MSCU"
	carrierRef := "MSCU66778899"

	engine, dl, server, _ := setupMSCBookingEngine(t, func(w http.ResponseWriter, r *http.Request) {
		w.WriteHeader(http.StatusAccepted)
	})
	defer server.Close()

	carrierStatus := "CONFIRMED"
	dl.bookings[bookingID] = &spec.RFQBooking{
		ID:                      bookingID,
		OrgID:                   int64(testOrgID),
		CarrierSCAC:             &scac,
		Status:                  spec.BookingStatusConfirmed,
		CarrierBookingStatus:    &carrierStatus,
		CarrierBookingReference: &carrierRef,
	}

	// 1. Empty reason
	_, err := engine.CancelCarrierBooking(ctx, testOrgID, bookingID, spec.CancelCarrierBookingRequest{Reason: ""}, "User")
	require.Error(t, err)
	assert.Contains(t, err.Error(), "cancellation reason is mandatory")

	// 2. Whitespace-only reason
	_, err = engine.CancelCarrierBooking(ctx, testOrgID, bookingID, spec.CancelCarrierBookingRequest{Reason: "   \n\t  "}, "User")
	require.Error(t, err)
	assert.Contains(t, err.Error(), "cancellation reason is mandatory")

	// 3. Reason > 5000 chars
	longReason := strings.Repeat("A", 5001)
	_, err = engine.CancelCarrierBooking(ctx, testOrgID, bookingID, spec.CancelCarrierBookingRequest{Reason: longReason}, "User")
	require.Error(t, err)
	assert.Contains(t, err.Error(), "exceeds maximum length of 5000 characters")
}

// Test 16: Tenant isolation and RBAC checks
func TestMSCBookingPhase4_Cancel_TenantIsolationAndRBAC(t *testing.T) {
	ctx := context.Background()
	testOrgID := int32(18133)
	bookingID := int64(9070)
	scac := "MSCU"
	carrierRef := "MSCU99001122"

	// Part A: Tenant isolation in CarrierBookingEngine
	engine, dl, server, _ := setupMSCBookingEngine(t, func(w http.ResponseWriter, r *http.Request) {
		w.WriteHeader(http.StatusAccepted)
	})
	defer server.Close()

	// Booking belongs to tenant 8888
	dl.bookings[bookingID] = &spec.RFQBooking{
		ID:                      bookingID,
		OrgID:                   8888,
		CarrierSCAC:             &scac,
		Status:                  spec.BookingStatusConfirmed,
		CarrierBookingReference: &carrierRef,
	}

	// Tenant 18133 attempts to cancel tenant 8888's booking
	_, err := engine.CancelCarrierBooking(ctx, testOrgID, bookingID, spec.CancelCarrierBookingRequest{Reason: "Valid reason"}, "User")
	require.Error(t, err)
	assert.Contains(t, err.Error(), "not found for organization")

	// Part B: RBAC Authorization in Endpoints
	dummyBL := &mockDummyBLPhase4{}
	endpoints := rfq.NewAllRFQEndpoints(dummyBL)
	ep := endpoints.CancelCarrierBookingEP

	// 1. Missing authentication rejected
	ctxNoAuth := context.WithValue(context.Background(), "org_id", testOrgID)
	_, errNoAuth := ep(ctxNoAuth, &spec.CancelCarrierBookingRequest{BookingID: bookingID, Reason: "Valid"})
	require.Error(t, errNoAuth)
	svcErr, ok := errNoAuth.(*svcerror.ServiceError)
	require.True(t, ok)
	assert.Equal(t, svcerror.ErrInsufficientResourceAccess, svcErr.Code)

	// 2. Unauthorized roles rejected
	unauthorizedRoles := []string{"VIEWER", "CUSTOMER", "SALES", "HR", "READONLY", "GUEST"}
	for _, role := range unauthorizedRoles {
		ctxUnauth := context.WithValue(context.Background(), "org_id", testOrgID)
		ctxUnauth = context.WithValue(ctxUnauth, middleware.UserContextKey, middleware.UserContext{
			UserID: 501,
			OrgID:  int64(testOrgID),
			Role:   role,
		})

		_, errRole := ep(ctxUnauth, &spec.CancelCarrierBookingRequest{BookingID: bookingID, Reason: "Valid"})
		require.Error(t, errRole, "Role %s must be rejected by RBAC", role)
		svcErrRole, okRole := errRole.(*svcerror.ServiceError)
		require.True(t, okRole)
		assert.Equal(t, svcerror.ErrInsufficientResourceAccess, svcErrRole.Code)
		assert.Contains(t, svcErrRole.Error(), "not authorized")
	}

	// 3. Authorized roles succeed
	authorizedRoles := []string{"OPERATIONS", "ADMIN", "SUPER_ADMIN", "LOGISTICS_COORDINATOR", "LOGISTICS_OPERATOR"}
	for idx, role := range authorizedRoles {
		userID := int64(701 + idx)
		ctxAuth := context.WithValue(context.Background(), "org_id", testOrgID)
		ctxAuth = context.WithValue(ctxAuth, middleware.UserContextKey, middleware.UserContext{
			UserID: userID,
			OrgID:  int64(testOrgID),
			Role:   role,
		})

		res, errAuth := ep(ctxAuth, &spec.CancelCarrierBookingRequest{BookingID: bookingID, Reason: "Cancellation test"})
		require.NoError(t, errAuth, "Authorized role %s must succeed", role)
		require.NotNil(t, res)

		expectedIdentity := fmt.Sprintf("User #%d (%s)", userID, role)
		assert.Equal(t, expectedIdentity, dummyBL.capturedCancelUser)
		assert.Equal(t, userID, dummyBL.capturedCancelReq.UserID)
		assert.Equal(t, testOrgID, dummyBL.capturedCancelReq.OrgID)
	}
}

// Test 17: SyncCarrierBooking parses bookingCancellationStatus independently
func TestMSCBookingPhase4_Sync_ParsesAndPersistsCancellationStatus(t *testing.T) {
	ctx := context.Background()
	testOrgID := int32(18133)
	bookingID := int64(9080)
	mscConfirmedRef := "MSCU88776655"

	var mscGetResponse string
	engine, dl, server, _ := setupMSCBookingEngine(t, func(w http.ResponseWriter, r *http.Request) {
		if r.Method == http.MethodGet && strings.Contains(r.URL.Path, "/v2/bookings/") {
			w.Header().Set("Content-Type", "application/json")
			w.WriteHeader(http.StatusOK)
			_, _ = w.Write([]byte(mscGetResponse))
			return
		}
		w.WriteHeader(http.StatusNotFound)
	})
	defer server.Close()

	scac := "MSCU"
	carrierStatus := "CONFIRMED"
	initialCancellationStatus := "CANCELLATION_RECEIVED"
	amendmentConfirmed := "AMENDMENT_CONFIRMED"

	dl.bookings[bookingID] = &spec.RFQBooking{
		ID:                        bookingID,
		OrgID:                     int64(testOrgID),
		BookingNumber:             "BKG-18133-9080",
		CarrierName:               "MSC Mediterranean Shipping",
		CarrierSCAC:               &scac,
		Status:                    spec.BookingStatusConfirmed,
		CarrierBookingStatus:      &carrierStatus,
		CarrierBookingReference:   &mscConfirmedRef,
		CarrierAmendmentStatus:    &amendmentConfirmed,
		CarrierCancellationStatus: &initialCancellationStatus,
		OriginPort:                "NLRTM",
		DestinationPort:           "USNYC",
	}

	// Case A: MSC returns CANCELLATION_CONFIRMED
	mscGetResponse = `{
		"carrierBookingReference": "MSCU88776655",
		"bookingStatus": "CANCELLED",
		"bookingCancellationStatus": "CANCELLATION_CONFIRMED",
		"amendedBookingStatus": "AMENDMENT_CONFIRMED"
	}`

	detail, err := engine.SyncCarrierBooking(ctx, testOrgID, bookingID, "Sync Runner")
	require.NoError(t, err)
	require.NotNil(t, detail)

	b := dl.bookings[bookingID]
	require.NotNil(t, b.CarrierCancellationStatus)
	assert.Equal(t, "CANCELLATION_CONFIRMED", *b.CarrierCancellationStatus)
	assert.Equal(t, spec.BookingStatusCancelled, b.Status, "Authoritative CANCELLATION_CONFIRMED transitions main status to CANCELLED")
	assert.Equal(t, "CANCELLED", *b.CarrierBookingStatus)
	// Independent amendment status is preserved
	require.NotNil(t, b.CarrierAmendmentStatus)
	assert.Equal(t, "AMENDMENT_CONFIRMED", *b.CarrierAmendmentStatus, "Independent amendment status must NOT be overwritten by cancellation sync")

	// Case B: MSC returns CANCELLATION_DECLINED
	bookingID2 := int64(9081)
	dl.bookings[bookingID2] = &spec.RFQBooking{
		ID:                        bookingID2,
		OrgID:                     int64(testOrgID),
		BookingNumber:             "BKG-18133-9081",
		CarrierName:               "MSC Mediterranean Shipping",
		CarrierSCAC:               &scac,
		Status:                    spec.BookingStatusConfirmed,
		CarrierBookingStatus:      &carrierStatus,
		CarrierBookingReference:   &mscConfirmedRef,
		CarrierCancellationStatus: &initialCancellationStatus,
	}

	mscGetResponse = `{
		"carrierBookingReference": "MSCU88776655",
		"bookingStatus": "CONFIRMED",
		"bookingCancellationStatus": "CANCELLATION_DECLINED"
	}`

	detail2, err := engine.SyncCarrierBooking(ctx, testOrgID, bookingID2, "Sync Runner")
	require.NoError(t, err)
	require.NotNil(t, detail2)

	b2 := dl.bookings[bookingID2]
	require.NotNil(t, b2.CarrierCancellationStatus)
	assert.Equal(t, "CANCELLATION_DECLINED", *b2.CarrierCancellationStatus)
	assert.Equal(t, spec.BookingStatusConfirmed, b2.Status, "Main status remains CONFIRMED when cancellation is DECLINED")
	assert.Equal(t, "CONFIRMED", *b2.CarrierBookingStatus)
}


