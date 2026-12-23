package rfq

import (
	"context"
	"errors"
	"fmt"
	"log"
	"strings"
	"time"

	carrierDomain "github.com/freel/backend/internal/carrier/domain"
	carrierService "github.com/freel/backend/internal/carrier/service"
	"github.com/freel/backend/internal/rfq/spec"
)

// CarrierBookingEngine orchestrates live carrier bookings for LogisticsHQ bookings.
type CarrierBookingEngine struct {
	dl         Datalayer
	carrierSvc carrierService.CarrierService
}

// NewCarrierBookingEngine creates a new carrier booking engine.
func NewCarrierBookingEngine(dl Datalayer, carrierSvc carrierService.CarrierService) *CarrierBookingEngine {
	return &CarrierBookingEngine{
		dl:         dl,
		carrierSvc: carrierSvc,
	}
}

// ResolveCarrierSCAC attempts to map carrier name or input SCAC to standard 4-letter carrier SCAC.
func ResolveCarrierSCAC(scac, name string) string {
	cleanedSCAC := strings.ToUpper(strings.TrimSpace(scac))
	if len(cleanedSCAC) == 4 {
		return cleanedSCAC
	}

	cleanedName := strings.ToUpper(strings.TrimSpace(name))
	switch {
	case strings.Contains(cleanedName, "MAERSK") || cleanedSCAC == "MAEU":
		return "MAEU"
	case strings.Contains(cleanedName, "MSC") || strings.Contains(cleanedName, "MEDITERRANEAN") || cleanedSCAC == "MSCU":
		return "MSCU"
	case strings.Contains(cleanedName, "HAPAG") || cleanedSCAC == "HLCU":
		return "HLCU"
	case strings.Contains(cleanedName, "CMA") || strings.Contains(cleanedName, "CGM") || cleanedSCAC == "CMDU":
		return "CMDU"
	case strings.Contains(cleanedName, "ONE") || strings.Contains(cleanedName, "OCEAN NETWORK") || cleanedSCAC == "ONEY":
		return "ONEY"
	case strings.Contains(cleanedName, "EVERGREEN") || cleanedSCAC == "EGLV":
		return "EGLV"
	case strings.Contains(cleanedName, "COSCO") || cleanedSCAC == "COSU":
		return "COSU"
	case strings.Contains(cleanedName, "YANG MING") || cleanedSCAC == "YMLU":
		return "YMLU"
	case strings.Contains(cleanedName, "ZIM") || cleanedSCAC == "ZIMU":
		return "ZIMU"
	case strings.Contains(cleanedName, "HMM") || cleanedSCAC == "HDMU":
		return "HDMU"
	default:
		if cleanedSCAC != "" {
			return cleanedSCAC
		}
		return ""
	}
}

// MapCarrierStatusToInternal maps a carrier status to the LogisticsHQ internal booking status.
// For MSC DCSA v2.0 and multi-carrier booking lifecycles:
// HTTP 202 / AWAITING_CARRIER_INTAKE, RECEIVED, PENDING_UPDATE, UPDATE_RECEIVED -> PENDING_CONFIRMATION
// CONFIRMED, ALLOCATED -> CONFIRMED
// REJECTED -> REJECTED
// DECLINED -> DECLINED
// CANCELLED -> CANCELLED
// COMPLETED -> COMPLETED
// Empty or unknown carrier status does NOT default to CONFIRMED.
func MapCarrierStatusToInternal(carrierSCAC, carrierStatus, currentInternalStatus string) string {
	cleaned := strings.ToUpper(strings.TrimSpace(carrierStatus))
	switch cleaned {
	case "CONFIRMED", "ALLOCATED":
		return spec.BookingStatusConfirmed // "CONFIRMED"
	case "AWAITING_CARRIER_INTAKE", "RECEIVED", "PENDING_UPDATE", "UPDATE_RECEIVED", "PENDING_CONFIRMATION", "PENDING_ALLOCATION":
		return "PENDING_CONFIRMATION"
	case "REJECTED":
		return spec.BookingStatusRejected // "REJECTED"
	case "DECLINED":
		return "DECLINED"
	case "CANCELLED":
		return "CANCELLED"
	case "COMPLETED":
		return "COMPLETED"
	case "SUBMISSION_UNKNOWN":
		return "SUBMISSION_UNKNOWN"
	default:
		// Do not promote unknown or empty status to CONFIRMED.
		if currentInternalStatus != "" && currentInternalStatus != "DRAFT" {
			return currentInternalStatus
		}
		return "PENDING_CONFIRMATION"
	}
}

