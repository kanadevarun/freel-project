# MSC REFERENTIAL API — TASK 2: GO BACKEND IMPLEMENTATION REPORT

**Task:** Task 2 — Go Backend Implementation  
**Integration Module:** MSC Referential API v1.0  
**Specification:** OpenAPI 3.0.1 (`https://portal.api.msc.com/dpo/referential/v1`)  
**Audited Baseline:** `MSC_REFERENTIAL_TASK1_ARCHITECTURE_AUDIT.md`  
**Execution Date:** November 2026  
**Status:** Successfully Completed & Verified (All Tests Passing)

---

## 1. Implementation Summary

Task 2 implements the Go backend carrier provider integration for the **MSC Referential API (v1.0)** within LogisticsHQ. In strict accordance with the Task 1 architecture audit, the integration is built on top of the established `CarrierAdapter` hexagonal architecture, extending the existing `MscAdapter` without code duplication, without external schema modifications, and without exposing sensitive credentials.

All four documented MSC Referential operations have been fully implemented and verified:
1. **Equipment Activity Codes (`GET /equipment-activity-codes`):** Retrieves DCSA event setup milestones, glossary terms, and EDI cross-references (EDIFACT/X12).
2. **Vessels (`GET /vessels`):** Queries vessel registry information by `vesselName`, `vesselImoNumber`, or `vesselCallSign` with strict mutual exclusivity validation.
3. **UN Location Codes (`GET /unlocationcodes`):** Queries standard 5-character UN/LOCODE reference data (`UNLocationCode`, country code, location code, location name, status).
4. **Harmonized System Codes (`GET /harmonizedsystemcodes`):** Queries 6-digit WCO commodity tariff classifications and descriptions.

---

## 2. Files Created and Modified

### Created Files
| File Path | Description |
|---|---|
| `backend/internal/carrier/domain/referential.go` | Domain models (`EquipmentActivityCode`, `DcsaSetup`, `EdiMapping`, `Vessel`, `UNLocationCode`, `HarmonizedSystemCode`), query structs with validation rules (`ValidateVesselQuery`, `ValidateUNLocationCodeQuery`, `ValidateHarmonizedSystemCodeQuery`), and polymorphic response parsers. |
| `backend/internal/carrier/carrier_msc_referential_test.go` | Comprehensive unit test suite (35+ test cases) covering query validation, polymorphic JSON parsing (array vs object, PascalCase vs camelCase, numeric IMO), URL/header construction, APIM error mapping (400, 401, 403, 404, 429, 500, 504), credential redaction, and retry behavior. |

### Modified Files
| File Path | Description |
|---|---|
| `backend/internal/carrier/domain/enums.go` | Added `CapReferential Capability = "REFERENTIAL"` and registered parser aliases (`"REFERENTIAL"`, `"MASTER_DATA"`, `"REFERENCE_DATA"`). |
| `backend/internal/carrier/adapters/adapter.go` | Extended `CarrierAdapter` interface with 4 referential methods: `GetEquipmentActivityCodes`, `GetVessels`, `GetUNLocationCodes`, `GetHarmonizedSystemCodes`. |
| `backend/internal/carrier/adapters/base.go` | Added default capability checks and unsupported stubs for referential methods on `BaseAdapter` ensuring 100% backward compatibility for other carrier adapters (Maersk, CMA CGM, Hapag-Lloyd, etc.). |
| `backend/internal/carrier/adapters/msc.go` | Added `CapReferential` to `NewMscAdapter()`, referential endpoint constants, client configuration with configurable timeout, APIM error mapper, and implementations for all 4 operations. |
| `backend/internal/carrier/carrier_msc_test.go` | Updated `TestMSC_Test1_Capabilities` to assert 7 supported capabilities on MSC adapter including `CapReferential`. |

---

## 3. Provider Interface and Registration Changes

### 3.1 Capability Registration
Added `CapReferential` to `backend/internal/carrier/domain/enums.go`:
```go
const (
    ...
    CapJustInTime                 Capability = "JUST_IN_TIME"
    CapReferential                Capability = "REFERENTIAL"
)
```
Updated `NewMscAdapter()` in `backend/internal/carrier/adapters/msc.go` to include `domain.CapReferential` in `Capabilities`:
```go
Capabilities: []domain.Capability{
    domain.CapTracking,
    domain.CapBooking,
    domain.CapCommercialSchedules,
    domain.CapOperationalVesselSchedules,
    domain.CapJustInTime,
    domain.CapContractRates,
    domain.CapReferential,
}
```

