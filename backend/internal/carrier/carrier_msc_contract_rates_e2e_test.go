package carrier_test

import (
	"bytes"
	"context"
	"encoding/json"
	"errors"
	"fmt"
	"net/http"
	"net/http/httptest"
	"strings"
	"sync"
	"sync/atomic"
	"testing"
	"time"

	"github.com/freel/backend/internal/carrier/domain"
	carrierRepo "github.com/freel/backend/internal/carrier/repository"
	carrierService "github.com/freel/backend/internal/carrier/service"
	carrierTransport "github.com/freel/backend/internal/carrier/transport"
	"github.com/freel/backend/internal/common/crypto"
	"github.com/freel/backend/internal/middleware"
	"github.com/go-chi/chi/v5"
	"github.com/stretchr/testify/assert"
	"github.com/stretchr/testify/require"
)

// ─────────────────────────────────────────────────────────────────────────────
// In-Memory Carrier Repository specifically supporting Contract Rates
// Embeds inMemoryCarrierRepo for provider/integration management and implements
// the 5 contract rate persistence methods with thread-safe isolation.
// ─────────────────────────────────────────────────────────────────────────────

type contractRatesMemoryRepo struct {
	*inMemoryCarrierRepo
	mu           sync.RWMutex
	offers       map[int64]domain.MscContractRateRecord
	charges      map[int64][]domain.MscContractRateChargeRecord
	offerCounter int64
}

func newContractRatesMemoryRepo() *contractRatesMemoryRepo {
	return &contractRatesMemoryRepo{
		inMemoryCarrierRepo: newInMemoryCarrierRepo(),
		offers:              make(map[int64]domain.MscContractRateRecord),
		charges:             make(map[int64][]domain.MscContractRateChargeRecord),
	}
}

func (r *contractRatesMemoryRepo) SaveContractRateOffer(ctx context.Context, record *domain.MscContractRateRecord, charges []domain.MscContractRateChargeRecord) error {
	r.mu.Lock()
	defer r.mu.Unlock()

	var existingID int64
	for id, off := range r.offers {
		if off.OrgID == record.OrgID && off.OfferReference == record.OfferReference && off.Version == record.Version {
			existingID = id
			break
		}
	}

	if existingID > 0 {
		record.ID = existingID
		record.UpdatedAt = time.Now()
		r.offers[existingID] = *record
	} else {
		r.offerCounter++
		record.ID = r.offerCounter
		record.CreatedAt = time.Now()
		record.UpdatedAt = time.Now()
		r.offers[record.ID] = *record
	}

	chargesCopy := make([]domain.MscContractRateChargeRecord, len(charges))
	copy(chargesCopy, charges)
	for i := range chargesCopy {
		chargesCopy[i].ContractRateID = record.ID
		chargesCopy[i].OrgID = record.OrgID
	}
	r.charges[record.ID] = chargesCopy
	return nil
}

func (r *contractRatesMemoryRepo) GetContractRateOfferByID(ctx context.Context, orgID int64, id int64) (*domain.MscContractRateRecord, []domain.MscContractRateChargeRecord, error) {
	r.mu.RLock()
	defer r.mu.RUnlock()

	off, ok := r.offers[id]
	if !ok || off.OrgID != orgID {
		return nil, nil, carrierRepo.ErrNotFound
	}
	offCopy := off
	charges := r.charges[id]
	chargesCopy := make([]domain.MscContractRateChargeRecord, len(charges))
	copy(chargesCopy, charges)
	return &offCopy, chargesCopy, nil
}

func (r *contractRatesMemoryRepo) GetContractRateOfferByReference(ctx context.Context, orgID int64, offerReference string, version *int) (*domain.MscContractRateRecord, []domain.MscContractRateChargeRecord, error) {
	r.mu.RLock()
	defer r.mu.RUnlock()

	var matched *domain.MscContractRateRecord
	for _, off := range r.offers {
		if off.OrgID == orgID && off.OfferReference == offerReference {
			if version != nil {
				if off.Version == *version {
					c := off
					matched = &c
					break
				}
			} else {
				if matched == nil || off.Version > matched.Version {
					c := off
					matched = &c
				}
			}
		}
	}
	if matched == nil {
		return nil, nil, carrierRepo.ErrNotFound
	}

	charges := r.charges[matched.ID]
	chargesCopy := make([]domain.MscContractRateChargeRecord, len(charges))
	copy(chargesCopy, charges)
	return matched, chargesCopy, nil
}

func (r *contractRatesMemoryRepo) ListContractRateOffers(ctx context.Context, orgID int64, filter domain.ContractRateOfferFilter) ([]domain.MscContractRateRecord, int, error) {
	r.mu.RLock()
	defer r.mu.RUnlock()

	var matches []domain.MscContractRateRecord
	for _, off := range r.offers {
		if off.OrgID != orgID {
			continue
		}
		if filter.OfferReference != "" && !strings.Contains(strings.ToLower(off.OfferReference), strings.ToLower(filter.OfferReference)) {
			continue
		}
		if filter.RateHolderCode != "" && !strings.EqualFold(off.RateHolderCode, filter.RateHolderCode) {
			continue
		}
		matches = append(matches, off)
	}
	return matches, len(matches), nil
}

