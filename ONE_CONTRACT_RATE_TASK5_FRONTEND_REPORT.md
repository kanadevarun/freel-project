# ONE CONTRACT RATE API — TASK 5: FRONTEND RATE INQUIRY & PROCUREMENT INTEGRATION REPORT

**Executive Status:** Complete  
**Date:** November 2026  
**Implementation Scope:** Frontend Client Service, Reactive UI Components, Unified Multi-Carrier Hub, Backend Transport Handlers & Routes, Procurement Workflow Integration  
**Stop Gate:** Active — Stopped for User Review Prior to Task 6 (Playwright E2E)

---

## 1. Executive Summary

Task 5 delivers the end-to-end frontend integration of the **ONE Contract Rate API (OpenAPI v1.3.0)** into LogisticsHQ's commercial freight procurement ecosystem. Rather than siloing ONE into a disconnected sub-application, the existing Contract Rates architecture (`/dashboard/contract-rates`) was transformed into an enterprise **Unified Multi-Carrier Contract Rates Hub** supporting both **MSC (Mediterranean Shipping Company)** and **ONE (Ocean Network Express)** with persistent URL state synchronization (`?carrier=one` / `?carrier=msc`).

The implementation strictly satisfies all architectural security boundaries:
- **Zero Browser Secrets:** Browser clients never hold or transmit ONE OAuth client secrets, API keys, basic auth headers, or JWT bearer tokens.
- **Internal Mediation:** All rate inquiries route exclusively through authenticated LogisticsHQ backend endpoints (`/api/v1/carriers/one/contract-rates/*` and `/api/v1/carrier-integrations/:id/contract-rates/one/search`).
- **Financial & Rating Unit Integrity:** Surcharges are presented in their native currency and rating units (`BX`, `BL`, `PC`) with explicit visual indicators distinguishing bundled charges (`INCLUSIVE`) from add-on fees (`SUBJECT TO`), preventing erroneous mixed-currency summing.
- **Procurement Acceleration:** Authorized operators can transition from a simulated ONE contract rate directly into an RFQ draft (`/dashboard/rfqs?prefillRate=true&carrier=ONEY...`) with a single click.

---

## 2. Architecture & Design Alignment

```
┌────────────────────────────────────────────────────────────────────────────────────────┐
│                        LOGISTICSHQ MULTI-CARRIER RATE HUB                              │
│                /dashboard/contract-rates  •  /dashboard/one-contract-rates            │
├────────────────────────────────────────────────────────────────────────────────────────┤
│  Top Header: Carrier Switcher [ MSC | ONE ]  •  Tabs: [ Rate Explorer | Saved Offers ] │
└─────────────────────────────────────────┬──────────────────────────────────────────────┘
                                          │
                  ┌───────────────────────┴───────────────────────┐
                  ▼                                               ▼
     ┌────────────────────────┐                      ┌────────────────────────┐
     │  MSC Rate Experience   │                      │  ONE Rate Experience   │
     │  (OfferRef/RateHolder) │                      │  (Corridor/Containers) │
     └────────────┬───────────┘                      └────────────┬───────────┘
                  │                                               │
                  │                                  ┌────────────┴───────────┐
                  │                                  ▼                        ▼
                  │                        OneContractRateSearchForm   OneSavedRatesSection
                  │                                  │                        │
                  │                                  ▼                        ▼
                  │                             OneRateCard         OneRateDetailDrawer
                  │                                  │                        │
                  │                                  └────────────┬───────────┘
                  │                                               │
                  ▼                                               ▼
     ┌────────────────────────┐                      ┌────────────────────────┐
     │ mscContractRatesService│                      │oneContractRatesService │
     └────────────┬───────────┘                      └────────────┬───────────┘
                  │                                               │
                  ▼                                               ▼
     ┌────────────────────────────────────────────────────────────────────────┐
     │                    INTERNAL BACKEND REST TRANSPORT                     │
     │  POST /api/v1/carriers/one/contract-rates/search                       │
     │  GET  /api/v1/carriers/one/contract-rates                              │
     │  GET  /api/v1/carriers/one/contract-rates/:rateId                      │
     │  GET  /api/v1/carriers/one/contract-rates/inquiry/:inquiryId           │
     └────────────────────────────────────┬───────────────────────────────────┘
                                          │
                                          ▼
     ┌────────────────────────────────────────────────────────────────────────┐
     │                 ONE ADAPTER & PERSISTENCE ENGINE (TASKS 2-4)           │
     │   OAuth2 Token Cache • HS256 JWT Signer • Relational DB Schema 137     │
     └────────────────────────────────────────────────────────────────────────┘
```

---

## 3. Backend Transport Handlers & Endpoints Implemented

Five REST transport handler methods were implemented in `backend/internal/carrier/transport/handler.go` and registered across all Chi router scopes in `backend/internal/server/routes.go`:

| HTTP Method | Route | Handler Method | Description |
|---|---|---|---|
| `POST` | `/api/v1/carriers/one/contract-rates/search` | `HandleSearchOneContractRatesByCarrier` | Executes live ONE rate simulation for tenant carrier integration. |
| `POST` | `/api/v1/carrier-integrations/{id}/contract-rates/one/search` | `HandleSearchOneContractRates` | Executes live ONE rate simulation by specific integration ID. |
| `GET` | `/api/v1/carriers/one/contract-rates` | `HandleListSavedOneContractRates` | Lists persisted ONE contract rate records with pagination & filters. |
| `GET` | `/api/v1/carriers/one/contract-rates/{rateId}` | `HandleGetSavedOneContractRateByID` | Retrieves single rate record with itemized charges & arbitraries. |
| `GET` | `/api/v1/carriers/one/contract-rates/inquiry/{inquiryId}` | `HandleGetSavedOneContractRatesByInquiry` | Retrieves all rate records associated with an inquiry batch ID. |

### Security & Tenancy Enforcement:
- Mandatory authentication via `middleware.GetUserContext`.
- RBAC permissions enforced: `ResourceSettings` + `ActionCreate` for rate simulation; `ResourceSettings` + `ActionRead` for browsing saved rates.
- Strict tenant isolation: every database query and cache key includes `org_id`.

---

## 4. Frontend Client Service (`oneContractRatesService.js`)

Located at `frontend/src/services/oneContractRatesService.js`, this module provides a typed, clean API interface:

- `searchRates(params)`: Pre-validates mandatory fields (`porCode`, `delCode`, `receiveTerm`, `deliveryTerm`, `effectiveDate`, `cargoType`, `containerSize`), normalizes UN/LOCODEs to uppercase, sanitizes optional parameters, and invokes `POST /api/v1/carriers/one/contract-rates/search`.
- `listSavedRates(filter)`: Serializes query parameters (`contractNumber`, `placeOfReceipt`, `placeOfDelivery`, `inquiryId`, `activeOnly`, `limit`, `offset`) and invokes `GET /api/v1/carriers/one/contract-rates`.
- `getRateById(rateId)`: Retrieves detailed rate record from `GET /api/v1/carriers/one/contract-rates/:rateId`.
- `getRatesByInquiry(inquiryId)`: Retrieves all rates linked to an inquiry batch.
- Formatters & Constants:
  - `formatCurrencyAmount(amount, currency)`: Precision formatter that preserves native carrier currencies without illegal cross-currency aggregation.
  - `formatContractDate(dateStr)`: Standardized UTC date display.
  - `CONTAINER_SIZE_OPTIONS`: Defines `D2` (20GP), `D4` (40GP), `D5` (40HC), `R2` (20RF), `R5` (40HR), etc.
  - `RECEIVE_DELIVERY_TERMS`: `CY` (Container Yard) and `DOOR` (Merchant Premise).
  - `CARGO_TYPES`: `GC` (General Cargo), `RF` (Reefer), `DG` (Dangerous Goods).

---

## 5. Frontend UI Components

### 5.1. Search & Preflight Validation (`OneContractRateSearchForm.jsx`)
- **Corridor Inputs:** `porCode` (Place of Receipt) and `delCode` (Place of Delivery) with auto-capitalization, UN/LOCODE length enforcement, port name resolution, and quick-select hub chips (`SGSIN`, `INNSA`, `CNSHA`, `USLAX`, `USNYC`, `NLRTM`).
- **Commercial Terms:** Term selectors for `receiveTerm` (`CY` vs `DOOR`) and `deliveryTerm` (`CY` vs `DOOR`).
- **Container Size Multi-Select:** Interactive pill selectors allowing multi-box inquiries (`D2`, `D4`, `D5`).
- **Collapsible Advanced Parameters:** Optional filters for `contractNumber`, `polCode`, `podCode`, `expirationDate`, `commodity`, `namedAccountCustomer`, and `amendment`.
- **Pre-Fill Preset:** "Fill Verified Sample" button populates the Singapore ➔ Los Angeles test scenario in one click.

### 5.2. Offer Card & Container Matrix (`OneRateCard.jsx`)
- **Header:** Displays Contract Number, carrier identity badge, amendment level, and customer account tags.
- **Corridor Banner:** Visual transit diagram showing Place of Receipt (`SGSIN`), Place of Delivery (`USLAX`), transit duration (`14 Days Transit`), and terms.
- **Container Size Matrix:** Interactive grid displaying base ocean freight for each container type (`D2` - \$1,850.00, `D4` - \$2,400.00, `D5` - \$2,550.00) alongside surcharge indicators (`1 Inc`, `2 Subj`).
- **D&D Free Time Summary:** Visual chips displaying Demurrage & Detention concessions (e.g., `7 Free Days (Contract)`, `10 Free Days (Tariff)`).
- **Actions:** Quick buttons for "View Surcharges & Breakdown" and "Use Rate in RFQ".