// SubmitCarrierBooking submits an existing LogisticsHQ booking to the connected carrier API.
func (e *CarrierBookingEngine) SubmitCarrierBooking(ctx context.Context, orgID int32, bookingID int64, req spec.BookWithCarrierRequest, user string) (*spec.BookingDetailResponse, error) {
	if e.carrierSvc == nil {
		return nil, fmt.Errorf("carrier integration service is not available")
	}

	// 1. Retrieve the existing booking
	booking, err := e.dl.GetBookingByIDOnly(ctx, orgID, bookingID)
	if err != nil {
		return nil, fmt.Errorf("failed to fetch booking: %w", err)
	}
	if booking == nil {
		return nil, fmt.Errorf("booking %d not found for organization", bookingID)
	}

	// 2. Resolve target carrier SCAC
	requestedSCAC := ""
	if req.CarrierSCAC != nil && *req.CarrierSCAC != "" {
		requestedSCAC = *req.CarrierSCAC
	} else if booking.CarrierSCAC != nil {
		requestedSCAC = *booking.CarrierSCAC
	}
	carrierSCAC := ResolveCarrierSCAC(requestedSCAC, booking.CarrierName)
	if carrierSCAC == "" {
		return nil, fmt.Errorf("unable to determine carrier SCAC for '%s'. Please specify carrier SCAC", booking.CarrierName)
	}

	// 3. Find active carrier integration for this tenant and SCAC
	integrations, err := e.carrierSvc.GetIntegrations(ctx, int64(orgID))
	if err != nil {
		return nil, fmt.Errorf("failed to check carrier integrations: %w", err)
	}

	var targetIntegration *carrierDomain.CarrierIntegrationView
	for i := range integrations {
		ci := &integrations[i]
		if strings.EqualFold(ci.CarrierSCAC, carrierSCAC) || strings.EqualFold(ci.CarrierName, booking.CarrierName) {
			targetIntegration = ci
			break
		}
	}

	if targetIntegration == nil {
		return nil, fmt.Errorf("carrier integration for %s (%s) is not configured. Connect this carrier in Settings > Carrier Integrations", booking.CarrierName, carrierSCAC)
	}

	if !targetIntegration.IsEnabled || targetIntegration.ConnectionStatus == carrierDomain.StatusDisabled {
		return nil, fmt.Errorf("carrier integration for %s is currently disabled. Enable it in Settings > Carrier Integrations", targetIntegration.CarrierName)
	}

	// 4. Verify BOOKING capability is enabled
	hasBookingCap := false
	for _, cap := range targetIntegration.Capabilities {
		if cap == carrierDomain.CapBooking {
			hasBookingCap = true
			break
		}
	}
	if !hasBookingCap {
		return nil, fmt.Errorf("booking capability is not enabled for carrier %s. Enable Booking in Settings > Carrier Integrations", targetIntegration.CarrierName)
	}

	// 5. Duplicate & Concurrency Protection
	if !req.ForceRetry {
		if booking.CarrierBookingStatus != nil {
			cStatus := strings.ToUpper(*booking.CarrierBookingStatus)
			if cStatus == "CONFIRMED" || cStatus == "AWAITING_CARRIER_INTAKE" || cStatus == "PENDING_CONFIRMATION" || cStatus == "RECEIVED" {
				log.Printf("[CarrierBookingEngine] Booking %d already submitted to carrier %s (Status: %s). Returning existing booking.", bookingID, carrierSCAC, cStatus)
				return e.dl.GetBookingWorkspaceDetail(ctx, orgID, bookingID)
			}
			if cStatus == "SUBMITTING" {
				return nil, fmt.Errorf("carrier booking submission is already in progress for booking %d", bookingID)
			}
			if cStatus == carrierDomain.CarrierBookingStatusSubmissionUnknown {
				return nil, fmt.Errorf("previous submission outcome is unknown for booking %d. MSC may have received this booking, but LogisticsHQ did not receive the response. Resubmission is blocked until an authorized operator verifies with the carrier and records an auditable resolution", bookingID)
			}
		}
		if booking.CarrierBookingReference != nil && *booking.CarrierBookingReference != "" {
			log.Printf("[CarrierBookingEngine] Booking %d already booked with carrier %s (Ref: %s). Returning existing booking.", bookingID, carrierSCAC, *booking.CarrierBookingReference)
			return e.dl.GetBookingWorkspaceDetail(ctx, orgID, bookingID)
		}
		if booking.CarrierBookingRequestReference != nil && *booking.CarrierBookingRequestReference != "" {
			log.Printf("[CarrierBookingEngine] Booking %d already has pending request reference %s. Returning existing booking.", bookingID, *booking.CarrierBookingRequestReference)
			return e.dl.GetBookingWorkspaceDetail(ctx, orgID, bookingID)
		}
	}

	// Atomic database-level concurrency guard: transition to SUBMITTING if not already locked
	acquired, lockErr := e.dl.SetBookingSubmitting(ctx, orgID, bookingID)
	if lockErr == nil && !acquired {
		return nil, fmt.Errorf("carrier submission is already in progress, booking was already submitted, or booking has an unresolved submission outcome")
	}

	// 6. Build normalized carrier BookingRequest
	now := time.Now().UTC()
	readyDate := now.AddDate(0, 0, 7)
	if req.CargoReadyDate != nil && !req.CargoReadyDate.IsZero() {
		readyDate = *req.CargoReadyDate
	} else if booking.ETD != nil && !booking.ETD.IsZero() {
		readyDate = *booking.ETD
	}

	eqType := "40HC"
	if req.EquipmentType != nil && *req.EquipmentType != "" {
		eqType = *req.EquipmentType
	}
	quantity := 1
	if req.Quantity != nil && *req.Quantity > 0 {
		quantity = *req.Quantity
	}

	contractNum := ""
	if req.ContractNumber != nil {
		contractNum = *req.ContractNumber
	}

	commodity := "General Cargo"
	if req.Commodity != nil && *req.Commodity != "" {
		commodity = *req.Commodity
	} else if booking.CargoSummary != nil && *booking.CargoSummary != "" {
		commodity = *booking.CargoSummary
	}

	shipper := "LogisticsHQ Shipper"
	if req.ShipperName != nil && *req.ShipperName != "" {
		shipper = *req.ShipperName
	}
	consignee := "LogisticsHQ Consignee"
	if req.ConsigneeName != nil && *req.ConsigneeName != "" {
		consignee = *req.ConsigneeName
	}

	// Format carrier-compliant booking channel reference (max 20 chars for MSC)
	channelRef := booking.BookingNumber
	if len(channelRef) > 20 {
		channelRef = channelRef[:20]
	}

	carrierReq := carrierDomain.BookingRequest{
		CarrierSCAC:       carrierSCAC,
		ContractNumber:    contractNum,
		OriginPort:        strings.ToUpper(strings.TrimSpace(booking.OriginPort)),
		DestinationPort:   strings.ToUpper(strings.TrimSpace(booking.DestinationPort)),
		EquipmentType:     eqType,
		Quantity:          quantity,
		CargoReadyDate:    readyDate,
		Commodity:         commodity,
		ShipperName:       shipper,
		ConsigneeName:     consignee,
		CustomerReference: channelRef,
		IdempotencyKey:    fmt.Sprintf("lhq-org%d-bkg%d", orgID, bookingID),
	}

	// 7. Invoke carrier adapter
	bookingResult, err := e.carrierSvc.CreateBooking(ctx, int64(orgID), targetIntegration.ID, carrierReq)
	if err != nil {
		log.Printf("[CarrierBookingEngine] Carrier booking failed with %s: %v", carrierSCAC, err)
		errStr := err.Error()

		var intErr *carrierDomain.IntegrationError
		if errors.As(err, &intErr) && intErr.ErrorCode == carrierDomain.ErrCodeTimeout {
			// UNCERTAIN OUTCOME: Network timeout after dispatch!
			// MSC may or may not have received the request.
			// Do NOT mark as REJECTED or CONFIRMED. Transition to SUBMISSION_UNKNOWN.
			carrierStatus := carrierDomain.CarrierBookingStatusSubmissionUnknown // "SUBMISSION_UNKNOWN"
			internalStatus := "SUBMISSION_UNKNOWN"
			_ = e.dl.UpdateCarrierBookingDetails(ctx, orgID, bookingID, nil, nil, carrierStatus, nil, nil, nil, &errStr, nil, nil, nil, nil, nil, internalStatus)
			_ = e.dl.CreateActivity(ctx, orgID, "BOOKING", bookingID, "CARRIER_SUBMISSION_TIMEOUT",
				fmt.Sprintf("Carrier submission encountered an uncertain network outcome with %s. Do NOT automatically resubmit. Synchronize status to check carrier intake.", targetIntegration.CarrierName), user)
			return nil, fmt.Errorf("carrier booking submission timed out with uncertain outcome: %w", err)
		}

		// Definite rejection (e.g. 400 Bad Request, 401/403 Auth, 409 Conflict)
		carrierStatus := "REJECTED"
		internalStatus := spec.BookingStatusRejected
		_ = e.dl.UpdateCarrierBookingDetails(ctx, orgID, bookingID, nil, nil, carrierStatus, nil, nil, nil, &errStr, nil, nil, nil, nil, nil, internalStatus)
		_ = e.dl.CreateActivity(ctx, orgID, "BOOKING", bookingID, "CARRIER_BOOKING_REJECTED",
			fmt.Sprintf("Carrier booking request rejected by %s: %s", targetIntegration.CarrierName, errStr), user)

		return nil, fmt.Errorf("carrier booking rejected by %s: %w", targetIntegration.CarrierName, err)
	}

	// 8. Handle carrier response: Reference separation and lifecycle mapping
	carrierStatus := bookingResult.Status
	if carrierStatus == "" {
		carrierStatus = "PENDING_CONFIRMATION"
	}

	var confRef *string
	if bookingResult.ConfirmationRef != "" {
		confRef = &bookingResult.ConfirmationRef
	}

	var requestRef *string
	var carrierRef *string

	isConfirmed := carrierStatus == "CONFIRMED" || (confRef != nil && *confRef != "")
	if isConfirmed {
		ref := bookingResult.BookingNumber
		if ref == "" && confRef != nil {
			ref = *confRef
		}
		if ref != "" {
			carrierRef = &ref
		}
	} else {
		// Asynchronous request intake (MSC HTTP 202 Accepted)
		// Persist as carrier_booking_request_reference ONLY.
		// Do NOT populate carrier_booking_reference with the request reference!
		if bookingResult.BookingNumber != "" {
			requestRef = &bookingResult.BookingNumber
		}
	}

	internalStatus := MapCarrierStatusToInternal(carrierSCAC, carrierStatus, booking.Status)
	bookedAt := time.Now().UTC()

	var vesselName *string
	if bookingResult.VesselName != "" {
		vesselName = &bookingResult.VesselName
	}
	var voyageNum *string
	if bookingResult.VoyageNumber != "" {
		voyageNum = &bookingResult.VoyageNumber
	}

	etd := bookingResult.ETD
	eta := bookingResult.ETA

	err = e.dl.UpdateCarrierBookingDetails(ctx, orgID, bookingID, requestRef, carrierRef, carrierStatus, nil, nil, confRef, nil, &bookedAt, vesselName, voyageNum, etd, eta, internalStatus)
	if err != nil {
		return nil, fmt.Errorf("failed to save carrier booking result: %w", err)
	}

	// 9. Log auditable activity
	if internalStatus == spec.BookingStatusConfirmed {
		refDisp := ""
		if carrierRef != nil {
			refDisp = *carrierRef
		}
		_ = e.dl.CreateActivity(ctx, orgID, "BOOKING", bookingID, "CARRIER_BOOKING_CONFIRMED",
			fmt.Sprintf("Carrier booking confirmed with %s (Ref: %s, Status: %s)", targetIntegration.CarrierName, refDisp, carrierStatus), user)
	} else {
		refDisp := ""
		if requestRef != nil {
			refDisp = *requestRef
		}
		_ = e.dl.CreateActivity(ctx, orgID, "BOOKING", bookingID, "CARRIER_BOOKING_SUBMITTED",
			fmt.Sprintf("Carrier booking request submitted to %s (Request Ref: %s, Status: %s)", targetIntegration.CarrierName, refDisp, carrierStatus), user)
	}

	return e.dl.GetBookingWorkspaceDetail(ctx, orgID, bookingID)
}