func (r *contractRatesMemoryRepo) ListContractRateOfferVersions(ctx context.Context, orgID int64, offerReference string) ([]domain.MscContractRateRecord, error) {
	r.mu.RLock()
	defer r.mu.RUnlock()

	var versions []domain.MscContractRateRecord
	for _, off := range r.offers {
		if off.OrgID == orgID && off.OfferReference == offerReference {
			versions = append(versions, off)
		}
	}
	return versions, nil
}

func (r *contractRatesMemoryRepo) UpsertEquipmentActivities(ctx context.Context, carrierCode string, activities []domain.EquipmentActivityCode) error {
	return nil
}
func (r *contractRatesMemoryRepo) ListEquipmentActivities(ctx context.Context, carrierCode string, filter domain.ActivitySearchFilter) ([]domain.ReferentialActivityRecord, int, error) {
	return nil, 0, nil
}
func (r *contractRatesMemoryRepo) GetEquipmentActivity(ctx context.Context, carrierCode string, activityCode string) (*domain.ReferentialActivityRecord, error) {
	return nil, carrierRepo.ErrNotFound
}
func (r *contractRatesMemoryRepo) UpsertVessels(ctx context.Context, carrierCode string, vessels []domain.Vessel) error {
	return nil
}
func (r *contractRatesMemoryRepo) ListVessels(ctx context.Context, carrierCode string, filter domain.VesselSearchFilter) ([]domain.ReferentialVesselRecord, int, error) {
	return nil, 0, nil
}
func (r *contractRatesMemoryRepo) GetVesselByIMO(ctx context.Context, carrierCode string, imoNumber string) (*domain.ReferentialVesselRecord, error) {
	return nil, carrierRepo.ErrNotFound
}
func (r *contractRatesMemoryRepo) GetVesselByName(ctx context.Context, carrierCode string, vesselName string) (*domain.ReferentialVesselRecord, error) {
	return nil, carrierRepo.ErrNotFound
}
func (r *contractRatesMemoryRepo) GetVesselByCallSign(ctx context.Context, carrierCode string, callSign string) (*domain.ReferentialVesselRecord, error) {
	return nil, carrierRepo.ErrNotFound
}
func (r *contractRatesMemoryRepo) UpsertUNLocationCodes(ctx context.Context, carrierCode string, unLocodes []domain.UNLocationCode) error {
	return nil
}
func (r *contractRatesMemoryRepo) ListUNLocationCodes(ctx context.Context, carrierCode string, filter domain.UNLocationFilter) ([]domain.ReferentialUNLocationRecord, int, error) {
	return nil, 0, nil
}
func (r *contractRatesMemoryRepo) GetUNLocationCode(ctx context.Context, carrierCode string, unLocode string) (*domain.ReferentialUNLocationRecord, error) {
	return nil, carrierRepo.ErrNotFound
}
func (r *contractRatesMemoryRepo) UpsertHarmonizedSystemCodes(ctx context.Context, carrierCode string, hsCodes []domain.HarmonizedSystemCode) error {
	return nil
}
func (r *contractRatesMemoryRepo) ListHarmonizedSystemCodes(ctx context.Context, carrierCode string, filter domain.HSCodeFilter) ([]domain.ReferentialHSCodeRecord, int, error) {
	return nil, 0, nil
}
func (r *contractRatesMemoryRepo) GetHarmonizedSystemCode(ctx context.Context, carrierCode string, hsCode string) (*domain.ReferentialHSCodeRecord, error) {
	return nil, carrierRepo.ErrNotFound
}
func (r *contractRatesMemoryRepo) GetReferentialSyncMetadata(ctx context.Context, carrierCode string, datasetType string) (*domain.ReferentialSyncMetadataRecord, error) {
	return nil, nil
}
func (r *contractRatesMemoryRepo) ListReferentialSyncMetadata(ctx context.Context, carrierCode string) ([]domain.ReferentialSyncMetadataRecord, error) {
	return nil, nil
}
func (r *contractRatesMemoryRepo) UpdateReferentialSyncMetadata(ctx context.Context, carrierCode string, datasetType string, status string, count int, err *string) error {
	return nil
}

// ─────────────────────────────────────────────────────────────────────────────
// E2E Test Fixtures & Setup Helpers
// ─────────────────────────────────────────────────────────────────────────────

