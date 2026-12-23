# ONE CONTRACT RATE API — TASK 1: ARCHITECTURE AUDIT & IMPLEMENTATION READINESS

**Document ID:** `ONE_CONTRACT_RATE_TASK1_ARCHITECTURE_AUDIT.md`  
**Author:** LogisticsHQ Enterprise Carrier Architecture Team  
**Date:** November 6, 2026  
**Status:** COMPLETE (READ-ONLY AUDIT)  
**Carrier:** Ocean Network Express (ONE) — SCAC: `ONEY`  
**Specification Under Audit:** `ONE Contract Rate API` v1.3.0 (OpenAPI 3.0.3, dated 2026-11-06)  

---

## 1. Executive Summary

This report establishes the complete architecture and implementation-readiness audit for integrating the **ONE Contract Rate API (v1.3.0)** into LogisticsHQ. 

LogisticsHQ already operates two production-grade ONE integrations:
1. **ONE DCSA Track & Trace v2.2** (Shipment milestones, container tracking, and event synchronization).
2. **ONE DCSA Commercial Schedules v1.0.0** (Point-to-point routing, vessel rotation, and port call schedules).

Additionally, LogisticsHQ possesses a mature carrier contract rates architecture established during the **MSC Rate Integration API (v1.0)** implementation, including multi-tenant contract storage, accessorial surcharge breakdown tables, freight rate normalization, and frontend rate card exploration.

### Key Audit Findings & Conclusions

1. **High Architectural Reusability (~75%):** LogisticsHQ's shared `CarrierAdapter` interface, `TokenManager`, AES-256-GCM credential encryption, `CarrierHTTPClient` with exponential backoff, and tenant-isolated database models provide an immediate foundation. The existing MSC Contract Rates domain models and frontend components provide proven patterns for rate inquiry, multi-currency display, and surcharge inspection.
2. **Distinct Proprietary Contract:** Unlike Track & Trace and Commercial Schedules (which adhere to DCSA standards), the ONE Contract Rate API is a **ONE-proprietary REST API** (not DCSA). It uses distinct endpoints (`/oauth/accesstoken`, `/pricing/simulation/rateDetails`), a custom 2D response envelope (`contents: [[RateRecord]]`), and an advanced 3-tier authentication protocol.
3. **Critical Authentication Mismatches in Swagger:** The Swagger specification exhibits significant internal inconsistencies between declared `securitySchemes` and operation-level `security` declarations (e.g. `BasicAuth`, `ApiKeyAuth`, `BearerAuth`, `JwtHeader` vs `basicAuth`, `apiKey`, `bearerAuth`), omits an explicit scheme for the application API key, and introduces a custom **HS256 signed JWT** passed via the `jwt` header.
4. **Production Endpoint Gap (Hard Blocker):** The Swagger specification documents only a mock server (`https://mockup.one-line.com/v1`). No production gateway URL for the Contract Rate API is documented in the Swagger or repository. Production deployment must remain gated until ONE provides the official production endpoint.
5. **Multi-Currency & Inclusive Surcharge Risks:** The API returns multi-currency charges (`USD`, `EUR`, `CNY`), different rating units (`BX`, `BL`, `PC`, `20`, `40`), prepaid vs collect terms (`P`, `C`), and inclusive flags (`inclusive: "Y"`). Directly summing these amounts produces mathematically corrupt numbers; our implementation must enforce strict charge classification and never blend unconvertible values.

---

## 2. Complete Repository Architecture Reviewed

LogisticsHQ's multi-carrier freight architecture is structured across well-defined modular boundaries:

```
freel-project/
├── backend/
│   ├── cmd/
│   │   ├── api/                              # HTTP server bootstrap & routing
│   │   └── seed/                             # Test data seeding & carrier registries
│   ├── internal/
│   │   ├── carrier/
│   │   │   ├── adapters/                     # CarrierAdapter interface, Registry, BaseAdapter
│   │   │   │   ├── adapter.go                # Canonical CarrierAdapter interface
│   │   │   │   ├── base.go                   # BaseAdapter fallback stubs
│   │   │   │   ├── registry.go               # Thread-safe carrier adapter registry
│   │   │   │   ├── one.go                    # ONE carrier adapter (Track & Trace + Commercial Schedules)
│   │   │   │   ├── msc.go                    # MSC carrier adapter (Track & Trace, Schedules, Contract Rates)
│   │   │   │   ├── token/manager.go          # TokenManager with in-memory caching & mutex deduplication
│   │   │   │   └── httpclient/client.go      # CarrierHTTPClient with retries & exponential backoff
│   │   │   ├── domain/                       # Core domain entities, DTOs, and error types
│   │   │   │   ├── contracts.go              # Shared RateRequest, NormalizedCarrierRate models
│   │   │   │   ├── msc_contract_rates.go     # MSC-specific contract rate domain models
│   │   │   │   ├── credentials.go            # DecryptedCredentials, AES-256 credential decryption
│   │   │   │   ├── provider.go               # CarrierProvider metadata & configuration field descriptors
│   │   │   │   └── enums.go                  # Capabilities (CapTracking, CapCommercialSchedules, CapContractRates)
│   │   │   ├── repository/                   # MySQL persistence layer for carrier data
│   │   │   └── service/                      # Orchestration services (CarrierService, SyncService)
│   │   ├── rates/                            # Internal rate management, spot pricing, and contract engines
│   │   ├── database/migrations/              # Ordered SQL schema migrations
│   │   └── middleware/                       # Auth, RBAC, tenant isolation, and logging
├── frontend/
│   ├── src/
│   │   ├── pages/dashboard/
│   │   │   ├── ContractRates/                # Contract rate cards, search forms, and charge drawers
│   │   │   ├── RateManagement/               # Rate lifecycle, spot rate workspace, contract agreements
│   │   │   ├── Schedules/                    # Commercial Schedules multi-carrier hub
│   │   │   └── Settings/CarrierIntegrations  # Carrier credentials, testing, and connection health
│   │   └── services/                         # Axios/fetch API wrappers (mscContractRatesService, etc.)
└── test-artifacts/                           # E2E test results, traces, and visual screenshots
```

---

## 3. Existing ONE Integrations Reviewed

LogisticsHQ has already implemented and hardened two complete integrations for Ocean Network Express (`ONEY`):

### 3.1 ONE Track & Trace (DCSA T&T v2.2)
- **Adapter Location:** `backend/internal/carrier/adapters/one.go` (lines 360–750)
- **Authentication:** OAuth2 client-credentials grant via `https://apis.one-line.com/v1/oauth/accesstoken` with HTTP Basic Authentication (`clientID:clientSecret`) and `apikey` header.
- **Endpoints:** GET `/v2/events` (container, booking, and B/L operational milestones).
- **Capabilities:** Declares `domain.CapTracking`.
- **Database Persistence:** Stores milestones in `shipment_milestones` and telemetry events in `shipment_tracking_events`.

### 3.2 ONE Commercial Schedules (DCSA CS v1.0.0)
- **Adapter Location:** `backend/internal/carrier/adapters/one.go` (lines 1050–1579)
- **Authentication:** Shared TokenManager with isolated key `schedules` targeting `https://one-prod.one-line.com/v1/oauth/accesstoken` (prod) or `https://apis-test.one-line.com/v1/oauth/accesstoken` (sandbox).
- **Endpoints:**
  - `GET /v1/point-to-point-routes` (P2P multi-modal corridor routing).
  - `GET /v1/vessel-schedules` (Vessel proforma and port rotation sequence).
  - `GET /v1/port-schedules` (Port calls and terminal arrival/departure movements).
- **Capabilities:** Declares `domain.CapCommercialSchedules`.
- **Database Persistence:** Relational persistence in `carrier_commercial_routes`, `carrier_vessel_schedules`, and `carrier_port_schedules` (Migration `136`).

---

## 4. Existing MSC Contract Rates Integration Reviewed

The **MSC Contract Rates** implementation (Tasks 1–6) provides a proven blueprint for carrier-specific contract rates:

1. **Domain Modeling (`msc_contract_rates.go`):**
   - Encapsulates `MscContractRateQuery` (`OfferReference`, `RateHolderCode`, `Reason`).
   - Represents `MscCustomerOffer` with container specifications, accessorial surcharges, and dangerous cargo rules.
2. **Database Persistence (`Migration 133`):**
   - `carrier_msc_contract_rates`: Stores root offer records with `org_id`, `offer_reference`, `version`, `freight_amount`, `freight_currency`, `raw_response`, and validity dates.
   - `carrier_msc_contract_rate_charges`: Itemized accessorial charges (`charge_code`, `charge_name`, `amount`, `currency`, `is_invoiced_as_all_in`, `is_waived`).
3. **Frontend React Implementation (`MscContractRatesPage.jsx`):**
   - Dynamic tabbed interface for active contract search (`ContractRateSearchForm`) and persistent offer browsing (`SavedOffersSection`).
   - Discrete breakdown of ocean freight and itemized surcharges without currency blending.
   - Detail drawers for granular charge inspection and rate card export to RFQ draft.

---

## 5. Existing Shared Rate Architecture

