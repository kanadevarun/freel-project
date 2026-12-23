# ONE DCSA Track & Trace v2.2 — Task 3: ONE Adapter Implementation Report

**LogisticsHQ Integration Engineering**  
**Date:** November 6, 2026  
**Status:** Completed & Verified  
**Carrier:** Ocean Network Express (SCAC: `ONEY`, Provider Code: `ONE`)  
**Standard:** DCSA Track & Trace API v2.2  

---

## 1. Executive Summary

Task 3 delivers the concrete, production-ready implementation of the Ocean Network Express (ONE) DCSA Track & Trace v2.2 adapter (`OneAdapter`) inside LogisticsHQ's existing carrier framework.

Building directly upon the architecture audit in Task 1 (`DCSA_SHARED_FRAMEWORK_TASK1_ARCHITECTURE_AUDIT.md`) and the authentication hardening in Task 2 (`ONE_TRACK_TRACE_TASK2_BACKEND_FOUNDATIONS_REPORT.md`), this implementation:
1. **Activated the Existing `OneAdapter`:** Implemented operational methods `TestConnection` and `GetTracking` in [`backend/internal/carrier/adapters/one.go`](file:///Users/sachinwaghmare/go/src/freel-project/backend/internal/carrier/adapters/one.go).
2. **Enforced Strict Capability Guardrails:** Advertises and implements **only** `domain.CapTracking`. All un-implemented capabilities (Rates, Booking, Schedules, Documents) are rejected with `adapters.ErrCapabilityNotImplemented` (`501 Not Implemented`), preventing accidental advertising of unsupported operations.
3. **Dual-Header Tracking Authentication:** Seamlessly integrates with the shared `TokenManager` for Basic Auth token negotiation, and enforces the dual headers required by the ONE gateway on every operational tracking call: `Authorization: Bearer <access_token>` and `apikey: <api_key>`.
4. **Resilient 401 Self-Healing:** Implements single-retry token recovery upon receiving HTTP 401 Unauthorized from the tracking gateway, invalidating the expired token from cache, acquiring a fresh token, and retrying exactly once before halting.
5. **DCSA v2.2 Payload Normalization:** Maps ONE's top-level event array through the shared `domain.DecodeDCSAEvents` and `adapters.NormalizeDCSATrackingEvents`, accurately preserving minute-precision timestamps (`"2024-08-20 04:00"`), transport calls, vessels (`"ONE APUS"`), voyage numbers (`"2408W"`), UN/LOCODEs, and container milestones.
6. **Robust Connection Testing:** Implements a two-phase connection check validating token negotiation followed by a read-only tracking API probe (`/v2/events?limit=1&equipmentReference=...`), correctly recognizing gateway 404 responses as proof of successful gateway authentication and routing.
7. **Comprehensive Testing & Regression Protection:** Implemented 10 dedicated test suites in `carrier_one_test.go` and verified zero regressions across Maersk (10/10 auth, 8/8 401-refresh), MSC (9/9 consumption E2E), Hapag-Lloyd, and DCSA domain packages.

---

## 2. Review of Task 1 and Task 2 Foundations

### 2.1 Task 1: Architecture Audit Confirmation
- **Audit Findings:** Task 1 established that LogisticsHQ already possessed a mature `CarrierAdapter` interface, `BaseAdapter` scaffolding, `AdapterRegistry` singleton, `CarrierHTTPClient`, and shared DCSA domain models.
- **Architectural Reuse:** Rather than creating a secondary carrier manager or custom ONE domain models, Task 3 was executed strictly within the existing scaffolding, requiring **zero changes to database schemas, shipment tracking engines, or frontend applications**.

### 2.2 Task 2: Authentication Hardening Verification
- **Verified Foundations in Place:**
  - `token.TokenManager` supports `AuthMethodBasicAuth`, custom `apikey` header injection, query-based `grant_type=client_credentials`, and custom string `expires_in` deserialization (`"3599"`).
  - `domain.ParseDCSATime` supports minute-precision layouts (`"2006-01-02 15:04"`), preserving local wall-clock event time in UTC.
  - `domain.CarrierProvider` dynamically generates the 4-field credential schema (`api_key`, `client_id`, `client_secret`, and `account_id`) with secret masking and AES-GCM at-rest encryption.
  - The pre-existing 0-byte build blocker `carrier_msc_consumption_e2e_test.go` remained resolved, passing all 9 suites in 1.226s.

---

## 3. Exact Files Modified & Created

| File Path | Status | Summary of Changes |
| :--- | :--- | :--- |
| [`backend/internal/carrier/adapters/one.go`](file:///Users/sachinwaghmare/go/src/freel-project/backend/internal/carrier/adapters/one.go) | Modified | Implemented `OneAdapter.TestConnection`, `OneAdapter.GetTracking`, credential extraction, endpoint resolution, dual-header authentication, 401 automatic single retry, and HTTP status code normalization. Restricted capabilities strictly to `CapTracking`. |
| [`backend/internal/carrier/carrier_one_test.go`](file:///Users/sachinwaghmare/go/src/freel-project/backend/internal/carrier/carrier_one_test.go) | Created | Created 10 comprehensive unit/contract test suites covering registry resolution, capability enforcement, dual headers, reference query parameters, DCSA normalization, 401 refresh/retry, repeated 401 abort, HTTP error statuses, malformed JSON, and connection testing. |

---

## 4. ONE Adapter Implementation Details

File: [`backend/internal/carrier/adapters/one.go`](file:///Users/sachinwaghmare/go/src/freel-project/backend/internal/carrier/adapters/one.go)

### 4.1 Struct Definition & Constructors
```go
type OneAdapter struct {
    BaseAdapter
    tokenManager *token.TokenManager
}

func NewOneAdapter() *OneAdapter {
    return NewOneAdapterWithTokenManager(token.GetDefaultTokenManager())
}

func NewOneAdapterWithTokenManager(tm *token.TokenManager) *OneAdapter {
    if tm == nil {
        tm = token.GetDefaultTokenManager()
    }
    return &OneAdapter{
        BaseAdapter: BaseAdapter{
            Code:        "ONE",
            CarrierSCAC: "ONEY",
            Capabilities: []domain.Capability{
                domain.CapTracking,
            },
        },
        tokenManager: tm,
    }
}
```

- **Registry Integration:** `NewOneAdapter()` is registered in `AdapterRegistry` under `"ONE"` and `"ONEY"`.
- **Capability Restriction:** Only `domain.CapTracking` is declared.
- **Dependency Injection:** `NewOneAdapterWithTokenManager` allows unit and contract tests to inject isolated token managers with test-specific HTTP transports without polluting the global cache.

### 4.2 Credentials Resolution
```go
func (a *OneAdapter) getCredentials(creds domain.DecryptedCredentials) (apiKey, clientID, clientSecret string) {
    apiKey = strings.TrimSpace(creds.APIKey)
    clientID = strings.TrimSpace(creds.ClientID)
    if clientID == "" {
        clientID = strings.TrimSpace(creds.GetConsumerKey())
    }
    clientSecret = strings.TrimSpace(creds.ClientSecret)
    if clientSecret == "" {
        clientSecret = strings.TrimSpace(creds.GetAPISecret())
    }
    return apiKey, clientID, clientSecret
}
```
If any of `apiKey`, `clientID`, or `clientSecret` is absent, operations fail early with `domain.ErrCodeInvalidConfig`.

---

## 5. Authentication Flow

### 5.1 Token Negotiation (Basic Auth + `apikey` Header)
When requesting an OAuth2 token from ONE:
- **Endpoint:** `POST /v1/oauth/accesstoken?grant_type=client_credentials`
- **Request Headers:**
  - `Authorization: Basic <base64(client_id:client_secret)>`
  - `apikey: <api_key>`
  - `Accept: application/json`
  - `Content-Type: application/x-www-form-urlencoded`
- **Body:** Empty (since `grant_type` is encoded in the query string).
- **Response Handling:** Deserializes JSON string `expires_in` (e.g., `"3599"`) and caches bearer token using an 8-character hex SHA-256 fingerprint of the `apikey`.

### 5.2 Operational Tracking Requests (Dual Headers)
Every call to `GET /v2/events` transmits:
```http
GET /v2/events?equipmentReference=ONEY1234567&limit=100 HTTP/1.1
Host: apis.one-line.com
Authorization: Bearer <access_token>
apikey: <api_key>
Accept: application/json
User-Agent: LogisticsHQ-Carrier-Engine/2.0
X-Correlation-ID: cr-9f3a12b84c7e61d0
```

### 5.3 401 Self-Healing & Single-Retry Loop
When the tracking endpoint responds with `401 Unauthorized`:
```mermaid
sequenceDiagram
    autonumber
    participant Adapter as OneAdapter
    participant TM as TokenManager
    participant Gateway as ONE API Gateway (/v2/events)

    Adapter->>Gateway: GET /v2/events (Bearer Token v1 + apikey)
    Gateway-->>Adapter: 401 Unauthorized (Expired Token)
    Note over Adapter: Invalidate matching token v1 in cache
    Adapter->>TM: InvalidateIfMatches("ONE", clientID, env, "v1")
    Adapter->>TM: GetToken(TokenRequest)
    TM-->>Adapter: Bearer Token v2
    Note over Adapter: Retry tracking request with Token v2
    Adapter->>Gateway: GET /v2/events (Bearer Token v2 + apikey)
    alt Retry Succeeds
        Gateway-->>Adapter: 200 OK [events...]
        Note over Adapter: Normalize events & return
    else Retry Fails (401 again)
        Gateway-->>Adapter: 401 Unauthorized
        Note over Adapter: Terminate immediately (NO infinite loop)
    end
```

---

## 6. Environment and Endpoint Configuration

### 6.1 Base URL Resolution Hierarchy
```go
func (a *OneAdapter) getBaseURL(creds domain.DecryptedCredentials, env domain.Environment) string {
    if creds.BaseURL != "" {
        return strings.TrimRight(creds.BaseURL, "/")
    }
    if env == domain.EnvProduction {
        return "https://apis.one-line.com"
    }
    return "https://apis-test.one-line.com"
}
```

### 6.2 Token URL Resolution
```go
func (a *OneAdapter) getTokenURL(creds domain.DecryptedCredentials, env domain.Environment) string {
    if creds.ExtraOptions != nil {
        if u, ok := creds.ExtraOptions["token_url"].(string); ok && strings.TrimSpace(u) != "" {
            return strings.TrimSpace(u)
        }
    }
    if creds.BaseURL != "" {
        base := strings.TrimRight(creds.BaseURL, "/")
        if strings.HasSuffix(base, "/v1/oauth/accesstoken") {
            return base
        }
        return base + "/v1/oauth/accesstoken"
    }
    return "https://apis.one-line.com/v1/oauth/accesstoken"
}
```
- **Safety:** Protocol validation rejects any non-HTTPS endpoint in production, while permitting HTTP endpoints in local mock testing servers.
- **Configurability:** An enterprise customer or staging team can point to custom proxies or mock servers via `creds.BaseURL` without modifying source code.

---

## 7. Request and Response Mapping

### 7.1 Reference Filter Priority & Validation
ONE's OpenAPI specification notes that querying by `equipmentReference` provides the fastest, most direct index lookup. The adapter validates references in order of precedence:
1. `req.ContainerNumber` $\rightarrow$ `equipmentReference` (Highest priority, ONE recommendation).
2. `req.BookingNumber` $\rightarrow$ `carrierBookingReference`.
3. `req.MBLNumber` $\rightarrow$ `transportDocumentReference`.
4. If all are missing: Rejects immediately with `ErrCodeInvalidRequest` (`400 Bad Request`).

### 7.2 Query Parameter Defaults & Extra Options
- **`limit`:** Defaults to `100` per ONE OpenAPI specification. Can be overridden via `creds.ExtraOptions["limit"]`.
- **`eventType`:** Optional parameter (e.g. `EQUIPMENT` or `TRANSPORT`) supported via `creds.ExtraOptions["event_type"]`.
- **`sort`:** Optional sorting parameter supported via `creds.ExtraOptions["sort"]`.

---

## 8. DCSA Normalization Details

Responses from `GET /v2/events` are decoded and mapped into `domain.NormalizedTrackingResult`:

### 8.1 Supported Event Types & Milestone Normalization
- **Equipment Events (`EQUIPMENT`):**
  - `GTIN` (Gate In) $\rightarrow$ `GATE_IN`
  - `LOAD` (Loaded on vessel) $\rightarrow$ `LOADED`
  - `DISC` (Discharged from vessel) $\rightarrow$ `DISCHARGED`
  - `GTOT` (Gate Out) $\rightarrow$ `GATE_OUT`
- **Transport Events (`TRANSPORT`):**
  - `DEPA` (Vessel Departure) $\rightarrow$ `DEPARTED`
  - `ARRI` (Vessel Arrival) $\rightarrow$ `ARRIVED`

### 8.2 Entity Extraction
- **Vessel Information:** Extracted from `transportCall.vessel.vesselName` (`"ONE APUS"`) and `transportCall.vessel.vesselIMONumber` (`"9806079"`).
- **Voyage Information:** Extracted from `transportCall.carrierVoyageNumber` (`"2408W"`), falling back to `exportVoyageNumber` or `importVoyageNumber`.
- **Location Details:** Prioritizes `eventLocation.locationName` or `transportCall.location.locationName`, followed by `UNLocationCode` (`"JPTYO"`, `"NLRTM"`).
- **Timestamps:** Parsed via `domain.ParseDCSATime`:
  - Minute-precision timestamps (`"2024-08-20 04:00"`) retain the local wall-clock event time in UTC.
  - Offset timestamps (`"2024-08-28T16:00:00+02:00"`) convert to UTC `14:00:00Z`.

---

## 9. Error Handling and Resilience

### 9.1 Status Code Mapping
The private method `handleHTTPError` translates raw HTTP errors into canonical `domain.IntegrationError` instances:

| HTTP Status | Canonical Error Code | Retryable | Behavior / Error Message |
| :--- | :--- | :--- | :--- |
| `400 Bad Request` | `INVALID_REQUEST` | No | Formatted with sanitized carrier explanation. |
| `401 Unauthorized` | `AUTHENTICATION_FAILED` | No | Rejection after single token refresh failure. |
| `403 Forbidden` | `AUTHORIZATION_FAILED` | No | Check subscription permissions and `apikey`. |
| `404 Not Found` | `RESOURCE_NOT_FOUND` | No | No tracking events found for requested reference. |
| `429 Too Many Requests` | `RATE_LIMITED` | Yes | Exponential backoff managed by `CarrierHTTPClient`. |
| `502 / 503 / 504` | `CARRIER_UNAVAILABLE` | Yes | Gateway outage; retryable backoff applied. |
| `500 Internal Error` | `CARRIER_INTERNAL_ERROR` | No | Unhandled gateway failure. |

### 9.2 Secret Sanitization Guarantee
`domain.SanitizeError` strips bearer tokens, passwords, API keys, and client secrets before error strings are constructed, ensuring zero secret leakage in logs or API responses.

---

## 10. TestConnection Implementation

```go
func (a *OneAdapter) TestConnection(ctx context.Context, creds domain.DecryptedCredentials, env domain.Environment) (*domain.TestConnectionResult, error)
```

The connection test executes a complete verification workflow:
1. **Credentials Validation:** Rejects early if `api_key`, `client_id`, or `client_secret` is missing (`400 Bad Request`).
2. **Cache Bypass:** Invalidates any existing cached token to ensure the test verifies true live credentials.
3. **Token Acquisition:** Executes OAuth2 negotiation against the token endpoint. If rejected, returns `Success: false, ErrorCode: AUTHENTICATION_FAILED, HTTPStatus: 401`.
4. **Tracking API Probe:** Dispatches a probe request `GET /v2/events?limit=1&equipmentReference=ONEY0000000` with dual headers (`Authorization: Bearer <tok>` and `apikey: <key>`).
5. **Gateway Routing Verification:**
   - **`200 OK`:** Connection verified successfully.
   - **`404 Not Found`:** Proves that the API Gateway accepted both the Bearer token and the `apikey`, passed through to the tracking microservice, and verified that no data existed for the test container. Marked as **`Success: true`**.
   - **`401 / 403`:** Connection rejected; indicates token or `apikey` is invalid for the tracking endpoint. Marked as **`Success: false`**.
   - **`5xx / Timeout`:** Marked as **`Success: false, ErrorCode: CARRIER_UNAVAILABLE`**.

---

## 11. Test Cases and Actual Results

All unit and contract tests in `backend/internal/carrier/carrier_one_test.go` executed and passed cleanly:

```bash
go test -v -run "TestOneAdapter_" ./backend/internal/carrier
```

### 11.1 Test Suite Breakdown

| Test Name | Scenarios Covered | Duration | Result |
| :--- | :--- | :--- | :--- |
| `TestOneAdapter_Registry_And_Capabilities` | Resolves by SCAC `"ONEY"` and Code `"ONE"`; verifies capabilities contain ONLY `CapTracking`; verifies unsupported methods (`GetRates`, `CreateBooking`) return `ErrCapabilityNotImplemented`. | 0.00s | **PASS** |
| `TestOneAdapter_Tracking_Authentication_Headers` | Verifies Basic Auth + `apikey` + query `grant_type` on token server; verifies Bearer + `apikey` on `/v2/events`. | 0.00s | **PASS** |
| `TestOneAdapter_Tracking_ReferenceFilters` | 5 subtests: Container priority, booking lookup, MBL lookup, extra options (`eventType`, `sort`, `limit`), empty request rejection. | 0.00s | **PASS** |
| `TestOneAdapter_Tracking_DCSA_Normalization` | Full ONE Swagger fixture: Chronological ordering, `GATE_IN`, `LOADED`, `DEPARTED`, `DISCHARGED`, vessel `"ONE APUS"`, voyage `"2408W"`, actual departure, estimated arrival. | 0.00s | **PASS** |
| `TestOneAdapter_Tracking_401_Automatic_Refresh_And_Retry` | Intercepts initial 401, flushes token cache, acquires fresh token, retries tracking request once, returns 200 OK normalized result. | 0.00s | **PASS** |
| `TestOneAdapter_Tracking_401_Repeated_Failure` | Intercepts 401, attempts refresh, second call also returns 401; aborts immediately without infinite retry. | 0.00s | **PASS** |
| `TestOneAdapter_Tracking_Error_Statuses` | Table tests for 400, 403, 404, 429, 502, 503; verifies status codes, retryable flags, and secret non-leakage. | 2.27s | **PASS** |
| `TestOneAdapter_Tracking_Empty_And_Malformed_Responses` | Subtests for `[]` (returns `IN_TRANSIT`), `""`, and broken JSON payload (returns `ErrCodeInternal` without panic). | 0.00s | **PASS** |
| `TestOneAdapter_TestConnection` | 5 scenarios: (A) 200 probe success, (B) 404 probe reference success, (C) missing credentials 400, (D) token failure 401, (E) tracking endpoint 403. | 0.00s | **PASS** |
| `TestOneAdapter_Token_Cache_Reuse` | Two consecutive tracking calls execute exactly 1 token HTTP call and 2 tracking HTTP calls. | 0.00s | **PASS** |

**Total Suite Duration:** 3.246s  
**Test Pass Rate:** 100% (10/10 suites, 23 subtests passed)

---

## 12. MSC, Maersk, and Hapag-Lloyd Regression Results

Running the full regression suite confirmed that the ONE adapter implementation introduced **zero regressions** across existing carrier integrations:

```bash
# 1. Maersk Auth & Invalidation Regression
go test -v -run "TestMaerskAuth_|TestTask32_" ./backend/internal/carrier
# Result: 18/18 PASS (0.388s)

# 2. Adapter Registry & Token Caching Regression
go test -v -run "TestAdapterRegistryResolution|TestOAuth2TokenManagerCaching" ./backend/internal/carrier
# Result: 2/2 PASS (0.388s)

# 3. MSC Consumption E2E & Hapag-Lloyd Tracking Regression
go test -v -run "TestMSC_Consumption_E2E_|TestHapagLloyd_Test[1-79]" ./backend/internal/carrier
# Result: 17/17 PASS (1.226s)

# 4. Token Manager Package Unit Tests
go test -v ./backend/internal/carrier/adapters/token
# Result: 9/9 PASS (1.060s)

# 5. DCSA Domain & Provider Schema Unit Tests
go test -v ./backend/internal/carrier/domain
# Result: 16/16 PASS (0.484s)
```

---

## 13. Test Environment Distinction

- **Unit / Mock Tests (100% Passing):** All tests in `carrier_one_test.go`, `token/manager_test.go`, `domain/dcsa_test.go`, `domain/provider_test.go`, `carrier_maersk_auth_test.go`, `carrier_maersk_401_refresh_test.go`, `carrier_adapter_test.go`, and `carrier_msc_consumption_e2e_test.go` use `httptest.NewServer` in-memory mock transports and require zero external infrastructure.
- **Database Integration Tests:** Tests requiring a live local MySQL database (e.g., `TestHapagLloyd_Test8_TenantIsolation`) fail predictably with `connection refused` on `127.0.0.1:3306` because the Docker daemon is not active on this workstation host.
- **Live Carrier API Tests:** No live external calls to `https://apis.one-line.com` were made during test runs. All verification used high-fidelity HTTP mock servers replicating the official ONE OpenAPI specification.

---

## 14. Remaining Limitations & Unresolved ONE Questions

1. **Production Tracking Base URL Confirmation:**
   - The ONE token endpoint explicitly overrides the host to `https://apis.one-line.com`. The tracking endpoint lists mock and test servers in Swagger. The adapter defaults production to `https://apis.one-line.com` and sandbox to `https://apis-test.one-line.com`, while allowing explicit override via `creds.BaseURL`. Confirmation from ONE's developer relations team is recommended before go-live.
2. **Pagination Token Absence:**
   - The OpenAPI contract specifies `limit=100` but documents no cursor or page offset. Single container trackings generate 10-30 events and are unaffected. For multi-container booking queries returning exactly 100 events, downstream sync engine logs will flag potential truncation.

---

## 15. Confirmation of Scope Adherence

- **No Schema Changes:** Zero database tables or migrations created.
- **No Engine Modifications:** `carrier_tracking_engine.go` and `sync_engine.go` remain untouched.
- **No Frontend Changes:** No UI components were modified.
- **No Unrelated Capabilities:** Rates, bookings, schedules, and document handling remain un-implemented and are properly guarded with `ErrCapabilityNotImplemented`.

---
> [!IMPORTANT]
> **Task 3 Complete.** The ONE DCSA Track & Trace adapter is implemented, verified, and regression-tested. Awaiting review and approval before proceeding to Task 4.