func setupContractRatesE2E(t *testing.T, mscServerURL string, orgID int64) (*contractRatesMemoryRepo, carrierService.CarrierService, *chi.Mux) {
	repo := newContractRatesMemoryRepo()
	svc := carrierService.NewCarrierService(repo, testEncryptionKey)

	baseURL := strings.TrimRight(mscServerURL, "/")
	if !strings.HasSuffix(baseURL, "/dpo/quooffer/v1") {
		baseURL += "/dpo/quooffer/v1"
	}

	// Encrypt credentials for MSC
	creds := map[string]interface{}{
		"api_key":  "ocp-apim-test-key-xyz-777",
		"base_url": baseURL,
		"extra_options": map[string]interface{}{
			"contract_rates_base_url": baseURL,
		},
	}
	credBytes, err := json.Marshal(creds)
	require.NoError(t, err)

	encCreds, err := crypto.Encrypt(string(credBytes), testEncryptionKey)
	require.NoError(t, err)

	cName := "MSC Mediterranean Shipping Company"
	capsJSON := `["CONTRACT_RATES"]`
	integration := &domain.CarrierIntegration{
		OrgID:                orgID,
		CarrierSCAC:          "MSCU",
		CarrierName:          &cName,
		Environment:          domain.EnvProduction,
		EncryptedCredentials: &encCreds,
		CapabilitiesJSON:     &capsJSON,
		Capabilities:         []domain.Capability{domain.CapContractRates},
		ConnectionStatus:     domain.StatusConnected,
		IsEnabled:            true,
	}
	err = repo.CreateIntegration(context.Background(), integration)
	require.NoError(t, err)

	handler := carrierTransport.NewCarrierHandler(svc)

	router := chi.NewRouter()
	router.Use(func(next http.Handler) http.Handler {
		return http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
			role := "ADMIN"
			if r.Header.Get("X-Test-Role") != "" {
				role = r.Header.Get("X-Test-Role")
			}
			reqOrg := orgID
			if r.Header.Get("X-Override-Org-ID") != "" {
				var customOrg int64
				fmt.Sscanf(r.Header.Get("X-Override-Org-ID"), "%d", &customOrg)
				if customOrg != 0 {
					reqOrg = customOrg
				}
			}
			ctx := context.WithValue(r.Context(), middleware.UserContextKey, middleware.UserContext{
				UserID: 1,
				OrgID:  reqOrg,
				Role:   role,
			})
			next.ServeHTTP(w, r.WithContext(ctx))
		})
	})

	router.Route("/api/v1/carriers/{carrier}/contract-rates", func(r chi.Router) {
		r.Post("/search", handler.HandleSearchContractRatesByCarrier)
		r.Get("/", handler.HandleListContractRateOffers)
		r.Get("/{offerId}", handler.HandleGetContractRateOffer)
		r.Get("/offers/{offerReference}/versions", handler.HandleListContractRateOfferVersions)
	})

	return repo, svc, router
}

func addContractRatesIntegrationWithCreds(t *testing.T, repo carrierRepo.CarrierRepository, orgID int64, serverURL string, apiKey string) *domain.CarrierIntegration {
	baseURL := strings.TrimRight(serverURL, "/")
	if !strings.HasSuffix(baseURL, "/dpo/quooffer/v1") {
		baseURL += "/dpo/quooffer/v1"
	}

	creds := map[string]interface{}{
		"api_key":  apiKey,
		"base_url": baseURL,
		"extra_options": map[string]interface{}{
			"contract_rates_base_url": baseURL,
		},
	}
	credBytes, err := json.Marshal(creds)
	require.NoError(t, err)

	encCreds, err := crypto.Encrypt(string(credBytes), testEncryptionKey)
	require.NoError(t, err)

	cName := "MSC Mediterranean Shipping Company"
	capsJSON := `["CONTRACT_RATES"]`
	integration := &domain.CarrierIntegration{
		OrgID:                orgID,
		CarrierSCAC:          "MSCU",
		CarrierName:          &cName,
		Environment:          domain.EnvProduction,
		EncryptedCredentials: &encCreds,
		CapabilitiesJSON:     &capsJSON,
		Capabilities:         []domain.Capability{domain.CapContractRates},
		ConnectionStatus:     domain.StatusConnected,
		IsEnabled:            true,
	}
	err = repo.CreateIntegration(context.Background(), integration)
	require.NoError(t, err)
	return integration
}

// ─────────────────────────────────────────────────────────────────────────────
// Verified Swagger Response JSON Fixture
// ─────────────────────────────────────────────────────────────────────────────

