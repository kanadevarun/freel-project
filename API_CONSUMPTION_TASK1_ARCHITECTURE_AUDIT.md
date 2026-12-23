# LogisticsHQ — API Consumption Module
# Task 1: Architecture, Telemetry & Swagger Audit Report

**Author:** Staff Carrier Integration & Systems Architect  
**Date:** November 4, 2026  
**Status:** Completed Architecture Audit (AUDIT ONLY — Zero Code/Schema Modifications)  
**Target Module:** API Consumption Administration (`SuperPortal` / Support Portal)  
**Primary Provider Under Audit:** Mediterranean Shipping Company (MSC) Reporting API v1.0  
**Swagger Source File:** `/Users/sachinwaghmare/Downloads/DPO-MSCReporting-API-V1.json` (`Pasted text(20261104-035915).txt`)  
**Base Server URL:** `https://portal.api.msc.com/dpo/ovconnectstatistics/v1`  

---

## 1. Executive Summary

This technical audit evaluates the feasibility, architecture, security, database requirements, and integration strategy for introducing a centralized **API Consumption** administration module into LogisticsHQ. 

### Context & Strategic Goals
1. **Internal Administrative Visibility:** LogisticsHQ connects to multiple maritime shipping lines (MSC, Maersk, Hapag-Lloyd, CMA CGM, ONE, Evergreen, COSCO) to execute Track & Trace, Commercial Schedules, Operational Schedules, Just-in-Time (JIT) port calls, Contract Rate lookups, Space Bookings, and Referential master data queries.
2. **Provider-Reported vs. Observed Telemetry:** MSC has made available its authoritative **Reporting API v1.0** (`https://portal.api.msc.com/dpo/ovconnectstatistics/v1`), which exposes transactional statistics (Total Calls, Success Count, Failed Requests, Error Percentages) per API name from the carrier's Azure API Management (APIM) gateway.
3. **Carrier-Independent Extensibility:** While MSC is the first carrier offering a self-service programmatic reporting endpoint, future carriers (Maersk, Hapag-Lloyd, CMA CGM) either do not offer a public reporting endpoint or require proprietary portal logins. Therefore, the architecture must support both **Provider-Reported Metrics** and **LogisticsHQ-Observed Telemetry** through a unified, vendor-neutral abstraction.
4. **Strict Scope Enforcement:** This task is strictly an **AUDIT ONLY**. No application code, frontend components, database schemas, environment variables, or carrier adapters have been created, modified, or deployed.

### Audit Findings Matrix
| Dimension | Existing System Capability | Status | Architecture Gap / Risk |
| :--- | :--- | :---: | :--- |
| **SuperPortal / Admin UI** | React 18, Vite, AppShell, SettingsLayout (`/dashboard/settings/*`), RBAC (`SUPER_ADMIN`, `ADMIN`) | **VERIFIED** | No dedicated API Consumption tab exists; need UI mount point in Settings or Sidebar. |
| **Carrier Adapter Engine** | Go interface `CarrierAdapter`, `AdapterRegistry`, `CarrierHTTPClient` with retries & correlation IDs | **VERIFIED** | Adapters lack consumption query methods; `CarrierAdapter` must be cleanly extended. |
| **Internal Telemetry Tracking** | `carrier_sync_jobs` (batch jobs), `carrier_integrations.failed_attempts` | **VERIFIED** | **MISSING**: No per-request HTTP counter, latency logger, or status tracker exists in Go backend. |
| **External Prometheus / StatsD** | None present in repository | **VERIFIED** | All metrics currently rely on application DB tables and structured logging. |
| **MSC Reporting Swagger Contract**| `GET /report` (date-range) & `GET /report/{Date}` (predefined periods) | **VERIFIED** | Multiple Swagger ambiguities: string-based numbers, string vs int enum for `{Date}`, date formatting. |
| **Sandbox vs Production** | Sandbox explicitly returns static mock data | **VERIFIED** | Sandbox validation tests will assert deterministic mocks; production uses live carrier APIM telemetry. |
| **Security & RBAC Boundary** | JWT auth, `RBACContext`, org isolation, AES-GCM credential encryption | **VERIFIED** | Consumption data contains sensitive client identifiers; must be restricted to `SUPER_ADMIN`/`ADMIN`. |

---

## 2. Existing SuperPortal & Frontend Architecture

The user prompt specifies: *"Understand the Existing Suppor portal in prompt super is our support portal only"*. In LogisticsHQ, the internal administration and support surface is integrated directly within the primary React application as the privileged administration layer (`/dashboard/settings/*`, role-guarded by `SUPER_ADMIN`, `ADMIN`, and `CARRIER_MANAGER`).

