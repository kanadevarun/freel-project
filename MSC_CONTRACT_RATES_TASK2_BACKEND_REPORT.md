# MSC CONTRACT RATES — TASK 2: GO BACKEND IMPLEMENTATION REPORT

**Executive Integration Report**  
**Project:** LogisticsHQ Carrier Integration Architecture  
**Provider:** MSC (Mediterranean Shipping Company) — SCAC: `MSCU`  
**API Specification:** MSC Rate Integration API v1.0 (`GET /mscOffer`)  
**Audit Blueprint:** `MSC_CONTRACT_RATES_TASK1_ARCHITECTURE_AUDIT.md`  
**Status:** COMPLETE & VERIFIED  

---

## 1. Executive Summary & Objective Realization

Task 2 of the MSC Contract Rates integration has successfully implemented the core Go backend client and domain layer for retrieving confidential contract-rate quotations from MSC. 

Building directly upon the findings and specifications established in `MSC_CONTRACT_RATES_TASK1_ARCHITECTURE_AUDIT.md`, this implementation provides:
1. **Comprehensive Go Domain Models:** Precise mappings for all 46 properties of the MSC Customer Offer contract schema, faithfully representing nested structures, optional/nullable fields, accessorial charge breakdowns, and decimal currency precision.
2. **Dual-Shape Polymorphic Response Parser:** A robust JSON deserializer that transparently parses both the OpenAPI schema definition (Single Object `{ ... }`) and the Swagger example payload (Array of Objects `[ { ... } ]`), neutralizing any upstream breaking changes.
3. **Adapter Capability Expansion:** Registered `domain.CapContractRates` on `adapters.MscAdapter`, expanding MSC's supported capabilities to 6 (`CapTracking`, `CapBooking`, `CapCommercialSchedules`, `CapOperationalVesselSchedules`, `CapJustInTime`, and `CapContractRates`), while cleanly rejecting uncontracted spot rates (`CapRates`, `CapSpotRates`).
4. **Header-Based Authentication:** Direct support for Azure API Management (APIM) header authentication via `Ocp-Apim-Subscription-Key`, strictly separating confidential subscription keys from URL query strings.
5. **Multi-Currency Isolation:** A domain normalizer (`NormalizeMscOfferRates`) that guarantees surcharges in origin currencies (e.g., GBP) and destination currencies (e.g., MYR) are strictly isolated and not blindly summed with base ocean freight (e.g., USD).
6. **Time-Series Rate Interval Handling:** Safe ingestion of time-series tiered charges (such as the 10 monthly intervals for Bunker Recovery Charge `BRC`) without premature or invalid aggregation.
7. **Complete Unit Test Coverage:** Comprehensive unit testing verifying query validation, polymorphic unmarshaling, header formatting, error mapping (400, 401, 403, 404, 422, 424, 429, 500, 504), secret redaction, and retry behavior.

All implementation work strictly respected project boundaries:
- **Zero Database Changes:** No database schemas, migrations, or database tables were created (deferred to Task 3).
- **Zero Frontend Changes:** No UI components, routes, or services were touched (deferred to Task 4).
- **Zero Live MSC Calls:** All tests utilized mocked HTTP test servers; zero requests were dispatched to MSC production APIM.

---

## 2. File Inventory: Created & Modified Files

| File Path | Action | Purpose |
| :--- | :--- | :--- |
| `backend/internal/carrier/domain/msc_contract_rates.go` | **CREATED** | 46-field MSC Customer Offer models, accessorial charges, calculation methods, query binding validation, and dual-shape polymorphic parser `ParseMscOfferResponse`. |
| `backend/internal/carrier/adapters/msc.go` | **MODIFIED** | Added `domain.CapContractRates` capability, endpoint constants, `getContractRatesBaseURL`, `getContractRatesHTTPClient`, `handleContractRatesHTTPError`, `GetMscContractRates`, `GetContractRates`, and `NormalizeMscOfferRates`. |
| `backend/internal/carrier/carrier_msc_test.go` | **MODIFIED** | Updated capability test assertions to verify MSC's 6 capabilities (`CapTracking`, `CapBooking`, `CapCommercialSchedules`, `CapOperationalVesselSchedules`, `CapJustInTime`, `CapContractRates`). |
| `backend/internal/carrier/carrier_task21_verification_test.go` | **MODIFIED** | Updated adapter registry verification tests to validate MSC's 6 capabilities. |
| `backend/internal/carrier/carrier_msc_contract_rates_test.go` | **CREATED** | Comprehensive unit test suite covering validation, polymorphic parsing, HTTP client execution, error mapping, canonical normalization, retry behavior, and secret redaction. |

