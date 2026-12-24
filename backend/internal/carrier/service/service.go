package service

import (
	"context"
	"encoding/json"
	"errors"
	"fmt"
	"log"
	"net/http"
	"strings"
	"time"

	"github.com/freel/backend/internal/audit"
	auditDomain "github.com/freel/backend/internal/audit/domain"
	"github.com/freel/backend/internal/carrier/adapters"
	"github.com/freel/backend/internal/carrier/domain"
	"github.com/freel/backend/internal/carrier/repository"
	"github.com/freel/backend/internal/common/crypto"
	"github.com/jmoiron/sqlx"
)

var (
	ErrCarrierNotFound        = errors.New("carrier provider not found")
	ErrIntegrationNotFound    = errors.New("carrier integration not found")
	ErrDuplicateIntegration   = errors.New("an integration already exists for this carrier and environment")
	ErrMissingCredentials     = errors.New("credentials must be provided to connect carrier")
	ErrDecryptionFailed       = errors.New("failed to decrypt carrier credentials")
	ErrEncryptionKeyMissing   = errors.New("carrier encryption key is not configured; cannot process credentials safely")
	ErrCapabilityDisabled     = errors.New("requested capability is not enabled for this carrier integration")
	ErrCapabilityNotSupported = errors.New("requested capability is not supported by this carrier adapter")
	ErrIntegrationDisabled    = errors.New("carrier integration is currently disabled")
	ErrJitSubmissionNotFound  = errors.New("jit timestamp submission not found")
	ErrContractRateOfferNotFound = errors.New("contract rate offer not found")
)

type CarrierService interface {
	GetProviders(ctx context.Context) ([]domain.CarrierProvider, error)
	GetIntegrations(ctx context.Context, orgID int64) ([]domain.CarrierIntegrationView, error)
	GetIntegration(ctx context.Context, orgID int64, id int64) (*domain.CarrierIntegrationView, error)
	ConnectCarrier(ctx context.Context, orgID int64, userID int64, req domain.ConnectCarrierRequest) (*domain.CarrierIntegrationView, error)
	UpdateCarrier(ctx context.Context, orgID int64, userID int64, id int64, req domain.UpdateCarrierRequest) (*domain.CarrierIntegrationView, error)
	ToggleCarrier(ctx context.Context, orgID int64, userID int64, id int64, enable bool) (*domain.CarrierIntegrationView, error)
	DisconnectCarrier(ctx context.Context, orgID int64, userID int64, id int64) error
	TestConnection(ctx context.Context, orgID int64, id int64) (*domain.TestConnectionResult, error)
	TestDirectConnection(ctx context.Context, orgID int64, req domain.TestDirectRequest) (*domain.TestConnectionResult, error)
	SyncCarrier(ctx context.Context, orgID int64, id int64) error

	// Task 6: Synchronization, History, Health & Webhook Processing
	SyncNow(ctx context.Context, orgID int64, integrationID int64, req domain.SyncNowRequest) (*domain.IntegrationSyncJobView, error)
	GetSyncHistory(ctx context.Context, orgID int64, integrationID int64, limit, offset int) ([]domain.IntegrationSyncJobView, int, error)
	GetSyncJob(ctx context.Context, orgID int64, jobID int64) (*domain.IntegrationSyncJobView, error)
	GetIntegrationHealth(ctx context.Context, orgID int64, integrationID int64) (*domain.IntegrationHealthDetail, error)
	ProcessWebhook(ctx context.Context, providerCode string, rawBody []byte, headers map[string]string) (*domain.CarrierWebhookEvent, error)
	SetTrackingSyncer(handler TrackingSyncHandler)
	SetBookingSyncer(handler BookingSyncHandler)
	SetBookingNotificationHandler(handler BookingNotificationHandler)
	SetDB(db *sqlx.DB)

	// Adapter Operations with Capability Enforcement & Normalization
	GetTracking(ctx context.Context, orgID int64, integrationID int64, req domain.TrackingRequest) (*domain.NormalizedTrackingResult, error)
	GetRates(ctx context.Context, orgID int64, integrationID int64, req domain.RateRequest) ([]domain.NormalizedCarrierRate, error)
	GetContractRates(ctx context.Context, orgID int64, integrationID int64, req domain.ContractRateRequest) ([]domain.NormalizedCarrierRate, error)
	GetSpotRates(ctx context.Context, orgID int64, integrationID int64, req domain.SpotRateRequest) ([]domain.NormalizedCarrierRate, error)
	CreateBooking(ctx context.Context, orgID int64, integrationID int64, req domain.BookingRequest) (*domain.NormalizedBookingResult, error)
	GetBooking(ctx context.Context, orgID int64, integrationID int64, bookingRef string) (*domain.NormalizedBookingResult, error)
	AmendBooking(ctx context.Context, orgID int64, integrationID int64, req domain.AmendBookingRequest) (*domain.NormalizedAmendmentResult, error)
	CancelBooking(ctx context.Context, orgID int64, integrationID int64, req domain.CancelBookingRequestContract) (*domain.NormalizedCancellationResult, error)
	GetDocuments(ctx context.Context, orgID int64, integrationID int64, req domain.DocumentRequest) ([]domain.NormalizedDocumentResult, error)

	// Commercial Schedules (Task 2 & 3)
	GetPointToPointRoutes(ctx context.Context, orgID int64, integrationID int64, req domain.PointToPointRoutesRequest) (*domain.PointToPointRoutesResult, error)
	GetVesselSchedules(ctx context.Context, orgID int64, integrationID int64, req domain.VesselSchedulesRequest) (*domain.VesselSchedulesResult, error)
	GetPortSchedules(ctx context.Context, orgID int64, integrationID int64, req domain.PortSchedulesRequest) (*domain.PortSchedulesResult, error)
	GetPointToPointRoutesByCarrier(ctx context.Context, orgID int64, carrierCodeOrSCAC string, req domain.PointToPointRoutesRequest) (*domain.PointToPointRoutesResult, error)
	GetVesselSchedulesByCarrier(ctx context.Context, orgID int64, carrierCodeOrSCAC string, req domain.VesselSchedulesRequest) (*domain.VesselSchedulesResult, error)
	GetPortSchedulesByCarrier(ctx context.Context, orgID int64, carrierCodeOrSCAC string, req domain.PortSchedulesRequest) (*domain.PortSchedulesResult, error)

	// Commercial Schedules Persistence & Synchronization (Task 4)
	ListPersistedPointToPointRoutes(ctx context.Context, orgID int64, carrierCode string, limit, offset int) ([]domain.CarrierPointToPointRouteRecord, int, error)
	ListPersistedPortSchedules(ctx context.Context, orgID int64, carrierCode string, limit, offset int) ([]domain.CarrierPortScheduleRecord, int, error)
	ListPersistedVesselSchedules(ctx context.Context, orgID int64, carrierCode string, limit, offset int) ([]domain.CarrierVesselScheduleRecord, int, error)
	GetScheduleSyncMetadata(ctx context.Context, orgID int64, carrierCode string, scheduleType string) (*domain.CarrierScheduleSyncMetadata, error)
	ListScheduleSyncMetadata(ctx context.Context, orgID int64, carrierCode string) ([]domain.CarrierScheduleSyncMetadata, error)
	SyncCommercialSchedules(ctx context.Context, orgID int64, integrationID int64, scheduleType string, options map[string]interface{}) (*domain.CarrierScheduleSyncMetadata, error)

	// Operational Vessel Schedules (Task 2)
	GetOperationalVesselSchedules(ctx context.Context, orgID int64, integrationID int64, req domain.OperationalVesselSchedulesRequest) (*domain.OperationalVesselSchedulesResult, error)
	GetOperationalVesselSchedulesByCarrier(ctx context.Context, orgID int64, carrierCodeOrSCAC string, req domain.OperationalVesselSchedulesRequest) (*domain.OperationalVesselSchedulesResult, error)

	// Just-in-Time (JIT) Port Call Operations (Task 3)
	GetJitEvents(ctx context.Context, orgID int64, integrationID int64, req domain.JitEventsRequest) (*domain.JitEventsResult, error)
	GetJitEventsByCarrier(ctx context.Context, orgID int64, carrierCodeOrSCAC string, req domain.JitEventsRequest) (*domain.JitEventsResult, error)
	GetLatestJitEventsByPort(ctx context.Context, orgID int64, integrationID int64, req domain.LatestJitEventsRequest) (*domain.JitEventsResult, error)
	GetLatestJitEventsByPortByCarrier(ctx context.Context, orgID int64, carrierCodeOrSCAC string, req domain.LatestJitEventsRequest) (*domain.JitEventsResult, error)
	SubmitJitTimestamp(ctx context.Context, orgID int64, userID int64, integrationID int64, req domain.SubmitJitTimestampRequest) (*domain.SubmitJitTimestampResult, error)
	SubmitJitTimestampByCarrier(ctx context.Context, orgID int64, userID int64, carrierCodeOrSCAC string, req domain.SubmitJitTimestampRequest) (*domain.SubmitJitTimestampResult, error)
	ListJitSubmissions(ctx context.Context, orgID int64, limit, offset int) ([]domain.JitTimestampSubmissionRecord, int, error)
	GetJitSubmission(ctx context.Context, orgID int64, id int64) (*domain.JitTimestampSubmissionRecord, error)

	// MSC Contract Rates (Task 3)
	SearchMscContractRates(ctx context.Context, orgID int64, integrationID int64, query domain.MscContractRateQuery, persist bool, bypassCache bool) (*domain.MscCustomerOfferResult, *domain.MscContractRateRecord, error)
	SearchMscContractRatesByCarrier(ctx context.Context, orgID int64, carrierCodeOrSCAC string, query domain.MscContractRateQuery, persist bool, bypassCache bool) (*domain.MscCustomerOfferResult, *domain.MscContractRateRecord, error)
	GetContractRateOfferByID(ctx context.Context, orgID int64, id int64) (*domain.ContractRateOfferDetails, error)
	ListContractRateOffers(ctx context.Context, orgID int64, filter domain.ContractRateOfferFilter) ([]domain.MscContractRateRecord, int, error)
	ListContractRateOfferVersions(ctx context.Context, orgID int64, offerReference string) ([]domain.MscContractRateRecord, error)

	// ONE Contract Rates (Task 4)
	SearchOneContractRates(ctx context.Context, orgID int64, integrationID int64, req domain.OneContractRateRequest, persist bool, bypassCache bool) (*domain.OneContractRateResponse, []domain.OneContractRateFullRecord, error)
	SearchOneContractRatesByCarrier(ctx context.Context, orgID int64, carrierCodeOrSCAC string, req domain.OneContractRateRequest, persist bool, bypassCache bool) (*domain.OneContractRateResponse, []domain.OneContractRateFullRecord, error)
	GetOneContractRateByID(ctx context.Context, orgID int64, id int64) (*domain.OneContractRateFullRecord, error)
	GetOneContractRatesByInquiry(ctx context.Context, orgID int64, inquiryID string) ([]domain.OneContractRateFullRecord, error)
	ListOneContractRates(ctx context.Context, orgID int64, filter domain.OneContractRateFilter) ([]domain.OneContractRateFullRecord, int, error)
	DeleteOneContractRatesByInquiry(ctx context.Context, orgID int64, inquiryID string) error

	// MSC Referential Master Data (Task 3)
	ListEquipmentActivities(ctx context.Context, orgID int64, carrier string, filter domain.ActivitySearchFilter) ([]domain.ReferentialActivityRecord, int, error)
	SyncEquipmentActivities(ctx context.Context, orgID int64, carrier string) (*domain.ReferentialSyncResponse, error)
	SearchVessels(ctx context.Context, orgID int64, carrier string, filter domain.VesselSearchFilter, liveLookup bool) ([]domain.ReferentialVesselRecord, int, error)
	GetVessel(ctx context.Context, orgID int64, carrier string, identifier string) (*domain.ReferentialVesselRecord, error)
	SearchUNLocationCodes(ctx context.Context, orgID int64, carrier string, filter domain.UNLocationFilter, liveLookup bool) ([]domain.ReferentialUNLocationRecord, int, error)
	GetUNLocationCode(ctx context.Context, orgID int64, carrier string, unLocode string) (*domain.ReferentialUNLocationRecord, error)
	SearchHarmonizedSystemCodes(ctx context.Context, orgID int64, carrier string, filter domain.HSCodeFilter, liveLookup bool) ([]domain.ReferentialHSCodeRecord, int, error)
	GetHarmonizedSystemCode(ctx context.Context, orgID int64, carrier string, hsCode string) (*domain.ReferentialHSCodeRecord, error)
	GetReferentialSyncStatus(ctx context.Context, orgID int64, carrier string) ([]domain.ReferentialSyncMetadataRecord, error)

	// Carrier API Consumption Reporting (Task 2 & 3)
	GetCarrierConsumption(ctx context.Context, orgID int64, carrierCode string, filter domain.ConsumptionFilter) (*domain.NormalizedConsumptionReport, error)
	GetConsumptionOverview(ctx context.Context, orgID int64, filter domain.ConsumptionFilter) (*domain.ConsumptionOverview, error)
	GetConsumptionAPIBreakdown(ctx context.Context, orgID int64, filter domain.ConsumptionFilter) (*domain.ConsumptionAPIBreakdownResponse, error)
	GetConsumptionSyncStatus(ctx context.Context, orgID int64, carrierCode string) ([]domain.ConsumptionSyncMetadataRecord, error)
	SyncCarrierConsumption(ctx context.Context, orgID int64, carrierCode string, filter domain.ConsumptionFilter) (*domain.ConsumptionSyncResponse, error)

	// Adapter Execution
	GetAdapterForIntegration(ctx context.Context, orgID int64, scac string, env domain.Environment) (adapters.CarrierAdapter, domain.DecryptedCredentials, error)
}

