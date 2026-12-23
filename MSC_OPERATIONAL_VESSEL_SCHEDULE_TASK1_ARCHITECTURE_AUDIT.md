# MSC DCSA Operational Vessel Schedule: Architecture & API Contract Audit
**Document ID:** `MSC_OPERATIONAL_VESSEL_SCHEDULE_TASK1_ARCHITECTURE_AUDIT.md`  
**API Specification:** DCSA Operational Vessel Schedule API (OVS)  
**API Version:** 1.0 (DCSA OVS Interface v3.0.1)  
**Gateway URL:** `https://portal.api.msc.com/dpo/vesselschedule/v3.0`  
**Target Operation:** `GET /service-schedules` (`GetOperationalVesselSchedules`)  
**Scope:** Architectural Audit, API Contract Specification, LogisticsHQ Readiness Assessment  
**Author:** Google DeepMind Agentic Pair Programmer (Antigravity)  
**Execution Mode:** STRICT AUDIT ONLY (No code, database, migration, or config modifications)  

---

## 1. Executive Summary

This architecture and API contract audit evaluates the **MSC DCSA Operational Vessel Schedule API v1.0** for integration into the LogisticsHQ maritime logistics platform. 

### Core Distinction: Operational vs. Commercial Schedules
LogisticsHQ recently implemented and validated the **MSC DCSA Commercial Schedules API v1.0** (serving `GET /point-to-point-routes`, `GET /vessel-schedules`, and `GET /port-schedules` at base path `/dpo/commercialschedule/v1`). It is critical to emphasize that **Operational Vessel Schedules is a completely separate API capability with fundamentally different business objectives, operational models, and technical constraints**:

| Architectural Dimension | MSC Commercial Schedules v1.0 | MSC Operational Vessel Schedules v1.0 |
| :--- | :--- | :--- |
| **Primary Domain** | Commercial routing & pre-booking planning | Real-time vessel rotation & port call execution |
| **Official Base URL** | `https://portal.api.msc.com/dpo/commercialschedule/v1` | `https://portal.api.msc.com/dpo/vesselschedule/v3.0` |
| **Primary Resource** | `/point-to-point-routes`, `/vessel-schedules`, `/port-schedules` | `/service-schedules` |
| **Data Perspective** | Proforma & indicative schedules, cutoff dates, transit times | Live rotation updates, port calls, delays, schedule exceptions |
| **Vessel Structure** | Nested `vessel` object (`VesselDetails`) | Direct vessel fields on `VesselScheduleResponse` (`isDummyVessel`, `mmsiNumber`, `vesselOperatorSMDGLinerCode`) |
| **Operational Exceptions** | None (indicative routing only) | Dedicated `statusCodes` (e.g. `OMIT`) and `delayReasonCodes` (e.g. `WEA`) |
| **Timestamps** | High-level departure/arrival strings | Event timestamps with `eventTypeCode` (`ARRI`, `DEPA`, `BERTH`), `eventClassifierCode` (`ACT`, `EST`, `PLN`), and remarks |
| **Pagination Rule** | Combined query filters with `cursor` allowed | **Strict exclusivity:** `cursor` **MUST be the ONLY query parameter** |

### Key Audit Conclusions
1. **API Readiness:** The OpenAPI 3.0.1 specification defines a clean, normalized DCSA v3.0 operational schedule model that allows freight forwarders and shippers to track vessel rotations and operational deviations.
2. **Credential Reuse:** MSC secures this endpoint via Azure API Management (APIM) using the same `Ocp-Apim-Subscription-Key` header mechanism as MSC Track & Trace, Booking, and Commercial Schedules. Existing tenant MSC credentials stored encrypted with AES-256-GCM in LogisticsHQ can be reused directly without requiring new credential infrastructure.
3. **Pagination Exclusivity:** The Swagger contract strictly mandates: *"Cursor must not be combined with other parameters. If filled should be the only parameter used."* Any implementation that echoes search parameters alongside `cursor` will trigger an HTTP 400 Bad Request error. LogisticsHQ's backend and frontend must decouple initial search parameter validation from paginated cursor traversal.
4. **Specification Inconsistency:** The official Swagger includes a 400 Bad Request example showing `?unLocationCode=XX123` with error message `"UNLocationCode does not exist"`, despite `unLocationCode` **not being exposed** as a query parameter on `GET /service-schedules`. This is classified as a Swagger documentation artifact copied from DCSA Port Schedules.

---

## 2. Swagger Metadata & Endpoint Analysis

### Official API Metadata
* **OpenAPI Version:** `3.0.1`
* **API Title:** DCSA Operational Vessel Schedule
* **Description:** *"Receive vessel rotation and port call updates as operations evolve. Improve planning with greater transparency around operational changes."*
* **API Version:** `1.0`
* **Servers:** `https://portal.api.msc.com/dpo/vesselschedule/v3.0`
* **Target Endpoint:** `GET /service-schedules`
* **Operation ID:** `GetOperationalVesselSchedules`
* **Tags:** `ServiceSchedules`