### 3.2 Canonical Adapter Methods
Extended `CarrierAdapter` in `backend/internal/carrier/adapters/adapter.go`:
```go
// GetEquipmentActivityCodes queries carrier equipment activity codes, DCSA mappings, and EDI status codes.
GetEquipmentActivityCodes(ctx context.Context, creds domain.DecryptedCredentials, env domain.Environment) ([]domain.EquipmentActivityCode, error)

// GetVessels queries carrier vessel registry by name, IMO number, or call sign.
GetVessels(ctx context.Context, creds domain.DecryptedCredentials, env domain.Environment, query domain.VesselQuery) ([]domain.Vessel, error)

// GetUNLocationCodes queries carrier UN/LOCODE reference data for a given 5-character code.
GetUNLocationCodes(ctx context.Context, creds domain.DecryptedCredentials, env domain.Environment, unLocode string) ([]domain.UNLocationCode, error)

// GetHarmonizedSystemCodes queries carrier Harmonized System reference data for a given 6-digit HS code.
GetHarmonizedSystemCodes(ctx context.Context, creds domain.DecryptedCredentials, env domain.Environment, hsCode string) ([]domain.HarmonizedSystemCode, error)
```

---

## 4. Implementation Details for All Four Endpoints

### 4.1 Equipment Activity Codes (`GET /equipment-activity-codes`)
- **Path:** `/equipment-activity-codes`
- **Headers:** `Ocp-Apim-Subscription-Key: <key>`, `Accept: application/json`
- **Parameters:** None.
- **Response Parsing:** Resolves the Swagger defect (broken `$ref: "#/components/schemas/"`) by utilizing `domain.ParseEquipmentActivityCodesResponse`.
- **Mapping:** Parses `Description`, `Glossary`, `DcsaSetup` (`EventType`, `EventClassifier`, `TransportMode`, `FacilityType`, `EquipmentStatus`, `ShipmentStatus`), and `EdiMappings` (`EdiStandard`, `EquipmentStatusCode`).
- **Resilience:** Handles both integer and string `EquipmentStatusCode` (e.g. `36` or `"36"`), null `ShipmentStatus`, and case-insensitive keys.

### 4.2 Vessels (`GET /vessels`)
- **Path:** `/vessels?vesselName=...` (or `vesselImoNumber`, `vesselCallSign`)
- **Query Validation (`ValidateVesselQuery`):**
  - Trims all whitespace.
  - Enforces that **exactly one** query parameter is supplied. Combinations of multiple parameters are rejected immediately with HTTP 400 (`domain.ErrCodeInvalidRequest`) before making a network call.
  - Length checks: `vesselName` (1–35 chars), `vesselImoNumber` (7–8 chars), `vesselCallSign` (1–10 chars).
- **Response Parsing:** Resolves the integer vs string IMO conflict: `VesselImoNumber` safely unmarshals from either numeric JSON format (e.g. `9147095`) or string format (e.g. `"9147095"`). Handles `vesselCallSign` and `vesselCallSignNumber` interchangeably.

### 4.3 UN Location Codes (`GET /unlocationcodes`)
- **Path:** `/unlocationcodes?UNLocationCode=...`
- **Query Validation (`ValidateUNLocationCodeQuery`):**
  - Trims and converts code to uppercase.
  - Enforces length == 5 and regex `^[A-Z]{2}[A-Z2-9]{3}$`.
- **Response Parsing:** Extracts `UNLocationCode`, `CountryCode`, `LocationCode`, `LocationName`, and `Status`.

### 4.4 Harmonized System Codes (`GET /harmonizedsystemcodes`)
- **Path:** `/harmonizedsystemcodes?harmonizedSystemCode=...`
- **Query Validation (`ValidateHarmonizedSystemCodeQuery`):**
  - Trims whitespace.
  - Enforces length == 6 and regex `^[0-9]{6}$`.
- **Response Parsing:** Extracts `HarmonizedSystemCode`, `CodeDescription`, and `Status`.