const contractRatesSwaggerSampleJSON = `[
  {
    "Reference": "FYKWYM47X.00004",
    "Version": 2,
    "ExternalReference": "Mock Data-Contract Rate Integration",
    "RateCardType": "SVC",
    "TariffTier": null,
    "ShipmentTerms": "CY/CY",
    "OriginShipmentMethod": "FCL",
    "DestinationShipmentMethod": "FCL",
    "OriginModeOfTransport": "VESSEL",
    "DestinationModeOfTransport": "VESSEL",
    "QuoteExpirationDate": "2026-12-31T23:59:59Z",
    "ValidFrom": "2026-01-01T00:00:00Z",
    "ValidTo": "2026-12-31T23:59:59Z",
    "FrtAmount": 1850.0,
    "FrtAmountWithInvoicedAllIn": 1850.0,
    "TotalAmountPerBillOfLading": 70.0,
    "TotalAmountPerEquipment": 1850.0,
    "FrtCurrency": "USD",
    "MinWeight": 5000,
    "MaxWeight": 28000,
    "WeightUnit": "KGM",
    "RateHolders": [
      { "MscCode": "MSC12345", "Code": "MSC12345", "Name": "Apex Global Logistics Corp" }
    ],
    "NacCodes": [
      {
        "RateHolders": [{ "MscCode": "MSC12345", "Name": "Apex Global Logistics Corp" }],
        "Baskets": [{ "NacCode": "NAC-EUR-ASIA-01", "NamedAccounts": [{ "MscCode": "MSC12345", "Name": "Apex Global Logistics Corp" }] }]
      }
    ],
    "PortsOfLoading": [{ "UnCode": "GBFXT" }],
    "PortsOfDischarge": [{ "UnCode": "MYPKG" }],
    "Origins": [{ "UnCode": "GBFXT", "LocationName": "Felixstowe" }],
    "Destinations": [{ "UnCode": "MYPKG", "LocationName": "Port Klang" }],
    "ContainerSpecifications": [
      { "ContainerSizeTypeId": 1, "IsNonOperatingReefer": false, "SizeAndType": "40DV" },
      { "ContainerSizeTypeId": 2, "IsNonOperatingReefer": false, "SizeAndType": "40HC" },
      { "ContainerSizeTypeId": 3, "IsNonOperatingReefer": true, "SizeAndType": "40RF" }
    ],
    "ContainerIsEmpty": false,
    "ContainerIsShipperOwned": false,
    "CargoIsDangerous": false,
    "CommodityHarmonizedSystemCodes": [{ "NomenclatureCode": "847130" }],
    "DangerousCargoSubstances": [],
    "DangerousCargoClass": [],
    "AccessorialCharges": [
      {
        "Code": "CSF",
        "LongDisplayName": "Carrier Security Fee",
        "Group": "SECURITY",
        "Applicability": "AtOrigin",
        "ApplicabilityToFreightAmount": "SubjectTo",
        "IsInvoicedAsAllIn": false,
        "IsLocal": false,
        "IsPaidWithFreight": true,
        "IsWaived": false,
        "IsVatos": false,
        "VisibleOnManifest": true,
        "HasRemainingConditions": false,
        "Rates": [
          {
            "Amount": 13.0,
            "CalculationMethod": {
              "Amount": 13.0,
              "CalculationMethodDescription": "Per Container Fixed Fee",
              "ChargeLevel": "Equipment",
              "Currency": "GBP",
              "Type": "FixedAmount"
            },
            "ValidFrom": "2026-01-01",
            "ValidTo": "2026-12-31"
          }
        ]
      },
      {
        "Code": "DRT",
        "LongDisplayName": "Destination Terminal Handling Charge",
        "Group": "TERMINAL",
        "Applicability": "AtDestination",
        "ApplicabilityToFreightAmount": "SubjectTo",
        "IsInvoicedAsAllIn": false,
        "IsLocal": true,
        "IsPaidWithFreight": false,
        "IsWaived": false,
        "IsVatos": false,
        "VisibleOnManifest": true,
        "HasRemainingConditions": true,
        "RemainingConditions": {
          "WeightUnit": "KGM",
          "MinWeight": 0,
          "MaxWeight": 30000,
          "ElectronicBillOfLading": true
        },
        "Rates": [
          {
            "Amount": 165.0,
            "CalculationMethod": {
              "Amount": 165.0,
              "CalculationMethodDescription": "Per Container Terminal Handling",
              "ChargeLevel": "Equipment",
              "Currency": "USD",
              "Type": "FixedAmount"
            },
            "ValidFrom": "2026-01-01",
            "ValidTo": "2026-06-30"
          },
          {
            "Amount": 175.0,
            "CalculationMethod": {
              "Amount": 175.0,
              "CalculationMethodDescription": "Per Container Terminal Handling (H2 Tier)",
              "ChargeLevel": "Equipment",
              "Currency": "USD",
              "Type": "FixedAmount"
            },
            "ValidFrom": "2026-07-01",
            "ValidTo": "2026-12-31"
          }
        ]
      },
      {
        "Code": "DOC",
        "LongDisplayName": "Documentation Fee",
        "Group": "DOCUMENTATION",
        "Applicability": "AsFreight",
        "ApplicabilityToFreightAmount": "SubjectTo",
        "IsInvoicedAsAllIn": false,
        "IsLocal": false,
        "IsPaidWithFreight": true,
        "IsWaived": false,
        "IsVatos": false,
        "VisibleOnManifest": false,
        "HasRemainingConditions": false,
        "Rates": [
          {
            "Amount": 55.0,
            "CalculationMethod": {
              "Amount": 55.0,
              "CalculationMethodDescription": "Per Bill of Lading",
              "ChargeLevel": "BillOfLading",
              "Currency": "GBP",
              "Type": "FixedAmount"
            },
            "ValidFrom": "2026-01-01",
            "ValidTo": "2026-12-31"
          }
        ]
      },
      {
        "Code": "BRC",
        "LongDisplayName": "Bunker Recovery Charge",
        "Group": "BUNKER",
        "Applicability": "AsFreight",
        "ApplicabilityToFreightAmount": "InclusiveOf",
        "IsInvoicedAsAllIn": true,
        "IsLocal": false,
        "IsPaidWithFreight": true,
        "IsWaived": false,
        "IsVatos": true,
        "VisibleOnManifest": true,
        "HasRemainingConditions": false,
        "Rates": [
          {
            "Amount": 220.0,
            "CalculationMethod": {
              "Amount": 220.0,
              "CalculationMethodDescription": "Quarterly Bunker Adjustment Factor",
              "ChargeLevel": "Equipment",
              "Currency": "USD",
              "Type": "FixedAmount"
            },
            "ValidFrom": "2026-01-01",
            "ValidTo": "2026-12-31"
          }
        ]
      }
    ]
  }
]`

// ─────────────────────────────────────────────────────────────────────────────
// E2E Test Suite Implementation
// ─────────────────────────────────────────────────────────────────────────────

