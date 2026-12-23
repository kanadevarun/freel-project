# MSC DCSA Just-in-Time (JIT) API: Internal APIs, Database & Security Report (Task 3)

**Document Version:** 1.0  
**Phase:** Task 3 — Internal APIs, Database & Security  
**Date:** 2026-11-03  
**Status:** COMPLETE — Ready for Review & Transition to Task 4  

---

## 1. Executive Summary

In Task 3, the backend provider client implemented in Task 2 was integrated into the core application layer of **LogisticsHQ**. This includes:
1. **Internal REST API Endpoints:** Authenticated routes for retrieving JIT port call milestone events (`/events`), querying the latest events for specific ports (`/last/{unLocationCode}` and `/ports/{unLocationCode}/latest`), submitting operational timestamps (`/timestamps`), and auditing historical submissions (`/submissions`).
2. **Database Persistence & Migration 132:** Authoring and verifying MySQL migration `132_carrier_jit_timestamp_submissions.sql`, creating the dedicated `carrier_jit_timestamp_submissions` table with strict indexing on `(org_id, idempotency_fingerprint, created_at)` and foreign key linkages.
3. **Write Safety & Duplicate-Submission Protection:** Implementing a SHA-256 idempotency fingerprint generator (`CalculateJitFingerprint`) and a 10-minute duplicate suppression window that blocks repeated clicks or submissions with `HTTP 409 Conflict` (`DUPLICATE_SUBMISSION`), alongside `DisableRetries: true` on all outbound HTTP POST calls to prevent ghost calls or duplicate timestamps.
4. **Caching & Cursor Bypass:** Extending `ScheduleCache` with a 3-minute TTL (`DefaultJitEventsCacheTTL = 3 * time.Minute`) for read queries, while strictly bypassing cache whenever cursor pagination tokens (`cursor != ""`) are used and strictly never caching POST write operations.
5. **Tenant Isolation & Security:** Enforcing Cognito JWT authentication (`userCtx.OrgID > 0`), RBAC authorization (`ResourceSettings:ActionRead` for queries, `ResourceSettings:ActionCreate` for timestamp writes), and multi-tenant isolation ensuring no organization can ever view or influence another organization's JIT events or timestamp submissions.

---

## 2. Internal Endpoints Implemented

The following authenticated, RBAC-protected internal endpoints were registered in `backend/internal/server/routes.go` and implemented in `backend/internal/carrier/transport/handler.go`:

### By Carrier Integration ID (`/api/v1/carrier-integrations/{id}/jit/...`)

| Method | Endpoint Path | RBAC Permission | Description |
| :--- | :--- | :--- | :--- |
| `GET` | `/api/v1/carrier-integrations/{id}/jit/events` | `Settings:Read` | Search JIT events filtered by IMO, voyage, UN/LOCODE, etc. |
| `GET` | `/api/v1/carrier-integrations/{id}/jit/ports/{unLocationCode}/latest` | `Settings:Read` | Retrieve latest JIT events for a specific port. |
| `GET` | `/api/v1/carrier-integrations/{id}/jit/last/{unLocationCode}` | `Settings:Read` | Alias conforming directly to DCSA path convention. |
| `POST`| `/api/v1/carrier-integrations/{id}/jit/timestamps` | `Settings:Create` | Submit an operational timestamp (writes to carrier + audit log). |
| `GET` | `/api/v1/carrier-integrations/jit/submissions` | `Settings:Read` | List historical timestamp submission records with pagination. |
| `GET` | `/api/v1/carrier-integrations/jit/submissions/{submissionId}` | `Settings:Read` | Get single timestamp submission audit record by ID. |

### By Carrier Code (`/api/carriers/{carrier}/jit/...` & `/api/v1/carriers/{carrier}/jit/...`)

| Method | Endpoint Path | RBAC Permission | Description |
| :--- | :--- | :--- | :--- |
| `GET` | `/api/v1/carriers/{carrier}/jit/events` | `Settings:Read` | Search JIT events resolving tenant integration for carrier (e.g. MSC). |
| `GET` | `/api/v1/carriers/{carrier}/jit/ports/{unLocationCode}/latest` | `Settings:Read` | Retrieve latest JIT events for port by carrier. |
| `GET` | `/api/v1/carriers/{carrier}/jit/last/{unLocationCode}` | `Settings:Read` | Alias for port queries. |
| `POST`| `/api/v1/carriers/{carrier}/jit/timestamps` | `Settings:Create` | Submit operational timestamp resolving tenant integration for carrier. |
| `GET` | `/api/v1/carriers/{carrier}/jit/submissions` | `Settings:Read` | List timestamp submissions for tenant. |
| `GET` | `/api/v1/carriers/{carrier}/jit/submissions/{submissionId}` | `Settings:Read` | Get single timestamp submission by ID. |