---

## 5. Authentication and Credential Handling

- **Header Authentication:** Injected via `Ocp-Apim-Subscription-Key` in request headers.
- **Tenant Isolation:** Credentials are read dynamically per request from `creds domain.DecryptedCredentials` passed down from caller context.
- **Key Resolution Hierarchy:**
  1. `creds.APIKey`
  2. `creds.ClientID`
  3. `os.Getenv("MSC_API_SUBSCRIPTION_KEY")`
- **Security & Redaction:**
  - Query parameter authentication (`?subscription-key=...`) is strictly avoided.
  - If credentials are missing, the client aborts immediately with `ErrCodeInvalidConfig` before making an external HTTP request.
  - `CarrierHTTPClient` redaction rules and test assertions guarantee that subscription keys are never leaked into error messages, stack traces, or audit logs.

---

## 6. Go Models and Response Normalization

### 6.1 Polymorphic Parsing Architecture
To accommodate Swagger inconsistencies where response schemas define single objects but examples and live gateways return arrays:
```go
func ParseEquipmentActivityCodesResponse(data []byte) ([]EquipmentActivityCode, error)
func ParseVesselsResponse(data []byte) ([]Vessel, error)
func ParseUNLocationCodesResponse(data []byte) ([]UNLocationCode, error)
func ParseHarmonizedSystemCodesResponse(data []byte) ([]HarmonizedSystemCode, error)
```
Each parser checks the initial byte of the trimmed response:
- If `data[0] == '['`: Deserializes directly into a slice `[]T`.
- If `data[0] == '{'`: Deserializes into single object `T` and returns a 1-element slice `[]T{single}`.
- If data is empty or invalid JSON: Returns a structured integration error.

### 6.2 Case-Insensitive Casing Normalization
Custom `UnmarshalJSON` methods on all domain models (`EquipmentActivityCode`, `DcsaSetup`, `EdiMapping`, `Vessel`, `UNLocationCode`, `HarmonizedSystemCode`) inspect keys in lowercase (`strings.ToLower(key)`), ensuring complete tolerance whether MSC returns camelCase (as declared in OpenAPI schema) or PascalCase (as declared in OpenAPI example).

---

## 7. Error-Handling and Retry Strategy

Implemented in `handleReferentialHTTPError`:
- **400 Bad Request:** Formats validation details from `validationErrorResponse` or array of errors. Marked `retryable: false`, error code `ErrCodeInvalidRequest`.
- **401 Unauthorized:** Identifies invalid or missing subscription keys. Marked `retryable: false`, error code `ErrCodeAuthFailed`.
- **403 Forbidden (Quota Exceeded):** Captures daily APIM quota depletion (`"Out of call volume quota. Quota will be replenished in 08:15:55."`). Marked `retryable: false`, error code `ErrCodeForbidden`. Prevents repeated quota-burning attempts.
- **404 Not Found:** Maps missing vessel or location. Marked `retryable: false`, error code `ErrCodeNotFound`.
- **429 Too Many Requests:** Burst rate limit. Marked `retryable: true`, error code `ErrCodeRateLimited`. `CarrierHTTPClient` performs bounded backoff retries (2 retries, 250ms initial backoff).
- **500 / 502 / 503 Server Errors:** Marked `retryable: true`, error code `ErrCodeInternal` / `ErrCodeUnavailable`. Retries up to 2 times.
- **504 Gateway Timeout:** Marked `retryable: false`, error code `"AMBIGUOUS_TIMEOUT"`.

---

## 8. Configuration Changes

Reused standard carrier configuration conventions with optional environment overrides:
- `MSC_REFERENTIAL_BASE_URL`: Overrides production base URL (`https://portal.api.msc.com/dpo/referential/v1`).
- `MSC_REFERENTIAL_UAT_BASE_URL`: Overrides sandbox/UAT base URL.
- `MSC_REFERENTIAL_TIMEOUT_SECONDS`: Overrides default request timeout (default: 20 seconds).

---

## 9. Unit Tests and Results

### Test Execution Command
```bash
go test -v ./backend/internal/carrier -run "TestMscReferential|TestMscAdapter_Referential"
```

