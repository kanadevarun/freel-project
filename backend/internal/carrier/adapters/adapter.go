package adapters

import (
	"context"

	"github.com/freel/backend/internal/carrier/domain"
)

// CarrierAdapter defines the canonical operational interface that all shipping line adapters implement.
// Modules (Tracking, Rates, Bookings, Documents) communicate exclusively through this interface.
type CarrierAdapter interface {
	// ProviderCode returns the unique provider identifier (e.g. "MAERSK", "MSC", "HAPAG_LLOYD").
	ProviderCode() string

	// SCAC returns the standard SCAC code (e.g. "MAEU", "MSCU", "HLCU").
	SCAC() string

	// SupportedCapabilities declares which features the adapter can execute.
	SupportedCapabilities() []domain.Capability

	// HasCapability checks if a specific capability is supported by this adapter.
	HasCapability(cap domain.Capability) bool

	// SupportsCapability is an alias for HasCapability to check feature support.
	SupportsCapability(cap domain.Capability) bool

	// TestConnection verifies connectivity, credentials validity, and ping latency against carrier servers.
	TestConnection(ctx context.Context, creds domain.DecryptedCredentials, env domain.Environment) (*domain.TestConnectionResult, error)

	// GetTracking queries carrier operational milestones for a given container, booking, or B/L.
	GetTracking(ctx context.Context, creds domain.DecryptedCredentials, env domain.Environment, req domain.TrackingRequest) (*domain.NormalizedTrackingResult, error)

	// GetRates queries standard multi-modal container rates between port pairs.
	GetRates(ctx context.Context, creds domain.DecryptedCredentials, env domain.Environment, req domain.RateRequest) ([]domain.NormalizedCarrierRate, error)

	// GetContractRates queries confidential contracted rates using service contract numbers.
	GetContractRates(ctx context.Context, creds domain.DecryptedCredentials, env domain.Environment, req domain.ContractRateRequest) ([]domain.NormalizedCarrierRate, error)

	// GetSpotRates queries dynamic spot rates with guaranteed vessel space.
	GetSpotRates(ctx context.Context, creds domain.DecryptedCredentials, env domain.Environment, req domain.SpotRateRequest) ([]domain.NormalizedCarrierRate, error)

	// CreateBooking places a space allocation request with the carrier.
	CreateBooking(ctx context.Context, creds domain.DecryptedCredentials, env domain.Environment, req domain.BookingRequest) (*domain.NormalizedBookingResult, error)

	// GetBooking queries carrier allocation status and ETD/ETA milestones for a confirmed booking.
	GetBooking(ctx context.Context, creds domain.DecryptedCredentials, env domain.Environment, bookingNumber string) (*domain.NormalizedBookingResult, error)

	// AmendBooking submits an amendment request for an existing carrier booking via PUT.
	AmendBooking(ctx context.Context, creds domain.DecryptedCredentials, env domain.Environment, req domain.AmendBookingRequest) (*domain.NormalizedAmendmentResult, error)

	// CancelBooking submits a cancellation request for an existing carrier booking via PATCH.
	CancelBooking(ctx context.Context, creds domain.DecryptedCredentials, env domain.Environment, req domain.CancelBookingRequestContract) (*domain.NormalizedCancellationResult, error)

	// GetDocuments retrieves verified shipping documents (B/Ls, arrival notices, booking confirmations).
	GetDocuments(ctx context.Context, creds domain.DecryptedCredentials, env domain.Environment, req domain.DocumentRequest) ([]domain.NormalizedDocumentResult, error)

	// GetPointToPointRoutes queries estimated multi-modal routing options between origin and destination.
	GetPointToPointRoutes(ctx context.Context, creds domain.DecryptedCredentials, env domain.Environment, req domain.PointToPointRoutesRequest) (*domain.PointToPointRoutesResult, error)

	// GetVesselSchedules queries commercial vessel and service proforma schedules.
	GetVesselSchedules(ctx context.Context, creds domain.DecryptedCredentials, env domain.Environment, req domain.VesselSchedulesRequest) (*domain.VesselSchedulesResult, error)

	// GetPortSchedules queries vessel calls and arrivals/departures at a specific port.
	GetPortSchedules(ctx context.Context, creds domain.DecryptedCredentials, env domain.Environment, req domain.PortSchedulesRequest) (*domain.PortSchedulesResult, error)

	// GetOperationalVesselSchedules queries operational vessel service schedules, port calls, exceptions, and live timestamps.
	GetOperationalVesselSchedules(ctx context.Context, creds domain.DecryptedCredentials, env domain.Environment, req domain.OperationalVesselSchedulesRequest) (*domain.OperationalVesselSchedulesResult, error)

	// GetJitEvents queries DCSA Just-in-Time port call operational events.
	GetJitEvents(ctx context.Context, creds domain.DecryptedCredentials, env domain.Environment, req domain.JitEventsRequest) (*domain.JitEventsResult, error)

	// GetLatestJitEventsByPort queries the latest DCSA Just-in-Time events for a given UN Location Code.
	GetLatestJitEventsByPort(ctx context.Context, creds domain.DecryptedCredentials, env domain.Environment, req domain.LatestJitEventsRequest) (*domain.JitEventsResult, error)

	// SubmitJitTimestamp publishes a port call operational milestone timestamp to the carrier.
	SubmitJitTimestamp(ctx context.Context, creds domain.DecryptedCredentials, env domain.Environment, req domain.SubmitJitTimestampRequest) (*domain.SubmitJitTimestampResult, error)

	// GetEquipmentActivityCodes queries carrier equipment activity codes, DCSA mappings, and EDI status codes.
	GetEquipmentActivityCodes(ctx context.Context, creds domain.DecryptedCredentials, env domain.Environment) ([]domain.EquipmentActivityCode, error)

	// GetVessels queries carrier vessel registry by name, IMO number, or call sign.
	GetVessels(ctx context.Context, creds domain.DecryptedCredentials, env domain.Environment, query domain.VesselQuery) ([]domain.Vessel, error)

	// GetUNLocationCodes queries carrier UN/LOCODE reference data for a given 5-character code.
	GetUNLocationCodes(ctx context.Context, creds domain.DecryptedCredentials, env domain.Environment, unLocode string) ([]domain.UNLocationCode, error)

	// GetHarmonizedSystemCodes queries carrier Harmonized System reference data for a given 6-digit HS code.
	GetHarmonizedSystemCodes(ctx context.Context, creds domain.DecryptedCredentials, env domain.Environment, hsCode string) ([]domain.HarmonizedSystemCode, error)

	// GetConsumptionReport retrieves transactional consumption metrics and quota usage from the carrier or local provider.
	GetConsumptionReport(ctx context.Context, creds domain.DecryptedCredentials, env domain.Environment, filter domain.ConsumptionFilter) (*domain.NormalizedConsumptionReport, error)

	// SupportsProviderReporting returns whether the carrier natively exposes a self-service reporting API.
	SupportsProviderReporting() bool
}