// SyncCarrierBooking queries the carrier API for updated allocation / voyage details.
func (e *CarrierBookingEngine) SyncCarrierBooking(ctx context.Context, orgID int32, bookingID int64, user string) (*spec.BookingDetailResponse, error) {
	if e.carrierSvc == nil {
		return nil, fmt.Errorf("carrier integration service is not available")
	}

	booking, err := e.dl.GetBookingByIDOnly(ctx, orgID, bookingID)
	if err != nil {
		return nil, fmt.Errorf("failed to fetch booking: %w", err)
	}
	if booking == nil {
		return nil, fmt.Errorf("booking %d not found for organization", bookingID)
	}

	// Determine synchronization reference:
	// Prioritize confirmed carrier_booking_reference; fallback to carrier_booking_request_reference while awaiting intake
	syncRef := ""
	if booking.CarrierBookingReference != nil && *booking.CarrierBookingReference != "" {
		syncRef = *booking.CarrierBookingReference
	} else if booking.CarrierBookingRequestReference != nil && *booking.CarrierBookingRequestReference != "" {
		syncRef = *booking.CarrierBookingRequestReference
	} else {
		if booking.CarrierBookingStatus != nil && *booking.CarrierBookingStatus == carrierDomain.CarrierBookingStatusSubmissionUnknown {
			return nil, fmt.Errorf("submission outcome is unknown for booking %d: cannot synchronize automatically because MSC DCSA API requires a carrierBookingRequestReference or carrierBookingReference for GET lookup. Please verify booking status via MSC portal/support and submit an authorized resolution", bookingID)
		}
		return nil, fmt.Errorf("booking has not been submitted to a carrier yet. Use 'Book with Carrier' first")
	}

	carrierSCAC := ResolveCarrierSCAC("", booking.CarrierName)
	if booking.CarrierSCAC != nil && *booking.CarrierSCAC != "" {
		carrierSCAC = *booking.CarrierSCAC
	}

	integrations, err := e.carrierSvc.GetIntegrations(ctx, int64(orgID))
	if err != nil {
		return nil, fmt.Errorf("failed to check carrier integrations: %w", err)
	}

	var targetIntegration *carrierDomain.CarrierIntegrationView
	for i := range integrations {
		ci := &integrations[i]
		if strings.EqualFold(ci.CarrierSCAC, carrierSCAC) || strings.EqualFold(ci.CarrierName, booking.CarrierName) {
			targetIntegration = ci
			break
		}
	}

	if targetIntegration == nil {
		return nil, fmt.Errorf("carrier integration for %s is not configured", booking.CarrierName)
	}

	bookingResult, err := e.carrierSvc.GetBooking(ctx, int64(orgID), targetIntegration.ID, syncRef)
	if err != nil {
		// Handle transitional 404 immediately following HTTP 202 acceptance:
		// MSC processes intake asynchronously and may return 404 before ingestion is completed.
		var intErr *carrierDomain.IntegrationError
		if errors.As(err, &intErr) && intErr.ErrorCode == carrierDomain.ErrCodeNotFound {
			log.Printf("[CarrierBookingEngine] Booking %d GET returned 404 from %s: asynchronous intake in progress", bookingID, targetIntegration.CarrierName)
			_ = e.dl.CreateActivity(ctx, orgID, "BOOKING", bookingID, "CARRIER_SYNC_PENDING",
				fmt.Sprintf("Carrier synchronization with %s: request reference %s is still being processed asynchronously by carrier", targetIntegration.CarrierName, syncRef), user)
			return e.dl.GetBookingWorkspaceDetail(ctx, orgID, bookingID)
		}

		log.Printf("[CarrierBookingEngine] Failed to sync booking with %s: %v", targetIntegration.CarrierName, err)
		return nil, fmt.Errorf("failed to fetch latest carrier booking state from %s: %w", targetIntegration.CarrierName, err)
	}

	carrierStatus := bookingResult.Status
	if carrierStatus == "" {
		// Empty carrier status must NOT default to CONFIRMED
		if booking.CarrierBookingStatus != nil && *booking.CarrierBookingStatus != "" {
			carrierStatus = *booking.CarrierBookingStatus
		} else {
			carrierStatus = "PENDING_CONFIRMATION"
		}
	}

	var confRef *string
	if bookingResult.ConfirmationRef != "" {
		confRef = &bookingResult.ConfirmationRef
	}

	var carrierRef *string
	isConfirmed := carrierStatus == "CONFIRMED" || (confRef != nil && *confRef != "")
	if isConfirmed {
		ref := bookingResult.BookingNumber
		if ref == "" && confRef != nil {
			ref = *confRef
		}
		if ref != "" {
			carrierRef = &ref
		}
	}

	internalStatus := MapCarrierStatusToInternal(carrierSCAC, carrierStatus, booking.Status)

	// Stale synchronization response protection:
	// Do NOT regress a confirmed booking back to pending if carrier returns an older snapshot
	if booking.Status == spec.BookingStatusConfirmed && internalStatus != spec.BookingStatusConfirmed {
		internalStatus = spec.BookingStatusConfirmed
		if booking.CarrierBookingStatus != nil && *booking.CarrierBookingStatus == "CONFIRMED" {
			carrierStatus = "CONFIRMED"
		}
		if carrierRef == nil && booking.CarrierBookingReference != nil {
			carrierRef = booking.CarrierBookingReference
		}
	}

	var vesselName *string
	if bookingResult.VesselName != "" {
		vesselName = &bookingResult.VesselName
	}
	var voyageNum *string
	if bookingResult.VoyageNumber != "" {
		voyageNum = &bookingResult.VoyageNumber
	}

	var amendmentStatus *string
	if bookingResult.AmendmentStatus != "" {
		amendmentStatus = &bookingResult.AmendmentStatus
	}

	var cancellationStatus *string
	if bookingResult.CancellationStatus != "" {
		cancellationStatus = &bookingResult.CancellationStatus
	}

	// Authoritative carrier confirmation of cancellation transitions status to CANCELLED
	if bookingResult.CancellationStatus == carrierDomain.MSCCancellationStatusConfirmed || bookingResult.Status == carrierDomain.MSCStatusCancelled {
		carrierStatus = "CANCELLED"
		internalStatus = spec.BookingStatusCancelled
	}

	err = e.dl.UpdateCarrierBookingDetails(ctx, orgID, bookingID, nil, carrierRef, carrierStatus, amendmentStatus, cancellationStatus, confRef, nil, booking.CarrierBookedAt, vesselName, voyageNum, bookingResult.ETD, bookingResult.ETA, internalStatus)
	if err != nil {
		return nil, fmt.Errorf("failed to save synchronized carrier booking state: %w", err)
	}

	_ = e.dl.CreateActivity(ctx, orgID, "BOOKING", bookingID, "CARRIER_BOOKING_SYNCED",
		fmt.Sprintf("Synchronized latest carrier booking status with %s (Status: %s)", targetIntegration.CarrierName, carrierStatus), user)

	return e.dl.GetBookingWorkspaceDetail(ctx, orgID, bookingID)
}