LogisticsHQ maintains a shared internal rates architecture in `backend/internal/rates/`:
- `CarrierRatesEngine`: Multi-carrier quotation selector.
- `SpotRateEngine`: Dynamic spot rate benchmark and quote comparison.
- `RateContractEngine`: Enterprise service contracts, amendments, and volume commitments.
- `NormalizedCarrierRate` (`backend/internal/carrier/domain/contracts.go`): Canonical freight representation:
  ```go
  type NormalizedCarrierRate struct {
      RateID             string    `json:"rate_id"`
      CarrierSCAC        string    `json:"carrier_scac"`
      CarrierName        string    `json:"carrier_name"`
      OriginPort         string    `json:"origin_port"`
      DestinationPort    string    `json:"destination_port"`
      EquipmentType      string    `json:"equipment_type"`
      Currency           string    `json:"currency"`
      OceanFreight       float64   `json:"ocean_freight"`
      OriginCharges      float64   `json:"origin_charges"`
      DestinationCharges float64   `json:"destination_charges"`
      TotalBuyPrice      float64   `json:"total_buy_price"`
      TransitDays        int       `json:"transit_days"`
      FreeDays           int       `json:"free_days"`
      ValidFrom          time.Time `json:"valid_from"`
      ValidUntil         time.Time `json:"valid_until"`
      IsContractRate     bool      `json:"is_contract_rate"`
  }
  ```

---

## 6. Full Endpoint and Request Contract

The Swagger specification declares two primary operations:

```mermaid
sequenceDiagram
    autonumber
    participant App as LogisticsHQ Backend
    participant Auth as ONE Token Endpoint (/oauth/accesstoken)
    participant Rate as ONE Rate Endpoint (/pricing/simulation/rateDetails)

    Note over App,Auth: Step 1: Token Acquisition
    App->>Auth: POST /oauth/accesstoken?grant_type=client_credentials<br/>Headers: Authorization: Basic base64(client_id:client_secret)<br/>Header: apikey: <app_key>
    Auth-->>App: 200 OK: { access_token, expires_in: "3599", token_type: "BearerToken" }

    Note over App,Rate: Step 2: Rate Inquiry with Signed JWT
    App->>App: Generate HS256 JWT signed with client_secret<br/>Claims: { user.group, iat, exp, nonce }
    App->>Rate: POST /pricing/simulation/rateDetails<br/>Headers: Authorization: Bearer <access_token><br/>Header: apikey: <app_key><br/>Header: jwt: <compact_jwt_token><br/>Body: RateRequest JSON
    Rate-->>App: 200 OK: { contents: [[ RateRecord ]] }
```

### 6.1 Authentication Endpoint: `POST /oauth/accesstoken`

- **Path:** `/oauth/accesstoken`
- **Query Parameter:** `grant_type=client_credentials` (Mandatory, enum `['client_credentials']`).
- **HTTP Method:** `POST`
- **Request Headers:**
  - `Authorization`: `Basic <base64(client_id:client_secret)>`
  - API Key Header: Described in instructions as `ApiKeyAuth`.
- **Response `200 OK` (`OAuthTokenResponse`):**
  - `access_token` (string): Opaque bearer token.
  - `token_type` (string): e.g. `"BearerToken"`.
  - `expires_in` (string): String-encoded numeric seconds, e.g. `"3599"`.
  - `issued_at` (string): Epoch timestamp in milliseconds, e.g. `"1757899749789"`.
  - `client_id` (string): Authenticated client ID.
  - `status` (string): e.g. `"approved"`.
  - `api_product_list_json` (string[]): e.g. `["RATE"]`.
  - `organization_name` (string, optional).
  - `developer.email` (string, optional).
  - `application_name` (string, optional).
- **Error Responses:**
  - `400 Bad Request` (`OAuthTokenError`): `{ "error": "invalid_client", "error_description": "..." }`.
  - `401 Unauthorized`: Invalid client credentials.

### 6.2 Rate Inquiry Endpoint: `POST /pricing/simulation/rateDetails`

- **Path:** `/pricing/simulation/rateDetails`
- **HTTP Method:** `POST`
- **Request Headers:**
  - `Authorization`: `Bearer <access_token>`
  - API Key Header: Application API key.
  - `jwt`: Compact HS256-signed JWT token signed with `client_secret`.
  - `Content-Type`: `application/json`
  - `Accept`: `application/json`

#### Request Body Structure (`RateRequest`)

| Field | Type | Required | Constraints / Enums | Description |
| :--- | :--- | :---: | :--- | :--- |
| `porCode` | string | **YES** | Max length 5 | Place of Receipt (UN/LOCODE, e.g. `"CNANJ"`) |
| `receiveTerm` | string | **YES** | Enum: `['CY', 'DOOR']` | Receiving term at origin |
| `polCode` | string | NO | Max length 5 | Port of Loading (Optional UN/LOCODE) |
| `podCode` | string | NO | Max length 5 | Port of Discharge (Optional UN/LOCODE) |
| `delCode` | string | **YES** | Max length 5 | Place of Delivery (UN/LOCODE, e.g. `"NLRTM"`) |
| `deliveryTerm` | string | **YES** | Enum: `['CY', 'DOOR']` | Delivery term at destination |
| `effectiveDate` | string | **YES** | Format: `YYYY-MM-DD` | Requested rate effective date |
| `expirationDate`| string | NO | Format: `YYYY-MM-DD` | Optional expiration date filter |
| `contractNumber`| string | NO | Max length 20 | Specific service contract number filter |
| `cargoType` | string | **YES** | Max length 2 | Cargo type code (e.g. `"DR"` for Dry, `"RF"` for Reefer) |
| `containerSize` | string[] | **YES** | Non-empty array | Array of container sizes (e.g. `["20", "40", "40HC"]`) |
| `commodity` | string | NO | Unrestricted text | Optional commodity description |
| `commodityCode` | string | NO | Max length 6 | Optional 6-digit commodity code (e.g. `"000000"`) |
| `namedAccountCustomer`| string | NO | Max length 100 | Optional Named Account customer name filter |
| `amendment` | string \| number | NO | Polymorphic (`oneOf`) | Contract amendment version filter |

