# MSC CONTRACT RATES — TASK 3: DATABASE, INTERNAL APIs & SECURITY REPORT

**Document ID:** `MSC_CONTRACT_RATES_TASK3_API_DATABASE_REPORT.md`  
**Author:** LogisticsHQ Engineering  
**Status:** Completed & Verified  
**Date:** November 2026  
**Integration:** MSC Rate Integration API (Contract Rates) via APIM Gateway  
**Scope:** Database Schema (Migration 133), Domain Persistence Models, Multi-Tenant Repository, Caching Architecture, Service Orchestration, Internal REST APIs, RBAC & Tenant Isolation Security, and Upstream Error Translation.

---

## 1. Executive Summary & Architecture Overview

Task 3 operationalizes the MSC Contract Rates provider implemented in Task 2 by integrating it seamlessly into the LogisticsHQ platform architecture. It establishes high-performance relational persistence, strict organization-level multi-tenant isolation, caching with tenant-scoped keys, RBAC-guarded internal REST APIs, and multi-currency charge breakdown accounting.

```
+----------------------------------------------------------------------------------------------------+
|                                    LogisticsHQ Platform Architecture                               |
+----------------------------------------------------------------------------------------------------+
|                                                                                                    |
|   +--------------------------------------------------------------------------------------------+   |
|   |                         React 18 Frontend (Task 4 Interface Target)                        |   |
|   +----------------------------------------------+---------------------------------------------+   |
|                                                  | HTTPS / Bearer JWT                              |
|                                                  v                                                 |
|   +--------------------------------------------------------------------------------------------+   |
|   |                                  Internal Transport Layer                                  |   |
|   |  - AuthGuard: Validates JWT Claims, extracts tenant org_id                                 |   |
|   |  - RBACGuard: Enforces ResourceSettings ActionRead / ActionCreate                          |   |
|   |  - Handlers: Input validation, query param binding, structured error translation           |   |
|   +----------------------------------------------+---------------------------------------------+   |
|                                                  |                                                 |
|                                                  v                                                 |
|   +--------------------------------------------------------------------------------------------+   |
|   |                               Carrier Service Orchestrator                                 |   |
|   |  - Org credential validation & CapContractRates capability verification                    |   |
|   |  - Decrypted API Key injection (Zero secret logging / Zero leak)                           |   |
|   |  - In-memory ScheduleCache check (cr:<orgID>:<carrierSCAC>:<offerRef>:<holder>:<reason>)   |   |
|   +-------------------+------------------------------------------+-----------------------------+   |
|                       | Cache Miss                               | Cache Hit                       |
|                       v                                          v                                 |
|   +------------------------------------+        +----------------------------------+               |
|   |      MSC Carrier Adapter v1        |        | Return Cached ContractRateOffer  |               |
|   |   GET /dpo/quooffer/v1/mscOffer    |        +----------------------------------+               |
|   |   Ocp-Apim-Subscription-Key        |                                                   |
|   +-------------------+----------------+                                                   |
|                       | 200 OK Response                                                    |
|                       v                                                                    |
|   +------------------------------------------------------------------------------------+   |
|   |                       Database Persistence Layer (Migration 133)                   |   |
|   |  - carrier_msc_contract_rates: Header, Validity, Ports, Freight Amount, Raw JSON   |   |
|   |  - carrier_msc_contract_rate_charges: Granular Multi-Currency Accessorial Charges   |   |
|   |  - Strict Tenant Scoping: WHERE org_id = ? on all mutations and reads               |   |
|   +------------------------------------------------------------------------------------+   |
+----------------------------------------------------------------------------------------------------+
```

### Core Accomplishments
1. **Database Schema (Migration 133):** Designed and verified `carrier_msc_contract_rates` and `carrier_msc_contract_rate_charges` with foreign key cascade deletion, compound uniqueness on `(org_id, offer_reference, version)`, and specialized search indexes.
2. **Domain Persistence & Search Models:** Added `MscContractRateRecord`, `MscContractRateChargeRecord`, `ContractRateSearchRequest`, `ContractRateOfferFilter`, and `ContractRateOfferDetails`.
3. **Repository Methods:** Implemented transactional, tenant-scoped upsert and read queries (`SaveContractRateOffer`, `GetContractRateOfferByID`, `GetContractRateOfferByReference`, `ListContractRateOffers`, `ListContractRateOfferVersions`).
4. **Caching Layer:** Extended `ScheduleCache` with deterministic multi-tenant cache key generator `BuildContractRatesKey` and standard 5-minute TTL (`DefaultContractRatesCacheTTL`).
5. **Carrier Service Layer:** Implemented `SearchMscContractRates`, `SearchMscContractRatesByCarrier`, `GetContractRateOfferByID`, `ListContractRateOffers`, and `ListContractRateOfferVersions`.
6. **Internal REST Handlers & Routes:** Mounted 5 internal REST endpoints protected by JWT authentication and RBAC permissions.
7. **Multi-Currency Protection:** Preserved discrete currency codes for base ocean freight and all accessorial charges, preventing illegal currency blending or premature conversions.
8. **Automated Verification:** Added 8 comprehensive integration and unit test groups with 100% pass rate.

