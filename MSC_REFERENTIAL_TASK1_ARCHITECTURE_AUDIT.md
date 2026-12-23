# MSC REFERENTIAL API — TASK 1: ARCHITECTURE & SWAGGER AUDIT

**Document Status:** Final Audit Deliverable  
**Task:** Task 1 — Architecture & Swagger Audit  
**Integration Module:** MSC Referential API v1.0  
**Target Platform:** LogisticsHQ Carrier Platform  
**Audit Executed:** November 2026  
**Auditor:** LogisticsHQ Core Architecture & Engineering Team  
**Scope:** Strictly Audit and Blueprint Only. No code, schema, configuration, or environment changes were made.

---

## 1. Executive Summary

The objective of Task 1 is to execute an exhaustive technical audit of the **MSC Referential API (v1.0)** OpenAPI 3.0.1 specification and evaluate its integration requirements into the existing LogisticsHQ platform. LogisticsHQ already integrates MSC across four major capability domains:
1. Commercial Schedules (`GET /v2/schedules`)
2. Operational Schedules (`GET /v1/operational-schedules`)
3. DCSA Just-in-Time (JIT) Port Call Optimization (`GET /v1/jit-events`, `POST /v1/timestamps`)
4. Contract Rates (`GET /dpo/quooffer/v1/mscOffer`)

The **MSC Referential API** provides master data lookup services covering four key logistical domains:
1. **Equipment Activity Codes:** DCSA event mapping and EDI status cross-referencing for container movement milestones.
2. **Vessels:** Vessel registry details, IMO numbers, international call signs, and active service statuses.
3. **UN Location Codes (UN/LOCODE):** Standardized 5-character country and location definitions with geographical classification.
4. **Harmonized System (HS) Codes:** Standardized 6-digit WCO commodity tariff classifications and descriptions.

### Primary Audit Conclusions
- **Authentication Alignment:** The Referential API uses Azure API Management (APIM) standard authentication via `Ocp-Apim-Subscription-Key` (in header) and alternatively `subscription-key` (in query). LogisticsHQ's existing credential vault, provider architecture, and `CarrierHTTPClient` already support this header natively.
- **Specification Quality & Defect Warning:** The MSC Swagger document contains multiple critical quality defects and schema inconsistencies:
  - An empty `$ref: "#/components/schemas/"` in `/equipment-activity-codes` 200 response definition.
  - Casing mismatches between schema property definitions (camelCase) and 200 response examples (PascalCase).
  - Schema defines single object responses, whereas endpoint examples return JSON arrays (e.g., 98 equipment activity codes in an array), necessitating polymorphic parsing.
  - Parameter constraints that are not declared in OpenAPI parameter lists but enforced strictly at runtime (e.g., vessel search parameters are strictly mutually exclusive).
  - Type contradictions between query parameters (string IMO) and schema attributes (int32 IMO).
- **Data Lifecycle Strategy:**
  - *Equipment Activity Codes:* Highly static, finite catalog (~98 records). Best served by an automated cache or pre-seeded database table with periodic sync.
  - *Vessels, UN/LOCODE, HS Codes:* Millions of potential values globally. Best served by a **hybrid dynamic lookup with write-through local caching** to prevent MSC APIM daily quota exhaustion and minimize latency.
- **Implementation Readiness:** LogisticsHQ's architecture in `backend/internal/carrier` is completely prepared to integrate `CapReferential` through the established Adapter pattern, unified caching subsystem, and a dedicated tabbed React explorer in the frontend dashboard.

---

## 2. Complete Swagger Endpoint Inventory

The audited OpenAPI specification is titled **MSC Referential**, version **1.0**, OpenAPI version **3.0.1**, with server base URL `https://portal.api.msc.com/dpo/referential/v1`.

| # | Endpoint | HTTP Method | Operation ID | Tag | Description | Documented Parameters | Auth Schemes | Documented Status Codes |
|---|---|---|---|---|---|---|---|---|
| 1 | `/equipment-activity-codes` | `GET` | `GetEquipmentActivityCodes` | `EquipmentActivityCode` | Retrieves full catalog of equipment activity codes, DCSA setup, and EDI mapping standards. | None | `apiKeyHeader`, `apiKeyQuery` | 200 |
| 2 | `/vessels` | `GET` | `GetVessels` | `Vessel` | Returns vessel information by name, IMO number, or call sign. | `vesselName` (query, opt)<br>`vesselImoNumber` (query, opt)<br>`vesselCallSign` (query, opt) | `apiKeyHeader`, `apiKeyQuery` | 200, 400, 401, 403, 404, 429, 500 |
| 3 | `/unlocationcodes` | `GET` | `GetUNLocationCodes` | `UNLocationCode` | Returns UN/LOCODE reference details, country code, and location name. | `UNLocationCode` (query, req) | `apiKeyHeader`, `apiKeyQuery` | 200, 400, 401, 403, 404, 429, 500 |
| 4 | `/harmonizedsystemcodes` | `GET` | `GetHarmonizedSystemCodes` | `HarmonizedSystemCode` | Returns 6-digit Harmonized System commodity description and status. | `harmonizedSystemCode` (query, req) | `apiKeyHeader`, `apiKeyQuery` | 200, 400, 401, 403, 404, 429, 500 |

