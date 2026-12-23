package adapters

import (
	"context"
	"encoding/json"
	"fmt"
	"net/http"
	"net/url"
	"os"
	"strconv"
	"strings"
	"time"

	"github.com/freel/backend/internal/carrier/adapters/httpclient"
	"github.com/freel/backend/internal/carrier/domain"
)

const (
	MSCCarrierCode = "MSC"
	MSCCarrierSCAC = "MSCU"

	// Official MSC DCSA Track & Trace v2.2 endpoints
	MSCProductionBaseURL = "https://portal.api.msc.com/dpo/trackandtrace/v2.2"
	MSCTrackingPath      = "/events"

	// Official MSC DCSA Booking v2.0 endpoints
	MSCBookingProductionBaseURL = "https://portal.api.msc.com/dpo/ovconnectbooking/v2.0"
	MSCBookingPath              = "/v2/bookings"

	// Official MSC DCSA Commercial Schedules v1.0 endpoints
	MSCSchedulesProductionBaseURL = "https://portal.api.msc.com/dpo/commercialschedule/v1"
	MSCP2PRoutesPath              = "/point-to-point-routes"
	MSCVesselSchedulesPath        = "/vessel-schedules"
	MSCPortSchedulesPath          = "/port-schedules"

	// Official MSC DCSA Operational Vessel Schedule v1.0 endpoints
	MSCOperationalSchedulesProductionBaseURL = "https://portal.api.msc.com/dpo/vesselschedule/v3.0"
	MSCOperationalServiceSchedulesPath       = "/service-schedules"

	// Official MSC DCSA Just-in-Time (JIT) v1.0 endpoints
	MSCJitProductionBaseURL = "https://portal.api.msc.com/dpo/jit/v1"
	MSCJitDefaultVersion    = "1"

	// Official MSC Contract Rates v1.0 endpoints
	MSCContractRatesProductionBaseURL = "https://portal.api.msc.com/dpo/quooffer/v1"
	MSCContractRatesPath              = "/mscOffer"

	// Official MSC Referential v1.0 endpoints
	MSCReferentialProductionBaseURL = "https://portal.api.msc.com/dpo/referential/v1"
	MSCEquipmentActivityCodesPath   = "/equipment-activity-codes"
	MSCVesselsPath                  = "/vessels"
	MSCUNLocationCodesPath          = "/unlocationcodes"
	MSCHarmonizedSystemCodesPath    = "/harmonizedsystemcodes"

	// Official MSC Reporting v1.0 endpoints
	MSCReportingProductionBaseURL = "https://portal.api.msc.com/dpo/ovconnectstatistics/v1"
	MSCReportPath                 = "/report"

	// Header authentication (preferred scheme in MSC Swagger / APIM)
	MSCSubscriptionKeyHeader = "Ocp-Apim-Subscription-Key"
	MSCAPIVersionHeader      = "API-Version"
	MSCAPIVersionValue       = "2"
)

// MscAdapter integrates MSC (Mediterranean Shipping Company) API (SCAC: MSCU) using DCSA Track and Trace v2.2, Booking v2.0, Commercial Schedules v1.0, Operational Vessel Schedule v1.0, Just-in-Time (JIT) v1.0, Contract Rates v1.0, Referential v1.0, and Reporting v1.0.
type MscAdapter struct {
	BaseAdapter
}

// NewMscAdapter constructs the official MSC carrier adapter.
func NewMscAdapter() *MscAdapter {
	return &MscAdapter{
		BaseAdapter: BaseAdapter{
			Code:        MSCCarrierCode,
			CarrierSCAC: MSCCarrierSCAC,
			Capabilities: []domain.Capability{
				domain.CapTracking,
				domain.CapBooking,
				domain.CapCommercialSchedules,
				domain.CapOperationalVesselSchedules,
				domain.CapJustInTime,
				domain.CapContractRates,
				domain.CapReferential,
				domain.CapReporting,
			},
		},
	}
}

// ValidateMSCTrackingRequest enforces MSC Track & Trace v2.2 parameter constraints:
// - Exactly one of carrierBookingReference, transportDocumentReference, or equipmentReference.
// - Zero identifiers result in a validation error.
// - Two or more identifiers result in a validation error (rejecting ambiguous queries without silent auto-selection).
// - Empty or whitespace-only identifiers are rejected.
func ValidateMSCTrackingRequest(req domain.TrackingRequest) (paramName, paramValue, refValue string, err error) {
	type idField struct {
		name      string
		paramName string
		rawVal    string
		trimmed   string
	}

	fields := []idField{
		{name: "equipmentReference", paramName: "equipmentReference", rawVal: req.ContainerNumber, trimmed: strings.TrimSpace(req.ContainerNumber)},
		{name: "carrierBookingReference", paramName: "carrierBookingReference", rawVal: req.BookingNumber, trimmed: strings.TrimSpace(req.BookingNumber)},
		{name: "transportDocumentReference", paramName: "transportDocumentReference", rawVal: req.MBLNumber, trimmed: strings.TrimSpace(req.MBLNumber)},
	}

	// Reject whitespace-only values
	for _, f := range fields {
		if f.rawVal != "" && f.trimmed == "" {
			return "", "", "", domain.NewIntegrationError(
				MSCCarrierCode,
				"VALIDATE_REQUEST",
				domain.ErrCodeInvalidRequest,
				fmt.Sprintf("Tracking identifier %s cannot be whitespace-only", f.name),
				http.StatusBadRequest,
				false,
				fmt.Errorf("whitespace-only identifier: %s", f.name),
			)
		}
	}

	var supplied []idField
	for _, f := range fields {
		if f.trimmed != "" {
			supplied = append(supplied, f)
		}
	}

	if len(supplied) == 0 {
		return "", "", "", domain.NewIntegrationError(
			MSCCarrierCode,
			"VALIDATE_REQUEST",
			domain.ErrCodeInvalidRequest,
			"Exactly one tracking identifier is required (carrierBookingReference, transportDocumentReference, or equipmentReference). None supplied.",
			http.StatusBadRequest,
			false,
			fmt.Errorf("no tracking identifier supplied"),
		)
	}

	if len(supplied) > 1 {
		var names []string
		for _, s := range supplied {
			names = append(names, s.name)
		}
		return "", "", "", domain.NewIntegrationError(
			MSCCarrierCode,
			"VALIDATE_REQUEST",
			domain.ErrCodeInvalidRequest,
			fmt.Sprintf("MSC API requires exactly one tracking identifier per request. Multiple supplied: %s", strings.Join(names, ", ")),
			http.StatusBadRequest,
			false,
			fmt.Errorf("multiple tracking identifiers supplied: %s", strings.Join(names, ", ")),
		)
	}

	return supplied[0].paramName, supplied[0].trimmed, supplied[0].trimmed, nil
}

func (a *MscAdapter) getBaseURL(creds domain.DecryptedCredentials, env domain.Environment) string {
	// 1. Connection-specific BaseURL takes highest precedence
	if creds.BaseURL != "" {
		return strings.TrimRight(creds.BaseURL, "/")
	}

	// 2. Sandbox / UAT environment isolation
	if env == domain.EnvSandbox || env == domain.EnvUAT {
		if uatBase := os.Getenv("MSC_UAT_BASE_URL"); uatBase != "" {
			return strings.TrimRight(uatBase, "/")
		}
		if sandboxBase := os.Getenv("MSC_SANDBOX_BASE_URL"); sandboxBase != "" {
			return strings.TrimRight(sandboxBase, "/")
		}
		// Strict isolation: Sandbox requests CANNOT accidentally fall back to production URL.
		// If MSC has not provided an official public sandbox URL, return empty string.
		return ""
	}

	// 3. Production environment
	if envBase := os.Getenv("MSC_API_BASE_URL"); envBase != "" {
		return strings.TrimRight(envBase, "/")
	}
	return MSCProductionBaseURL
}

func (a *MscAdapter) getSubscriptionKey(creds domain.DecryptedCredentials) string {
	if creds.APIKey != "" {
		return creds.APIKey
	}
	if creds.ClientID != "" {
		return creds.ClientID
	}
	return os.Getenv("MSC_API_SUBSCRIPTION_KEY")
}

func (a *MscAdapter) getHTTPClient(baseURL string) *httpclient.CarrierHTTPClient {
	return httpclient.NewCarrierHTTPClient(httpclient.HTTPClientConfig{
		BaseURL:        baseURL,
		Timeout:        15 * time.Second,
		MaxRetries:     2,
		InitialBackoff: 200 * time.Millisecond,
		ProviderCode:   a.Code,
	})
}

func (a *MscAdapter) buildHeaders(creds domain.DecryptedCredentials) (map[string]string, error) {
	key := a.getSubscriptionKey(creds)
	if key == "" {
		return nil, domain.NewIntegrationError(
			a.Code,
			"AUTH",
			domain.ErrCodeInvalidConfig,
			"Missing MSC Subscription Key. Please configure your Ocp-Apim-Subscription-Key.",
			http.StatusBadRequest,
			false,
			fmt.Errorf("missing subscription key"),
		)
	}

	headers := map[string]string{
		"Accept":                 "application/json",
		MSCSubscriptionKeyHeader: key,
	}
	return headers, nil
}

// TestConnection verifies connectivity and credentials against MSC API Gateway.
func (a *MscAdapter) TestConnection(ctx context.Context, creds domain.DecryptedCredentials, env domain.Environment) (*domain.TestConnectionResult, error) {
	start := time.Now()

	key := a.getSubscriptionKey(creds)
	if key == "" {
		return &domain.TestConnectionResult{
			Success:            false,
			Message:            "Missing MSC Subscription Key. Please configure your Ocp-Apim-Subscription-Key.",
			LatencyMs:          time.Since(start).Milliseconds(),
			TestedEnvironment:  env,
			TestedCapabilities: a.Capabilities,
			ErrorCode:          domain.ErrCodeInvalidConfig,
			HTTPStatus:         http.StatusBadRequest,
		}, nil
	}

	baseURL := a.getBaseURL(creds, env)
	if baseURL == "" {
		return &domain.TestConnectionResult{
			Success:            false,
			Message:            "MSC Sandbox/UAT endpoint is not configured. MSC has not yet provided an official public sandbox URL. Configure base_url in settings or MSC_UAT_BASE_URL.",
			LatencyMs:          time.Since(start).Milliseconds(),
			TestedEnvironment:  env,
			TestedCapabilities: a.Capabilities,
			ErrorCode:          domain.ErrCodeInvalidConfig,
			HTTPStatus:         http.StatusBadRequest,
		}, nil
	}

	client := a.getHTTPClient(baseURL)
	headers, err := a.buildHeaders(creds)
	if err != nil {
		return &domain.TestConnectionResult{
			Success:            false,
			Message:            domain.SanitizeError(err),
			LatencyMs:          time.Since(start).Milliseconds(),
			TestedEnvironment:  env,
			TestedCapabilities: a.Capabilities,
			ErrorCode:          domain.ErrCodeInvalidConfig,
			HTTPStatus:         http.StatusBadRequest,
		}, nil
	}

	// Probe gateway with a standard test container reference to verify key validity
	_, statusCode, err := client.Execute(ctx, "GET", fmt.Sprintf("%s?equipmentReference=TEST0000000", MSCTrackingPath), headers, nil)
	latency := time.Since(start).Milliseconds()

	// 200 OK or 404 Not Found indicates the API key was authenticated and the gateway is reachable
	if err == nil || statusCode == http.StatusNotFound {
		return &domain.TestConnectionResult{
			Success:            true,
			Message:            "Successfully verified connection to MSC API Gateway.",
			LatencyMs:          latency,
			TestedEnvironment:  env,
			TestedCapabilities: a.Capabilities,
			HTTPStatus:         statusCode,
		}, nil
	}

	if statusCode == http.StatusUnauthorized || statusCode == http.StatusForbidden {
		return &domain.TestConnectionResult{
			Success:            false,
			Message:            "MSC authentication failed: invalid or expired Ocp-Apim-Subscription-Key.",
			LatencyMs:          latency,
			TestedEnvironment:  env,
			TestedCapabilities: a.Capabilities,
			ErrorCode:          domain.ErrCodeAuthFailed,
			HTTPStatus:         statusCode,
		}, nil
	}

	return &domain.TestConnectionResult{
		Success:            false,
		Message:            fmt.Sprintf("MSC gateway connectivity check failed (%d): %s", statusCode, domain.SanitizeError(err)),
		LatencyMs:          latency,
		TestedEnvironment:  env,
		TestedCapabilities: a.Capabilities,
		ErrorCode:          domain.ErrCodeUnavailable,
		HTTPStatus:         statusCode,
	}, nil
}

// GetTracking queries the MSC DCSA Track & Trace API v2.2.
func (a *MscAdapter) GetTracking(ctx context.Context, creds domain.DecryptedCredentials, env domain.Environment, req domain.TrackingRequest) (*domain.NormalizedTrackingResult, error) {
	if err := a.CheckCapability(domain.CapTracking); err != nil {
		return nil, err
	}

	paramName, paramValue, refValue, err := ValidateMSCTrackingRequest(req)
	if err != nil {
		return nil, err
	}

	key := a.getSubscriptionKey(creds)
	if key == "" {
		return nil, domain.NewIntegrationError(
			a.Code,
			"AUTH",
			domain.ErrCodeInvalidConfig,
			"Missing MSC Subscription Key. Please configure your Ocp-Apim-Subscription-Key.",
			http.StatusBadRequest,
			false,
			fmt.Errorf("missing subscription key"),
		)
	}

	baseURL := a.getBaseURL(creds, env)
	if baseURL == "" {
		return nil, domain.NewIntegrationError(
			a.Code,
			"GET_TRACKING",
			domain.ErrCodeInvalidConfig,
			"MSC Sandbox/UAT endpoint is not configured. MSC has not yet provided an official public sandbox URL. Configure base_url in settings or MSC_UAT_BASE_URL.",
			http.StatusBadRequest,
			false,
			fmt.Errorf("msc sandbox endpoint unconfigured"),
		)
	}

	client := a.getHTTPClient(baseURL)
	headers, err := a.buildHeaders(creds)
	if err != nil {
		return nil, err
	}

	queryParams := url.Values{}
	queryParams.Set(paramName, paramValue)

	// Check if explicit query-based authentication is requested
	useQueryAuth := false
	if creds.ExtraOptions != nil {
		if b, ok := creds.ExtraOptions["use_query_auth"].(bool); ok && b {
			useQueryAuth = true
		}
	}
	if useQueryAuth {
		delete(headers, MSCSubscriptionKeyHeader)
		queryParams.Set("subscription-key", a.getSubscriptionKey(creds))
	}

	endpoint := fmt.Sprintf("%s?%s", MSCTrackingPath, queryParams.Encode())
	respBody, statusCode, err := client.Execute(ctx, "GET", endpoint, headers, nil)
	if err != nil {
		return nil, a.handleHTTPError(statusCode, err)
	}

	events, err := domain.DecodeDCSAEvents(respBody)
	if err != nil {
		return nil, domain.NewIntegrationError(
			a.Code,
			"GET_TRACKING",
			domain.ErrCodeInternal,
			fmt.Sprintf("Failed to parse MSC Track & Trace events: %s", domain.SanitizeError(err)),
			http.StatusInternalServerError,
			false,
			err,
		)
	}

	return NormalizeDCSATrackingEvents(a.CarrierSCAC, refValue, events), nil
}

func (a *MscAdapter) handleHTTPError(statusCode int, originalErr error) error {
	sanitizedMsg := domain.SanitizeError(originalErr)

	switch statusCode {
	case http.StatusBadRequest:
		return domain.NewIntegrationError(
			a.Code,
			"GET_TRACKING",
			domain.ErrCodeInvalidRequest,
			fmt.Sprintf("MSC API rejected request as invalid (400): %s", sanitizedMsg),
			http.StatusBadRequest,
			false,
			originalErr,
		)
	case http.StatusUnauthorized, http.StatusForbidden:
		return domain.NewIntegrationError(
			a.Code,
			"GET_TRACKING",
			domain.ErrCodeAuthFailed,
			"MSC API authentication failed (403/401): invalid or unauthorized Ocp-Apim-Subscription-Key",
			statusCode,
			false,
			originalErr,
		)
	case http.StatusNotFound:
		return domain.NewIntegrationError(
			a.Code,
			"GET_TRACKING",
			domain.ErrCodeNotFound,
			"The requested tracking record was not found in MSC systems (404)",
			http.StatusNotFound,
			false,
			originalErr,
		)
	case http.StatusInternalServerError:
		return domain.NewIntegrationError(
			a.Code,
			"GET_TRACKING",
			domain.ErrCodeInternal,
			"MSC carrier server encountered an internal error (500)",
			http.StatusInternalServerError,
			false,
			originalErr,
		)
	default:
		return originalErr
	}
}

// ─────────────────────────────────────────────────────────────────────────────
// MSC DCSA Booking API v2.0 Implementation (Phase 2)
// Endpoints:
// - POST /v2/bookings (Create booking request)
// - GET  /v2/bookings/{bookingReference} (Retrieve booking status & details)
// ─────────────────────────────────────────────────────────────────────────────