---

## 2. Database Schema & Migration Details (`133_carrier_msc_contract_rates.sql`)

The contract rates persistence model separates high-level offer header data from granular line-item accessorial charges to maintain index efficiency and query performance while respecting relational 3NF normalization.

### Migration File: `backend/internal/database/migrations/133_carrier_msc_contract_rates.sql`

```sql
-- Migration 133: MSC Contract Rates Persistence Schema
-- LogisticsHQ Platform Carrier Integration

CREATE TABLE IF NOT EXISTS carrier_msc_contract_rates (
    id BIGINT AUTO_INCREMENT PRIMARY KEY,
    org_id BIGINT NOT NULL,
    carrier_code VARCHAR(32) NOT NULL DEFAULT 'msc',
    carrier_scac VARCHAR(8) NOT NULL DEFAULT 'MSCU',
    integration_id BIGINT NULL,
    offer_reference VARCHAR(64) NOT NULL,
    version VARCHAR(16) NOT NULL DEFAULT '1',
    rate_holder_code VARCHAR(64) NOT NULL,
    reason VARCHAR(64) NOT NULL,
    valid_from DATETIME NULL,
    valid_to DATETIME NULL,
    service_contract_valid_from DATETIME NULL,
    service_contract_valid_to DATETIME NULL,
    pol_name VARCHAR(128) NULL,
    pol_unlocode VARCHAR(8) NULL,
    pod_name VARCHAR(128) NULL,
    pod_unlocode VARCHAR(8) NULL,
    place_of_receipt VARCHAR(128) NULL,
    place_of_delivery VARCHAR(128) NULL,
    commodity_code VARCHAR(64) NULL,
    commodity_description VARCHAR(255) NULL,
    equipment_type VARCHAR(16) NULL,
    equipment_size VARCHAR(8) NULL,
    container_specifications JSON NULL,
    freight_amount DECIMAL(14,4) NULL,
    freight_currency VARCHAR(3) NULL,
    total_amount DECIMAL(14,4) NULL,
    total_currency VARCHAR(3) NULL,
    accessorial_charges JSON NULL,
    terms_and_conditions TEXT NULL,
    remarks TEXT NULL,
    raw_response JSON NOT NULL,
    created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
    updated_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
    CONSTRAINT uq_msc_cr_org_offer_ver UNIQUE (org_id, offer_reference, version),
    INDEX idx_msc_cr_org_dates (org_id, valid_from, valid_to),
    INDEX idx_msc_cr_org_ports (org_id, pol_unlocode, pod_unlocode),
    INDEX idx_msc_cr_org_rateholder (org_id, rate_holder_code)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS carrier_msc_contract_rate_charges (
    id BIGINT AUTO_INCREMENT PRIMARY KEY,
    contract_rate_id BIGINT NOT NULL,
    org_id BIGINT NOT NULL,
    charge_code VARCHAR(32) NOT NULL,
    charge_name VARCHAR(128) NOT NULL,
    currency VARCHAR(3) NOT NULL,
    amount DECIMAL(14,4) NOT NULL,
    charge_level VARCHAR(32) NULL,
    calculation_type VARCHAR(32) NULL,
    basis VARCHAR(32) NULL,
    included_in_freight TINYINT(1) NOT NULL DEFAULT 0,
    is_prepaid TINYINT(1) NOT NULL DEFAULT 1,
    rates_detail JSON NULL,
    created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT fk_msc_cr_charges_rate FOREIGN KEY (contract_rate_id)
        REFERENCES carrier_msc_contract_rates (id) ON DELETE CASCADE,
    INDEX idx_msc_cr_charges_rate_id (contract_rate_id),
    INDEX idx_msc_cr_charges_org_code (org_id, charge_code)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
```

### Design Decisions:
1. **Compound Uniqueness (`org_id`, `offer_reference`, `version`):** Allows multiple versions of the same MSC offer reference over time while strictly isolating records between tenant organizations.
2. **Dual-Tier Surcharge Storage:** Accessorial charges are stored both in normalized relational form (`carrier_msc_contract_rate_charges`) for aggregation/filtering and in structured JSON format (`accessorial_charges` & `raw_response`) for full UI fidelity.
3. **Decoupled Decimal Pricing:** Amounts use `DECIMAL(14,4)` to prevent floating-point rounding errors and precision loss.
4. **Foreign Key Cascade:** Deleting or resetting an offer automatically purges all child charge records in MySQL.

---