type carrierService struct {
	repo             repository.CarrierRepository
	registry         *adapters.AdapterRegistry
	encryptionKey    string
	db               *sqlx.DB
	syncEngine       *CarrierSyncEngine
	scheduleCache    *ScheduleCache
	referentialCache *ReferentialCache
	consumptionCache *ConsumptionCache
}

func NewCarrierService(repo repository.CarrierRepository, encryptionKey string) CarrierService {
	s := &carrierService{
		repo:             repo,
		registry:         adapters.GetDefaultRegistry(),
		encryptionKey:    strings.TrimSpace(encryptionKey),
		scheduleCache:    NewScheduleCache(true),
		referentialCache: NewReferentialCache(true),
		consumptionCache: NewConsumptionCache(true, DefaultConsumptionCacheTTL),
	}
	s.syncEngine = NewCarrierSyncEngine(nil, repo, s)
	return s
}

func (s *carrierService) SetDB(db *sqlx.DB) {
	s.db = db
	s.syncEngine.db = db
}

func (s *carrierService) SetTrackingSyncer(handler TrackingSyncHandler) {
	s.syncEngine.SetTrackingSyncer(handler)
}

func (s *carrierService) SetBookingSyncer(handler BookingSyncHandler) {
	s.syncEngine.SetBookingSyncer(handler)
}

func (s *carrierService) SetBookingNotificationHandler(handler BookingNotificationHandler) {
	s.syncEngine.SetBookingNotificationHandler(handler)
}

func (s *carrierService) GetProviders(ctx context.Context) ([]domain.CarrierProvider, error) {
	providers, err := s.repo.ListProviders(ctx)
	if err != nil {
		return nil, err
	}
	for i := range providers {
		adapter := s.registry.GetAdapterBySCAC(providers[i].SCAC)
		if adapter != nil {
			providers[i].SupportedCapabilities = adapter.SupportedCapabilities()
		}
	}
	return providers, nil
}

func (s *carrierService) GetIntegrations(ctx context.Context, orgID int64) ([]domain.CarrierIntegrationView, error) {
	integrations, err := s.repo.ListIntegrations(ctx, orgID)
	if err != nil {
		return nil, err
	}

	views := make([]domain.CarrierIntegrationView, 0, len(integrations))
	for _, ci := range integrations {
		views = append(views, s.toView(&ci))
	}
	return views, nil
}

func (s *carrierService) GetIntegration(ctx context.Context, orgID int64, id int64) (*domain.CarrierIntegrationView, error) {
	ci, err := s.repo.GetIntegrationByID(ctx, orgID, id)
	if err != nil {
		if errors.Is(err, repository.ErrNotFound) {
			return nil, ErrIntegrationNotFound
		}
		return nil, err
	}
	view := s.toView(ci)
	return &view, nil
}

func (s *carrierService) ConnectCarrier(ctx context.Context, orgID int64, userID int64, req domain.ConnectCarrierRequest) (*domain.CarrierIntegrationView, error) {
	scac := strings.ToUpper(strings.TrimSpace(req.CarrierSCAC))
	if scac == "" {
		return nil, errors.New("carrier SCAC is required")
	}

	env, err := domain.ParseEnvironment(req.Environment)
	if err != nil {
		env = domain.EnvProduction
	}

	method, err := domain.ParseConnectionMethod(req.ConnectionMethod)
	if err != nil {
		method = domain.MethodAPI
	}

	// Check if already exists for this org + scac + env
	existing, _ := s.repo.GetIntegrationBySCAC(ctx, orgID, scac, env)
	if existing != nil {
		return nil, ErrDuplicateIntegration
	}

	// Resolve provider
	var providerID *int64
	var carrierName string
	var supportedCaps []domain.Capability
	provider, _ := s.repo.GetProviderBySCAC(ctx, scac)
	if provider != nil {
		providerID = &provider.ID
		carrierName = provider.Name
		supportedCaps = provider.SupportedCapabilities
	} else {
		carrierName = scac
		supportedCaps = []domain.Capability{domain.CapTracking, domain.CapRates, domain.CapBooking, domain.CapDocuments}
	}

	// Parse credentials
	credsJSON := ""
	if req.Credentials != nil && len(req.Credentials) > 0 {
		if b, err := json.Marshal(req.Credentials); err == nil {
			credsJSON = string(b)
		}
	} else if req.CredentialsJSON != "" {
		credsJSON = req.CredentialsJSON
	}
	if credsJSON == "" {
		credsJSON = "{}"
	}

	// Encrypt credentials at rest
	if s.encryptionKey == "" {
		return nil, ErrEncryptionKeyMissing
	}
	encryptedCreds, err := crypto.Encrypt(credsJSON, s.encryptionKey)
	if err != nil {
		return nil, fmt.Errorf("failed to encrypt carrier credentials: %w", err)
	}

	// Generate safe mask
	maskedMap := domain.MaskCredentials(credsJSON)
	maskedJSONBytes, _ := json.Marshal(maskedMap)
	maskedJSONStr := string(maskedJSONBytes)

	// Capabilities parsing
	caps := s.parseCapabilities(req.Capabilities, supportedCaps)
	capsJSONBytes, _ := json.Marshal(caps)
	capsJSONStr := string(capsJSONBytes)

	// Config options
	var configJSONStr *string
	if req.ConfigOptions != nil {
		if b, err := json.Marshal(req.ConfigOptions); err == nil {
			s := string(b)
			configJSONStr = &s
		}
	}

	ci := &domain.CarrierIntegration{
		OrgID:                orgID,
		CarrierProviderID:    providerID,
		CarrierSCAC:          scac,
		CarrierName:          &carrierName,
		ConnectionMethod:     method,
		Environment:          env,
		ConnectionStatus:     domain.StatusDisconnected,
		IsEnabled:            true,
		CredentialsJSON:      nil, // Plaintext persistence removed; credentials stored encrypted only
		EncryptedCredentials: &encryptedCreds,
		CredentialMaskJSON:   &maskedJSONStr,
		CapabilitiesJSON:     &capsJSONStr,
		ConfigOptionsJSON:    configJSONStr,
		Capabilities:         caps,
	}

	if err := s.repo.CreateIntegration(ctx, ci); err != nil {
		return nil, err
	}

	// Perform initial connection test in background / synchronously
	testRes, _ := s.testIntegrationConnection(ctx, ci)
	if testRes != nil && testRes.Success {
		ci.ConnectionStatus = domain.StatusConnected
		_ = s.repo.UpdateStatus(ctx, orgID, ci.ID, domain.StatusConnected, nil)
	}

	_ = s.repo.RecordAuditLog(ctx, orgID, &userID, "CARRIER_CONNECTED", ci.ID, map[string]interface{}{
		"carrier_scac":      scac,
		"carrier_name":      carrierName,
		"environment":       string(env),
		"connection_method": string(method),
		"capabilities":      caps,
	})

	_, _ = audit.Record(ctx, auditDomain.CreateAuditLogParams{
		OrgID:        orgID,
		ActorID:      &userID,
		Action:       auditDomain.ActionConnect,
		Module:       auditDomain.ModuleCarrierIntegrations,
		ResourceType: "CARRIER",
		ResourceID:   fmt.Sprintf("%d", ci.ID),
		ResourceName: carrierName,
		Description:  fmt.Sprintf("Connected carrier integration for %s (%s)", carrierName, env),
		After: map[string]interface{}{
			"carrier_scac": scac,
			"environment":  string(env),
		},
		Result: auditDomain.ResultSuccess,
	})

	view := s.toView(ci)
	return &view, nil
}

func (s *carrierService) UpdateCarrier(ctx context.Context, orgID int64, userID int64, id int64, req domain.UpdateCarrierRequest) (*domain.CarrierIntegrationView, error) {
	ci, err := s.repo.GetIntegrationByID(ctx, orgID, id)
	if err != nil {
		if errors.Is(err, repository.ErrNotFound) {
			return nil, ErrIntegrationNotFound
		}
		return nil, err
	}

	if req.Environment != nil {
		if env, err := domain.ParseEnvironment(*req.Environment); err == nil {
			ci.Environment = env
		}
	}

	if req.ConnectionMethod != nil {
		if method, err := domain.ParseConnectionMethod(*req.ConnectionMethod); err == nil {
			ci.ConnectionMethod = method
		}
	}

	if req.IsEnabled != nil {
		ci.IsEnabled = *req.IsEnabled
		if !ci.IsEnabled {
			ci.ConnectionStatus = domain.StatusDisabled
		}
	}

	// Update credentials if provided
	credsJSON := ""
	if req.CredentialsJSON != nil && *req.CredentialsJSON != "" {
		credsJSON = *req.CredentialsJSON
	} else if req.Credentials != nil && len(req.Credentials) > 0 {
		if b, err := json.Marshal(req.Credentials); err == nil {
			credsJSON = string(b)
		}
	}

	if credsJSON != "" {
		if s.encryptionKey == "" {
			return nil, ErrEncryptionKeyMissing
		}
		encryptedCreds, err := crypto.Encrypt(credsJSON, s.encryptionKey)
		if err != nil {
			return nil, fmt.Errorf("failed to encrypt carrier credentials: %w", err)
		}
		ci.CredentialsJSON = nil // Plaintext persistence removed; credentials stored encrypted only
		ci.EncryptedCredentials = &encryptedCreds

		maskedMap := domain.MaskCredentials(credsJSON)
		maskedBytes, _ := json.Marshal(maskedMap)
		maskedStr := string(maskedBytes)
		ci.CredentialMaskJSON = &maskedStr
	}

	// Update capabilities if provided
	if req.Capabilities != nil {
		caps := s.parseCapabilities(req.Capabilities, nil)
		ci.Capabilities = caps
		capsBytes, _ := json.Marshal(caps)
		capsStr := string(capsBytes)
		ci.CapabilitiesJSON = &capsStr
		if b, err := json.Marshal(caps); err == nil {
			s := string(b)
			ci.CapabilitiesJSON = &s
		}
	}

	if req.ConfigOptions != nil {
		if b, err := json.Marshal(req.ConfigOptions); err == nil {
			s := string(b)
			ci.ConfigOptionsJSON = &s
		}
	}

	if req.IsEnabled != nil {
		ci.IsEnabled = *req.IsEnabled
		if !ci.IsEnabled {
			ci.ConnectionStatus = domain.StatusDisabled
		}
	}

	if err := s.repo.UpdateIntegration(ctx, ci); err != nil {
		return nil, err
	}

	_ = s.repo.RecordAuditLog(ctx, orgID, &userID, "CARRIER_UPDATED", ci.ID, map[string]interface{}{
		"carrier_scac":      ci.CarrierSCAC,
		"environment":       string(ci.Environment),
		"connection_method": string(ci.ConnectionMethod),
		"capabilities":      ci.Capabilities,
		"is_active":         ci.IsEnabled,
	})

	_, _ = audit.Record(ctx, auditDomain.CreateAuditLogParams{
		OrgID:        orgID,
		ActorID:      &userID,
		Action:       auditDomain.ActionUpdate,
		Module:       auditDomain.ModuleCarrierIntegrations,
		ResourceType: "CARRIER",
		ResourceID:   fmt.Sprintf("%d", ci.ID),
		ResourceName: ci.CarrierSCAC,
		Description:  fmt.Sprintf("Updated carrier integration configuration for %s", ci.CarrierSCAC),
		Result:       auditDomain.ResultSuccess,
		Metadata: map[string]interface{}{
			"carrier_scac":      ci.CarrierSCAC,
			"environment":       string(ci.Environment),
			"connection_method": string(ci.ConnectionMethod),
			"capabilities":      ci.Capabilities,
			"is_active":         ci.IsEnabled,
		},
	})

	view := s.toView(ci)
	return &view, nil
}

func (s *carrierService) ToggleCarrier(ctx context.Context, orgID int64, userID int64, id int64, enable bool) (*domain.CarrierIntegrationView, error) {
	ci, err := s.repo.GetIntegrationByID(ctx, orgID, id)
	if err != nil {
		if errors.Is(err, repository.ErrNotFound) {
			return nil, ErrIntegrationNotFound
		}
		return nil, err
	}

	ci.IsEnabled = enable
	if !enable {
		ci.ConnectionStatus = domain.StatusDisabled
	} else {
		ci.ConnectionStatus = domain.StatusConnected
	}

	if err := s.repo.UpdateIntegration(ctx, ci); err != nil {
		return nil, err
	}

	action := "CARRIER_ENABLED"
	auditAction := auditDomain.ActionEnable
	desc := fmt.Sprintf("Enabled carrier integration for %s", ci.CarrierSCAC)
	if !enable {
		action = "CARRIER_DISABLED"
		auditAction = auditDomain.ActionDisable
		desc = fmt.Sprintf("Disabled carrier integration for %s", ci.CarrierSCAC)
	}

	_ = s.repo.RecordAuditLog(ctx, orgID, &userID, action, ci.ID, map[string]interface{}{
		"carrier_scac": ci.CarrierSCAC,
		"is_active":    ci.IsEnabled,
	})

	_, _ = audit.Record(ctx, auditDomain.CreateAuditLogParams{
		OrgID:        orgID,
		ActorID:      &userID,
		Action:       auditAction,
		Module:       auditDomain.ModuleCarrierIntegrations,
		ResourceType: "CARRIER",
		ResourceID:   fmt.Sprintf("%d", id),
		ResourceName: ci.CarrierSCAC,
		Description:  desc,
		Result:       auditDomain.ResultSuccess,
	})

	view := s.toView(ci)
	return &view, nil
}