func TestMSC_ContractRates_E2E_FullFlow_SearchAndPersist(t *testing.T) {
	orgID := int64(1001)
	rawSecretKey := "msc_apim_secret_key_prod_test_9988"

	// Controlled Mock MSC Server
	var mockRequestCount int32
	mockMSC := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		atomic.AddInt32(&mockRequestCount, 1)

		// Assert URL Path and Query parameters
		assert.Equal(t, "/dpo/quooffer/v1/mscOffer", r.URL.Path)
		assert.Equal(t, "FYKWYM47X.00004", r.URL.Query().Get("offerReference"))
		assert.Equal(t, "MSC12345", r.URL.Query().Get("rateHolderCode"))
		assert.Equal(t, "RateInquiry", r.URL.Query().Get("reason"))

		// Assert Secret Header (Zero URL query param leakage)
		assert.Empty(t, r.URL.Query().Get("subscription-key"), "Secret key must NOT be leaked into URL query parameters")
		assert.Equal(t, rawSecretKey, r.Header.Get("Ocp-Apim-Subscription-Key"), "APIM subscription key must be passed via header")

		w.Header().Set("Content-Type", "application/json")
		w.WriteHeader(http.StatusOK)
		_, _ = w.Write([]byte(contractRatesSwaggerSampleJSON))
	}))
	defer mockMSC.Close()

	repo := newContractRatesMemoryRepo()
	addContractRatesIntegrationWithCreds(t, repo, orgID, mockMSC.URL, rawSecretKey)
	svc := carrierService.NewCarrierService(repo, testEncryptionKey)

	// 1. Execute Search Request with persist = true
	query := domain.MscContractRateQuery{
		OfferReference: "FYKWYM47X.00004",
		RateHolderCode: "MSC12345",
		Reason:         "RateInquiry",
	}

	result, savedRecord, err := svc.SearchMscContractRatesByCarrier(context.Background(), orgID, "msc", query, true, false)
	require.NoError(t, err)
	require.NotNil(t, result)
	require.NotNil(t, savedRecord)
	assert.Equal(t, int32(1), atomic.LoadInt32(&mockRequestCount))

	// 2. Validate Response Fields
	require.NotNil(t, result.Offer)
	assert.Equal(t, "FYKWYM47X.00004", result.Offer.Reference)
	assert.Equal(t, 2, result.Offer.Version)
	assert.Equal(t, "SVC", result.Offer.RateCardType)
	assert.Equal(t, "CY/CY", result.Offer.ShipmentTerms)
	assert.Equal(t, 1850.0, result.Offer.FrtAmount)
	assert.Equal(t, "USD", result.Offer.FrtCurrency)

	// Ports
	require.Len(t, result.Offer.PortsOfLoading, 1)
	assert.Equal(t, "GBFXT", result.Offer.PortsOfLoading[0].UnCode)
	require.Len(t, result.Offer.PortsOfDischarge, 1)
	assert.Equal(t, "MYPKG", result.Offer.PortsOfDischarge[0].UnCode)

	// Surcharges
	require.Len(t, result.Offer.AccessorialCharges, 4)
	assert.Equal(t, "CSF", result.Offer.AccessorialCharges[0].Code)
	assert.Equal(t, "GBP", result.Offer.AccessorialCharges[0].Rates[0].CalculationMethod.Currency)
	assert.Equal(t, "DRT", result.Offer.AccessorialCharges[1].Code)
	assert.Equal(t, "USD", result.Offer.AccessorialCharges[1].Rates[0].CalculationMethod.Currency)

	// 3. Validate Database Persistence & Normalization
	details, err := svc.GetContractRateOfferByID(context.Background(), orgID, savedRecord.ID)
	require.NoError(t, err)
	require.NotNil(t, details)
	require.NotNil(t, details.Offer)
	assert.Equal(t, "FYKWYM47X.00004", details.Offer.OfferReference)
	assert.Equal(t, 2, details.Offer.Version)
	assert.Equal(t, 1850.0, details.Offer.FreightAmount)
	assert.Equal(t, "USD", details.Offer.FreightCurrency)

	// Child charges relational integrity
	require.Len(t, details.Charges, 4)
	assert.Equal(t, "CSF", details.Charges[0].ChargeCode)
	assert.Equal(t, "GBP", details.Charges[0].Currency)
	assert.Equal(t, 13.0, details.Charges[0].Amount)
	assert.Equal(t, "DRT", details.Charges[1].ChargeCode)
	assert.Equal(t, "USD", details.Charges[1].Currency)
	assert.Equal(t, 165.0, details.Charges[1].Amount)
}

func TestMSC_ContractRates_E2E_MultiCurrencyDataIntegrity(t *testing.T) {
	orgID := int64(1001)
	mockMSC := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		w.Header().Set("Content-Type", "application/json")
		_, _ = w.Write([]byte(contractRatesSwaggerSampleJSON))
	}))
	defer mockMSC.Close()

	repo := newContractRatesMemoryRepo()
	addContractRatesIntegrationWithCreds(t, repo, orgID, mockMSC.URL, "test_key")
	svc := carrierService.NewCarrierService(repo, testEncryptionKey)

	result, _, err := svc.SearchMscContractRatesByCarrier(context.Background(), orgID, "msc", domain.MscContractRateQuery{
		OfferReference: "FYKWYM47X.00004",
		RateHolderCode: "MSC12345",
		Reason:         "RateInquiry",
	}, false, false)

	require.NoError(t, err)
	require.NotNil(t, result)

	// CRITICAL: Distinct currencies are preserved without conversion or artificial summation
	currenciesSeen := make(map[string]bool)
	for _, charge := range result.Offer.AccessorialCharges {
		for _, rate := range charge.Rates {
			if rate.CalculationMethod != nil && rate.CalculationMethod.Currency != "" {
				currenciesSeen[rate.CalculationMethod.Currency] = true
			}
		}
	}

	assert.True(t, currenciesSeen["USD"], "USD currency must be retained for USD charges")
	assert.True(t, currenciesSeen["GBP"], "GBP currency must be retained for GBP charges")
	assert.Equal(t, "USD", result.Offer.FrtCurrency, "Ocean freight must retain USD")
}