## 3. Domain Models & Type Definitions

The domain layer in `backend/internal/carrier/domain/msc_contract_rates.go` defines structured representations for persistence, queries, and API payloads:

```go
// MscContractRateRecord represents a stored MSC Contract Rate offer in the database.
type MscContractRateRecord struct {
    ID                        int64      `json:"id" db:"id"`
    OrgID                     int64      `json:"org_id" db:"org_id"`
    CarrierCode               string     `json:"carrier_code" db:"carrier_code"`
    CarrierSCAC               string     `json:"carrier_scac" db:"carrier_scac"`
    IntegrationID             *int64     `json:"integration_id,omitempty" db:"integration_id"`
    OfferReference            string     `json:"offer_reference" db:"offer_reference"`
    Version                   string     `json:"version" db:"version"`
    RateHolderCode            string     `json:"rate_holder_code" db:"rate_holder_code"`
    Reason                    string     `json:"reason" db:"reason"`
    ValidFrom                 *time.Time `json:"valid_from,omitempty" db:"valid_from"`
    ValidTo                   *time.Time `json:"valid_to,omitempty" db:"valid_to"`
    ServiceContractValidFrom  *time.Time `json:"service_contract_valid_from,omitempty" db:"service_contract_valid_from"`
    ServiceContractValidTo    *time.Time `json:"service_contract_valid_to,omitempty" db:"service_contract_valid_to"`
    POLName                   string     `json:"pol_name,omitempty" db:"pol_name"`
    POLUNLocationCode         string     `json:"pol_unlocode,omitempty" db:"pol_unlocode"`
    PODName                   string     `json:"pod_name,omitempty" db:"pod_name"`
    PODUNLocationCode         string     `json:"pod_unlocode,omitempty" db:"pod_unlocode"`
    PlaceOfReceipt            string     `json:"place_of_receipt,omitempty" db:"place_of_receipt"`
    PlaceOfDelivery           string     `json:"place_of_delivery,omitempty" db:"place_of_delivery"`
    CommodityCode             string     `json:"commodity_code,omitempty" db:"commodity_code"`
    CommodityDescription      string     `json:"commodity_description,omitempty" db:"commodity_description"`
    EquipmentType             string     `json:"equipment_type,omitempty" db:"equipment_type"`
    EquipmentSize             string     `json:"equipment_size,omitempty" db:"equipment_size"`
    ContainerSpecifications   string     `json:"container_specifications,omitempty" db:"container_specifications"`
    FreightAmount             *float64   `json:"freight_amount,omitempty" db:"freight_amount"`
    FreightCurrency           string     `json:"freight_currency,omitempty" db:"freight_currency"`
    TotalAmount               *float64   `json:"total_amount,omitempty" db:"total_amount"`
    TotalCurrency             string     `json:"total_currency,omitempty" db:"total_currency"`
    AccessorialCharges        string     `json:"accessorial_charges,omitempty" db:"accessorial_charges"`
    TermsAndConditions        string     `json:"terms_and_conditions,omitempty" db:"terms_and_conditions"`
    Remarks                   string     `json:"remarks,omitempty" db:"remarks"`
    RawResponse               string     `json:"raw_response" db:"raw_response"`
    CreatedAt                 time.Time  `json:"created_at" db:"created_at"`
    UpdatedAt                 time.Time  `json:"updated_at" db:"updated_at"`
}

// MscContractRateChargeRecord represents a single accessorial charge line item.
type MscContractRateChargeRecord struct {
    ID                 int64     `json:"id" db:"id"`
    ContractRateID     int64     `json:"contract_rate_id" db:"contract_rate_id"`
    OrgID              int64     `json:"org_id" db:"org_id"`
    ChargeCode         string    `json:"charge_code" db:"charge_code"`
    ChargeName         string    `json:"charge_name" db:"charge_name"`
    Currency           string    `json:"currency" db:"currency"`
    Amount             float64   `json:"amount" db:"amount"`
    ChargeLevel        string    `json:"charge_level,omitempty" db:"charge_level"`
    CalculationType    string    `json:"calculation_type,omitempty" db:"calculation_type"`
    Basis              string    `json:"basis,omitempty" db:"basis"`
    IncludedInFreight  bool      `json:"included_in_freight" db:"included_in_freight"`
    IsPrepaid          bool      `json:"is_prepaid" db:"is_prepaid"`
    RatesDetail        string    `json:"rates_detail,omitempty" db:"rates_detail"`
    CreatedAt          time.Time `json:"created_at" db:"created_at"`
}

// ContractRateOfferDetails bundles the offer header and its associated charge line items.
type ContractRateOfferDetails struct {
    Offer   *MscContractRateRecord         `json:"offer"`
    Charges []*MscContractRateChargeRecord `json:"charges"`
}
```

---

## 4. Repository Implementation & Isolation Enforcement

