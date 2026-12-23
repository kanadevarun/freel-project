# MSC DCSA Just-in-Time (JIT) API: Architecture & API Contract Audit

**Document ID:** `MSC_JIT_TASK1_ARCHITECTURE_AUDIT.md`  
**API Specification:** MSC DCSA Just-in-Time (JIT) API  
**API Version:** 1.0 (DCSA JIT Port Call Standard version 1.0; Tagged Revisions `JitVersion` / `JitVersion120New`)  
**Gateway URL:** `https://portal.api.msc.com/dpo/jit/v1`  
**Specification Source:** `/Users/sachinwaghmare/Downloads/DPO-DCSAJITAPI-V1.json` (OpenAPI 3.0.1)  
**Target Capabilities:** Port Call Operational Event Visibility, Latest Port Events, Operational Timestamp Submission  
**Scope:** Architectural Audit, API Contract Specification, LogisticsHQ Readiness Assessment  
**Author:** Google DeepMind Agentic Pair Programmer (Antigravity)  
**Execution Mode:** STRICT AUDIT ONLY (No code, database, migration, or config modifications)  

---

## 1. Executive Summary

This architecture and API contract audit evaluates the **MSC DCSA Just-in-Time (JIT) API version 1.0** for integration into the LogisticsHQ carrier integration framework.

The audit is conducted strictly in **read-only / audit mode**. No application source code, database migrations, credentials, configuration, or frontend components have been modified.

### 1.1 Purpose of the MSC DCSA JIT API
The DCSA Just-in-Time (JIT) Port Call Standard facilitates standardized, near-real-time digital event exchange between ocean carriers, vessel operators, port authorities, marine terminals, and service providers (pilots, tugs, linesmen). The goal is to optimize vessel arrival times, minimize anchorage waiting time, reduce greenhouse gas emissions, and synchronize berth and cargo operations.

### 1.2 Core Differentiation: Commercial Schedules vs. Operational Schedules vs. JIT
LogisticsHQ currently implements both **MSC Commercial Schedules v1.0** and **MSC Operational Vessel Schedules v1.0**. It is vital to emphasize that **Just-in-Time (JIT) is a distinct operational domain** with separate business objectives, technical models, and write capabilities:

| Dimension | MSC Commercial Schedules v1.0 | MSC Operational Vessel Schedules v1.0 | MSC DCSA Just-in-Time (JIT) v1.0 |
| :--- | :--- | :--- | :--- |
| **Domain** | Pre-booking commercial routing & proforma schedules | Vessel rotation, voyage execution, and operational delays | Port call operational event lifecycle & timestamps |
| **Official Base URL** | `https://portal.api.msc.com/dpo/commercialschedule/v1` | `https://portal.api.msc.com/dpo/vesselschedule/v3.0` | `https://portal.api.msc.com/dpo/jit/v1` |
| **Primary Resources** | `/point-to-point-routes`, `/vessel-schedules`, `/port-schedules` | `/service-schedules` | `/events`, `/last/{unLocationCode}`, `/timestamps` |
| **Operation Type** | **Read-Only (GET)** | **Read-Only (GET)** | **Read (GET) & Write (POST)** |
| **Key Entities** | Routes, legs, proforma cutoffs, commercial vessels | Rotations, port calls, service loops, delays (`OMIT`) | Berth events, transport calls, pilot/tug/berth milestones |
| **Provider Extensions** | Standard DCSA v1.0 entities | SMDGLinerCode, dummy vessel flags | Extensive `extensionsMsc` (moves, terminal, pilot, drafts) |
| **Pagination Scheme** | Cursor + filters permissible | **Strict cursor exclusivity** (cursor cannot combine) | **Numeric integer page cursor** (`currentPage`, `nextPage`, `eventsCount`) |
| **Idempotency Concerns** | None (idempotent GET queries) | None (idempotent GET queries) | **HIGH RISK:** Write endpoint (`POST /timestamps`) lacks idempotency headers |
| **LogisticsHQ Use Case**| Quoting, booking route selection | Live vessel tracking & exception monitoring | Port turnaround visibility, terminal coordination & milestone logging |

### 1.3 Key Audit Findings
1. **Existing Credential & Adapter Reuse:** MSC secures the JIT API using the Azure API Management (APIM) Subscription Key mechanism (`Ocp-Apim-Subscription-Key`). This matches the authentication scheme used by MSC Track & Trace, MSC Booking, MSC Commercial Schedules, and MSC Operational Schedules. Existing encrypted tenant credentials stored in LogisticsHQ can be reused without requiring new credential models or database migrations.
2. **Critical Route Family Duplication:** The OpenAPI document exposes two parallel sets of endpoints: `/v{version}/Jit/...` (tag: `JitVersion`) and `/Jit/v{version}/...` (tag: `JitVersion120New`). The schema models and parameters are 100% identical. The tag `JitVersion120New` indicates an evolution toward DCSA JIT 1.2.0. However, the Swagger base URL (`https://portal.api.msc.com/dpo/jit/v1`) introduces potential URL path redundancy.
3. **Severe Write-Operation Risk (`POST /timestamps`):** Submitting operational timestamps updates carrier/terminal state. The Swagger documents no idempotency header or key, documents no 4xx/5xx responses, and incorrectly specifies `ProblemDetails` (an RFC 7807 error schema) as the **HTTP 200 OK** response schema. If an HTTP client retries a failed network request automatically, duplicate operational events may be posted.
4. **Numeric Integer Pagination:** Unlike Operational Vessel Schedules, where `cursor` is an opaque Base64 string that must be passed in total isolation, JIT uses numeric integer string parameters (`cursor` and `limit` matching `^-?(?:0|[1-9]\d*)$`, format `int32`), coupled with response body header metadata (`currentPage`, `nextPage`, `prevPage`, `lastPage`, `firstPage`, `eventsCount`).
5. **Swagger Schema Anomalies:** The Swagger omits `"type"` declarations on numerous integer and double properties (relying solely on `format` and regex patterns), defines all standard DCSA codes as open strings without enums, contains mock longitude values formatted as ISO timestamps, and introduces French/typographical field spellings (`piloteOnBoard`, `optionnalFields`, `draftOnArrivalAfter`).

---

## 2. Existing LogisticsHQ Architecture Overview