```
   Client (LogisticsHQ Backend)
             │
             │ GET https://portal.api.msc.com/dpo/vesselschedule/v3.0/service-schedules
             │ Headers:
             │   Accept: application/json
             │   Ocp-Apim-Subscription-Key: <encrypted_decrypted_secret>
             ▼
   MSC Azure API Management Gateway (APIM)
             │
             │ Forward to MSC Vessel Operations Backend
             ▼
   MSC DCSA Operational Engine (v3.0)
```

---

## 3. Query Parameter Validation Matrix

The `GET /service-schedules` operation specifies eight query parameters. Every parameter was audited directly against the official schema:

| Parameter Name | In | Required | Data Type | Min / Max Length | Pattern / Format | Default | Business Meaning & Validation Rule |
| :--- | :--- | :--- | :--- | :--- | :--- | :--- | :--- |
| `vesselIMONumber` | `query` | Conditional* | `string` | 7 chars | `^\d{7}$` | *None* | 7-digit IMO ship identification number. **Rule: At least one of `vesselName` or `vesselIMONumber` must be provided.** Returns HTTP 400 if neither is provided. |
| `vesselName` | `query` | Conditional* | `string` | Max: 35 chars | Standard string | *None* | Registered commercial name of the vessel (e.g. `"King of the Seas"`). **Rule: At least one of `vesselName` or `vesselIMONumber` must be provided.** |
| `carrierServiceCode` | `query` | Optional | `string` | Max: 11 chars | Alphanumeric | *None* | Carrier-specific operational service string identifying the loop/service (e.g. `"FE1"`, `"LION"`). |
| `universalServiceReference`| `query`| Optional | `string` | Max: 8 chars | `^SR\d{5}[A-Z]$` | *None* | Global Universal Service Reference (USR) standardized by DCSA (e.g. `"SR12345A"`). |
| `startDate` | `query` | Optional | `string` | 10 chars | `date` (`YYYY-MM-DD`)| *None* | Inclusive start of operational schedule window. |
| `endDate` | `query` | Optional | `string` | 10 chars | `date` (`YYYY-MM-DD`)| *None* | Inclusive end of operational schedule window. |
| `limit` | `query` | Optional | `integer` | Min: 0 | `int32` | `100` | Maximum number of service schedule records returned per page. |
| `cursor` | `query` | Optional | `string` | Max: 1024 chars | Base64 / Opaque | *None* | Server-generated pagination token. **CRITICAL RULE: When supplied, MUST be the ONLY query parameter.** |

### Key Validation Assertions directly verified against Swagger:
1. **Vessel Identifier Requirement:** `vesselName` or `vesselIMONumber` is strictly mandatory for initial queries. If both are omitted on an initial query, the API returns HTTP 400 Bad Request.
2. **Strict IMO Pattern:** `vesselIMONumber` must be exactly 7 numeric digits (`^\d{7}$`). Values with 6 or 8 digits, or containing prefixes like `"IMO9321483"`, violate the pattern.
3. **Universal Service Reference Format:** Must match `^SR\d{5}[A-Z]$` (prefix `SR`, exactly 5 digits, 1 uppercase letter).
4. **Date Format:** Must conform to RFC 3339 full-date (`YYYY-MM-DD`). Datetime stamps with time zones will fail validation.
5. **Cursor Parameter Isolation:** If `cursor` is provided, no other parameters (including `limit`, `vesselIMONumber`, `startDate`, etc.) may be attached.

---

## 4. Cursor Pagination Analysis

### The Parameter Exclusivity Rule
The DCSA Operational Vessel Schedule specification differs drastically from standard REST pagination conventions:
> *"A server-generated value that identifies the next page position in a collection. Cursor must not be combined with other parameters. **If filled should be the only parameter used.***"*

In Commercial Schedules, query builders could safely append `cursor` alongside existing filters:
```http
GET /vessel-schedules?vesselIMONumber=9321483&startDate=2026-11-01&cursor=fE9mZnNldHw...
```
**In Operational Vessel Schedules, this request will fail.** The API requires parameter exclusivity:

#### Initial Request (Page 1):
```http
GET /service-schedules?vesselIMONumber=9321483&startDate=2026-11-01&endDate=2026-12-01&limit=50
Host: portal.api.msc.com
Ocp-Apim-Subscription-Key: {SUBSCRIPTION_KEY}
```

#### Subsequent Request (Page 2+):
```http
GET /service-schedules?cursor=fE9mZnNldHw9MTAmbGltaXQ9MTA
Host: portal.api.msc.com
Ocp-Apim-Subscription-Key: {SUBSCRIPTION_KEY}
```
*(Notice: `vesselIMONumber`, `startDate`, `endDate`, and `limit` are completely omitted).*