func (s *carrierService) DisconnectCarrier(ctx context.Context, orgID int64, userID int64, id int64) error {
	ci, err := s.repo.GetIntegrationByID(ctx, orgID, id)
	if err != nil {
		if errors.Is(err, repository.ErrNotFound) {
			return ErrIntegrationNotFound
		}
		return err
	}

	if err := s.repo.DeleteIntegration(ctx, orgID, id); err != nil {
		return err
	}

	_ = s.repo.RecordAuditLog(ctx, orgID, &userID, "CARRIER_DISCONNECTED", id, map[string]interface{}{
		"carrier_scac": ci.CarrierSCAC,
		"environment":  string(ci.Environment),
	})

	_, _ = audit.Record(ctx, auditDomain.CreateAuditLogParams{
		OrgID:        orgID,
		ActorID:      &userID,
		Action:       auditDomain.ActionDisconnect,
		Module:       auditDomain.ModuleCarrierIntegrations,
		ResourceType: "CARRIER",
		ResourceID:   fmt.Sprintf("%d", id),
		ResourceName: ci.CarrierSCAC,
		Description:  fmt.Sprintf("Disconnected carrier integration for %s", ci.CarrierSCAC),
		Result:       auditDomain.ResultSuccess,
	})

	return nil
}

func (s *carrierService) TestConnection(ctx context.Context, orgID int64, id int64) (*domain.TestConnectionResult, error) {
	ci, err := s.repo.GetIntegrationByID(ctx, orgID, id)
	if err != nil {
		if errors.Is(err, repository.ErrNotFound) {
			return nil, ErrIntegrationNotFound
		}
		return nil, err
	}

	res, err := s.testIntegrationConnection(ctx, ci)
	if err != nil {
		errMsg := domain.SanitizeError(err)
		_ = s.repo.UpdateStatus(ctx, orgID, id, domain.StatusError, &errMsg)
		return nil, err
	}

	if res.Success {
		_ = s.repo.UpdateStatus(ctx, orgID, id, domain.StatusConnected, nil)
	} else {
		_ = s.repo.UpdateStatus(ctx, orgID, id, domain.StatusError, &res.Message)
	}

	return res, nil
}

func (s *carrierService) TestDirectConnection(ctx context.Context, orgID int64, req domain.TestDirectRequest) (*domain.TestConnectionResult, error) {
	scac := strings.ToUpper(strings.TrimSpace(req.CarrierSCAC))
	if scac == "" {
		return nil, errors.New("carrier SCAC is required")
	}

	env, _ := domain.ParseEnvironment(req.Environment)
	if env == "" {
		env = domain.EnvProduction
	}

	credsJSON := req.CredentialsJSON
	if credsJSON == "" && req.Credentials != nil {
		if b, err := json.Marshal(req.Credentials); err == nil {
			credsJSON = string(b)
		}
	}

	var decryptedCreds domain.DecryptedCredentials
	if credsJSON != "" {
		_ = json.Unmarshal([]byte(credsJSON), &decryptedCreds)
	}

	adapter := s.registry.GetAdapterBySCAC(scac)
	return adapter.TestConnection(ctx, decryptedCreds, env)
}

func (s *carrierService) SyncCarrier(ctx context.Context, orgID int64, id int64) error {
	_, err := s.SyncNow(ctx, orgID, id, domain.SyncNowRequest{Operation: string(domain.SyncOpFullSync)})
	return err
}

func (s *carrierService) SyncNow(ctx context.Context, orgID int64, integrationID int64, req domain.SyncNowRequest) (*domain.IntegrationSyncJobView, error) {
	return s.syncEngine.SyncNow(ctx, orgID, integrationID, req)
}

func (s *carrierService) GetSyncHistory(ctx context.Context, orgID int64, integrationID int64, limit, offset int) ([]domain.IntegrationSyncJobView, int, error) {
	return s.syncEngine.GetSyncHistory(ctx, orgID, integrationID, limit, offset)
}

func (s *carrierService) GetSyncJob(ctx context.Context, orgID int64, jobID int64) (*domain.IntegrationSyncJobView, error) {
	return s.syncEngine.GetSyncJob(ctx, orgID, jobID)
}

func (s *carrierService) GetIntegrationHealth(ctx context.Context, orgID int64, integrationID int64) (*domain.IntegrationHealthDetail, error) {
	return s.syncEngine.GetIntegrationHealth(ctx, orgID, integrationID)
}

func (s *carrierService) ProcessWebhook(ctx context.Context, providerCode string, rawBody []byte, headers map[string]string) (*domain.CarrierWebhookEvent, error) {
	return s.syncEngine.ProcessWebhook(ctx, providerCode, rawBody, headers)
}

func (s *carrierService) GetAdapterForIntegration(ctx context.Context, orgID int64, scac string, env domain.Environment) (adapters.CarrierAdapter, domain.DecryptedCredentials, error) {
	ci, err := s.repo.GetIntegrationBySCAC(ctx, orgID, scac, env)
	if err != nil {
		return nil, domain.DecryptedCredentials{}, ErrIntegrationNotFound
	}

	if !ci.IsEnabled {
		return nil, domain.DecryptedCredentials{}, errors.New("carrier integration is disabled")
	}

	decryptedCreds, err := s.decryptCredentials(ci)
	if err != nil {
		return nil, domain.DecryptedCredentials{}, err
	}

	adapter := s.registry.GetAdapterBySCAC(scac)
	return adapter, decryptedCreds, nil
}

func (s *carrierService) testIntegrationConnection(ctx context.Context, ci *domain.CarrierIntegration) (*domain.TestConnectionResult, error) {
	decryptedCreds, err := s.decryptCredentials(ci)
	if err != nil {
		return &domain.TestConnectionResult{
			Success:   false,
			Message:   "Failed to decrypt credentials: " + domain.SanitizeError(err),
			ErrorCode: "DECRYPTION_ERROR",
		}, nil
	}

	adapter := s.registry.GetAdapterBySCAC(ci.CarrierSCAC)
	return adapter.TestConnection(ctx, decryptedCreds, ci.Environment)
}

func (s *carrierService) decryptCredentials(ci *domain.CarrierIntegration) (domain.DecryptedCredentials, error) {
	if s.encryptionKey == "" {
		return domain.DecryptedCredentials{}, ErrEncryptionKeyMissing
	}

	var rawJSON string

	if ci.EncryptedCredentials != nil && *ci.EncryptedCredentials != "" {
		decrypted, err := crypto.Decrypt(*ci.EncryptedCredentials, s.encryptionKey)
		if err != nil {
			// Ciphertext is present but decryption failed (malformed ciphertext, invalid key, tampered).
			// MUST fail safely with ErrDecryptionFailed. DO NOT fallback to plaintext.
			return domain.DecryptedCredentials{}, ErrDecryptionFailed
		}
		rawJSON = decrypted
	} else if ci.CredentialsJSON != nil && *ci.CredentialsJSON != "" {
		// Migration transition: only unencrypted credentials exist in the record.
		// Encrypt on-the-fly and safely clear plaintext persistence.
		rawJSON = *ci.CredentialsJSON
		if encrypted, encErr := crypto.Encrypt(rawJSON, s.encryptionKey); encErr == nil {
			ci.EncryptedCredentials = &encrypted
			ci.CredentialsJSON = nil
			_ = s.repo.UpdateIntegration(context.Background(), ci)
		}
	} else {
		return domain.DecryptedCredentials{}, errors.New("no credentials configured for this integration")
	}

	var creds domain.DecryptedCredentials
	if rawJSON != "" {
		if err := json.Unmarshal([]byte(rawJSON), &creds); err != nil {
			return domain.DecryptedCredentials{}, fmt.Errorf("failed to parse decrypted credentials: %w", err)
		}
	}
	return creds, nil
}

func (s *carrierService) parseCapabilities(input interface{}, supported []domain.Capability) []domain.Capability {
	if input == nil {
		if len(supported) > 0 {
			return supported
		}
		return []domain.Capability{domain.CapTracking, domain.CapRates, domain.CapBooking, domain.CapDocuments}
	}

	var result []domain.Capability

	switch v := input.(type) {
	case []interface{}:
		for _, item := range v {
			if str, ok := item.(string); ok {
				if capEnum, valid := domain.ParseCapability(str); valid {
					result = append(result, capEnum)
				}
			}
		}
	case []string:
		for _, str := range v {
			if capEnum, valid := domain.ParseCapability(str); valid {
				result = append(result, capEnum)
			}
		}
	case map[string]interface{}:
		for k, val := range v {
			if b, ok := val.(bool); ok && b {
				if capEnum, valid := domain.ParseCapability(k); valid {
					result = append(result, capEnum)
				}
			}
		}
	case map[string]bool:
		for k, b := range v {
			if b {
				if capEnum, valid := domain.ParseCapability(k); valid {
					result = append(result, capEnum)
				}
			}
		}
	}

	if len(result) == 0 {
		result = []domain.Capability{domain.CapTracking}
	}
	return result
}

func (s *carrierService) resolveIntegrationAndAdapter(ctx context.Context, orgID int64, integrationID int64, requiredCap domain.Capability) (*domain.CarrierIntegration, adapters.CarrierAdapter, domain.DecryptedCredentials, error) {
	ci, err := s.repo.GetIntegrationByID(ctx, orgID, integrationID)
	if err != nil {
		if errors.Is(err, repository.ErrNotFound) {
			return nil, nil, domain.DecryptedCredentials{}, ErrIntegrationNotFound
		}
		return nil, nil, domain.DecryptedCredentials{}, err
	}

	if !ci.IsEnabled || ci.ConnectionStatus == domain.StatusDisabled {
		return nil, nil, domain.DecryptedCredentials{}, ErrIntegrationDisabled
	}

	adapter := s.registry.GetAdapterBySCAC(ci.CarrierSCAC)
	if adapter != nil && !adapter.SupportsCapability(requiredCap) {
		return nil, nil, domain.DecryptedCredentials{}, ErrCapabilityNotSupported
	}

	// Capability enforcement
	hasCap := false
	for _, c := range ci.Capabilities {
		if c == requiredCap {
			hasCap = true
			break
		}
	}
	if !hasCap {
		return nil, nil, domain.DecryptedCredentials{}, ErrCapabilityDisabled
	}

	// Decrypt credentials
	creds, err := s.decryptCredentials(ci)
	if err != nil {
		return nil, nil, domain.DecryptedCredentials{}, err
	}

	return ci, adapter, creds, nil
}

func (s *carrierService) GetTracking(ctx context.Context, orgID int64, integrationID int64, req domain.TrackingRequest) (*domain.NormalizedTrackingResult, error) {
	ci, adapter, creds, err := s.resolveIntegrationAndAdapter(ctx, orgID, integrationID, domain.CapTracking)
	if err != nil {
		return nil, err
	}

	return adapter.GetTracking(ctx, creds, ci.Environment, req)
}

func (s *carrierService) GetRates(ctx context.Context, orgID int64, integrationID int64, req domain.RateRequest) ([]domain.NormalizedCarrierRate, error) {
	ci, adapter, creds, err := s.resolveIntegrationAndAdapter(ctx, orgID, integrationID, domain.CapRates)
	if err != nil {
		return nil, err
	}

	return adapter.GetRates(ctx, creds, ci.Environment, req)
}

func (s *carrierService) GetContractRates(ctx context.Context, orgID int64, integrationID int64, req domain.ContractRateRequest) ([]domain.NormalizedCarrierRate, error) {
	ci, adapter, creds, err := s.resolveIntegrationAndAdapter(ctx, orgID, integrationID, domain.CapContractRates)
	if err != nil {
		return nil, err
	}

	return adapter.GetContractRates(ctx, creds, ci.Environment, req)
}

func (s *carrierService) GetSpotRates(ctx context.Context, orgID int64, integrationID int64, req domain.SpotRateRequest) ([]domain.NormalizedCarrierRate, error) {
	ci, adapter, creds, err := s.resolveIntegrationAndAdapter(ctx, orgID, integrationID, domain.CapSpotRates)
	if err != nil {
		return nil, err
	}

	return adapter.GetSpotRates(ctx, creds, ci.Environment, req)
}

func (s *carrierService) CreateBooking(ctx context.Context, orgID int64, integrationID int64, req domain.BookingRequest) (*domain.NormalizedBookingResult, error) {
	ci, adapter, creds, err := s.resolveIntegrationAndAdapter(ctx, orgID, integrationID, domain.CapBooking)
	if err != nil {
		return nil, err
	}

	result, err := adapter.CreateBooking(ctx, creds, ci.Environment, req)
	if err != nil {
		_, _ = audit.Record(ctx, auditDomain.CreateAuditLogParams{
			OrgID:        orgID,
			Action:       auditDomain.ActionCreate,
			Module:       auditDomain.ModuleCarrierIntegrations,
			ResourceType: "CARRIER_BOOKING",
			ResourceID:   fmt.Sprintf("%d", integrationID),
			ResourceName: ci.CarrierSCAC,
			Description:  fmt.Sprintf("Failed carrier booking creation on %s: %s", ci.CarrierSCAC, err.Error()),
			Result:       auditDomain.ResultFailed,
			ErrorMessage: err.Error(),
		})
		return nil, err
	}

	if result != nil {
		_, _ = audit.Record(ctx, auditDomain.CreateAuditLogParams{
			OrgID:        orgID,
			Action:       auditDomain.ActionCreate,
			Module:       auditDomain.ModuleCarrierIntegrations,
			ResourceType: "CARRIER_BOOKING",
			ResourceID:   result.BookingNumber,
			ResourceName: ci.CarrierSCAC,
			Description:  fmt.Sprintf("Created carrier booking %s with %s", result.BookingNumber, ci.CarrierSCAC),
			Result:       auditDomain.ResultSuccess,
			Metadata: map[string]interface{}{
				"booking_number": result.BookingNumber,
				"carrier_scac":   ci.CarrierSCAC,
				"status":         result.Status,
			},
		})
	}

	return result, nil
}