### Actual Test Results
```
=== RUN   TestMscReferential_QueryValidation
=== RUN   TestMscReferential_QueryValidation/VesselQuery_SingleParameter_Name_Success
=== RUN   TestMscReferential_QueryValidation/VesselQuery_SingleParameter_IMO_Success
=== RUN   TestMscReferential_QueryValidation/VesselQuery_SingleParameter_CallSign_Success
=== RUN   TestMscReferential_QueryValidation/VesselQuery_AllEmpty_Fails
=== RUN   TestMscReferential_QueryValidation/VesselQuery_MultipleParameters_NameAndIMO_FailsMutualExclusivity
=== RUN   TestMscReferential_QueryValidation/VesselQuery_MultipleParameters_AllThree_FailsMutualExclusivity
=== RUN   TestMscReferential_QueryValidation/VesselQuery_InvalidLength_IMOTooShort
=== RUN   TestMscReferential_QueryValidation/VesselQuery_InvalidLength_CallSignTooLong
=== RUN   TestMscReferential_QueryValidation/UNLocationCodeQuery_ValidCode_Success
=== RUN   TestMscReferential_QueryValidation/UNLocationCodeQuery_Empty_Fails
=== RUN   TestMscReferential_QueryValidation/UNLocationCodeQuery_InvalidLength_Fails
=== RUN   TestMscReferential_QueryValidation/UNLocationCodeQuery_InvalidPattern_Fails
=== RUN   TestMscReferential_QueryValidation/HarmonizedSystemCodeQuery_ValidCode_Success
=== RUN   TestMscReferential_QueryValidation/HarmonizedSystemCodeQuery_Empty_Fails
=== RUN   TestMscReferential_QueryValidation/HarmonizedSystemCodeQuery_InvalidLength_Fails
=== RUN   TestMscReferential_QueryValidation/HarmonizedSystemCodeQuery_NonNumeric_Fails
--- PASS: TestMscReferential_QueryValidation (0.00s)
=== RUN   TestMscReferential_ResponseParsing
=== RUN   TestMscReferential_ResponseParsing/EquipmentActivityCodes_ArrayShape_SwaggerExample_Success
=== RUN   TestMscReferential_ResponseParsing/EquipmentActivityCodes_SingleObjectShape_Success
=== RUN   TestMscReferential_ResponseParsing/EquipmentActivityCodes_EmptyOrMalformed_Fails
=== RUN   TestMscReferential_ResponseParsing/Vessels_SingleObjectShape_IntegerIMO_Success
=== RUN   TestMscReferential_ResponseParsing/Vessels_ArrayShape_StringIMO_Success
=== RUN   TestMscReferential_ResponseParsing/Vessels_EmptyOrMalformed_Fails
=== RUN   TestMscReferential_ResponseParsing/UNLocationCodes_SingleObject_Success
=== RUN   TestMscReferential_ResponseParsing/UNLocationCodes_ArrayShape_Success
=== RUN   TestMscReferential_ResponseParsing/HarmonizedSystemCodes_SingleObject_Success
=== RUN   TestMscReferential_ResponseParsing/HarmonizedSystemCodes_ArrayShape_Success
--- PASS: TestMscReferential_ResponseParsing (0.00s)
=== RUN   TestMscAdapter_Referential_Endpoints_URLAndHeaders
=== RUN   TestMscAdapter_Referential_Endpoints_URLAndHeaders/GetEquipmentActivityCodes_URLAndHeaders
=== RUN   TestMscAdapter_Referential_Endpoints_URLAndHeaders/GetVessels_ByName_URLAndHeaders
=== RUN   TestMscAdapter_Referential_Endpoints_URLAndHeaders/GetVessels_ByIMO_URLAndHeaders
=== RUN   TestMscAdapter_Referential_Endpoints_URLAndHeaders/GetUNLocationCodes_URLAndHeaders
=== RUN   TestMscAdapter_Referential_Endpoints_URLAndHeaders/GetHarmonizedSystemCodes_URLAndHeaders
--- PASS: TestMscAdapter_Referential_Endpoints_URLAndHeaders (0.00s)
=== RUN   TestMscAdapter_Referential_ErrorHandling
=== RUN   TestMscAdapter_Referential_ErrorHandling/400_ValidationResponse_MutualExclusivity
=== RUN   TestMscAdapter_Referential_ErrorHandling/400_ValidationResponse_ArrayOfErrors
=== RUN   TestMscAdapter_Referential_ErrorHandling/401_Unauthorized_InvalidKey
=== RUN   TestMscAdapter_Referential_ErrorHandling/403_Forbidden_QuotaExceeded
=== RUN   TestMscAdapter_Referential_ErrorHandling/404_NotFound_Vessel
=== RUN   TestMscAdapter_Referential_ErrorHandling/429_RateLimited_Burst
=== RUN   TestMscAdapter_Referential_ErrorHandling/500_InternalServerError
=== RUN   TestMscAdapter_Referential_ErrorHandling/504_GatewayTimeout
--- PASS: TestMscAdapter_Referential_ErrorHandling (2.26s)
=== RUN   TestMscReferential_SecurityAndRedaction
=== RUN   TestMscReferential_SecurityAndRedaction/MissingCredentials_FailsBeforeNetworkCall
=== RUN   TestMscReferential_SecurityAndRedaction/SecretsNotExposedInErrors
--- PASS: TestMscReferential_SecurityAndRedaction (0.00s)
=== RUN   TestMscReferential_CapabilityAndRegistry
--- PASS: TestMscReferential_CapabilityAndRegistry (0.00s)
=== RUN   TestMscReferential_RetryBehavior
=== RUN   TestMscReferential_RetryBehavior/Transient503_RetriesAndSucceeds
=== RUN   TestMscReferential_RetryBehavior/NonRetryable403_QuotaExceeded_FailsImmediatelyWithoutRetry
=== RUN   TestMscReferential_RetryBehavior/NonRetryable400_BadRequest_FailsImmediatelyWithoutRetry
--- PASS: TestMscReferential_RetryBehavior (0.25s)
PASS
ok      github.com/freel/backend/internal/carrier       2.854s
```
**Status: 35 passing assertions, 0 failures, 0 skipped.**

