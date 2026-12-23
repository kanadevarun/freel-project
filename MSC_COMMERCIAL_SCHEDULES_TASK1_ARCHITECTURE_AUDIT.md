# MSC DCSA Commercial Schedules (v1.0): Architecture & Swagger Audit Report

**Document Version**: 1.0.0  
**Audit Date**: 2026-10-31  
**Project**: LogisticsHQ Multi-Tenant Freight Forwarding Platform  
**Target Specification**: Official MSC DCSA Commercial Schedules OpenAPI 3.0.1 (`DPO-DCSACommercialSchedulesAPI-V1.json`)  
**Scope**: Task 1 — Architecture & Swagger Audit Only (**NO Code or Schema Modifications**)  

---

## 1. Executive Summary

This audit establishes the technical foundation for integrating MSC's official DCSA Commercial Schedules API into LogisticsHQ. The official specification is based on DCSA Commercial Schedules v1.0.3 and provides freight forwarders with pre-booking visibility into point-to-point routings, multi-leg vessel schedules, port call timetables, and estimated cut-off times.

### Key Audit Conclusions:
1. **Capability Alignment [CONFIRMED]**: The integration belongs as an extension to the existing `MscAdapter` (`backend/internal/carrier/adapters/msc.go`) under a new operational capability (`CapCommercialSchedules = "COMMERCIAL_SCHEDULES"`). Creating a separate adapter would duplicate credential decryption, connection pooling, and error handling.
2. **Authentication [CONFIRMED]**: The API Gateway uses Microsoft Azure API Management (APIM) with subscription key authentication via header `Ocp-Apim-Subscription-Key`. This exactly matches the authentication mechanism already implemented and proven for MSC Track & Trace v2.2 and Booking v2.0 in LogisticsHQ.
3. **Critical Specification Flaws [CONFIRMED]**: The official Swagger contains severe discrepancies between response schemas and response examples:
   - **Point-to-Point Cardinality**: Schema defines a single `PointToPointResponse` object, whereas DCSA standard and endpoint documentation describe a collection of alternative routing solutions.
   - **Vessel Schedule Response Structure**: Schema specifies a root wrapper object `{"schedules": [...]}` containing an array of `CommercialServiceSchedule`, whereas the official Swagger example provides an unwrapped single `CommercialServiceSchedule` object at the root.
   - **Port Schedules Schema vs Example**: Schema declares an array (`PortSchedulesResponse`), but the Swagger example provides a single object dictionary.
   - **Case Inconsistency**: Schema property names are defined in `PascalCase` (`PlaceOfReceipt`, `SolutionNumber`), while request parameters and response examples are in `camelCase` (`placeOfReceipt`, `solutionNumber`).
   - **Missing Pagination Headers**: Query parameters document a server-generated `cursor`, but the Swagger defines zero response headers (`Next-Page`, `Current-Page`, or `Link`).
4. **Read-Only / Non-Transactional [CONFIRMED]**: Commercial Schedules is strictly read-only catalog and timetable data. It requires **no new persistent database tables or migrations**. A short-lived in-memory/Redis cache (15–60 min TTL) can optimize repeat route lookups.
5. **No Slot/Rate Guarantee [CONFIRMED]**: Schedule availability indicates estimated operational feasibility only. It does not imply slot allocation, equipment release, vessel capacity, or commercial quotation validity.

---

## 2. Official MSC Swagger Endpoint Analysis

**Base Gateway Server**: `https://portal.api.msc.com/dpo/commercialschedule/v1`

```mermaid
graph LR
    subgraph MSC Commercial Schedules v1.0
        EP1["GET /point-to-point-routes"]
        EP2["GET /vessel-schedules"]
        EP3["GET /port-schedules"]
    end
    EP1 -->|Pre-booking Routing| Forwarder1[Routing & Transit Times]
    EP2 -->|Vessel Timetables| Forwarder2[Vessel Cut-offs & Proformas]
    EP3 -->|Port Calls| Forwarder3[Port Congestion & Arrivals]
```

---

### 2.1 Endpoint 1: `GET /point-to-point-routes`