---

## 7. Authentication Flow and Security Inconsistencies

The audit revealed three critical architectural inconsistencies in the Swagger file:

### Inconsistency 1: Casing & Naming Mismatch Between Operations and Components

In OpenAPI 3.0, the keys in an operation's `security` array must exactly match the keys defined in `components.securitySchemes`. In this Swagger:

| Location | Declared Security Scheme Names |
| :--- | :--- |
| `components.securitySchemes` | `basicAuth`, `apiKey`, `bearerAuth` |
| `POST /oauth/accesstoken` operation | `BasicAuth`, `ApiKeyAuth` |
| `POST /pricing/simulation/rateDetails` operation | `ApiKeyAuth`, `BearerAuth`, `JwtHeader` |

**Impact:** Every security name in the operations (`BasicAuth`, `ApiKeyAuth`, `BearerAuth`, `JwtHeader`) is undefined in `components.securitySchemes`. Automated code generators or strict OpenAPI linters will fail.

### Inconsistency 2: The `apiKey` Scheme is Defined as the JWT Header

In `components.securitySchemes` (lines 7002–7007):
```json
"apiKey": {
  "type": "apiKey",
  "description": "Custom HS256 JWT signed with client_secret.",
  "name": "jwt",
  "in": "header"
}
```
The scheme named `apiKey` is explicitly configured with `name: "jwt"`. Meanwhile, there is **no security scheme anywhere in `components.securitySchemes` for the actual application API key**! The instructions state: *"Fill ApiKeyAuth (value = your app key)"*, but the specification never defines the exact HTTP header name for the API key (`apikey`, `x-api-key`, `API-Key`).

### Inconsistency 3: Ambiguous JWT Claims Requirements

The Swagger text specifies:
- Algorithm: `HS256`
- Header Name: `jwt`
- Signing Key: `client_secret`
- Example Payload: `{ "user.group": "G-XX123456", "iat": 1734300000, "exp": 1734303600, "nonce": "uuid" }`
- Caveat: *"claims are up to your policy; signature is required"*.

**Impact:** The API documentation does not state which claims are strictly evaluated by ONE's API Gateway. Does the gateway reject requests missing `user.group`? Does `user.group` require a specific customer group assigned by ONE sales? Is `nonce` strictly verified for replay prevention?

---

## 8. Production URL Findings

### Swagger Documented Server
```json
"servers": [
  {
    "url": "https://mockup.one-line.com/v1"
  }
]
```

### Analysis
1. The Swagger file documents **only one server**, which explicitly points to a mock server: `mockup.one-line.com`.
2. Existing ONE Track & Trace and Commercial Schedules implementations use:
   - Production API Gateway: `https://apis.one-line.com`
   - Production Token Gateway: `https://one-prod.one-line.com/v1/oauth/accesstoken`
   - Sandbox Gateway: `https://apis-test.one-line.com`
3. The host `mockup.one-line.com` does not exist elsewhere in the LogisticsHQ repository.
4. **Strict Rule Adherence:** Per the audit rules, we will not guess or assume that `apis.one-line.com/v1/pricing/simulation/rateDetails` is the production endpoint.
5. **Verdict:** `https://mockup.one-line.com/v1` can be used exclusively for sandbox and controlled mock testing. Production endpoint configuration must be marked as an **unresolved blocker requiring official confirmation from ONE**.

---

## 9. Full Response Hierarchy and Model Mapping

The response from `POST /pricing/simulation/rateDetails` returns an outer envelope containing a **two-dimensional array** (`contents: [[RateRecord]]`):