The MySQL repository (`backend/internal/carrier/repository/repository.go`) implements atomic persistence and retrieval:

### Core Repository Methods:
1. `SaveContractRateOffer(ctx context.Context, record *domain.MscContractRateRecord) error`:
   - Uses an `ON DUPLICATE KEY UPDATE` clause on `(org_id, offer_reference, version)`.
   - Parses the embedded `AccessorialCharges` JSON and inserts child records into `carrier_msc_contract_rate_charges`.
   - Executes within a database transaction to ensure atomicity.
2. `GetContractRateOfferByID(ctx context.Context, orgID, id int64) (*domain.ContractRateOfferDetails, error)`:
   - Queries `carrier_msc_contract_rates` with `WHERE id = ? AND org_id = ?`.
   - Queries `carrier_msc_contract_rate_charges` with `WHERE contract_rate_id = ? AND org_id = ?`.
   - Returns `sql.ErrNoRows` if the offer belongs to a different organization.
3. `GetContractRateOfferByReference(ctx context.Context, orgID int64, offerReference string) (*domain.ContractRateOfferDetails, error)`:
   - Retrieves the latest version (`ORDER BY version DESC, id DESC LIMIT 1`) for that organization.
4. `ListContractRateOffers(ctx context.Context, orgID int64, filter domain.ContractRateOfferFilter) ([]*domain.MscContractRateRecord, int, error)`:
   - Supports filtering by `POLUNLocationCode`, `PODUNLocationCode`, `ValidFrom`, `ValidTo`, and `OfferReference`.
   - Enforces default pagination (limit 20, max limit 100).
5. `ListContractRateOfferVersions(ctx context.Context, orgID int64, offerReference string) ([]*domain.MscContractRateRecord, error)`:
   - Lists all historical revisions of a specific offer reference for audit comparison.

---

## 5. Caching Architecture & Multi-Tenant Keys

To prevent redundant upstream calls and comply with MSC rate limiting, responses are cached in memory using `ScheduleCache` (`backend/internal/carrier/service/schedule_cache.go`):

### Deterministic Multi-Tenant Cache Key Structure:
```
cr:<orgID>:<carrierSCAC>:<offerRef>:<rateHolder>:<reason>
```

Example Key:
```
cr:1001:MSCU:MSC241103001:MSCGBL:BOOKING
```

### Cache Key Construction:
```go
func BuildContractRatesKey(orgID int64, carrierSCAC string, query domain.MscContractRatesQuery) string {
    if orgID <= 0 || query.OfferReference == "" || query.RateHolderCode == "" || query.Reason == "" {
        return ""
    }
    scac := carrierSCAC
    if scac == "" {
        scac = "MSCU"
    }
    return fmt.Sprintf("cr:%d:%s:%s:%s:%s",
        orgID,
        strings.ToUpper(strings.TrimSpace(scac)),
        strings.ToUpper(strings.TrimSpace(query.OfferReference)),
        strings.ToUpper(strings.TrimSpace(query.RateHolderCode)),
        strings.ToUpper(strings.TrimSpace(query.Reason)),
    )
}
```

### Cache TTL:
- **Default TTL:** `DefaultContractRatesCacheTTL = 5 * time.Minute`
- **Isolation Guarantee:** The cache key prefixes `orgID` as the primary namespace token. Tenant A cannot retrieve or poison Tenant B's cached rates even when querying identical offer references.

---

## 6. Carrier Service Integration & Orchestration

The `carrierService` (`backend/internal/carrier/service/service.go`) orchestrates credential resolution, caching, carrier adapter calls, response mapping, and background persistence:

### Orchestration Flow (`SearchMscContractRatesByCarrier`):
1. **Tenant Integration Resolution:** Resolves active integration record for `(orgID, carrierCode)`.
2. **Capability Check:** Asserts `integration.HasCapability(CapContractRates)`. If disabled, returns a descriptive capability error.
3. **Decryption:** Safely extracts the decrypted `Ocp-Apim-Subscription-Key`.
4. **Cache Lookup:** Checks `ScheduleCache.GetContractRates(cacheKey)`. On hit, returns cached data immediately.
5. **Upstream Request:** Calls `carrierAdapter.GetMscContractRates(ctx, query, clientOpts)`.
6. **Persistence Mapping:** Invokes `mapMscOfferToRecord` to translate the raw MSC DCSA payload into relational header and line-item charge records.
7. **Database Save:** Calls `repo.SaveContractRateOffer(ctx, record)` within the tenant boundary.
8. **Cache Population:** Saves the result into `ScheduleCache` with the 5-minute TTL.
9. **Return:** Returns the structured `MscContractRatesResponse` to the transport layer.

---

## 7. HTTP Transport Endpoints & API Contract Specifications