#### Purpose & Business Use Case [CONFIRMED]
Provides pre-booking routing options between an origin and destination. Each route solution outlines transport legs, transport modes, vessel identifiers, estimated departure/arrival dates, intermediate port calls, total transit time, and container cut-off times.
- **Freight Forwarder Value in LogisticsHQ**: Allows logistics coordinators to compare direct vs. transshipment options, estimate end-to-end transit times, evaluate carrier cut-off dates, and prefill origin/destination/vessel details into preliminary RFQs.

#### Parameters Specification [CONFIRMED]

| Parameter | In | Required | Type / Constraints | Description |
|---|---|---|---|---|
| `placeOfReceipt` | query | **Conditional\*** | `string`, 5 chars, pattern `^[A-Z]{2}[A-Z2-9]{3}$` | Origin UN/LOCODE (e.g. `INNSA`). \*Mandatory if `cursor` is omitted. |
| `placeOfDelivery` | query | **Conditional\*** | `string`, 5 chars, pattern `^[A-Z]{2}[A-Z2-9]{3}$` | Destination UN/LOCODE (e.g. `DEHAM`). \*Mandatory if `cursor` is omitted. |
| `departureStartDate` | query | Optional | `string` (date `YYYY-MM-DD`) | Earliest departure date. Cannot be mixed with arrival date filters. |
| `departureEndDate` | query | Optional | `string` (date `YYYY-MM-DD`) | Latest departure date. Cannot be mixed with arrival date filters. |
| `arrivalStartDate` | query | Optional | `string` (date `YYYY-MM-DD`) | Earliest arrival date. Cannot be mixed with departure date filters. |
| `arrivalEndDate` | query | Optional | `string` (date `YYYY-MM-DD`) | Latest arrival date. Cannot be mixed with departure date filters. |
| `maxTranshipment` | query | Optional | `integer` (int32, min 0) | Maximum transshipments allowed. Setting `0` requests direct routes only; values > 0 are ignored by provider. |
| `receiptTypeAtOrigin` | query | Optional | `string`, enum: `CY`, `SD`, `CFS` | Service type at origin (Container Yard, Store Door, Freight Station). |
| `deliveryTypeAtDestination`| query | Optional | `string`, enum: `CY`, `SD`, `CFS` | Service type at destination. |
| `limit` | query | Optional | `integer` (int32, min 1, default 100) | Max solutions to return. |
| `cursor` | query | Optional | `string`, maxLen 1024 | Server-generated pagination cursor from previous response. |
| `cargoType` | query | Optional | `string` | Mentions `DRY` and `REEFER` in description; default `DRY`. |

#### Validation & Conflict Rules [CONFIRMED]
- Mixing departure dates (`departureStartDate`/`departureEndDate`) with arrival dates (`arrivalStartDate`/`arrivalEndDate`) results in HTTP 400 Bad Request.
- `placeOfReceipt` and `placeOfDelivery` are strictly required unless a valid `cursor` is provided.
- `maxTranshipment` supports only direct (`0`) vs non-direct filtering.

#### Response Structure [CONFIRMED vs INFERENCE]
- **Schema**: Points to `PointToPointResponse`.
- **Top-Level Properties**:
  - `solutionNumber` (`int32`): Unique identifier for the routing solution.
  - `placeOfReceipt` (`Place`): Location (UN/LOCODE, facility code, name) and estimated gate-in/departure datetime.
  - `placeOfDelivery` (`Place`): Location and estimated arrival/delivery datetime.
  - `transitTime` (`float64`): Total transit time in days.
  - `legs` (`[]Leg`): Individual transport segments containing:
    - `sequenceNumber` (`int32`): 1-indexed leg sequence.
    - `transport` (`Transport`): Mode (`VESSEL`, `RAIL`, `BARGE`, `TRUCK`), vessel details (`vesselIMONumber`, `name`, `callSign`), import/export voyage numbers, universal voyage references, and service partner names.
    - `departure` / `Arrival` (`Place`): Port of loading and discharge datetimes.
    - `intermediateCalls` (`[]TransportCall`): Intermediate transshipment calls along the voyage leg.
  - `cutOffTimes` (`[]CutOffTime`): Latest container gate-in, VGM, and shipping instructions submission datetimes.

---

### 2.2 Endpoint 2: `GET /vessel-schedules`

