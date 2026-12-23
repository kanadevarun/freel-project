# MSC DCSA Contract Rates: Architecture & API Audit

**Deliverable:** `MSC_CONTRACT_RATES_TASK1_ARCHITECTURE_AUDIT.md`  
**Execution Date:** 2026-11-03  
**Author:** Antigravity Agentic Pair Programmer  
**Target Module:** LogisticsHQ MSC Contract Rates Integration (`Rate Integration` API v1.0)  
**Standard:** MSC Rate Integration OpenAPI 3.0.1 Specification  
**Status:** COMPLETE — ARCHITECTURE & API AUDIT VERIFIED (NO CODE MODIFICATIONS)  

---

## 1. Executive Summary

This document presents a comprehensive architecture and API audit for integrating the **MSC Contract Rates API** into the **LogisticsHQ** platform (`/Users/sachinwaghmare/go/src/freel-project`).

The primary objective of this integration is to enable freight forwarders and shippers using LogisticsHQ to query, inspect, and analyze confidential contracted ocean freight rates, customer-specific service contracts, container specifications, and linked accessorial charges directly from MSC's Rate Integration gateway in real time.

### Audit Highlights
1. **Single Direct Endpoint:** The MSC Contract Rates API exposes a single read-only GET endpoint:
   $$\text{GET } \texttt{https://portal.api.msc.com/dpo/quooffer/v1/mscOffer}$$
   Operation ID: `MSC-contract-rates-via-API`, API Version `1.0`.
2. **Authentication Mechanism:** Direct API key authentication using HTTP header `Ocp-Apim-Subscription-Key`. An alternative query parameter `subscription-key` is defined but header-based authentication is the standard practice across MSC gateways. No OAuth2 or Bearer token is used.
3. **Critical Swagger Ambiguities Identified:**
   - **Orphaned Query DTO:** The endpoint parameter declarations omit `required: true`, but an orphaned component schema `CustomerOfferQueryDto` declares `OfferReference`, `RateHolderCode`, and `Reason` as strictly required. In practice, backend model binding rejects missing parameters with HTTP 400.
   - **Response Object vs. Array Polymorphism:** The OpenAPI 200 response schema references `CustomerMscOffer` (declared as an `object`), but the Swagger example response provides an `array` of offer objects (`[ { ... } ]`). The response parser must implement dual-shape unmarshaling.
   - **Historical Sample Data:** Example validity dates span 2019–2023 with sample freight amounts of \$70,000 USD. These are illustrative documentation mocks and must not be treated as live or market rates.
   - **Absence of Server-Side Pagination & Route Filters:** The endpoint does not support pagination (`cursor`, `page`, `limit`) nor route filtering (`originPort`, `destinationPort`, `equipmentType`). Route and equipment filtering must be executed in-memory after retrieval.
4. **Complex Accessorial Charge Semantics:** The contract rate model returns multi-currency accessorial charges (e.g. USD freight, GBP origin charges, MYR destination charges), multiple overlapping validity intervals (e.g. 10 monthly BRC intervals), percentage-based charges, and `InclusiveOf` vs `SubjectTo` invoicing rules. Simply summing accessorial charges into a single total is mathematically and commercially incorrect.
5. **Architectural Fit:** LogisticsHQ's existing carrier integration architecture ([`MscAdapter`](file:///Users/sachinwaghmare/go/src/freel-project/backend/internal/carrier/adapters/msc.go), [`CarrierHTTPClient`](file:///Users/sachinwaghmare/go/src/freel-project/backend/internal/carrier/adapters/httpclient/client.go), [`CarrierService`](file:///Users/sachinwaghmare/go/src/freel-project/backend/internal/carrier/service/service.go), encrypted credentials in `carrier_integrations`, and `CapContractRates` capability enum) provides 100% of the foundational infrastructure required. Zero duplicate carrier framework is necessary.
6. **Strict Audit Discipline:** **No source code, database migrations, configuration, or frontend components were modified during this audit.**

---

## 2. Complete Swagger API Summary

The OpenAPI specification file was audited directly from `/Users/sachinwaghmare/Downloads/dpo-rateintegration-api-v1.json`.

### 2.1 Specification Metadata
- **OpenAPI Version:** `3.0.1`
- **API Title:** `Rate Integration`
- **Description:** `Get the updated MSC Contract Rates in real time`
- **API Version:** `1.0`
- **Base Server URL:** `https://portal.api.msc.com/dpo/quooffer/v1`
- **Target Endpoint:** `GET /mscOffer`
- **Operation ID:** `MSC-contract-rates-via-API`
- **Summary:** `MSC contract rates via API`

### 2.2 Security Schemes
The specification declares two apiKey security schemes under `components.securitySchemes`:
1. `apiKeyHeader`:
   - Type: `apiKey`
   - Name: `Ocp-Apim-Subscription-Key`
   - Location: `header`
2. `apiKeyQuery`:
   - Type: `apiKey`
   - Name: `subscription-key`
   - Location: `query`

Global security requirement:
```json
"security": [
  { "apiKeyHeader": [] },
  { "apiKeyQuery": [] }
]
```
*Recommendation:* Standardize on `apiKeyHeader` (`Ocp-Apim-Subscription-Key`) to prevent sensitive API keys from appearing in web server access logs, browser history, or proxy query strings.

### 2.3 Query Parameters
The GET `/mscOffer` operation defines three query parameters:

| Parameter Name | In | Type | Description | Schema Required | DTO Required |
|---|---|---|---|:---:|:---:|
| `offerReference` | `query` | `string` | Reference of the service contract with specific version number | No (Omitted) | **Yes** (`OfferReference`) |
| `rateHolderCode` | `query` | `string` | MSC Code of the rate holder | No (Omitted) | **Yes** (`RateHolderCode`) |
| `reason` | `query` | `string` | Reason for which to search for rates | No (Omitted) | **Yes** (`Reason`) |

### 2.4 Documented HTTP Status Responses

| HTTP Status | Description | Schema Reference | Example Type |
|---|---|---|---|
| **200 OK** | OK | `#/components/schemas/CustomerMscOffer` | Array of 1 Offer Object (`[ { ... } ]`) |
| **400 Bad Request** | Bad Request | `#/components/schemas/ValidationIssueModel` | Object (`{ PropertyName, Value, ErrorMessage }`) |
| **422 Unprocessable Entity** | Entity Validation Error | None defined | None |
| **424 Failed Dependency** | Dependency Failure | None defined | None |
| **500 Internal Server Error** | Internal Server Error | None defined | None |

---

## 3. Authentication and Request Analysis

### 3.1 Credential Architecture
In LogisticsHQ, carrier credentials for tenant organizations are encrypted at rest using AES-256-GCM in MySQL table `carrier_integrations.encrypted_credentials`.
- MSC credentials store the primary subscription key:
  ```json
  {
    "api_key": "YOUR_MSC_APIM_KEY",
    "base_url": "https://portal.api.msc.com/dpo/quooffer/v1"
  }
  ```
- The existing [`CarrierHTTPClient`](file:///Users/sachinwaghmare/go/src/freel-project/backend/internal/carrier/adapters/httpclient/client.go) and [`MscAdapter`](file:///Users/sachinwaghmare/go/src/freel-project/backend/internal/carrier/adapters/msc.go) inject:
  ```go
  req.Header.Set("Ocp-Apim-Subscription-Key", creds.APIKey)
  ```
- Because this endpoint does NOT use DCSA OAuth2 client credentials (unlike Track & Trace or Bookings), no token manager or JWT bearer negotiation is required.

### 3.2 Request Formulation
A valid HTTP request conforms to:
```http
GET /dpo/quooffer/v1/mscOffer?offerReference=FYKWYM47X.00004&rateHolderCode=MSC12345&reason=RateInquiry HTTP/1.1
Host: portal.api.msc.com
Ocp-Apim-Subscription-Key: 1a2b3c4d5e6f7g8h9i0j
Accept: application/json
```

---

## 4. API Contract Ambiguities & Findings

### Ambiguity A: Request Parameter Requirements & Orphaned DTO
- **Evidence:** In `paths["/mscOffer"].get.parameters`, all three parameters lack `"required": true`. However, under `components.schemas`, `CustomerOfferQueryDto` declares:
  ```json
  "required": [
    "OfferReference",
    "RateHolderCode",
    "Reason"
  ]
  ```
  Text search in the OpenAPI JSON confirms `CustomerOfferQueryDto` appears exactly once in the entire document (under `components.schemas`).
- **Explanation:** In ASP.NET Web API controllers using Swashbuckle, a controller signature such as `public IActionResult GetMscOffer([FromQuery] CustomerOfferQueryDto query)` exports `CustomerOfferQueryDto` into `components.schemas` and flattens its properties into the query parameters list. The backend model validator enforces `[Required]` attributes defined on the C# DTO.
- **Impact:** Omitting any of the three parameters will trigger an HTTP 400 Bad Request containing `ValidationIssueModel`.
- **Valid Values for `reason`:** The Swagger provides zero enums or validation regex for `reason`. It is described merely as `"Reason for which to search for rates"`.
- **Validation for `rateHolderCode`:** Described only as `"MSC Code of the rate holder"`.
- **Recommendation:**
  1. The internal Go backend and frontend must treat all three parameters as mandatory.
  2. Implement client-side and backend validation rejecting whitespace or missing values.
  3. Provide a sensible default for `reason` (e.g. `"RateInquiry"` or `"BookingQuote"`) while allowing user input.
  4. Submit an inquiry to MSC developer support to clarify permitted values for `reason`.

### Ambiguity B: Response Schema vs. Example Mismatch (Object vs. Array)
- **Evidence:**
  - `paths["/mscOffer"].get.responses["200"].content["application/json"].schema` specifies:
    ```json
    "$ref": "#/components/schemas/CustomerMscOffer"
    ```
    Where `CustomerMscOffer` is defined with `"type": "object"`.
  - Conversely, `responses["200"].content["application/json"].example` is:
    ```json
    [
      {
        "Reference": "FYKWYM47X.00004",
        "Version": 2,
        ...
      }
    ]
    ```
    An array with length 1.
- **Impact:** Standard Go JSON deserializers (`json.Unmarshal`) will fail with:
  `json: cannot unmarshal array into Go value of type domain.CustomerMscOffer` if the upstream returns an array, or vice versa if the upstream returns a single object.
- **Recommendation:** Implement **Dual-Shape Polymorphic Unmarshaling** in Go:
  ```go
  type MscOfferResponseWrapper struct {
      Offer  *domain.MscCustomerOffer
      Offers []domain.MscCustomerOffer
  }
  ```
  Attempt deserialization as `MscCustomerOffer` first; on failure, attempt `[]MscCustomerOffer`. If an array is returned, treat it as a collection of offers or select the primary active version.

### Ambiguity C: Undeclared Schema Properties in Example
- **Evidence:** Cross-referencing properties in `CustomerMscOffer` schema against the example response reveals:
  - **In Example Only (Undeclared in Schema):**
    - `InlandTranshipmentDetails: []`
    - `ContainerRentalFreeDays: null`
    - `ScheduleDetails: []`
  - **In Schema Only (Missing from Example):**
    - `OriginModeOfTransport: string`
    - `DestinationModeOfTransport: string`
    - `TotalAmountPerBillOfLading: number`
    - `TotalAmountPerEquipment: number`
    - `PaymentMethodsAgencies: string`
- **Recommendation:** In Go struct definitions, declare all schema properties AND example properties with `omitempty`, allowing unknown fields to be tolerated gracefully without unmarshaling crashes.

### Ambiguity D: Historical Validity Periods in Sample Data
- **Evidence:** The example response lists dates such as:
  - Offer `ValidFrom`: `2021-02-10T12:00:00Z`, `ValidTo`: `null`, `QuoteExpirationDate`: `null`
  - `CSF` accessorial charge: `ValidFrom: 2019-06-03`
  - `DRT` accessorial charge: `2020-10-01` to `2022-04-14` (£6), `2022-04-15` onwards (£7)
  - `BRC` accessorial charge: 10 discrete monthly tiers throughout 2021
- **Impact:** The sample data is historical test fixture data.
- **Recommendation:** The application must evaluate date intervals dynamically against a requested cargo-ready date or current date. Never hardcode or expect live rates to match sample values.

### Ambiguity E: Absence of Pagination
- **Evidence:** No pagination parameters (`cursor`, `page`, `limit`, `offset`) exist in the request, and no pagination metadata exists in `CustomerMscOffer`.
- **Impact:** The query retrieves the entire contract rate card in a single response payload.
- **Recommendation:** Do not invent pagination parameters for MSC. For internal APIs, if multiple offers or vast accessorial lists are returned, provide local slice-based pagination.

### Ambiguity F: Absence of Server-Side Route Filters
- **Evidence:** The query does not accept POL, POD, equipment size, or commodity parameters.
- **Impact:** The MSC endpoint returns the contract agreement regardless of trade lane.
- **Recommendation:** All route filtering (e.g. filtering by Origin Port `GBFXT`, Destination Port `MYPKG`, Container `40DV`) must be performed **client-side in React or in-memory in the Go service layer** after retrieving the offer.

---

## 5. Complete Response Model Analysis

The OpenAPI specification defines 21 component schemas. Below is the structural hierarchy and field analysis of `CustomerMscOffer` and its nested objects:

```mermaid
classDiagram
    class CustomerMscOffer {
        +string Reference
        +int Version
        +string ExternalReference
        +string RateCardType
        +int TariffTier
        +string ShipmentTerms
        +string OriginShipmentMethod
        +string DestinationShipmentMethod
        +string OriginModeOfTransport
        +string DestinationModeOfTransport
        +string QuoteExpirationDate
        +string ValidFrom
        +string ValidTo
        +float FrtAmount
        +float FrtAmountWithInvoicedAllIn
        +float TotalAmountPerBillOfLading
        +float TotalAmountPerEquipment
        +string FrtCurrency
        +string PaymentMethods
        +string TemperatureUnit
        +string MinTemperature
        +string MaxTemperature
        +string RefrigerationType
    }

    class Port {
        +string UnCode
    }

    class Location {
        +string UnCode
        +string LocationName
    }

    class RateHolder {
        +string MscCode
        +string Name
    }

    class ContainerSpecification {
        +int64 ContainerSizeTypeId
        +bool IsNonOperatingReefer
        +string SizeAndType
    }

    class AccessorialCharge {
        +string Code
        +string LongDisplayName
        +string Group
        +string Applicability
        +string ApplicabilityToFreightAmount
        +bool IsInvoicedAsAllIn
        +bool IsLocal
        +bool IsPaidWithFreight
        +bool IsWaived
        +bool IsVatos
        +bool VisibleOnManifest
        +string Dtx
        +string Reference
        +bool HasRemainingConditions
        +string PaymentMethods
        +float CalculatedAmountAsOfDate
        +string CalculatedAmountCurrency
    }

    class Rate {
        +float Amount
        +string ValidFrom
        +string ValidTo
    }

    class CalculationMethod {
        +float Amount
        +string CalculationMethodDescription
        +string ChargeLevel
        +string Currency
        +string Type
        +string OtherBasis
    }

    class RemainingConditions {
        +float MinWeight
        +float MaxWeight
        +string WeightUnit
        +string ValidFrom
        +string ValidTo
        +bool ElectronicBillOfLading
        +string ModeOfTransport
        +string CanalPassage
        +string DangerousSubstancesClass
        +string PackingGroup
    }

    CustomerMscOffer --> Port : PortsOfLoading / PortsOfDischarge
    CustomerMscOffer --> Location : Origins / Destinations / DryPorts
    CustomerMscOffer --> RateHolder : RateHolders
    CustomerMscOffer --> ContainerSpecification : ContainerSpecifications
    CustomerMscOffer --> AccessorialCharge : AccessorialCharges
    AccessorialCharge --> Rate : Rates
    Rate --> CalculationMethod : CalculationMethod
    AccessorialCharge --> RemainingConditions : RemainingConditions
```

### 5.1 Contract Header Fields
- `Reference`: Internal unique identifier of the rate card (e.g. `FYKWYM47X.00004`).
- `Version`: Integer revision number of the contract (e.g. `2`).
- `ExternalReference`: External contract identifier (e.g. `Mock Data-Contract Rate Integration`).
- `RateCardType`: Contract type, typically `SVC` (Service Contract).
- `TariffTier`: Integer tier level (often `null` for customized named-account contracts).
- `RateHolders`: Array of entities authorized to book under this contract (`MscCode`, `Name`).
- `NacCodes`: Array of Named Account codes (`NacCode`, `RateHolders`, `Baskets`).

### 5.2 Route Applicability
- `ShipmentTerms`: Standard terms (e.g. `"Port to Port"`, `"Door to Port"`, `"Port to Door"`, `"Door to Door"`).
- `OriginShipmentMethod` / `DestinationShipmentMethod`: Movement type (`"FCL"`, `"LCL"`).
- `PortsOfLoading` / `PortsOfDischarge`: Array of UN/LOCODE port objects (`UnCode`: e.g. `"GBFXT"`, `"MYPKG"`).
- `Origins` / `Destinations` / `OriginDryPorts` / `DestinationDryports`: Array of inland locations (`UnCode`, `LocationName`).
- `OriginModeOfTransport` / `DestinationModeOfTransport`: Feeder, Truck, Rail, Barge.

### 5.3 Equipment and Cargo Conditions
- `ContainerSpecifications`: Array of container specs (`SizeAndType`: `"40DV"`, `"20GP"`, `"40HC"`, `"45HC"`, `"40RF"`; `IsNonOperatingReefer`: bool).
- `ContainerIsEmpty` / `ContainerIsShipperOwned` / `CargoIsDangerous`: Boolean flags.
- `CommodityHarmonizedSystemCodes` / `Exclusions`: Array of 6-digit HS codes (`NomenclatureCode`).
- `DangerousCargoSubstances` / `DangerousCargoClass`: IMDG class and substance descriptors.
- `TemperatureUnit`: Enum (`"Celsius"`, `"Fahrenheit"`).
- `MinTemperature` / `MaxTemperature`: String representations of thermal limits.
- `RefrigerationType`: Enum (`"Chilled"`, `"Frozen"`, `"Custom"`).

### 5.4 Weight Limits (Untyped Object Alert)
- In the Swagger schema, `MinWeight`, `MaxWeight`, `OverallMinWeight`, and `OverallMaxWeight` are defined as `"type": "object"`, whereas in `RemainingConditions`, `MinWeight` and `MaxWeight` are defined as `"type": "number"`.
- In Go, `MinWeight` on `CustomerMscOffer` must be typed as `interface{}` or `*json.RawMessage` to prevent unmarshaling errors if MSC returns either a raw number, `null`, or a structured weight object `{ "value": 20000, "unit": "KGM" }`.
- `WeightUnit` / `OverallWeightUnit`: Enum (`"Kilogram"`, `"Pound"`, `"MetricTon"`, `"ShortTon"`).

### 5.5 Freight Amounts
- `FrtAmount`: Base ocean freight charge (e.g. `70000` = \$700.00 or \$70,000 depending on decimal convention).
- `FrtAmountWithInvoicedAllIn`: Base ocean freight plus any charges marked `IsInvoicedAsAllIn: true`.
- `TotalAmountPerBillOfLading`: Total B/L charges (declared in schema).
- `TotalAmountPerEquipment`: Total per-container charges (declared in schema).
- `FrtCurrency`: Currency code (`"USD"`, `"EUR"`, etc.).

---

## 6. Accessorial Charges & Rate Calculation Semantics

### 6.1 Accessorial Charge Fields & Classification
Every accessorial charge in `AccessorialCharges` contains critical business attributes:
- `Code`: Carrier tariff code (e.g. `CSF`, `DRT`, `THC`, `BRC`, `DHF`, `SPS`, `DOF`).
- `LongDisplayName`: Descriptive title (e.g. `"Carrier security fee [CSF]"`).
- `Group`: Enum (`"Ocean"`, `"Intermodal"`, `"ContainerRental"`).
- `Applicability`: Enum indicating where the charge is incurred:
  - `AtOrigin`: Origin port/terminal fees (e.g. Origin THC, Dredging tax, ISPS POL).
  - `AsFreight`: Ocean transit surcharges (e.g. Bunker recovery charge, Security fee).
  - `AtDestination`: Destination port fees (e.g. Destination THC, Delivery order fee, Documentation fee).
- `ApplicabilityToFreightAmount`: Enum:
  - `SubjectTo`: Surcharge must be paid in addition to base freight.
  - `InclusiveOf`: Fee is already incorporated into freight.
- `IsInvoicedAsAllIn`: If `true`, the fee is included in `FrtAmountWithInvoicedAllIn`.
- `IsLocal`: If `true`, collected by local terminal or port agency.
- `IsWaived`: If `true`, contract waives this fee.
- `IsVatos`: **Valid At Time Of Shipping** — rate cannot be locked at quotation time; actual amount is determined by the tariff in effect when the vessel sails.

### 6.2 Calculation Method Semantics
Under `AccessorialCharge.Rates[].CalculationMethod`:
- `Type`: Enum defining how the rate is computed:
  1. `FixedAmount`: A flat monetary amount.
  2. `PercentageOfAmount`: A percentage applied against a base charge.
  3. `FreightTonsTimes`: Multiplied by weight/measurement revenue tons.
  4. `NumberTimes`: Multiplied by a unit quantity.
  5. `AsPerInlandTariff`: Derived from local inland tariff tables.
  6. `AmountPerVessel`: Charged per vessel call.
- `ChargeLevel`: Unit of application:
  - `Equipment`: Charged per container (e.g. \$11/container).
  - `Teu`: Charged per 20-foot equivalent unit (e.g. \$77/TEU; a 40ft container = 2 TEU = \$154).
  - `BillOfLading`: Charged once per Bill of Lading (e.g. RM 36/BL).

### 6.3 Why Naive Summation is Completely Incorrect
A naive implementation might attempt:
$$\text{Total Price} = \text{FrtAmount} + \sum \text{AccessorialCharge.Rates.Amount} \quad \text{-- FATAL ERROR!}$$

This formula fails for six distinct reasons:
1. **Multi-Currency Incompatibility:** The sample offer contains charges in three different currencies simultaneously:
   - Freight: `USD`
   - DRT, THC (Origin), SPS: `GBP`
   - DHF, DOF, THC (Destination): `MYR`  
   Summing numbers without foreign exchange normalization produces meaningless quantities.
2. **Multiple Time-Series Rate Intervals:**
   - In the sample, `BRC` contains **10 monthly rates** (\$154 each for Feb 2021 through Nov 2021). Summing them yields \$1,540 instead of \$154!
   - `DRT` has two rates: £6 (until April 2022) and £7 (after April 2022).
   Only the rate whose `[ValidFrom, ValidTo]` window matches the shipment date is valid.
3. **Double Counting `InclusiveOf` / `IsInvoicedAsAllIn`:**
   Charges marked `InclusiveOf` or `IsInvoicedAsAllIn: true` are already reflected in `FrtAmountWithInvoicedAllIn`. Adding them again results in double-billing.
4. **Different Charge Levels (TEU vs. Equipment vs. B/L):**
   A per-BL charge (\$36) cannot be added directly to a per-container charge (\$11) without knowing the number of containers on the booking. A 40ft container requires multiplying `Teu` rates by 2.
5. **Percentage Calculations Require Base Charge Aggregation:**
   When `Type == "PercentageOfAmount"`, the amount is a percentage (e.g. 5%), requiring prior computation of `OriginBaseChargeGroups` or `FreightBaseChargeGroups`.
6. **Waived and VATOS Charges:**
   `IsWaived == true` must evaluate to 0. `IsVatos == true` indicates an indicative floating rate that must be flagged to the user.

---

## 7. Audit of Existing LogisticsHQ Architecture

The LogisticsHQ codebase was inspected to identify all integration touchpoints and reusable components.

### 7.1 Backend Architecture

| Component / Layer | Existing File Path | Integration Role & Reusability |
|---|---|---|
| **Carrier Adapter Interface** | [`backend/internal/carrier/adapters/adapter.go`](file:///Users/sachinwaghmare/go/src/freel-project/backend/internal/carrier/adapters/adapter.go) | Defines `CarrierAdapter` interface. Lines 36–37 already declare `GetContractRates(ctx, creds, env, req)`. Can be implemented on `MscAdapter`. |
| **Adapter Registry** | [`backend/internal/carrier/adapters/registry.go`](file:///Users/sachinwaghmare/go/src/freel-project/backend/internal/carrier/adapters/registry.go) | Resolves `"MSC"` and `"MSCU"` to singleton `MscAdapter`. |
| **MSC Carrier Adapter** | [`backend/internal/carrier/adapters/msc.go`](file:///Users/sachinwaghmare/go/src/freel-project/backend/internal/carrier/adapters/msc.go) | Primary integration hub for MSC. Currently implements Tracking, Booking, Commercial Schedules, Operational Schedules, and JIT. `GetContractRates` currently returns `CapabilityNotImplementedError`. |
| **Shared HTTP Client** | [`backend/internal/carrier/adapters/httpclient/client.go`](file:///Users/sachinwaghmare/go/src/freel-project/backend/internal/carrier/adapters/httpclient/client.go) | Handles HTTP execution, correlation IDs (`cr-...`), exponential retries (on 429, 502, 503, 504), context cancellation, and credential redaction. |
| **Carrier Capabilities** | [`backend/internal/carrier/domain/enums.go`](file:///Users/sachinwaghmare/go/src/freel-project/backend/internal/carrier/domain/enums.go) | Line 93 defines `CapContractRates Capability = "CONTRACT_RATES"`. Ready for use. |
| **Credential Decryption** | [`backend/internal/carrier/domain/credentials.go`](file:///Users/sachinwaghmare/go/src/freel-project/backend/internal/carrier/domain/credentials.go) | Handles AES-256-GCM decryption of `encrypted_credentials`. Returns `DecryptedCredentials{ APIKey, BaseURL }`. |
| **Carrier Service** | [`backend/internal/carrier/service/service.go`](file:///Users/sachinwaghmare/go/src/freel-project/backend/internal/carrier/service/service.go) | Resolves tenant `org_id`, validates carrier integration status, enforces capability checks, decrypts credentials, and delegates to adapter. |
| **Carrier HTTP Transport** | [`backend/internal/carrier/transport/handler.go`](file:///Users/sachinwaghmare/go/src/freel-project/backend/internal/carrier/transport/handler.go) | Internal API handler parsing query params, extracting user context, invoking service, and returning structured JSON responses. |
| **Internal Server Routing** | [`backend/internal/server/routes.go`](file:///Users/sachinwaghmare/go/src/freel-project/backend/internal/server/routes.go) | Chi router mounts `/api/v1/carriers/...` and `/api/carriers/...` under JWT auth and RBAC middleware. |
| **Existing Rates Engine** | [`backend/internal/rates/carrier_rates_engine.go`](file:///Users/sachinwaghmare/go/src/freel-project/backend/internal/rates/carrier_rates_engine.go) | Multi-carrier comparison engine. Line 90 checks `CapContractRates`. Can consume normalized contract rates once implemented. |

### 7.2 Database Architecture

| Table Name | Defined In | Purpose & Reusability |
|---|---|---|
| `carrier_integrations` | [`backend/up_mysql.sql`](file:///Users/sachinwaghmare/go/src/freel-project/backend/up_mysql.sql) | Stores per-tenant MSC connection status, encrypted credentials, and enabled `capabilities` JSON array (`["CONTRACT_RATES", ...]`). |
| `carrier_providers` | [`backend/up_mysql.sql`](file:///Users/sachinwaghmare/go/src/freel-project/backend/up_mysql.sql) | Catalog entry for MSC (`code = 'MSC'`, `scac = 'MSCU'`). |
| `rate_entries` | [`backend/up_mysql.sql`](file:///Users/sachinwaghmare/go/src/freel-project/backend/up_mysql.sql) | Internal rate repository for procurement comparison. Can store normalized contract rates for RFQ/quoting workflows. |
| `carrier_audit_logs` | [`backend/up_mysql.sql`](file:///Users/sachinwaghmare/go/src/freel-project/backend/up_mysql.sql) | Records operational audit trails for rate queries. |

### 7.3 Frontend Architecture

| Component / File | Path | Role & Integration |
|---|---|---|
| **App Routing** | [`frontend/src/App.jsx`](file:///Users/sachinwaghmare/go/src/freel-project/frontend/src/App.jsx) | Mounts dashboard routes with layout shell. |
| **Sidebar Navigation** | [`frontend/src/layouts/AppShell/Sidebar.jsx`](file:///Users/sachinwaghmare/go/src/freel-project/frontend/src/layouts/AppShell/Sidebar.jsx) | Main navigation linking to schedules and rates modules. |
| **Rate Management Hub** | [`frontend/src/pages/dashboard/RateManagement/`](file:///Users/sachinwaghmare/go/src/freel-project/frontend/src/pages/dashboard/RateManagement/) | Contains `RateContractsWorkspace.jsx`, `LiveCarrierRatesWorkspace.jsx`, and `SpotRateWorkspace.jsx`. |
| **Schedules Switchers** | [`frontend/src/pages/dashboard/Schedules/`](file:///Users/sachinwaghmare/go/src/freel-project/frontend/src/pages/dashboard/Schedules/) | Contains header switcher pattern linking Commercial Schedules, Operational Schedules, and JIT Port Calls. A Contract Rates switcher link can be added here. |
| **API Client** | [`frontend/src/services/api.js`](file:///Users/sachinwaghmare/go/src/freel-project/frontend/src/services/api.js) | Standard fetch wrapper with auth header injection and demo interceptor support. |

---

## 8. Proposed Integration Architecture

```mermaid
flowchart TD
    subgraph Frontend["React 19 Frontend"]
        Explorer["MSC Contract Rate Explorer UI"]
        Schedules["Schedules Cross-Switcher"]
        RateSvc["mscContractRatesService.js"]
    end

    subgraph BackendGateway["Go Chi API Gateway (/api/v1/carriers/msc/contract-rates)"]
        AuthMid["AuthMiddleware (Cognito / JWT)"]
        RBAC["RBACGuard (RATES:READ / SETTINGS:READ)"]
        TenantIso["Tenant Isolation (bcontext.GetOrgID)"]
        Handler["CarrierHandler.HandleGetMscContractRates"]
    end

    subgraph ServiceLayer["Carrier Service Layer"]
        CSvc["CarrierService.GetMscContractRates"]
        CapCheck{"Check CapContractRates"}
        CredRepo["CarrierRepository.GetIntegrationBySCAC"]
        Decrypter["CredentialManager.Decrypt"]
        Cache["Optional Rate Cache (In-Memory TTL)"]
    end

    subgraph AdapterLayer["MSC Adapter Layer"]
        MscAdp["MscAdapter.GetContractRates / GetMscOffer"]
        HTTPClient["CarrierHTTPClient (ExecuteWithHeaders)"]
        DualParser["Dual-Shape JSON Parser (Object vs Array)"]
    end

    subgraph External["MSC Production Gateway"]
        APIM["MSC APIM: https://portal.api.msc.com/dpo/quooffer/v1/mscOffer"]
    end

    Explorer --> RateSvc
    Schedules --> Explorer
    RateSvc --> AuthMid
    AuthMid --> RBAC
    RBAC --> TenantIso
    TenantIso --> Handler
    Handler --> CSvc
    CSvc --> CapCheck
    CapCheck --> CredRepo
    CredRepo --> Decrypter
    CSvc --> Cache
    CSvc --> MscAdp
    MscAdp --> DualParser
    MscAdp --> HTTPClient
    HTTPClient -->|Ocp-Apim-Subscription-Key| APIM
```

### 8.1 Go Domain Models
Create a dedicated file `backend/internal/carrier/domain/msc_contract_rates.go`:
- `MscCustomerOffer`: Top-level contract offer model with all 46 properties.
- `MscContractRateQuery`: Request query struct (`OfferReference`, `RateHolderCode`, `Reason`).
- `MscRateHolder`, `MscNacCodes`, `MscBaskets`: Customer identification.
- `MscPort`, `MscLocation`: POL, POD, dry ports, origins, destinations.
- `MscContainerSpecification`: Size/type (`40DV`, `20GP`), non-operating reefer.
- `MscAccessorialCharge`: Code, group, applicability, invoicing flags, VATOS, rates.
- `MscRate`: Amount, validity interval (`ValidFrom`, `ValidTo`), calculation method.
- `MscCalculationMethod`: Type, amount, currency, charge level, base charge groups.
- `MscRemainingConditions`: Weight limits, validity, transport conditions.
- `MscValidationIssue`: HTTP 400 error payload parsing.

### 8.2 Adapter Method Specification
Add to `MscAdapter`:
```go
func (a *MscAdapter) GetMscContractRates(
    ctx context.Context,
    creds domain.DecryptedCredentials,
    env domain.Environment,
    query domain.MscContractRateQuery,
) (*domain.MscCustomerOfferResult, error)
```
- Validates query: rejects empty `OfferReference`, `RateHolderCode`, or `Reason`.
- Injects header: `Ocp-Apim-Subscription-Key: creds.APIKey`.
- Resolves URL: `creds.BaseURL` (if configured) or `https://portal.api.msc.com/dpo/quooffer/v1/mscOffer`.
- Executes via `CarrierHTTPClient` with automatic backoff on 429/5xx.
- Employs **dual-shape unmarshaling** to handle both single object `{ ... }` and array `[ { ... } ]`.

### 8.3 Service Layer Integration
In `backend/internal/carrier/service/service.go`:
- Validates tenant `org_id`.
- Fetches active MSC integration for tenant from repository.
- Verifies `CapContractRates` is present in `integration.Capabilities`.
- Decrypts API key using AES-256-GCM.
- Invokes adapter method and logs correlation ID.

### 8.4 Internal REST API Contract
Register internal route in `backend/internal/server/routes.go`:
```go
r.Get("/carriers/{carrier}/contract-rates", s.carrierHandler.HandleGetMscContractRatesByCarrier)
r.Get("/carriers/{carrier}/contract-rates/offer", s.carrierHandler.HandleGetMscContractRatesByCarrier)
```
- HTTP Method: `GET`
- Query Parameters: `offerReference`, `rateHolderCode`, `reason`
- Authentication: Cognito / Session JWT via `authGuard.RequireAuth`
- Authorization: `authGuard.RequirePermission("RATES", "READ")` or `"SETTINGS", "READ"`
- Standard JSON Response:
  ```json
  {
    "success": true,
    "message": "MSC contract rates retrieved successfully",
    "data": {
      "offer": { ... },
      "retrieved_at": "2026-11-03T22:30:00Z"
    }
  }
  ```

---

## 9. Proposed Frontend Experience: MSC Contract Rate Explorer

To provide an intuitive, production-grade interface without cluttering unrelated spot workflows, we propose a dedicated **MSC Contract Rate Explorer** screen within `frontend/src/pages/dashboard/RateManagement/` or `Schedules/`:

### UI Sections & Components
1. **Header & Navigation Switcher:**
   - Displays MSC branding badge and spec tag: `DCSA CONTRACT RATES V1.0`.
   - Cross-links to Commercial Schedules, Operational Schedules, and JIT Port Calls.
2. **Search & Contract Query Form:**
   - Input: **Offer Reference** (e.g. `FYKWYM47X.00004`) with helper text: *"Reference of the service contract with specific version number"*.
   - Input: **Rate Holder Code** (e.g. MSC customer account code).
   - Input: **Reason for Inquiry** (dropdown or text input with default `"RateInquiry"`).
   - Actions: `"Search Contract Rates"` button and `"Reset Filters"`.
   - Client-side validation: Highlights empty fields before network transmission.
3. **Contract Summary Banner:**
   - Contract Reference, Version, External Reference, and Rate Card Type (`SVC`).
   - Validity Window: Start Date (`ValidFrom`) to Expiration (`QuoteExpirationDate` / `ValidTo`).
   - Rate Holders and Named Account badges.
4. **Interactive Trade Route & Port Card:**
   - Displays Ports of Loading (POLs) and Ports of Discharge (PODs) with UN/LOCODE badges and port names.
   - Origin / Destination Dry Ports and inland mode of transport.
   - Local search filter to quickly find specific POL/POD pairs within large contracts.
5. **Equipment & Commodity Specifications Card:**
   - Allowed container sizes (`40DV`, `20GP`, `40HC`, etc.).
   - Commodity descriptions, HS nomenclature codes, dangerous cargo hazard classes.
   - Temperature controls (Min/Max, Unit, Refrigeration type: Chilled/Frozen).
6. **Ocean Freight & Buy Price Display:**
   - Prominently displays Base Ocean Freight (`FrtAmount`, `FrtCurrency`).
   - Displays Invoiced All-In Freight (`FrtAmountWithInvoicedAllIn`).
   - Total amount per equipment and per B/L if populated.
7. **Accessorial Charges & Surcharge Breakdown Table:**
   - Multi-column table: Code, Surcharge Name, Group, Applicability (Origin / Freight / Destination), Invoicing Type (`SubjectTo` / `InclusiveOf`), VATOS flag.
   - Expandable row showing rate timeline: Amount, Currency (`USD`, `GBP`, `MYR`), Charge Level (`Equipment`, `Teu`, `BillOfLading`), and Validity Dates.
   - Remaining conditions pill showing weight restrictions or date limits.
8. **Loading, Empty & Error States:**
   - Animated carrier loading skeleton while contacting MSC APIM.
   - Informative empty state when contract reference is not found.
   - Safe error banner presenting user-friendly guidance on 400 (`ValidationIssueModel`), 424, or 500 without exposing secrets.

---

## 10. Security and Operational Considerations

1. **Zero Credential Exposure:**
   - The MSC subscription key is stored encrypted at rest.
   - API keys are injected exclusively in backend HTTP headers.
   - Query parameter authentication (`?subscription-key=...`) is strictly avoided to protect web server logs.
   - Error messages strip API keys and authorization headers.
2. **Tenant Isolation (`org_id`):**
   - All queries resolve integrations strictly filtered by `WHERE org_id = ?`.
   - An organization cannot view or use another tenant's contract references or MSC API keys.
3. **Role-Based Access Control (RBAC):**
   - Read actions require `RATES:READ` or `SETTINGS:READ`.
   - Read-only users cannot modify carrier credentials.
4. **Resilience & Rate Limiting:**
   - The MSC APIM gateway enforces rate limits. The `CarrierHTTPClient` honors `Retry-After` headers and retries with exponential backoff on HTTP 429.
   - Context timeouts are set to 25 seconds to protect the Go gateway from hanging if MSC APIM is delayed.
5. **Auditability:**
   - Every contract rate query logs a correlation ID (`cr-...`) and tenant audit log entry recording who performed the query, contract reference queried, and gateway status code.

---

## 11. Testing Strategy for Future Tasks

A comprehensive 4-tier testing strategy will be executed across Tasks 2 through 6:

```mermaid
flowchart LR
    Unit["Tier 1: Go Unit Tests<br>(Model & Dual Parser)"] --> Mock["Tier 2: Mock Gateway Tests<br>(All HTTP Codes & Edge Cases)"]
    Mock --> Integration["Tier 3: DB & Service Tests<br>(RBAC & Tenant Isolation)"]
    Integration --> E2E["Tier 4: Playwright E2E<br>(Real Browser Full Flow)"]
```

### Testing Matrix

| Scenario / Test Case | Layer | Execution Method & Expectations |
|---|---|---|
| **Valid Contract Query (Object Response)** | Unit / Mock | Unmarshals `CustomerMscOffer` object into domain struct with 100% field fidelity. |
| **Valid Contract Query (Array Response)** | Unit / Mock | Dual-shape parser detects JSON array `[ { ... } ]` and extracts offer without error. |
| **Missing Parameter Validation** | Unit / API | Omitting `offerReference`, `rateHolderCode`, or `reason` returns HTTP 400 Bad Request before calling gateway. |
| **MSC 400 `ValidationIssueModel`** | Mock / Adapter | Upstream 400 response with `PropertyName` and `ErrorMessage` is cleanly converted into `ErrCodeInvalidRequest`. |
| **MSC 422 Entity Validation** | Mock / Adapter | Handled gracefully without crash; returns user-friendly validation error. |
| **MSC 424 Dependency Failure** | Mock / Adapter | Translated to `ErrCodeUpstreamFailure` with non-retry guidance. |
| **MSC 500 Gateway Error** | Mock / Adapter | Returns safe generic error banner; verifies zero leaked credentials in response body. |
| **Multi-Currency Accessorials** | Unit | Verifies rates in USD, GBP, and MYR are preserved in their respective currencies and not naively summed. |
| **Multi-Interval Surcharges (BRC)** | Unit | Verifies all 10 monthly intervals are preserved and accessible for date filtering. |
| **Remaining Conditions Parsing** | Unit | Verifies weight bounds, geographic areas, and validity windows deserialize cleanly. |
| **Tenant Isolation** | Integration | Org 2 cannot query contract rates using Org 1's integration credentials. |
| **RBAC Authorization** | Integration | Unauthenticated users receive 401; users lacking `RATES:READ` receive 403. |
| **Frontend Form & Validation** | Vitest | Input rendering, validation error messages, reset action, and loading states. |
| **Playwright Real-Browser Verification** | E2E | End-to-end browser journey from login $\to$ Rates Explorer $\to$ Search $\to$ Contract Summary $\to$ Surcharges Drawer $\to$ Viewport testing. |
| **Carrier Regression Suite** | E2E / Go | Confirms existing MSC Tracking, Commercial Schedules, Operational Schedules, and JIT tests pass 100%. |

---

## 12. Critical Issues, Impacts & Recommendations

| # | Issue Identified | Evidence in Swagger / Codebase | Technical & Business Impact | Recommendation |
|---|---|---|---|---|
| **1** | **Orphaned `CustomerOfferQueryDto` vs. Endpoint Parameters** | `CustomerOfferQueryDto` lists `OfferReference`, `RateHolderCode`, `Reason` as required, but endpoint parameters omit `required: true`. | Client might omit a parameter expecting it to be optional, leading to HTTP 400 rejection from MSC. | Enforce all three parameters as strictly required on frontend and backend validation. |
| **2** | **Response Object vs. Array Polymorphism** | Response 200 schema is `CustomerMscOffer` (object), but example response is an array `[ { ... } ]`. | Strict static unmarshaling in Go will crash or fail if upstream returns an array. | Implement dual-shape polymorphic JSON unmarshaling supporting both object and array forms. |
| **3** | **Undeclared Properties in Example** | Example includes `InlandTranshipmentDetails`, `ContainerRentalFreeDays`, `ScheduleDetails` which are absent from the schema. | Strict unmarshaling might discard or crash on undeclared fields. | Use `omitempty` and preserve unmapped fields via `json.RawMessage` or permissive struct tags. |
| **4** | **Multi-Currency Accessorial Surcharges** | Sample contains USD (Freight), GBP (Origin), and MYR (Destination) in a single offer. | Summing amounts across currencies creates false totals and billing discrepancies. | Segment charges by currency and applicability; never sum different currencies without explicit FX rates. |
| **5** | **Time-Series Rate Intervals (BRC / DRT)** | Surcharges like BRC contain 10 monthly rates; DRT contains 2 date tiers. | Summing all rates overcharges customer by 10x! | Select rate applicable for specific shipment date; display validity timeline. |
| **6** | **Inclusive vs. Subject-To Surcharges** | `ApplicabilityToFreightAmount` has `InclusiveOf` vs `SubjectTo`. `IsInvoicedAsAllIn` flag exists. | Adding `InclusiveOf` surcharges double-counts amounts already in base freight. | Exclude `InclusiveOf` and `IsInvoicedAsAllIn: true` charges from additional surcharge totals. |
| **7** | **Absence of Server-Side Route Filtering** | No POL, POD, equipment, or commodity query parameters on GET `/mscOffer`. | Carrier returns the whole contract, requiring client to locate specific trade lanes. | Provide rich client-side filtering in React over the retrieved contract offer. |
| **8** | **Untyped Weight Fields** | `MinWeight` and `MaxWeight` on `CustomerMscOffer` are typed as `object`, not `number`. | Numeric unmarshaling will fail if upstream returns a nested object or null. | Type weight fields as `interface{}` or custom unmarshaler in Go. |

---

## 13. Questions Requiring Clarification from MSC

The following technical questions should be submitted to MSC Developer Support / Integration Team:

1. **Permitted Values for `reason`:** What exact values, enums, or strings does MSC accept for the `reason` query parameter (e.g. `RateInquiry`, `BookingQuote`, `ContractAudit`)? Does omitting or providing an arbitrary string result in an error?
2. **Format of `offerReference`:** Does `offerReference` require the exact version suffix (e.g. `FYKWYM47X.00004` including the `.00004` extension), or can the base contract number (e.g. `FYKWYM47X`) be queried to return the latest active version?
3. **Response Envelope Shape:** In production, does `GET /mscOffer` return a single JSON object (`{ "Reference": ... }`) or a JSON array (`[ { "Reference": ... } ]`)? Under what conditions (if any) can multiple offers be returned?
4. **Calculated Surcharge Fields:** Under what conditions are `CalculatedAmountAsOfDate` and `CalculatedAmountCurrency` populated in `AccessorialCharge`? If a query date is not accepted as a query parameter, does MSC compute these as of the server's current date?
5. **Rate Limits & Quotas:** What are the APIM rate limits (requests per minute/day) and concurrency caps for the Rate Integration endpoint?

---

## 14. Recommended Task 2 Implementation Sequence

For **Task 2: Go Backend Implementation**, the following step-by-step sequence is recommended:

1. **Domain Models (`backend/internal/carrier/domain/msc_contract_rates.go`):**
   - Define complete Go structs matching MSC Swagger models with dual-shape unmarshaling support.
   - Define custom unmarshalers for weight objects and polymorphic array/object envelopes.
2. **MSC Adapter Implementation (`backend/internal/carrier/adapters/msc.go`):**
   - Add `CapContractRates` to `MscAdapter.SupportedCapabilities()`.
   - Implement `GetContractRates(ctx, creds, env, req)` and dedicated `GetMscContractRates(ctx, creds, env, query)`.
   - Configure base URL `https://portal.api.msc.com/dpo/quooffer/v1` and path `/mscOffer`.
   - Wire `Ocp-Apim-Subscription-Key` header authentication.
   - Add HTTP error translation for 400 (`ValidationIssueModel`), 422, 424, and 500.
3. **Service Layer Integration (`backend/internal/carrier/service/service.go`):**
   - Add `GetMscContractRates(ctx, orgID, query)` to `CarrierService` interface and implementation.
   - Enforce tenant isolation and verify `CapContractRates` on `carrier_integrations`.
4. **Unit & Mock Testing:**
   - Author comprehensive unit tests in `carrier_msc_contract_rates_test.go` verifying dual-shape unmarshaling, accessorial charge decomposition, multi-currency isolation, and error mapping.
   - Add mock MSC Rate Integration endpoint to `scripts/mock_msc_server.js`.
5. **Verification & Clean Build:**
   - Execute `go build ./backend/...` and `go test ./backend/internal/carrier -run "TestMscContractRates"`.

---

## 15. Compliance & Verification Sign-Off

- [x] **No source code modified**
- [x] **No database migrations created or applied**
- [x] **No frontend components modified**
- [x] **No live requests made to MSC production**
- [x] **Audit report delivered at `MSC_CONTRACT_RATES_TASK1_ARCHITECTURE_AUDIT.md`**

*End of Task 1 Architecture & API Audit.*