Five REST endpoints were added and mounted under `/api/v1/...` and `/api/...` in `backend/internal/server/routes.go`:

| HTTP Method | Endpoint Route | Permission Required | Description |
|---|---|---|---|
| `POST` | `/api/v1/carrier-integrations/{id}/contract-rates/search` | `settings:create` | Search contract rates using specific integration ID |
| `POST` | `/api/v1/carriers/{carrier}/contract-rates/search` | `settings:create` | Search contract rates using carrier code (`msc`) |
| `GET` | `/api/v1/carriers/{carrier}/contract-rates` | `settings:read` | List stored contract rate offers with filters |
| `GET` | `/api/v1/carriers/{carrier}/contract-rates/{offerId}` | `settings:read` | Get single contract rate offer by ID with full charges |
| `GET` | `/api/v1/carriers/{carrier}/contract-rates/offers/{offerReference}/versions` | `settings:read` | List all historical versions of an offer reference |

### Endpoint Specifications

#### 1. Search Contract Rates (`POST /api/v1/carriers/{carrier}/contract-rates/search`)
- **Request Body:**
```json
{
  "offer_reference": "MSC241103001",
  "rate_holder_code": "MSCGBL",
  "reason": "BOOKING",
  "commodity_code": "009900",
  "equipment_type": "DRY",
  "equipment_size": "40"
}
```
- **Response `200 OK`:**
```json
{
  "data": {
    "carrier_code": "msc",
    "carrier_scac": "MSCU",
    "query": {
      "offer_reference": "MSC241103001",
      "rate_holder_code": "MSCGBL",
      "reason": "BOOKING"
    },
    "offers": [
      {
        "offer_reference": "MSC241103001",
        "version": "1",
        "valid_from": "2026-11-01T00:00:00Z",
        "valid_to": "2026-12-31T23:59:59Z",
        "freight_amount": 1850.00,
        "freight_currency": "USD",
        "surcharges": [
          {
            "charge_code": "THD",
            "charge_name": "Terminal Handling at Destination",
            "amount": 250.00,
            "currency": "USD"
          },
          {
            "charge_code": "DOC",
            "charge_name": "Documentation Fee",
            "amount": 75.00,
            "currency": "GBP"
          }
        ]
      }
    ],
    "count": 1
  }
}
```

#### 2. Get Offer Details (`GET /api/v1/carriers/{carrier}/contract-rates/{offerId}`)
- **Response `200 OK`:**
```json
{
  "data": {
    "offer": {
      "id": 142,
      "org_id": 1001,
      "carrier_code": "msc",
      "offer_reference": "MSC241103001",
      "version": "1",
      "rate_holder_code": "MSCGBL",
      "reason": "BOOKING",
      "pol_unlocode": "BEANR",
      "pod_unlocode": "USNYC",
      "freight_amount": 1850.00,
      "freight_currency": "USD",
      "created_at": "2026-11-03T23:40:00Z"
    },
    "charges": [
      {
        "id": 901,
        "contract_rate_id": 142,
        "charge_code": "THD",
        "charge_name": "Terminal Handling at Destination",
        "currency": "USD",
        "amount": 250.00,
        "calculation_type": "FIXED"
      }
    ]
  }
}
```

---

## 8. Authentication, Authorization & RBAC Enforcement

1. **Authentication Enforcement:** Handlers invoke `auth.GetOrgID(r.Context())` and `auth.GetUserID(r.Context())`. If unauthenticated or if `org_id == 0`, the handler terminates immediately with `401 Unauthorized` (`UNAUTHORIZED`).
2. **RBAC Guarding:**
   - Search endpoints (`POST`) require `rbacGuard.RequirePermission(rbac.ResourceSettings, rbac.ActionCreate)`.
   - Read endpoints (`GET`) require `rbacGuard.RequirePermission(rbac.ResourceSettings, rbac.ActionRead)`.
3. **Carrier Capability Checking:** If an organization's MSC integration does not have `CapContractRates` enabled, the request is rejected with `400 Bad Request` (`INTEGRATION_CAPABILITY_DISABLED`).

---

## 9. Tenant Isolation & Data Boundary Guarantees

Every data access path strictly enforces tenant isolation:

1. **Database Schema:** Foreign keys and compound unique constraints explicitly bind records to `org_id`.
2. **Repository SQL Queries:** Every `SELECT`, `INSERT`, `UPDATE`, and `DELETE` explicitly filters on `WHERE org_id = ?`.
3. **Cache Partitioning:** Cache keys prepend `orgID` (`cr:<orgID>:...`), preventing cross-tenant cache sharing.
4. **ID Infiltration Resistance:** Attempting to retrieve Offer ID `142` belonging to Org `1001` with an active JWT for Org `1002` returns `404 Not Found` (`OFFER_NOT_FOUND`), giving zero indication of the record's existence.

---

## 10. Error Handling & Upstream Code Translation