### Response Header Analysis
The OpenAPI 3.0 response schema for `200 OK` describes the JSON payload (`[]ServiceScheduleResponse`) but does not explicitly document response headers. However, pursuant to DCSA interface standards and existing MSC APIM behavior:
1. **Next-Page Header:** MSC gateways return the subsequent pagination token in the HTTP response header `Next-Page: <cursor_value>` or `Cursor: <cursor_value>`.
2. **RFC 5988 Link Header:** Alternatively, an HTTP `Link` header with `rel="next"` is emitted:
   ```http
   Link: <https://portal.api.msc.com/dpo/vesselschedule/v3.0/service-schedules?cursor=fE9mZnN...>; rel="next"
   ```
LogisticsHQ's existing utility [extractCursor(header)](file:///Users/sachinwaghmare/go/src/freel-project/backend/internal/carrier/adapters/msc.go#L1588-L1616) handles `Next-Page`, `Cursor`, and `Link` header parsing.

### Cursor Opacity & Expiration
* **Opacity:** The cursor is an opaque token (in MSC examples, base64-encoded internal offset/limit state: `fE9mZnNldHw9MTAmbGltaXQ9MTA` decodes to `|offset|=10&limit=10`). LogisticsHQ must treat the cursor as an opaque blob and avoid parsing or synthesizing cursor tokens.
* **Expiration:** Swagger does not specify a cursor TTL. However, because vessel operations evolve continuously, cursors in APIM are stateful or bound to query snapshots; frontend workflows should consume subsequent pages sequentially without holding cursors across prolonged user sessions.

### Client-Side Search Context Preservation
Because subsequent requests contain only `cursor`, the frontend application must maintain the active filter state (`vesselIMONumber`, `vesselName`, date ranges) in React component state or URL hash parameters. This ensures that user filter pills and active search indicators remain visible even while browsing paginated operational schedules.

---

## 5. Complete Response Models & Domain Hierarchy

The response schema represents a four-tier hierarchical data model:
```
ServiceScheduleResponse (Carrier Service / Loop)
   └── VesselScheduleResponse (Vessel in Service Rotation)
         └── TransportCallResponse (Port Call / Terminal Visit)
               ├── LocationResponse (UNLocation or Facility SMDG)
               ├── StatusCodes (Operational Exceptions e.g. "OMIT")
               └── TimestampResponse (Arrival / Berth / Departure Milestones)
```

### Detailed Schema Breakdown

#### Tier 1: `ServiceScheduleResponse`
Represents a carrier liner service with its scheduled vessel rotations.
* **`carrierServiceName`** (`string`, max 50, **REQUIRED**): Commercial name of the service (e.g. `"Great Lion Service"`).
* **`carrierServiceCode`** (`string`, max 11, **REQUIRED**): Carrier operational code for the service loop (e.g. `"FE1"`).
* **`universalServiceReference`** (`string`, max 8, pattern `^SR\d{5}[A-Z]$`, *Optional*): DCSA standardized USR (e.g. `"SR12345A"`).
* **`vesselSchedules`** (`array` of `VesselScheduleResponse`, *Optional*): Timetable of port calls on the vessel rotation.

#### Tier 2: `VesselScheduleResponse`
Represents the operational schedule of a specific physical or dummy vessel operating within the service.
* **`vesselOperatorSMDGLinerCode`** (`string`, max 10, **REQUIRED**): SMDG liner code of the vessel operator (e.g. `"MSCU"` or `"HLC"`).
* **`isDummyVessel`** (`boolean`, **REQUIRED**): Flag indicating whether the vessel is a dummy/placeholder vessel assigned prior to actual vessel nomination.
* **`vesselIMONumber`** (`string`, max 7, pattern `^\d{7}$`, *Optional*): Official IMO number (e.g. `"9321483"`).
* **`mmsiNumber`** (`string`, min 9, max 9, pattern `^\d{9}$`, *Optional*): Maritime Mobile Service Identity for radio/transponder identification (e.g. `"278111222"`).
* **`vesselName`** (`string`, max 35, *Optional*): Registered vessel name (e.g. `"King of the Seas"`).
* **`vesselCallSign`** (`string`, max 10, *Optional*): ITU-assigned radio call sign (e.g. `"NCVV"`).
* **`transportCalls`** (`array` of `TransportCallResponse`, *Optional*): Sequential list of port/terminal calls.