func (a *MscAdapter) getBookingBaseURL(creds domain.DecryptedCredentials, env domain.Environment) string {
	// 1. Connection-specific BaseURL takes highest precedence
	if creds.BaseURL != "" {
		return strings.TrimRight(creds.BaseURL, "/")
	}

	// 2. Sandbox / UAT environment isolation
	if env == domain.EnvSandbox || env == domain.EnvUAT {
		if uatBase := os.Getenv("MSC_BOOKING_UAT_BASE_URL"); uatBase != "" {
			return strings.TrimRight(uatBase, "/")
		}
		if uatBase := os.Getenv("MSC_UAT_BASE_URL"); uatBase != "" {
			return strings.TrimRight(uatBase, "/")
		}
		if sandboxBase := os.Getenv("MSC_BOOKING_SANDBOX_BASE_URL"); sandboxBase != "" {
			return strings.TrimRight(sandboxBase, "/")
		}
		if sandboxBase := os.Getenv("MSC_SANDBOX_BASE_URL"); sandboxBase != "" {
			return strings.TrimRight(sandboxBase, "/")
		}
		// Strict isolation: Sandbox requests CANNOT accidentally fall back to production URL.
		return ""
	}

	// 3. Production environment
	if envBase := os.Getenv("MSC_BOOKING_API_BASE_URL"); envBase != "" {
		return strings.TrimRight(envBase, "/")
	}
	if envBase := os.Getenv("MSC_API_BASE_URL"); envBase != "" {
		return strings.TrimRight(envBase, "/")
	}
	return MSCBookingProductionBaseURL
}

func (a *MscAdapter) getBookingHTTPClient(baseURL string, isPost bool) *httpclient.CarrierHTTPClient {
	maxRetries := 2
	timeout := 20 * time.Second
	if isPost {
		// CRITICAL RETRY SAFETY: Strictly disable automatic retries for POST requests.
		// A network timeout after MSC receives the POST must not trigger an automated retry.
		maxRetries = 0
		timeout = 30 * time.Second
	}
	return httpclient.NewCarrierHTTPClient(httpclient.HTTPClientConfig{
		BaseURL:        baseURL,
		Timeout:        timeout,
		MaxRetries:     maxRetries,
		DisableRetries: isPost,
		InitialBackoff: 250 * time.Millisecond,
		ProviderCode:   a.Code,
	})
}

func (a *MscAdapter) buildBookingHeaders(creds domain.DecryptedCredentials) (map[string]string, error) {
	key := a.getSubscriptionKey(creds)
	if key == "" {
		return nil, domain.NewIntegrationError(
			a.Code,
			"AUTH",
			domain.ErrCodeInvalidConfig,
			"Missing MSC Subscription Key. Please configure your Ocp-Apim-Subscription-Key.",
			http.StatusBadRequest,
			false,
			fmt.Errorf("missing subscription key"),
		)
	}

	headers := map[string]string{
		"Accept":                 "application/json",
		"Content-Type":           "application/json",
		MSCSubscriptionKeyHeader: key,
		MSCAPIVersionHeader:      MSCAPIVersionValue,
	}

	if creds.ExtraOptions != nil {
		if token, ok := creds.ExtraOptions["token"].(string); ok && strings.TrimSpace(token) != "" {
			headers["Authorization"] = "Bearer " + strings.TrimPrefix(strings.TrimSpace(token), "Bearer ")
		}
	}
	for k, v := range creds.CustomHeaders {
		if strings.TrimSpace(v) != "" {
			headers[k] = v
		}
	}

	return headers, nil
}

func (a *MscAdapter) buildDCSABookingPayload(req domain.BookingRequest) (domain.CreateBookingRequest, error) {
	origin := strings.ToUpper(strings.TrimSpace(req.OriginPort))
	if origin == "" {
		return domain.CreateBookingRequest{}, domain.NewIntegrationError(
			a.Code,
			"VALIDATE_BOOKING",
			domain.ErrCodeInvalidRequest,
			"Origin port (POL) is mandatory for MSC booking creation",
			http.StatusBadRequest,
			false,
			fmt.Errorf("missing origin port"),
		)
	}

	destination := strings.ToUpper(strings.TrimSpace(req.DestinationPort))
	if destination == "" {
		return domain.CreateBookingRequest{}, domain.NewIntegrationError(
			a.Code,
			"VALIDATE_BOOKING",
			domain.ErrCodeInvalidRequest,
			"Destination port (POD) is mandatory for MSC booking creation",
			http.StatusBadRequest,
			false,
			fmt.Errorf("missing destination port"),
		)
	}

	isoCode, err := NormalizeToISOEquipmentCode(req.EquipmentType)
	if err != nil {
		return domain.CreateBookingRequest{}, domain.NewIntegrationError(
			a.Code,
			"VALIDATE_BOOKING",
			domain.ErrCodeInvalidRequest,
			fmt.Sprintf("Invalid equipment type %q: %s", req.EquipmentType, err.Error()),
			http.StatusBadRequest,
			false,
			err,
		)
	}

	units := req.Quantity
	if units <= 0 {
		units = 1
	}

	commodityDesc := strings.TrimSpace(req.Commodity)
	if commodityDesc == "" {
		commodityDesc = "General Cargo"
	}

	// Resolve bookingChannelReference (strictly <= 20 chars per MSC OpenAPI spec)
	channelRef := strings.TrimSpace(req.CustomerReference)
	if channelRef == "" || len(channelRef) > 20 {
		channelRef = "LHQ-BKG-REQ"
		if req.IdempotencyKey != "" {
			cleaned := strings.ReplaceAll(req.IdempotencyKey, " ", "")
			if len(cleaned) <= 20 {
				channelRef = cleaned
			} else {
				channelRef = cleaned[:20]
			}
		}
	}

	agentName := "LogisticsHQ Booking Agent"
	parties := domain.DocumentPartiesReq{
		BookingAgent: domain.BookingAgent{
			PartyName: agentName,
		},
	}
	if strings.TrimSpace(req.ShipperName) != "" {
		parties.Shipper = &domain.ShipperParty{
			PartyName: strings.TrimSpace(req.ShipperName),
		}
	}
	if strings.TrimSpace(req.ConsigneeName) != "" {
		parties.Consignee = &domain.ConsigneeParty{
			PartyName: strings.TrimSpace(req.ConsigneeName),
		}
	}

	dcsaReq := domain.CreateBookingRequest{
		BookingChannelReference:        channelRef,
		ReceiptTypeAtOrigin:            "CY",
		DeliveryTypeAtDestination:      "CY",
		CargoMovementTypeAtOrigin:      "FCL",
		CargoMovementTypeAtDestination: "FCL",
		IsEquipmentSubstitutionAllowed: false,
		ServiceContractReference:       strings.TrimSpace(req.ContractNumber),
		DocumentParties:                parties,
		RequestedEquipments: []domain.RequestedEquipmentShipper{
			{
				ISOEquipmentCode: isoCode,
				IsShipperOwned:   false,
				Units:            units,
				Commodities: []domain.Commodity{
					{
						CommodityType: commodityDesc,
					},
				},
			},
		},
		ShipmentLocations: []domain.ShipmentLocation{
			{
				LocationTypeCode: "POL",
				Location: domain.Location{
					UNLocationCode: origin,
					LocationName:   origin,
				},
			},
			{
				LocationTypeCode: "POD",
				Location: domain.Location{
					UNLocationCode: destination,
					LocationName:   destination,
				},
			},
		},
	}

	return dcsaReq, nil
}

// CreateDCSABooking submits a fully-specified DCSA v2.0 booking request to MSC via POST /v2/bookings.
func (a *MscAdapter) CreateDCSABooking(ctx context.Context, creds domain.DecryptedCredentials, env domain.Environment, req domain.CreateBookingRequest) (*domain.CreateBookingResponse, error) {
	if err := a.CheckCapability(domain.CapBooking); err != nil {
		return nil, err
	}

	// Validate required fields
	if strings.TrimSpace(req.BookingChannelReference) == "" {
		return nil, domain.NewIntegrationError(
			a.Code,
			"CREATE_BOOKING",
			domain.ErrCodeInvalidRequest,
			"bookingChannelReference is required by MSC",
			http.StatusBadRequest,
			false,
			fmt.Errorf("missing bookingChannelReference"),
		)
	}
	if len(req.BookingChannelReference) > 20 {
		return nil, domain.NewIntegrationError(
			a.Code,
			"CREATE_BOOKING",
			domain.ErrCodeInvalidRequest,
			fmt.Sprintf("bookingChannelReference exceeds MSC limit of 20 chars (got %d chars)", len(req.BookingChannelReference)),
			http.StatusBadRequest,
			false,
			fmt.Errorf("bookingChannelReference too long"),
		)
	}
	if len(req.RequestedEquipments) == 0 {
		return nil, domain.NewIntegrationError(
			a.Code,
			"CREATE_BOOKING",
			domain.ErrCodeInvalidRequest,
			"At least one requested equipment item is required",
			http.StatusBadRequest,
			false,
			fmt.Errorf("missing requestedEquipments"),
		)
	}
	if len(req.ShipmentLocations) == 0 {
		return nil, domain.NewIntegrationError(
			a.Code,
			"CREATE_BOOKING",
			domain.ErrCodeInvalidRequest,
			"At least one shipment location is required",
			http.StatusBadRequest,
			false,
			fmt.Errorf("missing shipmentLocations"),
		)
	}
	if strings.TrimSpace(req.DocumentParties.BookingAgent.PartyName) == "" {
		return nil, domain.NewIntegrationError(
			a.Code,
			"CREATE_BOOKING",
			domain.ErrCodeInvalidRequest,
			"documentParties.bookingAgent.partyName is required by MSC",
			http.StatusBadRequest,
			false,
			fmt.Errorf("missing bookingAgent partyName"),
		)
	}

	baseURL := a.getBookingBaseURL(creds, env)
	if baseURL == "" {
		return nil, domain.NewIntegrationError(
			a.Code,
			"CREATE_BOOKING",
			domain.ErrCodeInvalidConfig,
			"MSC Sandbox/UAT endpoint is not configured. Configure base_url or MSC_UAT_BASE_URL.",
			http.StatusBadRequest,
			false,
			fmt.Errorf("msc sandbox endpoint unconfigured"),
		)
	}

	headers, err := a.buildBookingHeaders(creds)
	if err != nil {
		return nil, err
	}

	bodyBytes, err := json.Marshal(req)
	if err != nil {
		return nil, domain.NewIntegrationError(
			a.Code,
			"CREATE_BOOKING",
			domain.ErrCodeInvalidRequest,
			fmt.Sprintf("Failed to serialize booking request JSON: %s", err.Error()),
			http.StatusBadRequest,
			false,
			err,
		)
	}

	// Strictly MaxRetries: 0 for POST
	client := a.getBookingHTTPClient(baseURL, true)
	respBody, statusCode, err := client.Execute(ctx, "POST", MSCBookingPath, headers, bodyBytes)
	if err != nil {
		// Network timeout or drop on POST: uncertain outcome!
		if statusCode == 0 || ctx.Err() != nil {
			return nil, domain.NewIntegrationError(
				a.Code,
				"CREATE_BOOKING",
				domain.ErrCodeTimeout,
				"Booking creation request encountered an uncertain network outcome or timed out. Do NOT automatically resubmit. Please verify carrier intake before re-attempting.",
				http.StatusGatewayTimeout,
				false, // Never retry automatically!
				err,
			)
		}
		return nil, a.handleBookingHTTPError("CREATE_BOOKING", statusCode, respBody, err)
	}

	if statusCode == http.StatusAccepted { // 202 Accepted
		var createResp domain.CreateBookingResponse
		if err := json.Unmarshal(respBody, &createResp); err != nil {
			return nil, domain.NewIntegrationError(
				a.Code,
				"CREATE_BOOKING",
				domain.ErrCodeInternal,
				fmt.Sprintf("MSC returned HTTP 202 Accepted but response payload was malformed: %s", err.Error()),
				http.StatusInternalServerError,
				false,
				err,
			)
		}
		if strings.TrimSpace(createResp.CarrierBookingRequestReference) == "" {
			return nil, domain.NewIntegrationError(
				a.Code,
				"CREATE_BOOKING",
				domain.ErrCodeInternal,
				"MSC returned HTTP 202 Accepted but carrierBookingRequestReference was empty",
				http.StatusInternalServerError,
				false,
				fmt.Errorf("empty carrierBookingRequestReference in 202 response"),
			)
		}
		return &createResp, nil
	}

	return nil, a.handleBookingHTTPError("CREATE_BOOKING", statusCode, respBody, fmt.Errorf("unexpected status: %d", statusCode))
}

// CreateBooking implements domain.CarrierAdapter. Places a booking request with MSC via DCSA Booking v2.0.
func (a *MscAdapter) CreateBooking(ctx context.Context, creds domain.DecryptedCredentials, env domain.Environment, req domain.BookingRequest) (*domain.NormalizedBookingResult, error) {
	if err := a.CheckCapability(domain.CapBooking); err != nil {
		return nil, err
	}

	dcsaReq, err := a.buildDCSABookingPayload(req)
	if err != nil {
		return nil, err
	}

	resp, err := a.CreateDCSABooking(ctx, creds, env, dcsaReq)
	if err != nil {
		return nil, err
	}

	// Important MSC contract: 202 response contains ONLY carrierBookingRequestReference.
	// Status is AWAITING_CARRIER_INTAKE, NEVER marked CONFIRMED!
	return &domain.NormalizedBookingResult{
		BookingNumber:   resp.CarrierBookingRequestReference,
		CarrierSCAC:     a.CarrierSCAC,
		Status:          domain.CarrierBookingStatusAwaitingIntake,
		ConfirmationRef: "", // Not yet confirmed
	}, nil
}

// GetDCSABooking queries MSC for the current state of a booking via GET /v2/bookings/{bookingReference}.
func (a *MscAdapter) GetDCSABooking(ctx context.Context, creds domain.DecryptedCredentials, env domain.Environment, bookingRef string) (*domain.BookingResponse, error) {
	if err := a.CheckCapability(domain.CapBooking); err != nil {
		return nil, err
	}

	trimmedRef := strings.TrimSpace(bookingRef)
	if trimmedRef == "" {
		return nil, domain.NewIntegrationError(
			a.Code,
			"GET_BOOKING",
			domain.ErrCodeInvalidRequest,
			"Booking reference is required to retrieve booking details",
			http.StatusBadRequest,
			false,
			fmt.Errorf("missing booking reference"),
		)
	}

	baseURL := a.getBookingBaseURL(creds, env)
	if baseURL == "" {
		return nil, domain.NewIntegrationError(
			a.Code,
			"GET_BOOKING",
			domain.ErrCodeInvalidConfig,
			"MSC Sandbox/UAT endpoint is not configured. Configure base_url or MSC_UAT_BASE_URL.",
			http.StatusBadRequest,
			false,
			fmt.Errorf("msc sandbox endpoint unconfigured"),
		)
	}

	headers, err := a.buildBookingHeaders(creds)
	if err != nil {
		return nil, err
	}

	// Safe URL path escaping for bookingReference parameter
	escapedRef := url.PathEscape(trimmedRef)
	endpoint := fmt.Sprintf("%s/%s", MSCBookingPath, escapedRef)

	// GET allows safe transient retries (MaxRetries: 2)
	client := a.getBookingHTTPClient(baseURL, false)
	respBody, statusCode, err := client.Execute(ctx, "GET", endpoint, headers, nil)
	if err != nil {
		return nil, a.handleBookingHTTPError("GET_BOOKING", statusCode, respBody, err)
	}

	if statusCode == http.StatusOK {
		var bkg domain.BookingResponse
		if err := json.Unmarshal(respBody, &bkg); err != nil {
			return nil, domain.NewIntegrationError(
				a.Code,
				"GET_BOOKING",
				domain.ErrCodeInternal,
				fmt.Sprintf("Failed to parse MSC booking JSON response: %s", err.Error()),
				http.StatusInternalServerError,
				false,
				err,
			)
		}
		return &bkg, nil
	}

	return nil, a.handleBookingHTTPError("GET_BOOKING", statusCode, respBody, fmt.Errorf("unexpected status code: %d", statusCode))
}

// GetBooking implements domain.CarrierAdapter. Retrieves current allocation and voyage details from MSC.
func (a *MscAdapter) GetBooking(ctx context.Context, creds domain.DecryptedCredentials, env domain.Environment, bookingRef string) (*domain.NormalizedBookingResult, error) {
	bkg, err := a.GetDCSABooking(ctx, creds, env, bookingRef)
	if err != nil {
		return nil, err
	}

	return a.normalizeBookingResponse(bkg), nil
}

func (a *MscAdapter) normalizeBookingResponse(bkg *domain.BookingResponse) *domain.NormalizedBookingResult {
	// Prefer official carrierBookingReference if available; fallback to carrierBookingRequestReference
	bkgNumber := bkg.CarrierBookingReference
	if bkgNumber == "" {
		bkgNumber = bkg.CarrierBookingRequestReference
	}

	result := &domain.NormalizedBookingResult{
		BookingNumber:      bkgNumber,
		CarrierSCAC:        a.CarrierSCAC,
		Status:             bkg.BookingStatus,
		ConfirmationRef:    bkg.CarrierBookingReference,
		AmendmentStatus:    bkg.AmendedBookingStatus,
		CancellationStatus: bkg.BookingCancellationStatus,
	}

	// Extract voyage, vessel, ETD, ETA from transportPlan if present
	if len(bkg.TransportPlan) > 0 {
		var selectedLeg *domain.TransportPlanLeg
		for i := range bkg.TransportPlan {
			leg := &bkg.TransportPlan[i]
			if leg.TransportPlanStageCode == "MNC" { // Main carriage leg
				selectedLeg = leg
				break
			}
		}
		if selectedLeg == nil {
			selectedLeg = &bkg.TransportPlan[0]
		}

		result.VesselName = selectedLeg.VesselName
		result.VoyageNumber = selectedLeg.CarrierVoyageNumber

		if selectedLeg.PlannedDepartureDate != "" {
			t := domain.ParseDCSATime(selectedLeg.PlannedDepartureDate)
			if !t.IsZero() {
				result.ETD = &t
			}
		}
		if selectedLeg.PlannedArrivalDate != "" {
			t := domain.ParseDCSATime(selectedLeg.PlannedArrivalDate)
			if !t.IsZero() {
				result.ETA = &t
			}
		}
	}

	// Extract allocated container numbers
	for _, eq := range bkg.ConfirmedEquipments {
		if len(eq.EquipmentReferences) > 0 {
			result.AllocatedContainers = append(result.AllocatedContainers, eq.EquipmentReferences...)
		}
	}

	return result
}