```mermaid
classDiagram
    class RateResponse {
        +List~List~RateRecord~~ contents
    }
    class RateRecord {
        +Contract contract
        +Route route
        +GroupCommodity groupCommodity
        +List~RateDetail~ rate
        +List~DemurrageDetention~ demurrageDetention
        +InternalInformation internalInformation
    }
    class Contract {
        +string contractNumber
        +string contractCustomerName
        +string carrierName
        +string carrierCode
        +number amendment
        +string contractEffectiveDate
        +string contractExpirationDate
        +string namedAccountCustomer
    }
    class Route {
        +string placeOfReceipt
        +string delivery
        +string receiveTerm
        +string deliveryTerm
        +number transitTime
        +string routeNote
        +List~string~ originVia
        +List~string~ destinationVia
    }
    class RateDetail {
        +number oceanFreight
        +string oftCurrency
        +string ratingUnit
        +string freightTerm
        +string chargeCode
        +string rateEffectiveDate
        +string rateExpirationDate
        +string rateNote
        +List~ArbitraryCharge~ originArbitrary
        +List~ArbitraryCharge~ destinationArbitrary
        +List~Surcharge~ surcharge
    }
    class Surcharge {
        +string chargeCode
        +number chargeAmount
        +string currency
        +number usdChargeAmount
        +number exchangeRatio
        +string ratingUnit
        +string freightTerm
        +string inclusive
        +string surchargeEffectiveDate
        +string surchargeExpirationDate
        +string surchargeNote
    }
    class DemurrageDetention {
        +string tariffType
        +string source
        +number dmtCallSequence
        +number freeTime
        +string freeTimeExclusion
        +string effectiveDate
        +string expirationDate
        +string demurrageDetentionRemark
    }

    RateResponse --> RateRecord
    RateRecord --> Contract
    RateRecord --> Route
    RateRecord --> RateDetail
    RateRecord --> DemurrageDetention
    RateDetail --> Surcharge
```

### 9.1 Response Component Breakdown

1. **`Contract`:**
   - `contractNumber`: Service contract ID (e.g. `"SINN00782A"`).
   - `contractCustomerName`: Contracting customer name (e.g. `"CUSTOMERS"`).
   - `carrierName` & `carrierCode`: Carrier branding (`"Ocean Network Express"` / `"ONEY"`).
   - `amendment`: Numeric revision number (e.g. `475`). Note: In request, `amendment` is string-or-number; in response, it is strictly `number`.
   - `contractEffectiveDate` & `contractExpirationDate`: Overall contract period.
2. **`Route`:**
   - `placeOfReceipt` (`CNANJ`) & `delivery` (`NLRTM`).
   - `receiveTerm` & `deliveryTerm`: Note that the Swagger response returns `"Y"` (likely representing Yard/CY).
   - `transitTime`: Estimated transit duration in days (e.g. `67`).
   - `routeNote`: Operational routing code (e.g. `"CNANJ-WATER-CNSHA19-FE4-W-NLRTM15-NLRTM"`).
3. **`RateDetail`:**
   - Evaluated per container size requested (`D2` = 20ft, `D4` = 40ft, `D5` = 40ft High Cube).
   - `oceanFreight`: Base port-to-port freight amount (e.g. `1610.00`).
   - `oftCurrency`: Currency code (e.g. `"USD"`).
   - `freightTerm`: `"P"` (Prepaid) or `"C"` (Collect).
   - `originArbitrary` & `destinationArbitrary`: Inland or feeder legs.
4. **`Surcharge`:**
   - Itemized accessorial charges (e.g. `OBS` Bunker, `THL`/`THD` Terminal Handling, `DOC` Documentation).
   - Native amount (`chargeAmount` + `currency`), converted amount (`usdChargeAmount`), and conversion rate (`exchangeRatio`).
   - Surcharge validity: Open-ended surcharges use `"9999-12-31"`.
5. **`DemurrageDetention`:**
   - Free time allowance in days (e.g. `7` or `14`).
   - `tariffType`: e.g. `"O/B Combined Detention"`, `"I/B Demurrage"`, `"I/B Detention"`.
   - `source`: `"Tariff"` (standard carrier tariff) vs `"Contract"` (negotiated concession).
   - `expirationDate`: Date or empty string `""` for open-ended.

---

## 10. Currency and Charge-Calculation Risks

> [!CAUTION]
> **HIGH RISK OF ARITHMETIC CORRUPTION:** Surcharges returned by the ONE Contract Rate API cannot be naively summed into a single total buy price.

Our analysis of the production-like example response identified four major calculation hazards:

### Hazard 1: Double-Counting Inclusive Surcharges (`inclusive: "Y"`)
In the production example:
- Low Sulfur Fuel (`LSF`): Amount = `0 USD`, `inclusive: "Y"`.
- Heavy Equipment / Arbitrary (`HEA`): Amount = `300 USD`, `inclusive: "Y"`.
- Clean Cargo Surcharge (`CSS`): Amount = `6 USD`, `inclusive: "Y"`.
- Currency Adjustment Factor (`CAF`): Amount = `0 USD`, `inclusive: "Y"`.
- Emergency Cost Recovery (`ECA`): Amount = `20 USD`, `inclusive: "Y"`.