func (s *carrierService) GetBooking(ctx context.Context, orgID int64, integrationID int64, bookingRef string) (*domain.NormalizedBookingResult, error) {
	ci, adapter, creds, err := s.resolveIntegrationAndAdapter(ctx, orgID, integrationID, domain.CapBooking)
	if err != nil {
		return nil, err
	}

	return adapter.GetBooking(ctx, creds, ci.Environment, bookingRef)
}

func (s *carrierService) AmendBooking(ctx context.Context, orgID int64, integrationID int64, req domain.AmendBookingRequest) (*domain.NormalizedAmendmentResult, error) {
	ci, adapter, creds, err := s.resolveIntegrationAndAdapter(ctx, orgID, integrationID, domain.CapBooking)
	if err != nil {
		return nil, err
	}

	result, err := adapter.AmendBooking(ctx, creds, ci.Environment, req)
	if err != nil {
		_, _ = audit.Record(ctx, auditDomain.CreateAuditLogParams{
			OrgID:        orgID,
			Action:       auditDomain.ActionUpdate,
			Module:       auditDomain.ModuleCarrierIntegrations,
			ResourceType: "CARRIER_BOOKING_AMENDMENT",
			ResourceID:   fmt.Sprintf("%d", integrationID),
			ResourceName: ci.CarrierSCAC,
			Description:  fmt.Sprintf("Failed carrier booking amendment on %s for ref %s: %s", ci.CarrierSCAC, req.BookingReference, err.Error()),
			Result:       auditDomain.ResultFailed,
			ErrorMessage: err.Error(),
		})
		return nil, err
	}

	if result != nil {
		_, _ = audit.Record(ctx, auditDomain.CreateAuditLogParams{
			OrgID:        orgID,
			Action:       auditDomain.ActionUpdate,
			Module:       auditDomain.ModuleCarrierIntegrations,
			ResourceType: "CARRIER_BOOKING_AMENDMENT",
			ResourceID:   result.BookingReference,
			ResourceName: ci.CarrierSCAC,
			Description:  fmt.Sprintf("Submitted carrier booking amendment for %s with %s (status: %s)", result.BookingReference, ci.CarrierSCAC, result.AmendmentStatus),
			Result:       auditDomain.ResultSuccess,
			Metadata: map[string]interface{}{
				"booking_reference": result.BookingReference,
				"carrier_scac":      ci.CarrierSCAC,
				"amendment_status":  result.AmendmentStatus,
			},
		})
	}

	return result, nil
}

func (s *carrierService) CancelBooking(ctx context.Context, orgID int64, integrationID int64, req domain.CancelBookingRequestContract) (*domain.NormalizedCancellationResult, error) {
	ci, adapter, creds, err := s.resolveIntegrationAndAdapter(ctx, orgID, integrationID, domain.CapBooking)
	if err != nil {
		return nil, err
	}

	result, err := adapter.CancelBooking(ctx, creds, ci.Environment, req)
	if err != nil {
		_, _ = audit.Record(ctx, auditDomain.CreateAuditLogParams{
			OrgID:        orgID,
			Action:       auditDomain.ActionUpdate,
			Module:       auditDomain.ModuleCarrierIntegrations,
			ResourceType: "CARRIER_BOOKING_CANCELLATION",
			ResourceID:   fmt.Sprintf("%d", integrationID),
			ResourceName: ci.CarrierSCAC,
			Description:  fmt.Sprintf("Failed carrier booking cancellation on %s for ref %s: %s", ci.CarrierSCAC, req.BookingReference, err.Error()),
			Result:       auditDomain.ResultFailed,
			ErrorMessage: err.Error(),
		})
		return nil, err
	}

	if result != nil {
		_, _ = audit.Record(ctx, auditDomain.CreateAuditLogParams{
			OrgID:        orgID,
			Action:       auditDomain.ActionUpdate,
			Module:       auditDomain.ModuleCarrierIntegrations,
			ResourceType: "CARRIER_BOOKING_CANCELLATION",
			ResourceID:   result.BookingReference,
			ResourceName: ci.CarrierSCAC,
			Description:  fmt.Sprintf("Submitted carrier booking cancellation for %s with %s (status: %s)", result.BookingReference, ci.CarrierSCAC, result.CancellationStatus),
			Result:       auditDomain.ResultSuccess,
			Metadata: map[string]interface{}{
				"booking_reference":   result.BookingReference,
				"carrier_scac":        ci.CarrierSCAC,
				"cancellation_status": result.CancellationStatus,
			},
		})
	}

	return result, nil
}

func (s *carrierService) GetDocuments(ctx context.Context, orgID int64, integrationID int64, req domain.DocumentRequest) ([]domain.NormalizedDocumentResult, error) {
	ci, adapter, creds, err := s.resolveIntegrationAndAdapter(ctx, orgID, integrationID, domain.CapDocuments)
	if err != nil {
		return nil, err
	}

	return adapter.GetDocuments(ctx, creds, ci.Environment, req)
}

func (s *carrierService) resolveIntegrationByCarrier(ctx context.Context, orgID int64, carrierCodeOrSCAC string, requiredCap domain.Capability) (*domain.CarrierIntegration, adapters.CarrierAdapter, domain.DecryptedCredentials, error) {
	norm := strings.ToUpper(strings.TrimSpace(carrierCodeOrSCAC))
	if norm == "" {
		return nil, nil, domain.DecryptedCredentials{}, domain.NewIntegrationError("CARRIER", "RESOLVE", domain.ErrCodeInvalidRequest, "carrier code or SCAC is required", http.StatusBadRequest, false, nil)
	}

	scac := norm
	switch norm {
	case "MSC":
		scac = "MSCU"
	case "MAERSK":
		scac = "MAEU"
	case "HAPAG", "HAPAG_LLOYD":
		scac = "HLCU"
	case "CMA", "CMA_CGM":
		scac = "CMDU"
	case "COSCO":
		scac = "COSU"
	case "EVERGREEN":
		scac = "EGLV"
	case "ONE":
		scac = "ONEY"
	default:
		if p, err := s.repo.GetProviderByCode(ctx, norm); err == nil && p != nil && p.SCAC != "" {
			scac = p.SCAC
		}
	}

	ci, err := s.repo.GetIntegrationBySCAC(ctx, orgID, scac, domain.EnvProduction)
	if err != nil || ci == nil {
		ci, err = s.repo.GetIntegrationBySCAC(ctx, orgID, scac, domain.EnvSandbox)
	}
	if err != nil || ci == nil {
		return nil, nil, domain.DecryptedCredentials{}, domain.NewIntegrationError(
			norm,
			"RESOLVE_INTEGRATION",
			domain.ErrCodeNotFound,
			fmt.Sprintf("No active carrier integration found for '%s' (SCAC: %s) in your organization. Please connect this carrier in Settings.", norm, scac),
			http.StatusNotFound,
			false,
			ErrIntegrationNotFound,
		)
	}

	return s.resolveIntegrationAndAdapter(ctx, orgID, ci.ID, requiredCap)
}

func (s *carrierService) GetPointToPointRoutes(ctx context.Context, orgID int64, integrationID int64, req domain.PointToPointRoutesRequest) (*domain.PointToPointRoutesResult, error) {
	ci, adapter, creds, err := s.resolveIntegrationAndAdapter(ctx, orgID, integrationID, domain.CapCommercialSchedules)
	if err != nil {
		return nil, err
	}
	return s.fetchAndPersistP2PRoutes(ctx, orgID, ci, adapter, creds, req)
}

func (s *carrierService) GetPointToPointRoutesByCarrier(ctx context.Context, orgID int64, carrierCodeOrSCAC string, req domain.PointToPointRoutesRequest) (*domain.PointToPointRoutesResult, error) {
	ci, adapter, creds, err := s.resolveIntegrationByCarrier(ctx, orgID, carrierCodeOrSCAC, domain.CapCommercialSchedules)
	if err != nil {
		return nil, err
	}
	return s.fetchAndPersistP2PRoutes(ctx, orgID, ci, adapter, creds, req)
}

// isPlainP2PSearch reports whether a route search is the plain first page for an
// origin and destination, the only kind the saved-routes table can answer.
func isPlainP2PSearch(req domain.PointToPointRoutesRequest) bool {
	return strings.TrimSpace(req.Cursor) == "" &&
		strings.TrimSpace(req.DepartureStartDate) == "" &&
		strings.TrimSpace(req.DepartureEndDate) == "" &&
		strings.TrimSpace(req.ArrivalStartDate) == "" &&
		strings.TrimSpace(req.ArrivalEndDate) == "" &&
		req.MaxTranshipment == nil &&
		strings.TrimSpace(req.ReceiptTypeAtOrigin) == "" &&
		strings.TrimSpace(req.DeliveryTypeAtDestination) == ""
}

func (s *carrierService) fetchAndPersistP2PRoutes(
	ctx context.Context,
	orgID int64,
	ci *domain.CarrierIntegration,
	adapter adapters.CarrierAdapter,
	creds domain.DecryptedCredentials,
	req domain.PointToPointRoutesRequest,
) (*domain.PointToPointRoutesResult, error) {
	carrierCode := s.normalizeCarrier(ci.CarrierSCAC)

	// 1. Check in-memory cache with tenant key
	cacheKey := s.scheduleCache.BuildTenantP2PKey(orgID, carrierCode, req)
	if cacheKey != "" {
		if cached, hit := s.scheduleCache.GetPointToPoint(cacheKey); hit {
			return cached, nil
		}
	}

	// 2. Check persistent database cache. Saved routes are stored per origin and
	// destination only, so they stand in only for a plain first-page search:
	// page 2, dated or filtered searches used to get the saved first page back
	// (and skipped the request checks, such as not mixing departure and arrival dates).
	plainSearch := isPlainP2PSearch(req)
	var existingRec *domain.CarrierPointToPointRouteRecord
	var dbErr error
	if plainSearch {
		existingRec, dbErr = s.repo.GetPointToPointRoutes(ctx, orgID, carrierCode, req.PlaceOfReceipt, req.PlaceOfDelivery)
	}
	if dbErr == nil && existingRec != nil && len(existingRec.Solutions) > 0 {
		isFresh := time.Since(existingRec.FetchedAt) < 12*time.Hour && existingRec.SyncStatus == domain.DataStatusFresh
		if isFresh {
			res := &domain.PointToPointRoutesResult{
				CarrierCode:             carrierCode,
				CarrierSCAC:             ci.CarrierSCAC,
				Solutions:               existingRec.Solutions,
				TotalSolutions:          len(existingRec.Solutions),
				OriginalPlaceOfReceipt:  req.PlaceOfReceipt,
				OriginalPlaceOfDelivery: req.PlaceOfDelivery,
				QueriedAt:               existingRec.FetchedAt,
			}
			if cacheKey != "" {
				s.scheduleCache.SetPointToPoint(cacheKey, res, DefaultP2PCacheTTL)
			}
			return res, nil
		}
	}

	// 3. Call carrier adapter
	res, err := adapter.GetPointToPointRoutes(ctx, creds, ci.Environment, req)
	now := time.Now().UTC()
	if err == nil && res != nil {
		var recReceipt, recDelivery *string
		if req.ReceiptTypeAtOrigin != "" {
			r := req.ReceiptTypeAtOrigin
			recReceipt = &r
		}
		if req.DeliveryTypeAtDestination != "" {
			d := req.DeliveryTypeAtDestination
			recDelivery = &d
		}
		solJSON, _ := json.Marshal(res.Solutions)
		rec := &domain.CarrierPointToPointRouteRecord{
			OrgID:                     orgID,
			CarrierIntegrationID:      &ci.ID,
			CarrierCode:               carrierCode,
			CarrierSCAC:               ci.CarrierSCAC,
			PlaceOfReceipt:            req.PlaceOfReceipt,
			PlaceOfDelivery:           req.PlaceOfDelivery,
			ReceiptTypeAtOrigin:       recReceipt,
			DeliveryTypeAtDestination: recDelivery,
			TotalSolutions:            len(res.Solutions),
			Solutions:                 res.Solutions,
			SolutionsPayload:          string(solJSON),
			SyncStatus:                domain.DataStatusFresh,
			FetchedAt:                 now,
		}
		if plainSearch {
			_ = s.repo.SavePointToPointRoutes(ctx, rec)
		}

		meta := &domain.CarrierScheduleSyncMetadata{
			OrgID:                orgID,
			CarrierIntegrationID: &ci.ID,
			CarrierCode:          carrierCode,
			ScheduleType:         domain.ScheduleTypePointToPoint,
			Status:               domain.DataStatusFresh,
			RecordCount:          len(res.Solutions),
			LastSyncedAt:         &now,
		}
		_ = s.repo.UpdateScheduleSyncMetadata(ctx, meta)

		if cacheKey != "" {
			s.scheduleCache.SetPointToPoint(cacheKey, res, DefaultP2PCacheTTL)
		}
		return res, nil
	}

	// 4. Handle provider error: preserve previously successful data if available
	if existingRec != nil && len(existingRec.Solutions) > 0 {
		errMsg := err.Error()
		existingRec.SyncStatus = domain.DataStatusStale
		existingRec.LastError = &errMsg
		_ = s.repo.SavePointToPointRoutes(ctx, existingRec)

		meta := &domain.CarrierScheduleSyncMetadata{
			OrgID:                orgID,
			CarrierIntegrationID: &ci.ID,
			CarrierCode:          carrierCode,
			ScheduleType:         domain.ScheduleTypePointToPoint,
			Status:               domain.DataStatusFailed,
			RecordCount:          existingRec.TotalSolutions,
			LastError:            &errMsg,
			LastSyncedAt:         &now,
		}
		_ = s.repo.UpdateScheduleSyncMetadata(ctx, meta)

		return &domain.PointToPointRoutesResult{
			CarrierCode:             carrierCode,
			CarrierSCAC:             ci.CarrierSCAC,
			Solutions:               existingRec.Solutions,
			TotalSolutions:          len(existingRec.Solutions),
			OriginalPlaceOfReceipt:  req.PlaceOfReceipt,
			OriginalPlaceOfDelivery: req.PlaceOfDelivery,
			QueriedAt:               existingRec.FetchedAt,
		}, nil
	} else if err != nil {
		errMsg := err.Error()
		meta := &domain.CarrierScheduleSyncMetadata{
			OrgID:                orgID,
			CarrierIntegrationID: &ci.ID,
			CarrierCode:          carrierCode,
			ScheduleType:         domain.ScheduleTypePointToPoint,
			Status:               domain.DataStatusFailed,
			RecordCount:          0,
			LastError:            &errMsg,
			LastSyncedAt:         &now,
		}
		_ = s.repo.UpdateScheduleSyncMetadata(ctx, meta)
	}

	return nil, err
}