// buildDCSAUpdatePayload constructs an official MSC UpdateBooking payload conforming to OpenAPI schema.
func (a *MscAdapter) buildDCSAUpdatePayload(req domain.AmendBookingRequest) (domain.UpdateBookingRequest, error) {
	origin := strings.ToUpper(strings.TrimSpace(req.OriginPort))
	if origin == "" {
		return domain.UpdateBookingRequest{}, domain.NewIntegrationError(
			a.Code,
			"VALIDATE_AMENDMENT",
			domain.ErrCodeInvalidRequest,
			"Origin port (POL) is mandatory for MSC booking amendment",
			http.StatusBadRequest,
			false,
			fmt.Errorf("missing origin port"),
		)
	}

	destination := strings.ToUpper(strings.TrimSpace(req.DestinationPort))
	if destination == "" {
		return domain.UpdateBookingRequest{}, domain.NewIntegrationError(
			a.Code,
			"VALIDATE_AMENDMENT",
			domain.ErrCodeInvalidRequest,
			"Destination port (POD) is mandatory for MSC booking amendment",
			http.StatusBadRequest,
			false,
			fmt.Errorf("missing destination port"),
		)
	}

	isoCode, err := NormalizeToISOEquipmentCode(req.EquipmentType)
	if err != nil {
		return domain.UpdateBookingRequest{}, domain.NewIntegrationError(
			a.Code,
			"VALIDATE_AMENDMENT",
			domain.ErrCodeInvalidRequest,
			fmt.Sprintf("Invalid equipment type %q: %s", req.EquipmentType, err.Error()),
			http.StatusBadRequest,
			false,
			err,
		)
	}

	units := req.Quantity
	if units <= 0 {
		units = 1
	}

	commodityDesc := strings.TrimSpace(req.Commodity)
	if commodityDesc == "" {
		commodityDesc = "General Cargo"
	}

	channelRef := strings.TrimSpace(req.CustomerReference)
	if channelRef == "" && req.BookingChannelReference != "" {
		channelRef = strings.TrimSpace(req.BookingChannelReference)
	}
	if len(channelRef) > 20 {
		channelRef = channelRef[:20]
	}

	agentName := "LogisticsHQ Booking Agent"
	parties := domain.DocumentPartiesReq{
		BookingAgent: domain.BookingAgent{
			PartyName: agentName,
		},
	}
	if strings.TrimSpace(req.ShipperName) != "" {
		parties.Shipper = &domain.ShipperParty{
			PartyName: strings.TrimSpace(req.ShipperName),
		}
	}
	if strings.TrimSpace(req.ConsigneeName) != "" {
		parties.Consignee = &domain.ConsigneeParty{
			PartyName: strings.TrimSpace(req.ConsigneeName),
		}
	}

	updateReq := domain.UpdateBookingRequest{
		ReceiptTypeAtOrigin:            "CY",
		DeliveryTypeAtDestination:      "CY",
		CargoMovementTypeAtOrigin:      "FCL",
		CargoMovementTypeAtDestination: "FCL",
		IsEquipmentSubstitutionAllowed: req.IsEquipmentSubstitutionAllowed,
		DocumentParties:                parties,
		RequestedEquipments: []domain.RequestedEquipmentShipper{
			{
				ISOEquipmentCode: isoCode,
				IsShipperOwned:   false,
				Units:            units,
				Commodities: []domain.Commodity{
					{
						CommodityType: commodityDesc,
					},
				},
			},
		},
		ShipmentLocations: []domain.ShipmentLocation{
			{
				LocationTypeCode: "POL",
				Location: domain.Location{
					UNLocationCode: origin,
					LocationName:   origin,
				},
			},
			{
				LocationTypeCode: "POD",
				Location: domain.Location{
					UNLocationCode: destination,
					LocationName:   destination,
				},
			},
		},
		BookingChannelReference:        channelRef,
		CarrierBookingRequestReference: strings.TrimSpace(req.CarrierBookingRequestReference),
		CarrierBookingReference:        strings.TrimSpace(req.CarrierBookingReference),
		ServiceContractReference:       strings.TrimSpace(req.ContractNumber),
		DeclaredValue:                  req.DeclaredValue,
		DeclaredValueCurrency:          strings.TrimSpace(req.DeclaredValueCurrency),
		IncoTerms:                      strings.TrimSpace(req.IncoTerms),
	}

	return updateReq, nil
}

// AmendDCSABooking submits an amendment request to MSC via PUT /v2/bookings/{bookingReference}.
func (a *MscAdapter) AmendDCSABooking(ctx context.Context, creds domain.DecryptedCredentials, env domain.Environment, bookingRef string, req domain.UpdateBookingRequest) (*domain.NormalizedAmendmentResult, error) {
	if err := a.CheckCapability(domain.CapBooking); err != nil {
		return nil, err
	}

	trimmedRef := strings.TrimSpace(bookingRef)
	if trimmedRef == "" {
		return nil, domain.NewIntegrationError(
			a.Code,
			"AMEND_BOOKING",
			domain.ErrCodeInvalidRequest,
			"Booking reference is required for amendment",
			http.StatusBadRequest,
			false,
			fmt.Errorf("missing booking reference"),
		)
	}

	// Validate required fields per MSC OpenAPI specification
	if len(req.RequestedEquipments) == 0 {
		return nil, domain.NewIntegrationError(
			a.Code,
			"AMEND_BOOKING",
			domain.ErrCodeInvalidRequest,
			"At least one requested equipment item is required for amendment",
			http.StatusBadRequest,
			false,
			fmt.Errorf("missing requestedEquipments"),
		)
	}
	if len(req.ShipmentLocations) == 0 {
		return nil, domain.NewIntegrationError(
			a.Code,
			"AMEND_BOOKING",
			domain.ErrCodeInvalidRequest,
			"At least one shipment location is required for amendment",
			http.StatusBadRequest,
			false,
			fmt.Errorf("missing shipmentLocations"),
		)
	}
	if strings.TrimSpace(req.DocumentParties.BookingAgent.PartyName) == "" {
		return nil, domain.NewIntegrationError(
			a.Code,
			"AMEND_BOOKING",
			domain.ErrCodeInvalidRequest,
			"documentParties.bookingAgent.partyName is required by MSC for amendment",
			http.StatusBadRequest,
			false,
			fmt.Errorf("missing bookingAgent partyName"),
		)
	}
	if strings.TrimSpace(req.ReceiptTypeAtOrigin) == "" || strings.TrimSpace(req.DeliveryTypeAtDestination) == "" ||
		strings.TrimSpace(req.CargoMovementTypeAtOrigin) == "" || strings.TrimSpace(req.CargoMovementTypeAtDestination) == "" {
		return nil, domain.NewIntegrationError(
			a.Code,
			"AMEND_BOOKING",
			domain.ErrCodeInvalidRequest,
			"receiptType, deliveryType, and cargoMovementType are mandatory fields in MSC UpdateBooking schema",
			http.StatusBadRequest,
			false,
			fmt.Errorf("missing receipt/delivery/movement types"),
		)
	}

	baseURL := a.getBookingBaseURL(creds, env)
	if baseURL == "" {
		return nil, domain.NewIntegrationError(
			a.Code,
			"AMEND_BOOKING",
			domain.ErrCodeInvalidConfig,
			"MSC Sandbox/UAT endpoint is not configured. Configure base_url or MSC_UAT_BASE_URL.",
			http.StatusBadRequest,
			false,
			fmt.Errorf("msc sandbox endpoint unconfigured"),
		)
	}

	headers, err := a.buildBookingHeaders(creds)
	if err != nil {
		return nil, err
	}

	bodyBytes, err := json.Marshal(req)
	if err != nil {
		return nil, domain.NewIntegrationError(
			a.Code,
			"AMEND_BOOKING",
			domain.ErrCodeInvalidRequest,
			fmt.Sprintf("Failed to serialize booking amendment request JSON: %s", err.Error()),
			http.StatusBadRequest,
			false,
			err,
		)
	}

	escapedRef := url.PathEscape(trimmedRef)
	endpoint := fmt.Sprintf("%s/%s", MSCBookingPath, escapedRef)

	// CRITICAL SAFETY RULE: Disable automatic retries for PUT amendments.
	// A network timeout after MSC receives the PUT must not trigger an automated retry.
	client := a.getBookingHTTPClient(baseURL, true)
	respBody, statusCode, err := client.Execute(ctx, "PUT", endpoint, headers, bodyBytes)
	if err != nil {
		// Network timeout or drop on PUT: uncertain outcome!
		if statusCode == 0 || ctx.Err() != nil {
			return nil, domain.NewIntegrationError(
				a.Code,
				"AMEND_BOOKING",
				domain.ErrCodeTimeout,
				"Booking amendment request encountered an uncertain network outcome or timed out. Do NOT automatically resubmit. Please verify carrier intake before re-attempting.",
				http.StatusGatewayTimeout,
				false, // Never retry automatically!
				err,
			)
		}
		return nil, a.handleBookingHTTPError("AMEND_BOOKING", statusCode, respBody, err)
	}

	if statusCode == http.StatusAccepted { // 202 Accepted
		return &domain.NormalizedAmendmentResult{
			CarrierSCAC:                    a.CarrierSCAC,
			BookingReference:               trimmedRef,
			AmendmentStatus:                "AMENDMENT_RECEIVED",
			CarrierBookingReference:        req.CarrierBookingReference,
			CarrierBookingRequestReference: req.CarrierBookingRequestReference,
			Message:                        "Amendment request accepted by MSC for processing (HTTP 202)",
		}, nil
	}

	return nil, a.handleBookingHTTPError("AMEND_BOOKING", statusCode, respBody, fmt.Errorf("unexpected status: %d", statusCode))
}

// AmendBooking implements domain.CarrierAdapter. Submits a booking amendment to MSC via PUT.
func (a *MscAdapter) AmendBooking(ctx context.Context, creds domain.DecryptedCredentials, env domain.Environment, req domain.AmendBookingRequest) (*domain.NormalizedAmendmentResult, error) {
	if err := a.CheckCapability(domain.CapBooking); err != nil {
		return nil, err
	}

	if strings.TrimSpace(req.BookingReference) == "" {
		return nil, domain.NewIntegrationError(
			a.Code,
			"AMEND_BOOKING",
			domain.ErrCodeInvalidRequest,
			"Booking reference is mandatory for amendment",
			http.StatusBadRequest,
			false,
			fmt.Errorf("missing booking reference"),
		)
	}

	dcsaReq, err := a.buildDCSAUpdatePayload(req)
	if err != nil {
		return nil, err
	}

	return a.AmendDCSABooking(ctx, creds, env, req.BookingReference, dcsaReq)
}

// CancelDCSABooking dispatches a PATCH request to /v2/bookings/{bookingReference} to cancel a booking.
func (a *MscAdapter) CancelDCSABooking(ctx context.Context, creds domain.DecryptedCredentials, env domain.Environment, bookingRef string, req domain.CancelBookingRequest) (*domain.NormalizedCancellationResult, error) {
	trimmedRef := strings.TrimSpace(bookingRef)
	if trimmedRef == "" {
		return nil, domain.NewIntegrationError(
			a.Code,
			"CANCEL_BOOKING",
			domain.ErrCodeInvalidRequest,
			"Booking reference is mandatory for MSC booking cancellation",
			http.StatusBadRequest,
			false,
			fmt.Errorf("missing booking reference"),
		)
	}

	trimmedReason := strings.TrimSpace(req.Reason)
	if trimmedReason == "" {
		return nil, domain.NewIntegrationError(
			a.Code,
			"CANCEL_BOOKING",
			domain.ErrCodeInvalidRequest,
			"Reason is mandatory for MSC booking cancellation",
			http.StatusBadRequest,
			false,
			fmt.Errorf("missing cancellation reason"),
		)
	}
	if len(trimmedReason) > 5000 {
		return nil, domain.NewIntegrationError(
			a.Code,
			"CANCEL_BOOKING",
			domain.ErrCodeInvalidRequest,
			fmt.Sprintf("Cancellation reason exceeds maximum length of 5000 characters (actual: %d)", len(trimmedReason)),
			http.StatusBadRequest,
			false,
			fmt.Errorf("cancellation reason exceeds 5000 chars"),
		)
	}
	req.Reason = trimmedReason

	baseURL := a.getBookingBaseURL(creds, env)
	if baseURL == "" {
		return nil, domain.NewIntegrationError(
			a.Code,
			"CANCEL_BOOKING",
			domain.ErrCodeInvalidConfig,
			"MSC Sandbox/UAT endpoint is not configured. Configure base_url or MSC_UAT_BASE_URL.",
			http.StatusBadRequest,
			false,
			fmt.Errorf("msc sandbox endpoint unconfigured"),
		)
	}

	headers, err := a.buildBookingHeaders(creds)
	if err != nil {
		return nil, err
	}

	bodyBytes, err := json.Marshal(req)
	if err != nil {
		return nil, domain.NewIntegrationError(
			a.Code,
			"CANCEL_BOOKING",
			domain.ErrCodeInvalidRequest,
			fmt.Sprintf("Failed to serialize booking cancellation request JSON: %s", err.Error()),
			http.StatusBadRequest,
			false,
			err,
		)
	}

	escapedRef := url.PathEscape(trimmedRef)
	endpoint := fmt.Sprintf("%s/%s", MSCBookingPath, escapedRef)

	// CRITICAL SAFETY RULE: Disable automatic retries for PATCH cancellations.
	client := a.getBookingHTTPClient(baseURL, true)
	respBody, statusCode, err := client.Execute(ctx, "PATCH", endpoint, headers, bodyBytes)
	if err != nil {
		// Network timeout or drop on PATCH: uncertain outcome!
		if statusCode == 0 || ctx.Err() != nil {
			return nil, domain.NewIntegrationError(
				a.Code,
				"CANCEL_BOOKING",
				domain.ErrCodeTimeout,
				"Booking cancellation request encountered an uncertain network outcome or timed out. Do NOT automatically resubmit. Please verify carrier intake before re-attempting.",
				http.StatusGatewayTimeout,
				false,
				err,
			)
		}
		return nil, a.handleBookingHTTPError("CANCEL_BOOKING", statusCode, respBody, err)
	}

	if statusCode == http.StatusAccepted { // HTTP 202
		return &domain.NormalizedCancellationResult{
			CarrierSCAC:        a.CarrierSCAC,
			BookingReference:   trimmedRef,
			CancellationStatus: "CANCELLATION_RECEIVED",
			Message:            "Cancellation request accepted by MSC for processing (HTTP 202)",
		}, nil
	}

	return nil, a.handleBookingHTTPError("CANCEL_BOOKING", statusCode, respBody, fmt.Errorf("unexpected status: %d", statusCode))
}

// CancelBooking implements domain.CarrierAdapter. Submits a booking cancellation to MSC via PATCH.
func (a *MscAdapter) CancelBooking(ctx context.Context, creds domain.DecryptedCredentials, env domain.Environment, req domain.CancelBookingRequestContract) (*domain.NormalizedCancellationResult, error) {
	if err := a.CheckCapability(domain.CapBooking); err != nil {
		return nil, err
	}

	if strings.TrimSpace(req.BookingReference) == "" {
		return nil, domain.NewIntegrationError(
			a.Code,
			"CANCEL_BOOKING",
			domain.ErrCodeInvalidRequest,
			"Booking reference is mandatory for cancellation",
			http.StatusBadRequest,
			false,
			fmt.Errorf("missing booking reference"),
		)
	}

	dcsaReq := domain.CancelBookingRequest{
		Reason: strings.TrimSpace(req.Reason),
	}
	if req.IsConfirmed {
		dcsaReq.BookingCancellationStatus = "CANCELLATION_RECEIVED"
	} else {
		dcsaReq.BookingStatus = "CANCELLED"
	}

	res, err := a.CancelDCSABooking(ctx, creds, env, req.BookingReference, dcsaReq)
	if err != nil {
		return nil, err
	}
	res.CarrierBookingReference = req.CarrierBookingReference
	res.CarrierBookingRequestReference = req.CarrierBookingRequestReference
	return res, nil
}