// GetCarrierDocuments retrieves transport documents for a booking from the integrated carrier.
func (e *CarrierBookingEngine) GetCarrierDocuments(ctx context.Context, orgID int32, bookingID int64) ([]carrierDomain.NormalizedDocumentResult, error) {
	if e.carrierSvc == nil {
		return nil, fmt.Errorf("carrier integration service is not available")
	}

	booking, err := e.dl.GetBookingByIDOnly(ctx, orgID, bookingID)
	if err != nil {
		return nil, fmt.Errorf("failed to fetch booking: %w", err)
	}
	if booking == nil {
		return nil, fmt.Errorf("booking %d not found for organization", bookingID)
	}

	ref := ""
	if booking.CarrierBookingReference != nil && *booking.CarrierBookingReference != "" {
		ref = *booking.CarrierBookingReference
	} else {
		ref = booking.BookingNumber
	}

	carrierSCAC := ResolveCarrierSCAC("", booking.CarrierName)
	if booking.CarrierSCAC != nil && *booking.CarrierSCAC != "" {
		carrierSCAC = *booking.CarrierSCAC
	}

	integrations, err := e.carrierSvc.GetIntegrations(ctx, int64(orgID))
	if err != nil {
		return nil, fmt.Errorf("failed to check carrier integrations: %w", err)
	}

	var targetIntegration *carrierDomain.CarrierIntegrationView
	for i := range integrations {
		ci := &integrations[i]
		if strings.EqualFold(ci.CarrierSCAC, carrierSCAC) || strings.EqualFold(ci.CarrierName, booking.CarrierName) {
			targetIntegration = ci
			break
		}
	}

	if targetIntegration == nil {
		return nil, fmt.Errorf("carrier integration for %s is not configured", booking.CarrierName)
	}

	docReq := carrierDomain.DocumentRequest{
		CarrierSCAC:   carrierSCAC,
		BookingNumber: ref,
	}

	return e.carrierSvc.GetDocuments(ctx, int64(orgID), targetIntegration.ID, docReq)
}

// ResolveUnknownSubmission resolves a booking stuck in SUBMISSION_UNKNOWN after manual verification with the carrier.
// resolution must be either "CONFIRMED_BY_CARRIER" (with a mandatory carrier reference)
// or "NOT_ACCEPTED_BY_CARRIER" (with a mandatory audit reason confirming carrier did not receive the booking).
func (e *CarrierBookingEngine) ResolveUnknownSubmission(ctx context.Context, orgID int32, bookingID int64, req spec.ResolveUnknownSubmissionRequest, user string) (*spec.BookingDetailResponse, error) {
	if orgID <= 0 || bookingID <= 0 {
		return nil, fmt.Errorf("invalid organization or booking ID")
	}

	booking, err := e.dl.GetBookingByIDOnly(ctx, orgID, bookingID)
	if err != nil {
		return nil, fmt.Errorf("failed to fetch booking: %w", err)
	}
	if booking == nil || booking.OrgID != int64(orgID) {
		return nil, fmt.Errorf("booking %d not found for organization", bookingID)
	}

	// 1. Attempt to resolve an already confirmed booking must be explicitly rejected
	if booking.Status == spec.BookingStatusConfirmed || (booking.CarrierBookingStatus != nil && *booking.CarrierBookingStatus == "CONFIRMED") {
		return nil, fmt.Errorf("booking %d is already confirmed and cannot be resolved from SUBMISSION_UNKNOWN", bookingID)
	}

	// 2. Booking must strictly be in SUBMISSION_UNKNOWN state
	isUnknown := (booking.CarrierBookingStatus != nil && *booking.CarrierBookingStatus == carrierDomain.CarrierBookingStatusSubmissionUnknown) || booking.Status == "SUBMISSION_UNKNOWN"
	if !isUnknown {
		return nil, fmt.Errorf("booking %d is not in SUBMISSION_UNKNOWN status (current status: %s)", bookingID, booking.Status)
	}

	resolution := strings.ToUpper(strings.TrimSpace(req.Resolution))
	switch resolution {
	case "CONFIRMED_BY_CARRIER":
		// Extract references
		var reqRefStr string
		if req.CarrierBookingRequestReference != nil {
			reqRefStr = strings.TrimSpace(*req.CarrierBookingRequestReference)
		}
		var confRefStr string
		if req.CarrierBookingReference != nil {
			confRefStr = strings.TrimSpace(*req.CarrierBookingReference)
		}
		if req.Reference != nil && *req.Reference != "" {
			refVal := strings.TrimSpace(*req.Reference)
			if strings.Contains(strings.ToLower(refVal), "req") || len(refVal) > 30 {
				if reqRefStr == "" {
					reqRefStr = refVal
				}
			} else {
				if confRefStr == "" {
					confRefStr = refVal
				}
			}
		}

		// Validation: Both references missing
		if reqRefStr == "" && confRefStr == "" {
			return nil, fmt.Errorf("at least one carrier reference (carrier request reference or confirmed reference) is mandatory when confirming carrier acceptance")
		}

		// Validation: Both references supplied with contradictory information
		if reqRefStr != "" && confRefStr != "" {
			if reqRefStr == confRefStr {
				return nil, fmt.Errorf("contradictory reference information: carrier request reference and confirmed booking reference cannot be identical")
			}
			if len(confRefStr) > 32 && !strings.Contains(strings.ToLower(reqRefStr), "req") && len(reqRefStr) <= 20 {
				return nil, fmt.Errorf("contradictory reference information: carrier request reference and confirmed booking reference appear inverted")
			}
		}

		// Validation: Overwrite protection for existing carrier reference
		if booking.CarrierBookingReference != nil && *booking.CarrierBookingReference != "" {
			if confRefStr != "" && confRefStr != *booking.CarrierBookingReference {
				return nil, fmt.Errorf("cannot overwrite existing carrier booking reference '%s' with '%s'", *booking.CarrierBookingReference, confRefStr)
			}
		}
		if booking.CarrierBookingRequestReference != nil && *booking.CarrierBookingRequestReference != "" {
			if reqRefStr != "" && reqRefStr != *booking.CarrierBookingRequestReference {
				return nil, fmt.Errorf("cannot overwrite existing carrier request reference '%s' with '%s'", *booking.CarrierBookingRequestReference, reqRefStr)
			}
		}

		// Map internal and carrier status
		carrierStatus := "CONFIRMED"
		internalStatus := spec.BookingStatusConfirmed
		var requestRef *string
		if reqRefStr != "" {
			requestRef = &reqRefStr
		}
		var carrierRef *string
		if confRefStr != "" {
			carrierRef = &confRefStr
		}

		if carrierRef == nil && requestRef != nil {
			carrierStatus = "AWAITING_CARRIER_INTAKE"
			internalStatus = spec.BookingStatusPendingConfirmation
		}

		now := time.Now().UTC()
		notes := strings.TrimSpace(req.Notes)
		if notes == "" {
			notes = "Carrier acceptance confirmed via carrier portal / operational support"
		}

		refSummary := ""
		if carrierRef != nil {
			refSummary = "Confirmed Ref: " + *carrierRef
		}
		if requestRef != nil {
			if refSummary != "" {
				refSummary += ", "
			}
			refSummary += "Request Ref: " + *requestRef
		}

		activityDesc := fmt.Sprintf("Authorized operator %s resolved SUBMISSION_UNKNOWN as CONFIRMED_BY_CARRIER (%s). Notes: %s", user, refSummary, notes)
		err = e.dl.ResolveUnknownSubmissionTx(ctx, orgID, bookingID, requestRef, carrierRef, carrierStatus, internalStatus, nil, &now, user, activityDesc, req.UserID)
		if err != nil {
			return nil, fmt.Errorf("failed to atomically resolve booking: %w", err)
		}

		return e.dl.GetBookingWorkspaceDetail(ctx, orgID, bookingID)

	case "NOT_ACCEPTED_BY_CARRIER":
		notes := strings.TrimSpace(req.Notes)
		if len(notes) < 10 {
			return nil, fmt.Errorf("detailed audit justification (minimum 10 characters) is required confirming carrier did not receive the booking")
		}

		carrierStatus := "NOT_ACCEPTED"
		internalStatus := spec.BookingStatusRequested
		auditErr := fmt.Sprintf("Originally timed out; verified not received by carrier by operator %s. Reason: %s", user, notes)
		activityDesc := fmt.Sprintf("Authorized operator %s resolved SUBMISSION_UNKNOWN as NOT_ACCEPTED_BY_CARRIER. Reason: %s. Booking released for resubmission.", user, notes)

		err = e.dl.ResolveUnknownSubmissionTx(ctx, orgID, bookingID, nil, nil, carrierStatus, internalStatus, &auditErr, nil, user, activityDesc, req.UserID)
		if err != nil {
			return nil, fmt.Errorf("failed to atomically resolve booking: %w", err)
		}

		return e.dl.GetBookingWorkspaceDetail(ctx, orgID, bookingID)

	default:
		return nil, fmt.Errorf("invalid resolution '%s'. Must be CONFIRMED_BY_CARRIER or NOT_ACCEPTED_BY_CARRIER", req.Resolution)
	}
}