func TestMSC_ContractRates_E2E_PolymorphicShapes_ObjectVsArray(t *testing.T) {
	// 1. Single Object Shape (OpenAPI schema standard)
	singleObjJSON := `{
		"Reference": "SINGLE-OBJ-001",
		"Version": 1,
		"ShipmentTerms": "CY/CY",
		"FrtAmount": 1500.0,
		"FrtCurrency": "USD"
	}`

	parsedSingle, err := domain.ParseMscOfferResponse([]byte(singleObjJSON))
	require.NoError(t, err)
	assert.False(t, parsedSingle.IsArray)
	assert.Equal(t, "SINGLE-OBJ-001", parsedSingle.Offer.Reference)
	assert.Equal(t, 1500.0, parsedSingle.Offer.FrtAmount)

	// 2. Array Shape (Swagger example standard)
	arrayJSON := `[
		{
			"Reference": "ARRAY-OBJ-002",
			"Version": 3,
			"ShipmentTerms": "DOOR/DOOR",
			"FrtAmount": 2100.0,
			"FrtCurrency": "EUR"
		}
	]`

	parsedArray, err := domain.ParseMscOfferResponse([]byte(arrayJSON))
	require.NoError(t, err)
	assert.True(t, parsedArray.IsArray)
	assert.Equal(t, "ARRAY-OBJ-002", parsedArray.Offer.Reference)
	assert.Equal(t, 2100.0, parsedArray.Offer.FrtAmount)
}

func TestMSC_ContractRates_E2E_CachingAndBypass(t *testing.T) {
	orgID := int64(1001)
	var upstreamCalls int32
	mockMSC := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		atomic.AddInt32(&upstreamCalls, 1)
		w.Header().Set("Content-Type", "application/json")
		_, _ = w.Write([]byte(contractRatesSwaggerSampleJSON))
	}))
	defer mockMSC.Close()

	repo := newContractRatesMemoryRepo()
	addContractRatesIntegrationWithCreds(t, repo, orgID, mockMSC.URL, "key_123")
	svc := carrierService.NewCarrierService(repo, testEncryptionKey)

	query := domain.MscContractRateQuery{
		OfferReference: "FYKWYM47X.00004",
		RateHolderCode: "MSC12345",
		Reason:         "RateInquiry",
	}

	// First Call -> Miss -> Calls Upstream
	res1, _, err := svc.SearchMscContractRatesByCarrier(context.Background(), orgID, "msc", query, false, false)
	require.NoError(t, err)
	assert.NotNil(t, res1)
	assert.Equal(t, int32(1), atomic.LoadInt32(&upstreamCalls))

	// Second Call -> Cache Hit -> Upstream call count remains 1
	res2, _, err := svc.SearchMscContractRatesByCarrier(context.Background(), orgID, "msc", query, false, false)
	require.NoError(t, err)
	assert.NotNil(t, res2)
	assert.Equal(t, int32(1), atomic.LoadInt32(&upstreamCalls), "Second request must hit cache and NOT invoke upstream server")

	// Third Call -> bypass_cache: true -> Forces Upstream call
	res3, _, err := svc.SearchMscContractRatesByCarrier(context.Background(), orgID, "msc", query, false, true)
	require.NoError(t, err)
	assert.NotNil(t, res3)
	assert.Equal(t, int32(2), atomic.LoadInt32(&upstreamCalls), "Bypass cache must force fresh upstream call")
}

func TestMSC_ContractRates_E2E_Security_TenantIsolation(t *testing.T) {
	repo := newContractRatesMemoryRepo()

	// Org 1001 Offer
	off1 := domain.MscContractRateRecord{
		OrgID:          1001,
		CarrierCode:    "msc",
		CarrierSCAC:    "MSCU",
		OfferReference: "OFFER-ORG-1001",
		Version:        1,
		RateHolderCode: "HOLDER-1001",
	}
	require.NoError(t, repo.SaveContractRateOffer(context.Background(), &off1, nil))

	// Org 1002 Offer
	off2 := domain.MscContractRateRecord{
		OrgID:          1002,
		CarrierCode:    "msc",
		CarrierSCAC:    "MSCU",
		OfferReference: "OFFER-ORG-1002",
		Version:        1,
		RateHolderCode: "HOLDER-1002",
	}
	require.NoError(t, repo.SaveContractRateOffer(context.Background(), &off2, nil))

	svc := carrierService.NewCarrierService(repo, testEncryptionKey)

	// Org 1001 can access its own offer
	res1, err := svc.GetContractRateOfferByID(context.Background(), 1001, off1.ID)
	require.NoError(t, err)
	assert.Equal(t, "OFFER-ORG-1001", res1.Offer.OfferReference)

	// Org 1002 CANNOT access Org 1001's offer by ID (Strict 404 rejection)
	resCross, err := svc.GetContractRateOfferByID(context.Background(), 1002, off1.ID)
	assert.ErrorIs(t, err, carrierService.ErrContractRateOfferNotFound)
	assert.Nil(t, resCross)

	// Listing offers isolates by tenant
	list1, total1, err := svc.ListContractRateOffers(context.Background(), 1001, domain.ContractRateOfferFilter{})
	require.NoError(t, err)
	assert.Equal(t, 1, total1)
	assert.Equal(t, "OFFER-ORG-1001", list1[0].OfferReference)

	list2, total2, err := svc.ListContractRateOffers(context.Background(), 1002, domain.ContractRateOfferFilter{})
	require.NoError(t, err)
	assert.Equal(t, 1, total2)
	assert.Equal(t, "OFFER-ORG-1002", list2[0].OfferReference)
}