func (a *MscAdapter) handleBookingHTTPError(op string, statusCode int, respBody []byte, originalErr error) error {
	sanitizedMsg := domain.SanitizeError(originalErr)
	bodyStr := strings.TrimSpace(string(respBody))
	if len(bodyStr) > 300 {
		bodyStr = bodyStr[:300] + "..."
	}

	switch statusCode {
	case http.StatusBadRequest: // 400
		return domain.NewIntegrationError(
			a.Code,
			op,
			domain.ErrCodeInvalidRequest,
			fmt.Sprintf("MSC rejected booking request as invalid (400): %s (Details: %s)", sanitizedMsg, bodyStr),
			http.StatusBadRequest,
			false,
			originalErr,
		)
	case http.StatusUnauthorized: // 401
		return domain.NewIntegrationError(
			a.Code,
			op,
			domain.ErrCodeAuthFailed,
			"MSC Booking API authentication failed (401): invalid or unauthorized Ocp-Apim-Subscription-Key",
			http.StatusUnauthorized,
			false,
			originalErr,
		)
	case http.StatusForbidden: // 403
		return domain.NewIntegrationError(
			a.Code,
			op,
			domain.ErrCodeForbidden,
			"MSC Booking API access forbidden (403): check subscription permissions for ovconnectbooking API",
			http.StatusForbidden,
			false,
			originalErr,
		)
	case http.StatusNotFound: // 404
		return domain.NewIntegrationError(
			a.Code,
			op,
			domain.ErrCodeNotFound,
			"Booking reference not found or not yet available (MSC may still be ingesting the booking request asynchronously).",
			http.StatusNotFound,
			false,
			originalErr,
		)
	case http.StatusConflict: // 409
		return domain.NewIntegrationError(
			a.Code,
			op,
			domain.ErrCodeInvalidRequest,
			fmt.Sprintf("MSC reported conflict for booking reference (409): %s", bodyStr),
			http.StatusConflict,
			false,
			originalErr,
		)
	case http.StatusTooManyRequests: // 429
		return domain.NewIntegrationError(
			a.Code,
			op,
			domain.ErrCodeRateLimited,
			"MSC Booking API rate limit reached (429). Please retry after backoff delay.",
			http.StatusTooManyRequests,
			true,
			originalErr,
		)
	case http.StatusInternalServerError, http.StatusBadGateway, http.StatusServiceUnavailable, http.StatusGatewayTimeout:
		return domain.NewIntegrationError(
			a.Code,
			op,
			domain.ErrCodeUnavailable,
			fmt.Sprintf("MSC carrier booking server unavailable or returned server error (%d)", statusCode),
			statusCode,
			false, // Not auto-retryable for POST
			originalErr,
		)
	default:
		if originalErr != nil {
			return originalErr
		}
		return domain.NewIntegrationError(
			a.Code,
			op,
			domain.ErrCodeInternal,
			fmt.Sprintf("Unexpected MSC response status (%d): %s", statusCode, bodyStr),
			statusCode,
			false,
			fmt.Errorf("http status %d", statusCode),
		)
	}
}

// ─────────────────────────────────────────────────────────────────────────────
// MSC DCSA Commercial Schedules API v1.0 Implementation (Task 2)
// Endpoints:
// - GET /point-to-point-routes
// - GET /vessel-schedules
// - GET /port-schedules
// ─────────────────────────────────────────────────────────────────────────────

func (a *MscAdapter) getSchedulesBaseURL(creds domain.DecryptedCredentials, env domain.Environment) string {
	// 1. Connection-specific BaseURL takes highest precedence
	if creds.BaseURL != "" {
		return strings.TrimRight(creds.BaseURL, "/")
	}

	// 2. Sandbox / UAT environment isolation
	if env == domain.EnvSandbox || env == domain.EnvUAT {
		if uatBase := os.Getenv("MSC_SCHEDULES_UAT_BASE_URL"); uatBase != "" {
			return strings.TrimRight(uatBase, "/")
		}
		if uatBase := os.Getenv("MSC_UAT_BASE_URL"); uatBase != "" {
			return strings.TrimRight(uatBase, "/")
		}
		if sandboxBase := os.Getenv("MSC_SCHEDULES_SANDBOX_BASE_URL"); sandboxBase != "" {
			return strings.TrimRight(sandboxBase, "/")
		}
		if sandboxBase := os.Getenv("MSC_SANDBOX_BASE_URL"); sandboxBase != "" {
			return strings.TrimRight(sandboxBase, "/")
		}
		// Strict isolation: Sandbox requests CANNOT accidentally fall back to production URL.
		return ""
	}

	// 3. Production environment
	if envBase := os.Getenv("MSC_SCHEDULES_API_BASE_URL"); envBase != "" {
		return strings.TrimRight(envBase, "/")
	}
	if envBase := os.Getenv("MSC_API_BASE_URL"); envBase != "" {
		return strings.TrimRight(envBase, "/")
	}
	return MSCSchedulesProductionBaseURL
}

func (a *MscAdapter) getSchedulesHTTPClient(baseURL string) *httpclient.CarrierHTTPClient {
	return httpclient.NewCarrierHTTPClient(httpclient.HTTPClientConfig{
		BaseURL:        baseURL,
		Timeout:        20 * time.Second,
		MaxRetries:     2,
		InitialBackoff: 250 * time.Millisecond,
		ProviderCode:   a.Code,
	})
}

func (a *MscAdapter) handleSchedulesHTTPError(op string, statusCode int, respBody []byte, originalErr error) error {
	sanitizedMsg := domain.SanitizeError(originalErr)
	bodyStr := strings.TrimSpace(string(respBody))
	if len(bodyStr) > 300 {
		bodyStr = bodyStr[:300] + "..."
	}

	switch statusCode {
	case http.StatusBadRequest: // 400
		return domain.NewIntegrationError(
			a.Code,
			op,
			domain.ErrCodeInvalidRequest,
			fmt.Sprintf("MSC rejected schedules request as invalid (400): %s (Details: %s)", sanitizedMsg, bodyStr),
			http.StatusBadRequest,
			false,
			originalErr,
		)
	case http.StatusUnauthorized: // 401
		return domain.NewIntegrationError(
			a.Code,
			op,
			domain.ErrCodeAuthFailed,
			"MSC Commercial Schedules API authentication failed (401): invalid or missing Ocp-Apim-Subscription-Key",
			http.StatusUnauthorized,
			false,
			originalErr,
		)
	case http.StatusForbidden: // 403
		return domain.NewIntegrationError(
			a.Code,
			op,
			domain.ErrCodeForbidden,
			"MSC Commercial Schedules API access forbidden (403): check subscription permissions for commercialschedule API",
			http.StatusForbidden,
			false,
			originalErr,
		)
	case http.StatusNotFound: // 404
		return domain.NewIntegrationError(
			a.Code,
			op,
			domain.ErrCodeNotFound,
			"No commercial schedules found matching specified criteria (404).",
			http.StatusNotFound,
			false,
			originalErr,
		)
	case http.StatusTooManyRequests: // 429
		return domain.NewIntegrationError(
			a.Code,
			op,
			domain.ErrCodeRateLimited,
			"MSC Commercial Schedules API rate limit reached (429). Please retry after backoff delay.",
			http.StatusTooManyRequests,
			true,
			originalErr,
		)
	case http.StatusInternalServerError, http.StatusBadGateway, http.StatusServiceUnavailable, http.StatusGatewayTimeout:
		return domain.NewIntegrationError(
			a.Code,
			op,
			domain.ErrCodeUnavailable,
			fmt.Sprintf("MSC carrier commercial schedules server unavailable or returned error (%d)", statusCode),
			statusCode,
			true, // GET operations are idempotent and safely retryable
			originalErr,
		)
	default:
		if originalErr != nil {
			return originalErr
		}
		return domain.NewIntegrationError(
			a.Code,
			op,
			domain.ErrCodeInternal,
			fmt.Sprintf("Unexpected MSC schedules response status (%d): %s", statusCode, bodyStr),
			statusCode,
			false,
			fmt.Errorf("http status %d", statusCode),
		)
	}
}

// extractCursor parses pagination tokens from Next-Page, Cursor, or Link headers per DCSA specification.
func extractCursor(header http.Header) string {
	if header == nil {
		return ""
	}
	if c := header.Get("Next-Page"); c != "" {
		return strings.TrimSpace(c)
	}
	if c := header.Get("Cursor"); c != "" {
		return strings.TrimSpace(c)
	}
	if link := header.Get("Link"); link != "" {
		parts := strings.Split(link, ",")
		for _, part := range parts {
			if strings.Contains(part, `rel="next"`) || strings.Contains(part, `rel=next`) {
				start := strings.Index(part, "<")
				end := strings.Index(part, ">")
				if start >= 0 && end > start {
					uri := part[start+1 : end]
					if parsedURL, err := url.Parse(uri); err == nil {
						if cursor := parsedURL.Query().Get("cursor"); cursor != "" {
							return cursor
						}
					}
				}
			}
		}
	}
	return ""
}

// GetPointToPointRoutes implements DCSA Commercial Schedules v1.0 GET /point-to-point-routes.
// Handles both single-object and array-of-solutions response envelopes seamlessly.
func (a *MscAdapter) GetPointToPointRoutes(ctx context.Context, creds domain.DecryptedCredentials, env domain.Environment, req domain.PointToPointRoutesRequest) (*domain.PointToPointRoutesResult, error) {
	if err := a.CheckCapability(domain.CapCommercialSchedules); err != nil {
		return nil, err
	}

	if err := req.Validate(); err != nil {
		return nil, domain.NewIntegrationError(
			a.Code,
			"GET_P2P_ROUTES",
			domain.ErrCodeInvalidRequest,
			err.Error(),
			http.StatusBadRequest,
			false,
			err,
		)
	}

	headers, err := a.buildHeaders(creds)
	if err != nil {
		return nil, err
	}

	baseURL := a.getSchedulesBaseURL(creds, env)
	if baseURL == "" {
		return nil, domain.NewIntegrationError(
			a.Code,
			"GET_P2P_ROUTES",
			domain.ErrCodeInvalidConfig,
			"MSC Commercial Schedules Sandbox/UAT endpoint is not configured. Configure base_url in settings or MSC_SCHEDULES_UAT_BASE_URL.",
			http.StatusBadRequest,
			false,
			fmt.Errorf("unconfigured sandbox endpoint"),
		)
	}

	// Build query parameters
	q := url.Values{}
	if req.Cursor != "" {
		q.Set("cursor", req.Cursor)
	}
	if req.PlaceOfReceipt != "" {
		q.Set("placeOfReceipt", req.PlaceOfReceipt)
	}
	if req.PlaceOfDelivery != "" {
		q.Set("placeOfDelivery", req.PlaceOfDelivery)
	}
	if req.DepartureStartDate != "" {
		q.Set("departureStartDate", req.DepartureStartDate)
	}
	if req.DepartureEndDate != "" {
		q.Set("departureEndDate", req.DepartureEndDate)
	}
	if req.ArrivalStartDate != "" {
		q.Set("arrivalStartDate", req.ArrivalStartDate)
	}
	if req.ArrivalEndDate != "" {
		q.Set("arrivalEndDate", req.ArrivalEndDate)
	}
	if req.MaxTranshipment != nil {
		q.Set("maxTranshipment", fmt.Sprintf("%d", *req.MaxTranshipment))
	}
	if req.ReceiptTypeAtOrigin != "" {
		q.Set("receiptTypeAtOrigin", req.ReceiptTypeAtOrigin)
	}
	if req.DeliveryTypeAtDestination != "" {
		q.Set("deliveryTypeAtDestination", req.DeliveryTypeAtDestination)
	}
	if req.Limit > 0 {
		q.Set("limit", fmt.Sprintf("%d", req.Limit))
	} else {
		q.Set("limit", "10")
	}
	if req.CargoType != "" {
		q.Set("cargoType", req.CargoType)
	}

	path := MSCP2PRoutesPath
	if len(q) > 0 {
		path += "?" + q.Encode()
	}

	client := a.getSchedulesHTTPClient(baseURL)
	respBody, statusCode, respHeaders, err := client.ExecuteWithHeaders(ctx, http.MethodGet, path, headers, nil)
	if err != nil {
		if statusCode > 0 {
			return nil, a.handleSchedulesHTTPError("GET_P2P_ROUTES", statusCode, respBody, err)
		}
		return nil, domain.NewIntegrationError(
			a.Code,
			"GET_P2P_ROUTES",
			domain.ErrCodeUnavailable,
			fmt.Sprintf("Failed to contact MSC Commercial Schedules service: %s", domain.SanitizeError(err)),
			http.StatusBadGateway,
			true,
			err,
		)
	}

	if statusCode != http.StatusOK {
		return nil, a.handleSchedulesHTTPError("GET_P2P_ROUTES", statusCode, respBody, fmt.Errorf("http status %d", statusCode))
	}

	// Dual-Format Response Decoder:
	// MSC Commercial Schedules Swagger defines a single PointToPointResponse schema,
	// but the description notes multiple solutions may be returned in an array.
	var solutions []domain.PointToPointRouteSolution
	trimmedBody := strings.TrimSpace(string(respBody))
	if trimmedBody != "" && trimmedBody != "null" {
		if strings.HasPrefix(trimmedBody, "[") {
			// Array of solutions
			if err := json.Unmarshal(respBody, &solutions); err != nil {
				return nil, domain.NewIntegrationError(
					a.Code,
					"GET_P2P_ROUTES",
					domain.ErrCodeInternal,
					fmt.Sprintf("Failed to decode MSC Point-to-Point routes array response: %s", err.Error()),
					http.StatusInternalServerError,
					false,
					err,
				)
			}
		} else if strings.HasPrefix(trimmedBody, "{") {
			// Single solution object or wrapped solutions envelope
			var envelope struct {
				Solutions []domain.PointToPointRouteSolution `json:"solutions"`
			}
			if err := json.Unmarshal(respBody, &envelope); err == nil && len(envelope.Solutions) > 0 {
				solutions = envelope.Solutions
			} else {
				var single domain.PointToPointRouteSolution
				if err := json.Unmarshal(respBody, &single); err != nil {
					return nil, domain.NewIntegrationError(
						a.Code,
						"GET_P2P_ROUTES",
						domain.ErrCodeInternal,
						fmt.Sprintf("Failed to decode MSC Point-to-Point routes response object: %s", err.Error()),
						http.StatusInternalServerError,
						false,
						err,
					)
				}
				if single.PlaceOfReceipt.Location.UNLocationCode != "" || single.PlaceOfDelivery.Location.UNLocationCode != "" || len(single.Legs) > 0 {
					solutions = append(solutions, single)
				}
			}
		}
	}

	nextCursor := extractCursor(respHeaders)

	return &domain.PointToPointRoutesResult{
		CarrierCode:             a.Code,
		CarrierSCAC:             a.CarrierSCAC,
		Solutions:               solutions,
		TotalSolutions:          len(solutions),
		NextPageCursor:          nextCursor,
		HasMore:                 nextCursor != "",
		OriginalPlaceOfReceipt:  req.PlaceOfReceipt,
		OriginalPlaceOfDelivery: req.PlaceOfDelivery,
		QueriedAt:               time.Now().UTC(),
	}, nil
}