### 2.1. Framework, Tooling & Project Layout
- **Framework:** React 18 with Vite (`frontend/package.json`), React Router v6 (`react-router-dom`).
- **Icons & UI Kit:** Lucide React (`lucide-react`), standard CSS modules and modular stylesheet architecture (`.css` scoped companion files).
- **Project Structure:**
  - `frontend/src/layouts/AppShell/`: Core application shell containing [`Sidebar.jsx`](file:///Users/sachinwaghmare/go/src/freel-project/frontend/src/layouts/AppShell/Sidebar.jsx), top navbar, and route outlet.
  - `frontend/src/layouts/SettingsLayout/`: Dedicated internal administration sidebar and content layout in [`SettingsLayout.jsx`](file:///Users/sachinwaghmare/go/src/freel-project/frontend/src/layouts/SettingsLayout/SettingsLayout.jsx).
  - `frontend/src/pages/dashboard/Settings/`: Administration modules including [`CarrierIntegrationsPage.jsx`](file:///Users/sachinwaghmare/go/src/freel-project/frontend/src/pages/dashboard/Settings/CarrierIntegrationsPage.jsx), `UsersPage.jsx`, `RolesPage.jsx`, `AuditLogsPage.jsx`, and `CompanyProfilePage.jsx`.
  - `frontend/src/context/`: Authentication context [`AuthContext.jsx`](file:///Users/sachinwaghmare/go/src/freel-project/frontend/src/context/AuthContext.jsx) and permission engine [`RBACContext.jsx`](file:///Users/sachinwaghmare/go/src/freel-project/frontend/src/context/RBACContext.jsx).
  - `frontend/src/services/`: Centralized HTTP services built on Axios/Fetch abstraction [`api.js`](file:///Users/sachinwaghmare/go/src/freel-project/frontend/src/services/api.js).

### 2.2. Navigation, Routing & Permission Guards
- **Top-Level Navigation Groups** in [`Sidebar.jsx`](file:///Users/sachinwaghmare/go/src/freel-project/frontend/src/layouts/AppShell/Sidebar.jsx#L41-L90):
  1. `OPERATIONS`: Leads, RFQs, Shipments, Bookings, Tracking, Commercial Schedules, Operational Schedules, JIT Port Calls, MSC Referential.
  2. `COMMERCIAL`: Quotations, Rate Management, Contracts, MSC Contract Rates, Customers, Outreach.
  3. `DOCUMENTS`: Documents, Approvals, Notifications.
  4. `FINANCE`: Invoices, Debit Notes, Credit Notes, Reports.
  5. `ADMIN`: Settings (`/dashboard/settings`).
- **Settings Layout Navigation** in [`SettingsLayout.jsx`](file:///Users/sachinwaghmare/go/src/freel-project/frontend/src/layouts/SettingsLayout/SettingsLayout.jsx#L30-L148):
  - `SETTINGS`: Company Profile, Workspace Settings.
  - `TEAM & ACCESS`: Users & Team, Roles & Permissions.
  - `SECURITY`: Audit Logs.
  - `AUTOMATION`: Workflow Automations.
  - `AI & PERSONALIZATION`: AI Memory, AI Monitoring.
  - `INTEGRATIONS`: External Integrations, Carrier Integrations (`/dashboard/settings/carrier-integrations`), Email Settings.
  - `BILLING`: Subscription.

### 2.3. Existing Carrier Integrations UI
The existing carrier administration screen [`CarrierIntegrationsPage.jsx`](file:///Users/sachinwaghmare/go/src/freel-project/frontend/src/pages/dashboard/Settings/CarrierIntegrationsPage.jsx) manages tenant connections to shipping lines:
- Displays carrier integration cards (MSC, Maersk, Hapag-Lloyd, CMA CGM, etc.).
- Modal dialogs for `Connect Carrier`, `Edit Credentials`, `Test Connection`, `Disconnect`, `Sync History`, and `Health Details`.
- Consumes backend routes:
  - `GET /api/v1/carrier-providers` (Global supported provider catalog).
  - `GET /api/v1/carrier-integrations` (Tenant-configured carrier credentials).
  - `POST /api/v1/carrier-integrations/{id}/test` (Ping connection latency & capability test).
  - `GET /api/v1/carrier-integrations/{id}/health` (Operational health, consecutive failures, last error).

### 2.4. Recommended SuperPortal Mount Point
To preserve system design integrity without duplicating navigation or creating orphaned portals, the **API Consumption** feature should be integrated in one of two natural locations:
- **Option A (Recommended — Dedicated Admin View):** Under `ADMIN / SETTINGS` in [`SettingsLayout.jsx`](file:///Users/sachinwaghmare/go/src/freel-project/frontend/src/layouts/SettingsLayout/SettingsLayout.jsx#L112-L135), add a new item under `INTEGRATIONS`:
  - Route: `/dashboard/settings/carrier-consumption`
  - Label: **API Consumption** (Icon: `Activity` or `BarChart3`)
  - Title: **Carrier API Consumption & Quota Telemetry**
- **Option B (Carrier Operations View):** Under `OPERATIONS / Carrier Networks` in [`Sidebar.jsx`](file:///Users/sachinwaghmare/go/src/freel-project/frontend/src/layouts/AppShell/Sidebar.jsx#L43-L55), add a top-level route `/dashboard/carrier-consumption` with a carrier switcher bar mirroring Commercial Schedules, JIT, and Referential.
- **Architectural Decision:** **Option A** is superior because API Consumption is strictly an administrative, operational, and billing concern (restricted to Super Admins and Carrier Managers), rather than day-to-day freight forwarding execution.

---

## 3. Existing Carrier Integration Architecture

The Go backend implements a multi-carrier adapter pattern in [`backend/internal/carrier/`](file:///Users/sachinwaghmare/go/src/freel-project/backend/internal/carrier/):

```mermaid
flowchart TD
    Client[SuperPortal React UI] -->|Internal API /api/v1/carriers/...| Router[Chi HTTP Router]
    Router --> AuthMid[Auth & RBAC Middleware]
    AuthMid --> Handler[CarrierHandler]
    Handler --> Service[CarrierService / SyncEngine]
    Service --> Decrypt[AES-GCM Credential Decryption]
    Service --> Registry[AdapterRegistry]
    Registry --> Adapter{CarrierAdapter Interface}
    Adapter -->|ProviderCode: MSC| MSCAdapter[MscAdapter]
    Adapter -->|ProviderCode: MAERSK| MaerskAdapter[MaerskAdapter]
    Adapter -->|ProviderCode: HAPAG_LLOYD| HLAdapter[HapagLloydAdapter]
    Adapter -->|ProviderCode: CMA_CGM| CMUAdapter[CmaCgmAdapter]
    MSCAdapter --> HTTPClient[CarrierHTTPClient]
    HTTPClient -->|CorrelationID, Retries, Backoff| ExtMSC[External Carrier Gateway]
```

### 3.1. Canonical Adapter Interface
In [`backend/internal/carrier/adapters/adapter.go`](file:///Users/sachinwaghmare/go/src/freel-project/backend/internal/carrier/adapters/adapter.go#L11-L89), the `CarrierAdapter` interface defines operational carrier capabilities:
- Identification: `ProviderCode() string`, `SCAC() string`.
- Capabilities: `SupportedCapabilities() []domain.Capability`, `HasCapability(cap) bool`.
- Verification: `TestConnection(ctx, creds, env) (*TestConnectionResult, error)`.
- Operations:
  - Tracking: `GetTracking(...)`
  - Rates: `GetRates(...)`, `GetContractRates(...)`, `GetSpotRates(...)`
  - Bookings: `CreateBooking(...)`, `GetBooking(...)`, `AmendBooking(...)`, `CancelBooking(...)`
  - Documents: `GetDocuments(...)`
  - Schedules: `GetPointToPointRoutes(...)`, `GetVesselSchedules(...)`, `GetPortSchedules(...)`
  - Operational Schedules: `GetOperationalVesselSchedules(...)`
  - JIT Port Calls: `GetJitEvents(...)`, `SubmitJitTimestamp(...)`
  - Referential Master Data: `GetEquipmentActivityCodes(...)`, `GetVessels(...)`, `GetUNLocationCodes(...)`, `GetHarmonizedSystemCodes(...)`

### 3.2. Concrete Carrier Adapter Implementations
1. **MSC (`MscAdapter` in [`msc.go`](file:///Users/sachinwaghmare/go/src/freel-project/backend/internal/carrier/adapters/msc.go)):**
   - Implements full spectrum: Tracking (v2.2), Booking (v2.0), Commercial Schedules (v1.0), Operational Schedules (v3.0), JIT (v1.0), Contract Rates (v1.0), and Referential (v1.0).
   - Authentication: Header `Ocp-Apim-Subscription-Key` (or query param fallback `subscription-key`).
   - Base URLs: Individual endpoint constants on `https://portal.api.msc.com/dpo/...`.
2. **Maersk (`MaerskAdapter` in [`maersk.go`](file:///Users/sachinwaghmare/go/src/freel-project/backend/internal/carrier/adapters/maersk.go)):**
   - Implements Tracking, Rates, Contract Rates, Spot Rates, Booking, Documents.
   - Authentication: OAuth2 Bearer Token via [`token.TokenManager`](file:///Users/sachinwaghmare/go/src/freel-project/backend/internal/carrier/adapters/token/).
   - Base URL: `https://api.maersk.com`.
3. **Hapag-Lloyd (`HapagLloydAdapter` in [`hapag_lloyd.go`](file:///Users/sachinwaghmare/go/src/freel-project/backend/internal/carrier/adapters/hapag_lloyd.go)):**
   - Implements Tracking and ping tests.
   - Base URL: `https://api.hlag.com`.
4. **CMA CGM (`CmaCgmAdapter` in [`cma_cgm.go`](file:///Users/sachinwaghmare/go/src/freel-project/backend/internal/carrier/adapters/cma_cgm.go)):**
   - Implements standard DCSA Tracking and placeholder capability stubs.

### 3.3. HTTP Client, Redaction & Resilience
In [`backend/internal/carrier/adapters/httpclient/client.go`](file:///Users/sachinwaghmare/go/src/freel-project/backend/internal/carrier/adapters/httpclient/client.go):
- **Resilience:** Configurable retry loop (default 2 retries) with exponential backoff for HTTP 429 (Rate Limited), 502 (Bad Gateway), 503 (Unavailable), 504 (Timeout), and transient network errors.
- **Traceability:** Automatic `X-Correlation-ID` generation (`cr-` hex string).
- **User-Agent:** Standardized `LogisticsHQ-Carrier-Engine/2.0`.
- **Security:** Redacts request bodies and query parameters on failure; never logs raw subscription keys.

---

## 4. Existing Telemetry and Metrics Capabilities Audit

A comprehensive search of the Go backend and MySQL schemas was conducted to evaluate existing instrumentation for API consumption reporting.

### 4.1. Audit Findings: What Already Exists
1. **Batch Job History (`carrier_sync_jobs` — Migration 080):**
   - Records batch operations (`TRACKING`, `SCHEDULES`, `REFERENTIAL`).
   - Fields: `records_processed`, `records_created`, `records_updated`, `records_failed`, `status` (`SUCCESS`, `FAILED`), `started_at`, `completed_at`.
   - **Limitation:** Only logs periodic background sync jobs (e.g. hourly tracking sweeps). Does not capture on-demand live interactive user requests (e.g. real-time rate queries, manual vessel lookups, contract searches).
2. **Integration Error Counter (`carrier_integrations` — Migrations 028, 078):**
   - Fields: `failed_attempts` (consecutive failures), `last_success_at`, `last_failure_at`, `last_error`.
   - **Limitation:** Represents single point-in-time health counters; resets to 0 on success. Provides zero historical request volume or hourly distribution.
3. **Inbound Webhook Telemetry (`carrier_webhook_events` — Migration 080):**
   - Tracks received webhooks from carriers with deduplication fingerprint.
   - **Limitation:** Inbound push only; captures zero outbound API consumption.
4. **Application Audit Trail (`audit_logs` — Migration 019):**
   - Records high-level business entity mutations (e.g. `USER`, `LOGIN`, `UPDATE_CARRIER_CREDENTIALS`).
   - **Limitation:** Intentionally excludes high-volume HTTP requests to prevent database bloat.
5. **Structured Error Logging (`log.Printf` with correlation IDs):**
   - Writes request duration and error details to stdout.
   - **Limitation:** Transient, non-queryable from the database, and purged upon container restart.

### 4.2. Audit Findings: What is Missing
- **No Per-Request HTTP Counter:** Neither in-memory counters nor persistent tables log outbound carrier API calls.
- **No Endpoint Breakdown:** No mechanism tracks how many calls went to Track & Trace vs. Commercial Schedules vs. Referential vs. Contract Rates.
- **No HTTP Status Code Distribution:** Successful (200, 201) and client/server errors (400, 401, 403, 404, 429, 500, 502) are not tabulated.
- **No Latency Distribution:** Request latencies are not bucketed or recorded over time.
- **No Prometheus / OpenTelemetry Exporters:** No metrics scraping endpoint exists on the server.

### 4.3. Critical Conclusion on Telemetry
> [!IMPORTANT]
> **We CANNOT calculate historical or real-time carrier API consumption from existing LogisticsHQ telemetry alone.**  
> - For **MSC**, the **MSC Reporting API** provides authoritative, server-side consumption statistics directly from MSC's APIM gateway.
> - For **other carriers (Maersk, Hapag-Lloyd, CMA CGM)** who lack public reporting APIs, LogisticsHQ will require future lightweight outbound HTTP request instrumentation in `CarrierHTTPClient` to capture observed metrics.

---

## 5. MSC Reporting API Specification Analysis

Inspection of the OpenAPI 3.0.1 specification (`DPO-MSCReporting-API-V1.json`) yielded the following technical profile:

### 5.1. General Metadata
- **Title:** MSC Reporting
- **Description:** *"Get a summary of the MSC APIs consumption during a specific time range"*
- **Version:** `1.0`
- **Server URL:** `https://portal.api.msc.com/dpo/ovconnectstatistics/v1`
- **Security:**
  - Header: `Ocp-Apim-Subscription-Key` (Primary)
  - Query parameter: `subscription-key` (Secondary)

### 5.2. Operations Catalog
The Swagger exposes exactly two GET operations:

```mermaid
classDiagram
    class MSCReportingAPI {
        +GET /report(StartDate, EndDate) ReportSearchByResponse
        +GET /report/{Date}(Date: PredefinedEnum) ReportSearchByResponse
    }
    class ReportSearchByResponse {
        +TransactionsStatisticsResult[] data
    }
    class TransactionsStatisticsResult {
        +string ApiName
        +string ClientId
        +string Caller
        +string TotalCount
        +string SuccessCount
        +string PercentageOfSuccess
        +string FailedRequestsCount
        +string PercentageOfError
    }
    class ErrorResponse {
        +string httpMethod
        +string requestUri
        +SubError[] errors
        +int statusCode
        +string statusCodeText
        +string errorDateTime
    }
    MSCReportingAPI --> ReportSearchByResponse
    MSCReportingAPI --> ErrorResponse
    ReportSearchByResponse --> TransactionsStatisticsResult
```

#### Operation 1: `GET /report` (Custom Date-Time Range)
- **Summary:** Get report available for all API transactions by DateTime Range.
- **OperationId:** `GET-report`
- **Parameters:**
  - `StartDate` (query, string, format: date-time, optional): Beginning of the evaluation interval (e.g. `2021-04-07`).
  - `EndDate` (query, string, format: date-time, optional): End of the evaluation interval (e.g. `2021-04-20`).
- **Response:** HTTP 200 `ReportSearchByResponse`.

#### Operation 2: `GET /report/{Date}` (Predefined Reporting Periods)
- **Summary:** Get report available for all API transactions by a Predefined date.
- **OperationId:** `GET-report-Date`
- **Parameters:**
  - `Date` (path, string, required): Predefined period selector.
- **Predefined Periods in Schema (`DatePredefinedValue`):**
  1. `1` = `Today` (start of day to end of day of current call)
  2. `2` = `Yesterday` (start of day to end of day of previous day)
  3. `3` = `CurrentWeek` (start of current week to end of current week)
  4. `4` = `LastWeek` (start of previous week to end of previous week)
  5. `5` = `CurrentMonth` (start of current month to end of current month)
  6. `6` = `LastMonth` (start of previous month to end of previous month)
- **Response:** HTTP 200 `ReportSearchByResponse`.

### 5.3. Payload Structures
#### Successful Response (`ReportSearchByResponse`)
```json
{
  "data": [
    {
      "ApiName": "TrackAndTrace",
      "ClientId": "911dca70-5235-4696-88ea-20229686fb4d",
      "Caller": "MSC-Postman_NATIVE",
      "TotalCount": "79",
      "SuccessCount": "79",
      "PercentageOfSuccess": "100",
      "FailedRequestsCount": "0",
      "PercentageOfError": "0"
    },
    {
      "ApiName": "MSCRoutingSailings",
      "ClientId": "911dca70-5235-4696-88ea-20229686fb4d",
      "Caller": "MSC-Postman_NATIVE",
      "TotalCount": "33",
      "SuccessCount": "0",
      "PercentageOfSuccess": "0",
      "FailedRequestsCount": "33",
      "PercentageOfError": "100"
    }
  ]
}
```

#### Error Response (`error`)
```json
{
  "httpMethod": "GET",
  "requestUri": "/report/Today",
  "errors": [
    {
      "reason": "INVALID_DATE_FORMAT",
      "message": "The provided date range is invalid."
    }
  ],
  "statusCode": 400,
  "statusCodeText": "Bad Request",
  "errorDateTime": "2026-11-04T10:15:00Z"
}
```

---

## 6. Swagger Ambiguities and Implementation Risks

A rigorous audit of the Swagger specification revealed several critical contract ambiguities that must be accounted for during backend provider design:

### 6.1. Path Parameter Inconsistency: Integer vs. String vs. Date
- **Contradiction:**
  - The path parameter `Date` is typed `type: string`.
  - The component `DatePredefinedValue` specifies `type: integer, format: int32` with enum `[1, 2, 3, 4, 5, 6]`.
  - The component `x-enumNames` defines `["Today", "Yesterday", "CurrentWeek", "LastWeek", "CurrentMonth", "LastMonth"]`.
  - The parameter description includes `Example: 2021-04-20` (a calendar date!).
- **Impact:** Does the MSC APIM gateway expect the integer string (`GET /report/1`), the enum name (`GET /report/Today`), or an actual calendar date (`GET /report/2021-04-20`)?
- **Remediation Strategy:** The Go provider should support both numeric string (`"1"`) and enum alias (`"Today"`). If `{Date}` is a calendar date, the provider can fall back to `GET /report?StartDate=...&EndDate=...`.

### 6.2. Query Parameter Date Format Inconsistency
- **Contradiction:**
  - Schema specifies `type: string, format: date-time` (RFC 3339, e.g. `2021-04-07T00:00:00Z`).
  - Parameter description specifies `Example: 2021-04-07` (plain `YYYY-MM-DD`).
- **Impact:** Passing an RFC 3339 timestamp with timezone offsets may cause an APIM validation failure (HTTP 400).
- **Remediation Strategy:** Provide dual formatting: format as `YYYY-MM-DD` by default (matching the example), with configurable RFC 3339 formatting fallback.

### 6.3. String-Based Numeric Fields & Division by Zero
- **Contradiction:**
  - `TotalCount`, `SuccessCount`, `PercentageOfSuccess`, `FailedRequestsCount`, and `PercentageOfError` are defined as JSON strings (`"79"`, `"100"`), not numbers!
- **Impact:** Direct JSON deserialization into Go integer or float fields will trigger unmarshaling errors.
- **Remediation Strategy:** The Go backend model must unmarshal them as strings and safely parse via `strconv.ParseInt` and `strconv.ParseFloat`. If `TotalCount == 0`, percentage defaults to `0.0`.

### 6.4. Sandbox vs. Production Telemetry Distinction
- **Documentation Notice:**
  > *"In the sandbox MSC API Reporting, you can see the exact data structure and data elements as the API offers in production, however in a predefined set of production-like mock data"*
- **Impact:** In MSC's sandbox, calls made by LogisticsHQ (e.g. testing Tracking or Contract Rates) will NOT appear in the sandbox report. The sandbox always returns static mock data.
- **Remediation Strategy:** Explicitly document in the UI that Sandbox mode displays MSC-simulated reference figures, whereas Production mode reflects actual consumed quotas.

---

## 7. Proposed Carrier-Independent Architecture

To avoid coupling the SuperPortal to MSC-specific JSON structures, a normalized consumption abstraction is proposed:

```mermaid
classDiagram
    class CarrierConsumptionProvider {
        <<interface>>
        +ProviderCode() string
        +GetConsumptionReport(ctx, creds, env, filter) (*NormalizedConsumptionReport, error)
        +SupportsProviderReporting() bool
    }
    class NormalizedConsumptionReport {
        +string CarrierCode
        +string CarrierName
        +string ReportingSource
        +TimeRange Period
        +int64 TotalRequests
        +int64 SuccessfulRequests
        +int64 FailedRequests
        +float64 SuccessPercentage
        +float64 ErrorPercentage
        +APIEndpointMetric[] Endpoints
        +time.Time LastUpdated
    }
    class APIEndpointMetric {
        +string APIName
        +string ClientID
        +string Caller
        +int64 TotalCount
        +int64 SuccessCount
        +int64 FailedCount
        +float64 SuccessPercentage
        +float64 ErrorPercentage
    }
    CarrierConsumptionProvider <|.. MSCConsumptionProvider : implements
    CarrierConsumptionProvider <|.. InternalTelemetryConsumptionProvider : implements
    MSCConsumptionProvider --> NormalizedConsumptionReport : produces
    InternalTelemetryConsumptionProvider --> NormalizedConsumptionReport : produces
```

### 7.1. Consumption Provider Interface
```go
// CarrierConsumptionProvider abstracts carrier reporting and local telemetry.
type CarrierConsumptionProvider interface {
    ProviderCode() string
    GetConsumptionReport(ctx context.Context, creds domain.DecryptedCredentials, env domain.Environment, filter ConsumptionFilter) (*NormalizedConsumptionReport, error)
    SupportsProviderReporting() bool
}
```

### 7.2. Normalized Domain Models
```go
type ConsumptionPeriod string
const (
    PeriodToday        ConsumptionPeriod = "TODAY"
    PeriodYesterday    ConsumptionPeriod = "YESTERDAY"
    PeriodCurrentWeek  ConsumptionPeriod = "CURRENT_WEEK"
    PeriodLastWeek     ConsumptionPeriod = "LAST_WEEK"
    PeriodCurrentMonth ConsumptionPeriod = "CURRENT_MONTH"
    PeriodLastMonth    ConsumptionPeriod = "LAST_MONTH"
    PeriodCustom       ConsumptionPeriod = "CUSTOM"
)

type ReportingSource string
const (
    SourceProviderReported ReportingSource = "PROVIDER_REPORTED" // e.g. MSC APIM
    SourceObservedInternal ReportingSource = "OBSERVED_INTERNAL" // e.g. LogisticsHQ middleware
)

type NormalizedConsumptionReport struct {
    CarrierCode        string              `json:"carrier_code"`
    CarrierName        string              `json:"carrier_name"`
    ReportingSource    ReportingSource     `json:"reporting_source"`
    Period             ConsumptionPeriod   `json:"period"`
    StartDate          *time.Time          `json:"start_date,omitempty"`
    EndDate            *time.Time          `json:"end_date,omitempty"`
    TotalRequests      int64               `json:"total_requests"`
    SuccessfulRequests int64               `json:"successful_requests"`
    FailedRequests     int64               `json:"failed_requests"`
    SuccessPercentage  float64             `json:"success_percentage"`
    ErrorPercentage    float64             `json:"error_percentage"`
    Endpoints          []APIEndpointMetric `json:"endpoints"`
    LastUpdated        time.Time           `json:"last_updated"`
}

type APIEndpointMetric struct {
    APIName           string  `json:"api_name"`
    ClientID          string  `json:"client_id,omitempty"`
    Caller            string  `json:"caller,omitempty"`
    TotalCount        int64   `json:"total_count"`
    SuccessCount      int64   `json:"success_count"`
    FailedCount       int64   `json:"failed_count"`
    SuccessPercentage float64 `json:"success_percentage"`
    ErrorPercentage   float64 `json:"error_percentage"`
}
```

### 7.3. Carrier Capability Landscape
| Carrier | Provider Reporting API | Supported Methods | LogisticsHQ Strategy |
| :--- | :---: | :---: | :--- |
| **MSC** | **YES** (`/dpo/ovconnectstatistics/v1`) | `GET /report`, `GET /report/{Date}` | Query MSC Reporting API (`SourceProviderReported`) |
| **Maersk** | **NO** (Developer portal UI only) | N/A | Track via LogisticsHQ client telemetry (`SourceObservedInternal`) |
| **Hapag-Lloyd** | **NO** (Developer portal UI only) | N/A | Track via LogisticsHQ client telemetry (`SourceObservedInternal`) |
| **CMA CGM** | **NO** (Developer portal UI only) | N/A | Track via LogisticsHQ client telemetry (`SourceObservedInternal`) |
| **ONE / Evergreen**| **NO** | N/A | Track via LogisticsHQ client telemetry (`SourceObservedInternal`) |

---

## 8. Database and Backend Architecture Audit

### 8.1. Database Inventory & Evaluation
- **Existing Tables:**
  - `carrier_providers` (Registry): Stores capabilities (`TRACKING`, `RATES`, `CONTRACT_RATES`, etc.). A new capability `REPORTING` can be added without table redesign.
  - `carrier_integrations` (Tenant Credentials): Stores encrypted credentials. MSC uses the existing `Ocp-Apim-Subscription-Key`.
  - `carrier_sync_jobs`: Stores batch sync runs. Not suitable for on-demand consumption reports.
- **Is a New Database Table Required?**
  - **For Provider-Reported Metrics (MSC):** **NO persistent table is required.**  
    MSC consumption reports represent dynamic summaries calculated on MSC servers. Storing raw historical records in MySQL would duplicate carrier APIM state and create synchronization drift.
  - **Recommendation:** Implement an **in-memory TTL cache** (5 to 15 minutes TTL) in Go (similar to `referential_cache.go` and `schedule_cache.go`). This eliminates redundant carrier calls while providing instantaneous UI responses.
  - **For Future Internal Telemetry:** A lightweight aggregation table (`carrier_api_consumption_hourly`) will be introduced in future phases when instrumenting non-MSC carriers.

### 8.2. Backend Endpoints Strategy
In [`backend/internal/server/routes.go`](file:///Users/sachinwaghmare/go/src/freel-project/backend/internal/server/routes.go), register administrative routes under the authenticated `/api/v1/carriers` group:
1. `GET /api/v1/carriers/{carrier}/consumption`
   - Query params: `period` (`TODAY`, `YESTERDAY`, `CURRENT_WEEK`, `LAST_WEEK`, `CURRENT_MONTH`, `LAST_MONTH`, `CUSTOM`), `startDate`, `endDate`.
   - Returns normalized `NormalizedConsumptionReport`.
2. `GET /api/v1/carriers/consumption/overview`
   - Returns cross-carrier aggregated metrics for SuperPortal overview cards.

---

## 9. Security, Authorization and RBAC Audit

### 9.1. Role-Based Access Control (RBAC)
- **Target Audience:** Internal SuperPortal administrators, executive management, and carrier integration managers.
- **Authorized Roles:** `SUPER_ADMIN`, `ADMIN`, `CARRIER_MANAGER`, `OWNER`.
- **Prohibited Roles:** Freight Forwarder customer personas (`SHIPPER`, `CONSIGNEE`, `CUSTOMER`, `VENDOR`, `SALES`) must receive HTTP 403 Forbidden.
- **Permission Key:** Enforce `SETTINGS:READ` or a specialized permission `CARRIER_METRICS:READ`.

### 9.2. Sensitive Information Governance
1. **Zero Credential Exposure:**
   - MSC `Ocp-Apim-Subscription-Key` is stored encrypted at rest via AES-GCM (`encrypted_credentials`) in `carrier_integrations`.
   - Credentials are never exposed to the frontend or included in API responses.
2. **`ClientId` and `Caller` Data Privacy:**
   - MSC's response contains `"ClientId": "911dca70-..."` and `"Caller": "MSC-Postman_NATIVE"`.
   - In production, these fields disclose internal client applications, scripts, or integration identities.
   - **Protection:** Provide an admin-only masking or sanitization option for public views; only fully visible to `SUPER_ADMIN`.
3. **Tenant Boundary Enforcement:**
   - All backend handlers must extract `org_id` from JWT context (`middleware.GetUserContext(ctx)`).
   - A tenant cannot query consumption data belonging to another tenant's carrier subscription.

---

## 10. Recommended SuperPortal UI Structure

The UI experience will be built following the design system established in Task 4 (MSC Referential Explorer) and Task 5 (E2E & Security).

```mermaid
flowchart TD
    A[SuperPortal Settings Navigation] --> B[API Consumption Tab]
    B --> C[Top Filter Bar: Carrier Switcher + Date Range Selector]
    C --> D[KPI Metrics Row: Total, Success %, Error %, Success vs Error Count]
    D --> E[API Breakdown Table: ApiName, Total, Success, Failed, Rates]
    E --> F[Detail Drawer: ClientID, Caller, Health, Retry Guidelines]
```

### 10.1. Layout & Components Breakdown
1. **Carrier Switcher Bar:**
   - Tabs: `All Carriers`, `MSC (Live APIM)`, `Maersk (Observed)`, `Hapag-Lloyd (Observed)`, `CMA CGM (Observed)`.
2. **Predefined & Custom Filter Bar:**
   - Period Pills: `Today`, `Yesterday`, `Current Week`, `Last Week`, `Current Month`, `Last Month`.
   - Date Picker: `Custom Range` (`StartDate` to `EndDate`).
   - Refresh Button with "Last updated: X minutes ago".
3. **Overview KPI Metric Cards:**
   - **Total API Volume:** Total requests processed across all endpoints.
   - **Successful Requests:** Success count with green status indicator.
   - **Failed Requests:** Error count with amber/red status indicator.
   - **Success Rate (%):** Overall percentage (e.g. `98.4%`).
   - **Reporting Source Badge:** `MSC APIM Gateway (Authoritative)` vs. `LogisticsHQ Observed`.
4. **Detailed Endpoint Breakdown Table:**
   - Columns: `API Endpoint Name`, `Carrier`, `Total Calls`, `Success`, `Failed`, `Success Rate`, `Error Rate`, `Actions (Inspect)`.
   - Recognized MSC Endpoints: `TrackAndTrace`, `MSCRoutingSailings`, `Booking`, `CommercialSchedule`, `VesselSchedule`, `JIT`, `ContractRates`, `Referential`.
5. **Inspect Detail Drawer:**
   - Slide-out drawer displaying `ClientId`, `Caller`, raw API response metadata, quota consumption percentage, and troubleshooting tips.

---

## 11. Gaps and Implementation Risks

| # | Risk / Gap | Severity | Description | Mitigation Strategy |
| :-: | :--- | :---: | :--- | :--- |
| **G1** | **Path Parameter Ambiguity** | **HIGH** | MSC `{Date}` may expect `"1"` vs `"Today"` vs `"2021-04-20"`. | Support both numeric string and enum name in adapter; add integration test verification. |
| **G2** | **String-Serialized Numbers** | **MEDIUM** | JSON contains `"TotalCount": "79"` instead of integers. | Implement custom unmarshaler or helper parsing in Go provider. |
| **G3** | **Sandbox Static Mock Data** | **MEDIUM** | Sandbox does not reflect real requests made by LogisticsHQ. | Clearly label UI with a "Sandbox Simulation" banner; test with deterministic mock fixtures. |
| **G4** | **Lack of Internal Telemetry** | **HIGH** | Non-MSC carriers have no reporting data until local logging is built. | Clearly distinguish `SourceProviderReported` (MSC) from `SourceObservedInternal` (future). |
| **G5** | **Timezone Discrepancy** | **LOW** | "Today" boundaries depend on carrier APIM server timezone (CET/UTC). | Display timezone indicator (UTC / Carrier APIM) in UI. |

---

## 12. Recommended Implementation Sequence (Tasks 2–6)

Following LogisticsHQ's rigorous engineering lifecycle, the feature will progress across five sequential phases:

```mermaid
flowchart LR
    T1[Task 1: Architecture Audit] --> T2[Task 2: Go Backend Provider]
    T2 --> T3[Task 3: Internal APIs & Caching]
    T3 --> T4[Task 4: React UI Implementation]
    T4 --> T5[Task 5: Integration & E2E Testing]
    T5 --> T6[Task 6: Playwright UI Verification]
```

1. **Task 2 — MSC Reporting: Go Backend Provider Implementation:**
   - Define normalized domain models (`NormalizedConsumptionReport`, `APIEndpointMetric`).
   - Implement `GetConsumptionReport(ctx, creds, env, filter)` in `MscAdapter`.
   - Resilient parsing for string-based numeric fields and parameter formatting.
   - Comprehensive unit tests with mocked carrier HTTP responses.
2. **Task 3 — Internal APIs, Caching & Security Integration:**
   - Implement in-memory TTL caching layer for reporting results.
   - Add Chi route handlers under `/api/v1/carriers/{carrier}/consumption`.
   - Enforce RBAC permission checks (`SUPER_ADMIN`, `ADMIN`).
   - Add audit logging for administrative report queries.
3. **Task 4 — React SuperPortal Frontend Implementation:**
   - Create `CarrierConsumptionPage.jsx` and `ConsumptionKPIHeader.jsx`.
   - Add navigation item under `SettingsLayout.jsx`.
   - Implement carrier switcher, predefined period filter, and endpoint table.
   - Implement slide-out detail drawer and error/empty state banners.
4. **Task 5 — End-to-End, Security & Regression Testing:**
   - Backend integration tests verifying date calculations, RBAC blocking, and sanitization.
   - Regression testing across pre-existing carrier modules (Schedules, Rates, JIT, Referential).
   - Zero-secret leakage verification.
5. **Task 6 — Playwright Browser Automation & UI Verification:**
   - Real browser automation tests covering navigation, date filters, endpoint table, and drawer.
   - Multi-viewport responsive tests (Desktop, Tablet, Mobile).
   - Deterministic route interception guaranteeing 0 live calls to `portal.api.msc.com`.
   - Screenshot catalog capture.

---

## 13. Audit Sign-Off & Verification Status

- **Code Modifications:** None (0 lines modified).
- **Database Migrations:** None (0 migrations executed).
- **Production Safety:** 100% verified. No existing carrier or customer functionality impacted.
- **Architectural Readiness:** Ready to proceed with Task 2 upon user approval.

---
*Report compiled and certified by Antigravity Autonomous Systems Architect.*

