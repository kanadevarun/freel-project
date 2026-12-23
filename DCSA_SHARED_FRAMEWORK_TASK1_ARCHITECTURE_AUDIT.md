# DCSA SHARED FRAMEWORK — TASK 1: ARCHITECTURE AUDIT & ONE ALIGNMENT

**Document Status:** Final Architecture Audit Deliverable  
**Task:** Task 1 — Architecture Audit & ONE Alignment  
**Standard Version:** DCSA Track & Trace API v2.2 (OpenAPI 3.0.1)  
**Target Carrier:** Ocean Network Express (ONE, SCAC: ONEY)  
**Baseline Carrier:** Mediterranean Shipping Company (MSC, SCAC: MSCU)  
**Repository Platform:** LogisticsHQ Carrier Platform (`backend/internal/carrier`)  
**Audit Executed:** November 2026  
**Auditor:** LogisticsHQ Core Architecture & Engineering Team  
**Scope:** Strictly Audit and Alignment Proposal. Zero source-code, database schema, migration, or frontend modifications were made.

---

## 1. Executive Summary

### 1.1 Objective & Context
LogisticsHQ currently operates integrations with multiple global container shipping lines, including Maersk (`MAEU`), MSC (`MSCU`), and Hapag-Lloyd (`HLCU`). In particular, multiple MSC integrations are active across Track & Trace v2.2, Booking v2.0, Commercial Schedules v1.0.3, Operational Schedules v1.0, Just-in-Time (JIT) Port Call Optimization v1.0.1/v1.2, Contract Rates, Referential Master Data, and API Consumption Reporting.

We are now preparing to integrate **Ocean Network Express (ONE)**'s DCSA Track & Trace API v2.2. The primary objective of this audit is to inspect the actual repository codebase, examine the uploaded ONE OpenAPI specification (`ONE Specification for DCSA Track & Trace API v2.2`, specification version `3.2`), evaluate whether LogisticsHQ's existing carrier integration architecture already provides a reusable DCSA-compliant framework, and establish a concrete alignment proposal for ONE.