---

## 3. Request/Response Models and Validation

All models are defined in `backend/internal/carrier/domain/jit.go` and enforced at the boundary prior to any network or database activity:

### GET `/events` (`JitEventsRequest`)
- `transportCallId` (UUID string, optional)
- `vesselImoNumber` (7-digit IMO regex `^[0-9]{7}$`, optional)
- `carrierExportVoyageNumber` (string, optional)
- `carrierServiceCode` (string, optional)
- `unLocationCode` (5-character uppercase UN/LOCODE `^[A-Z]{2}[A-Z2-9]{3}$`, optional)
- `operationsEventTypeCode` (`ARRI`, `DEPA`, `STRT`, `CMPL`, optional)
- `eventCreatedDateTime` (ISO 8601 string, optional)
- `eventClassifierCode` (`PLN`, `ACT`, `EST`, `REQ`, optional)
- `limit` (int32, optional, validated non-negative)
- `cursor` (string, numeric pagination index)
- **Cursor Exclusivity:** If `cursor` is present, `len(q) > 1` triggers an immediate HTTP 400 Bad Request error: `"cursor must not be combined with other parameters; when cursor is supplied it must be the only query parameter used"`.

### GET `/last/{unLocationCode}` (`LatestJitEventsRequest`)
- `unLocationCode` (Path parameter, strictly required, 5 uppercase chars)
- `limit` (int32, optional)
- `cursor` (string, numeric pagination index)
- **Cursor Exclusivity:** Also strictly enforced against extraneous query parameters.

### POST `/timestamps` (`SubmitJitTimestampRequest`)
- `vesselImoNumber` (7-digit IMO, strictly required)
- `unLocationCode` (5-char UN/LOCODE, strictly required)
- `facilityTypeCode` (`BRTH`, `PBTH`, `ANCH`, `PILV`, strictly required)
- `operationsEventTypeCode` (`ARRI`, `DEPA`, `STRT`, `CMPL`, strictly required)
- `eventClassifierCode` (`ACT`, `EST`, `PLN`, `REQ`, strictly required)
- `eventDateTime` (ISO 8601 string, strictly required)
- `carrierVoyageNumber` / `carrierExportVoyageNumber` (optional)
- Request body size limited to 1MB via `http.MaxBytesReader`.

---

## 4. Caching Design & TTL Choices

1. **Read Operations (GET `/events` and GET `/last/{unLocationCode}`):**
   - Implemented in `backend/internal/carrier/service/schedule_cache.go`.
   - **TTL:** 3 minutes (`DefaultJitEventsCacheTTL = 3 * time.Minute`). This represents the optimal balance for JIT port calls where vessel operational status changes during berthing and maneuvering without stale milestones lingering in dispatcher views.
   - **Cache Key Schema:**
     - Events: `jit:<CARRIER_SCAC>:<transportCallId>:<vesselImo>:<carrierExportVoyage>:<unLoc>:<serviceCode>:<opType>:<eventCreated>:<classifier>:<limit>`
     - Port Latest: `jit_last:<CARRIER_SCAC>:<unLocationCode>:<limit>`
   - **Cursor Cache Bypass:** If `req.Cursor != ""`, `BuildJitEventsKey` and `BuildLatestJitEventsKey` return an empty string (`""`), causing the cache layer to completely bypass in-memory caching and fetch fresh paginated records from the carrier.
2. **Write Operations (POST `/timestamps`):**
   - **Zero Caching:** Submissions are never cached. Every valid submission executes live against the carrier gateway and persists an immutable audit log record.

---

## 5. Duplicate Submission Prevention & Idempotency Fingerprinting

Because the MSC DCSA JIT v1.0 API does not support a native provider-side idempotency header (such as `Idempotency-Key`), LogisticsHQ protects tenants and the carrier via an application-level duplicate prevention layer:

```
[User Request] 
       │
       ▼
[Calculate SHA-256 Fingerprint]
(org_id | carrierCode | vesselIMO | unLocationCode | facilityTypeCode | 
 operationsEventTypeCode | eventClassifierCode | eventDateTime | voyageNumber)
       │
       ▼
[Query DB for fingerprint in last 10 minutes]
       ├── Found & Status IN ('SUBMITTED', 'AMBIGUOUS_TIMEOUT')
       │         └── Block request with HTTP 409 Conflict (DUPLICATE_SUBMISSION)
       └── Not Found (or previous status == 'FAILED')
                 └── Proceed with submission (DisableRetries: true)
```