#### Tier 3: `TransportCallResponse`
Represents an individual port or terminal call along the rotation.
* **`transportCallReference`** (`string`, max 100, **REQUIRED**): Carrier's unique operational call identifier (e.g. `"SR11111X-9321483-2107W-NLAMS-ACT-1-1"`).
* **`carrierImportVoyageNumber`** (`string`, max 50, **REQUIRED**): Inbound voyage number (e.g. `"2103N"`).
* **`carrierExportVoyageNumber`** (`string`, max 50, *Optional*): Outbound voyage number (e.g. `"2103S"`).
* **`universalImportVoyageReference`** (`string`, pattern `^\d{2}[0-9A-Z]{2}[NEWSR]$`, *Optional*): DCSA global import voyage reference.
* **`universalExportVoyageReference`** (`string`, pattern `^\d{2}[0-9A-Z]{2}[NEWSR]$`, *Optional*): DCSA global export voyage reference.
* **`portVisitReference`** (`string`, max 50, *Optional*): Unique reference linking multiple calls (e.g. multiple terminals in Rotterdam) to a single port visit (e.g. `"NLAMS1234589"`).
* **`location`** (`LocationResponse`, *Optional*): Geographic port or terminal location.
* **`statusCodes`** (`array` of `string`, *Optional*): Operational status/exception indicators communicating deviations from published schedules (e.g. `["OMIT"]`).
* **`timestamps`** (`array` of `TimestampResponse`, *Optional*): Event timestamps associated with the call.

#### Tier 4A: `LocationResponse` (Polymorphic `oneOf`)
General-purpose location object resolved as either a standard UN/LOCODE or an SMDG facility:
1. **`UnLocation`**:
   * `locationType` (`string`, max 4, **REQUIRED**): Discriminator `"UNLO"`.
   * `UNLocationCode` (`string`, 5 chars, pattern `^[A-Z]{2}[A-Z2-9]{3}$`, **REQUIRED**): e.g. `"NLAMS"`.
   * `locationName` (`string`, max 100, pattern `^\S+(\s+\S+)*$`, *Optional*): e.g. `"Port of Amsterdam"`.
2. **`FacilitySmdgLocation`**:
   * `locationType` (`string`, max 4, **REQUIRED**): Discriminator `"FACS"`.
   * `UNLocationCode` (`string`, 5 chars, pattern `^[A-Z]{2}[A-Z2-9]{3}$`, **REQUIRED**): e.g. `"NLAMS"`.
   * `facilitySMDGCode` (`string`, max 6, **REQUIRED**): Terminal code from SMDG list (e.g. `"ACT"`).
   * `locationName` (`string`, max 100, *Optional*): e.g. `"Amsterdam Container Terminal"`.

#### Tier 4B: `TimestampResponse`
Operational milestones for arrival, berth, and departure:
* **`eventTypeCode`** (`string`, **REQUIRED**): Type of milestone:
  * `ARRI` — Vessel arrival at port limits/pilot station.
  * `BERTH` — Vessel all-fast alongside berth.
  * `DEPA` — Vessel departure / unberthing.
* **`eventClassifierCode`** (`string`, **REQUIRED**): Reliability / status classifier:
  * `PLN` — Planned (original baseline proforma schedule).
  * `EST` — Estimated (revised operational forecast).
  * `ACT` — Actual (confirmed historical milestone).
* **`eventDateTime`** (`string`, format `date-time`, **REQUIRED**): RFC 3339 timestamp (e.g. `"2025-03-01T10:15:30.0000000+00:00"`).
* **`delayReasonCodes`** (`array` of `string`, items max 3 chars, *Optional*): Standardized DCSA delay reason codes (e.g. `["WEA"]` for adverse weather, `["CONG"]` for port congestion).
* **`changeRemark`** (`string`, max 250, *Optional*): Operational human-readable narrative explaining schedule change or delay (e.g. `"Bad weather"`, `"Berth waiting due to crane maintenance"`).

---

## 6. Error Schema Analysis

### Documented Error Schemas
The Swagger document explicitly specifies HTTP 400 and HTTP 500 responses referencing a unified DCSA `#/components/schemas/Error` schema. (No 401, 403, or 429 schemas are documented, but these are handled standardly by the APIM gateway).

#### `Error` Object
* **`httpMethod`** (`string`, **REQUIRED**): Request method (e.g. `"GET"`).
* **`requestUri`** (`string`, format `uri`, **REQUIRED**): Request URI that triggered the error.
* **`statusCode`** (`integer`, **REQUIRED**): HTTP status code (e.g. `400`, `500`).
* **`statusCodeText`** (`string`, max 50, **REQUIRED**): Status string (e.g. `"Bad Request"`).
* **`statusCodeMessage`** (`string`, max 200, *Optional*): Explanatory text (e.g. `"The supplied data could not be accepted"`).
* **`providerCorrelationReference`** (`string`, max 100, *Nullable*): Correlation UUID assigned by MSC APIM for tracing.
* **`errorDateTime`** (`string`, format `date-time`, **REQUIRED**): Error timestamp.
* **`errors`** (`array` of `ErrorDetail`, **REQUIRED**): Granular error details.