#### Purpose & Business Use Case [CONFIRMED]
Retrieves the commercial timetable of a vessel or carrier service loop over a defined time window.
- **Freight Forwarder Value in LogisticsHQ**: Allows logistics coordinators to inspect upcoming vessel calls, determine cargo cut-off deadlines, track vessel rotations across regional loops, and verify scheduled arrivals at transshipment hubs.

#### Parameters Specification [CONFIRMED]

| Parameter | In | Required | Type / Constraints | Description |
|---|---|---|---|---|
| `vesselIMONumber` | query | Optional | `string`, 7–8 digits, pattern `^\d{7,8}$` | IMO ship identification number (e.g. `9321483`). |
| `vesselName` | query | Optional | `string`, maxLen 50, pattern `^\S(?:.*\S)?$` | Vessel name (non-unique; combine with IMO where possible). |
| `carrierServiceCode` | query | Optional | `string`, maxLen 11 | Carrier service loop code (e.g. `KC` or `FE1`). |
| `universalServiceReference` | query | Optional | `string`, 8 chars, pattern `^SR\d{5}[A-Z]$` | DCSA Universal Service Reference (e.g. `SR10066M`). |
| `carrierVoyageNumber` | query | Optional | `string`, maxLen 50 | Voyage reference (matched against import and export voyage). |
| `universalVoyageReference` | query | Optional | `string`, maxLen 5, pattern `^\d{2}[0-9A-Z]{2}[NEWSR]$`| DCSA Universal Voyage Reference (e.g. `2201N`). |
| `UNLocationCode` | query | Optional | `string`, 5 chars, pattern `^[A-Z]{2}[A-Z2-9]{3}$` | Port filter (returns entire voyage touching this port). |
| `facilitySMDGCode` | query | Optional | `string`, maxLen 6 | Terminal facility SMDG code (e.g. `APM`, `MCT`). |
| `vesselOperatorCarrierCode`| query | Optional | `string`, maxLen 10 | SCAC or SMDG operator code (e.g. `MSCU`, `MAEU`). |
| `startDate` | query | Optional | `string` (date `YYYY-MM-DD`) | Default: **3 months prior** to current date. |
| `endDate` | query | Optional | `string` (date `YYYY-MM-DD`) | Default: **6 months after** current date. |
| `limit` | query | Optional | `integer` (int32, min 1, default 100) | Maximum service schedules to return. |
| `cursor` | query | Optional | `string`, maxLen 1024 | Pagination cursor. |

#### Response Structure [CONFIRMED vs INFERENCE]
- **Declared Schema**: `CommercialVesselScheduleResponse` declaring `schedules: []CommercialServiceSchedule`.
- **Each Schedule contains**:
  - `carrierServiceName` (`string`), `carrierServiceCode` (`string`), `universalServiceReference` (`string`).
  - `vesselSchedules` (`[]CommercialVesselSchedule`):
    - `vessel` (`Vessel`): Name, IMO number, call sign, flag state.
    - `isDummyVessel` (`bool`): True when vessel assignment is provisional/unassigned.
    - `transportCalls` (`[]CommercialTransportCall`): Sequence of port calls including:
      - `transportCallReference`, `carrierImportVoyageNumber`, `carrierExportVoyageNumber`.
      - `location` (`TransportCallLocation`): UN/LOCODE, facility code, location name.
      - `timestamps` (`[]CommercialTimestamp`): Arrival (`ARRI`) and Departure (`DEPA`) datetimes classified as Planned (`PLN`), Estimated (`EST`), or Actual (`ACT`).
      - `cutOffTimes` (`[]VesselScheduleCutOffTime`): Gate-in cut-off, documentation cut-off.

---

### 2.3 Endpoint 3: `GET /port-schedules`

#### Purpose & Business Use Case [CONFIRMED]
Retrieves all vessel calls scheduled to arrive or depart at a designated port from a given calendar date onward.
- **Freight Forwarder Value in LogisticsHQ**: Gives forwarders local visibility into port congestion, scheduled vessel berthing, terminal-specific call sequences, and export dispatch planning.

#### Parameters Specification [CONFIRMED]