func (s *carrierService) GetVesselSchedules(ctx context.Context, orgID int64, integrationID int64, req domain.VesselSchedulesRequest) (*domain.VesselSchedulesResult, error) {
	ci, adapter, creds, err := s.resolveIntegrationAndAdapter(ctx, orgID, integrationID, domain.CapCommercialSchedules)
	if err != nil {
		return nil, err
	}
	return s.fetchAndPersistVesselSchedules(ctx, orgID, ci, adapter, creds, req)
}

func (s *carrierService) GetVesselSchedulesByCarrier(ctx context.Context, orgID int64, carrierCodeOrSCAC string, req domain.VesselSchedulesRequest) (*domain.VesselSchedulesResult, error) {
	ci, adapter, creds, err := s.resolveIntegrationByCarrier(ctx, orgID, carrierCodeOrSCAC, domain.CapCommercialSchedules)
	if err != nil {
		return nil, err
	}
	return s.fetchAndPersistVesselSchedules(ctx, orgID, ci, adapter, creds, req)
}

func (s *carrierService) fetchAndPersistVesselSchedules(
	ctx context.Context,
	orgID int64,
	ci *domain.CarrierIntegration,
	adapter adapters.CarrierAdapter,
	creds domain.DecryptedCredentials,
	req domain.VesselSchedulesRequest,
) (*domain.VesselSchedulesResult, error) {
	carrierCode := s.normalizeCarrier(ci.CarrierSCAC)
	queryKey := domain.ComputeVesselQueryKey(req)

	cacheKey := s.scheduleCache.BuildTenantVesselKey(orgID, carrierCode, req)
	if cacheKey != "" {
		if cached, hit := s.scheduleCache.GetVesselSchedules(cacheKey); hit {
			return cached, nil
		}
	}

	existingRec, dbErr := s.repo.GetVesselSchedules(ctx, orgID, carrierCode, queryKey)
	if dbErr == nil && existingRec != nil && len(existingRec.Schedules) > 0 {
		isFresh := time.Since(existingRec.FetchedAt) < 24*time.Hour && existingRec.SyncStatus == domain.DataStatusFresh
		if isFresh {
			res := &domain.VesselSchedulesResult{
				CarrierCode:    carrierCode,
				CarrierSCAC:    ci.CarrierSCAC,
				Schedules:      existingRec.Schedules,
				TotalSchedules: len(existingRec.Schedules),
				QueriedAt:      existingRec.FetchedAt,
			}
			if cacheKey != "" {
				s.scheduleCache.SetVesselSchedules(cacheKey, res, DefaultVesselCacheTTL)
			}
			return res, nil
		}
	}

	res, err := adapter.GetVesselSchedules(ctx, creds, ci.Environment, req)
	now := time.Now().UTC()
	if err == nil && res != nil {
		schedJSON, _ := json.Marshal(res.Schedules)
		var imoPtr, namePtr, svcPtr *string
		if req.VesselIMONumber != "" {
			imo := req.VesselIMONumber
			imoPtr = &imo
		}
		if req.VesselName != "" {
			name := req.VesselName
			namePtr = &name
		}
		if req.CarrierServiceCode != "" {
			svc := req.CarrierServiceCode
			svcPtr = &svc
		}
		rec := &domain.CarrierVesselScheduleRecord{
			OrgID:                orgID,
			CarrierIntegrationID: &ci.ID,
			CarrierCode:          carrierCode,
			CarrierSCAC:          ci.CarrierSCAC,
			SearchQueryKey:       queryKey,
			VesselIMONumber:      imoPtr,
			VesselName:           namePtr,
			CarrierServiceCode:   svcPtr,
			TotalSchedules:       len(res.Schedules),
			Schedules:            res.Schedules,
			SchedulesPayload:     string(schedJSON),
			SyncStatus:           domain.DataStatusFresh,
			FetchedAt:            now,
		}
		_ = s.repo.SaveVesselSchedules(ctx, rec)

		meta := &domain.CarrierScheduleSyncMetadata{
			OrgID:                orgID,
			CarrierIntegrationID: &ci.ID,
			CarrierCode:          carrierCode,
			ScheduleType:         domain.ScheduleTypeVesselSched,
			Status:               domain.DataStatusFresh,
			RecordCount:          len(res.Schedules),
			LastSyncedAt:         &now,
		}
		_ = s.repo.UpdateScheduleSyncMetadata(ctx, meta)

		if cacheKey != "" {
			s.scheduleCache.SetVesselSchedules(cacheKey, res, DefaultVesselCacheTTL)
		}
		return res, nil
	}

	if existingRec != nil && len(existingRec.Schedules) > 0 {
		errMsg := err.Error()
		existingRec.SyncStatus = domain.DataStatusStale
		existingRec.LastError = &errMsg
		_ = s.repo.SaveVesselSchedules(ctx, existingRec)

		meta := &domain.CarrierScheduleSyncMetadata{
			OrgID:                orgID,
			CarrierIntegrationID: &ci.ID,
			CarrierCode:          carrierCode,
			ScheduleType:         domain.ScheduleTypeVesselSched,
			Status:               domain.DataStatusFailed,
			RecordCount:          existingRec.TotalSchedules,
			LastError:            &errMsg,
			LastSyncedAt:         &now,
		}
		_ = s.repo.UpdateScheduleSyncMetadata(ctx, meta)

		return &domain.VesselSchedulesResult{
			CarrierCode:    carrierCode,
			CarrierSCAC:    ci.CarrierSCAC,
			Schedules:      existingRec.Schedules,
			TotalSchedules: len(existingRec.Schedules),
			QueriedAt:      existingRec.FetchedAt,
		}, nil
	} else if err != nil {
		errMsg := err.Error()
		meta := &domain.CarrierScheduleSyncMetadata{
			OrgID:                orgID,
			CarrierIntegrationID: &ci.ID,
			CarrierCode:          carrierCode,
			ScheduleType:         domain.ScheduleTypeVesselSched,
			Status:               domain.DataStatusFailed,
			RecordCount:          0,
			LastError:            &errMsg,
			LastSyncedAt:         &now,
		}
		_ = s.repo.UpdateScheduleSyncMetadata(ctx, meta)
	}

	return nil, err
}

func (s *carrierService) GetPortSchedules(ctx context.Context, orgID int64, integrationID int64, req domain.PortSchedulesRequest) (*domain.PortSchedulesResult, error) {
	ci, adapter, creds, err := s.resolveIntegrationAndAdapter(ctx, orgID, integrationID, domain.CapCommercialSchedules)
	if err != nil {
		return nil, err
	}
	return s.fetchAndPersistPortSchedules(ctx, orgID, ci, adapter, creds, req)
}

func (s *carrierService) GetPortSchedulesByCarrier(ctx context.Context, orgID int64, carrierCodeOrSCAC string, req domain.PortSchedulesRequest) (*domain.PortSchedulesResult, error) {
	ci, adapter, creds, err := s.resolveIntegrationByCarrier(ctx, orgID, carrierCodeOrSCAC, domain.CapCommercialSchedules)
	if err != nil {
		return nil, err
	}
	return s.fetchAndPersistPortSchedules(ctx, orgID, ci, adapter, creds, req)
}

func (s *carrierService) fetchAndPersistPortSchedules(
	ctx context.Context,
	orgID int64,
	ci *domain.CarrierIntegration,
	adapter adapters.CarrierAdapter,
	creds domain.DecryptedCredentials,
	req domain.PortSchedulesRequest,
) (*domain.PortSchedulesResult, error) {
	carrierCode := s.normalizeCarrier(ci.CarrierSCAC)
	scheduleDate := strings.TrimSpace(req.Date)
	if scheduleDate == "" {
		scheduleDate = time.Now().Format("2006-01-02")
	}

	cacheKey := s.scheduleCache.BuildTenantPortKey(orgID, carrierCode, req)
	if cacheKey != "" {
		if cached, hit := s.scheduleCache.GetPortSchedules(cacheKey); hit {
			return cached, nil
		}
	}

	existingRec, dbErr := s.repo.GetPortSchedules(ctx, orgID, carrierCode, req.UNLocationCode, scheduleDate)
	if dbErr == nil && existingRec != nil && len(existingRec.Schedules) > 0 {
		isFresh := time.Since(existingRec.FetchedAt) < 6*time.Hour && existingRec.SyncStatus == domain.DataStatusFresh
		if isFresh {
			res := &domain.PortSchedulesResult{
				CarrierCode:        carrierCode,
				CarrierSCAC:        ci.CarrierSCAC,
				UNLocationCode:     req.UNLocationCode,
				Date:               scheduleDate,
				Schedules:          existingRec.Schedules,
				TotalPortSchedules: len(existingRec.Schedules),
				QueriedAt:          existingRec.FetchedAt,
			}
			if cacheKey != "" {
				s.scheduleCache.SetPortSchedules(cacheKey, res, DefaultPortCacheTTL)
			}
			return res, nil
		}
	}

	res, err := adapter.GetPortSchedules(ctx, creds, ci.Environment, req)
	now := time.Now().UTC()
	if err == nil && res != nil {
		schedJSON, _ := json.Marshal(res.Schedules)
		rec := &domain.CarrierPortScheduleRecord{
			OrgID:                orgID,
			CarrierIntegrationID: &ci.ID,
			CarrierCode:          carrierCode,
			CarrierSCAC:          ci.CarrierSCAC,
			UNLocationCode:       req.UNLocationCode,
			ScheduleDate:         scheduleDate,
			TotalPortSchedules:   len(res.Schedules),
			Schedules:            res.Schedules,
			SchedulesPayload:     string(schedJSON),
			SyncStatus:           domain.DataStatusFresh,
			FetchedAt:            now,
		}
		_ = s.repo.SavePortSchedules(ctx, rec)

		meta := &domain.CarrierScheduleSyncMetadata{
			OrgID:                orgID,
			CarrierIntegrationID: &ci.ID,
			CarrierCode:          carrierCode,
			ScheduleType:         domain.ScheduleTypePortSchedules,
			Status:               domain.DataStatusFresh,
			RecordCount:          len(res.Schedules),
			LastSyncedAt:         &now,
		}
		_ = s.repo.UpdateScheduleSyncMetadata(ctx, meta)

		if cacheKey != "" {
			s.scheduleCache.SetPortSchedules(cacheKey, res, DefaultPortCacheTTL)
		}
		return res, nil
	}

	if existingRec != nil && len(existingRec.Schedules) > 0 {
		errMsg := err.Error()
		existingRec.SyncStatus = domain.DataStatusStale
		existingRec.LastError = &errMsg
		_ = s.repo.SavePortSchedules(ctx, existingRec)

		meta := &domain.CarrierScheduleSyncMetadata{
			OrgID:                orgID,
			CarrierIntegrationID: &ci.ID,
			CarrierCode:          carrierCode,
			ScheduleType:         domain.ScheduleTypePortSchedules,
			Status:               domain.DataStatusFailed,
			RecordCount:          existingRec.TotalPortSchedules,
			LastError:            &errMsg,
			LastSyncedAt:         &now,
		}
		_ = s.repo.UpdateScheduleSyncMetadata(ctx, meta)

		return &domain.PortSchedulesResult{
			CarrierCode:        carrierCode,
			CarrierSCAC:        ci.CarrierSCAC,
			UNLocationCode:     req.UNLocationCode,
			Date:               scheduleDate,
			Schedules:          existingRec.Schedules,
			TotalPortSchedules: len(existingRec.Schedules),
			QueriedAt:          existingRec.FetchedAt,
		}, nil
	} else if err != nil {
		errMsg := err.Error()
		meta := &domain.CarrierScheduleSyncMetadata{
			OrgID:                orgID,
			CarrierIntegrationID: &ci.ID,
			CarrierCode:          carrierCode,
			ScheduleType:         domain.ScheduleTypePortSchedules,
			Status:               domain.DataStatusFailed,
			RecordCount:          0,
			LastError:            &errMsg,
			LastSyncedAt:         &now,
		}
		_ = s.repo.UpdateScheduleSyncMetadata(ctx, meta)
	}

	return nil, err
}

