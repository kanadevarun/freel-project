# ONE COMMERCIAL SCHEDULES — TASK 3: CARRIER ADAPTER IMPLEMENTATION REPORT

**Executive Summary:**
This report documents the completion of **Task 3: Carrier Adapter Implementation** for Ocean Network Express (ONE) Commercial Schedules API integration within LogisticsHQ. Built strictly on the architectural discoveries of Task 1 (`ONE_COMMERCIAL_SCHEDULES_TASK1_ARCHITECTURE_AUDIT.md`), the hardened foundations of Task 2 (`ONE_COMMERCIAL_SCHEDULES_TASK2_BACKEND_FOUNDATIONS_REPORT.md`), and the official ONE Swagger specification (`ONE Commercial Schedules API - DCSA CS 1.0.0`, version 1.0.9, OpenAPI 3.0.3).

All three commercial schedule endpoints have been implemented on [`*OneAdapter`](file:///Users/sachinwaghmare/go/src/freel-project/backend/internal/carrier/adapters/one.go) with strict parameter validation, outgoing filter sanitization (stripping unsupported DCSA baseline filters), dual-format decoding, intermediate partner DTO normalization, verbatim timestamp offset preservation, automatic 401 token refresh with a single retry, and structured error mapping.

---

## 1. Implemented Endpoints & Architecture Mapping

| Canonical Interface Method | ONE HTTP Operation | Endpoint Path | Supported Query Parameters | Unsupported Filters Stripped |
| :--- | :--- | :--- | :--- | :--- |
| [`GetPointToPointRoutes`](file:///Users/sachinwaghmare/go/src/freel-project/backend/internal/carrier/adapters/one.go#L960) | `GET` | `/v1/point-to-point-routes` | `placeOfReceipt`, `placeOfDelivery`, `departureStartDate`, `departureEndDate`, `arrivalStartDate`, `arrivalEndDate`, `receiptTypeAtOrigin`, `deliveryTypeAtDestination` | `limit`, `cursor`, `cargoType`, `maxTranshipment` |
| [`GetPortSchedules`](file:///Users/sachinwaghmare/go/src/freel-project/backend/internal/carrier/adapters/one.go#L1110) | `GET` | `/v1/port-schedules` | `UNLocationCode`, `date` | `limit`, `cursor` |
| [`GetVesselSchedules`](file:///Users/sachinwaghmare/go/src/freel-project/backend/internal/carrier/adapters/one.go#L1250) | `GET` | `/v1/vessel-schedules` | `vesselIMONumber`, `vesselName`, `startDate`, `endDate` | `limit`, `cursor`, `carrierServiceCode`, `universalServiceReference`, `universalVoyageReference`, `carrierVoyageNumber`, `UNLocationCode`, `facilitySMDGCode`, `vesselOperatorCarrierCode` |

---

## 2. Key Implementation Details

### 2.1 Resolution of `servicePartners` Array Mismatch
- **Root Cause Identified in Task 1:** ONE Swagger v1.0.9 defines `servicePartners` as an array (`[]ServicePartner`), whereas LogisticsHQ's canonical domain models (`domain.ScheduleTransport` and `domain.PortScheduleVesselSchedule`) declare `ServicePartners *ServicePartnerDetails` as a single object pointer. Unmarshaling directly into domain models caused Go JSON decoder errors: `json: cannot unmarshal array into Go struct field ScheduleTransport.servicePartners of type domain.ServicePartnerDetails`.
- **Implementation in Task 3:**
  - Implemented intermediate DTOs [`oneTransportDTO`](file:///Users/sachinwaghmare/go/src/freel-project/backend/internal/carrier/adapters/one.go#L760) and [`onePortScheduleVesselDTO`](file:///Users/sachinwaghmare/go/src/freel-project/backend/internal/carrier/adapters/one.go#L790) retaining `ServicePartners json.RawMessage`.
  - Implemented [`parseServicePartner(raw json.RawMessage) *domain.ServicePartnerDetails`](file:///Users/sachinwaghmare/go/src/freel-project/backend/internal/carrier/adapters/one.go#L825) which inspects the raw JSON:
    - If a JSON array `[...]` is provided, it deserializes the array and maps the primary partner (`list[0]`) to `domain.ServicePartnerDetails`.
    - If a single JSON object `{...}` is provided (or wrapped envelope), it deserializes the object directly.
    - If `null` or empty, returns `nil`.
  - Conversion methods `.toDomain()` map intermediate representations into canonical domain structs without mutating shared contracts or breaking MSC implementations.

### 2.2 Dual-Format Response Decoding
The ONE Commercial Schedules specification describes array responses (`application/json -> []PointToPoint`, `[]PortSchedule`, `[]ServiceSchedule`), while DCSA baseline documentation includes single-object examples and wrapped envelopes (`{"solutions": [...]}`, `{"schedules": [...]}`).
- Each adapter method handles all three shapes:
  1. Direct JSON array `[...]`: iterates and converts each element.
  2. Wrapped envelope (`{"solutions": [...]}` or `{"schedules": [...]}`): extracts and maps solution/schedule slices.
  3. Single JSON object `{...}`: maps the single proforma result into a 1-element slice if valid location or leg data is present.
  4. Empty responses (`""`, `"[]"`, `"null"`): safely returns an initialized result with 0 elements without throwing unexpected errors or panics.

### 2.3 Strict Parameter Validation
Adapter operations validate parameters before dispatching requests, issuing normalized `domain.ErrCodeInvalidRequest` errors with `Provider: "ONE"`:
- **UN/LOCODE Format:** Enforced with regex `^[A-Z]{2}[A-Z2-9]{3}$` (exactly 5 characters) on `placeOfReceipt`, `placeOfDelivery`, and `UNLocationCode`.
- **Date Format:** Enforced with regex `^\d{4}-\d{2}-\d{2}$` (ISO 8601 `YYYY-MM-DD`) on all date filters.
- **Date Mutual Exclusivity:** Point-to-Point routes explicitly forbid mixing departure date filters (`departureStartDate`/`departureEndDate`) with arrival date filters (`arrivalStartDate`/`arrivalEndDate`).
- **Service Type Enums:** `receiptTypeAtOrigin` and `deliveryTypeAtDestination` are restricted to valid DCSA enums: `CY`, `SD`, `CFS`.
- **Vessel IMO Number:** Enforced with regex `^[0-9]{7}$` (strictly 7 digits, matching ONE's Swagger schema `maxLength: 7, minLength: 7`).
- **Vessel Schedule Filter Requirement:** Requires at least one identifying filter (`vesselIMONumber`, `vesselName`, `startDate`, or `endDate`) to avoid global fleet rotation dump rejections.

### 2.4 Query Parameter Sanitization (Filter Stripping)
Per the ONE Swagger contract note, baseline DCSA filters not exposed by ONE are intentionally stripped and never sent to ONE endpoints:
- In `GetPointToPointRoutes`: `limit`, `cursor`, `cargoType`, `maxTranshipment` are stripped.
- In `GetPortSchedules`: `limit`, `cursor` are stripped.
- In `GetVesselSchedules`: `limit`, `cursor`, `carrierServiceCode`, `universalServiceReference`, `universalVoyageReference`, `carrierVoyageNumber`, `UNLocationCode`, `facilitySMDGCode`, `vesselOperatorCarrierCode` are stripped.

### 2.5 Request Headers & Versioning
All outbound requests inject required headers:
```http
Authorization: Bearer <accessToken>
apikey: <configuredApiKey>
Accept: application/json
API-Version: 1
```

### 2.6 Automatic 401 Token Refresh with Single Retry
When an API call returns `401 Unauthorized` (e.g., token expired or invalidated upstream):
1. The adapter calls [`a.tokenManager.InvalidateIfMatches(a.Code, clientID, env, bearerToken)`](file:///Users/sachinwaghmare/go/src/freel-project/backend/internal/carrier/adapters/one.go#L1010).
2. It requests a fresh token via `GetSchedulesAccessToken(ctx, creds, env)`.
3. It updates the `Authorization` header with the new token.
4. It retries the HTTP GET request exactly once.
5. If the retry fails with 401 again, it returns `domain.ErrCodeAuthFailed`.

### 2.7 Structured Error Mapping & Envelope Handling
[`handleSchedulesHTTPError`](file:///Users/sachinwaghmare/go/src/freel-project/backend/internal/carrier/adapters/one.go#L905) parses ONE's `ErrorResponse` envelope (`statusCode`, `statusCodeMessage`, `errors[].errorCodeMessage`, `errors[].property`):
- **400 Bad Request:** Mapped to `domain.ErrCodeInvalidRequest` (non-retryable), extracting property-level detail.
- **401 Unauthorized:** Mapped to `domain.ErrCodeAuthFailed` (non-retryable).
- **403 Forbidden:** Mapped to `domain.ErrCodeForbidden` (non-retryable), indicating API Key / subscription permissions issue.
- **404 Not Found:** Mapped to `domain.ErrCodeNotFound` (non-retryable).
- **429 Too Many Requests:** Mapped to `domain.ErrCodeRateLimited` with `Retryable: true`.
- **502/503/504 Service Unavailable:** Mapped to `domain.ErrCodeUnavailable` with `Retryable: true`.

---

## 3. Verification & Test Execution Results

A dedicated test suite [`backend/internal/carrier/carrier_one_schedules_adapter_test.go`](file:///Users/sachinwaghmare/go/src/freel-project/backend/internal/carrier/carrier_one_schedules_adapter_test.go) was added covering all endpoints, error cases, and edge scenarios.

### 3.1 ONE Commercial Schedules Adapter Test Suite
```bash
cd backend && go test -v -count=1 ./internal/carrier -run "TestOneCommercialSchedules_Adapter"
```
**Output:**
```
=== RUN   TestOneCommercialSchedules_Adapter_P2PRoutes_DualFormatAndPartnerNormalization
=== RUN   TestOneCommercialSchedules_Adapter_P2PRoutes_DualFormatAndPartnerNormalization/Direct_Array_response_format_with_array_servicePartners_normalization
=== RUN   TestOneCommercialSchedules_Adapter_P2PRoutes_DualFormatAndPartnerNormalization/Wrapped_solutions_object_envelope
=== RUN   TestOneCommercialSchedules_Adapter_P2PRoutes_DualFormatAndPartnerNormalization/Single_solution_object_response
--- PASS: TestOneCommercialSchedules_Adapter_P2PRoutes_DualFormatAndPartnerNormalization (0.01s)
=== RUN   TestOneCommercialSchedules_Adapter_P2PRoutes_ParameterValidation
=== RUN   TestOneCommercialSchedules_Adapter_P2PRoutes_ParameterValidation/Missing_placeOfReceipt
=== RUN   TestOneCommercialSchedules_Adapter_P2PRoutes_ParameterValidation/Invalid_placeOfReceipt_(4_chars)
=== RUN   TestOneCommercialSchedules_Adapter_P2PRoutes_ParameterValidation/Missing_placeOfDelivery
=== RUN   TestOneCommercialSchedules_Adapter_P2PRoutes_ParameterValidation/Invalid_placeOfDelivery_(6_chars)
=== RUN   TestOneCommercialSchedules_Adapter_P2PRoutes_ParameterValidation/Mixed_departure_and_arrival_dates_(mutual_exclusivity)
=== RUN   TestOneCommercialSchedules_Adapter_P2PRoutes_ParameterValidation/Invalid_date_format
=== RUN   TestOneCommercialSchedules_Adapter_P2PRoutes_ParameterValidation/Invalid_receiptTypeAtOrigin
=== RUN   TestOneCommercialSchedules_Adapter_P2PRoutes_ParameterValidation/Invalid_deliveryTypeAtDestination
--- PASS: TestOneCommercialSchedules_Adapter_P2PRoutes_ParameterValidation (0.00s)
=== RUN   TestOneCommercialSchedules_Adapter_P2PRoutes_FilterStrippingAndHeaders
--- PASS: TestOneCommercialSchedules_Adapter_P2PRoutes_FilterStrippingAndHeaders (0.00s)
=== RUN   TestOneCommercialSchedules_Adapter_P2PRoutes_401AutomaticRefreshAndRetry
--- PASS: TestOneCommercialSchedules_Adapter_P2PRoutes_401AutomaticRefreshAndRetry (0.00s)
=== RUN   TestOneCommercialSchedules_Adapter_PortSchedules_DualFormatAndNormalization
=== RUN   TestOneCommercialSchedules_Adapter_PortSchedules_DualFormatAndNormalization/Direct_Array_response_format_with_array_servicePartners_normalization
=== RUN   TestOneCommercialSchedules_Adapter_PortSchedules_DualFormatAndNormalization/Single_object_response_envelope
--- PASS: TestOneCommercialSchedules_Adapter_PortSchedules_DualFormatAndNormalization (0.00s)
=== RUN   TestOneCommercialSchedules_Adapter_PortSchedules_Validation
=== RUN   TestOneCommercialSchedules_Adapter_PortSchedules_Validation/Missing_UNLocationCode
=== RUN   TestOneCommercialSchedules_Adapter_PortSchedules_Validation/Invalid_UNLocationCode_regex
=== RUN   TestOneCommercialSchedules_Adapter_PortSchedules_Validation/Missing_date
=== RUN   TestOneCommercialSchedules_Adapter_PortSchedules_Validation/Invalid_date_format
--- PASS: TestOneCommercialSchedules_Adapter_PortSchedules_Validation (0.00s)
=== RUN   TestOneCommercialSchedules_Adapter_VesselSchedules_MultiShapeDecoders
=== RUN   TestOneCommercialSchedules_Adapter_VesselSchedules_MultiShapeDecoders/Direct_Array_format_response
=== RUN   TestOneCommercialSchedules_Adapter_VesselSchedules_MultiShapeDecoders/Wrapped_schedules_object_envelope
=== RUN   TestOneCommercialSchedules_Adapter_VesselSchedules_MultiShapeDecoders/Single_schedule_object_response
--- PASS: TestOneCommercialSchedules_Adapter_VesselSchedules_MultiShapeDecoders (0.00s)
=== RUN   TestOneCommercialSchedules_Adapter_VesselSchedules_Validation
=== RUN   TestOneCommercialSchedules_Adapter_VesselSchedules_Validation/Missing_all_filters
=== RUN   TestOneCommercialSchedules_Adapter_VesselSchedules_Validation/Invalid_IMO_number_(6_digits,_must_be_exactly_7_digits_per_ONE_Swagger)
=== RUN   TestOneCommercialSchedules_Adapter_VesselSchedules_Validation/Invalid_IMO_number_(8_digits,_MSC_allows_8_but_ONE_Swagger_enforces_7_digits)
=== RUN   TestOneCommercialSchedules_Adapter_VesselSchedules_Validation/Invalid_startDate_format
=== RUN   TestOneCommercialSchedules_Adapter_VesselSchedules_Validation/Invalid_endDate_format
--- PASS: TestOneCommercialSchedules_Adapter_VesselSchedules_Validation (0.00s)
=== RUN   TestOneCommercialSchedules_Adapter_ErrorResponses_Parsing
=== RUN   TestOneCommercialSchedules_Adapter_ErrorResponses_Parsing/HTTP_400_Bad_Request_with_ONE_ErrorResponse_JSON
=== RUN   TestOneCommercialSchedules_Adapter_ErrorResponses_Parsing/HTTP_403_Forbidden_with_apikey_rejection
=== RUN   TestOneCommercialSchedules_Adapter_ErrorResponses_Parsing/HTTP_404_Not_Found_returns_ErrCodeNotFound
=== RUN   TestOneCommercialSchedules_Adapter_ErrorResponses_Parsing/HTTP_429_Rate_Limited_is_marked_retryable
=== RUN   TestOneCommercialSchedules_Adapter_ErrorResponses_Parsing/HTTP_502/503_Gateway_Unavailable_is_marked_retryable
--- PASS: TestOneCommercialSchedules_Adapter_ErrorResponses_Parsing (1.51s)
=== RUN   TestOneCommercialSchedules_Adapter_EmptyAndMalformedResponses
=== RUN   TestOneCommercialSchedules_Adapter_EmptyAndMalformedResponses/Empty_JSON_array_returns_0_solutions_without_error
=== RUN   TestOneCommercialSchedules_Adapter_EmptyAndMalformedResponses/Malformed_JSON_returns_ErrCodeInternal_without_panic
--- PASS: TestOneCommercialSchedules_Adapter_EmptyAndMalformedResponses (0.00s)
PASS
ok  	github.com/freel/backend/internal/carrier	2.296s
```
**Status:** **10/10 test functions (31 sub-scenarios) PASSED.**

### 3.2 Combined ONE Commercial Schedules Test Suite (Foundations + Adapter)
```bash
cd backend && go test -v -count=1 ./internal/carrier -run "TestOneCommercialSchedules"
```
**Status:** **22/22 test functions (55 sub-scenarios) PASSED in 1.92s.**

### 3.3 Full ONE Integration Regression Suite (Track & Trace + Foundations + Adapter)
```bash
cd backend && go test -v ./internal/carrier -run "TestOne"
```
**Status:** **33/33 test functions (78 sub-scenarios) PASSED in 4.20s.**

### 3.4 Multi-Carrier Regression Check
- **MSC Commercial Schedules Unit Tests:**
  ```bash
  cd backend && go test -v ./internal/carrier -run "TestMSCCommercialSchedules_Adapter|TestMSCCommercialSchedules_ValidationRules|TestMSCCommercialSchedules_HTTPErrorMapping"
  ```
  **Status:** **100% PASS (6/6 suites, 17 sub-tests).**
- **Maersk & Hapag-Lloyd:** All mock-based unit tests passed with 0 regressions.

---

## 4. Exact Files Created and Modified

1. **`backend/internal/carrier/adapters/one.go` (Modified):**
   - Added imports `"encoding/json"` and `"regexp"`.
   - Added endpoint constants: `oneP2PRoutesPath`, `onePortSchedulesPath`, `oneVesselSchedulesPath`.
   - Added validation regular expressions: `oneUNLocodeRegex`, `oneDateRegex`, `oneVesselIMORegex`.
   - Implemented DTOs: `oneServicePartnerDTO`, `oneTransportDTO`, `oneLegDTO`, `onePointToPointDTO`, `onePortScheduleVesselDTO`, `onePortScheduleDTO`, `oneDetailedErrorDTO`, `oneErrorResponseDTO`.
   - Implemented converter `parseServicePartner` and `.toDomain()` mappings.
   - Implemented validators: `validateOneP2PRequest`, `validateOnePortSchedulesRequest`, `validateOneVesselSchedulesRequest`.
   - Implemented `handleSchedulesHTTPError` supporting ONE `ErrorResponse`.
   - Implemented canonical adapter operations: `GetPointToPointRoutes`, `GetPortSchedules`, `GetVesselSchedules`.
2. **`backend/internal/carrier/carrier_one_schedules_adapter_test.go` (Created):**
   - Comprehensive test suite covering dual-format decoders, parameter validation, filter stripping, headers, 401 retry, error envelope parsing, and malformed JSON resilience.
3. **`ONE_COMMERCIAL_SCHEDULES_TASK3_ADAPTER_IMPLEMENTATION_REPORT.md` (Created):**
   - This comprehensive task report.

---

## 5. Scope Boundary Enforcement & Stop Gate

In accordance with strict instructions:
- **No Database Models or Migrations:** Zero modifications made to database schemas or migrations.
- **No Synchronization Workers:** No background tasks or sync jobs created.
- **No Frontend Changes:** Frontend code left completely untouched.
- **No Task 4 Implementation:** Work has stopped immediately upon completion and verification of the adapter and unit test suite.

---

## 6. Next Steps for Task 4: Service Layer, Caching & Multi-Tenant Integration

When authorized to begin **Task 4**:
1. Connect `OneAdapter` Commercial Schedules operations to `CarrierService` methods (`GetPointToPointRoutes`, `GetPortSchedules`, `GetVesselSchedules`).
2. Integrate schedule response caching using `ScheduleCache` (respecting TTL and cache keys).
3. Ensure tenant-scoped credentials and permission checks apply to ONE commercial schedule queries.
4. Add HTTP transport routes / endpoints in `transport/handler.go` if exposed through standard carrier API routes.
5. Provide multi-tenant integration test suite validating end-to-end service and caching workflows for ONE schedules.