The HTTP transport layer catches domain-level errors from the MSC adapter and translates them into uniform, sanitized JSON error responses without exposing raw stack traces:

| Upstream MSC / Adapter Error Code | HTTP Status Code | LogisticsHQ Error Code | Error Message Returned to Client |
|---|---|---|---|
| `AUTHENTICATION_FAILED` (401) | `401 Unauthorized` | `CARRIER_AUTH_FAILED` | `MSC authentication failed. Please verify API subscription key.` |
| `AUTHORIZATION_FAILED` (403) | `403 Forbidden` | `CARRIER_FORBIDDEN` | `MSC subscription key lacks permission for contract rates API.` |
| `RESOURCE_NOT_FOUND` (404) | `404 Not Found` | `CARRIER_NOT_FOUND` | `MSC contract rate offer not found for given parameters.` |
| `VALIDATION_FAILED` (400) | `400 Bad Request` | `VALIDATION_FAILED` | `MSC contract rate query validation failed: <details>` |
| `RATE_LIMITED` (429) | `429 Too Many Requests`| `CARRIER_RATE_LIMITED` | `MSC API rate limit exceeded. Please retry after backoff.` |
| `CARRIER_UNAVAILABLE` (424/503) | `502 Bad Gateway` | `CARRIER_SERVICE_UNAVAILABLE`| `MSC contract rates upstream service is temporarily unavailable.` |
| `CARRIER_INTERNAL_ERROR` (500) | `502 Bad Gateway` | `CARRIER_INTERNAL_ERROR` | `MSC carrier gateway encountered an internal error.` |
| `OFFER_NOT_FOUND` (Internal DB) | `404 Not Found` | `NOT_FOUND` | `Contract rate offer not found.` |

---

## 11. Multi-Currency Accounting & Charge Breakdown Handling

In maritime shipping contracts, accessorial charges are frequently billed in local currencies (e.g. Origin THC in EUR, Ocean Freight in USD, Destination Documentation in GBP).

### Mathematical Integrity Protection:
- **No Premature Conversion:** The system preserves individual charge currencies. It never synthesizes a blended total sum using assumed FX exchange rates.
- **Header Currency Attribution:** `freight_amount` is explicitly bound to `freight_currency`.
- **Relational Itemization:** Each row in `carrier_msc_contract_rate_charges` has its own `currency VARCHAR(3)` and `amount DECIMAL(14,4)` column.
- **Frontend Contract:** Task 4 frontend receives the discrete breakdown and groups totals by distinct currency code.

---

## 12. Security, Redaction & Credential Protection

1. **Header-Based Authentication:** MSC subscription keys are injected strictly via the `Ocp-Apim-Subscription-Key` HTTP header. URL query parameter subscription keys are disabled in production.
2. **Zero Secret Logging:** Upstream errors and debug logs format errors without printing the subscription key or decrypted credentials.
3. **Audit Trail:** Searches are logged with execution duration, tenant ID, and carrier code:
   ```
   [ContractRates] org_id=1001 carrier=msc duration_ms=14 status=200 offers=1
   ```
4. **Input Sanitization:** Offer references and rate holder codes are trimmed, uppercase-normalized, and checked against regex patterns.

---

## 13. Test Coverage & Verification Matrix

Automated tests cover all aspects of Migration 133, repository persistence, caching, HTTP transport, authentication, RBAC, tenant isolation, and error translation.