func (s *carrierService) ListPersistedPointToPointRoutes(ctx context.Context, orgID int64, carrierCode string, limit, offset int) ([]domain.CarrierPointToPointRouteRecord, int, error) {
	carrierCode = s.normalizeCarrier(carrierCode)
	return s.repo.ListPointToPointRoutes(ctx, orgID, carrierCode, limit, offset)
}

func (s *carrierService) ListPersistedPortSchedules(ctx context.Context, orgID int64, carrierCode string, limit, offset int) ([]domain.CarrierPortScheduleRecord, int, error) {
	carrierCode = s.normalizeCarrier(carrierCode)
	return s.repo.ListPortSchedules(ctx, orgID, carrierCode, limit, offset)
}

func (s *carrierService) ListPersistedVesselSchedules(ctx context.Context, orgID int64, carrierCode string, limit, offset int) ([]domain.CarrierVesselScheduleRecord, int, error) {
	carrierCode = s.normalizeCarrier(carrierCode)
	return s.repo.ListVesselSchedules(ctx, orgID, carrierCode, limit, offset)
}

func (s *carrierService) GetScheduleSyncMetadata(ctx context.Context, orgID int64, carrierCode string, scheduleType string) (*domain.CarrierScheduleSyncMetadata, error) {
	carrierCode = s.normalizeCarrier(carrierCode)
	return s.repo.GetScheduleSyncMetadata(ctx, orgID, carrierCode, scheduleType)
}

func (s *carrierService) ListScheduleSyncMetadata(ctx context.Context, orgID int64, carrierCode string) ([]domain.CarrierScheduleSyncMetadata, error) {
	carrierCode = s.normalizeCarrier(carrierCode)
	return s.repo.ListScheduleSyncMetadata(ctx, orgID, carrierCode)
}

func (s *carrierService) SyncCommercialSchedules(ctx context.Context, orgID int64, integrationID int64, scheduleType string, options map[string]interface{}) (*domain.CarrierScheduleSyncMetadata, error) {
	ci, adapter, creds, err := s.resolveIntegrationAndAdapter(ctx, orgID, integrationID, domain.CapCommercialSchedules)
	if err != nil {
		return nil, err
	}
	carrierCode := s.normalizeCarrier(ci.CarrierSCAC)
	schedType := strings.ToUpper(strings.TrimSpace(scheduleType))
	if schedType == "" || schedType == "ALL" {
		schedType = "ALL"
	}

	// 1. Concurrency Check: Ensure no active sync is running for this scope
	currentMeta, _ := s.repo.GetScheduleSyncMetadata(ctx, orgID, carrierCode, schedType)
	if currentMeta != nil && currentMeta.Status == domain.DataStatusSyncing && currentMeta.LastSyncedAt != nil && time.Since(*currentMeta.LastSyncedAt) < 5*time.Minute {
		return nil, ErrSyncInProgress
	}

	// 2. Mark SYNCING in metadata
	now := time.Now().UTC()
	startMeta := &domain.CarrierScheduleSyncMetadata{
		OrgID:                orgID,
		CarrierIntegrationID: &ci.ID,
		CarrierCode:          carrierCode,
		ScheduleType:         schedType,
		Status:               domain.DataStatusSyncing,
		LastSyncedAt:         &now,
	}
	_ = s.repo.UpdateScheduleSyncMetadata(ctx, startMeta)

	totalRecords := 0
	var syncErrors []string

	// Sync Point to Point
	if schedType == "ALL" || schedType == domain.ScheduleTypePointToPoint || schedType == "ROUTES" || schedType == "P2P" {
		routes, _, _ := s.repo.ListPointToPointRoutes(ctx, orgID, carrierCode, 10, 0)
		if len(routes) == 0 {
			origin := "DEFBG"
			dest := "BEANR"
			if options != nil {
				if o, ok := options["place_of_receipt"].(string); ok && o != "" {
					origin = o
				}
				if d, ok := options["place_of_delivery"].(string); ok && d != "" {
					dest = d
				}
			}
			routes = append(routes, domain.CarrierPointToPointRouteRecord{PlaceOfReceipt: origin, PlaceOfDelivery: dest})
		}
		for _, r := range routes {
			res, pErr := adapter.GetPointToPointRoutes(ctx, creds, ci.Environment, domain.PointToPointRoutesRequest{
				PlaceOfReceipt:  r.PlaceOfReceipt,
				PlaceOfDelivery: r.PlaceOfDelivery,
			})
			if pErr != nil {
				syncErrors = append(syncErrors, fmt.Sprintf("P2P %s->%s: %v", r.PlaceOfReceipt, r.PlaceOfDelivery, pErr))
			} else if res != nil {
				totalRecords += len(res.Solutions)
				solJSON, _ := json.Marshal(res.Solutions)
				rec := &domain.CarrierPointToPointRouteRecord{
					OrgID:                orgID,
					CarrierIntegrationID: &ci.ID,
					CarrierCode:          carrierCode,
					CarrierSCAC:          ci.CarrierSCAC,
					PlaceOfReceipt:       r.PlaceOfReceipt,
					PlaceOfDelivery:      r.PlaceOfDelivery,
					TotalSolutions:       len(res.Solutions),
					Solutions:            res.Solutions,
					SolutionsPayload:     string(solJSON),
					SyncStatus:           domain.DataStatusFresh,
					FetchedAt:            time.Now().UTC(),
				}
				_ = s.repo.SavePointToPointRoutes(ctx, rec)
			}
		}
	}

	// Sync Ports
	if schedType == "ALL" || schedType == domain.ScheduleTypePortSchedules || schedType == "PORTS" || schedType == "PORT" {
		ports, _, _ := s.repo.ListPortSchedules(ctx, orgID, carrierCode, 10, 0)
		if len(ports) == 0 {
			portCode := "NLRTM"
			if options != nil {
				if p, ok := options["un_location_code"].(string); ok && p != "" {
					portCode = p
				}
			}
			ports = append(ports, domain.CarrierPortScheduleRecord{
				UNLocationCode: portCode,
				ScheduleDate:   time.Now().Format("2006-01-02"),
			})
		}
		for _, p := range ports {
			res, pErr := adapter.GetPortSchedules(ctx, creds, ci.Environment, domain.PortSchedulesRequest{
				UNLocationCode: p.UNLocationCode,
				Date:           p.ScheduleDate,
			})
			if pErr != nil {
				syncErrors = append(syncErrors, fmt.Sprintf("Port %s: %v", p.UNLocationCode, pErr))
			} else if res != nil {
				totalRecords += len(res.Schedules)
				schedJSON, _ := json.Marshal(res.Schedules)
				rec := &domain.CarrierPortScheduleRecord{
					OrgID:                orgID,
					CarrierIntegrationID: &ci.ID,
					CarrierCode:          carrierCode,
					CarrierSCAC:          ci.CarrierSCAC,
					UNLocationCode:       p.UNLocationCode,
					ScheduleDate:         p.ScheduleDate,
					TotalPortSchedules:   len(res.Schedules),
					Schedules:            res.Schedules,
					SchedulesPayload:     string(schedJSON),
					SyncStatus:           domain.DataStatusFresh,
					FetchedAt:            time.Now().UTC(),
				}
				_ = s.repo.SavePortSchedules(ctx, rec)
			}
		}
	}

	// Sync Vessels
	if schedType == "ALL" || schedType == domain.ScheduleTypeVesselSched || schedType == "VESSELS" || schedType == "VESSEL" {
		vessels, _, _ := s.repo.ListVesselSchedules(ctx, orgID, carrierCode, 10, 0)
		if len(vessels) == 0 {
			imo := "9792682"
			if options != nil {
				if v, ok := options["vessel_imo_number"].(string); ok && v != "" {
					imo = v
				}
			}
			vessels = append(vessels, domain.CarrierVesselScheduleRecord{
				VesselIMONumber: &imo,
				SearchQueryKey:  "imo:" + imo,
			})
		}
		for _, v := range vessels {
			imo := ""
			if v.VesselIMONumber != nil {
				imo = *v.VesselIMONumber
			}
			name := ""
			if v.VesselName != nil {
				name = *v.VesselName
			}
			res, vErr := adapter.GetVesselSchedules(ctx, creds, ci.Environment, domain.VesselSchedulesRequest{
				VesselIMONumber: imo,
				VesselName:      name,
			})
			if vErr != nil {
				syncErrors = append(syncErrors, fmt.Sprintf("Vessel %s: %v", imo, vErr))
			} else if res != nil {
				totalRecords += len(res.Schedules)
				schedJSON, _ := json.Marshal(res.Schedules)
				rec := &domain.CarrierVesselScheduleRecord{
					OrgID:                orgID,
					CarrierIntegrationID: &ci.ID,
					CarrierCode:          carrierCode,
					CarrierSCAC:          ci.CarrierSCAC,
					SearchQueryKey:       v.SearchQueryKey,
					VesselIMONumber:      v.VesselIMONumber,
					VesselName:           v.VesselName,
					TotalSchedules:       len(res.Schedules),
					Schedules:            res.Schedules,
					SchedulesPayload:     string(schedJSON),
					SyncStatus:           domain.DataStatusFresh,
					FetchedAt:            time.Now().UTC(),
				}
				_ = s.repo.SaveVesselSchedules(ctx, rec)
			}
		}
	}

	completedAt := time.Now().UTC()
	if len(syncErrors) > 0 && totalRecords == 0 {
		errMsg := strings.Join(syncErrors, "; ")
		meta := &domain.CarrierScheduleSyncMetadata{
			OrgID:                orgID,
			CarrierIntegrationID: &ci.ID,
			CarrierCode:          carrierCode,
			ScheduleType:         schedType,
			Status:               domain.DataStatusFailed,
			RecordCount:          0,
			LastError:            &errMsg,
			LastSyncedAt:         &completedAt,
		}
		_ = s.repo.UpdateScheduleSyncMetadata(ctx, meta)
		return meta, fmt.Errorf("commercial schedules sync failed: %s", errMsg)
	}

	meta := &domain.CarrierScheduleSyncMetadata{
		OrgID:                orgID,
		CarrierIntegrationID: &ci.ID,
		CarrierCode:          carrierCode,
		ScheduleType:         schedType,
		Status:               domain.DataStatusFresh,
		RecordCount:          totalRecords,
		LastSyncedAt:         &completedAt,
	}
	_ = s.repo.UpdateScheduleSyncMetadata(ctx, meta)
	return meta, nil
}

func (s *carrierService) GetOperationalVesselSchedules(ctx context.Context, orgID int64, integrationID int64, req domain.OperationalVesselSchedulesRequest) (*domain.OperationalVesselSchedulesResult, error) {
	ci, adapter, creds, err := s.resolveIntegrationAndAdapter(ctx, orgID, integrationID, domain.CapOperationalVesselSchedules)
	if err != nil {
		return nil, err
	}

	cacheKey := s.scheduleCache.BuildOperationalVesselKey(ci.CarrierSCAC, req)
	if cacheKey != "" {
		if cached, hit := s.scheduleCache.GetOperationalVesselSchedules(cacheKey); hit {
			return cached, nil
		}
	}

	res, err := adapter.GetOperationalVesselSchedules(ctx, creds, ci.Environment, req)
	if err == nil && res != nil && len(res.Schedules) > 0 && cacheKey != "" {
		s.scheduleCache.SetOperationalVesselSchedules(cacheKey, res, DefaultOperationalVesselCacheTTL)
	}
	return res, err
}

func (s *carrierService) GetOperationalVesselSchedulesByCarrier(ctx context.Context, orgID int64, carrierCodeOrSCAC string, req domain.OperationalVesselSchedulesRequest) (*domain.OperationalVesselSchedulesResult, error) {
	ci, adapter, creds, err := s.resolveIntegrationByCarrier(ctx, orgID, carrierCodeOrSCAC, domain.CapOperationalVesselSchedules)
	if err != nil {
		return nil, err
	}

	cacheKey := s.scheduleCache.BuildOperationalVesselKey(ci.CarrierSCAC, req)
	if cacheKey != "" {
		if cached, hit := s.scheduleCache.GetOperationalVesselSchedules(cacheKey); hit {
			return cached, nil
		}
	}

	res, err := adapter.GetOperationalVesselSchedules(ctx, creds, ci.Environment, req)
	if err == nil && res != nil && len(res.Schedules) > 0 && cacheKey != "" {
		s.scheduleCache.SetOperationalVesselSchedules(cacheKey, res, DefaultOperationalVesselCacheTTL)
	}
	return res, err
}

// ----------------------------------------------------------------------
// Just-in-Time (JIT) Port Call Operations (Task 3)
// ----------------------------------------------------------------------

func (s *carrierService) GetJitEvents(ctx context.Context, orgID int64, integrationID int64, req domain.JitEventsRequest) (*domain.JitEventsResult, error) {
	ci, adapter, creds, err := s.resolveIntegrationAndAdapter(ctx, orgID, integrationID, domain.CapJustInTime)
	if err != nil {
		return nil, err
	}

	cacheKey := s.scheduleCache.BuildJitEventsKey(ci.CarrierSCAC, req)
	if cacheKey != "" {
		if cached, hit := s.scheduleCache.GetJitEvents(cacheKey); hit {
			return cached, nil
		}
	}

	res, err := adapter.GetJitEvents(ctx, creds, ci.Environment, req)
	if err == nil && res != nil && len(res.BerthEvents) > 0 && cacheKey != "" {
		s.scheduleCache.SetJitEvents(cacheKey, res, DefaultJitEventsCacheTTL)
	}
	return res, err
}