### 1.2 Core Architectural Findings
1. **A Reusable Carrier Integration Framework Already Exists:**
   LogisticsHQ does **not** need to design or introduce a new integration framework. The existing architecture located in [`backend/internal/carrier`](file:///Users/sachinwaghmare/go/src/freel-project/backend/internal/carrier) already features a mature, production-grade carrier framework comprising the [`CarrierAdapter`](file:///Users/sachinwaghmare/go/src/freel-project/backend/internal/carrier/adapters/adapter.go#L9-L95) canonical interface, the [`BaseAdapter`](file:///Users/sachinwaghmare/go/src/freel-project/backend/internal/carrier/adapters/base.go#L10-L214) default implementation, the [`AdapterRegistry`](file:///Users/sachinwaghmare/go/src/freel-project/backend/internal/carrier/adapters/registry.go#L11-L138) thread-safe singleton, the [`CarrierHTTPClient`](file:///Users/sachinwaghmare/go/src/freel-project/backend/internal/carrier/adapters/httpclient/client.go#L27-L257) with exponential backoff and trace correlation, and the [`TokenManager`](file:///Users/sachinwaghmare/go/src/freel-project/backend/internal/carrier/adapters/token/manager.go#L23-L189) OAuth2 cache.
2. **A Common DCSA Track & Trace Abstraction Layer Already Exists:**
   The domain models in [`backend/internal/carrier/domain/dcsa.go`](file:///Users/sachinwaghmare/go/src/freel-project/backend/internal/carrier/domain/dcsa.go) and the normalizer in [`backend/internal/carrier/adapters/normalizer.go`](file:///Users/sachinwaghmare/go/src/freel-project/backend/internal/carrier/adapters/normalizer.go) are **100% compliant with the official DCSA Track & Trace v2.2 specification**. They are already shared seamlessly between MSC, Maersk, and Hapag-Lloyd. ONE uses the exact same DCSA v2.2 transport and equipment event structures and can reuse the shared models and normalization pipeline directly.
3. **ONE Integration Footprint is Highly Localized:**
   Because the shared domain models, synchronization engine, idempotent milestone persistence, and UI are completely carrier-agnostic, ONE requires **no new tables, no schema migrations, no new routing interfaces, and no frontend tracking rewrites**. The integration only requires activating the existing stub in [`backend/internal/carrier/adapters/one.go`](file:///Users/sachinwaghmare/go/src/freel-project/backend/internal/carrier/adapters/one.go) and enhancing the shared token manager to support ONE's specific authentication dialect.
4. **Critical Authentication & Format Gaps Identified:**
   The audit revealed four concrete technical nuances in ONE's OpenAPI specification that must be addressed:
   - **Authentication Protocol Mismatch:** ONE requires an OAuth2 token endpoint (`POST /v1/oauth/accesstoken?grant_type=client_credentials`) authenticated via **HTTP Basic Auth** (`Authorization: Basic base64(client_id:client_secret)`) and an **`apikey` header**. The existing [`TokenManager`](file:///Users/sachinwaghmare/go/src/freel-project/backend/internal/carrier/adapters/token/manager.go) sends client credentials in the form body without Basic Auth or API Key headers.
   - **Token Expiry Serialization Gap:** ONE returns `"expires_in": "3599"` as a **JSON string** rather than an integer. Deserializing this directly into Go's `int64` fails unless handled flexibly.
   - **Tracking Request Headers:** ONE requires **both** `Authorization: Bearer <token>` and `apikey: <api_key>` headers on tracking requests (`GET /v2/events`).
   - **Timestamp Formatting:** ONE's OpenAPI examples include minute-precision timestamps without seconds (`"2024-08-20 04:00"`). The existing [`ParseDCSATime`](file:///Users/sachinwaghmare/go/src/freel-project/backend/internal/carrier/domain/dcsa.go#L318-L336) utility lacks the `"2006-01-02 15:04"` layout and must be extended to prevent silent event drop.
5. **Existing Repository Test Suite Defect:**
   An empty 0-byte test file [`backend/internal/carrier/carrier_msc_consumption_e2e_test.go`](file:///Users/sachinwaghmare/go/src/freel-project/backend/internal/carrier/carrier_msc_consumption_e2e_test.go) currently causes `go test ./backend/internal/carrier/...` to fail with `expected 'package', found 'EOF'`. This is documented in Section 8 as a critical pre-existing test defect.

---

## 2. Existing Carrier Architecture Inventory

Every major component of the existing carrier integration architecture has been verified against the actual repository files. The table below lists each component, its exact file path, and its operational responsibilities.

| Component | Exact Repository File Path | Architectural Responsibilities |
|---|---|---|
| **`CarrierAdapter` Interface** | [`backend/internal/carrier/adapters/adapter.go`](file:///Users/sachinwaghmare/go/src/freel-project/backend/internal/carrier/adapters/adapter.go#L9-L95) | Defines the canonical operational interface (24 methods) implemented by all carrier adapters. Modules communicate strictly through this interface without carrier-specific branching. |
| **`BaseAdapter` Scaffolding** | [`backend/internal/carrier/adapters/base.go`](file:///Users/sachinwaghmare/go/src/freel-project/backend/internal/carrier/adapters/base.go#L10-L214) | Base struct embedded by all concrete adapters. Provides default implementations returning `NewCapabilityNotImplementedError` for unsupported features, `HasCapability`, and `SupportsCapability`. |
| **`AdapterRegistry`** | [`backend/internal/carrier/adapters/registry.go`](file:///Users/sachinwaghmare/go/src/freel-project/backend/internal/carrier/adapters/registry.go#L11-L138) | Thread-safe singleton (`sync.RWMutex`) maintaining bidirectional lookup maps: `byCode` (e.g., `"ONE"`, `"MSC"`, `"MAERSK"`) and `bySCAC` (e.g., `"ONEY"`, `"MSCU"`, `"MAEU"`). Pre-registers all standard line adapters upon initialization. |
| **MSC Adapter** | [`backend/internal/carrier/adapters/msc.go`](file:///Users/sachinwaghmare/go/src/freel-project/backend/internal/carrier/adapters/msc.go#L1-L3538) | Production adapter (3,538 lines) implementing 8 capabilities: `CapTracking`, `CapBooking`, `CapCommercialSchedules`, `CapOperationalVesselSchedules`, `CapJustInTime`, `CapContractRates`, `CapReferential`, `CapReporting`. Handles Azure APIM authentication via `Ocp-Apim-Subscription-Key`. |
| **Maersk Adapter** | [`backend/internal/carrier/adapters/maersk.go`](file:///Users/sachinwaghmare/go/src/freel-project/backend/internal/carrier/adapters/maersk.go#L1-L910) | Implements DCSA Track & Trace v2, Spot Rates, Bookings, and Documents. Integrates with `TokenManager` for OAuth2 client credentials and provides automated 401 token refresh with a single retry. |
| **Hapag-Lloyd Adapter** | [`backend/internal/carrier/adapters/hapag_lloyd.go`](file:///Users/sachinwaghmare/go/src/freel-project/backend/internal/carrier/adapters/hapag_lloyd.go#L1-L176) | Implements DCSA Track & Trace v2 using IBM API Connect dual headers (`X-IBM-Client-Id` and `X-IBM-Client-Secret`). Maps events via `NormalizeDCSATrackingEvents`. |
| **ONE Adapter Stub** | [`backend/internal/carrier/adapters/one.go`](file:///Users/sachinwaghmare/go/src/freel-project/backend/internal/carrier/adapters/one.go#L1-L24) | Existing stub struct embedding `BaseAdapter`. Declares Code `"ONE"`, SCAC `"ONEY"`, and capabilities `[CapTracking, CapRates, CapBooking]`. Currently delegates all operational methods to `BaseAdapter` fallbacks. |
| **Other Carrier Stubs** | [`backend/internal/carrier/adapters/cma_cgm.go`](file:///Users/sachinwaghmare/go/src/freel-project/backend/internal/carrier/adapters/cma_cgm.go)<br>[`backend/internal/carrier/adapters/cosco.go`](file:///Users/sachinwaghmare/go/src/freel-project/backend/internal/carrier/adapters/cosco.go)<br>[`backend/internal/carrier/adapters/evergreen.go`](file:///Users/sachinwaghmare/go/src/freel-project/backend/internal/carrier/adapters/evergreen.go)<br>[`backend/internal/carrier/adapters/generic.go`](file:///Users/sachinwaghmare/go/src/freel-project/backend/internal/carrier/adapters/generic.go) | Stub implementations embedding `BaseAdapter` for CMA CGM (`CMDU`), COSCO (`COSU`), Evergreen (`EGLV`), and a generic EDI/API fallback. |
| **OAuth2 `TokenManager`** | [`backend/internal/carrier/adapters/token/manager.go`](file:///Users/sachinwaghmare/go/src/freel-project/backend/internal/carrier/adapters/token/manager.go#L16-L189) | Thread-safe in-memory token cache keyed by `ProviderCode:ClientID:Environment`. Automatically negotiates tokens, applies 60-second early expiry buffers, and supports `InvalidateIfMatches`. |
| **`CarrierHTTPClient`** | [`backend/internal/carrier/adapters/httpclient/client.go`](file:///Users/sachinwaghmare/go/src/freel-project/backend/internal/carrier/adapters/httpclient/client.go#L17-L257) | Resilient HTTP client wrapper. Executes requests with configurable timeouts (default 15-20s), automatic exponential backoff retry for 429, 502, 503, 504 status codes, automatic `X-Correlation-ID` generation, and `User-Agent: LogisticsHQ-Carrier-Engine/2.0`. |
| **DCSA Event Normalizer** | [`backend/internal/carrier/adapters/normalizer.go`](file:///Users/sachinwaghmare/go/src/freel-project/backend/internal/carrier/adapters/normalizer.go#L12-L186) | Converts raw `[]domain.DCSAEvent` slices into a canonical `*domain.NormalizedTrackingResult`. Chronologically sorts events, resolves latest milestone, location, vessel, voyage, actual departure, estimated arrival, and delivery state. |
| **ISO Equipment Normalizer** | [`backend/internal/carrier/adapters/normalizer_equipment.go`](file:///Users/sachinwaghmare/go/src/freel-project/backend/internal/carrier/adapters/normalizer_equipment.go#L1-L98) | Bidirectional mapping between commercial container aliases (e.g. `"40HC"`, `"20GP"`) and standard 4-character ISO 6346 codes (e.g. `"45G1"`, `"22G1"`). |
| **DCSA Domain Models** | [`backend/internal/carrier/domain/dcsa.go`](file:///Users/sachinwaghmare/go/src/freel-project/backend/internal/carrier/domain/dcsa.go#L1-L337) | Canonical DCSA structs: `DCSAEvent`, `DCSAVessel`, `DCSALocation`, `DCSATransportCall`, `DCSADocRef`, `DCSARef`, `DCSASeal`, milestone normalization constants (`GTIN`, `LOAD`, `DISC`, `DEPA`, `ARRI`), `DecodeDCSAEvents`, and `ParseDCSATime`. |
| **Credential Domain** | [`backend/internal/carrier/domain/credentials.go`](file:///Users/sachinwaghmare/go/src/freel-project/backend/internal/carrier/domain/credentials.go#L16-L113) | `DecryptedCredentials` struct with custom `String()`/`GoString()` masking to prevent memory leaks in logs. Includes `MaskCredentials` for safe UI display and `SanitizeError` for redacting secrets from carrier error traces. |
| **Provider Domain** | [`backend/internal/carrier/domain/provider.go`](file:///Users/sachinwaghmare/go/src/freel-project/backend/internal/carrier/domain/provider.go#L8-L111) | `CarrierProvider` master data structure and dynamic provider-specific `CredentialField` schemas rendered by frontend forms. |
| **Sync Domain Models** | [`backend/internal/carrier/domain/sync.go`](file:///Users/sachinwaghmare/go/src/freel-project/backend/internal/carrier/domain/sync.go#L7-L97) | `IntegrationSyncJob`, `IntegrationSyncJobView`, `CarrierWebhookEvent`, `IntegrationHealthDetail`, and filter structs. |
| **Sync Engine** | [`backend/internal/carrier/service/sync_engine.go`](file:///Users/sachinwaghmare/go/src/freel-project/backend/internal/carrier/service/sync_engine.go#L37-L815) | Coordinates tenant-scoped background and manual synchronization (`SyncNow`), concurrency control (prevents duplicate jobs within 5 minutes), batch querying of active shipments (`SyncActiveShipments`), audit trail emission, and health telemetry. |
| **Background Sync Worker** | [`backend/internal/jobs/carrier_sync_worker.go`](file:///Users/sachinwaghmare/go/src/freel-project/backend/internal/jobs/carrier_sync_worker.go#L13-L125) | Standalone background worker running a 5-minute polling loop. Identifies connected carrier integrations due for execution, triggers sync, and applies exponential backoff (up to 24 hours) upon failure. |
| **Inbound Webhook Pipeline** | [`backend/internal/carrier/transport/handler.go`](file:///Users/sachinwaghmare/go/src/freel-project/backend/internal/carrier/transport/handler.go#L371-L404)<br>[`backend/internal/carrier/service/sync_engine.go`](file:///Users/sachinwaghmare/go/src/freel-project/backend/internal/carrier/service/sync_engine.go#L574-L650) | Ingests unauthenticated external carrier webhooks, verifies HMAC signatures (`X-Carrier-Signature`), generates SHA-256 fingerprints to guarantee idempotency, and delegates to domain processors. |
| **Carrier Service** | [`backend/internal/carrier/service/service.go`](file:///Users/sachinwaghmare/go/src/freel-project/backend/internal/carrier/service/service.go#L30-L1694) | Central business logic layer. Resolves tenant integrations, enforces tenant-level capability switches, decrypts credentials using AES-GCM via [`crypto.Decrypt`](file:///Users/sachinwaghmare/go/src/freel-project/backend/internal/carrier/service/service.go#L652), and invokes registered adapters. |
| **Carrier Repository** | [`backend/internal/carrier/repository/repository.go`](file:///Users/sachinwaghmare/go/src/freel-project/backend/internal/carrier/repository/repository.go#L21-L1023) | Database access layer enforcing strict tenant isolation (`WHERE org_id = ?`) across providers, tenant integrations, sync jobs, webhook events, and audit logs. |
| **Shipment Tracking Engine** | [`backend/internal/shipments/carrier_tracking_engine.go`](file:///Users/sachinwaghmare/go/src/freel-project/backend/internal/shipments/carrier_tracking_engine.go#L59-L422) | High-level tracking orchestration engine. Connects `shipmentsSvc` with `CarrierService.GetTracking`, executes idempotent DB persistence into `carrier_tracking_events` and `shipment_milestones`, advances lifecycle statuses monotonically (`ShouldAdvanceStatus`), and preserves existing data if the carrier API is down. |
| **API Transport & Routing** | [`backend/internal/carrier/transport/handler.go`](file:///Users/sachinwaghmare/go/src/freel-project/backend/internal/carrier/transport/handler.go#L18-L440)<br>[`backend/internal/server/routes.go`](file:///Users/sachinwaghmare/go/src/freel-project/backend/internal/server/routes.go#L255-L335) | Chi HTTP routing layer. Protects all carrier endpoints with JWT authentication, tenant context extraction, and RBAC permission checks (`rbac.ResourceSettings`, `rbac.ActionRead`/`ActionUpdate`/`ActionDelete`). |

---

## 3. Existing DCSA Implementation Inventory

The existing codebase contains extensive support for DCSA standards, developed and refined across earlier MSC, Maersk, and Hapag-Lloyd integrations.

### 3.1 Inventory of DCSA Standards in the Repository
LogisticsHQ already contains domain models and handlers for multiple distinct DCSA standard families:
1. **DCSA Track & Trace v2.2:** ([`domain/dcsa.go`](file:///Users/sachinwaghmare/go/src/freel-project/backend/internal/carrier/domain/dcsa.go), [`adapters/normalizer.go`](file:///Users/sachinwaghmare/go/src/freel-project/backend/internal/carrier/adapters/normalizer.go)) Used by MSC, Maersk, and Hapag-Lloyd.
2. **DCSA Booking v2.0 / v2.0.2:** ([`domain/dcsa_booking.go`](file:///Users/sachinwaghmare/go/src/freel-project/backend/internal/carrier/domain/dcsa_booking.go)) Used by MSC, with CloudEvents v2 notification schema (`org.dcsa.booking.v2`).
3. **DCSA Commercial Schedules v1.0.3:** ([`domain/schedules.go`](file:///Users/sachinwaghmare/go/src/freel-project/backend/internal/carrier/domain/schedules.go)) Used by MSC point-to-point routing and vessel/port schedules.
4. **DCSA Operational Vessel Schedules (OVS) v1.0 / v3.0:** ([`domain/operational_schedules.go`](file:///Users/sachinwaghmare/go/src/freel-project/backend/internal/carrier/domain/operational_schedules.go)) Used by MSC operational vessel schedules and delays.
5. **DCSA Just-in-Time (JIT) Port Operations v1.0.1 / v1.2:** ([`domain/jit.go`](file:///Users/sachinwaghmare/go/src/freel-project/backend/internal/carrier/domain/jit.go)) Used by MSC port call milestone publishing.
6. **DCSA Equipment Activity Referential Mapping:** ([`domain/referential.go`](file:///Users/sachinwaghmare/go/src/freel-project/backend/internal/carrier/domain/referential.go)) Standard mappings between carrier status codes and DCSA event codes.

### 3.2 Track & Trace Component Classification for ONE

Each DCSA Track & Trace component is classified into one of four categories relative to the planned ONE integration:

| Component / Subsystem | Repository Evidence | Classification | Explanation & Next Steps |
|---|---|---|---|
| **`DCSAEvent` Domain Model** | [`domain/dcsa.go:180-204`](file:///Users/sachinwaghmare/go/src/freel-project/backend/internal/carrier/domain/dcsa.go#L180-L204) | **1. Fully Reusable Shared Implementation** | Models all common DCSA event fields (`eventType`, `eventDateTime`, `eventClassifierCode`, `equipmentReference`, `ISOEquipmentCode`, `emptyIndicatorCode`, etc.). Matches ONE's Swagger specification completely. |
| **`DCSATransportCall` & `DCSALocation`** | [`domain/dcsa.go:51-147`](file:///Users/sachinwaghmare/go/src/freel-project/backend/internal/carrier/domain/dcsa.go#L51-L147) | **1. Fully Reusable Shared Implementation** | Includes dual JSON tags (`unLocationCode` and `UNLocationCode`), facility codes, coordinates, and address object parser. Directly deserializes ONE's `transportCall` and `eventLocation`. |
| **`DCSAVessel` Model** | [`domain/dcsa.go:41-49`](file:///Users/sachinwaghmare/go/src/freel-project/backend/internal/carrier/domain/dcsa.go#L41-L49) | **1. Fully Reusable Shared Implementation** | Captures `vesselIMONumber`, `vesselName`, `vesselFlag`, and operator code. 100% identical to ONE's vessel schema. |
| **`DCSADocRef`, `DCSARef`, `DCSASeal`** | [`domain/dcsa.go:160-177`](file:///Users/sachinwaghmare/go/src/freel-project/backend/internal/carrier/domain/dcsa.go#L160-L177) | **1. Fully Reusable Shared Implementation** | Matches ONE's `documentReferences` (`documentReferenceType`, `documentReferenceValue`), `references`, and `seals` (`sealNumber`, `sealSource`, `sealType`). |
| **Event Type & Classifier Enums** | [`domain/dcsa.go:11-24`](file:///Users/sachinwaghmare/go/src/freel-project/backend/internal/carrier/domain/dcsa.go#L11-L24) | **1. Fully Reusable Shared Implementation** | Supports `EQUIPMENT` and `TRANSPORT` event types, as well as `ACT` (Actual) and `EST` (Estimated) classifiers used by ONE. |
| **Milestone Code Normalizer** | [`domain/dcsa.go:281-315`](file:///Users/sachinwaghmare/go/src/freel-project/backend/internal/carrier/domain/dcsa.go#L281-L315) | **1. Fully Reusable Shared Implementation** | Translates DCSA codes (`GTIN`, `LOAD`, `DISC`, `DEPA`, `ARRI`, `DROP`, `GTOT`, `STOW`, `PICK`, `CUST`) into LogisticsHQ canonical milestone names. |
| **Polymorphic Event Decoder (`DecodeDCSAEvents`)** | [`domain/dcsa.go:237-279`](file:///Users/sachinwaghmare/go/src/freel-project/backend/internal/carrier/domain/dcsa.go#L237-L279) | **1. Fully Reusable Shared Implementation** | Handles both top-level JSON arrays `[ {...} ]` and wrapped objects `{ "events": [...] }`. ONE returns a top-level array, which is supported out of the box. |
| **Result Normalizer (`NormalizeDCSATrackingEvents`)** | [`adapters/normalizer.go:12-186`](file:///Users/sachinwaghmare/go/src/freel-project/backend/internal/carrier/adapters/normalizer.go#L12-L186) | **1. Fully Reusable Shared Implementation** | Fully agnostic to carrier line. Accepts carrier SCAC (`"ONEY"`), requested reference, and `[]DCSAEvent`. Accurately resolves latest location, ETA, actual departure, and current status. |
| **ISO Equipment Code Normalizer** | [`adapters/normalizer_equipment.go:1-98`](file:///Users/sachinwaghmare/go/src/freel-project/backend/internal/carrier/adapters/normalizer_equipment.go#L1-L98) | **1. Fully Reusable Shared Implementation** | Maps container type strings (e.g. `"40HC"`) to 4-character ISO codes (`"45G1"`) and vice versa. |
| **Timestamp Parser (`ParseDCSATime`)** | [`domain/dcsa.go:318-336`](file:///Users/sachinwaghmare/go/src/freel-project/backend/internal/carrier/domain/dcsa.go#L318-L336) | **2. Reusable with Minor Extensions** | Currently parses RFC3339Nano, RFC3339, `"2006-01-02T15:04:05"`, and `"2006-01-02 15:04:05"`. ONE example responses contain minute-precision strings without seconds (e.g. `"2024-08-20 04:00"`). Adding `"2006-01-02 15:04"` is required. |
| **OAuth2 Token Manager (`TokenManager`)** | [`adapters/token/manager.go:23-189`](file:///Users/sachinwaghmare/go/src/freel-project/backend/internal/carrier/adapters/token/manager.go#L23-L189) | **3. Carrier-Specific Implementation Required** | Existing token manager sends client credentials in the POST request body. ONE requires HTTP Basic Auth header + `apikey` header + `grant_type` query parameter, and serializes `expires_in` as a string. Token manager must be extended or an adapter helper implemented. |
| **ONE Tracking Adapter (`OneAdapter`)** | [`adapters/one.go:1-24`](file:///Users/sachinwaghmare/go/src/freel-project/backend/internal/carrier/adapters/one.go#L1-L24) | **4. Missing Functionality (To Implement)** | `OneAdapter` currently embeds `BaseAdapter` with no active methods. Methods `TestConnection` and `GetTracking` must be implemented. |

---

## 4. Compare MSC and ONE Integration Requirements

Using the uploaded ONE OpenAPI specification (`/Users/sachinwaghmare/Downloads/api-1.json`, title: *ONE Specification for DCSA Track & Trace API v2.2*, version *3.2*) and the MSC specification (`/Users/sachinwaghmare/Downloads/DPO-DCSATrackAndTrace-API-V2.json`), the table below provides a detailed technical comparison.

### 4.1 Specification & Contract Comparison Matrix

| Architectural Dimension | MSC Track & Trace v2.2 | ONE Track & Trace v2.2 (Swagger v3.2) | Architectural Impact & Strategy |
|---|---|---|---|
| **API Title & Standard** | DCSA Track and Trace v2.2 | ONE Specification for DCSA Track & Trace API v2.2 | Both follow DCSA T&T v2.2 semantics. Core domain models are fully shared. |
| **Authentication Strategy** | Direct API Gateway Subscription Key. | 2-Legged OAuth 2.0 Client Credentials token negotiation followed by Bearer token requests. | MSC does not use OAuth for tracking; ONE requires token negotiation before events can be retrieved. |
| **Token Endpoint URL** | N/A (Tracking uses subscription key directly). | `POST /v1/oauth/accesstoken?grant_type=client_credentials`<br>Server: `https://apis.one-line.com` | ONE token endpoint URL is fixed to `https://apis.one-line.com`. Query parameter `grant_type=client_credentials` is mandatory. |
| **Token Request Auth** | N/A | HTTP Basic Authentication (`Authorization: Basic <base64(client_id:client_secret)>`) | ONE requires HTTP Basic Auth header for token generation. Client credentials are not passed in form body. |
| **Token Request Headers** | N/A | `apikey: <api_key>` (Header, Required)<br>`Authorization: Basic ...` | ONE requires registering an application key in their portal and passing it as `apikey` during token generation. |
| **Token Response Schema** | N/A | `{ "access_token": "...", "token_type": "BearerToken", "expires_in": "3599", ... }` | **CRITICAL:** `expires_in` is serialized as a JSON string (`"3599"`), not an integer. Deserializer must parse string to duration. |
| **Tracking Request Headers** | `Ocp-Apim-Subscription-Key: <key>` (or `subscription-key` query param) | `Authorization: Bearer <access_token>` (Required)<br>`apikey: <api_key>` (Required) | ONE requires **both** Bearer token and the application API key header on operational tracking calls. |
| **Tracking Path** | `/events` (relative to base URL `https://portal.api.msc.com/dpo/trackandtrace/v2.2`) | `/v2/events` | ONE endpoint path is `/v2/events`. Base URL must be configured per environment. |
| **Tracking Query Identifiers** | Exactly one of:<br>- `equipmentReference`<br>- `carrierBookingReference`<br>- `transportDocumentReference` | Same three filters supported:<br>- `equipmentReference`<br>- `carrierBookingReference`<br>- `transportDocumentReference` | Identical parameter naming. ONE documentation specifically recommends `equipmentReference` (container number) for lowest latency. |
| **Event Type Filtering** | Not supported via query param (returns all). | `eventType` query parameter (array of strings, e.g., `["EQUIPMENT", "TRANSPORT"]`). | ONE explicitly notes: *"ONE doesn't support non-operational Shipment events now"*. Defaults to all supported events if omitted. |
| **Sorting Parameter** | Not documented in MSC Swagger. | `sort` query parameter (e.g., `payload.eventDateTime:desc` or `eventDateTime:desc`). | Optional query parameter. LogisticsHQ normalizer sorts events in Go, so backend does not strictly depend on server sort. |
| **Pagination Parameters** | None documented. | `limit` (integer, default: 100, example: 100).<br>**No cursor, offset, or page parameter documented.** | ONE supports `limit` but lacks pagination tokens. Single container queries rarely exceed 100 events. Multi-event truncation risks require confirmation. |
| **Response Payload Format** | Documented as object with schema, example shows top-level array. | Top-level JSON array of event objects: `[ { "eventID": "...", ... } ]`. | Supported seamlessly by existing `domain.DecodeDCSAEvents`. |
| **Event ID Naming** | MSC returns both `eventId` and `eventID`. | ONE returns `eventID` (capital ID). | Covered by `DCSAEvent.GetEventID()`, which checks both `EventID` and `AltEventID`. |
| **Vessel & Voyage Format** | `transportCall.vessel.vesselIMONumber`<br>`transportCall.carrierVoyageNumber` | `transportCall.vessel.vesselIMONumber`<br>`transportCall.carrierVoyageNumber` | Identical structure. Fully reusable. |
| **Document References** | `documentReferences[].documentReferenceType`<br>`documentReferences[].documentReferenceValue` | `documentReferences[].documentReferenceType`<br>`documentReferences[].documentReferenceValue` | Identical structure (`BKG`, `TRD`, `SHI`). |

### 4.2 Detailed Authentication Analysis
The existing [`token.TokenManager`](file:///Users/sachinwaghmare/go/src/freel-project/backend/internal/carrier/adapters/token/manager.go) was originally built for standard OAuth2 client-credentials flows (used by Maersk). An audit of `manager.go` reveals why it **cannot support ONE without modification**:
1. **Form Body vs Header Auth:** Lines 96-102 of `manager.go` construct a `url.Values` body containing `client_id` and `client_secret` with `grant_type=client_credentials`. ONE's API gateway rejects client credentials in the body; it strictly enforces standard HTTP Basic Auth (`Authorization: Basic <base64(client_id:client_secret)>`).
2. **Missing `apikey` Header:** ONE requires `apikey: <key>` on the token endpoint. `TokenRequest` currently has no field for custom headers.
3. **Query Parameter vs Body `grant_type`:** ONE defines `grant_type` as a query parameter on the token URL (`/v1/oauth/accesstoken?grant_type=client_credentials`).
4. **`expires_in` Type Mismatch:** Line 59 of `manager.go` defines `ExpiresIn int64`. In ONE's response, `expires_in` is serialized as a string (`"expires_in": "3599"`). Go's standard `json.Unmarshal` returns a type error when attempting to unmarshal a JSON string into an integer.

### 4.3 Pagination and Incremental Synchronization Analysis
ONE's OpenAPI specification documents a `limit` query parameter (default: 100), but documents **no pagination cursors, page numbers, or offset parameters**. Furthermore, response headers for `200 OK` do not declare `Link` or `Next-Page` headers.

#### How the Existing Sync Engine Handles Non-Paginated APIs
In LogisticsHQ, shipment tracking is synchronized on a **per-shipment / per-container basis**:
- [`CarrierTrackingEngine.SyncShipmentTracking`](file:///Users/sachinwaghmare/go/src/freel-project/backend/internal/shipments/carrier_tracking_engine.go#L81-L308) queries tracking using the shipment's `primaryContainer` (i.e., `equipmentReference`).
- In maritime container logistics, an individual container's journey typically generates 10 to 30 events across its lifecycle (gate-in, load, discharge, transshipment, customs clearance, gate-out).
- Because a single container journey virtually never exceeds 100 events, a request with `limit=100` returns the entire historical milestone sequence.
- The sync engine then performs **idempotent transactional persistence** into `carrier_tracking_events` via `ON DUPLICATE KEY UPDATE` and updates `shipment_milestones`.
- Out-of-order or duplicate events cause zero corruption because `ShouldAdvanceStatus` enforces monotonic milestone advancement.

#### Safe Handling of Multi-Container Bookings
When querying by `carrierBookingReference` or `transportDocumentReference`, multiple containers may be associated with the booking, potentially exceeding the 100-event limit.
- **Audit Recommendation:** For automated background synchronization, LogisticsHQ must prioritize querying by `equipmentReference` (container number), matching ONE's explicit best-practice guideline.
- If a user triggers tracking by Booking Reference and the result returns exactly 100 events, the system should log a diagnostic note indicating potential event truncation and request confirmation from ONE regarding cursor pagination.

### 4.4 Endpoint Configuration & Environment Isolation
An audit of ONE's Swagger servers reveals:
- **Token Endpoint:** Contains an operation-level server override: `https://apis.one-line.com`.
- **Events Endpoint:** Declares test and dev servers:
  - `https://apis-test.one-line.com`
  - `https://apis-dev.one-line.com`
- **Root Servers:** Declares mock servers:
  - `https://mock.one-line.com`
  - `https://mock-test.one-line.com`
  - `https://mock-stage.one-line.com`

**Repository Evidence:**
A search across repository files and configuration templates (`backend/cmd/seed/main.go`, `.env.example`, `.env`) found no established production tracking URL for ONE (a seed script contains an unverified `"https://api.one-line.com"`).
**Conclusion:** The production tracking base URL is **not yet verified**. In LogisticsHQ's architecture, this is safely managed via `creds.BaseURL` or environment variables (`ONE_API_BASE_URL`), allowing the production URL to be set without changing source code.

---

## 5. Architectural Blueprint & Shared Framework Decisions

Based on concrete repository evidence, this section resolves the core architectural questions.

### 5.1 Framework Existence & Reuse
- **Do we already have a reusable carrier integration framework?**
  **YES.** The architecture in `backend/internal/carrier` provides a complete, battle-tested framework. MSC, Maersk, and Hapag-Lloyd already operate on it.
- **Do we already have a DCSA abstraction layer?**
  **YES.** `domain.DCSAEvent`, `domain.DecodeDCSAEvents`, `adapters.NormalizeDCSATrackingEvents`, `domain.NormalizeDCSAMilestone`, and `adapters.NormalizeToISOEquipmentCode` constitute a comprehensive, reusable DCSA abstraction layer.
- **Can MSC and ONE use the same DCSA tracking models?**
  **YES.** Both carriers implement DCSA Track & Trace v2.2. The JSON payload fields (`eventID`, `eventType`, `eventDateTime`, `eventClassifierCode`, `equipmentEventTypeCode`, `transportEventTypeCode`, `transportCall`, `vessel`, `location`, `documentReferences`, `seals`) map directly into `domain.DCSAEvent`.

### 5.2 Common vs Carrier-Specific Boundaries

```
┌─────────────────────────────────────────────────────────────────────────────┐
│                       LOGISTICSHQ SHARED PLATFORM                           │
│                                                                             │
│  ┌────────────────────────┐  ┌───────────────────────┐  ┌────────────────┐ │
│  │  CarrierSyncEngine     │  │ CarrierTrackingEngine │  │  React UI &    │ │
│  │  (Scheduled Worker)    │  │ (Idempotent DB Store) │  │  Analytics     │ │
│  └───────────┬────────────┘  └───────────┬───────────┘  └───────┬────────┘ │
│              │                           │                      │          │
│              ▼                           ▼                      ▼          │
│  ┌───────────────────────────────────────────────────────────────────────┐ │
│  │                    CarrierService (Tenant Isolation)                  │ │
│  │  - Organization RBAC Check (`WHERE org_id = ?`)                       │ │
│  │  - AES-GCM Credential Decryption                                      │ │
│  │  - Capability Enforcement (`CapTracking`)                             │ │
│  └───────────────────────────────────┬───────────────────────────────────┘ │
│                                      │                                      │
│                                      ▼                                      │
│  ┌───────────────────────────────────────────────────────────────────────┐ │
│  │                   AdapterRegistry (Singleton Lookup)                  │ │
│  │  Resolves "MSCU" -> MscAdapter  |  Resolves "ONEY" -> OneAdapter      │ │
│  └───────────────────────────────────┬───────────────────────────────────┘ │
└──────────────────────────────────────┼──────────────────────────────────────┘
                                       │
        ┌──────────────────────────────┴──────────────────────────────┐
        ▼                                                             ▼
┌──────────────────────────────────────────────┐ ┌──────────────────────────────────────────────┐
│            CARRIER-SPECIFIC: MSC             │ │            CARRIER-SPECIFIC: ONE             │
│                                              │ │                                              │
│ ┌──────────────────────────────────────────┐ │ │ ┌──────────────────────────────────────────┐ │
│ │ MscAdapter                               │ │ │ │ OneAdapter                               │ │
│ │ - Azure APIM Auth Header                 │ │ │ │ - Basic Auth + `apikey` Token Exchange   │ │
│ │   (`Ocp-Apim-Subscription-Key`)          │ │ │ │ - String `expires_in` Unmarshaling       │ │
│ │ - Path: `/events`                        │ │ │ │ - Injects Bearer + `apikey` to `/v2/events│ │
│ └────────────────────┬─────────────────────┘ │ │ └────────────────────┬─────────────────────┘ │
└──────────────────────┼───────────────────────┘ └──────────────────────┼───────────────────────┘
                       │                                                │
                       ▼                                                ▼
┌───────────────────────────────────────────────────────────────────────────────────────────────┐
│                           SHARED DCSA NORMALIZATION & HTTP ENGINE                             │
│                                                                                               │
│  ┌─────────────────────────┐  ┌─────────────────────────┐  ┌───────────────────────────────┐  │
│  │ CarrierHTTPClient       │  │ domain.DecodeDCSAEvents │  │ NormalizeDCSATrackingEvents   │  │
│  │ (Retries, Correlation)  │  │ (Array & Object Decode) │  │ (Milestones, ETA, Status)     │  │
│  └─────────────────────────┘  └─────────────────────────┘  └───────────────────────────────┘  │
└───────────────────────────────────────────────────────────────────────────────────────────────┘
```

### 5.3 Interface Strategy: Extend vs Capability Interfaces
- **Should we extend `CarrierAdapter` or introduce capability-specific interfaces?**
  **Do NOT introduce a second interface or split `CarrierAdapter`.**
  The current design uses Go's structural embedding: `OneAdapter` embeds `BaseAdapter`, which implements all 24 methods of `CarrierAdapter` with standard unsupported capability errors. `OneAdapter` only needs to override `TestConnection` and `GetTracking`.
  Introducing capability-specific interfaces (e.g., `TrackingCarrier`, `RatesCarrier`) would require refactoring `CarrierService`, `AdapterRegistry`, `CarrierTrackingEngine`, and dozens of unit tests without architectural benefit.

### 5.4 Authentication & Unsupported Capabilities
- **How should carrier-specific authentication be plugged in?**
  Extend `token.TokenManager` with an optional configuration struct supporting HTTP Basic Auth, custom header injection (`apikey`), and query-parameter `grant_type`, or provide an adapter-level token negotiation helper that caches via `TokenManager`.
- **How should unsupported carrier capabilities be represented?**
  Continue using the established `BaseAdapter.CheckCapability(cap)` mechanism. If a caller invokes `GetRates` on `OneAdapter`, it returns `NewCapabilityNotImplementedError("ONE", "CapRates")`, which translates into HTTP 400 Bad Request with error code `CAPABILITY_NOT_IMPLEMENTED`.
- **How should DCSA standard versions be managed?**
  Record the supported DCSA version as a constant on the adapter:
  ```go
  const (
      ONECarrierCode          = "ONE"
      ONECarrierSCAC          = "ONEY"
      ONEDCSATrackTraceVersion = "v2.2"
  )
  ```
  This matches the conventions established in `msc.go` and `maersk.go`.

---

## 6. Architecture Diagrams

### 6.1 Existing MSC Integration Flow

```mermaid
sequenceDiagram
    autonumber
    participant UI as LogisticsHQ Frontend
    participant Route as Server Router & RBAC
    participant CS as CarrierService
    participant MSC as MscAdapter
    participant HTTP as CarrierHTTPClient
    participant DCSA as DCSA Normalizer
    participant DB as MariaDB / MySQL
    participant Carrier as MSC API Gateway

    UI->>Route: POST /api/v1/carrier-integrations/{id}/tracking
    Route->>CS: GetTracking(ctx, orgID, integrationID, req)
    CS->>CS: Verify Org RBAC & Decrypt Credentials (AES-GCM)
    CS->>MSC: GetTracking(ctx, creds, env, req)
    MSC->>MSC: ValidateMSCTrackingRequest(req)
    MSC->>HTTP: Execute("GET", "/events?equipmentReference=...", headers)
    Note over HTTP,Carrier: Headers: Ocp-Apim-Subscription-Key: <key><br>X-Correlation-ID: cr-xxxx
    HTTP->>Carrier: GET /dpo/trackandtrace/v2.2/events
    Carrier-->>HTTP: 200 OK [ { eventID, eventDateTime, ... } ]
    HTTP-->>MSC: respBody, statusCode (200)
    MSC->>DCSA: DecodeDCSAEvents(respBody)
    DCSA-->>MSC: []domain.DCSAEvent
    MSC->>DCSA: NormalizeDCSATrackingEvents("MSCU", ref, events)
    DCSA-->>MSC: *domain.NormalizedTrackingResult
    MSC-->>CS: NormalizedTrackingResult
    CS->>DB: Idempotent Insert carrier_tracking_events & shipment_milestones
    CS-->>UI: 200 OK Normalized Tracking Response
```

### 6.2 Proposed ONE Integration Flow

```mermaid
sequenceDiagram
    autonumber
    participant Engine as CarrierTrackingEngine / SyncEngine
    participant CS as CarrierService
    participant ONE as OneAdapter
    participant TM as TokenManager
    participant HTTP as CarrierHTTPClient
    participant DCSA as DCSA Normalizer
    participant DB as MariaDB / MySQL
    participant Gateway as ONE API Gateway

    Engine->>CS: GetTracking(ctx, orgID, integrationID, req)
    CS->>CS: Decrypt Credentials (api_key, client_id, client_secret)
    CS->>ONE: GetTracking(ctx, creds, env, req)
    
    alt Active Token in Memory Cache
        ONE->>TM: GetToken(cacheKey)
        TM-->>ONE: Cached Bearer Token
    else No Token or Expired
        ONE->>Gateway: POST /v1/oauth/accesstoken?grant_type=client_credentials
        Note over ONE,Gateway: Headers: Authorization: Basic base64(client_id:client_secret)<br>apikey: <api_key>
        Gateway-->>ONE: 200 OK { access_token, expires_in: "3599" }
        ONE->>TM: Store in Token Cache with Expiry Buffer
    end

    ONE->>HTTP: Execute("GET", "/v2/events?equipmentReference=...", headers)
    Note over HTTP,Gateway: Headers: Authorization: Bearer <token><br>apikey: <api_key><br>X-Correlation-ID: cr-xxxx
    HTTP->>Gateway: GET https://apis.one-line.com/v2/events
    
    alt HTTP 401 Unauthorized (Token Stale)
        Gateway-->>HTTP: 401 Unauthorized
        HTTP-->>ONE: 401 Unauthorized
        ONE->>TM: InvalidateCachedToken()
        ONE->>Gateway: Re-negotiate Fresh Token (Single Retry)
        Gateway-->>ONE: 200 OK New Token
        ONE->>HTTP: Retry GET /v2/events with Fresh Token
        Gateway-->>HTTP: 200 OK [ { eventID, eventDateTime, ... } ]
    else HTTP 200 OK
        Gateway-->>HTTP: 200 OK [ { eventID, eventDateTime, ... } ]
    end

    HTTP-->>ONE: rawJSON, statusCode (200)
    ONE->>DCSA: DecodeDCSAEvents(rawJSON)
    DCSA-->>ONE: []domain.DCSAEvent
    ONE->>DCSA: NormalizeDCSATrackingEvents("ONEY", ref, events)
    DCSA-->>ONE: *domain.NormalizedTrackingResult
    ONE-->>CS: NormalizedTrackingResult
    CS->>DB: Idempotent Insert carrier_tracking_events & shipment_milestones
    CS-->>Engine: Success (*spec.TrackingRefreshResult)
```

---

## 7. Component Reuse vs Modification Matrix

The table below outlines every component involved in the ONE integration, indicating whether it is completely reused or requires new development.

| Component Name | File Path | Existing vs New | Modification Scope |
|---|---|---|---|
| `CarrierAdapter` Interface | [`adapters/adapter.go`](file:///Users/sachinwaghmare/go/src/freel-project/backend/internal/carrier/adapters/adapter.go) | **Existing** | None. Completely unchanged. |
| `BaseAdapter` Scaffolding | [`adapters/base.go`](file:///Users/sachinwaghmare/go/src/freel-project/backend/internal/carrier/adapters/base.go) | **Existing** | None. Completely unchanged. |
| `AdapterRegistry` | [`adapters/registry.go`](file:///Users/sachinwaghmare/go/src/freel-project/backend/internal/carrier/adapters/registry.go) | **Existing** | None. Already registers `NewOneAdapter()`, maps `"ONE"` and `"ONEY"`. |
| `CarrierHTTPClient` | [`adapters/httpclient/client.go`](file:///Users/sachinwaghmare/go/src/freel-project/backend/internal/carrier/adapters/httpclient/client.go) | **Existing** | None. Reused for all HTTP communication, backoff, and tracing. |
| `DCSAEvent` & Sub-models | [`domain/dcsa.go`](file:///Users/sachinwaghmare/go/src/freel-project/backend/internal/carrier/domain/dcsa.go#L180-L204) | **Existing** | None. Fully compatible with ONE event payload. |
| `DecodeDCSAEvents` | [`domain/dcsa.go`](file:///Users/sachinwaghmare/go/src/freel-project/backend/internal/carrier/domain/dcsa.go#L237-L279) | **Existing** | None. Deserializes top-level array directly. |
| `NormalizeDCSATrackingEvents` | [`adapters/normalizer.go`](file:///Users/sachinwaghmare/go/src/freel-project/backend/internal/carrier/adapters/normalizer.go#L12-L186) | **Existing** | None. Normalizes ONE events into canonical milestone model. |
| `ParseDCSATime` | [`domain/dcsa.go`](file:///Users/sachinwaghmare/go/src/freel-project/backend/internal/carrier/domain/dcsa.go#L318-L336) | **Existing** | Minor extension: Add `"2006-01-02 15:04"` format string. |
| `OneAdapter` Implementation | [`adapters/one.go`](file:///Users/sachinwaghmare/go/src/freel-project/backend/internal/carrier/adapters/one.go) | **New Logic in Existing File** | Implement `TestConnection` and `GetTracking` methods. |
| Token Negotiation Helper | [`adapters/token/manager.go`](file:///Users/sachinwaghmare/go/src/freel-project/backend/internal/carrier/adapters/token/manager.go) or [`adapters/one.go`](file:///Users/sachinwaghmare/go/src/freel-project/backend/internal/carrier/adapters/one.go) | **Extension** | Support Basic Auth, `apikey` header, and string `expires_in`. |
| Credential Schema Definition | [`domain/provider.go`](file:///Users/sachinwaghmare/go/src/freel-project/backend/internal/carrier/domain/provider.go#L89-L93) | **Existing** | Add `client_id` and `client_secret` to ONE's `CredentialFields`. |
| Carrier Provider DB Seed | Migration 078 / Seed main | **Existing** | None. Provider `"ONE"` / `"ONEY"` already seeded in DB. |
| Sync Engine & Worker | [`service/sync_engine.go`](file:///Users/sachinwaghmare/go/src/freel-project/backend/internal/carrier/service/sync_engine.go) | **Existing** | None. Automatically synchronizes active ONE shipments. |
| Tracking Engine Persistence | [`shipments/carrier_tracking_engine.go`](file:///Users/sachinwaghmare/go/src/freel-project/backend/internal/shipments/carrier_tracking_engine.go) | **Existing** | None. Idempotently writes to `carrier_tracking_events`. |
| REST API Handlers & Routes | [`transport/handler.go`](file:///Users/sachinwaghmare/go/src/freel-project/backend/internal/carrier/transport/handler.go) | **Existing** | None. Endpoints `/carrier-integrations` already wired. |
| Frontend Integrations Page | [`frontend/src/.../CarrierIntegrationsPage.jsx`](file:///Users/sachinwaghmare/go/src/freel-project/frontend/src/pages/dashboard/Settings/CarrierIntegrationsPage.jsx) | **Existing** | None. Renders ONE dynamically based on `credential_fields`. |

---

## 8. Gaps and Risks

Identified architectural gaps and operational risks are prioritized below:

### 8.1 Critical Priority
1. **Repository Test Suite Build Blocker:**
   - *Evidence:* [`backend/internal/carrier/carrier_msc_consumption_e2e_test.go`](file:///Users/sachinwaghmare/go/src/freel-project/backend/internal/carrier/carrier_msc_consumption_e2e_test.go) is currently an empty 0-byte file. Running `go test ./backend/internal/carrier/...` immediately aborts with `expected 'package', found 'EOF'`.
   - *Impact:* Prevents running unit or regression tests on the carrier package.
   - *Remediation (for future task):* Add a minimal valid package declaration (`package carrier_test`) or remove the empty file.
2. **`TokenManager` String `expires_in` Unmarshaling Failure:**
   - *Evidence:* ONE's token response defines `"expires_in": "3599"` as a JSON string. [`TokenManager`](file:///Users/sachinwaghmare/go/src/freel-project/backend/internal/carrier/adapters/token/manager.go#L59) defines `ExpiresIn int64`.
   - *Impact:* Calling `GetToken` against ONE's real gateway will fail at JSON decoding with `cannot unmarshal string into Go struct field oauthTokenResponse.expires_in of type int64`.
   - *Remediation:* Provide a flexible unmarshaler in `TokenManager` or an adapter-level token struct that parses both integer and string representations.
3. **`TokenManager` Authentication Protocol Mismatch:**
   - *Evidence:* ONE requires HTTP Basic Auth header + header `apikey` + query parameter `grant_type=client_credentials`. `TokenManager` currently only supports POST body form values.
   - *Impact:* Immediate HTTP 400/401 authentication rejection from ONE's gateway.
   - *Remediation:* Extend `TokenRequest` with `AuthMethod` (Basic vs Body), `QueryAuth`, and `Headers map[string]string`.

### 8.2 High Priority
1. **Unverified Production Tracking Base URL:**
   - *Evidence:* The ONE Swagger specification documents `https://apis.one-line.com` for token generation, but documents only `https://apis-test.one-line.com` and `https://apis-dev.one-line.com` for `/v2/events`. Root servers point to mock endpoints.
   - *Impact:* Potential routing failure in production if the gateway path differs from `https://apis.one-line.com/v2/events`.
   - *Remediation:* Make the tracking base URL configurable via `creds.BaseURL` or `ONE_API_BASE_URL`, defaulting to `https://apis.one-line.com` unless overridden. Confirm exact URL with ONE technical support.
2. **Missing Minute-Precision Timestamp Layout:**
   - *Evidence:* ONE Swagger examples contain `"eventDateTime": "2024-08-20 04:00"`. [`ParseDCSATime`](file:///Users/sachinwaghmare/go/src/freel-project/backend/internal/carrier/domain/dcsa.go#L318-L336) does not include `"2006-01-02 15:04"`.
   - *Impact:* If an event arrives with minute-precision, `ParseDCSATime` returns a zero time (`time.Time{}`), causing the event to be dropped during normalization (`if eventTime.IsZero() { continue }`).
   - *Remediation:* Add `"2006-01-02 15:04"` to the `formats` slice in `ParseDCSATime`.
3. **Incomplete Credential Fields in `domain/provider.go`:**
   - *Evidence:* Lines 89-93 of [`backend/internal/carrier/domain/provider.go`](file:///Users/sachinwaghmare/go/src/freel-project/backend/internal/carrier/domain/provider.go#L89-L93) only define `api_key` and `account_id` for ONE.
   - *Impact:* The frontend settings modal will not prompt users for `client_id` or `client_secret`, preventing them from entering the credentials required for OAuth token generation.
   - *Remediation:* Update `provider.go` to declare `api_key`, `client_id`, and `client_secret` as required fields for ONE.

### 8.3 Medium Priority
1. **Result Truncation Risk on Multi-Container Lookups:**
   - *Evidence:* ONE limits queries to 100 items by default and documents no pagination tokens.
   - *Impact:* Bookings with large container volumes might have tracking events beyond item 100 truncated.
   - *Remediation:* Prioritize tracking by `equipmentReference` (container number), and log a warning if a booking query returns exactly 100 events.
2. **API Rate Limiting Compliance:**
   - *Evidence:* ONE guidelines recommend **60 calls per minute** and batch job frequency of **at most 3 times daily**.
   - *Impact:* Aggressive sync polling could trigger HTTP 429 throttling.
   - *Remediation:* `CarrierHTTPClient` already handles 429 with backoff. The sync engine should space out requests across containers when syncing large fleets.

### 8.4 Low Priority
1. **Frontend Branding Polish:**
   - *Evidence:* Provider `"ONE"` uses generic ocean liner icons if no SVG logo is provided in `/images/carriers/one.svg`.
   - *Remediation:* Add ONE's signature magenta logo (`#e4007f`) to assets in a future frontend polish task.

---

## 9. Recommended Implementation Sequence

To safely integrate ONE without disrupting any existing carriers, the following sequential implementation tasks are recommended:

```
┌──────────────────────────────────────────────────────────────────────────┐
│ Task 1: Architecture Audit & ONE Alignment (COMPLETED - AUDIT ONLY)      │
└────────────────────────────────────┬─────────────────────────────────────┘
                                     │
                                     ▼
┌──────────────────────────────────────────────────────────────────────────┐
│ Task 2: Backend Foundations & Auth Hardening                             │
│ - Fix 0-byte test file build blocker (`carrier_msc_consumption_e2e_test`)│
│ - Extend `ParseDCSATime` with `"2006-01-02 15:04"`                      │
│ - Enhance `TokenManager` for Basic Auth, `apikey` header & string expiry │
│ - Update `domain/provider.go` with ONE's full credential fields          │
│ - Comprehensive unit tests for ONE token exchange & error handling       │
└────────────────────────────────────┬─────────────────────────────────────┘
                                     │
                                     ▼
┌──────────────────────────────────────────────────────────────────────────┐
│ Task 3: ONE Adapter Implementation (`OneAdapter`)                        │
│ - Implement `TestConnection(ctx, creds, env)`                            │
│ - Implement `GetTracking(ctx, creds, env, req)`                          │
│ - Support 401 token invalidation & single automatic retry                │
│ - Unit tests verifying event parsing against all 4 Swagger examples      │
└────────────────────────────────────┬─────────────────────────────────────┘
                                     │
                                     ▼
┌──────────────────────────────────────────────────────────────────────────┐
│ Task 4: Sync Engine & Persistence Integration                            │
│ - Verify `CarrierTrackingEngine` end-to-end sync with `OneAdapter`       │
│ - Verify idempotent persistence to `carrier_tracking_events`             │
│ - Verify milestone propagation to `shipment_milestones` and `shipments`  │
│ - Integration tests with simulated container journeys                    │
└────────────────────────────────────┬─────────────────────────────────────┘
                                     │
                                     ▼
┌──────────────────────────────────────────────────────────────────────────┐
│ Task 5: Frontend Verification & E2E Validation                           │
│ - Verify Settings > Carrier Integrations connect/test/sync modals for ONE│
│ - Verify Shipment Tracking live updates and milestone timeline           │
│ - Automated Playwright E2E test verifying full tenant lifecycle          │
└──────────────────────────────────────────────────────────────────────────┘
```

---

## 10. Open Questions Requiring External Confirmation

The following questions cannot be resolved from the repository or OpenAPI specification alone and should be confirmed with ONE developer support or integration partners:

1. **Production Tracking Base URL:**
   - *Question:* Does ONE serve the production Track & Trace v2.2 endpoint at `https://apis.one-line.com/v2/events`, or is there a dedicated operational subdomain (e.g. `https://api.one-line.com/track-and-trace/v2/events`)?
2. **`apikey` Header on Tracking Requests:**
   - *Question:* In addition to the Bearer token (`Authorization: Bearer <token>`), is the `apikey` header strictly required on operational `GET /v2/events` calls, or is the Bearer token sufficient once negotiated? (OpenAPI specifies both as `required: true`).
3. **Pagination & Event Limits:**
   - *Question:* If a query by `carrierBookingReference` yields more than 100 events, how does ONE support retrieving the remainder? Does ONE accept an undocumented `offset` or `page` parameter, or does the response include a pagination header (`Next-Page` or `Link`)?
4. **Availability of Webhook Push Notifications:**
   - *Question:* Does ONE offer an event-driven webhook / DCSA Subscription API for milestone notifications, or is polling via `GET /v2/events` the only integration model currently supported?
5. **Test Credentials & Sandbox Data:**
   - *Question:* Does ONE provide an interactive sandbox environment with valid test container numbers (such as `TCKU3595080` referenced in their Swagger contact URL) for pre-production verification?

---

## 11. Final Recommendation

### Summary Verdict
**LogisticsHQ already possesses an enterprise-grade, reusable carrier framework and DCSA abstraction layer.**
- There is **no need** to build a new framework or rewrite any tracking pipelines.
- MSC and ONE share the identical DCSA Track & Trace v2.2 event structure.
- The shared normalization engine (`NormalizeDCSATrackingEvents`), sync engine (`CarrierSyncEngine`), tracking persistence (`CarrierTrackingEngine`), and UI are **100% reusable without modification**.
- The only necessary backend modifications are targeted enhancements to authentication (`TokenManager` Basic Auth and string expiry support) and the concrete implementation of `OneAdapter` (`TestConnection` and `GetTracking`).

### Next Action
We recommend proceeding to **Task 2 (Backend Foundations & Auth Hardening)** to resolve the pre-existing test blocker and prepare the token manager, followed by **Task 3** to implement the `OneAdapter`.