### 2.1 Backend Structure & Application Entry Points
* **Entry Points:** The Go HTTP server initializes at [backend/cmd/server/main.go](file:///Users/sachinwaghmare/go/src/freel-project/backend/cmd/server/main.go). Database migrations are managed via CLI at [backend/cmd/migrate/main.go](file:///Users/sachinwaghmare/go/src/freel-project/backend/cmd/migrate/main.go).
* **Server Routing:** All routes are registered in [backend/internal/server/routes.go](file:///Users/sachinwaghmare/go/src/freel-project/backend/internal/server/routes.go) using `chi.Router`. Carrier endpoints are partitioned into tenant-scoped settings routes (`/api/v1/carrier-integrations/...`) and business-domain operational routes (`/api/v1/carriers/{carrier}/...` and `/api/carriers/{carrier}/...`).
* **Transport Handlers:** [backend/internal/carrier/transport/handler.go](file:///Users/sachinwaghmare/go/src/freel-project/backend/internal/carrier/transport/handler.go) handles request validation, context extraction, and error mapping via `utils.Success` and `utils.Error`.

### 2.2 Carrier Adapter Interface & Registry
* **Interface Definition:** [backend/internal/carrier/adapters/adapter.go](file:///Users/sachinwaghmare/go/src/freel-project/backend/internal/carrier/adapters/adapter.go) defines `CarrierAdapter`. Every integrated ocean line (Maersk, MSC, Hapag-Lloyd) implements this interface.
* **Capabilities System:** [backend/internal/carrier/domain/enums.go](file:///Users/sachinwaghmare/go/src/freel-project/backend/internal/carrier/domain/enums.go) defines enum constants: `CapTracking`, `CapRates`, `CapBooking`, `CapDocuments`, `CapCommercialSchedules`, and `CapOperationalVesselSchedules`.
* **Registry:** [backend/internal/carrier/adapters/registry.go](file:///Users/sachinwaghmare/go/src/freel-project/backend/internal/carrier/adapters/registry.go) maintains registered adapters using thread-safe map lookups by carrier code or SCAC.
* **Base Adapter:** [backend/internal/carrier/adapters/base.go](file:///Users/sachinwaghmare/go/src/freel-project/backend/internal/carrier/adapters/base.go) provides common capability checks and logging wrappers.

### 2.3 Credential Storage & Security
* **Tenant Isolation:** Enforced via `UserContext.OrgID` extracted from Cognito JWT tokens by [backend/internal/middleware/auth.go](file:///Users/sachinwaghmare/go/src/freel-project/backend/internal/middleware/auth.go). Database queries in [backend/internal/carrier/repository/repository.go](file:///Users/sachinwaghmare/go/src/freel-project/backend/internal/carrier/repository/repository.go) require `org_id` in every SQL predicate.
* **Encryption at Rest:** Enforced by Migration 128 ([backend/internal/database/migrations/128_secure_carrier_credential_storage.sql](file:///Users/sachinwaghmare/go/src/freel-project/backend/internal/database/migrations/128_secure_carrier_credential_storage.sql)). Plaintext credential fields are deprecated and cleared; all secrets reside in `encrypted_credentials` using AES-256-GCM managed by [backend/internal/common/crypto/crypto.go](file:///Users/sachinwaghmare/go/src/freel-project/backend/internal/common/crypto/crypto.go).
* **In-Memory Protection:** [backend/internal/carrier/domain/credentials.go](file:///Users/sachinwaghmare/go/src/freel-project/backend/internal/carrier/domain/credentials.go) defines `DecryptedCredentials`. It overrides `fmt.Stringer` and `fmt.GoStringer` to output `[PROTECTED_CARRIER_CREDENTIALS]`, preventing credentials from leaking into loggers.
* **RBAC:** [backend/internal/middleware/rbac.go](file:///Users/sachinwaghmare/go/src/freel-project/backend/internal/middleware/rbac.go) verifies permissions against the tenant's role table before invoking handler code.

### 2.4 HTTP Client, Resiliency & Redaction
* **Client Implementation:** [backend/internal/carrier/adapters/httpclient/client.go](file:///Users/sachinwaghmare/go/src/freel-project/backend/internal/carrier/adapters/httpclient/client.go) provides `CarrierHTTPClient`.
* **Configurable Parameters:** Supports `Timeout` (default 20s), `MaxRetries` (default 2), `InitialBackoff` (250ms exponential), and `DisableRetries` (bool).
* **Correlation Tracking:** Generates a unique `X-Correlation-ID` (`cr-*`) for every outbound request.
* **Automatic Redaction:** Sanitizes headers matching `Ocp-Apim-Subscription-Key`, `Authorization`, `Consumer-Key`, and query parameters matching sensitive keys.

### 2.5 Existing Frontend & Testing Patterns
* **Frontend:** React 18, React Router v6, Tailwind/CSS modules in [frontend/src/pages/dashboard/Schedules/](file:///Users/sachinwaghmare/go/src/freel-project/frontend/src/pages/dashboard/Schedules/). Includes `SchedulesPage.jsx` (Commercial Schedules) and `OperationalVesselSchedulePage.jsx` (Operational Vessel Schedules).
* **Testing:**
  - Backend unit tests use `httptest.NewServer` with recorded DCSA payloads (e.g. `carrier_msc_operational_schedules_test.go`).
  - End-to-end tests use Playwright (`frontend/e2e/msc-operational-vessel-schedule/`) driven by a standalone mock server (`scripts/mock_msc_server.js`).

---

## 3. Existing MSC Integration Reuse Analysis

LogisticsHQ has completed 4 phases of MSC integrations. JIT should directly leverage these existing components rather than establishing separate integration pipelines:

```
  LogisticsHQ Existing MSC Integration Footprint
  ┌────────────────────────────────────────────────────────────────────────┐
  │                           MscAdapter                                   │
  │     (backend/internal/carrier/adapters/msc.go - SCAC: MSCU)            │
  ├───────────────────┬───────────────────┬──────────────────┬─────────────┤
  │  Track & Trace    │      Booking      │  Commercial Sch. │  OVS Sch.   │
  │     (v2.2)        │      (v2.0)       │     (v1.0)       │   (v3.0)    │
  │  /events          │   /v2/bookings    │  /vessel-sched   │ /service-sc │
  └─────────┬─────────┴─────────┬─────────┴─────────┬────────┴──────┬──────┘
            │                   │                   │               │
            ▼                   ▼                   ▼               ▼
  ┌────────────────────────────────────────────────────────────────────────┐
  │                 Shared Tenant Decrypted Credentials                   │
  │     AES-256-GCM: APIKey / ClientID -> Ocp-Apim-Subscription-Key         │
  └────────────────────────────────────────────────────────────────────────┘
            │
            ▼
  ┌────────────────────────────────────────────────────────────────────────┐
  │                  PROPOSED EXTENSION: MSC DCSA JIT v1.0                 │
  │         Base URL: https://portal.api.msc.com/dpo/jit/v1                │
  │     GET /events  |  GET /last/{unLocationCode}  |  POST /timestamps    │
  └────────────────────────────────────────────────────────────────────────┘
```

### Components Reused Without Modification:
1. **Tenant Database Credentials:** The `carrier_integrations` record for MSC stores the subscription key. The JIT API requires this exact same key in the `Ocp-Apim-Subscription-Key` header.
2. **Adapter Class (`MscAdapter`):** JIT methods should be implemented directly on `MscAdapter` in [backend/internal/carrier/adapters/msc.go](file:///Users/sachinwaghmare/go/src/freel-project/backend/internal/carrier/adapters/msc.go).
3. **HTTP Client Engine:** `CarrierHTTPClient` handles connection pooling, timeouts, correlation IDs, and header redaction.
4. **Cognito & RBAC Middleware:** Standard tenant authentication and permission verification apply without modification.
5. **Navigation Shell:** JIT UI can be linked from the existing LogisticsHQ Carrier Operations / Schedules sidebar navigation.

---

## 4. Complete Swagger Endpoint Inventory

Audited directly against `/Users/sachinwaghmare/Downloads/DPO-DCSAJITAPI-V1.json`:

```
API Title:       DCSA JIT
Description:     DCSA Just-in-Time (JIT) API provides standardized exchange and visibility of
                 port call operational events between terminals and carriers, following the
                 DCSA JIT Port Call Standard version 1.0
OpenAPI Version: 3.0.1
Version:         1.0
Servers:         https://portal.api.msc.com/dpo/jit/v1
```

### Endpoint Matrix

| # | HTTP Method | Route Template | Operation ID | Tag | Request Body | Success Response | Documented Errors |
|---|---|---|---|---|---|---|---|
| 1 | `GET` | `/v{version}/Jit/events` | `get-v-version-jit-events` | `JitVersion` | *None* | `200 OK` (`JitEvents`) | *None* |
| 2 | `GET` | `/v{version}/Jit/last/{unLocationCode}` | `get-v-version-jit-last-unlocationcode` | `JitVersion` | *None* | `200 OK` (`JitEvents`) | *None* |
| 3 | `POST` | `/v{version}/Jit/timestamps` | `post-v-version-jit-timestamps` | `JitVersion` | `JitTimestamp` | `200 OK` (`ProblemDetails`)* | *None* |
| 4 | `GET` | `/Jit/v{version}/events` | `get-jit-v-version-events` | `JitVersion120New` | *None* | `200 OK` (`JitEvents`) | *None* |
| 5 | `GET` | `/Jit/v{version}/last/{unLocationCode}` | `get-jit-v-version-last-unlocationcode` | `JitVersion120New` | *None* | `200 OK` (`JitEvents`) | *None* |
| 6 | `POST` | `/Jit/v{version}/timestamps` | `post-jit-v-version-timestamps` | `JitVersion120New` | `JitTimestamp` | `200 OK` (`ProblemDetails`)* | *None* |
| 7 | `GET` | `/health` | `get-health` | `Health` | *None* | `200 Healthy` (`object`) | `503 Unhealthy` |

*\*Note: Anomaly in Swagger: HTTP 200 OK returns `ProblemDetails` schema. See Section 8.*

---

## 5. Authentication Analysis

### 5.1 Documented Security Schemes
The Swagger specification explicitly defines two alternative API key mechanisms:
```json
"security": [
  { "apiKeyHeader": [] },
  { "apiKeyQuery": [] }
],
"components": {
  "securitySchemes": {
    "apiKeyHeader": {
      "type": "apiKey",
      "name": "Ocp-Apim-Subscription-Key",
      "in": "header"
    },
    "apiKeyQuery": {
      "type": "apiKey",
      "name": "subscription-key",
      "in": "query"
    }
  }
}
```

### 5.2 Header-Based Authentication (Preferred)
* **LogisticsHQ Decision:** LogisticsHQ will **strictly use header-based authentication** (`Ocp-Apim-Subscription-Key: <key>`).
* **Security Justification:** Passing subscription keys in query parameters (`?subscription-key=...`) exposes credentials in HTTP server access logs, reverse-proxy logs, browser history, and referer headers. Header-based transmission keeps secrets out of URLs.
* **Absence of OAuth2:** MSC JIT does **not** use OAuth2 Bearer token authentication. No token exchange (`/oauth/token`) is required.
* **Header Redaction:** LogisticsHQ's `sensitiveHeaderRegex` in [backend/internal/carrier/domain/credentials.go](file:///Users/sachinwaghmare/go/src/freel-project/backend/internal/carrier/domain/credentials.go) already includes `Ocp-Apim-Subscription-Key`, ensuring the subscription key is scrubbed from internal application logs.

---

## 6. Duplicate Route / Version Investigation

### 6.1 The Two Route Families
The Swagger defines two distinct route families for the exact same functional capabilities:

```
Family A (Tag: JitVersion):
  GET  /v{version}/Jit/events
  GET  /v{version}/Jit/last/{unLocationCode}
  POST /v{version}/Jit/timestamps

Family B (Tag: JitVersion120New):
  GET  /Jit/v{version}/events
  GET  /Jit/v{version}/last/{unLocationCode}
  POST /Jit/v{version}/timestamps
```

### 6.2 Deep Structural Comparison
A byte-level comparison of the Swagger definitions between Family A and Family B reveals:
1. **Parameters:** Identical names, locations, types, patterns, and defaults across all operations.
2. **Request Bodies:** Identical reference (`#/components/schemas/JitTimestamp`).
3. **Response Schemas:** Identical reference (`#/components/schemas/JitEvents` for GET, `#/components/schemas/ProblemDetails` for POST).
4. **Examples:** Identical sample payloads across both families.

### 6.3 Route Conflict with Swagger Base URL
The declared server base URL is:
```
https://portal.api.msc.com/dpo/jit/v1
```
Notice that the base URL **already contains** `/jit/v1`:
* If Family A (`/v{version}/Jit/events`) is concatenated onto the base URL with `{version} = 1`, the resulting URL becomes:
  `https://portal.api.msc.com/dpo/jit/v1/v1/Jit/events` (duplicate `/v1` and duplicate `/jit`)
* If Family B (`/Jit/v{version}/events`) is concatenated with `{version} = 1`, the resulting URL becomes:
  `https://portal.api.msc.com/dpo/jit/v1/Jit/v1/events` (duplicate `/jit` and duplicate `/v1`)
* If MSC's Azure API Management (APIM) gateway rewrites incoming paths or strips the base URL prefix, the actual exposed production route could be:
  `https://portal.api.msc.com/dpo/jit/v1/events` (neither family template, but standard DCSA convention).

### 6.4 The `JitVersion120New` Tag
The tag `JitVersion120New` strongly indicates that MSC generated this Swagger during a migration from DCSA JIT standard version 1.0/1.1 toward **DCSA JIT version 1.2.0**. In ASP.NET Web API / Swashbuckle setups, developers frequently introduce a new route prefix (`/Jit/v{version}/...`) tagged `*New` to test a newer DCSA standard without breaking legacy consumers using `/v{version}/Jit/...`.

### 6.5 Architectural Recommendation
LogisticsHQ must **not hardcode either route family irrevocably**:
1. Default to **Family B (`/Jit/v{version}/...`)** with `{version} = 1` or allow an environment/settings override:
   `MSC_JIT_ROUTE_PATTERN = "JIT_PREFIX"` (e.g. `/Jit/v1/events`) vs `"VERSION_PREFIX"` (e.g. `/v1/Jit/events`) vs `"FLAT"` (e.g. `/events`).
2. Mark this as **UNRESOLVED QUESTION #1** requiring explicit confirmation from MSC Developer Support.

---

## 7. JIT Data Model & Schema Analysis

The Swagger defines 22 component schemas. Below is the comprehensive audit of the core domain entities:

### 7.1 `JitTimestamp` (Write Request Payload)
Total Properties: 24. Required by Swagger: `[]` (None explicitly marked required).

| Property Name | Swagger Schema / Ref | Nullable | Format / Pattern | Business Meaning & Constraints |
| :--- | :--- | :--- | :--- | :--- |
| `publisher` | `$ref: Publisher` | `false` | Object | Entity publishing the milestone (name, tax IDs, address, SCAC). |
| `publisherRole` | `string` | `true` | Standard string | Role of publisher: `CA` (Carrier), `AG` (Agent), `TO` (Terminal Operator), `PL` (Pilot), `TR` (Transit Operator). |
| `vesselImoNumber` | `string` | `true` | Standard string | 7-digit IMO number as string at root level. |
| `vessel` | `$ref: Vessel` | `false` | Object | Nested vessel object containing `vesselImoNumber` (format: `int32`), `vesselName`, `vesselFlag`, call sign. |
| `carrierServiceCode` | `string` | `true` | Standard string | Carrier operational service code (e.g. `"BL"`). |
| `carrierImportVoyageNumber`| `string` | `true` | Standard string | Voyage number for arriving cargo (e.g. `"BL627R"`). |
| `carrierExportVoyageNumber`| `string` | `true` | Standard string | Voyage number for departing cargo (e.g. `"BL630A"`). |
| `portVisitReference` | `string` | `true` | Standard string | Unique port call visit identifier assigned by carrier or terminal. |
| `transportCallSequenceNumber`| *Omitted type* | `false` | `int32`, `^-?(?:0|[1-9]\d*)$` | Sequence index of the call within the voyage rotation. |
| `vesselPosition` | `$ref: VesselPosition` | `false` | Object | Geographic coordinates (`latitude`, `longitude`, `locationName`). |
| `unLocationCode` | `string` | `true` | 5 chars (UN/LOCODE)| 5-letter UN/LOCODE of the port (e.g. `"BEANR"` for Antwerp). |
| `unTerminalCode` | `string` | `true` | Standard string | UN terminal code. |
| `facilityTypeCode` | `string` | `true` | Standard string | Facility type: `BRTH` (Berth), `PBND` (Pilot Boarding), `ANCH` (Anchorage). |
| `eventLocation` | `$ref: EventLocation` | `false` | Object | Detailed location object with address, facilityCode, UN/LOCODE. |
| `milesToDestinationPort` | *Omitted type* | `false` | `int32`, `^-?(?:0|[1-9]\d*)$` | Distance remaining to destination port in nautical miles. |
| `eventClassifierCode` | `string` | `true` | Standard string | Milestone classifier: `PLN` (Planned), `ACT` (Actual), `EST` (Estimated), `REQ` (Requested). |
| `operationsEventTypeCode`| `string` | `true` | Standard string | Operation type: `ARRI` (Arrival), `DEPA` (Departure), `STRT` (Started), `CMPL` (Completed). |
| `portCallPhaseTypeCode` | `string` | `true` | Standard string | Port call phase: `INBD` (Inbound), `ALGS` (Alongside), `OUTB` (Outbound). |
| `portCallServiceTypeCode`| `string` | `true` | Standard string | Service type: `CRGO` (Cargo operations), `BUNK` (Bunkering), `PILO` (Pilotage), `MOOR` (Mooring). |
| `eventDateTime` | `string` | `false` | `date-time` (RFC 3339) | Precise timestamp of the operational milestone. |
| `carrierVoyageNumber` | `string` | `true` | Standard string | General voyage number (legacy / fallback). |
| `delayReasonCode` | `string` | `true` | Standard string | DCSA delay reason code if milestone is delayed. |
| `remark` | `string` | `true` | Standard string | Free-text operational remark or note. |
| `isFakeCall` | `boolean` | `false` | Boolean | Flag indicating a simulated, synthetic, or test port call. |

### 7.2 `BerthEventsHeader` (Pagination & Metadata)
Total Properties: 7. Returned within `JitEvents.header`.

| Property Name | Swagger Schema / Ref | Nullable | Format / Pattern | Business Meaning |
| :--- | :--- | :--- | :--- | :--- |
| `apiVersion` | `string` | `true` | Standard string | API version string returned by gateway (e.g. `"1.0.0"`). |
| `currentPage` | *Omitted type* | `true` | `int32`, `^-?(?:0|[1-9]\d*)$` | Zero-based index of current page (e.g. `0`). |
| `nextPage` | *Omitted type* | `true` | `int32`, `^-?(?:0|[1-9]\d*)$` | Index of next page, or `null` if on final page. |
| `prevPage` | *Omitted type* | `true` | `int32`, `^-?(?:0|[1-9]\d*)$` | Index of previous page, or `null` if on first page. |
| `lastPage` | *Omitted type* | `true` | `int32`, `^-?(?:0|[1-9]\d*)$` | Index of the last available page. |
| `firstPage` | *Omitted type* | `true` | `int32`, `^-?(?:0|[1-9]\d*)$` | Index of the first page (typically `0`). |
| `eventsCount` | *Omitted type* | `false` | `int32`, `^-?(?:0|[1-9]\d*)$` | Total number of operational events matching the query filter. |

### 7.3 `BerthEvent` (Event Entity in Response)
Total Properties: 20. Contained in array `JitEvents.berthEvents[]`.

| Property Name | Swagger Schema / Ref | Nullable | Format / Pattern | Business Meaning |
| :--- | :--- | :--- | :--- | :--- |
| `eventId` | `string` | `false` | `uuid` | Unique UUID identifier of the operational event. |
| `eventCreatedDateTime`| `string` | `false` | `date-time` | Timestamp when the event record was created in MSC systems. |
| `eventType` | `string` | `true` | Standard string | High-level event category (`"OPERATIONS"`). |
| `eventClassifierCode` | `string` | `true` | Standard string | `PLN`, `ACT`, `EST`, `REQ`. |
| `eventDateTime` | `string` | `false` | `date-time` | Event occurrence timestamp (with UTC offset). |
| `operationsEventTypeCode`| `string`| `true` | Standard string | `ARRI`, `DEPA`, `STRT`, `CMPL`. |
| `publisher` | `$ref: Publisher` | `false` | Object | Publisher details and SCAC. |
| `publisherRole` | `string` | `true` | Standard string | `CA`, `AG`, `TO`, `PL`, `TR`. |
| `eventLocation` | `$ref: EventLocation` | `false` | Object | UN/LOCODE, facility code, address. |
| `portCallServiceTypeCode`| `string`| `true` | Standard string | `CRGO`, `BUNK`, `PILO`, `MOOR`. |
| `portCallPhaseTypeCode`| `string` | `true` | Standard string | `INBD`, `ALGS`, `OUTB`. |
| `facilityTypeCode` | `string` | `true` | Standard string | `BRTH`, `PBND`, `ANCH`. |
| `delayReasonCode` | `string` | `true` | Standard string | Delay reason code. |
| `remark` | `string` | `true` | Standard string | Operator remark. |
| `transportCall` | `$ref: TransportCall` | `false` | Object | Nested transport call details (see below). |
| `vesselPosition` | `$ref: VesselPosition` | `false` | Object | Latitude and longitude of vessel at event time. |
| `milesToDestinationPort`| *Omitted type*| `true` | `double`, decimal pattern | Distance remaining to port (nautical miles). |
| `vesselDraft` | *Omitted type* | `true` | `double`, decimal pattern | Water draft of the vessel. |
| `vesselDraftUnit` | `string` | `true` | Standard string | Unit of draft measurement (e.g. `"MTR"`). |
| `extensionsMsc` | `$ref: ExtensionsMsc` | `false` | Object | MSC proprietary extensions (see Section 7.4). |

### 7.4 MSC Proprietary Extensions (`ExtensionsMsc`)
MSC decorates standard DCSA berth events with rich proprietary operational telemetry. Every field name and casing from the Swagger contract is preserved:

1. **`ucId`** (*Omitted type*, format `int32`): MSC Unique Call Identifier linking this port call to internal MSC voyage accounting systems.
2. **`routing` (`ExtensionsRoutingMsc`):**
   - `previousPortCode` (`string`, nullable): UN/LOCODE of the preceding port call in rotation.
   - `previousPortEtd` (`string`, format `date-time`, nullable): Actual/estimated departure time from the previous port.
   - `nextPortCode` (`string`, nullable): UN/LOCODE of the subsequent port call.
   - `nextPortEta` (`string`, format `date-time`, nullable): Estimated arrival time at the next port.
3. **`move` (`ExtensionsMoveMsc`):** Operational container move count telemetry:
   - `moveDischargeFull` (`int32`, nullable): Count of full import containers to discharge.
   - `moveDischargeEmpty` (`int32`, nullable): Count of empty containers to discharge.
   - `moveLoadFull` (`int32`, nullable): Count of full export containers to load.
   - `moveLoadEmpty` (`int32`, nullable): Count of empty containers to load.
   - `moveRestowFull` (`int32`, nullable): Count of full containers restowed on board.
   - `moveRestowEmpty` (`int32`, nullable): Count of empty containers restowed on board.
4. **`terminal` (`ExtensionTerminal`):**
   - `terminalName` (`string`, nullable): Commercial name of the marine terminal (e.g. `"Antwerp Gateway Terminal"`).
   - `mscTerminalCode` (`string`, nullable): MSC internal terminal code.
   - `berthLocation` (`string`, nullable): Specific berth identifier or quay number (e.g. `"Berth 1700"`).
5. **`operatedBy` (`ExtensionOperatedBy`):**
   - `vesselOperator` (`string`, nullable): Commercial vessel operator code or name.
6. **`pilotOnBoardTimeStamp` (`ExtensionPilotOnBoard`):**
   - `piloteOnBoard` (`string`, format `date-time`, nullable): **Notice Swagger spelling: `"piloteOnBoard"`** with an extra 'e'. Represents the timestamp when the marine pilot boarded the vessel.
7. **`service` (`ExtensionService`):**
   - `name` (`string`, nullable): Commercial marketing name of the liner service (e.g. `"North Europe - South America East Coast"`).
8. **`callStatus` (`ExtensionCallStatus`):**
   - `statusCode` (`string`, nullable): Operational status of the call.
   - `description` (`string`, nullable): Descriptive label of the call status.
9. **`vesselDraft` (`ExtensionVesselDraft`):**
   - `draftOnArrivalForward` (`double`, nullable): Forward draft upon harbor entry.
   - `draftOnArrivalAfter` (`double`, nullable): **Notice Swagger spelling: `"After"`** (maritime term: *aft* draft upon arrival).
   - `draftOnDepartureForward` (`double`, nullable): Forward draft upon harbor departure.
   - `draftOnDepartureAfter` (`double`, nullable): **Notice Swagger spelling: `"After"`** (aft draft upon departure).
   - `airDraftAtArrivalInMeter` (`double`, nullable): Vertical clearance above waterline upon arrival (for bridges/cranes).
   - `airDraftAtDepartureInMeter` (`double`, nullable): Vertical clearance above waterline upon departure.
10. **`optionnalFields` (`OptionnalFields`):**
    - **Notice Swagger spelling: `"optionnalFields"`** with double 'n'.
    - `customsPortIdentifier` (`string`, nullable): Port code registered with local customs authorities.
11. **`isFakeCall` (`boolean`):** Indicates whether MSC internal test simulations generated the call.

---

## 8. POST Timestamp Submission Risk Analysis

`POST /timestamps` is a state-mutating write operation that publishes operational milestones into carrier and terminal networks.

### 8.1 Schema & Specification Inconsistencies
* **Missing Required Fields:** In Swagger schema `JitTimestamp`, `required: []` is empty. The Swagger does not define which fields are mandatory. In practice, DCSA JIT requires at least: `vesselImoNumber` (or `vessel`), `transportCallSequenceNumber` (or `portVisitReference`), `facilityTypeCode`, `eventClassifierCode`, `operationsEventTypeCode`, and `eventDateTime`.
* **The HTTP 200 `ProblemDetails` Conflict:**
  For both `POST /v{version}/Jit/timestamps` and `POST /Jit/v{version}/timestamps`, the Swagger documents `200 OK` as returning:
  `$ref: '#/components/schemas/ProblemDetails'`
  In RFC 7807, `ProblemDetails` is the standardized schema for **HTTP 4xx and 5xx errors**, containing fields `type`, `title`, `status`, `detail`, and `instance`. Documenting it as the HTTP 200 response is a specification defect.
* **Corrupted Example Status:** The Swagger example for HTTP 200 response is:
  ```json
  {
    "value": {
      "type": "string",
      "title": "string",
      "status": "80907629558709812602332232967755",
      "detail": "string",
      "instance": "string"
    }
  }
  ```
  The `status` field is an arbitrary 32-digit integer string, confirming that this Swagger definition was auto-generated from an uninitialized test mock.

### 8.2 Lack of Provider Idempotency & Retry Dangers
* **No Idempotency Header:** MSC documents no `Idempotency-Key`, `X-Request-ID`, or transaction token on `POST /timestamps`.
* **Automatic Retry Hazard:** LogisticsHQ's `CarrierHTTPClient` defaults to retrying requests up to 2 times upon receiving 502/503/504 or network timeouts. If MSC processes an operational timestamp but experiences a network blip before returning the HTTP response, an automatic retry would **submit the exact same operational milestone twice**.
* **Real-World Operational Impact:** Duplicate timestamp submissions in maritime logistics can corrupt port authority logs, trigger duplicate pilot/tug dispatches, or generate erroneous demurrage penalty clocks.

### 8.3 LogisticsHQ Mitigation Architecture
To ensure complete safety when implementing write operations in future tasks:
1. **Disable HTTP Retries:** Configure `CarrierHTTPClient` with `DisableRetries: true` for all `POST /timestamps` operations.
2. **Internal Idempotency Locking:** Implement local database idempotency hashing in LogisticsHQ. Before dispatching `POST /timestamps`, compute SHA-256 hash of `[org_id + vesselImoNumber + voyageNumber + facilityTypeCode + operationsEventTypeCode + eventClassifierCode + eventDateTime]`. Block duplicate requests submitted within a 10-minute window.
3. **Strict User Authorization:** Timestamp submission must require explicit user action (button click inside a dedicated modal with summary preview). Submissions must **never** occur automatically on page load or during background syncs.
4. **Audit Log Persistence:** Every outbound submission must be recorded in an internal `jit_timestamp_submissions` audit table, tracking tenant `org_id`, `user_id`, request body, provider response, and HTTP status code.

---

## 9. Pagination & Query Filtering Audit

### 9.1 Query Parameters for `GET /events`

| Parameter Name | In | Required | Data Type | Format / Pattern | Business Meaning |
| :--- | :--- | :--- | :--- | :--- | :--- |
| `version` | `path` | **True** | `string` | None | API version string in path (e.g. `"1"` or `"1.0"`). |
| `transportCallId` | `query`| False | `string` | `uuid` | Filter by unique transport call UUID. |
| `vesselImoNumber` | `query`| False | `string` | `int32`, `^-?(?:0|[1-9]\d*)$`| Filter by 7-digit IMO number. |
| `carrierExportVoyageNumber`| `query`| False | `string` | Standard string | Filter by export voyage reference. |
| `unLocationCode` | `query`| False | `string` | UN/LOCODE (5 chars) | Filter by port UN/LOCODE (e.g. `"BEANR"`). |
| `carrierServiceCode` | `query`| False | `string` | Standard string | Filter by carrier loop/service code. |
| `operationsEventTypeCode`| `query`| False | `string` | Standard string | Filter by event type (`ARRI`, `DEPA`, `STRT`, `CMPL`). |
| `eventCreatedDateTime` | `query`| False | `string` | Standard string | Filter by event creation date/time. |
| `eventClassifierCode` | `query`| False | `string` | Standard string | Filter by classifier (`PLN`, `ACT`, `EST`, `REQ`). |
| `limit` | `query`| False | `string` | `int32`, `^-?(?:0|[1-9]\d*)$`| Maximum records to return per page. |
| `cursor` | `query`| False | `string` | `int32`, `^-?(?:0|[1-9]\d*)$`| Zero-based page offset index. |
| `api-version` | `query`| False | `string` | Standard string | Microsoft APIM query-string version parameter. |

### 9.2 Parameters for `GET /last/{unLocationCode}`
* **Path Parameters:**
  - `unLocationCode` (`string`, required): UN/LOCODE of the port (e.g. `"BEANR"`, `"NLRTM"`).
  - `version` (`string`, required): API version string.
* **Query Parameters:**
  - `limit` (`string`, format `int32`): Maximum events to return.
  - `cursor` (`string`, format `int32`): Page offset index.
  - `api-version` (`string`): APIM version query parameter.

### 9.3 Pagination Architecture Comparison
Unlike MSC Operational Vessel Schedules (which mandated total cursor parameter exclusivity), JIT pagination operates on **numeric page offsets**:
* `cursor` is an integer index (0, 1, 2...).
* `limit` specifies the page size.
* The response payload includes `header.currentPage`, `header.nextPage`, `header.prevPage`, `header.lastPage`, and `header.eventsCount`.
* Filters (`vesselImoNumber`, `unLocationCode`, etc.) can be preserved across page requests while incrementing `cursor`.

---

## 10. Database, Internal APIs & Security Recommendations

### 10.1 Data Retention Strategy: Live Retrieval vs. Persistence
* **GET Operational Events:** Do **not** duplicate MSC's real-time JIT database. JIT events change dynamically as tugs, pilots, and cranes report status. Events should be retrieved **on-demand from MSC** with optional short-term in-memory caching (1–3 minutes) using `ScheduleCache` to prevent rate limiting during multi-user browsing.
* **POST Timestamp Submissions:** **Must be persisted locally** in an audit table (`jit_timestamp_submissions`) before and after calling MSC. This ensures an unalterable tenant audit trail of who submitted what operational milestone.

### 10.2 Recommended Database Tables (For Future Tasks)
* **`jit_timestamp_submissions` (Audit Log):**
  - `id` (BIGINT PK)
  - `org_id` (BIGINT, tenant isolation)
  - `user_id` (BIGINT, submitting user)
  - `carrier_code` (VARCHAR(50), default `'MSC'`)
  - `vessel_imo_number` (VARCHAR(20))
  - `vessel_name` (VARCHAR(255))
  - `un_location_code` (VARCHAR(10))
  - `facility_type_code` (VARCHAR(10))
  - `operations_event_type_code` (VARCHAR(10))
  - `event_classifier_code` (VARCHAR(10))
  - `event_date_time` (DATETIME)
  - `payload_json` (JSON, complete request payload)
  - `idempotency_hash` (VARCHAR(64), SHA-256 unique index with timestamp window)
  - `status` (VARCHAR(20): `'SUBMITTED'`, `'FAILED'`, `'REJECTED'`)
  - `response_json` (JSON, provider response)
  - `created_at` (DATETIME)

### 10.3 Proposed Internal LogisticsHQ Endpoints
To serve the frontend while maintaining clean REST semantics and tenant isolation:
1. `GET /api/v1/carriers/{carrier}/jit/events`
   - Queries JIT events for a given carrier (resolving tenant credentials automatically).
   - Parameters: `vesselImoNumber`, `unLocationCode`, `carrierExportVoyageNumber`, `carrierServiceCode`, `operationsEventTypeCode`, `eventClassifierCode`, `limit`, `cursor`.
2. `GET /api/v1/carriers/{carrier}/jit/last/{unLocationCode}`
   - Queries the latest operational events for a specific port.
   - Parameters: `limit`, `cursor`.
3. `POST /api/v1/carriers/{carrier}/jit/timestamps`
   - Submits a new operational timestamp to MSC.
   - Requires explicit payload validation, duplicate hash check, and audit persistence.
4. `GET /api/v1/carrier-integrations/{id}/jit/events` & `POST /api/v1/carrier-integrations/{id}/jit/timestamps`
   - Equivalent routes parameterized by explicit integration ID for settings/diagnostic use.

### 10.4 Security & Tenant Isolation Rules
* **Cognito Authentication:** All routes must pass through `middleware.AuthMiddleware`. Unauthenticated requests receive HTTP 401.
* **Tenant Isolation:** `userCtx.OrgID` extracted from JWT must be enforced on every repository query and credential lookup. Users can never view or submit JIT events using another tenant's credentials.
* **RBAC Enforcement:**
  - `carriers:read` or `schedules:read` required for GET operations.
  - `carriers:write` or `operations:execute` required for POST timestamp submissions.
* **Zero Credential Leakage:** No subscription keys in URLs, response bodies, or client-side bundles.

---

## 11. Frontend Integration Recommendations

The frontend should incorporate JIT capabilities into the existing carrier schedule interface:

```
  LogisticsHQ Navigation: Schedules & Port Operations
  ┌────────────────────────────────────────────────────────────────────────┐
  │ [Point-to-Point Routes] [Vessel Schedules] [Port Schedules]            │
  │ [Operational Schedules (OVS)] ──► [Just-in-Time (JIT) Events]          │
  └────────────────────────────────────────────────────────────────────────┘
```

### 11.1 Proposed Screens & Components

#### Screen 1: JIT Events Explorer (`/dashboard/carriers/msc/jit/events`)
* **Purpose:** Search and inspect real-time port call events across vessels and ports.
* **Filters:** Vessel IMO / Name, Port UN/LOCODE, Export Voyage Number, Service Code, Event Classifier (`PLN`, `ACT`, `EST`, `REQ`), Operation Type (`ARRI`, `DEPA`, `STRT`, `CMPL`).
* **Table Columns:** Event Date/Time, Classifier, Operation, Port, Vessel Name / IMO, Voyage, Facility (`BRTH`, `PBND`), Publisher, Status.
* **States:** Skeleton loading table, empty results with filter reset button, error alert banner with correlation ID.

#### Screen 2: Latest Port Events (`/dashboard/carriers/msc/jit/last`)
* **Purpose:** Port-centric view showing the latest operational activities at a given port.
* **Filters:** Port UN/LOCODE picker (with autocomplete for major ports like BEANR, NLRTM, SGSIN), limit selector.
* **Display:** Chronological event cards showing vessel arrivals, alongside status, cargo operations, and pilot timestamps.

#### Screen 3: Event Details Drawer (`<JitEventDetailDrawer />`)
* **Purpose:** Inspect deep nested telemetry for a selected event.
* **Sections:**
  - Transport Call Information (UUID, sequence, references).
  - Vessel & Position (Coordinates, distance to destination, drafts).
  - MSC Extensions (UC ID, previous/next port routing, move counts full/empty, terminal/berth, pilot on board).

#### Screen 4: Submit Operational Timestamp Modal (`<SubmitJitTimestampModal />`)
* **Purpose:** Authorized operational interface to submit a timestamp milestone to MSC.
* **Form Inputs:** Port UN/LOCODE, Vessel IMO, Voyage, Facility Type, Event Classifier, Operation Type, Event Date/Time, Remarks, `isFakeCall` toggle (defaults to false).
* **Guards:** Confirmation checkbox ("I confirm this operational timestamp is accurate"), duplicate submission button lock (`isSubmitting` state), and explicit success toast.

---

## 12. Testing Strategy

### 12.1 Testing Pyramid Breakdown

```
                    ┌─────────────────────────┐
                    │  Live MSC Verification  │  (Manual / Staging ONLY)
                    ├─────────────────────────┤
                    │   Playwright E2E Tests  │  (Mock Server: 9099)
                    ├─────────────────────────┤
                    │ Database / Service Int. │  (Local MySQL / Docker)
                    ├─────────────────────────┤
                    │ Unit Tests & Deserial.  │  (httptest, 100% Mocked)
                    └─────────────────────────┘
```

### 12.2 Test Scope Detail
1. **Mocked Backend Unit Tests (`backend/internal/carrier/`):**
   - Verification of `GetJitEvents` with valid response fixture.
   - Verification of `GetLatestJitEventsByPort` path parameter encoding.
   - Verification of `SubmitJitTimestamp` body serialization.
   - Deserialization of omitted-type int32 and double properties.
   - Deserialization of all `extensionsMsc` fields (including `piloteOnBoard` and `optionnalFields`).
   - Preservation of RFC 3339 timestamps and timezone offsets (`+00:00`, `+02:00`).
   - Verification that `CarrierHTTPClient` retries are disabled on POST.
   - Error handling: HTTP 400, 401, 403, 404, 429, 500, 503 mapping to `IntegrationError`.
2. **Internal Idempotency & Tenant Isolation Tests:**
   - Double-submission test: Rapid identical POST requests rejected with duplicate error.
   - Cross-tenant test: Org A cannot query or submit using Org B's integration.
3. **Mock Gateway E2E Tests (`scripts/mock_msc_server.js` + Playwright):**
   - Extend `mock_msc_server.js` with endpoints for `/events`, `/last/:unLocationCode`, and `/timestamps`.
   - Test Explorer search, filter changes, pagination, Details Drawer, and Submission Modal.
4. **Live MSC API Verification Rules:**
   - **Strict Constraint:** Automated test suites must NEVER execute live POST timestamp requests against MSC production.
   - Live testing must be restricted to read-only queries in UAT/Sandbox using verified MSC credentials.

---

## 13. Swagger Inconsistencies & Unresolved Questions

### 13.1 Contract Anomalies Found in Swagger
1. **HTTP 200 Returns `ProblemDetails` on POST:**
   `POST /timestamps` documents `200 OK` returning `ProblemDetails` (the RFC 7807 error model), with an example status value of `"80907629558709812602332232967755"`.
2. **Complete Absence of Documented Error Responses:**
   GET `/events`, GET `/last/{unLocationCode}`, and POST `/timestamps` document **zero** 4xx or 5xx responses. Only `/health` documents 503.
3. **Omitted `"type"` in JSON Schema Definitions:**
   Properties like `transportCallSequenceNumber`, `milesToDestinationPort`, `currentPage`, `eventsCount`, and `ucId` specify `format: int32` or `double` and regex patterns, but omit `"type": "integer"` / `"type": "number"`.
4. **ISO Timestamp in Longitude Field:**
   In `GET /events` 200 example, `vesselPosition.longitude` is populated with `"9645-03-01T12:00:00.0000000+00:00"`.
5. **Spelling Quirks in MSC Extensions:**
   - `piloteOnBoard` in `ExtensionPilotOnBoard` (French spelling).
   - `optionnalFields` in `ExtensionsMsc` (double 'n').
   - `draftOnArrivalAfter` / `draftOnDepartureAfter` in `ExtensionVesselDraft` ("After" instead of maritime standard "Aft").
6. **No Enums Declared:**
   Standard codes (`operationsEventTypeCode`, `eventClassifierCode`, `publisherRole`, `facilityTypeCode`) are unconstrained strings in schema.

### 13.2 Unresolved Questions Requiring MSC Clarification

> [!IMPORTANT]
> **Questions for MSC Developer Support / API Portal Team:**
>
> 1. **Production Route Family:** Which route family is authoritative for production JIT integration: `/v{version}/Jit/...` or `/Jit/v{version}/...`? Furthermore, given the base URL `https://portal.api.msc.com/dpo/jit/v1`, does the path require repeating the version (e.g. `/dpo/jit/v1/Jit/v1/events`), or does the APIM gateway strip the prefix to serve `/dpo/jit/v1/events`?
> 2. **Version Parameter Value:** What exact string value should be passed for path parameter `{version}` (e.g. `"1"`, `"1.0"`, `"1.2.0"`, `"v1"`)?
> 3. **POST /timestamps Success Schema:** What is the actual HTTP status code and response payload returned upon a successful timestamp submission? Does it return HTTP `200 OK`, `201 Created`, or `204 No Content`? If a body is returned, what is its actual schema (not `ProblemDetails`)?
> 4. **Idempotency Support:** Does MSC support any client-supplied idempotency key (e.g. header `Idempotency-Key` or `X-Request-ID`) to prevent duplicate submissions during network retries?
> 5. **Mandatory Fields on Timestamp Write:** What is the minimum set of required fields for `POST /timestamps`?

---

## 14. Recommended Implementation Architecture

### 14.1 Capability & Adapter Extension
1. **Capability Constant:** Add `CapJustInTime Capability = "JUST_IN_TIME"` to [backend/internal/carrier/domain/enums.go](file:///Users/sachinwaghmare/go/src/freel-project/backend/internal/carrier/domain/enums.go).
2. **Interface Methods:** Extend `CarrierAdapter` in [backend/internal/carrier/adapters/adapter.go](file:///Users/sachinwaghmare/go/src/freel-project/backend/internal/carrier/adapters/adapter.go):
   ```go
   GetJitEvents(ctx context.Context, creds domain.DecryptedCredentials, env domain.Environment, req domain.JitEventsRequest) (*domain.JitEventsResult, error)
   GetLatestJitEventsByPort(ctx context.Context, creds domain.DecryptedCredentials, env domain.Environment, req domain.LatestJitEventsRequest) (*domain.JitEventsResult, error)
   SubmitJitTimestamp(ctx context.Context, creds domain.DecryptedCredentials, env domain.Environment, req domain.SubmitJitTimestampRequest) (*domain.SubmitJitTimestampResult, error)
   ```
3. **MscAdapter Methods:** Implement these methods in `msc.go`, leveraging `MSCSubscriptionKeyHeader: "Ocp-Apim-Subscription-Key"` and `MSCJitProductionBaseURL: "https://portal.api.msc.com/dpo/jit/v1"`.

### 14.2 HTTP Client Strategy
* **Read Client:** 20s timeout, max 2 retries on 429/502/503/504 with exponential backoff.
* **Write Client (`POST /timestamps`):** 30s timeout, **`DisableRetries: true`** (zero retries) to eliminate duplicate submission hazards.

---

## 15. Proposed Implementation Sequence (Tasks 2–6)

Following LogisticsHQ's proven carrier integration methodology:

| Task | Phase | Scope of Work | Deliverables |
| :--- | :--- | :--- | :--- |
| **Task 2** | Backend Domain & Adapter | Domain models, Go request/response structs, `MscAdapter` JIT methods, HTTP client configuration, comprehensive Go unit tests. | `domain/jit.go`, adapter methods in `msc.go`, `carrier_msc_jit_test.go`, Task 2 Report. |
| **Task 3** | Service & Internal APIs | `CarrierService` methods, short-term caching, audit logging, transport handlers in `handler.go`, internal routes in `routes.go`, RBAC & tenant isolation. | Handler methods, routes, service logic, service tests, Task 3 Report. |
| **Task 4** | Frontend Implementation | React screens: JIT Events Explorer, Latest Port Events, Event Details Drawer, Submit Operational Timestamp Modal, API client service. | `JitEventsPage.jsx`, `LatestPortEventsPage.jsx`, components, styles, Task 4 Report. |
| **Task 5** | Mock Server & E2E Validation | Node mock server extension (`scripts/mock_msc_server.js`), end-to-end integration tests, schema validation, Commercial/OVS regression testing. | Updated `mock_msc_server.js`, integration test suite, Task 5 Report. |
| **Task 6** | Playwright E2E Suite & Hardening | Automated browser tests: search, filters, pagination, drawer, write submission modal, responsive design, security validation. | `frontend/e2e/msc-jit/`, Playwright test reports, final documentation sign-off. |

---

## 16. Strict Execution & Audit Verification Sign-Off

I explicitly confirm:
1. **Audit Only:** This task was executed strictly as an architectural and API contract audit.
2. **No Source Modifications:** No Go backend code, database schemas, database migrations, frontend source code, or configuration files have been created or modified.
3. **No Network Modifications:** No live network requests (GET or POST) have been executed against MSC API endpoints.
4. **Execution Halted:** Work is stopped immediately at the completion of Task 1. Task 2 will not begin until this audit report is reviewed and approved.

***

**Report Prepared By:** Antigravity (Google DeepMind Agentic Pair Programmer)  
**Status:** COMPLETE & PENDING USER REVIEW