func (s *carrierService) GetJitEventsByCarrier(ctx context.Context, orgID int64, carrierCodeOrSCAC string, req domain.JitEventsRequest) (*domain.JitEventsResult, error) {
	ci, adapter, creds, err := s.resolveIntegrationByCarrier(ctx, orgID, carrierCodeOrSCAC, domain.CapJustInTime)
	if err != nil {
		return nil, err
	}

	cacheKey := s.scheduleCache.BuildJitEventsKey(ci.CarrierSCAC, req)
	if cacheKey != "" {
		if cached, hit := s.scheduleCache.GetJitEvents(cacheKey); hit {
			return cached, nil
		}
	}

	res, err := adapter.GetJitEvents(ctx, creds, ci.Environment, req)
	if err == nil && res != nil && len(res.BerthEvents) > 0 && cacheKey != "" {
		s.scheduleCache.SetJitEvents(cacheKey, res, DefaultJitEventsCacheTTL)
	}
	return res, err
}

func (s *carrierService) GetLatestJitEventsByPort(ctx context.Context, orgID int64, integrationID int64, req domain.LatestJitEventsRequest) (*domain.JitEventsResult, error) {
	ci, adapter, creds, err := s.resolveIntegrationAndAdapter(ctx, orgID, integrationID, domain.CapJustInTime)
	if err != nil {
		return nil, err
	}

	cacheKey := s.scheduleCache.BuildLatestJitEventsKey(ci.CarrierSCAC, req)
	if cacheKey != "" {
		if cached, hit := s.scheduleCache.GetJitEvents(cacheKey); hit {
			return cached, nil
		}
	}

	res, err := adapter.GetLatestJitEventsByPort(ctx, creds, ci.Environment, req)
	if err == nil && res != nil && len(res.BerthEvents) > 0 && cacheKey != "" {
		s.scheduleCache.SetJitEvents(cacheKey, res, DefaultJitEventsCacheTTL)
	}
	return res, err
}

func (s *carrierService) GetLatestJitEventsByPortByCarrier(ctx context.Context, orgID int64, carrierCodeOrSCAC string, req domain.LatestJitEventsRequest) (*domain.JitEventsResult, error) {
	ci, adapter, creds, err := s.resolveIntegrationByCarrier(ctx, orgID, carrierCodeOrSCAC, domain.CapJustInTime)
	if err != nil {
		return nil, err
	}

	cacheKey := s.scheduleCache.BuildLatestJitEventsKey(ci.CarrierSCAC, req)
	if cacheKey != "" {
		if cached, hit := s.scheduleCache.GetJitEvents(cacheKey); hit {
			return cached, nil
		}
	}

	res, err := adapter.GetLatestJitEventsByPort(ctx, creds, ci.Environment, req)
	if err == nil && res != nil && len(res.BerthEvents) > 0 && cacheKey != "" {
		s.scheduleCache.SetJitEvents(cacheKey, res, DefaultJitEventsCacheTTL)
	}
	return res, err
}

func (s *carrierService) SubmitJitTimestamp(ctx context.Context, orgID int64, userID int64, integrationID int64, req domain.SubmitJitTimestampRequest) (*domain.SubmitJitTimestampResult, error) {
	ci, adapter, creds, err := s.resolveIntegrationAndAdapter(ctx, orgID, integrationID, domain.CapJustInTime)
	if err != nil {
		return nil, err
	}
	return s.executeTimestampSubmission(ctx, orgID, userID, &ci.ID, adapter.ProviderCode(), ci.CarrierSCAC, ci.Environment, adapter, creds, req)
}

func (s *carrierService) SubmitJitTimestampByCarrier(ctx context.Context, orgID int64, userID int64, carrierCodeOrSCAC string, req domain.SubmitJitTimestampRequest) (*domain.SubmitJitTimestampResult, error) {
	ci, adapter, creds, err := s.resolveIntegrationByCarrier(ctx, orgID, carrierCodeOrSCAC, domain.CapJustInTime)
	if err != nil {
		return nil, err
	}
	return s.executeTimestampSubmission(ctx, orgID, userID, &ci.ID, adapter.ProviderCode(), ci.CarrierSCAC, ci.Environment, adapter, creds, req)
}

func (s *carrierService) executeTimestampSubmission(ctx context.Context, orgID int64, userID int64, integrationID *int64, carrierCode, carrierSCAC string, env domain.Environment, adapter adapters.CarrierAdapter, creds domain.DecryptedCredentials, req domain.SubmitJitTimestampRequest) (*domain.SubmitJitTimestampResult, error) {
	fingerprint := domain.CalculateJitFingerprint(orgID, carrierCode, req)

	// Local Duplicate Protection: Check if identical submission occurred within 10-minute window
	if s.repo != nil {
		tenMinsAgo := time.Now().Add(-10 * time.Minute)
		existing, err := s.repo.GetJitSubmissionByFingerprint(ctx, orgID, fingerprint, tenMinsAgo)
		if err == nil && existing != nil {
			if existing.Status == "SUBMITTED" || existing.Status == "AMBIGUOUS_TIMEOUT" || existing.Status == "SUBMITTING" {
				return nil, domain.NewIntegrationError(
					carrierCode,
					"SUBMIT_JIT_TIMESTAMP",
					"DUPLICATE_SUBMISSION",
					fmt.Sprintf("A matching operational timestamp for vessel %s at %s was already submitted recently (within 10 minutes). Submission ID: %d, Status: %s.",
						req.VesselIMONumber, req.UNLocationCode, existing.ID, existing.Status),
					http.StatusConflict,
					false,
					fmt.Errorf("duplicate operational timestamp submission blocked"),
				)
			}
		}
	}

	payloadBytes, _ := json.Marshal(req)
	var vesselName *string
	if req.Vessel != nil && req.Vessel.VesselName != nil {
		vesselName = req.Vessel.VesselName
	}
	var voyage *string
	if req.CarrierVoyageNumber != "" {
		v := req.CarrierVoyageNumber
		voyage = &v
	} else if req.CarrierExportVoyageNumber != "" {
		v := req.CarrierExportVoyageNumber
		voyage = &v
	}

	submissionRec := &domain.JitTimestampSubmissionRecord{
		OrgID:                   orgID,
		UserID:                  userID,
		CarrierIntegrationID:    integrationID,
		CarrierCode:             carrierCode,
		CarrierSCAC:             carrierSCAC,
		VesselIMONumber:         req.VesselIMONumber,
		VesselName:              vesselName,
		UNLocationCode:          req.UNLocationCode,
		FacilityTypeCode:        serviceStringPtr(req.FacilityTypeCode),
		OperationsEventTypeCode: serviceStringPtr(req.OperationsEventTypeCode),
		EventClassifierCode:     serviceStringPtr(req.EventClassifierCode),
		EventDateTime:           req.EventDateTime,
		CarrierVoyageNumber:     voyage,
		IdempotencyFingerprint:  fingerprint,
		Status:                  "SUBMITTING",
		PayloadJSON:             string(payloadBytes),
	}

	if s.repo != nil {
		_ = s.repo.CreateJitSubmission(ctx, submissionRec)
	}

	// Dispatch write operation via adapter (DisableRetries: true guaranteed)
	res, err := adapter.SubmitJitTimestamp(ctx, creds, env, req)

	if err != nil {
		var intErr *domain.IntegrationError
		statusCode := http.StatusBadGateway
		errMsg := err.Error()
		status := "FAILED"

		if errors.As(err, &intErr) {
			statusCode = intErr.HTTPStatus
			if intErr.ErrorCode == domain.ErrCodeTimeout || intErr.ErrorCode == domain.ErrCodeUnavailable || intErr.ErrorCode == "AMBIGUOUS_TIMEOUT" || intErr.HTTPStatus == http.StatusGatewayTimeout {
				status = "AMBIGUOUS_TIMEOUT"
			}
		}

		if s.repo != nil && submissionRec.ID > 0 {
			_ = s.repo.UpdateJitSubmissionStatus(ctx, orgID, submissionRec.ID, status, &statusCode, nil, &errMsg)
		}
		return nil, err
	}

	if res != nil {
		res.SubmissionID = submissionRec.ID
		if s.repo != nil && submissionRec.ID > 0 {
			_ = s.repo.UpdateJitSubmissionStatus(ctx, orgID, submissionRec.ID, "SUBMITTED", &res.StatusCode, res.RawResponse, nil)
		}
	}

	return res, nil
}

func (s *carrierService) ListJitSubmissions(ctx context.Context, orgID int64, limit, offset int) ([]domain.JitTimestampSubmissionRecord, int, error) {
	if s.repo == nil {
		return []domain.JitTimestampSubmissionRecord{}, 0, nil
	}
	return s.repo.ListJitSubmissions(ctx, orgID, limit, offset)
}

func (s *carrierService) GetJitSubmission(ctx context.Context, orgID int64, id int64) (*domain.JitTimestampSubmissionRecord, error) {
	if s.repo == nil {
		return nil, ErrJitSubmissionNotFound
	}
	rec, err := s.repo.GetJitSubmissionByID(ctx, orgID, id)
	if err != nil {
		if errors.Is(err, repository.ErrNotFound) {
			return nil, ErrJitSubmissionNotFound
		}
		return nil, err
	}
	return rec, nil
}

func serviceStringPtr(s string) *string {
	if s == "" {
		return nil
	}
	return &s
}

func (s *carrierService) toView(ci *domain.CarrierIntegration) domain.CarrierIntegrationView {
	carrierName := ci.CarrierSCAC
	if ci.CarrierName != nil && *ci.CarrierName != "" {
		carrierName = *ci.CarrierName
	}

	maskedMap := make(map[string]string)
	if ci.CredentialMaskJSON != nil && *ci.CredentialMaskJSON != "" {
		_ = json.Unmarshal([]byte(*ci.CredentialMaskJSON), &maskedMap)
	}

	hasCreds := len(maskedMap) > 0 || (ci.EncryptedCredentials != nil && *ci.EncryptedCredentials != "") || (ci.CredentialsJSON != nil && *ci.CredentialsJSON != "")

	syncStatus := "Idle"
	if ci.SyncStatus != nil && *ci.SyncStatus != "" {
		syncStatus = *ci.SyncStatus
	}

	healthState, healthReason := s.syncEngine.computeHealth(ci)
	isSyncing := ci.SyncStatus != nil && (*ci.SyncStatus == "Syncing" || *ci.SyncStatus == "Running")

	adapter := s.registry.GetAdapterBySCAC(ci.CarrierSCAC)
	supportedCaps := adapter.SupportedCapabilities()

	return domain.CarrierIntegrationView{
		ID:                  ci.ID,
		OrgID:               ci.OrgID,
		CarrierSCAC:         ci.CarrierSCAC,
		CarrierName:         carrierName,
		Environment:         ci.Environment,
		ConnectionMethod:    ci.ConnectionMethod,
		ConnectionStatus:    ci.ConnectionStatus,
		HealthState:         healthState,
		HealthReason:        healthReason,
		IsEnabled:           ci.IsEnabled,
		Capabilities:        ci.Capabilities,
		SupportedCaps:       supportedCaps,
		CredentialMask:      maskedMap,
		HasCredentials:      hasCreds,
		SyncStatus:          syncStatus,
		IsSyncing:           isSyncing,
		LastSyncedAt:        ci.LastSyncedAt,
		LastSuccessAt:       ci.LastSuccessAt,
		LastFailureAt:       ci.LastFailureAt,
		LastError:           ci.LastError,
		FailedAttempts:      ci.FailedAttempts,
		ConsecutiveFailures: ci.FailedAttempts,
		CreatedAt:           ci.CreatedAt,
		UpdatedAt:           ci.UpdatedAt,
	}
}

// ----------------------------------------------------------------------
// MSC Contract Rates (Task 3)
// ----------------------------------------------------------------------

func (s *carrierService) SearchMscContractRates(ctx context.Context, orgID int64, integrationID int64, query domain.MscContractRateQuery, persist bool, bypassCache bool) (*domain.MscCustomerOfferResult, *domain.MscContractRateRecord, error) {
	ci, adapter, creds, err := s.resolveIntegrationAndAdapter(ctx, orgID, integrationID, domain.CapContractRates)
	if err != nil {
		return nil, nil, err
	}
	return s.executeContractRatesSearch(ctx, orgID, &ci.ID, adapter.ProviderCode(), ci.CarrierSCAC, ci.Environment, adapter, creds, query, persist, bypassCache)
}

func (s *carrierService) SearchMscContractRatesByCarrier(ctx context.Context, orgID int64, carrierCodeOrSCAC string, query domain.MscContractRateQuery, persist bool, bypassCache bool) (*domain.MscCustomerOfferResult, *domain.MscContractRateRecord, error) {
	ci, adapter, creds, err := s.resolveIntegrationByCarrier(ctx, orgID, carrierCodeOrSCAC, domain.CapContractRates)
	if err != nil {
		return nil, nil, err
	}
	return s.executeContractRatesSearch(ctx, orgID, &ci.ID, adapter.ProviderCode(), ci.CarrierSCAC, ci.Environment, adapter, creds, query, persist, bypassCache)
}