| Parameter | In | Required | Type / Constraints | Description |
|---|---|---|---|---|
| `UNLocationCode` | query | **Conditional\*** | `string`, 5 chars, pattern `^[A-Z]{2}[A-Z2-9]{3}$` | Target port UN/LOCODE (e.g. `LVRIX`, `INNSA`). \*Mandatory if `cursor` omitted. |
| `date` | query | **Conditional\*** | `string` (date `YYYY-MM-DD`) | Reference date for arrivals/departures. \*Mandatory if `cursor` omitted. |
| `limit` | query | Optional | `integer` (int32, min 1, default 100) | Max port schedule entries to return. |
| `cursor` | query | Optional | `string`, maxLen 1024 | Pagination cursor. |

#### Response Structure [CONFIRMED vs INFERENCE]
- **Declared Schema**: `PortSchedulesResponse` declaring an array of `PortSchedule`.
- **Properties**:
  - `location` (`PortScheduleLocation`): UN/LOCODE and location name.
  - `vesselSchedules` (`[]PortScheduleVesselSchedule`):
    - `vessel` (`PortScheduleVessel`): Name and IMO number.
    - `servicePartners` (`PortScheduleServicePartner`): Service name, import voyage, export voyage.
    - `timestamps` (`[]PortScheduleTimestamp`): Scheduled events (`ARRI`/`DEPA`) with event classifier code (`PLN`/`EST`/`ACT`).

---

## 3. Investigation of Existing LogisticsHQ Architecture

The existing LogisticsHQ codebase was audited to identify exact integration anchors:

```mermaid
graph TD
    Client["CarrierHTTPClient (httpclient/client.go)"] --> Adapter["MscAdapter (adapters/msc.go)"]
    Adapter --> Registry["AdapterRegistry (adapters/registry.go)"]
    Registry --> Service["CarrierService (service/service.go)"]
    Service --> Handler["CarrierHandler (transport/handler.go)"]
    Handler --> Router["Chi Router (internal/server/routes.go)"]
    DB[(MySQL carrier_integrations)] --> Config["GetIntegrationConfig (carrier/config.go)"]
    Config --> Service
```

### 3.1 Relevant Existing Files & Functions [CONFIRMED]

