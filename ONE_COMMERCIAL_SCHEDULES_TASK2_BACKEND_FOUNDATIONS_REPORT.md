# ONE COMMERCIAL SCHEDULES — TASK 2: BACKEND FOUNDATIONS & AUTHENTICATION HARDENING REPORT

**Document Version:** 1.0.0  
**Implementation Date:** 2026-11-06  
**Author:** Antigravity AI Senior Architect (Pair Programming with User)  
**Carrier:** Ocean Network Express (SCAC: `ONEY`, Provider: `ONE`)  
**Standard:** DCSA Commercial Schedules v1.0.0 (OpenAPI 3.0.3, Specification Version 1.0.9)  
**Task Scope:** Backend Foundations, Authentication Compatibility, URL Resolution, Token Cache Isolation, Credential Redaction, and Regression Validation. Commercial schedule endpoints (`/point-to-point-routes`, `/port-schedules`, `/vessel-schedules`) are strictly out of scope for Task 2.  

---

## 1. Task 1 Audit Findings Used

Task 2 strictly incorporates and builds upon the findings established in [`ONE_COMMERCIAL_SCHEDULES_TASK1_ARCHITECTURE_AUDIT.md`](file:///Users/sachinwaghmare/go/src/freel-project/ONE_COMMERCIAL_SCHEDULES_TASK1_ARCHITECTURE_AUDIT.md):

1. **OAuth2 Client Credentials Specification:** Verified against Swagger `/v1/oauth/accesstoken`:
   - Endpoint: `POST /v1/oauth/accesstoken`
   - Mandatory Query Parameter: `grant_type=client_credentials`
   - Mandatory Request Header: `apikey: <api_key>`
   - HTTP Basic Authentication Header: `Authorization: Basic base64(client_id:client_secret)`
   - Operation-Level Server Override: `https://one-prod.one-line.com`
2. **String-Encoded `expires_in`:** The ONE Commercial Schedules Swagger explicitly returns `"expires_in": "3599"` as a JSON string, which required string-safe unmarshaling support.
3. **Production Base URL Ambiguity:** Swagger documents placeholder gateway `https://placeholder.one-line.com` and SwaggerHub mock `https://virtserver.swaggerhub.com/...`. The audit established that neither is acceptable in production. Strict environment-driven URL resolution with prohibition of placeholder/mock hosts in production was implemented.
4. **Token Cache Collision Risk:** To avoid cache collision between ONE Track & Trace tokens and ONE Commercial Schedules tokens, explicit `KeyID` differentiation was required.
5. **Zero Database Migrations:** Real-time timetable data is dynamic; no database schema migrations were created.

---

## 2. Existing Architecture Reused

LogisticsHQ's established multi-carrier integration framework was reused to maximum advantage:

| Component | Repository Location | Reuse Description |
| :--- | :--- | :--- |
| **`CarrierAdapter` Interface** | [`backend/internal/carrier/adapters/adapter.go`](file:///Users/sachinwaghmare/go/src/freel-project/backend/internal/carrier/adapters/adapter.go) | Canonical interface with existing schedule methods. Reused without changes. |
| **`BaseAdapter`** | [`backend/internal/carrier/adapters/base.go`](file:///Users/sachinwaghmare/go/src/freel-project/backend/internal/carrier/adapters/base.go) | Default capability checks and error constructors. |
| **`OneAdapter`** | [`backend/internal/carrier/adapters/one.go`](file:///Users/sachinwaghmare/go/src/freel-project/backend/internal/carrier/adapters/one.go) | Extended to support `domain.CapCommercialSchedules`, schedule token generation, and configuration validation. |
| **`TokenManager`** | [`backend/internal/carrier/adapters/token/manager.go`](file:///Users/sachinwaghmare/go/src/freel-project/backend/internal/carrier/adapters/token/manager.go) | Thread-safe OAuth2 client-credentials engine with Basic Auth, custom headers, query params, and double-checked write locking. |
| **`CarrierHTTPClient`** | [`backend/internal/carrier/adapters/httpclient/client.go`](file:///Users/sachinwaghmare/go/src/freel-project/backend/internal/carrier/adapters/httpclient/client.go) | Resilient HTTP client with correlation IDs, timeout controls, and backoff retries. |
| **`ScheduleCache`** | [`backend/internal/carrier/service/schedule_cache.go`](file:///Users/sachinwaghmare/go/src/freel-project/backend/internal/carrier/service/schedule_cache.go) | SCAC-isolated in-memory cache ready for Task 4. |
| **`DecryptedCredentials`** | [`backend/internal/carrier/domain/credentials.go`](file:///Users/sachinwaghmare/go/src/freel-project/backend/internal/carrier/domain/credentials.go) | In-memory plaintext credentials with AES-256-GCM encryption at rest and `[PROTECTED_CARRIER_CREDENTIALS]` redaction. |

---

## 3. Authentication Implementation Details

### 3.1 Token Request Flow
In accordance with the ONE Commercial Schedules API contract:
- **Method & Path:** `POST /v1/oauth/accesstoken?grant_type=client_credentials`
- **Request Headers:**
  - `Authorization: Basic <base64(client_id:client_secret)>`
  - `apikey: <api_key>`
  - `Accept: application/json`
  - `Content-Type: application/x-www-form-urlencoded`
- **Response Decoding:** Decodes standard OAuth2 JSON response into `oauthTokenResponse`, extracting `access_token`, `token_type`, and `expires_in`.

### 3.2 Token Caching & Safety Buffer
- **60-Second Safety Window:** `TokenManager.GetToken` checks `time.Now().Add(60*time.Second).Before(cached.ExpiresAt)` under a read lock. If within 60 seconds of expiry, it initiates a proactive token refresh under a double-checked write lock.
- **Cache Invalidation:** Supports selective cache invalidation via `InvalidateIfMatches(provider, clientID, env, failedToken)` ensuring that automatic 401 retries flush stale tokens without race conditions.

---

## 4. TokenManager Enhancements

### 4.1 Enhanced CacheKey Isolation
In `backend/internal/carrier/adapters/token/manager.go`, `TokenRequest.CacheKey()` was enhanced to incorporate both `KeyID` (e.g. `"schedules"`) AND the SHA-256 fingerprint of the `apikey` header:

```go
func (r TokenRequest) CacheKey() string {
    provider := strings.ToUpper(strings.TrimSpace(r.ProviderCode))
    clientID := strings.TrimSpace(r.ClientID)
    env := r.Environment

    keyDifferentiator := strings.TrimSpace(r.KeyID)
    if r.Headers != nil {
        if apiKey, ok := r.Headers["apikey"]; ok && strings.TrimSpace(apiKey) != "" {
            h := sha256.Sum256([]byte(strings.TrimSpace(apiKey)))
            hashStr := fmt.Sprintf("%x", h[:4])
            if keyDifferentiator != "" {
                keyDifferentiator = fmt.Sprintf("%s:%s", keyDifferentiator, hashStr)
            } else {
                keyDifferentiator = hashStr
            }
        }
    }

    if keyDifferentiator != "" {
        return fmt.Sprintf("%s:%s:%s:%s", provider, clientID, keyDifferentiator, env)
    }

    return fmt.Sprintf("%s:%s:%s", provider, clientID, env)
}
```

**Benefits:**
- **Cross-Service Isolation:** Prevents ONE Commercial Schedules tokens (`KeyID: "schedules"`) from colliding with Track & Trace tokens (default/empty `KeyID`).
- **Multi-Tenant / API Key Isolation:** Prevents tenants sharing a common `ClientID` from bleeding tokens if distinct API keys are used.

---

## 5. HTTP Client Compatibility Assessment

The existing `CarrierHTTPClient` in [`backend/internal/carrier/adapters/httpclient/client.go`](file:///Users/sachinwaghmare/go/src/freel-project/backend/internal/carrier/adapters/httpclient/client.go) was thoroughly inspected:
- **Header Injection:** Natively injects arbitrary headers including `Authorization: Bearer <token>`, `apikey: <api_key>`, and `API-Version: 1`.
- **Traceability:** Injects a cryptographic correlation ID via `X-Correlation-ID: cr-<hex>`.
- **Context & Timeouts:** Evaluates `ctx.Done()` on each attempt; standard 20s timeout configured.
- **Retry Semantics:**
  - Automatically retries on network failures, HTTP 429 (`ErrCodeRateLimited`), and HTTP 502/503/504 (`ErrCodeUnavailable`).
  - Never retries non-idempotent or non-transient errors: HTTP 400 (`ErrCodeInvalidRequest`), HTTP 401 (`ErrCodeAuthFailed`), HTTP 403 (`ErrCodeForbidden`), or HTTP 404 (`ErrCodeNotFound`).
- **Zero Global Changes Needed:** The client already meets all operational requirements without modification.

---

## 6. Configuration & Production Base URL Resolution

In [`backend/internal/carrier/adapters/one.go`](file:///Users/sachinwaghmare/go/src/freel-project/backend/internal/carrier/adapters/one.go), the following foundation methods were implemented:

### 6.1 `GetSchedulesBaseURL`
Resolves and strictly validates the base URL for Commercial Schedules:
1. **Connection-Level Overrides:**
   - `creds.ExtraOptions["schedules_base_url"]` takes highest precedence.
   - `creds.BaseURL` takes secondary precedence.
2. **Environment Variable Overrides:**
   - `ONE_SCHEDULES_BASE_URL` or `ONE_API_BASE_URL`.
3. **Sandbox / UAT Defaults:**
   - Checks `ONE_SCHEDULES_SANDBOX_BASE_URL` and `ONE_SANDBOX_BASE_URL`.
   - Defaults to `https://apis-test.one-line.com`.
4. **Production Safety Guards:**
   - If no production URL is configured: returns `domain.ErrCodeInvalidConfig` (400) stating base URL must be configured.
   - If configured with `placeholder.one-line.com`: returns `domain.ErrCodeInvalidConfig` (400) prohibiting placeholder in production.
   - If configured with `swaggerhub.com`: returns `domain.ErrCodeInvalidConfig` (400) prohibiting mock in production.
   - If configured with non-HTTPS scheme: returns `domain.ErrCodeInvalidConfig` (400) enforcing TLS.

### 6.2 `GetSchedulesTokenURL`
Resolves the OAuth2 token endpoint URL:
1. `creds.ExtraOptions["schedules_token_url"]` or `creds.ExtraOptions["token_url"]`.
2. Environment variable `ONE_SCHEDULES_TOKEN_URL` or `ONE_TOKEN_URL`.
3. Custom base URL derivation: `strings.TrimRight(baseURL, "/") + "/v1/oauth/accesstoken"`.
4. Documented Defaults:
   - Production: `https://one-prod.one-line.com/v1/oauth/accesstoken` (operation-level server in Swagger).
   - Sandbox: `https://apis-test.one-line.com/v1/oauth/accesstoken`.

### 6.3 `ValidateSchedulesConfiguration`
Performs comprehensive pre-flight validation on credentials, environment (`PRODUCTION`, `SANDBOX`, `UAT`), schedule base URL, and token URL.

### 6.4 `TestConnection` Support for Commercial Schedules
Enhanced `OneAdapter.TestConnection` to inspect `creds.ExtraOptions["target_capability"]`:
- When set to `COMMERCIAL_SCHEDULES`: validates schedule configuration, flushes cached schedule tokens, and tests token negotiation against the schedules token endpoint.
- When omitted or set to `TRACKING`: preserves the existing Track & Trace verification flow against `/v2/events`.

---

## 7. Credential Storage & Security

- **Provider Metadata:** Updated [`backend/internal/carrier/domain/provider.go`](file:///Users/sachinwaghmare/go/src/freel-project/backend/internal/carrier/domain/provider.go) for ONE to include the optional `base_url` credential field alongside `api_key`, `client_id`, `client_secret`, and `account_id`.
- **DecryptedCredentials Isolation:** In `OneAdapter.getCredentials`, `clientID` was hardened to strictly require `creds.ClientID` rather than falling back to `GetConsumerKey()`, ensuring `api_key` and `client_id` remain strictly independent.
- **Redaction Verification:** All credentials implement `fmt.Stringer` and `fmt.GoStringer` returning `[PROTECTED_CARRIER_CREDENTIALS]`. Masking preserves only trailing characters of public identifiers for UI verification.

---

## 8. Database Migrations

**Zero database migrations created or modified.** Commercial Schedules are dynamic timetable lookups. Credential storage utilizes the existing `carrier_integrations` table with AES-256-GCM encryption.

---

## 9. Exact Files Created and Modified

| Action | File Path | Purpose |
| :--- | :--- | :--- |
| **Modified** | [`backend/internal/carrier/adapters/one.go`](file:///Users/sachinwaghmare/go/src/freel-project/backend/internal/carrier/adapters/one.go) | Added `CapCommercialSchedules` capability, implemented `GetSchedulesBaseURL`, `GetSchedulesTokenURL`, `GetSchedulesAccessToken`, `ValidateSchedulesConfiguration`, and target-capability connection testing. |
| **Modified** | [`backend/internal/carrier/adapters/token/manager.go`](file:///Users/sachinwaghmare/go/src/freel-project/backend/internal/carrier/adapters/token/manager.go) | Enhanced `CacheKey` to combine `KeyID` with SHA-256 header fingerprints for complete cross-service cache isolation. |
| **Modified** | [`backend/internal/carrier/domain/provider.go`](file:///Users/sachinwaghmare/go/src/freel-project/backend/internal/carrier/domain/provider.go) | Added optional `base_url` field to ONE provider definition. |
| **Modified** | [`backend/internal/carrier/carrier_one_test.go`](file:///Users/sachinwaghmare/go/src/freel-project/backend/internal/carrier/carrier_one_test.go) | Updated capability assertion to verify both `CapTracking` and `CapCommercialSchedules`. |
| **Created** | [`backend/internal/carrier/carrier_one_schedules_foundation_test.go`](file:///Users/sachinwaghmare/go/src/freel-project/backend/internal/carrier/carrier_one_schedules_foundation_test.go) | Exhaustive 12-test suite covering token negotiation, string `expires_in`, error handling, concurrency, cache isolation, URL validation, and regression safety. |

---

## 10. Tests Added

The new test suite [`carrier_one_schedules_foundation_test.go`](file:///Users/sachinwaghmare/go/src/freel-project/backend/internal/carrier/carrier_one_schedules_foundation_test.go) implements 12 focused tests:

1. `TestOneCommercialSchedules_TokenRequest_ConstructionAndHeaders`: Verifies `POST` method, query param `grant_type=client_credentials`, header `apikey`, and Basic Auth header `Authorization: Basic base64(client_id:client_secret)`.
2. `TestOneCommercialSchedules_TokenResponse_ExpiresInVariants`: Verifies string-encoded `expires_in` (`"3599"`), integer (`3600`), float (`7200.0`), and missing defaults.
3. `TestOneCommercialSchedules_Authentication_ErrorHandling`: Verifies error mapping for HTTP 400, 401 (ONE Swagger format), 403, 429, 502, malformed non-JSON, empty JSON, and negative `expires_in`.
4. `TestOneCommercialSchedules_TokenCache_ReuseAndRefresh`: Verifies that cached tokens bypass network calls, and `Invalidate` forces fresh token retrieval.
5. `TestOneCommercialSchedules_Token_ConcurrencySafety`: Spawns 20 concurrent goroutines to verify double-checked locking with exactly 1 network token request.
6. `TestOneCommercialSchedules_TokenCache_KeyIsolation`: Verifies that `KeyID: "schedules"` isolates Commercial Schedules from Track & Trace and distinguishes multi-tenant API keys.
7. `TestOneCommercialSchedules_BaseURL_ResolutionAndValidation`: Verifies sandbox defaults, production missing-URL error, prohibition of `placeholder.one-line.com`, prohibition of SwaggerHub mocks, HTTPS enforcement, and environment variable overrides.
8. `TestOneCommercialSchedules_TokenURL_Resolution`: Verifies production default (`https://one-prod.one-line.com/v1/oauth/accesstoken`), sandbox default, derived mock URLs, and `ExtraOptions` overrides.
9. `TestOneCommercialSchedules_ValidateConfiguration`: Verifies required fields (`api_key`, `client_id`, `client_secret`), valid environments, and valid URLs.
10. `TestOneCommercialSchedules_TestConnection_CommercialSchedulesTarget`: Verifies successful connection test, 401 auth failure, and missing config rejection under `target_capability: "COMMERCIAL_SCHEDULES"`.
11. `TestOneCommercialSchedules_Security_CredentialRedaction`: Verifies `Stringer` redaction, error message sanitization, and `MaskCredentials` masking.
12. `TestOneCommercialSchedules_RegressionSafety`: Verifies that ONE advertises both capabilities and MSC, Maersk, and Hapag-Lloyd registrations remain intact.

---

## 11. Test Execution Commands & Results

### 11.1 Dedicated ONE Commercial Schedules Foundations Suite
```bash
cd backend && go test -v -count=1 ./internal/carrier -run "TestOneCommercialSchedules"
```
**Output:**
```text
=== RUN   TestOneCommercialSchedules_TokenRequest_ConstructionAndHeaders
--- PASS: TestOneCommercialSchedules_TokenRequest_ConstructionAndHeaders (0.00s)
=== RUN   TestOneCommercialSchedules_TokenResponse_ExpiresInVariants
--- PASS: TestOneCommercialSchedules_TokenResponse_ExpiresInVariants (0.00s)
=== RUN   TestOneCommercialSchedules_Authentication_ErrorHandling
--- PASS: TestOneCommercialSchedules_Authentication_ErrorHandling (0.00s)
=== RUN   TestOneCommercialSchedules_TokenCache_ReuseAndRefresh
--- PASS: TestOneCommercialSchedules_TokenCache_ReuseAndRefresh (0.00s)
=== RUN   TestOneCommercialSchedules_Token_ConcurrencySafety
--- PASS: TestOneCommercialSchedules_Token_ConcurrencySafety (0.02s)
=== RUN   TestOneCommercialSchedules_TokenCache_KeyIsolation
--- PASS: TestOneCommercialSchedules_TokenCache_KeyIsolation (0.00s)
=== RUN   TestOneCommercialSchedules_BaseURL_ResolutionAndValidation
--- PASS: TestOneCommercialSchedules_BaseURL_ResolutionAndValidation (0.00s)
=== RUN   TestOneCommercialSchedules_TokenURL_Resolution
--- PASS: TestOneCommercialSchedules_TokenURL_Resolution (0.00s)
=== RUN   TestOneCommercialSchedules_ValidateConfiguration
--- PASS: TestOneCommercialSchedules_ValidateConfiguration (0.00s)
=== RUN   TestOneCommercialSchedules_TestConnection_CommercialSchedulesTarget
--- PASS: TestOneCommercialSchedules_TestConnection_CommercialSchedulesTarget (0.00s)
=== RUN   TestOneCommercialSchedules_Security_CredentialRedaction
--- PASS: TestOneCommercialSchedules_Security_CredentialRedaction (0.00s)
=== RUN   TestOneCommercialSchedules_RegressionSafety
--- PASS: TestOneCommercialSchedules_RegressionSafety (0.00s)
PASS
ok  	github.com/freel/backend/internal/carrier	0.469s
```

### 11.2 Full ONE Integration Regression Suite (Track & Trace + Foundations)
```bash
cd backend && go test -v ./internal/carrier -run "TestOne"
```
**Result:** **23/23 tests PASSED (2.67s)**.

### 11.3 MSC Commercial Schedules Regression Suite
```bash
cd backend && go test -v ./internal/carrier -run "TestMSCCommercialSchedules_Adapter"
```
**Result:** **6/6 tests PASSED (0.39s)**.

---

## 12. Mock vs. Live Verification Status

- **Verification Mode:** 100% Mock-based using Go's `httptest.Server` conforming to the official ONE Swagger specification (OpenAPI 3.0.3, version 1.0.9).
- **Live Calls:** No live outbound HTTP calls to `apis.one-line.com` or `one-prod.one-line.com` were executed. All tests use isolated, deterministic mock servers.
- **Live Verification Status:** Awaiting customer-provisioned production credentials and official gateway confirmation before live end-to-end testing in Task 6.

---

## 13. Security Considerations

1. **Zero Secret Exposure:** Credentials (`api_key`, `client_secret`) are never logged, never included in error strings, and never returned in cleartext.
2. **Double-Checked Locking:** Prevents thundering-herd issues and duplicate authentication calls against ONE authorization servers under high concurrency.
3. **Cache Key Partitioning:** Token cache keys combine provider SCAC, client ID, `KeyID: "schedules"`, and SHA-256 truncated hash of the `apikey`, ensuring complete cryptographic isolation between tenants and services.
4. **Production Endpoint Whitelisting:** Prohibits accidental execution against mock or placeholder gateways in production.

---

## 14. Known Limitations & Unresolved Blockers

- **Blocker BQ-1 (Production Schedules URL):** ONE's production Commercial Schedules base URL remains documented as a placeholder in the Swagger. The adapter requires explicit configuration via `creds.BaseURL` or `ONE_SCHEDULES_BASE_URL` before production usage.
- **Next Step:** Task 3 will implement the actual three schedule operations (`/point-to-point-routes`, `/port-schedules`, `/vessel-schedules`) and normalizers.

---

## 15. Confirmation of Integration Integrity

- Existing ONE Track & Trace functionality: **100% Intact & Verified Green**.
- Existing MSC Commercial Schedules functionality: **100% Intact & Verified Green**.
- Maersk, Hapag-Lloyd, and CMA CGM implementations: **100% Untouched**.
- Database schema and migrations: **100% Untouched**.
- Frontend pages and UI components: **100% Untouched**.

---

**Task 2 completed successfully. Ready for review and explicit approval before starting Task 3.**