func (s *carrierService) executeContractRatesSearch(
	ctx context.Context,
	orgID int64,
	integrationID *int64,
	carrierCode, carrierSCAC string,
	env domain.Environment,
	adapter adapters.CarrierAdapter,
	creds domain.DecryptedCredentials,
	query domain.MscContractRateQuery,
	persist bool,
	bypassCache bool,
) (*domain.MscCustomerOfferResult, *domain.MscContractRateRecord, error) {
	mscAdapter, ok := adapter.(*adapters.MscAdapter)
	if !ok {
		return nil, nil, fmt.Errorf("contract rates inquiry is currently supported for MSC adapter only")
	}

	trimmedQuery, err := domain.ValidateMscContractRateQuery(query)
	if err != nil {
		return nil, nil, err
	}

	cacheKey := s.scheduleCache.BuildContractRatesKey(orgID, carrierSCAC, *trimmedQuery)
	if !bypassCache && cacheKey != "" {
		if cached, hit := s.scheduleCache.GetContractRates(cacheKey); hit {
			return cached, nil, nil
		}
	}

	result, err := mscAdapter.GetMscContractRates(ctx, creds, env, *trimmedQuery)
	if err != nil {
		return nil, nil, err
	}

	if cacheKey != "" && result != nil && len(result.Offers) > 0 {
		s.scheduleCache.SetContractRates(cacheKey, result, DefaultContractRatesCacheTTL)
	}

	var savedRecord *domain.MscContractRateRecord
	if persist && result != nil && len(result.Offers) > 0 {
		for _, offer := range result.Offers {
			rec, charges := mapMscOfferToRecord(orgID, integrationID, carrierCode, carrierSCAC, offer, result.RawJSON)
			if saveErr := s.repo.SaveContractRateOffer(ctx, rec, charges); saveErr != nil {
				log.Printf("[ContractRates] Warning: failed to persist contract rate offer %s: %v", offer.Reference, saveErr)
			} else {
				savedRecord = rec
			}
		}
	}

	return result, savedRecord, nil
}

func (s *carrierService) GetContractRateOfferByID(ctx context.Context, orgID int64, id int64) (*domain.ContractRateOfferDetails, error) {
	record, charges, err := s.repo.GetContractRateOfferByID(ctx, orgID, id)
	if err != nil {
		if errors.Is(err, repository.ErrNotFound) {
			return nil, ErrContractRateOfferNotFound
		}
		return nil, err
	}
	return &domain.ContractRateOfferDetails{
		Offer:   record,
		Charges: charges,
	}, nil
}

func (s *carrierService) ListContractRateOffers(ctx context.Context, orgID int64, filter domain.ContractRateOfferFilter) ([]domain.MscContractRateRecord, int, error) {
	return s.repo.ListContractRateOffers(ctx, orgID, filter)
}

func (s *carrierService) ListContractRateOfferVersions(ctx context.Context, orgID int64, offerReference string) ([]domain.MscContractRateRecord, error) {
	ref := strings.TrimSpace(offerReference)
	if ref == "" {
		return nil, fmt.Errorf("offerReference is required")
	}
	return s.repo.ListContractRateOfferVersions(ctx, orgID, ref)
}

// ----------------------------------------------------------------------
// ONE Contract Rates Persistence & Inquiry Service (Task 4)
// ----------------------------------------------------------------------

func (s *carrierService) SearchOneContractRates(
	ctx context.Context,
	orgID int64,
	integrationID int64,
	req domain.OneContractRateRequest,
	persist bool,
	bypassCache bool,
) (*domain.OneContractRateResponse, []domain.OneContractRateFullRecord, error) {
	ci, adapter, creds, err := s.resolveIntegrationAndAdapter(ctx, orgID, integrationID, domain.CapContractRates)
	if err != nil {
		return nil, nil, err
	}
	return s.executeOneContractRatesSearch(ctx, orgID, &ci.ID, adapter.ProviderCode(), ci.CarrierSCAC, ci.Environment, adapter, creds, req, persist, bypassCache)
}

func (s *carrierService) SearchOneContractRatesByCarrier(
	ctx context.Context,
	orgID int64,
	carrierCodeOrSCAC string,
	req domain.OneContractRateRequest,
	persist bool,
	bypassCache bool,
) (*domain.OneContractRateResponse, []domain.OneContractRateFullRecord, error) {
	ci, adapter, creds, err := s.resolveIntegrationByCarrier(ctx, orgID, carrierCodeOrSCAC, domain.CapContractRates)
	if err != nil {
		return nil, nil, err
	}
	return s.executeOneContractRatesSearch(ctx, orgID, &ci.ID, adapter.ProviderCode(), ci.CarrierSCAC, ci.Environment, adapter, creds, req, persist, bypassCache)
}

func (s *carrierService) executeOneContractRatesSearch(
	ctx context.Context,
	orgID int64,
	integrationID *int64,
	carrierCode, carrierSCAC string,
	env domain.Environment,
	adapter adapters.CarrierAdapter,
	creds domain.DecryptedCredentials,
	req domain.OneContractRateRequest,
	persist bool,
	bypassCache bool,
) (*domain.OneContractRateResponse, []domain.OneContractRateFullRecord, error) {
	oneAdapter, ok := adapter.(*adapters.OneAdapter)
	if !ok {
		return nil, nil, fmt.Errorf("ONE contract rates inquiry requires ONE adapter, got %T", adapter)
	}

	validatedReq, err := domain.ValidateOneContractRateRequest(req)
	if err != nil {
		return nil, nil, err
	}

	cacheKey := s.scheduleCache.BuildOneContractRatesKey(orgID, carrierSCAC, *validatedReq)
	if !bypassCache && cacheKey != "" {
		if cached, hit := s.scheduleCache.GetOneContractRates(cacheKey); hit {
			return cached, nil, nil
		}
	}

	inquiryTime := time.Now().UTC()
	result, err := oneAdapter.GetOneContractRates(ctx, creds, env, *validatedReq)
	if err != nil {
		return nil, nil, err
	}

	if cacheKey != "" && result != nil && len(result.Contents) > 0 {
		s.scheduleCache.SetOneContractRates(cacheKey, result, DefaultContractRatesCacheTTL)
	}

	var savedRecords []domain.OneContractRateFullRecord
	if persist && result != nil && len(result.Contents) > 0 {
		inquiryID := fmt.Sprintf("INQ-ONE-%s-%s-%d", validatedReq.PorCode, validatedReq.DelCode, inquiryTime.UnixNano())
		records := domain.MapOneRateResponseToDbRecords(orgID, integrationID, carrierCode, carrierSCAC, inquiryID, *validatedReq, result, inquiryTime)
		if saveErr := s.repo.SaveOneContractRates(ctx, records); saveErr != nil {
			log.Printf("[ONE ContractRates] Warning: failed to persist rate inquiry %s: %v", inquiryID, saveErr)
		} else {
			savedRecords = records
		}
	}

	return result, savedRecords, nil
}

func (s *carrierService) GetOneContractRateByID(ctx context.Context, orgID int64, id int64) (*domain.OneContractRateFullRecord, error) {
	record, err := s.repo.GetOneContractRateByID(ctx, orgID, id)
	if err != nil {
		if errors.Is(err, repository.ErrNotFound) {
			return nil, ErrContractRateOfferNotFound
		}
		return nil, err
	}
	return record, nil
}

func (s *carrierService) GetOneContractRatesByInquiry(ctx context.Context, orgID int64, inquiryID string) ([]domain.OneContractRateFullRecord, error) {
	return s.repo.GetOneContractRatesByInquiry(ctx, orgID, inquiryID)
}

func (s *carrierService) ListOneContractRates(ctx context.Context, orgID int64, filter domain.OneContractRateFilter) ([]domain.OneContractRateFullRecord, int, error) {
	return s.repo.ListOneContractRates(ctx, orgID, filter)
}

func (s *carrierService) DeleteOneContractRatesByInquiry(ctx context.Context, orgID int64, inquiryID string) error {
	return s.repo.DeleteOneContractRatesByInquiry(ctx, orgID, inquiryID)
}

// ExportMapMscOfferToRecord exposes mapMscOfferToRecord for unit and integration testing.
func ExportMapMscOfferToRecord(
	orgID int64,
	integrationID *int64,
	carrierCode, carrierSCAC string,
	offer domain.MscCustomerOffer,
	rawJSON []byte,
) (*domain.MscContractRateRecord, []domain.MscContractRateChargeRecord) {
	return mapMscOfferToRecord(orgID, integrationID, carrierCode, carrierSCAC, offer, rawJSON)
}

func mapMscOfferToRecord(
	orgID int64,
	integrationID *int64,
	carrierCode, carrierSCAC string,
	offer domain.MscCustomerOffer,
	rawJSON []byte,
) (*domain.MscContractRateRecord, []domain.MscContractRateChargeRecord) {
	rec := &domain.MscContractRateRecord{
		OrgID:                orgID,
		CarrierIntegrationID: integrationID,
		CarrierCode:          carrierCode,
		CarrierSCAC:          carrierSCAC,
		OfferReference:       offer.Reference,
		Version:              offer.Version,
		FreightAmount:        offer.FrtAmount,
		FreightCurrency:      offer.FrtCurrency,
	}

	if rec.Version <= 0 {
		rec.Version = 1
	}
	if rec.FreightCurrency == "" {
		rec.FreightCurrency = "USD"
	}
	if offer.ExternalReference != "" {
		rec.ExternalReference = &offer.ExternalReference
	}
	if offer.RateCardType != "" {
		rec.RateCardType = &offer.RateCardType
	}
	if offer.TariffTier != nil {
		rec.TariffTier = offer.TariffTier
	}
	if offer.ShipmentTerms != "" {
		rec.ShipmentTerms = &offer.ShipmentTerms
	}
	if offer.ContainerRentalFreeDays != nil {
		rec.FreeDays = offer.ContainerRentalFreeDays
	}

	if len(offer.RateHolders) > 0 {
		code := offer.RateHolders[0].MscCode
		if code == "" {
			code = offer.RateHolders[0].Code
		}
		rec.RateHolderCode = code
		if offer.RateHolders[0].Name != "" {
			rec.RateHolderName = &offer.RateHolders[0].Name
		}
	}

	if len(offer.PortsOfLoading) > 0 && offer.PortsOfLoading[0].UnCode != "" {
		rec.OriginPort = &offer.PortsOfLoading[0].UnCode
	} else if len(offer.Origins) > 0 && offer.Origins[0].UnCode != "" {
		rec.OriginPort = &offer.Origins[0].UnCode
		if offer.Origins[0].LocationName != "" {
			rec.OriginName = &offer.Origins[0].LocationName
		}
	}

	if len(offer.PortsOfDischarge) > 0 && offer.PortsOfDischarge[0].UnCode != "" {
		rec.DestinationPort = &offer.PortsOfDischarge[0].UnCode
	} else if len(offer.Destinations) > 0 && offer.Destinations[0].UnCode != "" {
		rec.DestinationPort = &offer.Destinations[0].UnCode
		if offer.Destinations[0].LocationName != "" {
			rec.DestinationName = &offer.Destinations[0].LocationName
		}
	}

	if len(offer.ContainerSpecifications) > 0 && offer.ContainerSpecifications[0].SizeAndType != "" {
		rec.EquipmentType = &offer.ContainerSpecifications[0].SizeAndType
	}

	if offer.ValidFrom != nil && *offer.ValidFrom != "" {
		if t := domain.ParseDCSATime(*offer.ValidFrom); !t.IsZero() {
			rec.ValidFrom = &t
		}
	}
	if offer.ValidTo != nil && *offer.ValidTo != "" {
		if t := domain.ParseDCSATime(*offer.ValidTo); !t.IsZero() {
			rec.ValidTo = &t
		}
	}
	if offer.QuoteExpirationDate != nil && *offer.QuoteExpirationDate != "" {
		if t := domain.ParseDCSATime(*offer.QuoteExpirationDate); !t.IsZero() {
			rec.QuoteExpirationDate = &t
		}
	}

	if len(offer.AccessorialCharges) > 0 {
		chargesJSON, _ := json.Marshal(offer.AccessorialCharges)
		rec.AccessorialChargesJSON = chargesJSON
	}
	if len(offer.ContainerSpecifications) > 0 {
		specsJSON, _ := json.Marshal(offer.ContainerSpecifications)
		rec.ContainerSpecsJSON = specsJSON
	}
	if len(rawJSON) > 0 {
		rec.RawResponseJSON = rawJSON
	} else {
		fallbackJSON, _ := json.Marshal(offer)
		rec.RawResponseJSON = fallbackJSON
	}

	var charges []domain.MscContractRateChargeRecord
	for _, ch := range offer.AccessorialCharges {
		chargeRec := domain.MscContractRateChargeRecord{
			OrgID:             orgID,
			ChargeCode:        ch.Code,
			IsInvoicedAsAllIn: ch.IsInvoicedAsAllIn,
			IsLocal:           ch.IsLocal,
			IsWaived:          ch.IsWaived,
			Currency:          rec.FreightCurrency,
		}

		if ch.LongDisplayName != "" {
			chargeRec.ChargeName = &ch.LongDisplayName
		}
		if ch.Group != "" {
			chargeRec.ChargeGroup = &ch.Group
		}
		if ch.Applicability != "" {
			chargeRec.Applicability = &ch.Applicability
		}
		if ch.ApplicabilityToFreightAmount != "" {
			chargeRec.ApplicabilityToFreight = &ch.ApplicabilityToFreightAmount
		}

		if len(ch.Rates) > 0 {
			firstRate := ch.Rates[0]
			chargeRec.Amount = firstRate.Amount
			if firstRate.CalculationMethod != nil {
				if firstRate.CalculationMethod.Currency != "" {
					chargeRec.Currency = firstRate.CalculationMethod.Currency
				}
				if firstRate.CalculationMethod.ChargeLevel != "" {
					chargeRec.ChargeLevel = &firstRate.CalculationMethod.ChargeLevel
				}
				if firstRate.CalculationMethod.Type != "" {
					chargeRec.CalculationType = &firstRate.CalculationMethod.Type
				}
				if chargeRec.Amount == 0 && firstRate.CalculationMethod.Amount > 0 {
					chargeRec.Amount = firstRate.CalculationMethod.Amount
				}
			}
			ratesJSON, _ := json.Marshal(ch.Rates)
			chargeRec.RatesDetailJSON = ratesJSON
		}

		charges = append(charges, chargeRec)
	}

	return rec, charges
}