// AmendCarrierBooking submits an amendment to an existing carrier booking via PUT.
// Mandatory rules:
// 1. Preserves original carrier booking references (never overwrites carrier_booking_reference or carrier_booking_request_reference).
// 2. Maintains carrier_amendment_status independently from original carrier_booking_status and internal status.
// 3. HTTP 202 records AMENDMENT_RECEIVED and waits for sync/webhook.
// 4. Timeouts/uncertain outcomes record AMENDMENT_UNKNOWN without automatic retries.
// 5. Client 4xx or server 5xx records AMENDMENT_FAILED.
// 6. Concurrency lock via SetBookingAmending prevents concurrent amendment attempts.
func (e *CarrierBookingEngine) AmendCarrierBooking(ctx context.Context, orgID int32, bookingID int64, req spec.AmendCarrierBookingRequest, user string) (*spec.BookingDetailResponse, error) {
	if e.carrierSvc == nil {
		return nil, fmt.Errorf("carrier integration service is not available")
	}

	// 1. Retrieve the existing booking
	booking, err := e.dl.GetBookingByIDOnly(ctx, orgID, bookingID)
	if err != nil {
		return nil, fmt.Errorf("failed to fetch booking: %w", err)
	}
	if booking == nil {
		return nil, fmt.Errorf("booking %d not found for organization", bookingID)
	}

	// 2. Validate eligibility
	if booking.Status == "CANCELLED" || booking.Status == "COMPLETED" {
		return nil, fmt.Errorf("cannot amend booking in %s status", booking.Status)
	}

	if booking.CarrierAmendmentStatus != nil {
		currAmenStatus := *booking.CarrierAmendmentStatus
		if currAmenStatus == "AMENDING" || currAmenStatus == "AMENDMENT_RECEIVED" || currAmenStatus == "AMENDMENT_UNKNOWN" {
			return nil, fmt.Errorf("an amendment is already in flight or in uncertain status (%s) for booking %d; reconcile carrier status before submitting a new amendment", currAmenStatus, bookingID)
		}
	}

	refToAmend := ""
	if booking.CarrierBookingReference != nil && strings.TrimSpace(*booking.CarrierBookingReference) != "" {
		refToAmend = strings.TrimSpace(*booking.CarrierBookingReference)
	} else if booking.CarrierBookingRequestReference != nil && strings.TrimSpace(*booking.CarrierBookingRequestReference) != "" {
		refToAmend = strings.TrimSpace(*booking.CarrierBookingRequestReference)
	}
	if refToAmend == "" {
		return nil, fmt.Errorf("cannot amend booking without an active carrier booking reference")
	}

	// 3. Resolve target carrier SCAC
	requestedSCAC := ""
	if req.CarrierSCAC != nil && *req.CarrierSCAC != "" {
		requestedSCAC = *req.CarrierSCAC
	} else if booking.CarrierSCAC != nil {
		requestedSCAC = *booking.CarrierSCAC
	}
	carrierSCAC := ResolveCarrierSCAC(requestedSCAC, booking.CarrierName)
	if carrierSCAC == "" {
		return nil, fmt.Errorf("unable to determine carrier SCAC for '%s'", booking.CarrierName)
	}

	// 4. Find active carrier integration for this tenant and SCAC
	integrations, err := e.carrierSvc.GetIntegrations(ctx, int64(orgID))
	if err != nil {
		return nil, fmt.Errorf("failed to check carrier integrations: %w", err)
	}

	var targetIntegration *carrierDomain.CarrierIntegrationView
	for i := range integrations {
		ci := &integrations[i]
		if strings.EqualFold(ci.CarrierSCAC, carrierSCAC) || strings.EqualFold(ci.CarrierName, booking.CarrierName) {
			targetIntegration = ci
			break
		}
	}

	if targetIntegration == nil {
		return nil, fmt.Errorf("carrier integration for %s (%s) is not configured", booking.CarrierName, carrierSCAC)
	}
	if !targetIntegration.IsEnabled || targetIntegration.ConnectionStatus == carrierDomain.StatusDisabled {
		return nil, fmt.Errorf("carrier integration for %s is currently disabled", targetIntegration.CarrierName)
	}

	hasBookingCap := false
	for _, cap := range targetIntegration.Capabilities {
		if cap == carrierDomain.CapBooking {
			hasBookingCap = true
			break
		}
	}
	if !hasBookingCap {
		return nil, fmt.Errorf("booking capability is not enabled for carrier %s", targetIntegration.CarrierName)
	}

	// 5. Concurrency lock
	acquired, lockErr := e.dl.SetBookingAmending(ctx, orgID, bookingID)
	if lockErr != nil || !acquired {
		return nil, fmt.Errorf("carrier amendment is already in progress, booking is not eligible for amendment, or an amendment is already in flight")
	}

	// 6. Build AmendBookingRequest
	now := time.Now().UTC()
	readyDate := now.AddDate(0, 0, 7)
	if req.CargoReadyDate != nil && !req.CargoReadyDate.IsZero() {
		readyDate = *req.CargoReadyDate
	} else if booking.ETD != nil && !booking.ETD.IsZero() {
		readyDate = *booking.ETD
	}

	eqType := "40HC"
	if req.EquipmentType != nil && *req.EquipmentType != "" {
		eqType = *req.EquipmentType
	}
	quantity := 1
	if req.Quantity != nil && *req.Quantity > 0 {
		quantity = *req.Quantity
	}

	commodity := "General Cargo"
	if req.Commodity != nil && *req.Commodity != "" {
		commodity = *req.Commodity
	} else if booking.CargoSummary != nil && *booking.CargoSummary != "" {
		commodity = *booking.CargoSummary
	}

	shipper := "LogisticsHQ Shipper"
	if req.ShipperName != nil && *req.ShipperName != "" {
		shipper = *req.ShipperName
	}
	consignee := "LogisticsHQ Consignee"
	if req.ConsigneeName != nil && *req.ConsigneeName != "" {
		consignee = *req.ConsigneeName
	}

	channelRef := booking.BookingNumber
	if len(channelRef) > 20 {
		channelRef = channelRef[:20]
	}

	originPort := strings.ToUpper(strings.TrimSpace(booking.OriginPort))
	if req.OriginPort != nil && *req.OriginPort != "" {
		originPort = strings.ToUpper(strings.TrimSpace(*req.OriginPort))
	}
	destPort := strings.ToUpper(strings.TrimSpace(booking.DestinationPort))
	if req.DestinationPort != nil && *req.DestinationPort != "" {
		destPort = strings.ToUpper(strings.TrimSpace(*req.DestinationPort))
	}

	contractNum := ""
	if req.ContractNumber != nil {
		contractNum = *req.ContractNumber
	}

	reqRef := ""
	if booking.CarrierBookingRequestReference != nil {
		reqRef = *booking.CarrierBookingRequestReference
	}
	confRef := ""
	if booking.CarrierBookingReference != nil {
		confRef = *booking.CarrierBookingReference
	}

	declCurr := ""
	if req.DeclaredValueCurrency != nil {
		declCurr = *req.DeclaredValueCurrency
	}
	inco := ""
	if req.IncoTerms != nil {
		inco = *req.IncoTerms
	}

	amendReq := carrierDomain.AmendBookingRequest{
		CarrierSCAC:                    carrierSCAC,
		BookingReference:               refToAmend,
		ContractNumber:                 contractNum,
		OriginPort:                     originPort,
		DestinationPort:                destPort,
		EquipmentType:                  eqType,
		Quantity:                       quantity,
		CargoReadyDate:                 readyDate,
		Commodity:                      commodity,
		ShipperName:                    shipper,
		ConsigneeName:                  consignee,
		CustomerReference:              channelRef,
		CarrierBookingRequestReference: reqRef,
		CarrierBookingReference:        confRef,
		BookingChannelReference:        channelRef,
		DeclaredValue:                  req.DeclaredValue,
		DeclaredValueCurrency:          declCurr,
		IncoTerms:                      inco,
		IsEquipmentSubstitutionAllowed: req.IsEquipmentSubstitutionAllowed,
	}

	// 7. Invoke carrier adapter via carrierSvc
	amendResult, err := e.carrierSvc.AmendBooking(ctx, int64(orgID), targetIntegration.ID, amendReq)
	if err != nil {
		log.Printf("[CarrierBookingEngine] Carrier booking amendment failed with %s: %v", carrierSCAC, err)
		errStr := err.Error()

		var intErr *carrierDomain.IntegrationError
		if errors.As(err, &intErr) && intErr.ErrorCode == carrierDomain.ErrCodeTimeout {
			// UNCERTAIN OUTCOME: Network timeout after dispatch!
			// Never retry automatically!
			_ = e.dl.UpdateCarrierBookingAmendment(ctx, orgID, bookingID, "AMENDMENT_UNKNOWN", &errStr, user,
				fmt.Sprintf("Carrier amendment encountered an uncertain network outcome with %s. Do NOT automatically resubmit. Verify intake before retrying.", targetIntegration.CarrierName), req.UserID)
			return nil, fmt.Errorf("carrier amendment request timed out with uncertain outcome: %w", err)
		}

		// Definite rejection (4xx or 5xx)
		_ = e.dl.UpdateCarrierBookingAmendment(ctx, orgID, bookingID, "AMENDMENT_FAILED", &errStr, user,
			fmt.Sprintf("Carrier amendment rejected by %s: %s", targetIntegration.CarrierName, errStr), req.UserID)
		return nil, fmt.Errorf("carrier amendment rejected by %s: %w", targetIntegration.CarrierName, err)
	}

	// 8. Success: HTTP 202 Accepted
	amendmentStatus := "AMENDMENT_RECEIVED"
	if amendResult != nil && amendResult.AmendmentStatus != "" {
		amendmentStatus = amendResult.AmendmentStatus
	}

	_ = e.dl.UpdateCarrierBookingAmendment(ctx, orgID, bookingID, amendmentStatus, nil, user,
		fmt.Sprintf("Carrier booking amendment submitted to %s (status: %s). Awaiting carrier processing.", targetIntegration.CarrierName, amendmentStatus), req.UserID)

	return e.dl.GetBookingWorkspaceDetail(ctx, orgID, bookingID)
}