### 5.3. Granular Breakdown Inspector (`OneRateDetailDrawer.jsx`)
- **Ocean Freight Metric:** Displays highlighted base ocean freight amount, currency, and payment term (Prepaid/Collect).
- **Arbitraries Haulage Table:** Details origin/destination inland feeder and truck arbitraries when present.
- **Accessorial Surcharges Breakdown:** Comprehensive surcharge table with interactive filter tabs (`All`, `Inclusive`, `Subject To`):
  - Green `INCLUDED` badge for surcharges bundled into base ocean freight (`inclusiveFlag: 'Y'`).
  - Amber `SUBJECT TO` badge for additional invoice items (`inclusiveFlag: 'N'`).
  - Rating units (`BX` - per box, `BL` - per bill of lading, `PC` - per container).
  - Accounting notice explicitly cautioning operators against illegal mixed-currency addition.
- **Demurrage & Detention Terms:** Itemizes free time concessions, calculation rules, and commodity limits.

### 5.4. Persistent Repository Audit (`OneSavedRatesSection.jsx`)
- Full table view of organization contract rates retrieved from the database.
- Search filters by contract number, origin port, destination port, inquiry batch ID, and active status.
- Pagination controls with offset/limit navigation.
- Action buttons for opening the detail drawer and initiating quotation prefill.

### 5.5. Unified Multi-Carrier Hub (`MscContractRatesPage.jsx`)
- Seamless carrier switching between MSC and ONE using top-level pill toggles.
- Zero regression on existing MSC workflows (all 17 MSC tests pass untouched).
- Dynamic document titles, carrier badges, and spec indicators.

### 5.6. Freight Procurement & RFQ Handoff
- Clicking "Use Rate in RFQ" gathers the contract rate context and navigates to the RFQ builder:
  ```
  /dashboard/rfqs?prefillRate=true&carrier=ONEY&carrier_name=Ocean+Network+Express+(ONE)&origin=SGSIN&destination=USLAX&contract_number=CON-ONE-2026-PAC&container_size=D2&rate_amount=1850&currency=USD...
  ```
- Instant user confirmation toast notifying that the rate card was copied to the RFQ draft.

---

## 6. Verification & Test Results

### 6.1. Backend API Transport Tests
Executed `backend/internal/carrier/carrier_one_contract_rates_api_test.go`:
- `TestOneContractRates_API_AuthenticationRequired`: PASS
- `TestOneContractRates_API_SearchPreflightValidation`: PASS
- `TestOneContractRates_API_SearchByCarrier_Success`: PASS
- `TestOneContractRates_API_SearchByIntegrationID_Success`: PASS
- `TestOneContractRates_API_ListSavedOffers`: PASS
- `TestOneContractRates_API_GetByID_NotFoundAndFound`: PASS
- `TestOneContractRates_API_GetByInquiry`: PASS

### 6.2. Frontend Vitest Component Suite
Executed `frontend/src/__tests__/pages/ContractRates/OneContractRates.test.jsx`:
- **13/13 tests passed (320ms)**:
  1. Renders ONE Contract Rates interface when `carrier=one`: PASS
  2. Supports carrier switching between MSC and ONE: PASS
  3. Validates mandatory fields and prevents submission with missing inputs: PASS
  4. Populates verified sample via "Fill Verified Sample" button: PASS
  5. Executes rate inquiry and renders container size matrix and ocean freight: PASS
  6. Calculates and displays inclusive and subject-to surcharge pill counts: PASS
  7. Displays Demurrage & Detention free time concessions: PASS
  8. Opens detail drawer to inspect granular surcharges, inclusive badges, and arbitraries: PASS
  9. Initiates RFQ procurement handoff with prefilled corridor and rate details: PASS
  10. Lists saved ONE rates in Saved Offers & Audit tab with filters and inspection: PASS
  11. Handles 401 authentication failure with credentials guidance: PASS
  12. Handles 404 not found corridor alert: PASS
  13. Restricts access when user lacks `SETTINGS:READ` permission: PASS

### 6.3. Regression Verification (MSC Suite)
Executed `frontend/src/__tests__/pages/ContractRates/MscContractRatesPage.test.jsx`:
- **17/17 MSC tests passed (344ms)** — 100% backward compatibility maintained.

### 6.4. Production Build Verification
Executed `cd frontend && npm run build`:
- Built in 2.58s with **0 errors**.

---

## 7. Stop Gate & Readiness for Task 6

Implementation of Task 5 is fully complete and verified.

> [!IMPORTANT]
> **STOP GATE ENFORCED:** Per the task instructions, execution is paused here. Browser-based end-to-end testing, Playwright test suite development, and screenshot capture belong strictly to **Task 6: Playwright E2E & Regression Validation**.
>
> Awaiting explicit user confirmation to proceed to Task 6.