// GetVesselSchedules implements DCSA Commercial Schedules v1.0 GET /vessel-schedules.
// Handles schema-defined {"schedules": [...]}, direct array [...], or unwrapped single object {...}.
func (a *MscAdapter) GetVesselSchedules(ctx context.Context, creds domain.DecryptedCredentials, env domain.Environment, req domain.VesselSchedulesRequest) (*domain.VesselSchedulesResult, error) {
	if err := a.CheckCapability(domain.CapCommercialSchedules); err != nil {
		return nil, err
	}

	if err := req.Validate(); err != nil {
		return nil, domain.NewIntegrationError(
			a.Code,
			"GET_VESSEL_SCHEDULES",
			domain.ErrCodeInvalidRequest,
			err.Error(),
			http.StatusBadRequest,
			false,
			err,
		)
	}

	headers, err := a.buildHeaders(creds)
	if err != nil {
		return nil, err
	}

	baseURL := a.getSchedulesBaseURL(creds, env)
	if baseURL == "" {
		return nil, domain.NewIntegrationError(
			a.Code,
			"GET_VESSEL_SCHEDULES",
			domain.ErrCodeInvalidConfig,
			"MSC Commercial Schedules Sandbox/UAT endpoint is not configured. Configure base_url in settings or MSC_SCHEDULES_UAT_BASE_URL.",
			http.StatusBadRequest,
			false,
			fmt.Errorf("unconfigured sandbox endpoint"),
		)
	}

	// Build query parameters
	q := url.Values{}
	if req.Cursor != "" {
		q.Set("cursor", req.Cursor)
	}
	if req.VesselIMONumber != "" {
		q.Set("vesselIMONumber", req.VesselIMONumber)
	}
	if req.VesselName != "" {
		q.Set("vesselName", req.VesselName)
	}
	if req.CarrierServiceCode != "" {
		q.Set("carrierServiceCode", req.CarrierServiceCode)
	}
	if req.UniversalServiceReference != "" {
		q.Set("universalServiceReference", req.UniversalServiceReference)
	}
	if req.CarrierVoyageNumber != "" {
		q.Set("carrierVoyageNumber", req.CarrierVoyageNumber)
	}
	if req.UniversalVoyageReference != "" {
		q.Set("universalVoyageReference", req.UniversalVoyageReference)
	}
	if req.UNLocationCode != "" {
		q.Set("UNLocationCode", req.UNLocationCode)
	}
	if req.FacilitySMDGCode != "" {
		q.Set("facilitySMDGCode", req.FacilitySMDGCode)
	}
	if req.VesselOperatorCarrierCode != "" {
		q.Set("vesselOperatorCarrierCode", req.VesselOperatorCarrierCode)
	}
	if req.StartDate != "" {
		q.Set("startDate", req.StartDate)
	}
	if req.EndDate != "" {
		q.Set("endDate", req.EndDate)
	}
	if req.Limit > 0 {
		q.Set("limit", fmt.Sprintf("%d", req.Limit))
	} else {
		q.Set("limit", "10")
	}

	path := MSCVesselSchedulesPath
	if len(q) > 0 {
		path += "?" + q.Encode()
	}

	client := a.getSchedulesHTTPClient(baseURL)
	respBody, statusCode, respHeaders, err := client.ExecuteWithHeaders(ctx, http.MethodGet, path, headers, nil)
	if err != nil {
		if statusCode > 0 {
			return nil, a.handleSchedulesHTTPError("GET_VESSEL_SCHEDULES", statusCode, respBody, err)
		}
		return nil, domain.NewIntegrationError(
			a.Code,
			"GET_VESSEL_SCHEDULES",
			domain.ErrCodeUnavailable,
			fmt.Sprintf("Failed to contact MSC Commercial Schedules service: %s", domain.SanitizeError(err)),
			http.StatusBadGateway,
			true,
			err,
		)
	}

	if statusCode != http.StatusOK {
		return nil, a.handleSchedulesHTTPError("GET_VESSEL_SCHEDULES", statusCode, respBody, fmt.Errorf("http status %d", statusCode))
	}

	// Multi-Shape Decoder:
	// Schema defines {"schedules": [CommercialServiceSchedule]},
	// but examples show unwrapped single CommercialServiceSchedule or array of them.
	var schedules []domain.CommercialServiceSchedule
	trimmedBody := strings.TrimSpace(string(respBody))
	if trimmedBody != "" && trimmedBody != "null" {
		var wrapper struct {
			Schedules []domain.CommercialServiceSchedule `json:"schedules"`
		}
		if err := json.Unmarshal(respBody, &wrapper); err == nil && len(wrapper.Schedules) > 0 {
			schedules = wrapper.Schedules
		} else if strings.HasPrefix(trimmedBody, "[") {
			if err := json.Unmarshal(respBody, &schedules); err != nil {
				return nil, domain.NewIntegrationError(
					a.Code,
					"GET_VESSEL_SCHEDULES",
					domain.ErrCodeInternal,
					fmt.Sprintf("Failed to decode MSC vessel schedules array response: %s", err.Error()),
					http.StatusInternalServerError,
					false,
					err,
				)
			}
		} else if strings.HasPrefix(trimmedBody, "{") {
			var single domain.CommercialServiceSchedule
			if err := json.Unmarshal(respBody, &single); err != nil {
				return nil, domain.NewIntegrationError(
					a.Code,
					"GET_VESSEL_SCHEDULES",
					domain.ErrCodeInternal,
					fmt.Sprintf("Failed to decode MSC vessel schedules object response: %s", err.Error()),
					http.StatusInternalServerError,
					false,
					err,
				)
			}
			if single.CarrierServiceCode != "" || len(single.VesselSchedules) > 0 {
				schedules = append(schedules, single)
			}
		}
	}

	nextCursor := extractCursor(respHeaders)

	return &domain.VesselSchedulesResult{
		CarrierCode:    a.Code,
		CarrierSCAC:    a.CarrierSCAC,
		Schedules:      schedules,
		TotalSchedules: len(schedules),
		NextPageCursor: nextCursor,
		HasMore:        nextCursor != "",
		QueriedAt:      time.Now().UTC(),
	}, nil
}

// GetPortSchedules implements DCSA Commercial Schedules v1.0 GET /port-schedules.
// Handles both []PortSchedule array and single PortSchedule object response shapes.
func (a *MscAdapter) GetPortSchedules(ctx context.Context, creds domain.DecryptedCredentials, env domain.Environment, req domain.PortSchedulesRequest) (*domain.PortSchedulesResult, error) {
	if err := a.CheckCapability(domain.CapCommercialSchedules); err != nil {
		return nil, err
	}

	if err := req.Validate(); err != nil {
		return nil, domain.NewIntegrationError(
			a.Code,
			"GET_PORT_SCHEDULES",
			domain.ErrCodeInvalidRequest,
			err.Error(),
			http.StatusBadRequest,
			false,
			err,
		)
	}

	headers, err := a.buildHeaders(creds)
	if err != nil {
		return nil, err
	}

	baseURL := a.getSchedulesBaseURL(creds, env)
	if baseURL == "" {
		return nil, domain.NewIntegrationError(
			a.Code,
			"GET_PORT_SCHEDULES",
			domain.ErrCodeInvalidConfig,
			"MSC Commercial Schedules Sandbox/UAT endpoint is not configured. Configure base_url in settings or MSC_SCHEDULES_UAT_BASE_URL.",
			http.StatusBadRequest,
			false,
			fmt.Errorf("unconfigured sandbox endpoint"),
		)
	}

	// Build query parameters
	q := url.Values{}
	if req.Cursor != "" {
		q.Set("cursor", req.Cursor)
	}
	if req.UNLocationCode != "" {
		q.Set("UNLocationCode", req.UNLocationCode)
	}
	if req.Date != "" {
		q.Set("date", req.Date)
	}
	if req.Limit > 0 {
		q.Set("limit", fmt.Sprintf("%d", req.Limit))
	} else {
		q.Set("limit", "10")
	}

	path := MSCPortSchedulesPath
	if len(q) > 0 {
		path += "?" + q.Encode()
	}

	client := a.getSchedulesHTTPClient(baseURL)
	respBody, statusCode, respHeaders, err := client.ExecuteWithHeaders(ctx, http.MethodGet, path, headers, nil)
	if err != nil {
		if statusCode > 0 {
			return nil, a.handleSchedulesHTTPError("GET_PORT_SCHEDULES", statusCode, respBody, err)
		}
		return nil, domain.NewIntegrationError(
			a.Code,
			"GET_PORT_SCHEDULES",
			domain.ErrCodeUnavailable,
			fmt.Sprintf("Failed to contact MSC Commercial Schedules service: %s", domain.SanitizeError(err)),
			http.StatusBadGateway,
			true,
			err,
		)
	}

	if statusCode != http.StatusOK {
		return nil, a.handleSchedulesHTTPError("GET_PORT_SCHEDULES", statusCode, respBody, fmt.Errorf("http status %d", statusCode))
	}

	// Dual-Format Response Decoder:
	// Schema defines []PortSchedule, but examples show single object or array.
	var portSchedules []domain.PortSchedule
	trimmedBody := strings.TrimSpace(string(respBody))
	if trimmedBody != "" && trimmedBody != "null" {
		if strings.HasPrefix(trimmedBody, "[") {
			if err := json.Unmarshal(respBody, &portSchedules); err != nil {
				return nil, domain.NewIntegrationError(
					a.Code,
					"GET_PORT_SCHEDULES",
					domain.ErrCodeInternal,
					fmt.Sprintf("Failed to decode MSC port schedules array response: %s", err.Error()),
					http.StatusInternalServerError,
					false,
					err,
				)
			}
		} else if strings.HasPrefix(trimmedBody, "{") {
			var single domain.PortSchedule
			if err := json.Unmarshal(respBody, &single); err != nil {
				return nil, domain.NewIntegrationError(
					a.Code,
					"GET_PORT_SCHEDULES",
					domain.ErrCodeInternal,
					fmt.Sprintf("Failed to decode MSC port schedules object response: %s", err.Error()),
					http.StatusInternalServerError,
					false,
					err,
				)
			}
			if single.Location.UNLocationCode != "" || len(single.VesselSchedules) > 0 {
				portSchedules = append(portSchedules, single)
			}
		}
	}

	nextCursor := extractCursor(respHeaders)

	return &domain.PortSchedulesResult{
		CarrierCode:        a.Code,
		CarrierSCAC:        a.CarrierSCAC,
		UNLocationCode:     req.UNLocationCode,
		Date:               req.Date,
		Schedules:          portSchedules,
		TotalPortSchedules: len(portSchedules),
		NextPageCursor:     nextCursor,
		HasMore:            nextCursor != "",
		QueriedAt:          time.Now().UTC(),
	}, nil
}

func (a *MscAdapter) getOperationalSchedulesBaseURL(creds domain.DecryptedCredentials, env domain.Environment) string {
	if creds.BaseURL != "" {
		return strings.TrimRight(creds.BaseURL, "/")
	}
	if env == domain.EnvSandbox || env == domain.EnvUAT {
		if uatBase := os.Getenv("MSC_OPERATIONAL_SCHEDULES_UAT_BASE_URL"); uatBase != "" {
			return strings.TrimRight(uatBase, "/")
		}
		if sandboxBase := os.Getenv("MSC_OPERATIONAL_SCHEDULES_SANDBOX_BASE_URL"); sandboxBase != "" {
			return strings.TrimRight(sandboxBase, "/")
		}
		if generalUAT := os.Getenv("MSC_UAT_BASE_URL"); generalUAT != "" {
			return strings.TrimRight(generalUAT, "/")
		}
		if generalSandbox := os.Getenv("MSC_SANDBOX_BASE_URL"); generalSandbox != "" {
			return strings.TrimRight(generalSandbox, "/")
		}
		return ""
	}
	if envBase := os.Getenv("MSC_OPERATIONAL_SCHEDULES_BASE_URL"); envBase != "" {
		return strings.TrimRight(envBase, "/")
	}
	return MSCOperationalSchedulesProductionBaseURL
}

func (a *MscAdapter) getOperationalSchedulesHTTPClient(baseURL string) *httpclient.CarrierHTTPClient {
	return httpclient.NewCarrierHTTPClient(httpclient.HTTPClientConfig{
		BaseURL:        baseURL,
		Timeout:        15 * time.Second,
		MaxRetries:     2,
		InitialBackoff: 200 * time.Millisecond,
		ProviderCode:   a.Code,
	})
}

func (a *MscAdapter) handleOperationalSchedulesHTTPError(op string, statusCode int, respBody []byte, originalErr error) error {
	sanitizedMsg := domain.SanitizeError(originalErr)
	bodyStr := strings.TrimSpace(string(respBody))
	if len(bodyStr) > 400 {
		bodyStr = bodyStr[:400] + "..."
	}

	// Attempt to unmarshal DCSA #/components/schemas/Error
	var dcsaErr domain.OperationalDCSAError
	var detailMsg string
	if err := json.Unmarshal(respBody, &dcsaErr); err == nil && dcsaErr.StatusCode > 0 {
		var detailParts []string
		if dcsaErr.StatusCodeMessage != nil && strings.TrimSpace(*dcsaErr.StatusCodeMessage) != "" {
			detailParts = append(detailParts, *dcsaErr.StatusCodeMessage)
		}
		for _, d := range dcsaErr.Errors {
			var dPart string
			if d.Property != nil && *d.Property != "" {
				dPart += fmt.Sprintf("property '%s': ", *d.Property)
			}
			if d.ErrorCodeMessage != nil && *d.ErrorCodeMessage != "" {
				dPart += *d.ErrorCodeMessage
			} else if d.ErrorCodeText != "" {
				dPart += d.ErrorCodeText
			}
			if dPart != "" {
				detailParts = append(detailParts, dPart)
			}
		}
		if len(detailParts) > 0 {
			detailMsg = strings.Join(detailParts, "; ")
		}
		if dcsaErr.ProviderCorrelationReference != nil && *dcsaErr.ProviderCorrelationReference != "" {
			detailMsg += fmt.Sprintf(" (Correlation: %s)", *dcsaErr.ProviderCorrelationReference)
		}
	}

	switch statusCode {
	case http.StatusBadRequest: // 400
		userMsg := fmt.Sprintf("MSC rejected operational schedules request as invalid (400): %s", sanitizedMsg)
		if detailMsg != "" {
			userMsg = fmt.Sprintf("MSC rejected operational schedules request as invalid (400): %s", detailMsg)
		} else if bodyStr != "" {
			userMsg = fmt.Sprintf("MSC rejected operational schedules request as invalid (400): %s", bodyStr)
		}
		return domain.NewIntegrationError(
			a.Code,
			op,
			domain.ErrCodeInvalidRequest,
			userMsg,
			http.StatusBadRequest,
			false,
			originalErr,
		)
	case http.StatusUnauthorized: // 401
		return domain.NewIntegrationError(
			a.Code,
			op,
			domain.ErrCodeAuthFailed,
			"MSC Operational Vessel Schedule API authentication failed (401): invalid or missing Ocp-Apim-Subscription-Key",
			http.StatusUnauthorized,
			false,
			originalErr,
		)
	case http.StatusForbidden: // 403
		return domain.NewIntegrationError(
			a.Code,
			op,
			domain.ErrCodeForbidden,
			"MSC Operational Vessel Schedule API access forbidden (403): check subscription permissions for vesselschedule v3.0 API",
			http.StatusForbidden,
			false,
			originalErr,
		)
	case http.StatusNotFound: // 404
		return domain.NewIntegrationError(
			a.Code,
			op,
			domain.ErrCodeNotFound,
			"No operational vessel schedules found matching specified criteria (404).",
			http.StatusNotFound,
			false,
			originalErr,
		)
	case http.StatusTooManyRequests: // 429
		return domain.NewIntegrationError(
			a.Code,
			op,
			domain.ErrCodeRateLimited,
			"MSC Operational Vessel Schedule API rate limit reached (429). Please retry after backoff delay.",
			http.StatusTooManyRequests,
			true,
			originalErr,
		)
	case http.StatusInternalServerError, http.StatusBadGateway, http.StatusServiceUnavailable, http.StatusGatewayTimeout:
		msg := fmt.Sprintf("MSC carrier operational schedules server unavailable or returned error (%d)", statusCode)
		if detailMsg != "" {
			msg = fmt.Sprintf("MSC carrier operational schedules server error (%d): %s", statusCode, detailMsg)
		}
		return domain.NewIntegrationError(
			a.Code,
			op,
			domain.ErrCodeUnavailable,
			msg,
			statusCode,
			true, // GET operations are idempotent and safely retryable
			originalErr,
		)
	default:
		if originalErr != nil {
			return originalErr
		}
		return domain.NewIntegrationError(
			a.Code,
			op,
			domain.ErrCodeInternal,
			fmt.Sprintf("Unexpected MSC operational schedules response status (%d): %s", statusCode, bodyStr),
			statusCode,
			false,
			fmt.Errorf("http status %d", statusCode),
		)
	}
}

// GetOperationalVesselSchedules implements DCSA Operational Vessel Schedule v1.0 GET /service-schedules.
// Handles server-generated cursor pagination strictly: when cursor is present, it must be the ONLY query parameter.
func (a *MscAdapter) GetOperationalVesselSchedules(ctx context.Context, creds domain.DecryptedCredentials, env domain.Environment, req domain.OperationalVesselSchedulesRequest) (*domain.OperationalVesselSchedulesResult, error) {
	if err := a.CheckCapability(domain.CapOperationalVesselSchedules); err != nil {
		return nil, err
	}

	if err := req.Validate(); err != nil {
		return nil, err
	}

	headers, err := a.buildHeaders(creds)
	if err != nil {
		return nil, err
	}

	baseURL := a.getOperationalSchedulesBaseURL(creds, env)
	if baseURL == "" {
		return nil, domain.NewIntegrationError(
			a.Code,
			"GET_OPERATIONAL_VESSEL_SCHEDULES",
			domain.ErrCodeInvalidConfig,
			"MSC Operational Vessel Schedules Sandbox/UAT endpoint is not configured. Configure base_url in settings or MSC_OPERATIONAL_SCHEDULES_UAT_BASE_URL.",
			http.StatusBadRequest,
			false,
			fmt.Errorf("unconfigured sandbox endpoint"),
		)
	}

	// Build query parameters strictly per DCSA OVS specification
	q := url.Values{}
	if req.Cursor != "" {
		// CRITICAL RULE: When cursor is supplied, it must be the ONLY query parameter.
		q.Set("cursor", req.Cursor)
	} else {
		if req.VesselIMONumber != "" {
			q.Set("vesselIMONumber", req.VesselIMONumber)
		}
		if req.VesselName != "" {
			q.Set("vesselName", req.VesselName)
		}
		if req.CarrierServiceCode != "" {
			q.Set("carrierServiceCode", req.CarrierServiceCode)
		}
		if req.UniversalServiceReference != "" {
			q.Set("universalServiceReference", req.UniversalServiceReference)
		}
		if req.StartDate != "" {
			q.Set("startDate", req.StartDate)
		}
		if req.EndDate != "" {
			q.Set("endDate", req.EndDate)
		}
		if req.Limit > 0 {
			q.Set("limit", fmt.Sprintf("%d", req.Limit))
		}
	}

	path := MSCOperationalServiceSchedulesPath
	if len(q) > 0 {
		path += "?" + q.Encode()
	}

	client := a.getOperationalSchedulesHTTPClient(baseURL)
	respBody, statusCode, respHeaders, err := client.ExecuteWithHeaders(ctx, http.MethodGet, path, headers, nil)
	if err != nil {
		if statusCode > 0 {
			return nil, a.handleOperationalSchedulesHTTPError("GET_OPERATIONAL_VESSEL_SCHEDULES", statusCode, respBody, err)
		}
		return nil, domain.NewIntegrationError(
			a.Code,
			"GET_OPERATIONAL_VESSEL_SCHEDULES",
			domain.ErrCodeUnavailable,
			fmt.Sprintf("Failed to contact MSC Operational Vessel Schedules service: %s", domain.SanitizeError(err)),
			http.StatusBadGateway,
			true,
			err,
		)
	}

	if statusCode != http.StatusOK {
		return nil, a.handleOperationalSchedulesHTTPError("GET_OPERATIONAL_VESSEL_SCHEDULES", statusCode, respBody, fmt.Errorf("http status %d", statusCode))
	}

	// Multi-Shape Decoder:
	// Swagger defines an array of ServiceScheduleResponse: []ServiceScheduleResponse
	// Also safely handles unwrapped single object or {"schedules": [...]} envelope defensively.
	var schedules []domain.OperationalServiceScheduleResponse
	trimmedBody := strings.TrimSpace(string(respBody))
	if trimmedBody != "" && trimmedBody != "null" {
		if strings.HasPrefix(trimmedBody, "[") {
			if err := json.Unmarshal(respBody, &schedules); err != nil {
				return nil, domain.NewIntegrationError(
					a.Code,
					"GET_OPERATIONAL_VESSEL_SCHEDULES",
					domain.ErrCodeInternal,
					fmt.Sprintf("Failed to decode MSC operational vessel schedules array response: %s", err.Error()),
					http.StatusInternalServerError,
					false,
					err,
				)
			}
		} else if strings.HasPrefix(trimmedBody, "{") {
			var wrapper struct {
				Schedules []domain.OperationalServiceScheduleResponse `json:"schedules"`
			}
			if err := json.Unmarshal(respBody, &wrapper); err == nil && len(wrapper.Schedules) > 0 {
				schedules = wrapper.Schedules
			} else {
				var single domain.OperationalServiceScheduleResponse
				if err := json.Unmarshal(respBody, &single); err != nil {
					return nil, domain.NewIntegrationError(
						a.Code,
						"GET_OPERATIONAL_VESSEL_SCHEDULES",
						domain.ErrCodeInternal,
						fmt.Sprintf("Failed to decode MSC operational vessel schedules object response: %s", err.Error()),
						http.StatusInternalServerError,
						false,
						err,
					)
				}
				if single.CarrierServiceCode != "" || len(single.VesselSchedules) > 0 {
					schedules = append(schedules, single)
				}
			}
		}
	}

	nextCursor := extractCursor(respHeaders)

	return &domain.OperationalVesselSchedulesResult{
		CarrierCode:    a.Code,
		CarrierSCAC:    a.CarrierSCAC,
		Schedules:      schedules,
		TotalSchedules: len(schedules),
		NextPageCursor: nextCursor,
		HasMore:        nextCursor != "",
		QueriedAt:      time.Now().UTC(),
	}, nil
}