### Documented Security Definitions
```json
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
*Note:* Security is enforced globally via `[{"apiKeyHeader": []}, {"apiKeyQuery": []}]`. LogisticsHQ will strictly enforce the header-based `Ocp-Apim-Subscription-Key` mechanism to avoid leaking API credentials into HTTP request URLs, server access logs, proxy caches, or browser history.

---

## 3. Detailed Request and Response Contract Analysis

### 3.1 Operation 1: `GET /equipment-activity-codes`

- **HTTP Method:** `GET`
- **Path:** `/equipment-activity-codes`
- **Operation ID:** `GetEquipmentActivityCodes`
- **Parameters:** None.
- **Request Headers:**
  - `Ocp-Apim-Subscription-Key`: Required APIM subscription key.
  - `Accept`: `application/json`
- **Response Contract (200 OK):**
  - **Swagger Schema:** Contains a broken reference: `"schema": { "$ref": "#/components/schemas/" }`.
  - **Component Schema Definition (`components.schemas.equipmentActivityCode`):**
    ```json
    {
      "type": "object",
      "properties": {
        "description": { "type": "string", "example": "Discharged from vessel to terminal" },
        "glossary": { "type": "string", "example": "Discharged" },
        "dcsaSetup": { "$ref": "#/components/schemas/dcsaSetup" },
        "ediMappings": {
          "type": "array",
          "items": { "$ref": "#/components/schemas/ediMapping" }
        }
      }
    }
    ```
  - **Sub-schema `dcsaSetup`:**
    - `eventType` (string): Enum `[EQUIPMENT, SHIPMENT, TRANSPORT]`.
    - `eventClassifier` (string): Enum `[ACT, EST, PLN]`.
    - `transportMode` (string): Documented enum `[VESSEL, RAIL, TRACK, BARGE]`.
    - `facilityType` (string): Documented enum `[BOCR, CLOD, COFS, INTE, POTE, RAMF]`.
    - `equipmentStatus` (string): Documented enum `[AL, BB, CF, DN, DO, DP, E1, E2, E3, EP, ER, FB, FC, FD, FF, FI, FL, FP, FT, HM, LD, MA, MB, MD, MO, MT, NC, NE, NN, NR, OB, OD, OF, OK, OL, ON, OO, OP, OR, OS, OT, PA, PD, PL, PM, PR, PS, RB, RD, RE, RH, RL, RM, RN, RO, RQ, RR, RS, RT, S1, S2, SB, SC, SE, SL, SO, ST, TA, TB, TC, TD, TE, TF, TG, TH, TI, TJ, TK, TL, TM, TN, TO, TP, TR, TS, TT, TU, TV, TW, TX, TY, TZ, UR, WA, WC, WD, WN, WR, WT]`.
    - `shipmentStatus` (string): Documented enum `[RECE, CONF, ISSU, APPR, REJE, DROP, HOLD, RETU, INSP]`.
  - **Sub-schema `ediMapping`:**
    - `ediStandard` (string): Enum `[EDIFACT, X12]`. Example: `EDIFACT`.
    - `equipmentStatusCode` (string): Example: `1`.
  - **Actual Response Example in Swagger:**
    The example provides a **JSON array of 98 items** with **PascalCase** property names:
    ```json
    [
      {
        "Description": "Gate in empty to terminal",
        "Glossary": "Gate-in empty",
        "DcsaSetup": {
          "EventType": "EQUIPMENT",
          "EventClassifier": "ACT",
          "TransportMode": "TRUCK",
          "FacilityType": "POTE",
          "EquipmentStatus": "E1",
          "ShipmentStatus": null
        },
        "EdiMappings": [
          { "EdiStandard": "EDIFACT", "EquipmentStatusCode": "36" },
          { "EdiStandard": "X12", "EquipmentStatusCode": "I" }
        ]
      }
    ]
    ```

### 3.2 Operation 2: `GET /vessels`

- **HTTP Method:** `GET`
- **Path:** `/vessels`
- **Operation ID:** `GetVessels`
- **Query Parameters:**
  - `vesselName` (string, optional): Min length 1, max length 35. Example: `"MSC ARINA"`.
  - `vesselImoNumber` (string, optional): Min length 7, max length 8. Example: `"9147095"`.
  - `vesselCallSign` (string, optional): Min length 1, max length 10. Example: `"H8ZW"`.
- **Constraint (Runtime Enforced):** Only one query parameter is allowed per request. Providing combinations or none returns HTTP 400.
- **Response Contract (200 OK):**
  - Schema: `$ref: '#/components/schemas/vessel'`
  - Payload properties:
    - `vesselImoNumber` (integer format: int32, example `9147095`)
    - `vesselName` (string, example `"MSC ARINA"`)
    - `vesselFlag` (string, enum: `PA, LR, MH, HK, SG, CY, MT, BS, PT, BE, CH, IT, DK, NL, GB, US, CN, JP, KR, NO`, example `"PA"`)
    - `vesselCallSignNumber` (string, minLength 1, maxLength 10, example `"H8ZW"`)
    - `status` (string, enum: `Active, Inactive, Scrapped, Under Construction`, example `"Active"`)
- **Error Responses:**
  - `400 Bad Request`: `validationErrorResponse` with message `"Only one query parameter is allowed per request. Please don't provide a combination."`
  - `401 Unauthorized`: API key missing or invalid.
  - `403 Forbidden`: Call volume quota exhausted (`"Out of call volume quota. Quota will be replenished in 08:15:55."`).
  - `404 Not Found`: `"Vessel not found with the provided identifier"`.
  - `429 Too Many Requests`: Rate limit exceeded (`"Rate limit is exceeded. Try again in 1 seconds."`).
  - `500 Internal Server Error`: Unexpected server fault.

### 3.3 Operation 3: `GET /unlocationcodes`

- **HTTP Method:** `GET`
- **Path:** `/unlocationcodes`
- **Operation ID:** `GetUNLocationCodes`
- **Query Parameters:**
  - `UNLocationCode` (string, required): Min length 5, max length 5, regex `^[A-Z]{2}[A-Z2-9]{3}$`. Example: `"USNYC"`.
- **Response Contract (200 OK):**
  - Schema: `$ref: '#/components/schemas/UNLocationCode'`
  - Payload properties:
    - `UNLocationCode` (string, minLength 5, maxLength 5, example `"USNYC"`)
    - `countryCode` (string, minLength 2, maxLength 2, example `"US"`)
    - `locationCode` (string, minLength 3, maxLength 3, example `"NYC"`)
    - `locationName` (string, minLength 1, maxLength 100, example `"New York"`)
    - `status` (string, enum: `Active, Inactive, Scrapped, Under Construction`, example `"Active"`)
- **Error Responses:**
  - `400 Bad Request`: Validation failure on regex or length.
  - `401 / 403 / 429 / 500`: Standard APIM error responses.
  - `404 Not Found`: UN/LOCODE code not recognized.

### 3.4 Operation 4: `GET /harmonizedsystemcodes`

- **HTTP Method:** `GET`
- **Path:** `/harmonizedsystemcodes`
- **Operation ID:** `GetHarmonizedSystemCodes`
- **Query Parameters:**
  - `harmonizedSystemCode` (string, required): Min length 6, max length 6, regex `^[0-9]{6}$`. Example: `"010121"`.
- **Response Contract (200 OK):**
  - Schema: `$ref: '#/components/schemas/harmonizedSystemCode'`
  - Payload properties:
    - `harmonizedSystemCode` (string, minLength 6, maxLength 6, example `"010121"`)
    - `codeDescription` (string, minLength 1, maxLength 255, example `"Pure-bred breeding horses"`)
    - `status` (string, enum: `Active, Inactive, Scrapped, Under Construction`, example `"Active"`)
- **Error Responses:**
  - `400 Bad Request`: Format invalid (e.g., non-numeric or length != 6).
  - `401 / 403 / 429 / 500`: Standard APIM error responses.
  - `404 Not Found`: HS code not found.

---

## 4. Swagger Inconsistencies, Quality Issues & Unresolved Questions

A rigorous automated and manual examination of the MSC OpenAPI specification uncovered 12 distinct quality defects, contradictions, and undocumented runtime behaviors:

### 4.1 Critical Broken Reference
In `paths./equipment-activity-codes.get.responses.200.content.application/json.schema`, the `$ref` is specified as:
```json
"$ref": "#/components/schemas/"
```
The reference is truncated and does not name a schema. It should refer to `equipmentActivityCode` or an array thereof. A standard OpenAPI client generator will crash when parsing this file.

### 4.2 Property Casing Contradiction (PascalCase vs camelCase)
Across all schemas:
- Under `components.schemas.equipmentActivityCode`, properties are declared in **camelCase**: `description`, `glossary`, `dcsaSetup`, `ediMappings`.
- Under `paths./equipment-activity-codes.get.responses.200.content.application/json.example`, properties are serialized in **PascalCase**: `Description`, `Glossary`, `DcsaSetup`, `EdiMappings`, `EventType`, `TransportMode`.
- In `validationErrorResponse`, the error object has mixed casing: `property` (lowercase), `Value` (PascalCase), and `message` (lowercase).
- **Engineering Mandate:** The Go backend JSON deserializer must be case-insensitive or utilize custom unmarshaling tags supporting both casing styles.

### 4.3 Object vs. Array Polymorphic Response Shape
- For `/equipment-activity-codes`, the schema defines a single object, but the 200 example provides a **top-level array of 98 items**.
- For `/vessels`, `/unlocationcodes`, and `/harmonizedsystemcodes`, the schema and examples describe a single JSON object. However, in RESTful search endpoints (e.g. `/vessels?vesselName=MSC`), multiple matches may produce a JSON array.
- **Engineering Mandate:** The Go client must implement flexible polymorphic deserialization: if the response begins with `[`, parse as a slice; if `{`, parse as a single element slice or object.

### 4.4 Mutual Exclusivity of Vessel Search Parameters Undocumented in Parameters
- Query parameters `vesselName`, `vesselImoNumber`, and `vesselCallSign` are all marked `required: false`. There is no OpenAPI `oneOf` or condition declaring exclusivity.
- However, the 400 error example explicitly states:
  > *"Only one query parameter is allowed per request. Please don't provide a combination."*
- **Engineering Mandate:** Both frontend and backend validation must enforce that exactly one query parameter is supplied.

### 4.5 Type Contradiction for `vesselImoNumber`
- Query parameter `vesselImoNumber` is defined as `type: string` (`minLength: 7`, `maxLength: 8`).
- Schema property `components.schemas.vessel.properties.vesselImoNumber` is defined as `type: integer` (`format: int32`).
- **Engineering Mandate:** Model the IMO number in Go domain as a `string` (or handle numeric unmarshaling safely) to prevent 32-bit integer overflow, preserve leading zeroes, and match maritime IMO standard conventions (IMO numbers are 7 digits).

### 4.6 Property Name Discrepancy: `vesselCallSign` vs `vesselCallSignNumber`
- The query parameter is named `vesselCallSign`.
- The response property in `components.schemas.vessel` is named `vesselCallSignNumber`.

### 4.7 Typo in Transport Mode Enum
- Schema description for `dcsaSetup.transportMode` lists: `- VESSEL, - RAIL, - TRACK, - BARGE` (noting "TRACK").
- However, the actual example response contains 30 items with `"TransportMode": "TRUCK"` and zero occurrences of `"TRACK"`.

### 4.8 Composite Values in Enums Not Declared in Schema
- In `dcsaSetup.eventClassifier`, the schema lists `[ACT, EST, PLN]`. The example response contains composite values such as `"ACT/EST"`.
- In `dcsaSetup.facilityType`, the schema lists `[BOCR, CLOD, COFS, INTE, POTE, RAMF]`. The example response contains composite values such as `"DEPO/POTE"`.
- **Engineering Mandate:** Enums in Go domain models must not be strictly validated as rigid strings; unknown or composite string values must be accepted without failing deserialization.

### 4.9 Copy-Paste Artifact in 404 Error Descriptions
- The 404 response descriptions for both `/unlocationcodes` and `/harmonizedsystemcodes` literally state:
  > *"when the requested vessel is not found."*
- This confirms that MSC documentation engineers duplicated the `/vessels` endpoint specification without updating error strings.

### 4.10 Missing Error Status Codes for `/equipment-activity-codes`
- In the Swagger, `/equipment-activity-codes` documents *only* HTTP 200. It omits 400, 401, 403, 429, and 500 definitions, despite running through the identical Azure APIM gateway.

### 4.11 No Pagination Parameters
- None of the 4 endpoints document pagination parameters (`page`, `pageSize`, `limit`, `offset`, `cursor`).
- If an equipment activity code query returns all 98 items, does it ever paginate? For vessel searches by name (e.g., "MSC"), how does MSC handle hundreds of sister ships without pagination?

### 4.12 Strict APIM Quota vs Rate Limit Differentiation
- HTTP 403 response example: `"Out of call volume quota. Quota will be replenished in 08:15:55."`
- HTTP 429 response example: `"Rate limit is exceeded. Try again in 1 seconds."`
- **Engineering Mandate:** HTTP 429 represents a temporary burst throttle (eligible for exponential backoff retry). HTTP 403 represents a hard daily APIM volume exhaustion (must **not** be retried; must fast-fail and alert the administrator).

---

## 5. Existing Backend Architecture Findings

LogisticsHQ implements a clean, layered hexagonal/clean architecture in `backend/internal/carrier`:

```
backend/internal/carrier/
├── adapters/
│   ├── adapter.go          # CarrierAdapter interface definition
│   ├── base.go             # BaseAdapter with common auth, retry, HTTP utilities
│   ├── msc.go              # MSCAdapter implementing CarrierAdapter
│   └── httpclient/         # CarrierHTTPClient with rate-limiting & logging
├── domain/
│   ├── enums.go            # Capabilities, Carriers, Service Types
│   ├── credentials.go      # DecryptedCredentials with MSC headers
│   ├── contracts.go        # Commercial & Operational models
│   ├── jit.go              # DCSA JIT port call models
│   └── msc_contract_rates.go # Contract Rates models & JSON unmarshalers
├── repository/             # MySQL persistence & database access
├── service/
│   └── service.go          # Business orchestration layer
└── transport/
    └── handler.go          # Gin HTTP handler with RBAC and validation
```

### 5.1 Verification of Adapter Interface (`adapter.go`)
The `CarrierAdapter` interface defines carrier operations. To integrate the Referential API cleanly without breaking existing adapters, we will:
1. Define a capability constant in `domain/enums.go`:
   ```go
   CapReferential CarrierCapability = "REFERENTIAL"
   ```
2. Extend `CarrierAdapter` with dedicated referential methods:
   ```go
   GetEquipmentActivityCodes(ctx context.Context) ([]domain.EquipmentActivityCode, error)
   GetVessels(ctx context.Context, query domain.VesselQuery) ([]domain.Vessel, error)
   GetUNLocationCode(ctx context.Context, unLocode string) (*domain.UNLocationCode, error)
   GetHarmonizedSystemCode(ctx context.Context, hsCode string) (*domain.HarmonizedSystemCode, error)
   ```
3. Update `MSCAdapter` in `backend/internal/carrier/adapters/msc.go` to implement these methods and declare `CapReferential` in `SupportedCapabilities()`.

### 5.2 Verification of HTTP Client & Base Adapter (`base.go`)
- `CarrierHTTPClient` automatically handles header injection, redaction of sensitive credentials (`Ocp-Apim-Subscription-Key`), status code checking, and structured audit logging.
- `BaseAdapter.ExecuteRequest` supports configurable timeouts, retry backoff for network drops, and error translation into domain error types (`ErrCarrierValidation`, `ErrCarrierUnauthorized`, `ErrCarrierRateLimit`).

### 5.3 Carrier Capabilities Architecture
`domain/enums.go` currently defines:
- `CapCommercialSchedules`
- `CapOperationalSchedules`
- `CapJIT`
- `CapContractRates`

Adding `CapReferential = "REFERENTIAL"` integrates seamlessly with the carrier capabilities registry and permissions checks (`carrier_capabilities` table).

---

## 6. Existing Database and Model Findings

### 6.1 Database Schema Inspection (`backend/up_mysql.sql`)
Inspection of the current database migration script reveals:
- **Port/Location References:** Currently stored as unnormalized string fields in `shipments.origin_port`, `shipments.destination_port`, `rfqs.origin_port`, `schedules.departure_port`. There is **no dedicated `un_locations` table**.
- **Vessel References:** Stored as raw strings in `schedules.vessel_name`, `jit_port_calls.vessel_name`, `jit_port_calls.vessel_imo_number`. There is **no master `vessels` table**.
- **Commodity/HS Codes:** Stored as raw strings on cargo items (`rfq_items.hs_code`, `container_items.hs_code`). There is **no master `harmonized_system_codes` table**.
- **Equipment Activity Codes:** No storage exists. Currently, JIT events use hardcoded string constants.

### 6.2 Recommended Database Tables for Task 3
To enable robust caching, high performance, and offline search without draining MSC APIM quotas, Task 3 should introduce 4 lean relational cache tables:

```sql
-- 1. Equipment Activity Codes (Master Cache)
CREATE TABLE IF NOT EXISTS carrier_referential_equipment_activities (
    id BIGINT AUTO_INCREMENT PRIMARY KEY,
    carrier_id VARCHAR(50) NOT NULL DEFAULT 'MSC',
    activity_code VARCHAR(50) NOT NULL,
    description VARCHAR(255) NOT NULL,
    glossary VARCHAR(255),
    event_type VARCHAR(50),
    event_classifier VARCHAR(50),
    transport_mode VARCHAR(50),
    facility_type VARCHAR(50),
    equipment_status VARCHAR(50),
    shipment_status VARCHAR(50),
    edi_mappings JSON,
    raw_payload JSON,
    synced_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
    UNIQUE KEY uk_carrier_activity (carrier_id, activity_code)
);

-- 2. Vessel Reference Cache
CREATE TABLE IF NOT EXISTS carrier_referential_vessels (
    id BIGINT AUTO_INCREMENT PRIMARY KEY,
    carrier_id VARCHAR(50) NOT NULL DEFAULT 'MSC',
    vessel_imo_number VARCHAR(20) NOT NULL,
    vessel_name VARCHAR(100) NOT NULL,
    vessel_flag VARCHAR(10),
    vessel_call_sign VARCHAR(20),
    status VARCHAR(50),
    raw_payload JSON,
    synced_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
    UNIQUE KEY uk_carrier_vessel_imo (carrier_id, vessel_imo_number),
    KEY idx_vessel_name (vessel_name),
    KEY idx_call_sign (vessel_call_sign)
);

-- 3. UN/LOCODE Reference Cache
CREATE TABLE IF NOT EXISTS carrier_referential_unlocodes (
    id BIGINT AUTO_INCREMENT PRIMARY KEY,
    carrier_id VARCHAR(50) NOT NULL DEFAULT 'MSC',
    un_location_code VARCHAR(10) NOT NULL,
    country_code VARCHAR(5) NOT NULL,
    location_code VARCHAR(10) NOT NULL,
    location_name VARCHAR(150) NOT NULL,
    status VARCHAR(50),
    raw_payload JSON,
    synced_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
    UNIQUE KEY uk_carrier_unlocode (carrier_id, un_location_code),
    KEY idx_country_location (country_code, location_name)
);

-- 4. Harmonized System Codes Cache
CREATE TABLE IF NOT EXISTS carrier_referential_hs_codes (
    id BIGINT AUTO_INCREMENT PRIMARY KEY,
    carrier_id VARCHAR(50) NOT NULL DEFAULT 'MSC',
    hs_code VARCHAR(10) NOT NULL,
    code_description VARCHAR(500) NOT NULL,
    status VARCHAR(50),
    raw_payload JSON,
    synced_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
    UNIQUE KEY uk_carrier_hscode (carrier_id, hs_code),
    KEY idx_hs_code_prefix (hs_code)
);
```

---

## 7. Existing Frontend Architecture Findings

### 7.1 Router & Page Structure
In `frontend/src/App.jsx` and `frontend/src/layouts/AppShell/Sidebar.jsx`:
- Active carrier views include:
  - `/dashboard/schedules` (Commercial Schedules)
  - `/dashboard/operational-schedules` (Operational Schedules)
  - `/dashboard/jit` (DCSA JIT Port Calls)
  - `/dashboard/contract-rates` (MSC Contract Rates)
- Each page features a unified header pill switcher bar allowing instant navigation between carrier modules:
  ```jsx
  {
    tabs: [
      { id: 'commercial', label: 'Commercial Schedules', path: '/dashboard/schedules' },
      { id: 'operational', label: 'Operational Schedules', path: '/dashboard/operational-schedules' },
      { id: 'jit', label: 'JIT Port Calls', path: '/dashboard/jit' },
      { id: 'contract-rates', label: 'Contract Rates', path: '/dashboard/contract-rates' }
    ]
  }
  ```
- **Recommended Frontend Architecture:**
  - Add a 5th tab to the switcher: `{ id: 'referential', label: 'MSC Master Data', path: '/dashboard/referential' }`.
  - Add a corresponding navigation item to `Sidebar.jsx` under Carrier Operations.
  - Implement a dedicated view `frontend/src/pages/dashboard/Referential/` containing 4 sub-tabs:
    1. **Equipment Activity Codes:** Searchable, filterable data grid with DCSA status badges and EDI code pills.
    2. **Vessel Directory:** Search by Name, IMO, or Call Sign with exclusivity toggle, active status indicators, and flag rendering.
    3. **UN/LOCODE Lookup:** 5-character search with country flag, location breakdown, and interactive map preview.
    4. **Harmonized System (HS) Explorer:** 6-digit commodity search with description and quick-copy action for RFQs/Customs filings.

### 7.2 Design System & Styling Conventions
- Tailwind CSS with consistent UI component library:
  - `Card`, `Badge`, `Button`, `Input`, `Select`, `Table`
  - Lucide icons: `Ship`, `MapPin`, `Barcode`, `Activity`, `Layers`, `Search`, `RefreshCw`
- Light/Dark mode compatibility via standard theme tokens.

---

## 8. Authentication and Security Assessment

### 8.1 API Key Header vs. Query Parameter
- The MSC Swagger defines both `apiKeyHeader` (`Ocp-Apim-Subscription-Key`) and `apiKeyQuery` (`subscription-key`).
- **Audit Recommendation:** Strictly use `apiKeyHeader`.
  - Passing keys in query strings exposes credentials in proxy logs, browser history, browser extensions, and server access logs.
  - LogisticsHQ already injects `Ocp-Apim-Subscription-Key` via headers in `CarrierHTTPClient` and redacts it via `sensitiveHeaderRegex`.

### 8.2 Role-Based Access Control (RBAC)
In LogisticsHQ, referential data serves two purposes:
1. **Read Access:** Operational users (Freight Forwarders, Dispatchers, Customs Brokers, Viewers) require fast lookup access to UN/LOCODEs, HS codes, and vessels.
2. **Sync / Refresh Access:** Triggering manual sync from MSC consumes APIM quota and should be restricted to `ADMIN` or `CARRIER_MANAGER` roles.

Recommended internal permission gates:
- `referential:read`: Permitted for `ADMIN`, `DISPATCHER`, `OPERATOR`, `CARRIER_MANAGER`, `VIEWER`.
- `referential:sync`: Permitted strictly for `ADMIN`, `CARRIER_MANAGER`.

### 8.3 In-Memory & Secret Protection
- Credentials are encrypted at rest using AES-GCM-256 in `carrier_credentials`.
- Decrypted credentials remain ephemeral in memory during adapter calls.

---

## 9. Dataset-by-Dataset Integration Recommendations

| Dataset | Volume | Volatility | Primary Usage | Recommended Integration Strategy |
|---|---|---|---|---|
| **Equipment Activity Codes** | Very Low (~98 items) | Static (yearly DCSA updates) | Dropdown selection for milestone tracking, EDI translation | **Full Master Seed & Cache:** Fetch on startup or admin sync; persist all 98 items to DB and memory cache. Serve internal lookups 100% locally. |
| **Vessels** | High (~100,000+ active ships globally) | Low/Moderate (status, flags change) | Vessel tracking, schedule validation, port call verification | **Dynamic Lookup with Write-Through Cache:** Query MSC by IMO/Name/CallSign; cache positive matches locally (TTL 30 days). Fall back to local DB cache on MSC 429/403. |
| **UN/LOCODE** | High (~110,000 global locations) | Low (UN/CEFACT updates biannually) | Port and depot selection, customs declarations, route planning | **Dynamic Lookup with Write-Through Cache:** Query MSC by 5-char code; cache locally (TTL 60 days). Pre-seed top 500 major global ocean container ports. |
| **Harmonized System (HS)** | High (~6,000 6-digit WCO headings) | Very Low (WCO updates every 5 years) | Cargo classification, customs compliance, RFQ rate estimation | **Dynamic Lookup with Write-Through Cache:** Query MSC by 6-digit code; cache locally (TTL 90 days). Pre-seed common containerized commodities. |

---

## 10. Caching and Synchronization Strategy

To protect MSC APIM call quotas (which result in hard 24-hour lockouts on HTTP 403) and achieve sub-10ms lookup times:

```mermaid
flowchart TD
    Req[Client / Internal Service Request] --> CheckMem{Check In-Memory Cache}
    CheckMem -- Hit --> RetMem[Return Cached Data <1ms]
    CheckMem -- Miss --> CheckDB{Check Local MySQL Cache}
    CheckDB -- Hit & Fresh --> PopMem[Populate In-Memory Cache] --> RetDB[Return Data <10ms]
    CheckDB -- Miss or Stale --> CheckQuota{APIM Quota Available?}
    CheckQuota -- No (Circuit Open) --> RetStale{Stale DB Record Available?}
    RetStale -- Yes --> RetWarn[Return Stale Data with Warning]
    RetStale -- No --> RetErr[Return 429/503 Quota Depleted]
    CheckQuota -- Yes --> CallMSC[Call MSC Referential API]
    CallMSC -- 200 OK --> SaveDB[Persist to MySQL Cache]
    SaveDB --> PopMem2[Store In-Memory Cache] --> RetLive[Return Fresh Data]
    CallMSC -- 404 Not Found --> SaveNeg[Cache Negative 404 for 24h] --> Ret404[Return Not Found]
    CallMSC -- 403 / 429 --> TripCircuit[Trip Quota Circuit Breaker] --> RetErr
```

### Caching Implementation Guidelines
1. **Tier 1 (Memory):** In-process thread-safe cache (`sync.Map` or LRU) for high-frequency equipment activity codes and popular ports.
2. **Tier 2 (Relational Database):** MySQL tables storing parsed JSON and indexed search columns.
3. **Negative Caching:** Cache 404 responses for invalid UN/LOCODEs and HS codes with a 24-hour TTL to prevent repeated quota-draining requests for typos.
4. **Quota Circuit Breaker:** If MSC returns 403 (Quota Exceeded with replenishment timestamp), open the circuit breaker until the replenishment UTC time arrives.

---

## 11. Error-Handling and Resilience Strategy

| HTTP Status | Root Cause | Adapter Action | Internal API Return | User Feedback |
|---|---|---|---|---|
| **400 Bad Request** | Multiple vessel search params provided; invalid code format | Do not retry. Log validation failure. | `400 Bad Request` with field validation errors | "Please provide either Vessel Name, IMO Number, or Call Sign, not multiple." |
| **401 Unauthorized** | Expired or incorrect APIM subscription key | Log security alert. Do not retry. | `502 Bad Gateway` (Carrier Auth Failure) | "MSC API authentication failed. Please verify credentials." |
| **403 Forbidden** | Daily call volume quota depleted (`Replenished in HH:MM:SS`) | Do not retry. Open quota circuit breaker until replenishment time. Fall back to local DB cache if record exists. | `429 Too Many Requests` or `200 OK` (stale cache with warning) | "MSC master data quota depleted for today. Showing cached results." |
| **404 Not Found** | Code or vessel does not exist in MSC master registry | Cache 404 negative response for 24h. | `404 Not Found` | "No master record found matching this code." |
| **429 Too Many Requests** | Second-level rate limit burst exceeded | Exponential backoff retry (e.g. 1s, 2s) up to 2 attempts. | `429 Too Many Requests` if retries exhausted | "MSC server busy. Please retry in a few moments." |
| **500 Internal Error** | MSC APIM or backend failure | Single retry with 1s jitter. Fall back to local cache if available. | `502 Bad Gateway` | "Carrier service temporarily unavailable." |

---

## 12. Proposed Testing Strategy (Matrix)

To guarantee 100% test coverage and resilience across Tasks 2 through 6:

| Test Scope | Target Component | Test Description | Mock / Live Strategy |
|---|---|---|---|
| **Unit Tests** | `msc_referential_parser_test.go` | Parse PascalCase vs camelCase payloads; parse single object vs array; handle broken ref fixtures. | Static JSON fixtures matching MSC examples. |
| **Unit Tests** | `vessel_query_validation_test.go` | Verify mutual exclusivity of `vesselName`, `vesselImoNumber`, `vesselCallSign`. | Unit tests for query struct validation. |
| **Unit Tests** | `error_mapping_test.go` | Verify translation of APIM 400, 401, 403, 404, 429 into LogisticsHQ domain errors. | Mock HTTP server returning APIM errors. |
| **Integration Tests** | `carrier_referential_repository_test.go` | Verify MySQL CRUD, unique index conflicts, JSON column serialization, and cache TTL expiry. | Test MySQL container / SQLite in-memory. |
| **Integration Tests** | `referential_service_test.go` | Verify cache-aside pattern: memory hit, DB hit, MSC fallback, and circuit breaker trip on 403. | Mock CarrierAdapter and MySQL repository. |
| **E2E / API Tests** | `referential_handler_test.go` | Test Gin endpoints `/api/v1/carrier/referential/*` with RBAC permissions (`ADMIN`, `OPERATOR`, `VIEWER`). | Test HTTP client against test Gin engine. |
| **Browser E2E** | `playwright_referential_spec.ts` | Test tab switching, table sorting, vessel search, UN/LOCODE lookup, and error toasts in real browser. | Playwright Chromium automation. |

---

## 13. Risks, Dependencies, and Open Questions

### 13.1 Technical & Operational Risks
1. **APIM Quota Exhaustion:** The MSC Referential API enforces a strict daily call volume quota. A batch lookup or un-cached search in frontend autocomplete could exhaust the organization's quota in minutes, breaking rate and schedule lookups.
   - *Mitigation:* Aggressive caching, minimum 3-character debounce on search fields, and explicit "Search" button instead of instantaneous keystroke querying.
2. **Broken Swagger Spec Dependency:** Any automated tooling that reads the MSC Swagger will fail due to the empty `$ref`.
   - *Mitigation:* Handcraft clean Go domain models rather than relying on automated `oapi-codegen`.
3. **Inconsistent Casing & Arrays:** Future MSC backend changes might switch from PascalCase back to camelCase.
   - *Mitigation:* Robust custom unmarshalers handling both casing conventions.

### 13.2 Open Questions for MSC Developer Support
1. What is the exact daily call volume quota and rate-limit threshold for the Referential API tier?
2. Does `GET /vessels` support wildcard or prefix searching by name (e.g. `vesselName=MSC*`), and if multiple vessels match, is an array returned?
3. Will the broken `$ref: "#/components/schemas/"` in `/equipment-activity-codes` be corrected in an upcoming OpenAPI patch?
4. Is there an official bulk download or web-hook notification mechanism for quarterly UN/LOCODE and HS code updates?

---

## 14. Recommended Implementation Architecture

### Hexagonal Architecture Flow
```mermaid
graph TD
    subgraph Frontend [React Application]
        UI[Referential Page /dashboard/referential]
        Tab1[Equipment Activities Tab]
        Tab2[Vessels Search Tab]
        Tab3[UN/LOCODE Lookup Tab]
        Tab4[HS Code Explorer Tab]
        UI --> Tab1 & Tab2 & Tab3 & Tab4
    end

    subgraph InternalAPI [LogisticsHQ Transport Layer]
        Router[Gin Engine /api/v1/carrier/referential]
        AuthMW[RBAC & Auth Middleware]
        Handler[ReferentialHandler]
        Router --> AuthMW --> Handler
    end

    subgraph ServiceLayer [Business Logic & Caching]
        Service[ReferentialService]
        MemCache[(In-Memory Cache)]
        Service <--> MemCache
    end

    subgraph Persistence [Database Layer]
        Repo[ReferentialRepository]
        MySQL[(MySQL Tables)]
        Repo <--> MySQL
    end

    subgraph AdapterLayer [Carrier Integration]
        Adapter[MSCAdapter]
        HTTPClient[CarrierHTTPClient]
        Adapter --> HTTPClient
    end

    subgraph External [MSC Azure APIM]
        MSCAPIM[https://portal.api.msc.com/dpo/referential/v1]
    end

    UI --> Router
    Handler --> Service
    Service --> Repo
    Service --> Adapter
    HTTPClient --> MSCAPIM
```

---

## 15. Exact Proposed File-Level Changes for Tasks 2–6

*(Note: In accordance with Task 1 instructions, no files were created or modified during this audit. The list below represents the blueprint for subsequent tasks.)*

### Task 2 — Go Backend Implementation
- `backend/internal/carrier/domain/enums.go`: Add `CapReferential CarrierCapability = "REFERENTIAL"`.
- `backend/internal/carrier/domain/referential.go`: Create domain models (`EquipmentActivityCode`, `Vessel`, `UNLocationCode`, `HarmonizedSystemCode`, `VesselQuery`) with custom polymorphic JSON deserialization.
- `backend/internal/carrier/adapters/adapter.go`: Add referential methods to `CarrierAdapter` interface.
- `backend/internal/carrier/adapters/msc.go`: Implement referential endpoints with URL construction, header injection, and APIM error handling.
- `backend/internal/carrier/adapters/msc_test.go`: Unit tests with mock responses and error cases.

### Task 3 — Database, Internal APIs & Security
- `backend/internal/database/migrations/000007_create_carrier_referential_tables.up.sql`: Create cache tables for activities, vessels, UN/LOCODEs, and HS codes.
- `backend/internal/carrier/repository/referential_repository.go`: Database persistence and cache retrieval methods.
- `backend/internal/carrier/service/referential_service.go`: Cache-aside orchestration, quota circuit breaker, and sync logic.
- `backend/internal/carrier/transport/referential_handler.go`: Gin HTTP handlers with query validation and role-based permissions.
- `backend/internal/server/routes.go`: Register `/api/v1/carrier/referential/*` routes.

### Task 4 — React Frontend Implementation
- `frontend/src/api/referential.js`: API client methods for referential endpoints.
- `frontend/src/pages/dashboard/Referential/index.jsx`: Main container with 5-way carrier module switcher pill.
- `frontend/src/pages/dashboard/Referential/EquipmentActivitiesTab.jsx`: Filterable data grid for 98 DCSA activity codes.
- `frontend/src/pages/dashboard/Referential/VesselsTab.jsx`: Mutual-exclusive vessel search with status badges and flags.
- `frontend/src/pages/dashboard/Referential/UNLocationCodesTab.jsx`: 5-character UN/LOCODE lookup card.
- `frontend/src/pages/dashboard/Referential/HarmonizedSystemCodesTab.jsx`: 6-digit HS code search and commodity details.
- `frontend/src/App.jsx` & `Sidebar.jsx`: Route registration and navigation links.

### Task 5 — End-to-End, Security & Regression Testing
- `backend/internal/carrier/transport/referential_e2e_test.go`: Complete integration test suite verifying Gin router, auth gates, cache hits/misses, and error cases.
- Regression verification against Schedules, JIT, and Contract Rates modules.

### Task 6 — Playwright Browser Automation & UI Verification
- `frontend/e2e/referential.spec.js`: Playwright browser test suite covering page load, module switching, search interactions, validation feedback, and empty/error states.

---

## 16. Recommended Sequence for Tasks 2–6

1. **Task 2:** Build and unit-test the Go backend adapter (`MSCAdapter`) and domain models, ensuring resilient parsing of PascalCase, arrays, and APIM errors.
2. **Task 3:** Create the MySQL cache tables, implement the repository and caching service layer, write Gin HTTP endpoints with RBAC, and register routes.
3. **Task 4:** Implement the React frontend UI with tabbed views, search forms with client-side mutual exclusivity validation, and rich status displays.
4. **Task 5:** Execute integration, security, and regression tests across the complete stack; resolve any edge-case defects.
5. **Task 6:** Execute real-browser Playwright test automation, verifying cross-browser rendering, search interactions, and responsiveness.

---
*End of Task 1 Architecture & Swagger Audit Report.*