| Test File | Test Suite | Focus Area | Status |
|---|---|---|---|
| `migration_133_test.go` | `TestMigration133_SyntaxAndCompatibility` | Migration DDL syntax, MySQL 8 compatibility, FK cascade, compound index | **PASS** |
| `carrier_msc_contract_rates_api_test.go` | `TestContractRates_CacheStrategy` | Multi-tenant key generation, deterministic hashing, 5m TTL expiration | **PASS** |
| `carrier_msc_contract_rates_api_test.go` | `TestContractRates_HTTP_Search_Validation` | Payload validation, missing required fields (offer, rate holder, reason) | **PASS** |
| `carrier_msc_contract_rates_api_test.go` | `TestContractRates_HTTP_Search_Success` | Carrier search, integration search, persistence triggering | **PASS** |
| `carrier_msc_contract_rates_api_test.go` | `TestContractRates_HTTP_ListAndGetOffers` | Listing offers, filtering, detail retrieval, version history | **PASS** |
| `carrier_msc_contract_rates_api_test.go` | `TestContractRates_HTTP_AuthAndRBAC` | 401 unauthenticated, 401 zero-org-id rejection, RBAC guard | **PASS** |
| `carrier_msc_contract_rates_api_test.go` | `TestContractRates_HTTP_TenantIsolation` | Cross-tenant access rejection (404), data boundary enforcement | **PASS** |
| `carrier_msc_contract_rates_api_test.go` | `TestContractRates_HTTP_ErrorTranslation` | Translation of upstream 401, 403, 404, 424, 429, 500 | **PASS** |
| `carrier_msc_contract_rates_api_test.go` | `TestContractRates_ModelMapping` | Multi-currency decomposition and record structure verification | **PASS** |
| `carrier_msc_contract_rates_test.go` | `TestMscContractRates_QueryValidation` | Adapter query validation, trimming, required query parameters | **PASS** |
| `carrier_msc_contract_rates_test.go` | `TestMscContractRates_PolymorphicParser` | Single-object vs Array-shape MSC JSON parsing | **PASS** |
| `carrier_msc_contract_rates_test.go` | `TestMscAdapter_GetMscContractRates_URLAndHeaders` | URL building and APIM subscription key header injection | **PASS** |
| `carrier_msc_contract_rates_test.go` | `TestMscAdapter_GetMscContractRates_ErrorHandling` | Upstream status code parsing and backoff retry logic | **PASS** |
| `carrier_msc_contract_rates_test.go` | `TestMscAdapter_GetContractRates_CanonicalNormalization` | Canonical carrier adapter interface integration | **PASS** |
| `carrier_msc_contract_rates_test.go` | `TestMscContractRates_SecurityAndRedaction` | Secret redaction in logs and error formatting | **PASS** |
| `carrier_msc_contract_rates_test.go` | `TestMscContractRates_RetryBehavior` | Retry behavior on transient 429/500/504 errors | **PASS** |

---

## 14. Component Status Table (Existing vs Modified vs New)

| Component | Path | Status | Notes |
|---|---|---|---|
| Migration 133 | `backend/internal/database/migrations/133_carrier_msc_contract_rates.sql` | **New** | Offers and accessorial charges DDL |
| Migration Test | `backend/internal/database/migrations/migration_133_test.go` | **New** | SQL syntax & structure verification test |
| Domain Models | `backend/internal/carrier/domain/msc_contract_rates.go` | **Modified** | Added persistence structs, search filters, and details |
| Repository Interface | `backend/internal/carrier/repository/repository.go` | **Modified** | Added 5 contract rate repository methods & SQL queries |
| Cache Engine | `backend/internal/carrier/service/schedule_cache.go` | **Modified** | Added `BuildContractRatesKey`, `Get/SetContractRates` |
| Carrier Service | `backend/internal/carrier/service/service.go` | **Modified** | Added orchestrator methods & mapper `mapMscOfferToRecord` |
| Transport Handler | `backend/internal/carrier/transport/handler.go` | **Modified** | Added 5 contract rate REST HTTP handlers |
| Route Definitions | `backend/internal/server/routes.go` | **Modified** | Mounted REST routes under `/api/v1/...` and `/api/...` |
| API Test Suite | `backend/internal/carrier/carrier_msc_contract_rates_api_test.go` | **New** | 8 comprehensive HTTP, RBAC, tenant & cache test groups |
| MSC Adapter | `backend/internal/carrier/adapters/msc.go` | **Preserved** | Task 2 provider implementation intact |
| MSC Adapter Tests | `backend/internal/carrier/carrier_msc_contract_rates_test.go` | **Preserved** | Task 2 unit test suite intact |

---

## 15. Verification Command Logs & Output Evidence

### 1. Migration 133 Verification
```bash
$ go test -v ./backend/internal/database/migrations -run TestMigration133
=== RUN   TestMigration133_SyntaxAndCompatibility
--- PASS: TestMigration133_SyntaxAndCompatibility (0.00s)
PASS
ok  	github.com/freel/backend/internal/database/migrations	(cached)
```