// CancelCarrierBooking submits a cancellation request for an existing carrier booking via PATCH.
// 1. Verifies booking exists, belongs to tenant, and is eligible.
// 2. Enforces non-empty reason and MSC's maximum 5000 character limit.
// 3. Concurrency lock via SetBookingCancelling prevents duplicate/concurrent cancellation submissions.
// 4. Preserves original carrier booking references.
// 5. Returns CANCELLATION_RECEIVED upon HTTP 202 without prematurely cancelling the booking.
// 6. Network timeouts / uncertain outcomes enter CANCELLATION_UNKNOWN without auto-retry.
func (e *CarrierBookingEngine) CancelCarrierBooking(ctx context.Context, orgID int32, bookingID int64, req spec.CancelCarrierBookingRequest, user string) (*spec.BookingDetailResponse, error) {
	// 1. Fetch current booking state
	booking, err := e.dl.GetBookingByIDOnly(ctx, orgID, bookingID)
	if err != nil {
		return nil, fmt.Errorf("failed to fetch booking: %w", err)
	}
	if booking == nil {
		return nil, fmt.Errorf("booking %d not found for organization", bookingID)
	}

	// 2. Validate eligibility
	if booking.Status == "CANCELLED" {
		return nil, fmt.Errorf("booking %d is already cancelled", bookingID)
	}
	if booking.Status == "COMPLETED" {
		return nil, fmt.Errorf("cannot cancel completed booking %d", bookingID)
	}

	if booking.CarrierCancellationStatus != nil {
		currCancelStatus := *booking.CarrierCancellationStatus
		if currCancelStatus == "CANCELLING" || currCancelStatus == "CANCELLATION_RECEIVED" || currCancelStatus == "CANCELLATION_UNKNOWN" {
			return nil, fmt.Errorf("a cancellation is already in flight or in uncertain status (%s) for booking %d; reconcile carrier status before submitting a new cancellation", currCancelStatus, bookingID)
		}
	}

	if booking.CarrierAmendmentStatus != nil && *booking.CarrierAmendmentStatus == "AMENDING" {
		return nil, fmt.Errorf("an amendment is actively in flight for booking %d; wait for amendment completion before cancelling", bookingID)
	}

	// 3. Validate reason
	trimmedReason := strings.TrimSpace(req.Reason)
	if trimmedReason == "" {
		return nil, fmt.Errorf("cancellation reason is mandatory")
	}
	if len(trimmedReason) > 5000 {
		return nil, fmt.Errorf("cancellation reason exceeds maximum length of 5000 characters (actual: %d)", len(trimmedReason))
	}
	req.Reason = trimmedReason

	// 4. Check active reference to cancel
	refToCancel := ""
	if booking.CarrierBookingReference != nil && strings.TrimSpace(*booking.CarrierBookingReference) != "" {
		refToCancel = strings.TrimSpace(*booking.CarrierBookingReference)
	} else if booking.CarrierBookingRequestReference != nil && strings.TrimSpace(*booking.CarrierBookingRequestReference) != "" {
		refToCancel = strings.TrimSpace(*booking.CarrierBookingRequestReference)
	}
	if refToCancel == "" {
		return nil, fmt.Errorf("cannot cancel booking without an active carrier booking reference")
	}

	// 5. Resolve target carrier SCAC
	requestedSCAC := ""
	if req.CarrierSCAC != nil && *req.CarrierSCAC != "" {
		requestedSCAC = *req.CarrierSCAC
	} else if booking.CarrierSCAC != nil {
		requestedSCAC = *booking.CarrierSCAC
	}
	carrierSCAC := ResolveCarrierSCAC(requestedSCAC, booking.CarrierName)
	if carrierSCAC == "" {
		return nil, fmt.Errorf("unable to determine carrier SCAC for '%s'", booking.CarrierName)
	}

	// 6. Find active carrier integration for this tenant and SCAC
	integrations, err := e.carrierSvc.GetIntegrations(ctx, int64(orgID))
	if err != nil {
		return nil, fmt.Errorf("failed to check carrier integrations: %w", err)
	}

	var targetIntegration *carrierDomain.CarrierIntegrationView
	for i := range integrations {
		ci := &integrations[i]
		if strings.EqualFold(ci.CarrierSCAC, carrierSCAC) || strings.EqualFold(ci.CarrierName, booking.CarrierName) {
			targetIntegration = ci
			break
		}
	}

	if targetIntegration == nil {
		return nil, fmt.Errorf("carrier integration for %s (%s) is not configured", booking.CarrierName, carrierSCAC)
	}
	if !targetIntegration.IsEnabled || targetIntegration.ConnectionStatus == carrierDomain.StatusDisabled {
		return nil, fmt.Errorf("carrier integration for %s is currently disabled", targetIntegration.CarrierName)
	}

	hasBookingCap := false
	for _, cap := range targetIntegration.Capabilities {
		if cap == carrierDomain.CapBooking {
			hasBookingCap = true
			break
		}
	}
	if !hasBookingCap {
		return nil, fmt.Errorf("booking capability is not enabled for carrier %s", targetIntegration.CarrierName)
	}

	// 7. Concurrency lock
	acquired, lockErr := e.dl.SetBookingCancelling(ctx, orgID, bookingID)
	if lockErr != nil || !acquired {
		return nil, fmt.Errorf("carrier cancellation is already in progress, booking is not eligible for cancellation, or a cancellation is already in flight")
	}

	// 8. Determine if booking is confirmed
	isConfirmed := (booking.CarrierBookingStatus != nil && *booking.CarrierBookingStatus == "CONFIRMED") || booking.Status == "CONFIRMED"

	reqRef := ""
	if booking.CarrierBookingRequestReference != nil {
		reqRef = *booking.CarrierBookingRequestReference
	}
	confRef := ""
	if booking.CarrierBookingReference != nil {
		confRef = *booking.CarrierBookingReference
	}

	cancelContract := carrierDomain.CancelBookingRequestContract{
		CarrierSCAC:                    targetIntegration.CarrierSCAC,
		BookingReference:               refToCancel,
		Reason:                         req.Reason,
		CarrierBookingRequestReference: reqRef,
		CarrierBookingReference:        confRef,
		IsConfirmed:                    isConfirmed,
	}

	// 9. Dispatch cancellation PATCH to carrier
	cancelResult, cancelErr := e.carrierSvc.CancelBooking(ctx, int64(orgID), targetIntegration.ID, cancelContract)
	if cancelErr != nil {
		log.Printf("[CarrierBookingEngine] Carrier booking cancellation failed with %s: %v", targetIntegration.CarrierSCAC, cancelErr)

		errMsg := cancelErr.Error()
		var intErr *carrierDomain.IntegrationError
		isTimeout := errors.As(cancelErr, &intErr) && intErr.ErrorCode == carrierDomain.ErrCodeTimeout

		if isTimeout {
			// Mandatory safety: Network timeout enters CANCELLATION_UNKNOWN without auto-retry
			_ = e.dl.UpdateCarrierBookingCancellation(
				ctx, orgID, bookingID,
				"CANCELLATION_UNKNOWN",
				&errMsg,
				user,
				fmt.Sprintf("Cancellation request timed out with %s. Marked as CANCELLATION_UNKNOWN: %s", targetIntegration.CarrierName, errMsg),
				req.UserID,
			)
			return nil, fmt.Errorf("booking cancellation encountered an uncertain carrier outcome (timeout). Marked as CANCELLATION_UNKNOWN. Do NOT resubmit blindly: %w", cancelErr)
		}

		// Definitive 4xx/5xx carrier rejection: transition to CANCELLATION_FAILED
		_ = e.dl.UpdateCarrierBookingCancellation(
			ctx, orgID, bookingID,
			"CANCELLATION_FAILED",
			&errMsg,
			user,
			fmt.Sprintf("Carrier %s rejected booking cancellation: %s", targetIntegration.CarrierName, errMsg),
			req.UserID,
		)
		return nil, fmt.Errorf("carrier %s rejected booking cancellation: %w", targetIntegration.CarrierName, cancelErr)
	}

	// 10. Update cancellation state to CANCELLATION_RECEIVED upon HTTP 202
	cancellationStatus := "CANCELLATION_RECEIVED"
	if cancelResult != nil && cancelResult.CancellationStatus != "" {
		cancellationStatus = cancelResult.CancellationStatus
	}

	saveErr := e.dl.UpdateCarrierBookingCancellation(
		ctx, orgID, bookingID,
		cancellationStatus,
		nil,
		user,
		fmt.Sprintf("Cancellation request acknowledged by %s (%s). Awaiting intake confirmation.", targetIntegration.CarrierName, cancellationStatus),
		req.UserID,
	)
	if saveErr != nil {
		return nil, fmt.Errorf("failed to save carrier booking cancellation state: %w", saveErr)
	}

	return e.dl.GetBookingWorkspaceDetail(ctx, orgID, bookingID)
}