| Architectural Component | File Path | Key Functions / Responsibilities |
|---|---|---|
| **MSC Adapter** | [backend/internal/carrier/adapters/msc.go](file:///Users/sachinwaghmare/go/src/freel-project/backend/internal/carrier/adapters/msc.go) | `NewMscAdapter()`, `getBaseURL()`, `getSubscriptionKey()`, `getHTTPClient()`, `buildHeaders()`, `TestConnection()`, `GetTracking()`, `CreateBooking()`, `GetBooking()`, `AmendBooking()`, `CancelBooking()`. |
| **Shared Adapter Interface** | [backend/internal/carrier/adapters/adapter.go](file:///Users/sachinwaghmare/go/src/freel-project/backend/internal/carrier/adapters/adapter.go) | `CarrierAdapter` interface defining capabilities and operational contracts. |
| **Base Adapter Scaffold** | [backend/internal/carrier/adapters/base.go](file:///Users/sachinwaghmare/go/src/freel-project/backend/internal/carrier/adapters/base.go) | Default fallback implementations returning `NewCapabilityNotImplementedError`. |
| **Adapter Registry** | [backend/internal/carrier/adapters/registry.go](file:///Users/sachinwaghmare/go/src/freel-project/backend/internal/carrier/adapters/registry.go) | Singleton registry resolving adapters by SCAC (`MSCU`) and code (`MSC`). |
| **Resilient HTTP Client** | [backend/internal/carrier/adapters/httpclient/client.go](file:///Users/sachinwaghmare/go/src/freel-project/backend/internal/carrier/adapters/httpclient/client.go) | Redacts `Ocp-Apim-Subscription-Key`, generates `X-Correlation-ID`, handles exponential backoff for 429/5xx. |
| **Tenant Credentials & AES** | [backend/internal/carrier/config.go](file:///Users/sachinwaghmare/go/src/freel-project/backend/internal/carrier/config.go) | Decrypts `encrypted_credentials` using `CARRIER_ENCRYPTION_KEY` scoped by `org_id`. |
| **Carrier Service Layer** | [backend/internal/carrier/service/service.go](file:///Users/sachinwaghmare/go/src/freel-project/backend/internal/carrier/service/service.go) | Multi-tenant authorization, credentials resolution, adapter dispatch, and audit logging. |
| **HTTP Transport & Routes** | [backend/internal/carrier/transport/handler.go](file:///Users/sachinwaghmare/go/src/freel-project/backend/internal/carrier/transport/handler.go) | Handles HTTP endpoints under `/api/v1/carrier-integrations/...`. |
| **Server Route Registration** | [backend/internal/server/routes.go](file:///Users/sachinwaghmare/go/src/freel-project/backend/internal/server/routes.go) | Mounts carrier endpoints under Chi router. |
| **Database Schema Baseline** | [backend/internal/database/migrations/078_carrier_integrations_architecture.sql](file:///Users/sachinwaghmare/go/src/freel-project/backend/internal/database/migrations/078_carrier_integrations_architecture.sql) | Defines `carriers`, `carrier_providers`, `carrier_integrations`. |
| **Frontend Service Client** | [frontend/src/services/carrierIntegrationsService.js](file:///Users/sachinwaghmare/go/src/freel-project/frontend/src/services/carrierIntegrationsService.js) | Axios client for carrier integration APIs. |

---

## 4. Integration Boundaries & Architectural Recommendation

### 4.1 Boundary Evaluation: Extending Existing Adapter vs. Creating New Service [INFERENCE]

| Approach | Architecture Description | Pros | Cons | Recommendation |
|---|---|---|---|---|
| **Option A: Extend Existing `MscAdapter` (Recommended)** | Add `CapCommercialSchedules` capability to `MscAdapter`. Reuse `getHTTPClient`, `buildHeaders`, and subscription key handling. Add schedule methods to `CarrierAdapter` with no-op stubs in `BaseAdapter`. | - 100% code reuse of MSC APIM auth, URL resolution, and client.<br>- Zero duplication of carrier credentials.<br>- Preserves unified adapter registry. | Modestly expands `CarrierAdapter` interface. | **ACCEPTED (Standard Pattern)** |
| **Option B: Separate Schedule Service & Adapter** | Create a standalone `MscSchedulesAdapter` and independent `schedules` package. | Isolates schedule code into an independent package. | - Duplicates MSC credentials decryption and client logic.<br>- Violates single-carrier-adapter architectural rule.<br>- Inconsistent with existing tracking/booking pattern. | **REJECTED** |
| **Option C: Secondary Interface via Type Assertion** | Define `CommercialSchedulesAdapter` interface that `MscAdapter` optionally implements; service type-asserts at runtime. | Keeps `CarrierAdapter` interface untouched. | Introduces runtime interface casts; less discoverable than `HasCapability()`. | **REJECTED** |

### 4.2 Detailed Recommendation: Single Extended Adapter
We recommend **Option A**:
1. In `backend/internal/carrier/domain/enums.go`, add:
   ```go
   CapCommercialSchedules Capability = "COMMERCIAL_SCHEDULES"
   ```
2. In `backend/internal/carrier/adapters/msc.go`, add `CapCommercialSchedules` to `Capabilities` and declare production schedules base URL:
   ```go
   MSCSchedulesProductionBaseURL = "https://portal.api.msc.com/dpo/commercialschedule/v1"
   ```
3. In `backend/internal/carrier/adapters/adapter.go`, declare 3 schedule query methods:
   - `GetPointToPointRoutes(...)`
   - `GetVesselSchedules(...)`
   - `GetPortSchedules(...)`
4. In `backend/internal/carrier/adapters/base.go`, provide default fallback implementations returning `NewCapabilityNotImplementedError`.

---

## 5. Investigation of Swagger Inconsistencies & Unresolved Questions

### A. API Version Mismatch [CONFIRMED]
- **Discrepancy**: The Swagger server URL is `https://portal.api.msc.com/dpo/commercialschedule/v1`. However, the description of `/point-to-point-routes` states:  
  `"The GET /v1.1/point-to-point-routes endpoint can be implemented independently..."`
- **Impact**: Requesting `/v1.1/point-to-point-routes` against a `/v1` base URL results in a 404 Not Found if MSC's gateway router maps only `/v1`.
- **Resolution Strategy [INFERENCE]**: Default to the configured base path `/dpo/commercialschedule/v1/point-to-point-routes`. Provide an environment variable override (`MSC_SCHEDULES_BASE_URL`) to allow seamless switching if MSC confirms `/v1.1` in UAT.

### B. Point-to-Point Response Cardinality [CONFIRMED]
- **Discrepancy**: The endpoint description emphasizes *"single or multiple estimated end-to-end route options... list of solutions returned"*, but the response schema defines a single `PointToPointResponse` object with `required: ["PlaceOfReceipt", "PlaceOfDelivery", "SolutionNumber", "TransitTime", "Legs"]`. The example also provides a single JSON object.
- **Impact**: In live production, MSC may return either a single JSON object `{...}` (when 1 solution matches) or a JSON array of solutions `[{...}, {...}]`.
- **Resolution Strategy [INFERENCE]**: Implement a **Dual-Format JSON Decoder** in the Go adapter (similar to `DualFormatResponseDecoder` in MSC tracking) that sniffs whether the incoming response token starts with `{` or `[`, normalizing both into a slice `[]PointToPointRouteSolution`.

### C. Vessel Schedule Response Structure [CONFIRMED]
- **Discrepancy**: Schema `CommercialVesselScheduleResponse` defines an object with a `"schedules"` property:
  ```json
  { "type": "object", "properties": { "schedules": { "type": "array", "items": { "$ref": "#/components/schemas/CommercialServiceSchedule" } } } }
  ```
  However, the official Swagger example provides an unwrapped service schedule object at the root:
  ```json
  { "carrierServiceName": "INDIAN OCEAN RELAY SERVICE 3", "carrierServiceCode": "KC", "universalServiceReference": "SR10066M", "vesselSchedules": [...] }
  ```
- **Impact**: Unmarshaling strictly into a struct expecting `{"schedules": [...]}` fails with zero records if MSC returns an unwrapped object or a raw array.
- **Resolution Strategy [INFERENCE]**: The Go response normalizer must accept all 3 potential shapes:
  1. `{"schedules": [...]}`
  2. A single unwrapped `CommercialServiceSchedule` object.
  3. A top-level array `[]CommercialServiceSchedule`.

### D. Property Casing Discrepancy (PascalCase vs camelCase) [CONFIRMED]
- **Discrepancy**:
  - `PointToPointResponse` schema declares `PlaceOfReceipt`, `SolutionNumber`, `TransitTime`, `Legs` (PascalCase).
  - Request query parameters declare `placeOfReceipt`, `placeOfDelivery`, `maxTranshipment` (camelCase).
  - Swagger response examples use `placeOfReceipt`, `solutionNumber`, `transitTime`, `legs` (camelCase).
  - `CommercialVesselSchedule` and `PortSchedule` schemas declare `vesselSchedules`, `transportCalls`, `isDummyVessel` (camelCase).
- **Resolution Strategy [INFERENCE]**: Standard Go `json.Unmarshal` provides case-insensitive struct field matching by default. Domain structs will define idiomatic Go field names (e.g. `PlaceOfReceipt`, `TransitTimeDays`) with standard camelCase json tags (`json:"placeOfReceipt"`), ensuring compatibility regardless of whether the carrier serializes in PascalCase or camelCase.

### E. Cargo Type Missing Formal Enum [CONFIRMED]
- **Discrepancy**: Description states: *"Possible values: DRY and REEFER. The default value is DRY."* But `cargoType` schema is defined simply as `"type": "string"` without an `enum: ["DRY", "REEFER"]`.
- **Resolution Strategy [INFERENCE]**: Enforce strict client-side validation in LogisticsHQ domain models (`domain.CargoTypeDry = "DRY"`, `domain.CargoTypeReefer = "REEFER"`). Reject unsupported values before calling MSC.

### F. Authentication Implementation [CONFIRMED]
- **Discrepancy**: Swagger documents both `apiKeyHeader` (`Ocp-Apim-Subscription-Key` in header) and `apiKeyQuery` (`subscription-key` in query string).
- **Security Rule [CONFIRMED]**: **Always use the HTTP Header**. Placing API keys in query parameters exposes secrets in web server access logs, browser history, reverse proxy logs, and CloudWatch metrics. Do not implement OAuth2 or Bearer token authentication as it is not part of this specification.

### G. Other Missing Information [UNCONFIRMED]
- **Rate Limits**: Swagger documents no HTTP 429 response, rate limit headers (`X-RateLimit-*`), or burst allowances.
- **Response Headers**: Zero response headers are defined in Swagger despite query parameter `cursor` referencing pagination state.
- **Cursor Expiration**: Cursor TTL is completely undocumented (e.g. 5 minutes vs 24 hours).
- **UAT Endpoint**: Official Swagger lists only production gateway `https://portal.api.msc.com/dpo/commercialschedule/v1`. No public sandbox URL is provided.

---

## 6. Database and Caching Assessment

### 6.1 Database Assessment [CONFIRMED]
- **No New Tables or Migrations**: Commercial Schedules is external catalog data that fluctuates frequently. Storing schedules permanently in MySQL would introduce stale data, high storage overhead, and complex synchronization logic without operational benefit.
- **Integration Reference Linkage**: When a user selects a route or vessel schedule to prefill an RFQ or quotation, standard port codes (`INNSA`, `DEHAM`), carrier SCAC (`MSCU`), vessel names, and voyage references are stored in existing columns on `rfqs` and `quotations`.

### 6.2 Caching Assessment [INFERENCE]
- **Is Caching Useful?** Yes. Schedules between popular port pairs (e.g. `INNSA` to `DEHAM`) do not change minute-by-minute. Caching prevents redundant calls to MSC and protects against API rate limiting.
- **Cache Candidate**: Output of `GET /point-to-point-routes` and `GET /port-schedules`.
- **Multi-Tenant Sharing**: **Safe**. Schedule timetables are public shipping line information. The data does not contain tenant-specific margins, customer IDs, or pricing.
- **Cache Key Formulation**: Must incorporate all query parameters:
  `msc:schedules:p2p:{origin}:{dest}:{depStart}:{depEnd}:{arrStart}:{arrEnd}:{tranship}:{cargoType}:{limit}`
- **TTL Recommendation**:
  - Point-to-Point Routes: **30 minutes**.
  - Vessel Schedules: **60 minutes**.
  - Port Schedules: **15 minutes** (more dynamic due to port call updates).
- **Cursor Handling**: If `cursor` is present, bypass cache or key strictly by `cursor` string (`msc:schedules:cursor:{cursor}`).

---

## 7. Security and Reliability Assessment

1. **Tenant Isolation [CONFIRMED]**:
   - Each tenant uses its own encrypted `Ocp-Apim-Subscription-Key` stored in `carrier_integrations` for Org ID.
   - Tenant A cannot use Tenant B's credentials to query schedules.
2. **Role-Based Access Control (RBAC) [CONFIRMED]**:
   - Schedule queries require `RFQS.READ` or `SHIPMENTS.READ` permissions.
   - Operations, Pricing, Sales, and Admin roles can query schedules; external customers are restricted to published quotes.
3. **Secret Redaction [CONFIRMED]**:
   - `Ocp-Apim-Subscription-Key` is redacted by `CarrierHTTPClient` in all debug logs and audit trails.
4. **Resilience & Timeouts [CONFIRMED]**:
   - Standard 15-second client timeout.
   - Read-only GET requests can safely retry up to 2 times on HTTP 429 or 5xx with exponential backoff (250ms initial).
5. **Circuit Breaker / Unavailable Handling [CONFIRMED]**:
   - If MSC gateway returns 500/503 or times out, the backend gracefully returns an integration error: `MSC Commercial Schedules API is temporarily unreachable`.

---

## 8. Proposed LogisticsHQ User Experience

Without implementing code, the recommended UX within LogisticsHQ:

```mermaid
graph TD
    Nav[Sidebar: Carrier Operations] --> Main[MSC Commercial Schedules Workspace]
    Main --> Tab1[Tab 1: Point-to-Point Routes]
    Main --> Tab2[Tab 2: Vessel Schedules]
    Main --> Tab3[Tab 3: Port Schedules]
    
    Tab1 --> Search1[Search: Origin, Destination, Departure Date, Direct Only]
    Search1 --> Results1[Routing Cards: Transit Days, Legs, Cut-offs]
    Results1 --> Action1[Button: Prefill New RFQ]

    Tab2 --> Search2[Search: Vessel IMO / Name, Voyage Number, Service Loop]
    Search2 --> Results2[Vessel Timetable: Rotation, Port Calls, ATA/ETA/ETD]

    Tab3 --> Search3[Search: Port UN/LOCODE, From Date]
    Search3 --> Results3[Port Schedule Board: Expected Arrivals & Departures]
```

### Critical Operational Boundary [CONFIRMED]:
- Schedule search results **must not** display "Guaranteed Booking" or "Confirmed Capacity".
- Selecting a schedule allows one-click **prefilling of an RFQ draft** in the RFQ module. It does not bypass RFQ pricing, carrier contract verification, or commercial approval.

---

## 9. Implementation Dependency Sequence

When approved to begin implementation, the phases must execute in the following strict order:

```text
Phase 1: Domain Foundation & Models
         └── Define Go structs for PointToPoint, VesselSchedule, PortSchedule, Leg, Transport, CutOffTime.
         └── Implement Dual-Format JSON Decoder for cardinality mismatches.

Phase 2: Adapter Implementation
         └── Extend MscAdapter with CapCommercialSchedules.
         └── Implement GetPointToPointRoutes, GetVesselSchedules, GetPortSchedules.
         └── Unit tests with mock HTTP server covering 200, 400, 500, pagination, and casing.

Phase 3: Backend Service & Handler
         └── Add schedule methods to CarrierService with RBAC and tenant credential resolution.
         └── Register GET endpoints in Chi router under /api/v1/carrier-integrations/{id}/schedules/...

Phase 4: Frontend Integration
         └── Create carrierSchedulesService.js.
         └── Build Commercial Schedules workspace with Tabs: Routes, Vessel Schedules, Port Schedules.
         └── Implement prefill action into RFQ creation drawer.

Phase 5: Verification & End-to-End Testing
         └── Execute integration test suite and frontend unit tests.
```

---

## 10. Risks, Blockers & Questions Requiring MSC Confirmation

### Critical Blockers Before Live Production Traffic:
1. **Lack of Official MSC Sandbox for Schedules [BLOCKER]**:
   - *Status*: UNCONFIRMED.
   - *Detail*: Swagger specifies only production endpoint `https://portal.api.msc.com/dpo/commercialschedule/v1`. Live testing without an active sandbox or verified credentials cannot hit external MSC servers. Mock testing will be required for automated CI.

### Questions for MSC Technical Support:
1. **Response Cardinality**: Does `GET /point-to-point-routes` return a single JSON object or a JSON array when multiple route solutions match?
2. **Vessel Schedule Root Key**: Does `GET /vessel-schedules` return `{"schedules": [...]}` as declared in the schema, or an unwrapped object as shown in the Swagger example?
3. **Cursor Header Name**: Which HTTP response header delivers the server-generated pagination cursor (`Next-Page`, `Cursor`, or RFC 5988 `Link`)?
4. **API Version Path**: Should clients call `/dpo/commercialschedule/v1/point-to-point-routes` or `/v1.1/point-to-point-routes`?
5. **Rate Limits**: What are the tier limits and throttling parameters for the Commercial Schedules subscription key?

---

## 11. Audit Classification Summary

| Item | Classification | Source / Justification |
|---|---|---|
| Server URL `https://portal.api.msc.com/dpo/commercialschedule/v1` | **CONFIRMED** | Stated in Swagger `servers[0].url` |
| Subscription Key Header `Ocp-Apim-Subscription-Key` | **CONFIRMED** | Stated in Swagger `securitySchemes.apiKeyHeader` |
| Shared `CarrierAdapter` & `MscAdapter` extension | **CONFIRMED** | Verified in `backend/internal/carrier/adapters/msc.go` |
| No new MySQL tables required | **CONFIRMED** | Read-only timetable catalog data |
| Schema PascalCase vs Example camelCase mismatch | **CONFIRMED** | Detected via Swagger AST comparison |
| Schema Array vs Example Object in Port Schedules | **CONFIRMED** | Detected via Swagger AST comparison |
| Dual-Format JSON Decoder recommendation | **INFERENCE** | Proven pattern from MSC tracking/booking |
| Short-term in-memory cache recommendation | **INFERENCE** | Best practice to protect carrier rate limits |
| Absence of public MSC sandbox URL | **UNCONFIRMED** | Not declared in Swagger; requires MSC confirmation |
| Cursor delivery header name | **UNCONFIRMED** | Missing from Swagger response definitions |
| Live gateway rate limits | **UNCONFIRMED** | Missing from Swagger documentation |