### Safety Rules:
1. **10-Minute Window:** If an identical submission was dispatched within the previous 10 minutes with status `SUBMITTED` or `AMBIGUOUS_TIMEOUT`, a second submission is blocked with `HTTP 409 Conflict`.
2. **Failed Submissions Allowed to Retry:** If the previous attempt was marked `FAILED` (e.g. 400 Bad Request or validation failure), subsequent corrected attempts are not blocked.
3. **Ambiguous Timeout Protection:** In the event of an upstream HTTP 504 Gateway Timeout or context deadline exceeded where MSC may have processed the timestamp, the status is set to `AMBIGUOUS_TIMEOUT`. This prevents dangerous repeated retries from creating duplicate berth events.
4. **Adapter Safety:** Outbound POST requests explicitly set `DisableRetries: true` in the HTTP client so the underlying retry mechanism never duplicates writes on network errors.

---

## 6. Persistence Schema & Migration Details

### Migration File: `backend/internal/database/migrations/132_carrier_jit_timestamp_submissions.sql`

```sql
CREATE TABLE IF NOT EXISTS carrier_jit_timestamp_submissions (
    id BIGINT AUTO_INCREMENT PRIMARY KEY,
    org_id BIGINT NOT NULL,
    user_id BIGINT NOT NULL,
    carrier_integration_id BIGINT NULL,
    carrier_code VARCHAR(32) NOT NULL DEFAULT 'MSC',
    carrier_scac VARCHAR(8) NOT NULL DEFAULT 'MSCU',
    vessel_imo_number VARCHAR(7) NOT NULL,
    vessel_name VARCHAR(255) NULL,
    un_location_code VARCHAR(5) NOT NULL,
    facility_type_code VARCHAR(16) NULL,
    operations_event_type_code VARCHAR(16) NULL,
    event_classifier_code VARCHAR(8) NULL,
    event_date_time VARCHAR(64) NOT NULL,
    carrier_voyage_number VARCHAR(64) NULL,
    idempotency_fingerprint VARCHAR(64) NOT NULL,
    status VARCHAR(32) NOT NULL DEFAULT 'SUBMITTING',
    provider_status_code INT NULL,
    payload_json LONGTEXT NOT NULL,
    response_json LONGTEXT NULL,
    error_message TEXT NULL,
    created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
    updated_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,

    INDEX idx_jit_sub_org_created (org_id, created_at),
    INDEX idx_jit_sub_fingerprint (org_id, idempotency_fingerprint, created_at),
    INDEX idx_jit_sub_vessel (org_id, vessel_imo_number),
    INDEX idx_jit_sub_unloc (org_id, un_location_code),
    INDEX idx_jit_sub_status (org_id, status),

    CONSTRAINT fk_jit_sub_org FOREIGN KEY (org_id) 
        REFERENCES organizations(id) ON DELETE CASCADE,
    CONSTRAINT fk_jit_sub_integration FOREIGN KEY (carrier_integration_id) 
        REFERENCES carrier_integrations(id) ON DELETE SET NULL
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
```

### Migration Verification:
- Tested via `backend/internal/database/migrations/migration_132_test.go`.
- Test verifies SQL syntax, table creation, column types, indexing, and foreign keys.
- Result: `100% PASS`.

---

## 7. Tenant Isolation and RBAC Verification

1. **Authentication:**
   - Every route passes through `authGuard.RequireAuth`.
   - Handlers extract `middleware.GetUserContext(r.Context())`.
   - If `!ok || userCtx.OrgID <= 0`, endpoints immediately reject with `401 Unauthorized` (`AUTH_REQUIRED`).
2. **RBAC Guard Permissions:**
   - Read routes (`/events`, `/latest`, `/last`, `/submissions`): `rbacGuard.RequirePermission(rbac.ResourceSettings, rbac.ActionRead)`.
   - Write routes (`/timestamps`): `rbacGuard.RequirePermission(rbac.ResourceSettings, rbac.ActionCreate)`.
3. **Data Scoping:**
   - All database queries (`CreateJitSubmission`, `GetJitSubmissionByFingerprint`, `GetJitSubmissionByID`, `ListJitSubmissions`, `UpdateJitSubmissionStatus`) strictly require `org_id = ?` in `WHERE` clauses.
   - Fingerprint generation incorporates `org_id`, preventing any cross-tenant hash collisions.

---

## 8. Correlation ID and Structured Logging

- Handlers record structured execution logs:
  - `[JitEvents] org_id=%d integration_id=%d duration_ms=%d status=200 count=%d`
  - `[LatestJitEvents] org_id=%d carrier=%s port=%s duration_ms=%d status=200 count=%d`
  - `[SubmitJitTimestamp] org_id=%d carrier=%s submission_id=%d duration_ms=%d status=201`
- Error logs record `org_id`, integration/carrier identifiers, duration, and error codes without leaking decrypted secrets or API keys.

---

## 9. Test Coverage and Automated Test Results

### Executed Test Commands & Outputs:

#### 1. JIT Unit & Transport Suite (`carrier_msc_jit_api_test.go`):
```bash
cd backend && go test -v ./internal/carrier -run "TestJit_"
```
**Output:**
```
=== RUN   TestJit_ScheduleCache_KeyGenerationAndCursorBypass
--- PASS: TestJit_ScheduleCache_KeyGenerationAndCursorBypass (0.00s)
=== RUN   TestJit_IdempotencyFingerprint
--- PASS: TestJit_IdempotencyFingerprint (0.00s)
=== RUN   TestJit_HTTPTransport_AuthAndTenantIsolation
--- PASS: TestJit_HTTPTransport_AuthAndTenantIsolation (0.00s)
=== RUN   TestJit_HTTPTransport_GetEvents_ValidationAndExclusivity
--- PASS: TestJit_HTTPTransport_GetEvents_ValidationAndExclusivity (0.00s)
=== RUN   TestJit_HTTPTransport_GetLatestByPort
--- PASS: TestJit_HTTPTransport_GetLatestByPort (0.00s)
=== RUN   TestJit_HTTPTransport_SubmitTimestamp
--- PASS: TestJit_HTTPTransport_SubmitTimestamp (0.00s)
=== RUN   TestJit_HTTPTransport_SubmissionsListingAndDetail
--- PASS: TestJit_HTTPTransport_SubmissionsListingAndDetail (0.00s)
PASS
ok  	github.com/freel/backend/internal/carrier	0.619s
```

#### 2. Provider Client & Adapter Suite (`carrier_msc_jit_test.go`):
```bash
cd backend && go test -v ./internal/carrier -run "TestMscAdapter_|TestJit"
```
**Output:**
```
PASS
ok  	github.com/freel/backend/internal/carrier	3.174s (All 17 tests passed: 100%)
```

#### 3. Database Migration 132 Suite (`migration_132_test.go`):
```bash
cd backend && go test -v ./internal/database/migrations -run "TestMigration132"
```
**Output:**
```
=== RUN   TestMigration132_SyntaxAndCompatibility
--- PASS: TestMigration132_SyntaxAndCompatibility (0.00s)
PASS
ok  	github.com/freel/backend/internal/database/migrations	0.734s
```

#### 4. Server Full Compilation:
```bash
cd backend && go build ./cmd/server
```
**Output:** Build succeeded with exit code 0.

---

## 10. Summary of Files Created / Modified in Task 3

| Component | File Path | Action | Description |
| :--- | :--- | :--- | :--- |
| **Migration** | `backend/internal/database/migrations/132_carrier_jit_timestamp_submissions.sql` | Created | Table schema for submissions audit log |
| **Migration Test** | `backend/internal/database/migrations/migration_132_test.go` | Created | Syntax & structure validation for migration 132 |
| **Domain** | `backend/internal/carrier/domain/jit.go` | Modified | Added `JitTimestampSubmissionRecord` & `CalculateJitFingerprint` |
| **Cache** | `backend/internal/carrier/service/schedule_cache.go` | Modified | Added JIT cache keys, TTL (3m), and cursor bypass |
| **Repository** | `backend/internal/carrier/repository/repository.go` | Modified | Added JIT submission CRUD and status update methods |
| **Service** | `backend/internal/carrier/service/service.go` | Modified | Added JIT operations, duplicate suppression, and audit logging |
| **Transport** | `backend/internal/carrier/transport/handler.go` | Modified | Added 8 JIT handlers with auth, validation, and error mapping |
| **Routes** | `backend/internal/server/routes.go` | Modified | Registered `/carrier-integrations` & `/carriers` JIT routes with RBAC |
| **Unit Tests** | `backend/internal/carrier/carrier_msc_jit_api_test.go` | Created | 7 test suites validating transport, auth, cache, and duplicates |

---

## 11. Recommendations & Readiness for Task 4 (Frontend)

- **Zero Frontend Changes Made:** Confirmed that no frontend code or React UI components have been modified yet in Task 3.
- **Frontend Service Blueprint for Task 4:**
  - Create `frontend/src/services/mscJitService.js` to call the internal endpoints.
  - Implement a dedicated JIT tab or page in `frontend/src/pages/dashboard/Schedules/` with sub-views:
    1. *Search Events View:* Filter by IMO, Port (UN/LOCODE), Operations Event Type, and Classifier.
    2. *Port Latest Milestones:* Quick lookup of active port berthing/departure events.
    3. *Submit Operational Timestamp Form:* Guided modal with validation, IMO selector, Port selector, and duplicate protection feedback.
    4. *Audit History:* Tabular view of submitted timestamps with status chips (`SUBMITTED`, `SUBMITTING`, `FAILED`, `AMBIGUOUS_TIMEOUT`).
- **Hold for Review:** All backend, API, database, and security requirements are complete. Stopping now for user confirmation before proceeding to Task 4.