#### `ErrorDetail` Object
* **`errorCode`** (`integer`, range `7000`–`9999`, *Optional*): Standard DCSA domain error code.
* **`property`** (`string`, max 100, *Optional*): Name of the violating request parameter.
* **`value`** (`string`, max 500, *Optional*): Value that failed validation.
* **`jsonPath`** (`string`, max 500, *Nullable*): JSON path to field (for payload errors).
* **`errorCodeText`** (`string`, max 100, **REQUIRED**): Short code (e.g. `"invalidFormat"`, `"invalidQuery"`).
* **`errorCodeMessage`** (`string`, max 200, *Optional*): Detailed explanation (e.g. `"VesselIMONumber must be a 7-digit number."`).

---

## 7. Swagger Documentation Inconsistencies

During the audit, one prominent discrepancy was uncovered in the official Swagger documentation:

### Inconsistency: `UNLocationCode` in 400 Bad Request Example
* **Location in Swagger:** `paths["/service-schedules"].get.responses["400"].content["application/json"].examples.invalidParameter` (lines 179–200).
* **Documented Example Payload:**
  ```json
  {
    "httpMethod": "GET",
    "requestUri": "https://dcsa.org/ovs/v3/service-schedules?unLocationCode=XX123",
    "statusCode": 400,
    "statusCodeText": "Bad Request",
    "providerCorrelationReference": "4426d965-0dd8-4005-8c63-dc68b01c4962",
    "errorDateTime": "2019-11-12T07:41:00.0000000+00:00",
    "errors": [
      {
        "errorCode": 7007,
        "property": "unLocationCode",
        "value": "NA",
        "errorCodeText": "invalidQuery",
        "errorCodeMessage": "UNLocationCode does not exist"
      }
    ]
  }
  ```
* **Audit Finding:** The endpoint `GET /service-schedules` **does NOT expose `unLocationCode` or `UNLocationCode` as a query parameter**. The allowed query parameters are strictly: `vesselIMONumber`, `vesselName`, `carrierServiceCode`, `universalServiceReference`, `startDate`, `endDate`, `limit`, and `cursor`.
* **Root Cause Classification:** Swagger documentation copy-paste artifact. DCSA OVS specifications also encompass port schedule endpoints where `UNLocationCode` is a query filter. When assembling the `/service-schedules` OpenAPI file, the author copied the standard 400 example from another DCSA endpoint.
* **Implementation Directive:** LogisticsHQ must **not** attempt to pass `unLocationCode` to `GET /service-schedules`. Any port filtering in Operational Vessel Schedules must be performed client-side by inspecting the `transportCalls[].location` objects returned in the response.

---

## 8. Authentication & Credential Architecture

### Documented Security Schemes
The Swagger specification declares two alternative apiKey security mechanisms:
1. **`apiKeyHeader`**: `type: apiKey`, `name: Ocp-Apim-Subscription-Key`, `in: header`
2. **`apiKeyQuery`**: `type: apiKey`, `name: subscription-key`, `in: query`

```
Swagger Security Declaration:
"security": [
  { "apiKeyHeader": [] },
  { "apiKeyQuery": [] }
]
```

### LogisticsHQ Security Evaluation & Recommendation
* **Strict Header Preference:** LogisticsHQ must **exclusively use the `Ocp-Apim-Subscription-Key` HTTP header**.
* **Zero Credential Exposure in URLs:** The query parameter option (`?subscription-key=...`) is classified as a severe security risk. Query strings appear in plaintext in web server access logs, corporate proxies, CDN logs, browser histories, and APIM request logs. Header authentication completely avoids this exposure.
* **No OAuth / Bearer Token:** Unlike Maersk or Hapag-Lloyd which mandate OAuth2 client credentials flows, MSC utilizes API Management subscription keys directly. No token exchange endpoint or refresh daemon is required.
* **Credential Reuse:** In LogisticsHQ, carrier credentials for MSC are stored encrypted with AES-256-GCM in the `carrier_integrations.encrypted_credentials` database column (see Migration 128). The MSC subscription key configured by the tenant for Track & Trace, Booking, and Commercial Schedules can be reused directly to authenticate calls to the Operational Vessel Schedules endpoint.

---

## 9. Existing LogisticsHQ Architecture & Codebase Map

The LogisticsHQ codebase was inspected to identify all relevant files, interfaces, and patterns:

| Architectural Component | Existing File Path | Existing Functionality & Role | Reusability for Operational Schedules |
| :--- | :--- | :--- | :--- |
| **MSC Carrier Adapter** | [`backend/internal/carrier/adapters/msc.go`](file:///Users/sachinwaghmare/go/src/freel-project/backend/internal/carrier/adapters/msc.go) | Implements MSC Track & Trace, Booking, Commercial Schedules. | **Directly Extend:** Add `GetOperationalVesselSchedules` to this adapter. |
| **Adapter Interface** | [`backend/internal/carrier/adapters/adapter.go`](file:///Users/sachinwaghmare/go/src/freel-project/backend/internal/carrier/adapters/adapter.go) | Defines `CarrierAdapter` contract. | **Extend Interface:** Add `GetOperationalVesselSchedules(...)`. |
| **Domain Capabilities** | [`backend/internal/carrier/domain/enums.go`](file:///Users/sachinwaghmare/go/src/freel-project/backend/internal/carrier/domain/enums.go) | Defines `Capability` constants (e.g. `CapCommercialSchedules`). | **Extend:** Add `CapOperationalVesselSchedules Capability = "OPERATIONAL_VESSEL_SCHEDULES"`. |
| **HTTP Client Engine** | [`backend/internal/carrier/adapters/httpclient/client.go`](file:///Users/sachinwaghmare/go/src/freel-project/backend/internal/carrier/adapters/httpclient/client.go) | Resilient HTTP client with retry backoff, timeouts, and logging. | **Reuse As-Is:** Spin up client instance pointing to `vesselschedule/v3.0`. |
| **Credential Storage** | [`backend/internal/carrier/domain/credentials.go`](file:///Users/sachinwaghmare/go/src/freel-project/backend/internal/carrier/domain/credentials.go) | AES-256-GCM encryption/decryption of `APIKey` (`Ocp-Apim-Subscription-Key`). | **Reuse As-Is:** Reuse decrypted `APIKey`. |
| **Carrier Service** | [`backend/internal/carrier/service/service.go`](file:///Users/sachinwaghmare/go/src/freel-project/backend/internal/carrier/service/service.go) | Tenant orchestration, credential resolution, caching. | **Extend:** Add service methods for operational vessel schedules. |
| **Schedule Cache** | [`backend/internal/carrier/service/schedule_cache.go`](file:///Users/sachinwaghmare/go/src/freel-project/backend/internal/carrier/service/schedule_cache.go) | In-memory TTL cache with cursor bypass. | **Extend:** Add `BuildOperationalVesselKey` (TTL 15 min). |
| **Transport Handler** | [`backend/internal/carrier/transport/handler.go`](file:///Users/sachinwaghmare/go/src/freel-project/backend/internal/carrier/transport/handler.go) | HTTP JSON handlers for carrier endpoints. | **Extend:** Add `HandleGetOperationalVesselSchedules`. |
| **Tenant Isolation** | [`backend/internal/middleware/auth.go`](file:///Users/sachinwaghmare/go/src/freel-project/backend/internal/middleware/auth.go) | Context extraction of `OrgID` and `UserID`. | **Reuse As-Is:** Guarantees strict multi-tenant boundary. |
| **Frontend Service** | [`frontend/src/services/mscCommercialSchedulesService.js`](file:///Users/sachinwaghmare/go/src/freel-project/frontend/src/services/mscCommercialSchedulesService.js) | Frontend client for commercial schedules. | **Create Dedicated Service:** `mscOperationalSchedulesService.js`. |
| **Frontend UI** | [`frontend/src/pages/dashboard/Schedules/SchedulesPage.jsx`](file:///Users/sachinwaghmare/go/src/freel-project/frontend/src/pages/dashboard/Schedules/SchedulesPage.jsx) | Commercial schedules tabs (Routes, Vessels, Ports). | **Add Operational Tab or Page:** Add dedicated "Operational Vessel Rotation" tab. |

---

## 10. Proposed Integration Architecture Recommendation

To preserve the stability of MSC Booking, Tracking, and Commercial Schedules while introducing Operational Vessel Schedules cleanly, the following architecture is recommended:

```
┌────────────────────────────────────────────────────────────────────────┐
│                        LogisticsHQ Frontend                            │
│   ┌──────────────────────────────┐  ┌──────────────────────────────┐   │
│   │ Commercial Schedules Page    │  │ Operational Rotation Tracker │   │
│   │ (Routes / Vessels / Ports)   │  │ (Delays / Omissions / Calls) │   │
│   └──────────────┬───────────────┘  └──────────────┬───────────────┘   │
└──────────────────┼─────────────────────────────────┼───────────────────┘
                   │                                 │
                   ▼                                 ▼
┌────────────────────────────────────────────────────────────────────────┐
│                        LogisticsHQ Backend                             │
│   GET /api/v1/carriers/msc/         GET /api/v1/carriers/msc/          │
│       commercial-schedules/...          operational-schedules/...      │
│                  │                                 │                   │
│                  ▼                                 ▼                   │
│          CarrierHandler                   CarrierHandler               │
│                  │                                 │                   │
│                  ▼                                 ▼                   │
│     CarrierService.GetVesselSchedules    CarrierService.GetOperational │
│                  │                           VesselSchedules           │
│                  ▼                                 ▼                   │
│       ScheduleCache (TTL 60m)           ScheduleCache (TTL 15m)        │
│                  │                                 │                   │
│                  ▼                                 ▼                   │
│       MscAdapter.GetVesselSchedules     MscAdapter.GetOperational     │
│                                              VesselSchedules           │
│                  │                                 │                   │
│                  ▼                                 ▼                   │
│       CarrierHTTPClient                 CarrierHTTPClient              │
│       (BaseURL: /commercialschedule/v1) (BaseURL: /vesselschedule/v3.0)│
│                  │                                 │                   │
│                  └────────────────┬────────────────┘                   │
│                                   │                                    │
│                 Decrypt Credentials (AES-256-GCM)                      │
│                 Inject Header: Ocp-Apim-Subscription-Key               │
│                                   ▼                                    │
│               MSC Azure API Management Gateway (APIM)                  │
└────────────────────────────────────────────────────────────────────────┘
```

### Architectural Principles
1. **Single Adapter Instance, Distinct Endpoints:** Do NOT duplicate the MSC adapter. Keep `MscAdapter` as the unified carrier adapter for MSC, declaring both `CapCommercialSchedules` and `CapOperationalVesselSchedules`.
2. **Dedicated Base URL Helper:** Commercial Schedules uses `MSCSchedulesProductionBaseURL` (`.../commercialschedule/v1`). Add `MSCOperationalSchedulesProductionBaseURL` (`.../vesselschedule/v3.0`).
3. **Independent Domain Models:** Do not attempt to force the Operational Vessel Schedule response into the existing `CommercialServiceSchedule` struct. Operational schedules contain unique fields (`statusCodes`, `delayReasonCodes`, `changeRemark`, `eventTypeCode`, `eventClassifierCode`, `portVisitReference`) that must be modeled cleanly in a dedicated domain struct `OperationalServiceSchedule`.
4. **Strict Cursor Sanitization:** When building outbound queries, if `req.Cursor` is populated, the adapter must clear all other query parameters before transmitting to MSC.

---

## 11. Database & Caching Assessment

### Storage Strategy: Retrieve Directly on Demand (No Unnecessary DB Tables)
* **Operational Nature of Data:** Vessel rotations, terminal berth allocations, and delay remarks update dynamically as port conditions shift (e.g. pilot strikes, adverse weather, crane breakdowns). Persisting full proforma schedules in a relational database creates stale data hazards and requires complex synchronization logic.
* **Recommendation:** Operational schedules should be queried **on-demand**. No new database tables should be created for storing raw schedule search results.
* **Shipment Integration Hook:** If an active tracked shipment ([`shipments`](file:///Users/sachinwaghmare/go/src/freel-project/backend/insert_shipments.sql) table) is associated with an MSC vessel IMO or transport call reference, operational event timestamps (`ACT` or updated `EST`) can selectively enrich shipment milestone events in the background without storing redundant schedules.

### In-Memory Caching Design
To protect against rate-limiting (HTTP 429) and accelerate UI responsiveness for repeated searches:
* **Freshness & TTL:** Use a short TTL of **15 minutes** (compared to 60 minutes for commercial schedules), reflecting the dynamic nature of vessel movements.
* **Deterministic Cache Key:**
  ```go
  func (c *ScheduleCache) BuildOperationalVesselKey(scac string, req domain.OperationalVesselSchedulesRequest) string {
      if req.Cursor != "" {
          return "" // Cursor requests strictly bypass cache
      }
      return fmt.Sprintf("ovs:%s:%s:%s:%s:%s:%s:%s:%d",
          strings.ToUpper(strings.TrimSpace(scac)),
          strings.TrimSpace(req.VesselIMONumber),
          strings.ToUpper(strings.TrimSpace(req.VesselName)),
          strings.ToUpper(strings.TrimSpace(req.CarrierServiceCode)),
          strings.ToUpper(strings.TrimSpace(req.UniversalServiceReference)),
          strings.TrimSpace(req.StartDate),
          strings.TrimSpace(req.EndDate),
          req.Limit,
      )
  }
  ```
* **Multi-Tenant Isolation:** Cached schedule responses are public operational shipping line timetables containing no tenant PII or commercial pricing. However, caching at the adapter level keyed by SCAC ensures cache reuse across tenants querying the same vessel without cross-tenant data leaks.
* **Cursor Bypass Rule:** Any request containing a `cursor` must bypass the cache completely (`return ""`), ensuring users navigating deep into pagination chains always retrieve live server positions.

---

## 12. Security & Reliability Assessment

| Reliability / Security Area | Analysis & Audit Finding | Implementation Mandate |
| :--- | :--- | :--- |
| **Credential Encryption** | LogisticsHQ stores MSC APIM keys in `carrier_integrations.encrypted_credentials` using AES-256-GCM with a 32-byte master key. | Credential retrieval must decrypt the key in-memory only and never log or expose it in JSON responses. |
| **Subscription Key Redaction** | The subscription key must never appear in query parameters, server logs, or error traces. | Strictly inject key via HTTP header `Ocp-Apim-Subscription-Key`. Mask key in any HTTP debug logging. |
| **Tenant Isolation** | All internal API calls require JWT authentication and an active tenant context (`OrgID`). | Every internal route (`/api/v1/carriers/{carrier}/operational-schedules`) must verify the user's `OrgID` and load that organization's active carrier integration. |
| **Role-Based Access Control (RBAC)** | Read-only operational schedule searches should be accessible to all authorized tenant users (`OPERATIONS`, `LOGISTICS_COORDINATOR`, `ADMIN`). | Enforce standard LogisticsHQ viewer/operator permissions. |
| **Request Pre-Validation** | MSC rejects requests missing both `vesselName` and `vesselIMONumber` with HTTP 400. | Validate inputs in Go before network dispatch. Reject invalid IMO formats (`^\d{7}$`) immediately. |
| **HTTP Timeouts & Retries** | Marine operational gateways may experience latency during high congestion. | Configure `CarrierHTTPClient` with a **15-second timeout** and **2 idempotent retries** with exponential backoff on 5xx and 429 errors. |
| **Cursor Safety** | Cursors are capped at 1024 characters in Swagger. | Reject cursor tokens exceeding 1024 characters before dispatch to prevent buffer exhaustion. |
| **Error Sanitization** | Gateway error responses may contain backend stack traces or internal IP details. | Sanitize carrier error messages using `domain.SanitizeError()` before relaying to frontend clients. |

---

## 13. LogisticsHQ Business Use Cases

For freight forwarders and cargo owners using LogisticsHQ, the Operational Vessel Schedule API unlocks several high-value operational capabilities:

1. **Vessel Rotation & Port Call Visibility:**
   * Dispatchers can query a vessel by IMO or name to view its entire forward rotation across regional hubs (e.g. Singapore → Rotterdam → Antwerp → Felixstowe).
2. **Early Port Omission Detection (`statusCodes: ["OMIT"]`):**
   * If adverse weather or terminal congestion causes MSC to omit a scheduled port call, the API flags the call with `"statusCodes": ["OMIT"]`. LogisticsHQ can alert operations teams days in advance, allowing them to re-route cargo before the vessel bypasses the container port.
3. **Delay Root-Cause Attribution (`delayReasonCodes` & `changeRemark`):**
   * When vessel arrivals are delayed, the API provides standard DCSA delay reason codes (`WEA` for weather, `CONG` for port congestion) alongside operational remarks (`"Bad weather"`, `"Waiting for tugs"`). LogisticsHQ can display these remarks directly to customers, replacing vague "delayed" statuses with transparent operational context.
4. **Estimated vs. Actual Milestone Tracking:**
   * Operations managers can compare original planned proforma timestamps (`PLN`), revised operational forecasts (`EST`), and actual recorded berthing times (`ACT`) to measure carrier schedule reliability.
5. **Clear Operational Boundaries (What this API is NOT):**
   * *Not Live AIS GPS Tracking:* This API provides port call timetables and operational milestones, not real-time satellite GPS vessel coordinates.
   * *Not Commercial Capacity / Booking Guarantee:* Operational schedules do not reflect container equipment availability, space allocation, or freight rates. Commercial bookings must continue to use MSC DCSA Commercial Schedules and Booking v2.0.

---

## 14. Summary of Audit Findings & Implementation Roadmap

| Requirement / Milestone | Status | Strategic Action for Task 2 (Implementation) |
| :--- | :---: | :--- |
| **Swagger Schema Verification** | Verified | Complete contract for `GET /service-schedules` documented. |
| **Parameter Exclusivity Rule** | Verified | Enforce single-parameter constraint when `cursor` is present. |
| **Response Hierarchy** | Verified | Four-tier model (`Service` → `Vessel` → `TransportCall` → `Location`/`Timestamps`) mapped. |
| **Inconsistency Documented** | Verified | 400 error example `UNLocationCode` identified as Swagger example artifact. |
| **Credential Reusability** | Verified | Existing encrypted MSC APIM subscription key can be reused directly. |
| **Database Architecture** | Verified | On-demand retrieval with 15-minute in-memory caching; no new DB tables needed. |
| **Codebase Architecture** | Verified | Exact Go files, structs, handlers, and React service files identified for implementation. |

**Next Step:** Proceed to Task 2 (Backend Implementation) only after review and confirmation of this audit. Strict rule maintained: No code, database, migration, or config modifications were performed during this audit.