// ======================================================================
// DCSA Just-in-Time (JIT) API v1.0 Implementation
// ======================================================================

// getJitBaseURL resolves the JIT base URL based on environment or custom settings.
func (a *MscAdapter) getJitBaseURL(creds domain.DecryptedCredentials, env domain.Environment) string {
	if urlVal, ok := creds.ExtraOptions["jit_base_url"].(string); ok && strings.TrimSpace(urlVal) != "" {
		return strings.TrimRight(strings.TrimSpace(urlVal), "/")
	}
	if creds.BaseURL != "" {
		return strings.TrimRight(strings.TrimSpace(creds.BaseURL), "/")
	}
	if env == domain.EnvSandbox || env == domain.EnvUAT {
		if envURL := os.Getenv("MSC_JIT_UAT_BASE_URL"); envURL != "" {
			return strings.TrimRight(strings.TrimSpace(envURL), "/")
		}
	}
	if envURL := os.Getenv("MSC_JIT_BASE_URL"); envURL != "" {
		return strings.TrimRight(strings.TrimSpace(envURL), "/")
	}
	return MSCJitProductionBaseURL
}

// getJitVersion resolves the version segment to use in route templates (defaulting to "1").
func (a *MscAdapter) getJitVersion(creds domain.DecryptedCredentials) string {
	if v, ok := creds.ExtraOptions["jit_version"].(string); ok && strings.TrimSpace(v) != "" {
		return strings.TrimSpace(v)
	}
	if envV := os.Getenv("MSC_JIT_VERSION"); envV != "" {
		return strings.TrimSpace(envV)
	}
	return MSCJitDefaultVersion
}

// getJitRouteFamily returns the route template convention: "JIT_FIRST" (Family B, default), "VERSION_FIRST" (Family A), or "FLAT".
func (a *MscAdapter) getJitRouteFamily(creds domain.DecryptedCredentials) string {
	if rf, ok := creds.ExtraOptions["jit_route_family"].(string); ok && strings.TrimSpace(rf) != "" {
		return strings.ToUpper(strings.TrimSpace(rf))
	}
	if envRF := os.Getenv("MSC_JIT_ROUTE_FAMILY"); envRF != "" {
		return strings.ToUpper(strings.TrimSpace(envRF))
	}
	return "JIT_FIRST" // Default to Family B (JitVersion120New convention)
}

// buildJitEventsPath returns the path for GET /events according to the active route family.
func (a *MscAdapter) buildJitEventsPath(creds domain.DecryptedCredentials) string {
	family := a.getJitRouteFamily(creds)
	v := a.getJitVersion(creds)
	switch family {
	case "VERSION_FIRST":
		return fmt.Sprintf("/v%s/Jit/events", v)
	case "FLAT":
		return "/events"
	default: // "JIT_FIRST"
		return fmt.Sprintf("/Jit/v%s/events", v)
	}
}

// buildJitLatestPath returns the path for GET /last/{unLocationCode} according to the active route family.
func (a *MscAdapter) buildJitLatestPath(creds domain.DecryptedCredentials, unLocationCode string) string {
	family := a.getJitRouteFamily(creds)
	v := a.getJitVersion(creds)
	switch family {
	case "VERSION_FIRST":
		return fmt.Sprintf("/v%s/Jit/last/%s", v, url.PathEscape(unLocationCode))
	case "FLAT":
		return fmt.Sprintf("/last/%s", url.PathEscape(unLocationCode))
	default: // "JIT_FIRST"
		return fmt.Sprintf("/Jit/v%s/last/%s", v, url.PathEscape(unLocationCode))
	}
}

// buildJitTimestampsPath returns the path for POST /timestamps according to the active route family.
func (a *MscAdapter) buildJitTimestampsPath(creds domain.DecryptedCredentials) string {
	family := a.getJitRouteFamily(creds)
	v := a.getJitVersion(creds)
	switch family {
	case "VERSION_FIRST":
		return fmt.Sprintf("/v%s/Jit/timestamps", v)
	case "FLAT":
		return "/timestamps"
	default: // "JIT_FIRST"
		return fmt.Sprintf("/Jit/v%s/timestamps", v)
	}
}

func (a *MscAdapter) getJitHTTPClient(baseURL string) *httpclient.CarrierHTTPClient {
	timeout := 20 * time.Second
	if tStr := os.Getenv("MSC_JIT_TIMEOUT_SECONDS"); tStr != "" {
		if tSec, err := strconv.Atoi(tStr); err == nil && tSec > 0 {
			timeout = time.Duration(tSec) * time.Second
		}
	}

	return httpclient.NewCarrierHTTPClient(httpclient.HTTPClientConfig{
		BaseURL:        baseURL,
		Timeout:        timeout,
		MaxRetries:     2,
		InitialBackoff: 250 * time.Millisecond,
		ProviderCode:   a.Code,
	})
}

func (a *MscAdapter) getJitWriteHTTPClient(baseURL string) *httpclient.CarrierHTTPClient {
	timeout := 30 * time.Second
	if tStr := os.Getenv("MSC_JIT_WRITE_TIMEOUT_SECONDS"); tStr != "" {
		if tSec, err := strconv.Atoi(tStr); err == nil && tSec > 0 {
			timeout = time.Duration(tSec) * time.Second
		}
	}

	// CRITICAL: DisableRetries: true ensures write requests are NEVER automatically retried
	return httpclient.NewCarrierHTTPClient(httpclient.HTTPClientConfig{
		BaseURL:        baseURL,
		Timeout:        timeout,
		DisableRetries: true,
		ProviderCode:   a.Code,
	})
}

func (a *MscAdapter) handleJitHTTPError(operation string, statusCode int, respBody []byte, err error) error {
	var prob domain.JitProblemDetails
	if len(respBody) > 0 {
		_ = json.Unmarshal(respBody, &prob)
	}

	detail := ""
	if prob.Detail != nil && *prob.Detail != "" {
		detail = *prob.Detail
	} else if prob.Title != nil && *prob.Title != "" {
		detail = *prob.Title
	} else if len(respBody) > 0 {
		detail = string(respBody)
	}

	switch statusCode {
	case http.StatusBadRequest:
		msg := "MSC JIT API rejected request as invalid (400)"
		if detail != "" {
			msg = fmt.Sprintf("%s: %s", msg, detail)
		}
		return domain.NewIntegrationError(a.Code, operation, domain.ErrCodeInvalidRequest, msg, statusCode, false, err)
	case http.StatusUnauthorized:
		return domain.NewIntegrationError(a.Code, operation, domain.ErrCodeAuthFailed, "MSC JIT authentication failed (401). Verify Ocp-Apim-Subscription-Key.", statusCode, false, err)
	case http.StatusForbidden:
		return domain.NewIntegrationError(a.Code, operation, domain.ErrCodeForbidden, "MSC JIT access forbidden (403). Account lacks permission for JIT operations.", statusCode, false, err)
	case http.StatusNotFound:
		msg := "MSC JIT resource not found (404)"
		if detail != "" {
			msg = fmt.Sprintf("%s: %s", msg, detail)
		}
		return domain.NewIntegrationError(a.Code, operation, domain.ErrCodeNotFound, msg, statusCode, false, err)
	case http.StatusTooManyRequests:
		return domain.NewIntegrationError(a.Code, operation, domain.ErrCodeRateLimited, "MSC JIT rate limit exceeded (429). Please retry later.", statusCode, true, err)
	case http.StatusGatewayTimeout:
		msg := "MSC JIT gateway timeout (504)"
		if detail != "" {
			msg = fmt.Sprintf("%s: %s", msg, detail)
		}
		return domain.NewIntegrationError(a.Code, operation, "AMBIGUOUS_TIMEOUT", msg, statusCode, false, err)
	default:
		msg := fmt.Sprintf("MSC JIT gateway returned error (%d)", statusCode)
		if detail != "" {
			msg = fmt.Sprintf("%s: %s", msg, detail)
		}
		return domain.NewIntegrationError(a.Code, operation, domain.ErrCodeInternal, msg, statusCode, statusCode >= 500, err)
	}
}

// GetJitEvents implements DCSA Just-in-Time v1.0 GET /events.
func (a *MscAdapter) GetJitEvents(ctx context.Context, creds domain.DecryptedCredentials, env domain.Environment, req domain.JitEventsRequest) (*domain.JitEventsResult, error) {
	if err := a.CheckCapability(domain.CapJustInTime); err != nil {
		return nil, err
	}

	if err := req.Validate(); err != nil {
		return nil, err
	}

	headers, err := a.buildHeaders(creds)
	if err != nil {
		return nil, err
	}

	baseURL := a.getJitBaseURL(creds, env)
	q := url.Values{}

	if req.TransportCallID != "" {
		q.Set("transportCallId", req.TransportCallID)
	}
	if req.VesselIMONumber != "" {
		q.Set("vesselImoNumber", req.VesselIMONumber)
	}
	if req.CarrierExportVoyageNumber != "" {
		q.Set("carrierExportVoyageNumber", req.CarrierExportVoyageNumber)
	}
	if req.UNLocationCode != "" {
		q.Set("unLocationCode", req.UNLocationCode)
	}
	if req.CarrierServiceCode != "" {
		q.Set("carrierServiceCode", req.CarrierServiceCode)
	}
	if req.OperationsEventTypeCode != "" {
		q.Set("operationsEventTypeCode", req.OperationsEventTypeCode)
	}
	if req.EventCreatedDateTime != "" {
		q.Set("eventCreatedDateTime", req.EventCreatedDateTime)
	}
	if req.EventClassifierCode != "" {
		q.Set("eventClassifierCode", req.EventClassifierCode)
	}
	if req.Limit > 0 {
		q.Set("limit", strconv.Itoa(int(req.Limit)))
	}
	if req.Cursor != "" {
		q.Set("cursor", req.Cursor)
	}
	if req.APIVersion != "" {
		q.Set("api-version", req.APIVersion)
	}

	path := a.buildJitEventsPath(creds)
	if len(q) > 0 {
		path += "?" + q.Encode()
	}

	client := a.getJitHTTPClient(baseURL)
	respBody, statusCode, _, err := client.ExecuteWithHeaders(ctx, http.MethodGet, path, headers, nil)
	if err != nil {
		if statusCode > 0 {
			return nil, a.handleJitHTTPError("GET_JIT_EVENTS", statusCode, respBody, err)
		}
		return nil, domain.NewIntegrationError(a.Code, "GET_JIT_EVENTS", domain.ErrCodeUnavailable, "Failed to connect to MSC JIT gateway", http.StatusBadGateway, true, err)
	}

	var events domain.JitEvents
	if err := json.Unmarshal(respBody, &events); err != nil {
		var rawEvents []domain.BerthEvent
		if errArray := json.Unmarshal(respBody, &rawEvents); errArray == nil {
			events.BerthEvents = rawEvents
		} else {
			var wrapper struct {
				Value domain.JitEvents `json:"value"`
			}
			if err2 := json.Unmarshal(respBody, &wrapper); err2 == nil && len(wrapper.Value.BerthEvents) > 0 {
				events = wrapper.Value
			} else {
				return nil, domain.NewIntegrationError(a.Code, "GET_JIT_EVENTS", domain.ErrCodeInternal, fmt.Sprintf("Failed to decode MSC JIT events response: %v", err), http.StatusInternalServerError, false, err)
			}
		}
	}

	return &domain.JitEventsResult{
		Header:      events.Header,
		BerthEvents: events.BerthEvents,
		RawJSON:     respBody,
		RetrievedAt: time.Now().UTC(),
	}, nil
}

// GetLatestJitEventsByPort implements DCSA Just-in-Time v1.0 GET /last/{unLocationCode}.
func (a *MscAdapter) GetLatestJitEventsByPort(ctx context.Context, creds domain.DecryptedCredentials, env domain.Environment, req domain.LatestJitEventsRequest) (*domain.JitEventsResult, error) {
	if err := a.CheckCapability(domain.CapJustInTime); err != nil {
		return nil, err
	}

	if err := req.Validate(); err != nil {
		return nil, err
	}

	headers, err := a.buildHeaders(creds)
	if err != nil {
		return nil, err
	}

	baseURL := a.getJitBaseURL(creds, env)
	q := url.Values{}

	if req.Limit > 0 {
		q.Set("limit", strconv.Itoa(int(req.Limit)))
	}
	if req.Cursor != "" {
		q.Set("cursor", req.Cursor)
	}
	if req.APIVersion != "" {
		q.Set("api-version", req.APIVersion)
	}

	path := a.buildJitLatestPath(creds, req.UNLocationCode)
	if len(q) > 0 {
		path += "?" + q.Encode()
	}

	client := a.getJitHTTPClient(baseURL)
	respBody, statusCode, _, err := client.ExecuteWithHeaders(ctx, http.MethodGet, path, headers, nil)
	if err != nil {
		if statusCode > 0 {
			return nil, a.handleJitHTTPError("GET_LATEST_JIT_EVENTS", statusCode, respBody, err)
		}
		return nil, domain.NewIntegrationError(a.Code, "GET_LATEST_JIT_EVENTS", domain.ErrCodeUnavailable, "Failed to connect to MSC JIT gateway", http.StatusBadGateway, true, err)
	}

	var events domain.JitEvents
	if err := json.Unmarshal(respBody, &events); err != nil {
		var rawEvents []domain.BerthEvent
		if errArray := json.Unmarshal(respBody, &rawEvents); errArray == nil {
			events.BerthEvents = rawEvents
		} else {
			var wrapper struct {
				Value domain.JitEvents `json:"value"`
			}
			if err2 := json.Unmarshal(respBody, &wrapper); err2 == nil && len(wrapper.Value.BerthEvents) > 0 {
				events = wrapper.Value
			} else {
				return nil, domain.NewIntegrationError(a.Code, "GET_LATEST_JIT_EVENTS", domain.ErrCodeInternal, fmt.Sprintf("Failed to decode MSC latest JIT events response: %v", err), http.StatusInternalServerError, false, err)
			}
		}
	}

	return &domain.JitEventsResult{
		Header:      events.Header,
		BerthEvents: events.BerthEvents,
		RawJSON:     respBody,
		RetrievedAt: time.Now().UTC(),
	}, nil
}