**Risk:** `inclusive: "Y"` means the surcharge is **already factored into the base ocean freight**. If the system sums all returned surcharge amounts into the total buy price, inclusive surcharges will be billed twice.

### Hazard 2: Multi-Currency Heterogeneity Without Conversion
In a single rate option for container size `D2`:
- Base Ocean Freight: `1610 USD`
- CMD (Container Maintenance): `26 EUR`
- DOC (Documentation Fee at Origin): `450 CNY`
- DOF (Documentation Fee at Destination): `54 EUR`
- EIR (Equipment Interchange Receipt): `20 CNY`
- THD (Terminal Handling at Destination): `265 EUR`
- THL (Terminal Handling at Origin): `541 CNY`

**Risk:** Summing `1610 + 26 + 450 + 54 + 20 + 265 + 541` yields `2966`, which is completely meaningless because it adds USD, EUR, and CNY directly together without exchange rates.

### Hazard 3: Mismatched Rating Units (`ratingUnit`)
The surcharges have fundamentally different unit denominators:
- `20` / `BX` / `D2`: Charged per container (e.g. `THL`, `OBS`).
- `BL`: Charged **per Bill of Lading / per shipment** (e.g. `DOC` is 450 CNY per B/L, `ESD` is 35 USD per B/L).
- `PC`: Percentage fee (e.g. `CAF`).

**Risk:** A per-B/L charge of $62.73 USD cannot be added to a per-container rate without knowing the total number of containers on the booking.

### Hazard 4: Commercial Payment Responsibility (`freightTerm: "P"` vs `"C"`)
- `freightTerm: "P"`: Prepaid at origin by the freight forwarder / shipper.
- `freightTerm: "C"`: Collect at destination by the consignee / overseas agent.

**Risk:** Combining Prepaid and Collect charges into a single sum misrepresents freight liability and leads to invoicing errors.

---

## 11. Contract and Tenant-Isolation Risks

1. **Confidentiality of Commercial Agreements:** Contract numbers (`SINN00782A`), customer names (`CUSTOMERS`), and customer group codes (`user.group`) are highly sensitive commercial assets. Exposing one organization's contract rates or negotiated demurrage free time to another tenant would violate confidentiality agreements and destroy customer trust.
2. **Tenant Isolation Enforcement:** All ONE contract rate queries, cache entries, and database tables must strictly enforce `org_id` isolation.
3. **RBAC Permissions:** Viewing and executing contract rate inquiries must require `rates:read` permission; exporting rates to RFQ or customer quotations must require `quotes:create` or `rates:write`.

---

## 12. Database and Persistence Recommendations

To preserve rate records without creating duplicate schemas, we recommend creating a dedicated table following the proven pattern from Migration `133` (`carrier_msc_contract_rates`):

### Recommended Schema Design: `carrier_one_contract_rates`
```sql
CREATE TABLE IF NOT EXISTS carrier_one_contract_rates (
    id BIGINT AUTO_INCREMENT PRIMARY KEY,
    org_id BIGINT NOT NULL,
    carrier_integration_id BIGINT NULL,
    carrier_code VARCHAR(50) NOT NULL DEFAULT 'ONE',
    carrier_scac VARCHAR(20) NOT NULL DEFAULT 'ONEY',
    contract_number VARCHAR(100) NOT NULL,
    amendment INT NOT NULL DEFAULT 0,
    customer_name VARCHAR(255) NULL,
    named_account VARCHAR(255) NULL,
    origin_code VARCHAR(10) NOT NULL,
    destination_code VARCHAR(10) NOT NULL,
    receive_term VARCHAR(20) NOT NULL DEFAULT 'CY',
    delivery_term VARCHAR(20) NOT NULL DEFAULT 'CY',
    cargo_type VARCHAR(10) NOT NULL DEFAULT 'DR',
    effective_date DATE NOT NULL,
    expiration_date DATE NULL,
    transit_time_days INT NULL,
    route_note VARCHAR(255) NULL,
    rate_records JSON NOT NULL,
    raw_response JSON NOT NULL,
    created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    updated_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
    INDEX idx_one_cr_org_contract (org_id, contract_number),
    INDEX idx_one_cr_org_ports (org_id, origin_code, destination_code),
    INDEX idx_one_cr_org_dates (org_id, effective_date)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
```

---

## 13. Frontend Integration Recommendations

1. **Multi-Carrier Rate Hub:** Integrate ONE Contract Rates into the existing Contract Rates page (`frontend/src/pages/dashboard/ContractRates/`) via a carrier selector (`carrier=one`), mirroring the Schedules hub pattern.
2. **Search Form:** Adapt `ContractRateSearchForm` to capture ONE's mandatory parameters:
   - Origin UN/LOCODE (`porCode`) & Destination UN/LOCODE (`delCode`).
   - Receive Term (`CY`/`DOOR`) & Delivery Term (`CY`/`DOOR`).
   - Cargo Type (`DR`/`RF`).
   - Container Sizes multi-select (`20`, `40`, `40HC`).
   - Effective Date & optional Contract Number.