func TestMSC_ContractRates_E2E_Security_CredentialRedaction(t *testing.T) {
	orgID := int64(1001)
	secretToken := "SUPER_SECRET_MSC_KEY_998877"
	var recordedURL string
	var recordedHeaders http.Header

	mockMSC := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		recordedURL = r.URL.String()
		recordedHeaders = r.Header.Clone()
		w.Header().Set("Content-Type", "application/json")
		_, _ = w.Write([]byte(contractRatesSwaggerSampleJSON))
	}))
	defer mockMSC.Close()

	repo := newContractRatesMemoryRepo()
	addContractRatesIntegrationWithCreds(t, repo, orgID, mockMSC.URL, secretToken)
	svc := carrierService.NewCarrierService(repo, testEncryptionKey)

	res, _, err := svc.SearchMscContractRatesByCarrier(context.Background(), orgID, "msc", domain.MscContractRateQuery{
		OfferReference: "FYKWYM47X.00004",
		RateHolderCode: "MSC12345",
		Reason:         "RateInquiry",
	}, false, false)

	require.NoError(t, err)
	assert.NotNil(t, res)

	// Verification 1: Header was used, NOT query param
	assert.Equal(t, secretToken, recordedHeaders.Get("Ocp-Apim-Subscription-Key"))
	assert.NotContains(t, recordedURL, secretToken, "URL must never contain credentials")

	// Verification 2: Serialized result does not expose secret token
	jsonBytes, err := json.Marshal(res)
	require.NoError(t, err)
	assert.NotContains(t, string(jsonBytes), secretToken, "Response payload must never contain credentials")
}

func TestMSC_ContractRates_E2E_ErrorHandling_StatusTranslation(t *testing.T) {
	tests := []struct {
		name               string
		mockStatus         int
		mockBody           string
		expectedErrCode    string
		expectedHTTPStatus int
	}{
		{
			name:               "400_ValidationIssue",
			mockStatus:         http.StatusBadRequest,
			mockBody:           `[{"PropertyName": "rateHolderCode", "ErrorMessage": "Rate holder code not authorized"}]`,
			expectedErrCode:    domain.ErrCodeInvalidRequest,
			expectedHTTPStatus: http.StatusBadRequest,
		},
		{
			name:               "401_Unauthorized",
			mockStatus:         http.StatusUnauthorized,
			mockBody:           `{"statusCode": 401, "message": "Access denied due to invalid subscription key"}`,
			expectedErrCode:    domain.ErrCodeAuthFailed,
			expectedHTTPStatus: http.StatusUnauthorized,
		},
		{
			name:               "403_Forbidden",
			mockStatus:         http.StatusForbidden,
			mockBody:           `{"statusCode": 403, "message": "Account lacks contract rate scope"}`,
			expectedErrCode:    domain.ErrCodeForbidden,
			expectedHTTPStatus: http.StatusForbidden,
		},
		{
			name:               "404_NotFound",
			mockStatus:         http.StatusNotFound,
			mockBody:           `{"statusCode": 404, "message": "Offer reference not found"}`,
			expectedErrCode:    domain.ErrCodeNotFound,
			expectedHTTPStatus: http.StatusNotFound,
		},
		{
			name:               "424_FailedDependency",
			mockStatus:         424,
			mockBody:           `{"statusCode": 424, "message": "MSC backend dependency failure"}`,
			expectedErrCode:    domain.ErrCodeUnavailable,
			expectedHTTPStatus: 424,
		},
		{
			name:               "429_RateLimited",
			mockStatus:         http.StatusTooManyRequests,
			mockBody:           `{"statusCode": 429, "message": "Rate limit exceeded"}`,
			expectedErrCode:    domain.ErrCodeRateLimited,
			expectedHTTPStatus: http.StatusTooManyRequests,
		},
		{
			name:               "500_InternalServerError",
			mockStatus:         http.StatusInternalServerError,
			mockBody:           `{"statusCode": 500, "message": "Internal gateway failure"}`,
			expectedErrCode:    domain.ErrCodeInternal,
			expectedHTTPStatus: http.StatusInternalServerError,
		},
	}

	for _, tc := range tests {
		t.Run(tc.name, func(t *testing.T) {
			mockMSC := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
				w.Header().Set("Content-Type", "application/json")
				w.WriteHeader(tc.mockStatus)
				_, _ = w.Write([]byte(tc.mockBody))
			}))
			defer mockMSC.Close()

			repo := newContractRatesMemoryRepo()
			addContractRatesIntegrationWithCreds(t, repo, 1001, mockMSC.URL, "err_test_key")
			svc := carrierService.NewCarrierService(repo, testEncryptionKey)

			_, _, err := svc.SearchMscContractRatesByCarrier(context.Background(), 1001, "msc", domain.MscContractRateQuery{
				OfferReference: "ERR-TEST-REF",
				RateHolderCode: "ERR-HOLDER",
				Reason:         "RateInquiry",
			}, false, false)

			require.Error(t, err)
			var intErr *domain.IntegrationError
			require.True(t, errors.As(err, &intErr))
			assert.Equal(t, tc.expectedErrCode, intErr.ErrorCode)
			assert.Equal(t, tc.expectedHTTPStatus, intErr.HTTPStatus)
		})
	}
}