// SubmitJitTimestamp implements DCSA Just-in-Time v1.0 POST /timestamps.
// Executes a state-mutating write operation with DisableRetries: true to prevent duplicate operational milestone submissions.
func (a *MscAdapter) SubmitJitTimestamp(ctx context.Context, creds domain.DecryptedCredentials, env domain.Environment, req domain.SubmitJitTimestampRequest) (*domain.SubmitJitTimestampResult, error) {
	if err := a.CheckCapability(domain.CapJustInTime); err != nil {
		return nil, err
	}

	if err := req.Validate(); err != nil {
		return nil, err
	}

	headers, err := a.buildHeaders(creds)
	if err != nil {
		return nil, err
	}
	headers["Content-Type"] = "application/json"

	baseURL := a.getJitBaseURL(creds, env)
	path := a.buildJitTimestampsPath(creds)
	if req.APIVersion != "" {
		path += "?api-version=" + url.QueryEscape(req.APIVersion)
	}

	bodyBytes, err := json.Marshal(req)
	if err != nil {
		return nil, domain.NewIntegrationError(a.Code, "SUBMIT_JIT_TIMESTAMP", domain.ErrCodeInvalidRequest, fmt.Sprintf("Failed to serialize JIT timestamp request: %v", err), http.StatusBadRequest, false, err)
	}

	// Write client with DisableRetries: true
	client := a.getJitWriteHTTPClient(baseURL)
	respBody, statusCode, _, err := client.ExecuteWithHeaders(ctx, http.MethodPost, path, headers, bodyBytes)
	if err != nil {
		if statusCode > 0 {
			return nil, a.handleJitHTTPError("SUBMIT_JIT_TIMESTAMP", statusCode, respBody, err)
		}
		return nil, domain.NewIntegrationError(a.Code, "SUBMIT_JIT_TIMESTAMP", domain.ErrCodeUnavailable, "Failed to submit timestamp to MSC JIT gateway (ambiguous state; will not auto-retry)", http.StatusBadGateway, false, err)
	}

	result := &domain.SubmitJitTimestampResult{
		Status:      "SUCCESS",
		StatusCode:  statusCode,
		Message:     "Operational timestamp submitted successfully",
		RawResponse: respBody,
		SubmittedAt: time.Now().UTC(),
	}

	if len(respBody) > 0 {
		var prob domain.JitProblemDetails
		if err := json.Unmarshal(respBody, &prob); err == nil && prob.Title != nil {
			result.ProblemDetails = &prob
			if prob.Detail != nil {
				result.Message = *prob.Detail
			} else {
				result.Message = *prob.Title
			}
		}
	}

	return result, nil
}

// ======================================================================
// MSC Contract Rates API v1.0 Implementation
// ======================================================================

// getContractRatesBaseURL resolves the Contract Rates base URL based on environment or custom settings.
func (a *MscAdapter) getContractRatesBaseURL(creds domain.DecryptedCredentials, env domain.Environment) string {
	if urlVal, ok := creds.ExtraOptions["contract_rates_base_url"].(string); ok && strings.TrimSpace(urlVal) != "" {
		return strings.TrimRight(strings.TrimSpace(urlVal), "/")
	}
	if creds.BaseURL != "" {
		return strings.TrimRight(strings.TrimSpace(creds.BaseURL), "/")
	}
	if env == domain.EnvSandbox || env == domain.EnvUAT {
		if envURL := os.Getenv("MSC_CONTRACT_RATES_UAT_BASE_URL"); envURL != "" {
			return strings.TrimRight(strings.TrimSpace(envURL), "/")
		}
	}
	if envURL := os.Getenv("MSC_CONTRACT_RATES_BASE_URL"); envURL != "" {
		return strings.TrimRight(strings.TrimSpace(envURL), "/")
	}
	return MSCContractRatesProductionBaseURL
}

func (a *MscAdapter) getContractRatesHTTPClient(baseURL string) *httpclient.CarrierHTTPClient {
	timeout := 20 * time.Second
	if tStr := os.Getenv("MSC_CONTRACT_RATES_TIMEOUT_SECONDS"); tStr != "" {
		if tSec, err := strconv.Atoi(tStr); err == nil && tSec > 0 {
			timeout = time.Duration(tSec) * time.Second
		}
	}

	return httpclient.NewCarrierHTTPClient(httpclient.HTTPClientConfig{
		BaseURL:        baseURL,
		Timeout:        timeout,
		MaxRetries:     2,
		InitialBackoff: 250 * time.Millisecond,
		ProviderCode:   a.Code,
	})
}

func (a *MscAdapter) handleContractRatesHTTPError(operation string, statusCode int, respBody []byte, err error) error {
	detail := ""
	if len(respBody) > 0 {
		var validationIssues []domain.MscValidationIssue
		if errIssues := json.Unmarshal(respBody, &validationIssues); errIssues == nil && len(validationIssues) > 0 {
			var issueStrs []string
			for _, iss := range validationIssues {
				if iss.PropertyName != "" {
					issueStrs = append(issueStrs, fmt.Sprintf("%s: %s", iss.PropertyName, iss.ErrorMessage))
				} else if iss.ErrorMessage != "" {
					issueStrs = append(issueStrs, iss.ErrorMessage)
				}
			}
			if len(issueStrs) > 0 {
				detail = strings.Join(issueStrs, "; ")
			}
		} else {
			var singleIssue domain.MscValidationIssue
			if errSingle := json.Unmarshal(respBody, &singleIssue); errSingle == nil && (singleIssue.PropertyName != "" || singleIssue.ErrorMessage != "") {
				if singleIssue.PropertyName != "" {
					detail = fmt.Sprintf("%s: %s", singleIssue.PropertyName, singleIssue.ErrorMessage)
				} else {
					detail = singleIssue.ErrorMessage
				}
			} else {
				detail = string(respBody)
			}
		}
	}

	switch statusCode {
	case http.StatusBadRequest:
		msg := "MSC Contract Rates API rejected request as invalid (400)"
		if detail != "" {
			msg = fmt.Sprintf("%s: %s", msg, detail)
		}
		return domain.NewIntegrationError(a.Code, operation, domain.ErrCodeInvalidRequest, msg, statusCode, false, err)
	case http.StatusUnauthorized:
		return domain.NewIntegrationError(a.Code, operation, domain.ErrCodeAuthFailed, "MSC Contract Rates authentication failed (401). Verify Ocp-Apim-Subscription-Key.", statusCode, false, err)
	case http.StatusForbidden:
		return domain.NewIntegrationError(a.Code, operation, domain.ErrCodeForbidden, "MSC Contract Rates access forbidden (403). Account lacks permission for Contract Rates operations.", statusCode, false, err)
	case http.StatusNotFound:
		msg := "MSC Contract Rates resource not found (404)"
		if detail != "" {
			msg = fmt.Sprintf("%s: %s", msg, detail)
		}
		return domain.NewIntegrationError(a.Code, operation, domain.ErrCodeNotFound, msg, statusCode, false, err)
	case http.StatusUnprocessableEntity: // 422
		msg := "MSC Contract Rates unprocessable entity (422)"
		if detail != "" {
			msg = fmt.Sprintf("%s: %s", msg, detail)
		}
		return domain.NewIntegrationError(a.Code, operation, domain.ErrCodeInvalidRequest, msg, statusCode, false, err)
	case 424: // Failed Dependency
		msg := "MSC Contract Rates dependency failure (424)"
		if detail != "" {
			msg = fmt.Sprintf("%s: %s", msg, detail)
		}
		return domain.NewIntegrationError(a.Code, operation, domain.ErrCodeUnavailable, msg, statusCode, true, err)
	case http.StatusTooManyRequests: // 429
		return domain.NewIntegrationError(a.Code, operation, domain.ErrCodeRateLimited, "MSC Contract Rates rate limit exceeded (429). Please retry later.", statusCode, true, err)
	case http.StatusGatewayTimeout: // 504
		msg := "MSC Contract Rates gateway timeout (504)"
		if detail != "" {
			msg = fmt.Sprintf("%s: %s", msg, detail)
		}
		return domain.NewIntegrationError(a.Code, operation, "AMBIGUOUS_TIMEOUT", msg, statusCode, false, err)
	default:
		msg := fmt.Sprintf("MSC Contract Rates gateway returned error (%d)", statusCode)
		if detail != "" {
			msg = fmt.Sprintf("%s: %s", msg, detail)
		}
		return domain.NewIntegrationError(a.Code, operation, domain.ErrCodeInternal, msg, statusCode, statusCode >= 500, err)
	}
}

// GetMscContractRates queries the official MSC Contract Rates API (v1.0 GET /mscOffer).
func (a *MscAdapter) GetMscContractRates(ctx context.Context, creds domain.DecryptedCredentials, env domain.Environment, query domain.MscContractRateQuery) (*domain.MscCustomerOfferResult, error) {
	if err := a.CheckCapability(domain.CapContractRates); err != nil {
		return nil, err
	}

	trimmedQuery, err := domain.ValidateMscContractRateQuery(query)
	if err != nil {
		return nil, domain.NewIntegrationError(a.Code, "GET_MSC_CONTRACT_RATES", domain.ErrCodeInvalidRequest, err.Error(), http.StatusBadRequest, false, err)
	}

	headers, err := a.buildHeaders(creds)
	if err != nil {
		return nil, err
	}

	baseURL := a.getContractRatesBaseURL(creds, env)
	q := url.Values{}
	q.Set("offerReference", trimmedQuery.OfferReference)
	q.Set("rateHolderCode", trimmedQuery.RateHolderCode)
	q.Set("reason", trimmedQuery.Reason)

	path := MSCContractRatesPath + "?" + q.Encode()

	client := a.getContractRatesHTTPClient(baseURL)
	respBody, statusCode, _, err := client.ExecuteWithHeaders(ctx, http.MethodGet, path, headers, nil)
	if err != nil {
		if statusCode > 0 {
			return nil, a.handleContractRatesHTTPError("GET_MSC_CONTRACT_RATES", statusCode, respBody, err)
		}
		return nil, domain.NewIntegrationError(a.Code, "GET_MSC_CONTRACT_RATES", domain.ErrCodeUnavailable, "Failed to connect to MSC Contract Rates gateway", http.StatusBadGateway, true, err)
	}

	result, err := domain.ParseMscOfferResponse(respBody)
	if err != nil {
		return nil, domain.NewIntegrationError(a.Code, "GET_MSC_CONTRACT_RATES", domain.ErrCodeInternal, fmt.Sprintf("Failed to parse MSC Contract Rates response: %v", err), http.StatusInternalServerError, false, err)
	}
	result.RawJSON = respBody

	return result, nil
}

// GetContractRates fulfills the standard CarrierAdapter interface for confidential contract rate queries.
func (a *MscAdapter) GetContractRates(ctx context.Context, creds domain.DecryptedCredentials, env domain.Environment, req domain.ContractRateRequest) ([]domain.NormalizedCarrierRate, error) {
	if err := a.CheckCapability(domain.CapContractRates); err != nil {
		return nil, err
	}

	offerRef := strings.TrimSpace(req.ContractNumber)
	rateHolder := strings.TrimSpace(req.AccountID)
	reason := "RateInquiry"

	if offerRef == "" {
		return nil, domain.NewIntegrationError(a.Code, "GET_CONTRACT_RATES", domain.ErrCodeInvalidRequest, "ContractNumber (offerReference) is required for MSC Contract Rates inquiry", http.StatusBadRequest, false, nil)
	}
	if rateHolder == "" {
		return nil, domain.NewIntegrationError(a.Code, "GET_CONTRACT_RATES", domain.ErrCodeInvalidRequest, "AccountID (rateHolderCode) is required for MSC Contract Rates inquiry", http.StatusBadRequest, false, nil)
	}

	result, err := a.GetMscContractRates(ctx, creds, env, domain.MscContractRateQuery{
		OfferReference: offerRef,
		RateHolderCode: rateHolder,
		Reason:         reason,
	})
	if err != nil {
		return nil, err
	}

	return NormalizeMscOfferRates(a.CarrierSCAC, result.Offers, req), nil
}

// NormalizeMscOfferRates maps raw MSC Customer Offer domain objects into canonical NormalizedCarrierRate structs.
// It handles multi-currency isolation safely, ensuring charges with differing currencies are not blindly summed.
func NormalizeMscOfferRates(carrierSCAC string, offers []domain.MscCustomerOffer, req domain.ContractRateRequest) []domain.NormalizedCarrierRate {
	normalized := make([]domain.NormalizedCarrierRate, 0, len(offers))

	for _, offer := range offers {
		originPort := req.OriginPort
		if len(offer.PortsOfLoading) > 0 && offer.PortsOfLoading[0].UnCode != "" {
			originPort = offer.PortsOfLoading[0].UnCode
		} else if len(offer.Origins) > 0 && offer.Origins[0].UnCode != "" {
			originPort = offer.Origins[0].UnCode
		}

		destPort := req.DestinationPort
		if len(offer.PortsOfDischarge) > 0 && offer.PortsOfDischarge[0].UnCode != "" {
			destPort = offer.PortsOfDischarge[0].UnCode
		} else if len(offer.Destinations) > 0 && offer.Destinations[0].UnCode != "" {
			destPort = offer.Destinations[0].UnCode
		}

		equipType := req.EquipmentType
		if len(offer.ContainerSpecifications) > 0 && offer.ContainerSpecifications[0].SizeAndType != "" {
			equipType = offer.ContainerSpecifications[0].SizeAndType
		}

		validFrom := time.Now().UTC()
		if offer.ValidFrom != nil && *offer.ValidFrom != "" {
			if t := domain.ParseDCSATime(*offer.ValidFrom); !t.IsZero() {
				validFrom = t
			}
		}
		validUntil := validFrom.AddDate(0, 1, 0)
		if offer.ValidTo != nil && *offer.ValidTo != "" {
			if t := domain.ParseDCSATime(*offer.ValidTo); !t.IsZero() {
				validUntil = t
			}
		}

		freeDays := 0
		if offer.ContainerRentalFreeDays != nil {
			freeDays = *offer.ContainerRentalFreeDays
		}

		// Detect base currency from FrtCurrency or accessorial charges
		baseCurrency := offer.FrtCurrency
		if baseCurrency == "" {
			for _, charge := range offer.AccessorialCharges {
				for _, r := range charge.Rates {
					if r.CalculationMethod != nil && r.CalculationMethod.Currency != "" {
						baseCurrency = r.CalculationMethod.Currency
						break
					}
				}
				if baseCurrency != "" {
					break
				}
			}
		}
		if baseCurrency == "" {
			baseCurrency = "USD"
		}

		oceanFreight := offer.FrtAmount
		var originCharges float64
		var destCharges float64

		// Sum accessorial charges strictly matching baseCurrency to preserve currency boundaries
		for _, charge := range offer.AccessorialCharges {
			for _, r := range charge.Rates {
				rateCurrency := ""
				rateAmount := r.Amount
				if r.CalculationMethod != nil {
					rateCurrency = r.CalculationMethod.Currency
					if rateAmount == 0 && r.CalculationMethod.Amount > 0 {
						rateAmount = r.CalculationMethod.Amount
					}
				}
				if rateCurrency == "" {
					rateCurrency = baseCurrency
				}

				if rateCurrency == baseCurrency {
					switch strings.ToUpper(charge.Applicability) {
					case "ATORIGIN":
						originCharges += rateAmount
					case "ATDESTINATION":
						destCharges += rateAmount
					case "ASFREIGHT":
						if oceanFreight == 0 {
							oceanFreight += rateAmount
						}
					default:
						if strings.ToUpper(charge.Group) == "OCEAN" && oceanFreight == 0 {
							oceanFreight += rateAmount
						}
					}
				}
			}
		}

		totalBuy := oceanFreight + originCharges + destCharges
		if totalBuy == 0 && offer.TotalAmountPerEquipment != nil && *offer.TotalAmountPerEquipment > 0 {
			totalBuy = *offer.TotalAmountPerEquipment
		}

		rateID := offer.Reference
		if rateID == "" {
			rateID = fmt.Sprintf("MSC-CR-%d", time.Now().UnixNano())
		}

		normalized = append(normalized, domain.NormalizedCarrierRate{
			RateID:             rateID,
			CarrierSCAC:        carrierSCAC,
			CarrierName:        "Mediterranean Shipping Company",
			OriginPort:         originPort,
			DestinationPort:    destPort,
			EquipmentType:      equipType,
			Currency:           baseCurrency,
			OceanFreight:       oceanFreight,
			OriginCharges:      originCharges,
			DestinationCharges: destCharges,
			TotalBuyPrice:      totalBuy,
			TransitDays:        0, // MSC Contract Rates provides pricing validity rather than transit timetable
			FreeDays:           freeDays,
			ValidFrom:          validFrom,
			ValidUntil:         validUntil,
			IsContractRate:     true,
		})
	}

	return normalized
}

// =============================================================================
// MSC Referential API v1.0 Implementation
// =============================================================================

type mscReferentialErrorItem struct {
	Property string `json:"property"`
	Value    string `json:"Value"`
	Message  string `json:"message"`
}

type mscReferentialErrorResponse struct {
	StatusCode int                       `json:"statusCode"`
	Message    string                    `json:"message"`
	Errors     []mscReferentialErrorItem `json:"errors"`
}

func (a *MscAdapter) getReferentialBaseURL(creds domain.DecryptedCredentials, env domain.Environment) string {
	if urlVal, ok := creds.ExtraOptions["referential_base_url"].(string); ok && strings.TrimSpace(urlVal) != "" {
		return strings.TrimRight(strings.TrimSpace(urlVal), "/")
	}
	if creds.BaseURL != "" {
		return strings.TrimRight(strings.TrimSpace(creds.BaseURL), "/")
	}
	if env == domain.EnvSandbox || env == domain.EnvUAT {
		if envURL := os.Getenv("MSC_REFERENTIAL_UAT_BASE_URL"); envURL != "" {
			return strings.TrimRight(strings.TrimSpace(envURL), "/")
		}
	}
	if envURL := os.Getenv("MSC_REFERENTIAL_BASE_URL"); envURL != "" {
		return strings.TrimRight(strings.TrimSpace(envURL), "/")
	}
	return MSCReferentialProductionBaseURL
}