3. **Visual Rate Presentation:**
   - Render separate container size cards (`20ft Dry`, `40ft Dry`, `40ft High Cube`) with their respective Ocean Freight (`oftCurrency`).
   - Collapsible surcharge accordion with clear visual badges:
     - `INCLUSIVE` (green badge: "Included in Ocean Freight").
     - `SUBJECT TO` (amber badge: "Additional Surcharge").
     - `PREPAID` vs `COLLECT` pill.
   - Demurrage & Detention concession summary displaying free time days and source (`Tariff` vs `Contract`).
   - One-click **"Use This Rate for RFQ"** button to prefill quotation drafts.

---

## 14. Reusable Components

| Existing Component | Location | Reusability Assessment |
| :--- | :--- | :--- |
| `CarrierAdapter` Interface | `backend/internal/carrier/adapters/adapter.go` | **100%** — `GetContractRates` signature already exists |
| `TokenManager` | `backend/internal/carrier/adapters/token/manager.go` | **100%** — Handles BasicAuth token generation & cache |
| `CarrierHTTPClient` | `backend/internal/carrier/adapters/httpclient/client.go` | **100%** — Exponential backoff, timeout, and logging |
| Credential Storage & Encryption | `backend/internal/carrier/domain/credentials.go` | **100%** — AES-256-GCM encrypted `api_key`, `client_id`, `client_secret` |
| Port Directory & UN/LOCODEs | `frontend/src/pages/dashboard/Schedules/portDirectory.js` | **100%** — 5-char UN/LOCODE directory & validation |
| RBAC Context & Authorization | `frontend/src/context/RBACContext.jsx` | **100%** — `rates:read`, `rates:write` permission enforcement |
| MSC Contract Rates UI Layout | `frontend/src/pages/dashboard/ContractRates/` | **85%** — Reusable card structure, search layout, and CSS |

---

## 15. Missing Capabilities (Genuinely Requiring Extension)

1. **HS256 JWT Header Generator:** LogisticsHQ needs a dedicated JWT generator in the ONE adapter to sign `jwt` header payloads using `client_secret`.
2. **ONE Contract Rate Request & Response Domain Models:** Go structs modeling `RateRequest`, `RateResponse`, `RateRecord`, `RateDetail`, `ArbitraryCharge`, `Surcharge`, and `DemurrageDetention`.
3. **Database Migration for ONE Contract Rates:** New migration creating `carrier_one_contract_rates` and surcharge breakdown tables.
4. **ONE Contract Rates Adapter Implementation:** Concrete implementation of `GetContractRates` in `OneAdapter`.
5. **Backend HTTP API Handlers:** Routes under `/api/v1/carriers/one/contract-rates/search` and `/persisted`.
6. **Frontend Service & Search Form Adaptation:** `oneContractRatesService.js` and ONE-specific search controls.

---

## 16. Exact Files Inspected

During this audit, the following files were inspected:

### External Specifications
- `/Users/sachinwaghmare/Downloads/api-1 (3).json` (Uploaded ONE Contract Rate API v1.3.0 Swagger specification)

### Backend Carrier Core & Adapters
- `backend/internal/carrier/adapters/adapter.go`
- `backend/internal/carrier/adapters/base.go`
- `backend/internal/carrier/adapters/one.go`
- `backend/internal/carrier/adapters/msc.go`
- `backend/internal/carrier/adapters/token/manager.go`
- `backend/internal/carrier/adapters/httpclient/client.go`
- `backend/internal/carrier/domain/contracts.go`
- `backend/internal/carrier/domain/msc_contract_rates.go`
- `backend/internal/carrier/domain/provider.go`
- `backend/internal/carrier/domain/credentials.go`
- `backend/internal/carrier/domain/enums.go`

### Database Migrations
- `backend/internal/database/migrations/058_rate_management_foundation.sql`
- `backend/internal/database/migrations/059_rate_charges_and_pricing.sql`
- `backend/internal/database/migrations/060_rate_contracts_and_versions.sql`
- `backend/internal/database/migrations/061_spot_rate_requests_and_responses.sql`
- `backend/internal/database/migrations/133_carrier_msc_contract_rates.sql`
- `backend/internal/database/migrations/136_carrier_commercial_schedules.sql`

### Rates & Quotation Engines
- `backend/internal/rates/carrier_rates_engine.go`
- `backend/internal/rates/spot_rate_engine.go`
- `backend/internal/rates/rate_pricing_engine.go`