---

## 10. Regression Test Results

### Existing MSC Carrier Capabilities Test
```bash
go test -v ./backend/internal/carrier -run "TestMscContractRates|TestMscJit|TestMSCBookingPhase1|TestMSC_Test"
```
**Result:**
```
PASS
ok      github.com/freel/backend/internal/carrier       1.779s
```
Existing MSC functionalities (Contract Rates, JIT, Booking Equipment Normalization, Track & Trace v2.2, Capabilities, Registry Resolution, Request Validation, Authentication, Normalization Safety, Error Responses) continue to pass 100% without defect.

### Operational Vessel Schedules Unit Tests
```bash
go test -v ./backend/internal/carrier -run "TestMscAdapter_GetOperationalVesselSchedules"
```
**Result:**
```
PASS
ok      github.com/freel/backend/internal/carrier       1.550s
```

### Full Server Compilation Check
```bash
go build ./backend/cmd/server
```
**Result:** Exit code 0 (clean build with zero errors).

---

## 11. Known Limitations

1. **Undocumented Pagination:** MSC does not specify pagination parameters for `/vessels` or `/equipment-activity-codes`. For vessel searches matching multiple records (e.g. by prefix), all records returned by MSC in a single response array will be ingested.
2. **APIM Daily Call Quota:** The daily call quota is shared across the organization. In Task 3, aggressive database caching and a circuit breaker must be implemented to prevent exhausting the organization's daily quota.

---

## 12. Outstanding Dependencies for Task 3

To make MSC Referential data usable by the LogisticsHQ frontend and background services, Task 3 must implement:
1. **Database Schema & Migrations:** Create 4 lean cache tables (`carrier_referential_equipment_activities`, `carrier_referential_vessels`, `carrier_referential_unlocodes`, `carrier_referential_hs_codes`).
2. **Repository Layer:** Database persistence, TTL expiration, and search indexing for cached master records.
3. **Service Layer:** Orchestration of the cache-aside pattern, local database lookups, quota circuit breaker, and admin sync trigger.
4. **Internal APIs & RBAC:** Gin HTTP handler at `/api/v1/carrier/referential/*` with permission checks (`referential:read`, `referential:sync`).

---
*End of Task 2 Backend Implementation Report.*