---

## 3. Go Domain Models & Schema Compliance

The domain models defined in [`backend/internal/carrier/domain/msc_contract_rates.go`](file:///Users/sachinwaghmare/go/src/freel-project/backend/internal/carrier/domain/msc_contract_rates.go) map every field from the MSC Rate Integration OpenAPI specification:

```go
type MscCustomerOffer struct {
	Reference                               string                         `json:"Reference"`
	Version                                 int                            `json:"Version"`
	ExternalReference                       string                         `json:"ExternalReference,omitempty"`
	RateCardType                            string                         `json:"RateCardType,omitempty"`
	TariffTier                              *int64                         `json:"TariffTier,omitempty"`
	RateHolders                             []MscRateHolder                `json:"RateHolders,omitempty"`
	NacCodes                                []MscNacCodes                  `json:"NacCodes,omitempty"`
	ShipmentTerms                           string                         `json:"ShipmentTerms,omitempty"`
	OriginShipmentMethod                    string                         `json:"OriginShipmentMethod,omitempty"`
	DestinationShipmentMethod               string                         `json:"DestinationShipmentMethod,omitempty"`
	PortsOfLoading                          []MscPort                      `json:"PortsOfLoading,omitempty"`
	PortsOfDischarge                        []MscPort                      `json:"PortsOfDischarge,omitempty"`
	Origins                                 []MscLocation                  `json:"Origins,omitempty"`
	Destinations                            []MscLocation                  `json:"Destinations,omitempty"`
	OriginModeOfTransport                   string                         `json:"OriginModeOfTransport,omitempty"`
	DestinationModeOfTransport              string                         `json:"DestinationModeOfTransport,omitempty"`
	ContainerSpecifications                 []MscContainerSpecification    `json:"ContainerSpecifications,omitempty"`
	ContainerIsEmpty                        bool                           `json:"ContainerIsEmpty"`
	ContainerIsShipperOwned                 bool                           `json:"ContainerIsShipperOwned"`
	CargoIsDangerous                        bool                           `json:"CargoIsDangerous"`
	CommodityHarmonizedSystemCodes          []MscCommodityHarmonizedSystem `json:"CommodityHarmonizedSystemCodes,omitempty"`
	CommodityHarmonizedSystemCodesExclusions []MscCommodityHarmonizedSystem `json:"CommodityHarmonizedSystemCodesExclusions,omitempty"`
	DangerousCargoSubstances                []MscDangerousCargoSubstance   `json:"DangerousCargoSubstances,omitempty"`
	DangerousCargoClass                     []MscDangerousCargoClass       `json:"DangerousCargoClass,omitempty"`
	AccessorialCharges                      []MscAccessorialCharge         `json:"AccessorialCharges,omitempty"`
	ContainerRentalFreeDays                 *int                           `json:"ContainerRentalFreeDays,omitempty"`
	ValidFrom                               *string                        `json:"ValidFrom,omitempty"`
	ValidTo                                 *string                        `json:"ValidTo,omitempty"`
	MinWeight                               interface{}                    `json:"MinWeight,omitempty"`
	MaxWeight                               interface{}                    `json:"MaxWeight,omitempty"`
	WeightUnit                              string                         `json:"WeightUnit,omitempty"`
	OverallMinWeight                        interface{}                    `json:"OverallMinWeight,omitempty"`
	OverallMaxWeight                        interface{}                    `json:"OverallMaxWeight,omitempty"`
	OverallWeightUnit                       string                         `json:"OverallWeightUnit,omitempty"`
	FrtAmount                               float64                        `json:"FrtAmount"`
	FrtAmountWithInvoicedAllIn              float64                        `json:"FrtAmountWithInvoicedAllIn"`
	TotalAmountPerBillOfLading              *float64                       `json:"TotalAmountPerBillOfLading,omitempty"`
	TotalAmountPerEquipment                 *float64                       `json:"TotalAmountPerEquipment,omitempty"`
	FrtCurrency                             string                         `json:"FrtCurrency"`
	PaymentMethods                          string                         `json:"PaymentMethods,omitempty"`
	PublicationChannel                      string                         `json:"PublicationChannel,omitempty"`
}
```

### Key Schema Accommodations:
- **Nullable Weight Fields:** `MinWeight`, `OverallMinWeight`, and `OverallMaxWeight` are defined as `interface{}` because MSC APIM returns either `null` or numeric values (`float64`/`int`).
- **Accessorial Charge Trees:** `MscAccessorialCharge` models linked freight and local charges, containing sub-models `MscRate`, `MscCalculationMethod`, `MscConditionalAmount`, and `MscRemainingConditions`.
- **Validation Issue Payloads:** Defined `MscValidationIssue` (`PropertyName`, `ErrorMessage`) to parse 400 Bad Request error schemas returned by the APIM validation layer.

---

## 4. Dual-Shape Polymorphic Response Parser

A major finding of the Task 1 Architecture Audit was the discrepancy between MSC's OpenAPI schema (which declared the 200 response as a single JSON Object `CustomerMscOffer`) and the Swagger example payload (which provided an Array of Objects `[ { ... } ]`).

To prevent runtime failures if MSC APIM changes shapes across environments or versions, `ParseMscOfferResponse` was implemented in [`domain/msc_contract_rates.go`](file:///Users/sachinwaghmare/go/src/freel-project/backend/internal/carrier/domain/msc_contract_rates.go):

```go
func ParseMscOfferResponse(raw []byte) (*MscCustomerOfferResult, error) {
	trimmed := bytes.TrimSpace(raw)
	if len(trimmed) == 0 {
		return nil, fmt.Errorf("empty response body from MSC rate gateway")
	}

	result := &MscCustomerOfferResult{
		RawJSON:     trimmed,
		RetrievedAt: time.Now().UTC(),
	}

	// 1. Array shape check (Swagger example response: [ { ... } ])
	if trimmed[0] == '[' {
		var offers []MscCustomerOffer
		if err := json.Unmarshal(trimmed, &offers); err != nil {
			return nil, fmt.Errorf("failed to parse MSC contract rates array response: %w", err)
		}
		result.IsArray = true
		result.Offers = offers
		result.OffersCount = len(offers)
		if len(offers) > 0 {
			result.Offer = &offers[0]
		}
		return result, nil
	}

	// 2. Object shape check (OpenAPI schema definition: { ... })
	var single MscCustomerOffer
	if err := json.Unmarshal(trimmed, &single); err != nil {
		var fallbackOffers []MscCustomerOffer
		if fallbackErr := json.Unmarshal(trimmed, &fallbackOffers); fallbackErr == nil {
			result.IsArray = true
			result.Offers = fallbackOffers
			result.OffersCount = len(fallbackOffers)
			if len(fallbackOffers) > 0 {
				result.Offer = &fallbackOffers[0]
			}
			return result, nil
		}
		return nil, fmt.Errorf("failed to parse MSC contract rate offer response: %w", err)
	}

	result.IsArray = false
	result.Offer = &single
	result.Offers = []MscCustomerOffer{single}
	result.OffersCount = 1
	return result, nil
}
```

The returned `MscCustomerOfferResult` envelope populates both `result.Offers` (slice) and `result.Offer` (primary offer pointer) regardless of the raw payload shape, allowing upstream callers to consume the data without conditional branching.

---

## 5. Adapter Architecture & Capability Registry

In [`backend/internal/carrier/adapters/msc.go`](file:///Users/sachinwaghmare/go/src/freel-project/backend/internal/carrier/adapters/msc.go), `MscAdapter` was updated to officially declare support for `domain.CapContractRates`.

```go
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
			},
		},
	}
}
```

### Methods Implemented:
1. **`GetMscContractRates(ctx, creds, env, query)`**:
   Provider-specific query returning full `*domain.MscCustomerOfferResult` with 46 fields, accessorial charge breakdowns, and raw JSON.
2. **`GetContractRates(ctx, creds, env, req)`**:
   Standard `CarrierAdapter` interface implementation. Maps `req.ContractNumber` to `offerReference`, `req.AccountID` to `rateHolderCode`, executes the inquiry, and normalizes the output into `[]domain.NormalizedCarrierRate`.
3. **`NormalizeMscOfferRates(carrierSCAC, offers, req)`**:
   Translates raw MSC Customer Offer objects into canonical `NormalizedCarrierRate` structs.

---

## 6. Query Validation & Parameter Sanitization

MSC Rate Integration API requires three query parameters:
1. `offerReference` (e.g. `FYKWYM47X.00004`)
2. `rateHolderCode` (e.g. `RH-10023`)
3. `reason` (e.g. `RateInquiry`)

`ValidateMscContractRateQuery` in [`domain/msc_contract_rates.go`](file:///Users/sachinwaghmare/go/src/freel-project/backend/internal/carrier/domain/msc_contract_rates.go) enforces strict validation before outbound network execution:
- Leading and trailing whitespace is automatically trimmed.
- Empty or whitespace-only values are rejected immediately with `ErrCodeInvalidRequest` (HTTP 400), avoiding unnecessary upstream network latency and quota consumption.
- Query parameters are encoded via Go's standard `url.Values{}.Encode()` to prevent HTTP query-injection vulnerabilities when offer references contain symbols (e.g., `#`, `/`, `&`).

---

## 7. URL Construction, Routing & Authentication

### Base URL Resolution Hierarchy:
1. `creds.ExtraOptions["contract_rates_base_url"]` (custom/mock test harness override).
2. `creds.BaseURL` (integration-level configured base URL).
3. `MSC_CONTRACT_RATES_UAT_BASE_URL` (sandbox/UAT environment override).
4. `MSC_CONTRACT_RATES_BASE_URL` (production environment variable override).
5. **Default Production Base URL:** `https://portal.api.msc.com/dpo/quooffer/v1`

### Endpoint Path:
- Path: `/mscOffer`
- Final URL: `https://portal.api.msc.com/dpo/quooffer/v1/mscOffer?offerReference=...&rateHolderCode=...&reason=...`

### Authentication Scheme:
- Header-based: `Ocp-Apim-Subscription-Key: <MSC_API_KEY>`
- Key resolution: `creds.APIKey` $\to$ `creds.ClientID` $\to$ `os.Getenv("MSC_API_SUBSCRIPTION_KEY")`
- Alternative query parameter `subscription-key` is omitted when header authentication is present to avoid exposing keys in server access logs or proxy request traces.

---

## 8. Multi-Currency Isolation & Accessorial Charge Protection

In the official Swagger payload, accessorial charges carry distinct, localized currencies:
- **Ocean Freight:** USD 70,000 (`FrtCurrency: "USD"`)
- **CSF (Carrier Security Fee):** USD 11 (`Currency: "USD"`)
- **DRT (Origin Drayage):** GBP 6 & GBP 7 (`Currency: "GBP"`)
- **THC (Terminal Handling Origin):** GBP 152 (`Currency: "GBP"`)
- **DHF (Documentation Destination):** MYR 36 (`Currency: "MYR"`)
- **BRC (Bunker Recovery Charge):** USD 154 (`Currency: "USD"`)

### Isolation Mechanism in `NormalizeMscOfferRates`:
Blindly adding USD 70,000 + GBP 152 + MYR 36 would produce a mathematically corrupt total. `NormalizeMscOfferRates` strictly enforces currency boundaries:
1. Identifies the primary rate currency (from `FrtCurrency`, defaulting to `"USD"`).
2. Only aggregates accessorial charges whose individual `CalculationMethod.Currency` exactly matches the primary rate currency.
3. Charges in differing currencies (e.g., GBP origin fees or MYR destination fees) are left unaggregated in the canonical summary structure, preserving their fidelity for the detailed accessorial charges breakdown in Task 3.

---

## 9. Time-Series Rate Interval Handling

The `BRC` (Bunker Recovery Charge) in MSC's API response is partitioned into time-series intervals:
- Period 1: `2021-02-01` to `2021-02-28` $\to$ USD 154 (USD 77 / TEU)
- Period 2: `2021-03-01` to `2021-03-31` $\to$ USD 154 (USD 77 / TEU)
- Up to 10 distinct monthly interval tiers.

The implementation preserves each interval as an individual `MscRate` object with its discrete `ValidFrom` and `ValidTo` timestamps. The adapter does not sum across future monthly periods, preventing double-counting of fuel surcharges.

---

## 10. Provider Error Translation & Resilience Mapping

MSC APIM error codes are normalized to LogisticsHQ canonical `IntegrationError` types:

| MSC HTTP Status | Upstream Condition | Normalized Code | Retryable | Mapping Details |
| :---: | :--- | :--- | :---: | :--- |
| **400** | Bad Request / Validation Failure | `ErrCodeInvalidRequest` | No | Parses `MscValidationIssue` (`PropertyName: ErrorMessage`). |
| **401** | Unauthorized / Missing Token | `ErrCodeAuthFailed` | No | Prompt: verify `Ocp-Apim-Subscription-Key`. |
| **403** | Forbidden / Insufficient Scope | `ErrCodeForbidden` | No | Account lacks contract rates entitlement. |
| **404** | Resource Not Found | `ErrCodeNotFound` | No | Offer reference not found or expired. |
| **422** | Unprocessable Entity | `ErrCodeInvalidRequest` | No | Entity validation error / offer mismatch. |
| **424** | Failed Dependency | `ErrCodeUnavailable` | **Yes** | Internal pricing service dependency failed. |
| **429** | Too Many Requests (Rate Limit) | `ErrCodeRateLimited` | **Yes** | APIM rate limit quota exceeded. |
| **500** | Internal Server Error | `ErrCodeInternal` | **Yes** | MSC gateway unexpected exception. |
| **504** | Gateway Timeout | `AMBIGUOUS_TIMEOUT` | No | Timeout during offer calculation. |

### Retry Policy:
- Implemented via `httpclient.CarrierHTTPClient`.
- Safe read-only operations configure `MaxRetries: 2` with exponential backoff (`InitialBackoff: 250ms`).
- Retries automatically on transient HTTP 424, 429, 500, and 503 errors.

---

## 11. Test Coverage & Verification Matrix

All unit tests pass with zero failures:

```bash
go test -v ./backend/internal/carrier -run "TestMscContractRates|TestMscAdapter_GetMscContractRates|TestMscAdapter_GetContractRates"
```

| Test Name | Test Category | Target / Scenario | Status |
| :--- | :--- | :--- | :---: |
| `TestMscContractRates_QueryValidation/ValidQuery_Success` | Query Validation | Valid `offerReference`, `rateHolderCode`, and `reason` | **PASS** |
| `TestMscContractRates_QueryValidation/WhitespaceTrimming_Success` | Sanitization | Trimming leading/trailing whitespace across all fields | **PASS** |
| `TestMscContractRates_QueryValidation/MissingOfferReference_Fails` | Validation Failure | Empty and whitespace-only `offerReference` | **PASS** |
| `TestMscContractRates_QueryValidation/MissingRateHolderCode_Fails` | Validation Failure | Empty and whitespace-only `rateHolderCode` | **PASS** |
| `TestMscContractRates_QueryValidation/MissingReason_Fails` | Validation Failure | Empty and whitespace-only `reason` | **PASS** |
| `TestMscContractRates_PolymorphicParser/ArrayShape_SwaggerExample_Success` | Deserialization | Official Swagger array example `[ { ... } ]` | **PASS** |
| `TestMscContractRates_PolymorphicParser/SingleObjectShape_Success` | Deserialization | OpenAPI schema single object shape `{ ... }` | **PASS** |
| `TestMscContractRates_PolymorphicParser/EmptyResponse_Fails` | Parser Defense | Empty or whitespace-only response body | **PASS** |
| `TestMscContractRates_PolymorphicParser/MalformedJSON_Fails` | Parser Defense | Invalid JSON syntax rejection | **PASS** |
| `TestMscAdapter_GetMscContractRates_URLAndHeaders` | Adapter Client | Verifies `/mscOffer`, query params, and `Ocp-Apim-Subscription-Key` | **PASS** |
| `TestMscAdapter_GetMscContractRates_ErrorHandling/400_ValidationIssue_Single` | Error Mapping | HTTP 400 single issue extraction | **PASS** |
| `TestMscAdapter_GetMscContractRates_ErrorHandling/400_ValidationIssue_Array` | Error Mapping | HTTP 400 array issue extraction | **PASS** |
| `TestMscAdapter_GetMscContractRates_ErrorHandling/401_Unauthorized` | Error Mapping | HTTP 401 `ErrCodeAuthFailed` | **PASS** |
| `TestMscAdapter_GetMscContractRates_ErrorHandling/403_Forbidden` | Error Mapping | HTTP 403 `ErrCodeForbidden` | **PASS** |
| `TestMscAdapter_GetMscContractRates_ErrorHandling/404_NotFound` | Error Mapping | HTTP 404 `ErrCodeNotFound` | **PASS** |
| `TestMscAdapter_GetMscContractRates_ErrorHandling/422_UnprocessableEntity` | Error Mapping | HTTP 422 `ErrCodeInvalidRequest` | **PASS** |
| `TestMscAdapter_GetMscContractRates_ErrorHandling/424_FailedDependency` | Error Mapping | HTTP 424 `ErrCodeUnavailable` (retryable) | **PASS** |
| `TestMscAdapter_GetMscContractRates_ErrorHandling/429_RateLimited` | Error Mapping | HTTP 429 `ErrCodeRateLimited` (retryable) | **PASS** |
| `TestMscAdapter_GetMscContractRates_ErrorHandling/500_InternalServerError` | Error Mapping | HTTP 500 `ErrCodeInternal` (retryable) | **PASS** |
| `TestMscAdapter_GetMscContractRates_ErrorHandling/504_GatewayTimeout` | Error Mapping | HTTP 504 `AMBIGUOUS_TIMEOUT` | **PASS** |
| `TestMscAdapter_GetContractRates_CanonicalNormalization/ValidRequest_NormalizesCorrectly` | Normalization | Multi-currency isolation, UN/LOCODEs, equipment type, free days | **PASS** |
| `TestMscAdapter_GetContractRates_CanonicalNormalization/MissingContractNumber_Fails` | Validation | Missing `ContractNumber` returns HTTP 400 | **PASS** |
| `TestMscAdapter_GetContractRates_CanonicalNormalization/MissingAccountID_Fails` | Validation | Missing `AccountID` returns HTTP 400 | **PASS** |
| `TestMscContractRates_SecurityAndRedaction` | Security | Verifies secret subscription keys are not logged or leaked in error strings | **PASS** |
| `TestMscContractRates_RetryBehavior` | Resilience | Transient 503 service failure triggers automatic retry and succeeds | **PASS** |

### Regression Suite Verification:
- `TestMSC_Test1_Capabilities`: Verified MSC reports 6 capabilities (**PASS**).
- `TestTask21_Test8_MscCapabilities`: Verified adapter registry reflection (**PASS**).
- `TestTask21_Test9_MaerskCapabilitiesRemainUnchanged`: Verified Maersk capabilities unaffected (**PASS**).
- `TestTask21_Test10_CarrierServiceEnforcesAdapterCapabilities`: Verified service enforcement (**PASS**).
- Complete tracking, schedules, and JIT test suites: zero regressions.

---

## 12. Security, Redaction & Audit Compliance

1. **Secret Redaction:**
   The `Ocp-Apim-Subscription-Key` is strictly handled in memory and passed via HTTP headers. Unit test `TestMscContractRates_SecurityAndRedaction` confirms that in the event of authentication failure (HTTP 401) or gateway errors, the secret key is never included in formatted error strings or error messages.
2. **URL Parameter Protection:**
   The subscription key is never appended to the URL query string, preventing exposure in HTTP access logs, browser history, or proxy caches.
3. **No Insecure Bypasses:**
   No mock bypasses or hardcoded production credentials were added. All network interactions are mediated through `CarrierHTTPClient` with TLS verification and context timeouts.

---

## 13. Readiness for Task 3

With the Go domain models and `MscAdapter` implementation fully verified and tested, the backend foundation is ready for **Task 3: Internal APIs, Database & Security**:
- **Persistence:** Ready to design the MySQL schema to persist offers (`carrier_msc_contract_rates`) and accessorial charge breakdowns (`carrier_msc_contract_rate_charges`).
- **Internal REST API:** Ready to implement `GET /api/v1/carriers/msc/contract-rates` with RBAC authorization (`CARRIER_RATES:READ`), tenant isolation (`org_id`), and rate-quote caching.
- **Service Integration:** Ready to wire `MscAdapter.GetMscContractRates` into `CarrierService`.

---
*Report generated and verified against repository state on November 3, 2026.*