func (a *MscAdapter) getReferentialHTTPClient(baseURL string) *httpclient.CarrierHTTPClient {
	timeout := 20 * time.Second
	if tStr := os.Getenv("MSC_REFERENTIAL_TIMEOUT_SECONDS"); tStr != "" {
		if tSec, err := strconv.Atoi(tStr); err == nil && tSec > 0 {
			timeout = time.Duration(tSec) * time.Second
		}
	}

	return httpclient.NewCarrierHTTPClient(httpclient.HTTPClientConfig{
		BaseURL:        baseURL,
		Timeout:        timeout,
		MaxRetries:     2,
		InitialBackoff: 250 * time.Millisecond,
		ProviderCode:   a.Code,
	})
}

func (a *MscAdapter) handleReferentialHTTPError(operation string, statusCode int, respBody []byte, err error) error {
	detail := ""
	if len(respBody) > 0 {
		var errResp mscReferentialErrorResponse
		if unmarshalErr := json.Unmarshal(respBody, &errResp); unmarshalErr == nil && (errResp.Message != "" || len(errResp.Errors) > 0) {
			if len(errResp.Errors) > 0 {
				var errStrs []string
				for _, it := range errResp.Errors {
					if it.Property != "" && it.Message != "" {
						errStrs = append(errStrs, fmt.Sprintf("%s: %s", it.Property, it.Message))
					} else if it.Message != "" {
						errStrs = append(errStrs, it.Message)
					}
				}
				if len(errStrs) > 0 {
					if errResp.Message != "" {
						detail = fmt.Sprintf("%s (%s)", errResp.Message, strings.Join(errStrs, "; "))
					} else {
						detail = strings.Join(errStrs, "; ")
					}
				} else {
					detail = errResp.Message
				}
			} else {
				detail = errResp.Message
			}
		} else {
			var errItems []mscReferentialErrorItem
			if unmarshalItemsErr := json.Unmarshal(respBody, &errItems); unmarshalItemsErr == nil && len(errItems) > 0 {
				var errStrs []string
				for _, it := range errItems {
					if it.Property != "" && it.Message != "" {
						errStrs = append(errStrs, fmt.Sprintf("%s: %s", it.Property, it.Message))
					} else if it.Message != "" {
						errStrs = append(errStrs, it.Message)
					}
				}
				if len(errStrs) > 0 {
					detail = strings.Join(errStrs, "; ")
				}
			} else {
				detail = string(respBody)
			}
		}
	}

	switch statusCode {
	case http.StatusBadRequest:
		msg := "MSC Referential API rejected request as invalid (400)"
		if detail != "" {
			msg = fmt.Sprintf("%s: %s", msg, detail)
		}
		return domain.NewIntegrationError(a.Code, operation, domain.ErrCodeInvalidRequest, msg, statusCode, false, err)
	case http.StatusUnauthorized:
		return domain.NewIntegrationError(a.Code, operation, domain.ErrCodeAuthFailed, "MSC Referential authentication failed (401). Verify Ocp-Apim-Subscription-Key.", statusCode, false, err)
	case http.StatusForbidden:
		msg := "MSC Referential access forbidden (403)"
		if detail != "" {
			msg = fmt.Sprintf("%s: %s", msg, detail)
		}
		return domain.NewIntegrationError(a.Code, operation, domain.ErrCodeForbidden, msg, statusCode, false, err)
	case http.StatusNotFound:
		msg := "MSC Referential resource not found (404)"
		if detail != "" {
			msg = fmt.Sprintf("%s: %s", msg, detail)
		}
		return domain.NewIntegrationError(a.Code, operation, domain.ErrCodeNotFound, msg, statusCode, false, err)
	case http.StatusTooManyRequests:
		return domain.NewIntegrationError(a.Code, operation, domain.ErrCodeRateLimited, "MSC Referential rate limit exceeded (429). Please retry later.", statusCode, true, err)
	case http.StatusGatewayTimeout:
		msg := "MSC Referential gateway timeout (504)"
		if detail != "" {
			msg = fmt.Sprintf("%s: %s", msg, detail)
		}
		return domain.NewIntegrationError(a.Code, operation, "AMBIGUOUS_TIMEOUT", msg, statusCode, false, err)
	default:
		msg := fmt.Sprintf("MSC Referential gateway returned error (%d)", statusCode)
		if detail != "" {
			msg = fmt.Sprintf("%s: %s", msg, detail)
		}
		return domain.NewIntegrationError(a.Code, operation, domain.ErrCodeInternal, msg, statusCode, statusCode >= 500, err)
	}
}

// GetEquipmentActivityCodes queries the official MSC Referential API (v1.0 GET /equipment-activity-codes).
func (a *MscAdapter) GetEquipmentActivityCodes(ctx context.Context, creds domain.DecryptedCredentials, env domain.Environment) ([]domain.EquipmentActivityCode, error) {
	if err := a.CheckCapability(domain.CapReferential); err != nil {
		return nil, err
	}

	headers, err := a.buildHeaders(creds)
	if err != nil {
		return nil, err
	}

	baseURL := a.getReferentialBaseURL(creds, env)
	client := a.getReferentialHTTPClient(baseURL)

	respBody, statusCode, _, err := client.ExecuteWithHeaders(ctx, http.MethodGet, MSCEquipmentActivityCodesPath, headers, nil)
	if err != nil {
		if statusCode > 0 {
			return nil, a.handleReferentialHTTPError("GET_EQUIPMENT_ACTIVITY_CODES", statusCode, respBody, err)
		}
		return nil, domain.NewIntegrationError(a.Code, "GET_EQUIPMENT_ACTIVITY_CODES", domain.ErrCodeUnavailable, "Failed to connect to MSC Referential gateway", http.StatusBadGateway, true, err)
	}

	return domain.ParseEquipmentActivityCodesResponse(respBody)
}

// GetVessels queries the official MSC Referential API (v1.0 GET /vessels).
// Requires exactly one query parameter: vesselName, vesselImoNumber, or vesselCallSign.
func (a *MscAdapter) GetVessels(ctx context.Context, creds domain.DecryptedCredentials, env domain.Environment, query domain.VesselQuery) ([]domain.Vessel, error) {
	if err := a.CheckCapability(domain.CapReferential); err != nil {
		return nil, err
	}

	trimmedQuery, err := domain.ValidateVesselQuery(query)
	if err != nil {
		return nil, err
	}

	headers, err := a.buildHeaders(creds)
	if err != nil {
		return nil, err
	}

	q := url.Values{}
	if trimmedQuery.VesselName != "" {
		q.Set("vesselName", trimmedQuery.VesselName)
	} else if trimmedQuery.VesselImoNumber != "" {
		q.Set("vesselImoNumber", trimmedQuery.VesselImoNumber)
	} else if trimmedQuery.VesselCallSign != "" {
		q.Set("vesselCallSign", trimmedQuery.VesselCallSign)
	}

	path := MSCVesselsPath + "?" + q.Encode()

	baseURL := a.getReferentialBaseURL(creds, env)
	client := a.getReferentialHTTPClient(baseURL)

	respBody, statusCode, _, err := client.ExecuteWithHeaders(ctx, http.MethodGet, path, headers, nil)
	if err != nil {
		if statusCode > 0 {
			return nil, a.handleReferentialHTTPError("GET_VESSELS", statusCode, respBody, err)
		}
		return nil, domain.NewIntegrationError(a.Code, "GET_VESSELS", domain.ErrCodeUnavailable, "Failed to connect to MSC Referential gateway", http.StatusBadGateway, true, err)
	}

	return domain.ParseVesselsResponse(respBody)
}

// GetUNLocationCodes queries the official MSC Referential API (v1.0 GET /unlocationcodes).
// Requires a valid 5-character UN/LOCODE (e.g. "USNYC").
func (a *MscAdapter) GetUNLocationCodes(ctx context.Context, creds domain.DecryptedCredentials, env domain.Environment, unLocode string) ([]domain.UNLocationCode, error) {
	if err := a.CheckCapability(domain.CapReferential); err != nil {
		return nil, err
	}

	validCode, err := domain.ValidateUNLocationCodeQuery(unLocode)
	if err != nil {
		return nil, err
	}

	headers, err := a.buildHeaders(creds)
	if err != nil {
		return nil, err
	}

	q := url.Values{}
	q.Set("UNLocationCode", validCode)
	path := MSCUNLocationCodesPath + "?" + q.Encode()

	baseURL := a.getReferentialBaseURL(creds, env)
	client := a.getReferentialHTTPClient(baseURL)

	respBody, statusCode, _, err := client.ExecuteWithHeaders(ctx, http.MethodGet, path, headers, nil)
	if err != nil {
		if statusCode > 0 {
			return nil, a.handleReferentialHTTPError("GET_UNLOCATION_CODES", statusCode, respBody, err)
		}
		return nil, domain.NewIntegrationError(a.Code, "GET_UNLOCATION_CODES", domain.ErrCodeUnavailable, "Failed to connect to MSC Referential gateway", http.StatusBadGateway, true, err)
	}

	return domain.ParseUNLocationCodesResponse(respBody)
}

// GetHarmonizedSystemCodes queries the official MSC Referential API (v1.0 GET /harmonizedsystemcodes).
// Requires a valid 6-digit HS code (e.g. "010121").
func (a *MscAdapter) GetHarmonizedSystemCodes(ctx context.Context, creds domain.DecryptedCredentials, env domain.Environment, hsCode string) ([]domain.HarmonizedSystemCode, error) {
	if err := a.CheckCapability(domain.CapReferential); err != nil {
		return nil, err
	}

	validCode, err := domain.ValidateHarmonizedSystemCodeQuery(hsCode)
	if err != nil {
		return nil, err
	}

	headers, err := a.buildHeaders(creds)
	if err != nil {
		return nil, err
	}

	q := url.Values{}
	q.Set("harmonizedSystemCode", validCode)
	path := MSCHarmonizedSystemCodesPath + "?" + q.Encode()

	baseURL := a.getReferentialBaseURL(creds, env)
	client := a.getReferentialHTTPClient(baseURL)

	respBody, statusCode, _, err := client.ExecuteWithHeaders(ctx, http.MethodGet, path, headers, nil)
	if err != nil {
		if statusCode > 0 {
			return nil, a.handleReferentialHTTPError("GET_HARMONIZED_SYSTEM_CODES", statusCode, respBody, err)
		}
		return nil, domain.NewIntegrationError(a.Code, "GET_HARMONIZED_SYSTEM_CODES", domain.ErrCodeUnavailable, "Failed to connect to MSC Referential gateway", http.StatusBadGateway, true, err)
	}

	return domain.ParseHarmonizedSystemCodesResponse(respBody)
}

// =============================================================================
// MSC Reporting API v1.0 Implementation
// =============================================================================

func (a *MscAdapter) getReportingBaseURL(creds domain.DecryptedCredentials, env domain.Environment) string {
	if creds.BaseURL != "" {
		return strings.TrimRight(strings.TrimSpace(creds.BaseURL), "/")
	}
	if env == domain.EnvSandbox || env == domain.EnvUAT {
		if envURL := os.Getenv("MSC_REPORTING_UAT_BASE_URL"); envURL != "" {
			return strings.TrimRight(strings.TrimSpace(envURL), "/")
		}
	}
	if envURL := os.Getenv("MSC_REPORTING_BASE_URL"); envURL != "" {
		return strings.TrimRight(strings.TrimSpace(envURL), "/")
	}
	return MSCReportingProductionBaseURL
}

func (a *MscAdapter) getReportingHTTPClient(baseURL string) *httpclient.CarrierHTTPClient {
	timeout := 20 * time.Second
	if tStr := os.Getenv("MSC_REPORTING_TIMEOUT_SECONDS"); tStr != "" {
		if tSec, err := strconv.Atoi(tStr); err == nil && tSec > 0 {
			timeout = time.Duration(tSec) * time.Second
		}
	}

	return httpclient.NewCarrierHTTPClient(httpclient.HTTPClientConfig{
		BaseURL:        baseURL,
		Timeout:        timeout,
		MaxRetries:     2,
		InitialBackoff: 250 * time.Millisecond,
		ProviderCode:   a.Code,
	})
}

func (a *MscAdapter) handleReportingHTTPError(operation string, statusCode int, respBody []byte, err error) error {
	detail := ""
	if len(respBody) > 0 {
		var errResp domain.MSCReportError
		if unmarshalErr := json.Unmarshal(respBody, &errResp); unmarshalErr == nil && len(errResp.Errors) > 0 {
			var errStrs []string
			for _, it := range errResp.Errors {
				if it.Reason != "" && it.Message != "" {
					errStrs = append(errStrs, fmt.Sprintf("[%s] %s", it.Reason, it.Message))
				} else if it.Message != "" {
					errStrs = append(errStrs, it.Message)
				}
			}
			if len(errStrs) > 0 {
				detail = strings.Join(errStrs, "; ")
			}
		} else {
			detail = string(respBody)
		}
	}

	switch statusCode {
	case http.StatusBadRequest:
		msg := "MSC Reporting API rejected request as invalid (400)"
		if detail != "" {
			msg = fmt.Sprintf("%s: %s", msg, detail)
		}
		return domain.NewIntegrationError(a.Code, operation, domain.ErrCodeInvalidRequest, msg, statusCode, false, err)
	case http.StatusUnauthorized:
		return domain.NewIntegrationError(a.Code, operation, domain.ErrCodeAuthFailed, "MSC Reporting authentication failed (401). Verify Ocp-Apim-Subscription-Key.", statusCode, false, err)
	case http.StatusForbidden:
		msg := "MSC Reporting access forbidden (403)"
		if detail != "" {
			msg = fmt.Sprintf("%s: %s", msg, detail)
		}
		return domain.NewIntegrationError(a.Code, operation, domain.ErrCodeForbidden, msg, statusCode, false, err)
	case http.StatusNotFound:
		msg := "MSC Reporting resource not found (404)"
		if detail != "" {
			msg = fmt.Sprintf("%s: %s", msg, detail)
		}
		return domain.NewIntegrationError(a.Code, operation, domain.ErrCodeNotFound, msg, statusCode, false, err)
	case http.StatusTooManyRequests:
		return domain.NewIntegrationError(a.Code, operation, domain.ErrCodeRateLimited, "MSC Reporting rate limit exceeded (429)", statusCode, true, err)
	case http.StatusBadGateway, http.StatusServiceUnavailable, http.StatusGatewayTimeout:
		msg := fmt.Sprintf("MSC Reporting upstream gateway error (%d)", statusCode)
		if detail != "" {
			msg = fmt.Sprintf("%s: %s", msg, detail)
		}
		return domain.NewIntegrationError(a.Code, operation, domain.ErrCodeUnavailable, msg, statusCode, true, err)
	default:
		msg := fmt.Sprintf("MSC Reporting unexpected status code (%d)", statusCode)
		if detail != "" {
			msg = fmt.Sprintf("%s: %s", msg, detail)
		}
		return domain.NewIntegrationError(a.Code, operation, domain.ErrCodeInternal, msg, statusCode, false, err)
	}
}

// SupportsProviderReporting declares that MSC natively supports programmatic self-service reporting.
func (a *MscAdapter) SupportsProviderReporting() bool {
	return true
}

// GetConsumptionReport retrieves transactional consumption metrics and quota usage from MSC Reporting API v1.0.
func (a *MscAdapter) GetConsumptionReport(ctx context.Context, creds domain.DecryptedCredentials, env domain.Environment, filter domain.ConsumptionFilter) (*domain.NormalizedConsumptionReport, error) {
	if err := a.CheckCapability(domain.CapReporting); err != nil {
		return nil, err
	}

	if err := filter.Validate(); err != nil {
		return nil, err
	}

	headers, err := a.buildHeaders(creds)
	if err != nil {
		return nil, err
	}

	baseURL := a.getReportingBaseURL(creds, env)
	client := a.getReportingHTTPClient(baseURL)

	var reqPath string
	if filter.Period == domain.PeriodCustom {
		// Custom date range: GET /report?StartDate=...&EndDate=...
		queryParams := url.Values{}
		queryParams.Set("StartDate", filter.StartDate)
		queryParams.Set("EndDate", filter.EndDate)
		reqPath = fmt.Sprintf("%s?%s", MSCReportPath, queryParams.Encode())
	} else {
		// Predefined period: GET /report/{Date}
		// In MSC Swagger, path parameter {Date} corresponds to 1=Today, 2=Yesterday, 3=CurrentWeek, 4=LastWeek, 5=CurrentMonth, 6=LastMonth
		code, _, ok := filter.Period.ToMSCPredefinedCode()
		if !ok {
			return nil, domain.NewIntegrationError(a.Code, "GET_CONSUMPTION_REPORT", domain.ErrCodeInvalidRequest, fmt.Sprintf("Unsupported predefined period: %s", filter.Period), http.StatusBadRequest, false, nil)
		}
		reqPath = fmt.Sprintf("%s/%s", MSCReportPath, code)
	}

	respBody, statusCode, _, err := client.ExecuteWithHeaders(ctx, http.MethodGet, reqPath, headers, nil)
	if err != nil {
		if statusCode > 0 {
			return nil, a.handleReportingHTTPError("GET_CONSUMPTION_REPORT", statusCode, respBody, err)
		}
		return nil, domain.NewIntegrationError(a.Code, "GET_CONSUMPTION_REPORT", domain.ErrCodeUnavailable, "Failed to connect to MSC Reporting gateway", http.StatusBadGateway, true, err)
	}

	var startDatePtr, endDatePtr *string
	if filter.StartDate != "" {
		startDatePtr = &filter.StartDate
	}
	if filter.EndDate != "" {
		endDatePtr = &filter.EndDate
	}

	return domain.ParseMSCReportResponse(respBody, filter.Period, startDatePtr, endDatePtr)
}