// Sentinel errors for webhook notification matching
var (
	ErrNoMatchingBooking     = errors.New("no matching booking found")
	ErrAmbiguousBookingMatch = errors.New("ambiguous booking match")
)

// ProcessCarrierBookingNotification matches an inbound carrier booking notification, protects against out-of-order state regression,
// updates independent lifecycle dimensions atomically, and logs audit activities.
func (e *CarrierBookingEngine) ProcessCarrierBookingNotification(ctx context.Context, orgID int32, notif *carrierDomain.BookingNotification) (int64, error) {
	if notif == nil {
		return 0, errors.New("notification is nil")
	}

	bkgReqRef := strings.TrimSpace(notif.Data.CarrierBookingRequestReference)
	bkgRef := strings.TrimSpace(notif.Data.CarrierBookingReference)
	if bkgRef == "" && notif.Data.Booking != nil && notif.Data.Booking.CarrierBookingReference != "" {
		bkgRef = strings.TrimSpace(notif.Data.Booking.CarrierBookingReference)
	}
	if bkgReqRef == "" && notif.Data.Booking != nil && notif.Data.Booking.CarrierBookingRequestReference != "" {
		bkgReqRef = strings.TrimSpace(notif.Data.Booking.CarrierBookingRequestReference)
	}
	var channelRef string
	if notif.Data.Booking != nil && notif.Data.Booking.BookingChannelReference != "" {
		channelRef = strings.TrimSpace(notif.Data.Booking.BookingChannelReference)
	}

	// 1. Match Booking using established priority: Confirmed Ref -> Request Ref -> Channel Ref
	matchingBookings, err := e.dl.FindBookingsByCarrierReference(ctx, orgID, bkgRef, bkgReqRef, channelRef)
	if err != nil {
		return 0, fmt.Errorf("failed to query bookings for webhook notification: %w", err)
	}

	if len(matchingBookings) == 0 {
		return 0, fmt.Errorf("%w for organization %d (references: reqRef=%q, bkgRef=%q, channelRef=%q)", ErrNoMatchingBooking, orgID, bkgReqRef, bkgRef, channelRef)
	}

	if len(matchingBookings) > 1 {
		return 0, fmt.Errorf("%w: %d bookings found for organization %d (references: reqRef=%q, bkgRef=%q)", ErrAmbiguousBookingMatch, len(matchingBookings), orgID, bkgReqRef, bkgRef)
	}

	booking := matchingBookings[0]
	bookingID := booking.ID

	// 2. Out-of-order event protection
	carrierStatus := strings.TrimSpace(notif.Data.BookingStatus)
	amendmentStatus := strings.TrimSpace(notif.Data.AmendedBookingStatus)
	cancellationStatus := strings.TrimSpace(notif.Data.BookingCancellationStatus)

	// If booking is already CANCELLED, do NOT reopen it unless authoritative confirmation
	if booking.Status == spec.BookingStatusCancelled {
		if carrierStatus != carrierDomain.MSCStatusCancelled && cancellationStatus != carrierDomain.MSCCancellationStatusConfirmed {
			log.Printf("[CarrierBookingEngine] Webhook event %s ignored status regression for CANCELLED booking %d", notif.ID, bookingID)
			return bookingID, nil
		}
	}

	// Stale event regression protection: If booking is already CONFIRMED, do not regress to RECEIVED / PENDING
	if booking.Status == spec.BookingStatusConfirmed {
		if carrierStatus == carrierDomain.MSCStatusReceived || carrierStatus == carrierDomain.MSCStatusPendingUpdate || carrierStatus == carrierDomain.MSCStatusUpdateReceived || carrierStatus == carrierDomain.MSCStatusPendingAmendment {
			carrierStatus = "CONFIRMED"
		}
	}

	// Stale amendment regression protection: If amendment is already CONFIRMED, do not regress to RECEIVED
	if booking.CarrierAmendmentStatus != nil && *booking.CarrierAmendmentStatus == carrierDomain.MSCAmendmentStatusConfirmed {
		if amendmentStatus == carrierDomain.MSCAmendmentStatusReceived {
			amendmentStatus = carrierDomain.MSCAmendmentStatusConfirmed
		}
	}

	// Stale cancellation regression protection: If cancellation is already CONFIRMED, do not regress to RECEIVED
	if booking.CarrierCancellationStatus != nil && *booking.CarrierCancellationStatus == carrierDomain.MSCCancellationStatusConfirmed {
		if cancellationStatus == carrierDomain.MSCCancellationStatusReceived {
			cancellationStatus = carrierDomain.MSCCancellationStatusConfirmed
		}
	}

	// 3. Resolve status across 4 independent dimensions
	// Dimension 1: Main booking status
	internalStatus := booking.Status
	carrierSCAC := "MSCU"
	if booking.CarrierSCAC != nil && *booking.CarrierSCAC != "" {
		carrierSCAC = *booking.CarrierSCAC
	}

	if cancellationStatus == carrierDomain.MSCCancellationStatusConfirmed || carrierStatus == carrierDomain.MSCStatusCancelled {
		internalStatus = spec.BookingStatusCancelled
		carrierStatus = "CANCELLED"
	} else if carrierStatus == carrierDomain.MSCStatusConfirmed {
		internalStatus = spec.BookingStatusConfirmed
	} else if carrierStatus == carrierDomain.MSCStatusRejected || carrierStatus == carrierDomain.MSCStatusDeclined {
		internalStatus = spec.BookingStatusRejected
	}

	// Dimension 2: Carrier booking status pointer
	var pCarrierStatus *string
	if carrierStatus != "" {
		pCarrierStatus = &carrierStatus
	}

	// Dimension 3: Carrier amendment status pointer
	var pAmendmentStatus *string
	if amendmentStatus != "" {
		pAmendmentStatus = &amendmentStatus
	}

	// Dimension 4: Carrier cancellation status pointer
	var pCancellationStatus *string
	if cancellationStatus != "" {
		pCancellationStatus = &cancellationStatus
	}

	// Reference preservation: only update carrier_booking_reference if provided
	var pCarrierRef *string
	if bkgRef != "" {
		pCarrierRef = &bkgRef
	}

	// 4. Apply atomic transactional state update + activity insertion
	activityAction := "CARRIER_WEBHOOK_PROCESSED"
	activityDetail := fmt.Sprintf("MSC webhook event (%s) updated booking status to %s (Carrier: %s, Amendment: %s, Cancellation: %s)",
		notif.ID, internalStatus, carrierStatus, amendmentStatus, cancellationStatus)
	actor := fmt.Sprintf("CARRIER_WEBHOOK:%s", carrierSCAC)

	err = e.dl.ApplyCarrierWebhookBookingUpdate(
		ctx, orgID, bookingID,
		pCarrierRef, pCarrierStatus, pAmendmentStatus, pCancellationStatus,
		internalStatus, activityAction, activityDetail, actor,
	)
	if err != nil {
		return 0, fmt.Errorf("failed to apply webhook booking update: %w", err)
	}

	return bookingID, nil
}