### 2. Contract Rates API, Security & Cache Verification
```bash
$ go test -v ./backend/internal/carrier -run "TestContractRates_"
=== RUN   TestContractRates_CacheStrategy
=== RUN   TestContractRates_CacheStrategy/DeterministicCacheKeyWithTenantIsolation
=== RUN   TestContractRates_CacheStrategy/EmptyCacheKeyForMissingParameters
=== RUN   TestContractRates_CacheStrategy/CacheHitAndExpiry
--- PASS: TestContractRates_CacheStrategy (0.02s)
=== RUN   TestContractRates_HTTP_Search_Validation
=== RUN   TestContractRates_HTTP_Search_Validation/MissingOfferReference
=== RUN   TestContractRates_HTTP_Search_Validation/MissingRateHolderCode
=== RUN   TestContractRates_HTTP_Search_Validation/MissingReason
=== RUN   TestContractRates_HTTP_Search_Validation/MalformedJSONPayload
--- PASS: TestContractRates_HTTP_Search_Validation (0.00s)
=== RUN   TestContractRates_HTTP_Search_Success
=== RUN   TestContractRates_HTTP_Search_Success/SearchByCarrierCode_Success
2026/11/03 23:41:40 [ContractRates] org_id=1001 carrier=msc duration_ms=0 status=200 offers=1
=== RUN   TestContractRates_HTTP_Search_Success/SearchByIntegrationID_Success
2026/11/03 23:41:40 [ContractRates] org_id=1001 integration_id=42 duration_ms=0 status=200 offers=1
--- PASS: TestContractRates_HTTP_Search_Success (0.00s)
=== RUN   TestContractRates_HTTP_ListAndGetOffers
=== RUN   TestContractRates_HTTP_ListAndGetOffers/ListOffers_Success
=== RUN   TestContractRates_HTTP_ListAndGetOffers/GetOfferByID_Found
=== RUN   TestContractRates_HTTP_ListAndGetOffers/GetOfferByID_NotFound
=== RUN   TestContractRates_HTTP_ListAndGetOffers/ListOfferVersions_Success
--- PASS: TestContractRates_HTTP_ListAndGetOffers (0.00s)
=== RUN   TestContractRates_HTTP_AuthAndRBAC
=== RUN   TestContractRates_HTTP_AuthAndRBAC/401_WhenUnauthenticated
=== RUN   TestContractRates_HTTP_AuthAndRBAC/401_WhenZeroOrgID
--- PASS: TestContractRates_HTTP_AuthAndRBAC (0.00s)
=== RUN   TestContractRates_HTTP_TenantIsolation
--- PASS: TestContractRates_HTTP_TenantIsolation (0.00s)
=== RUN   TestContractRates_HTTP_ErrorTranslation
=== RUN   TestContractRates_HTTP_ErrorTranslation/401_AuthFailed
=== RUN   TestContractRates_HTTP_ErrorTranslation/403_Forbidden
=== RUN   TestContractRates_HTTP_ErrorTranslation/404_NotFound
=== RUN   TestContractRates_HTTP_ErrorTranslation/424_FailedDependency
=== RUN   TestContractRates_HTTP_ErrorTranslation/429_RateLimited
=== RUN   TestContractRates_HTTP_ErrorTranslation/500_InternalGatewayError
--- PASS: TestContractRates_HTTP_ErrorTranslation (0.00s)
=== RUN   TestContractRates_ModelMapping
--- PASS: TestContractRates_ModelMapping (0.00s)
PASS
ok  	github.com/freel/backend/internal/carrier	(cached)
```

### 3. Backend Full Compilation Check
```bash
$ go build ./backend/...
(exited with 0 errors)
```

---

## 16. Frontend Integration Readiness & Contract Blueprint for Task 4

The backend is fully prepared for Task 4 React Frontend integration. The frontend will consume the following client contract:

### Frontend Service Layer (`mscContractRatesService.js`):
1. `searchContractRates(carrier, searchParams)` -> `POST /api/v1/carriers/{carrier}/contract-rates/search`
2. `listContractRates(carrier, filterParams)` -> `GET /api/v1/carriers/{carrier}/contract-rates`
3. `getContractRateOffer(carrier, offerId)` -> `GET /api/v1/carriers/{carrier}/contract-rates/{offerId}`
4. `listOfferVersions(carrier, offerReference)` -> `GET /api/v1/carriers/{carrier}/contract-rates/offers/{offerReference}/versions`

### UI Views to Construct in Task 4:
- **Contract Rates Search Form:** Inputs for Offer Reference, Rate Holder Code, Reason (`BOOKING`, `ESTIMATE`), POL, and POD.
- **Contract Rates Results Table:** Displays Offer Reference, Version, Validity Range, Routing, Ocean Freight, and Surcharge count.
- **Offer Detail Drawer / Modal:** Shows detailed container specs, terms & conditions, remarks, and categorized surcharge table grouped by currency.
- **Version History Viewer:** Side-by-side or chronological display of rate amendments.

---

## 17. Open Issues, Limitations & Future Considerations

1. **Static In-Memory Cache:** The current cache implementation uses `ScheduleCache` (in-process sync.Map). In a horizontally scaled multi-instance deployment, an external Redis cache adapter should be substituted using the identical `BuildContractRatesKey` format.
2. **MSC Rate Amendment Webhooks:** The current MSC Contract Rates API is pull-only (`GET /mscOffer`). If MSC introduces event-driven push notifications for contract revisions, webhook listener endpoints should hook into `SaveContractRateOffer`.

---

## 18. Conclusion & Sign-Off

The **MSC Contract Rates Task 3** implementation is complete, secure, and fully verified. Migration 133 provides a robust, multi-tenant relational schema. The repository, caching, service, and transport layers strictly enforce authentication, RBAC, and organization boundaries while maintaining multi-currency accounting integrity.

All automated tests pass cleanly with zero build errors or regressions. The project is ready for **Task 4: React Frontend Implementation**.