### Frontend Pages & Services
- `frontend/src/pages/dashboard/ContractRates/MscContractRatesPage.jsx`
- `frontend/src/pages/dashboard/ContractRates/ContractOverviewCard.jsx`
- `frontend/src/pages/dashboard/ContractRates/ContractRateSearchForm.jsx`
- `frontend/src/pages/dashboard/Schedules/portDirectory.js`
- `frontend/src/services/mscContractRatesService.js`
- `frontend/src/services/carrierIntegrationsService.js`

---

## 17. Recommended Six-Task Implementation Sequence

To deliver the ONE Contract Rate API integration with zero risk to existing functionality, we recommend following the proven six-task sequence:

```mermaid
flowchart LR
    Task1["Task 1:<br/>Architecture Audit<br/>(COMPLETE)"] --> Task2["Task 2:<br/>Backend Foundations<br/>& JWT Signer"]
    Task2 --> Task3["Task 3:<br/>Carrier Adapter<br/>Implementation"]
    Task3 --> Task4["Task 4:<br/>Database Persistence<br/>& Synchronization"]
    Task4 --> Task5["Task 5:<br/>Frontend React UI<br/>& End-to-End Search"]
    Task5 --> Task6["Task 6:<br/>Playwright E2E &<br/>Regression Validation"]
```

1. **Task 1: Architecture Audit & Implementation Readiness (Current Task):** Audit-only review of contracts, security schemes, calculation risks, and reusability.
2. **Task 2: Backend Foundations & Security Infrastructure:** Implement HS256 JWT header generation, `TokenManager` rate cache key isolation, and Go domain model definitions.
3. **Task 3: Carrier Adapter Implementation:** Implement `GetContractRates` in `OneAdapter`, request parameter validation, and upstream error mapping.
4. **Task 4: Database Persistence & Storage Service:** Implement database migrations, repository layer, and tenant-isolated storage for rate inquiries and accessorial surcharges.
5. **Task 5: Frontend Integration & User Experience:** Implement `oneContractRatesService.js`, ONE rate search form, container rate cards, and RFQ transfer workflow.
6. **Task 6: Playwright E2E & Regression Validation:** Full browser automation validating the entire user journey, multi-currency display, and multi-carrier regression safety.

---

## 18. Blockers and Questions Requiring ONE Confirmation

| # | Topic | Technical Question for ONE API Team | Current Interim Assumption |
| :--- | :--- | :--- | :--- |
| **B1** | **Production Gateway URL** | What is the official production base URL for `/pricing/simulation/rateDetails`? (Swagger only lists `https://mockup.one-line.com/v1`). | Mark production configuration as a hard blocker; use mock server for development. |
| **Q1** | **API Key Header Name** | What is the exact HTTP header name for the application API key on `/oauth/accesstoken` and `/pricing/simulation/rateDetails`? (`apikey`, `x-api-key`, `API-Key`) | Default to `apikey` (matching Track & Trace) with configurable override. |
| **Q2** | **JWT Mandatory Claims** | Which JWT claims are strictly validated by the gateway policy? Is `user.group` mandatory? What customer group value should be populated? | Generate JWT with `user.group` populated from `account_id` or `"DEFAULT"`, with valid `iat`, `exp` (1 hour), and UUID `nonce`. |
| **Q3** | **Security Schemes Inconsistency** | The Swagger operation `security` references `BasicAuth`, `ApiKeyAuth`, `BearerAuth`, and `JwtHeader`, while `components.securitySchemes` defines `basicAuth`, `apiKey` (which points to `jwt`), and `bearerAuth`. Can ONE provide an updated Swagger? | Treat `ApiKeyAuth` as API key header and `JwtHeader` as the `jwt` header. |
| **Q4** | **Rate Term `"Y"` in Response** | In `RateRequest`, terms are `CY` and `DOOR`, but the example response returns `"Y"` for `receiveTerm` and `deliveryTerm`. Is `"Y"` equivalent to `CY`? | Normalize `"Y"` to `"CY"` in frontend normalizers. |

---

## 19. Final Implementation-Readiness Verdict

| Dimension | Readiness Status | Summary |
| :--- | :---: | :--- |
| **LogisticsHQ Architecture Fit** | **READY** | Shared adapter, credential store, token manager, and database patterns are 100% compatible. |
| **Domain & Data Safety** | **READY** | Clear strategy established to prevent multi-currency corruption and enforce strict tenant isolation. |
| **Development & Test Environment** | **READY** | Mockup server (`https://mockup.one-line.com/v1`) and local route mocks enable full Task 2–6 execution. |
| **Production Deployment** | **GATED / BLOCKED** | Blocked strictly on ONE providing the official production gateway URL and confirming API key header naming. |

### Conclusion
**The ONE Contract Rate API integration is ARCHITECTURALLY SOUND and READY FOR IMPLEMENTATION under controlled sandbox/mock conditions.**

---

> [!IMPORTANT]
> **STOP GATE ENFORCED:** Task 1 is strictly an audit. No code, schema, or configuration files have been altered. Awaiting explicit user approval before proceeding to Task 2.