func TestMSC_ContractRates_E2E_VersionAmendmentsHistory(t *testing.T) {
	repo := newContractRatesMemoryRepo()
	orgID := int64(1001)
	offerRef := "MSC-AMENDMENT-001"

	// Version 1
	ver1 := domain.MscContractRateRecord{
		OrgID:          orgID,
		CarrierCode:    "msc",
		CarrierSCAC:    "MSCU",
		OfferReference: offerRef,
		Version:        1,
		RateHolderCode: "HOLDER-01",
		FreightAmount:  1800.0,
	}
	require.NoError(t, repo.SaveContractRateOffer(context.Background(), &ver1, nil))

	// Version 2 (amendment with updated freight)
	ver2 := domain.MscContractRateRecord{
		OrgID:          orgID,
		CarrierCode:    "msc",
		CarrierSCAC:    "MSCU",
		OfferReference: offerRef,
		Version:        2,
		RateHolderCode: "HOLDER-01",
		FreightAmount:  1950.0,
	}
	require.NoError(t, repo.SaveContractRateOffer(context.Background(), &ver2, nil))

	svc := carrierService.NewCarrierService(repo, testEncryptionKey)
	versions, err := svc.ListContractRateOfferVersions(context.Background(), orgID, offerRef)
	require.NoError(t, err)
	assert.Len(t, versions, 2)
}

func TestMSC_ContractRates_E2E_HTTPTransport_RouterIntegration(t *testing.T) {
	orgID := int64(1001)

	mockMSC := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		w.Header().Set("Content-Type", "application/json")
		_, _ = w.Write([]byte(contractRatesSwaggerSampleJSON))
	}))
	defer mockMSC.Close()

	repo, _, router := setupContractRatesE2E(t, mockMSC.URL, orgID)

	// 1. Search Contract Rates HTTP POST with persist = true
	searchPayload := `{"offer_reference": "FYKWYM47X.00004", "rate_holder_code": "MSC12345", "reason": "RateInquiry", "persist": true}`
	req := httptest.NewRequest("POST", "/api/v1/carriers/msc/contract-rates/search", bytes.NewBufferString(searchPayload))
	req.Header.Set("Content-Type", "application/json")
	w := httptest.NewRecorder()
	router.ServeHTTP(w, req)

	assert.Equal(t, http.StatusOK, w.Code)
	var searchResp map[string]interface{}
	require.NoError(t, json.Unmarshal(w.Body.Bytes(), &searchResp))
	assert.True(t, searchResp["success"].(bool))

	// Check saved ID from repo
	offers, total, err := repo.ListContractRateOffers(context.Background(), orgID, domain.ContractRateOfferFilter{})
	require.NoError(t, err)
	require.Equal(t, 1, total)
	savedID := offers[0].ID

	// 2. List Saved Offers HTTP GET
	listReq := httptest.NewRequest("GET", "/api/v1/carriers/msc/contract-rates", nil)
	listW := httptest.NewRecorder()
	router.ServeHTTP(listW, listReq)

	assert.Equal(t, http.StatusOK, listW.Code)
	var listResp map[string]interface{}
	require.NoError(t, json.Unmarshal(listW.Body.Bytes(), &listResp))
	assert.True(t, listResp["success"].(bool))

	// 3. Get Offer Details HTTP GET
	getReq := httptest.NewRequest("GET", fmt.Sprintf("/api/v1/carriers/msc/contract-rates/%d", savedID), nil)
	getW := httptest.NewRecorder()
	router.ServeHTTP(getW, getReq)

	assert.Equal(t, http.StatusOK, getW.Code)
	var getResp map[string]interface{}
	require.NoError(t, json.Unmarshal(getW.Body.Bytes(), &getResp))
	assert.True(t, getResp["success"].(bool))

	// 4. List Offer Versions HTTP GET
	verReq := httptest.NewRequest("GET", "/api/v1/carriers/msc/contract-rates/offers/FYKWYM47X.00004/versions", nil)
	verW := httptest.NewRecorder()
	router.ServeHTTP(verW, verReq)

	assert.Equal(t, http.StatusOK, verW.Code)
	var verResp map[string]interface{}
	require.NoError(t, json.Unmarshal(verW.Body.Bytes(), &verResp))
	assert.True(t, verResp["success"].(bool))
}
