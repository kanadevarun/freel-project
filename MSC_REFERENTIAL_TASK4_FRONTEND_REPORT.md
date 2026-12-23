# MSC REFERENTIAL — TASK 4: REACT FRONTEND IMPLEMENTATION REPORT

**Delivery Date:** November 4, 2026  
**Status:** Completed & Fully Verified  
**Target Carrier:** Mediterranean Shipping Company (MSC)  
**API Specification:** MSC Referential API v1.0 (`https://portal.api.msc.com/dpo/referential/v1`)  
**Task Scope:** React UI Architecture, Navigation Integration, Dashboard Overview, 4 Master Dataset Explorers, Slide-Out Detail Inspection Drawer, Frontend Service Client, Demo Interceptor Mocking, and Vitest Component & Integration Testing.

---

## 1. Frontend Architecture Summary

Task 4 delivers the complete React frontend experience for the **MSC Referential API v1.0** in LogisticsHQ. The implementation provides an intuitive interface for searching, filtering, and auditing four official maritime reference datasets:
1. **Equipment Activity Codes:** DCSA operational events, container lifecycle milestones, and legacy EDI mappings.
2. **Fleet Vessels:** IMO 7-digit registry, vessel names, radio call signs, flag states, and fleet active status.
3. **UN/LOCODE Ports:** UNECE trade locations, port terminals, country codes, and geographic coordinates.
4. **Harmonized System (HS) Codes:** WCO 6-digit tariff commodity classifications with chapter/heading hierarchies.

### Architectural Principles:
- **Zero Direct MSC Browser Calls:** All browser requests strictly route through LogisticsHQ internal authenticated endpoints (`/api/v1/carriers/msc/referential/*`). MSC subscription keys and APIM secrets are never exposed to browser memory or local storage.
- **Unified 5-Way Carrier Module Switcher:** Seamlessly connected with Commercial Schedules, Operational Schedules, JIT Port Calls, and Contract Rates.
- **Deep Attribute Inspection:** Reusable slide-out drawer (`ReferentialDetailDrawer`) providing formatted attribute grids, nested EDI mapping cards, and full raw JSON payloads with a one-click copy function.
- **State Synchronization with URL:** The active tab is synchronized with the URL query parameter (`?tab=overview|activities|vessels|unlocodes|hscodes`), enabling bookmarking, browser back/forward navigation, and direct deep-linking.
- **Hybrid Local Cache + Live Fallback:** Users can search locally cached database records or toggle "Live MSC Lookup" to query upstream MSC in real time.

```
                    +--------------------------------------------+
                    |             AppShell & Sidebar             |
                    |      Nav: /dashboard/referential           |
                    +---------------------+----------------------+
                                          |
                                          v
                    +--------------------------------------------+
                    |           MscReferentialPage.jsx           |
                    |  - 5-Way Carrier Navigation Switcher       |
                    |  - RBAC Permission Guard (SETTINGS:READ)   |
                    |  - URL-Synced Tab Bar (5 Tabs)             |
                    +----+-----------+-----------+----------+----+
                         |           |           |          |
         +---------------+           |           |          +---------------+
         v                           v           v                          v
+------------------+       +---------------+   +---------------+    +---------------+
| OverviewTab.jsx  |       | Activities.jsx|   | Vessels.jsx   |    | UNLocodes.jsx | ... [HSCodes.jsx]
| - 4 Metric Cards |       | - Search/Type |   | - Search/IMO  |    | - Search/Port |
| - Sync Health    |       | - EDI Drawer  |   | - Live Toggle |    | - Country Fltr|
| - Admin Sync     |       | - Expand Rows |   | - IMO Copy    |    | - Code Copy   |
+--------+---------+       +-------+-------+   +-------+-------+    +-------+-------+
         |                         |                   |                    |
         +-------------------------+---------+---------+--------------------+
                                             |
                                             v
                              +-------------------------------+
                              |  ReferentialDetailDrawer.jsx  |
                              |  - Attribute Grid & Glossary  |
                              |  - Nested EDI Mappings        |
                              |  - Copy Raw JSON Payload      |
                              +---------------+---------------+
                                              |
                                              v
                              +-------------------------------+
                              |   mscReferentialService.js    |
                              |   (/api/v1/carriers/msc/...)  |
                              +-------------------------------+
```

---

## 2. Navigation and Route Changes

### A. Routes Registered in `App.jsx`
Mounted under protected dashboard layout with JWT authentication:
- `/dashboard/referential`: Primary entry point for MSC Referential Explorer.
- `/dashboard/msc-referential`: Convenient alias redirecting to the main explorer.

### B. Sidebar Navigation in `Sidebar.jsx`
Added under the `OPERATIONS` navigation section:
- Path: `/dashboard/referential`
- Label: `MSC Referential`
- Icon: `BookOpen` (from `lucide-react`)
- RBAC Guard: `module: 'SETTINGS', action: 'READ'`

### C. 5-Way Carrier Module Switcher
Updated all five carrier pages to feature a consistent 5-way switcher:
1. **Commercial:** `/dashboard/schedules`
2. **Operational:** `/dashboard/operational-schedules`
3. **JIT Calls:** `/dashboard/jit-events`
4. **Contract Rates:** `/dashboard/contract-rates`
5. **Referential:** `/dashboard/referential`

---

## 3. Pages and Components Implemented

| Component File | Location | Purpose |
|----------------|----------|---------|
| `MscReferentialPage.jsx` | `src/pages/dashboard/Referential/` | Container page with header, compliance badges, switcher, tabs, and RBAC guard |
| `MscReferentialPage.css` | `src/pages/dashboard/Referential/` | Responsive design system styles, stat cards, tables, badges, pills, and animations |
| `ReferentialOverviewTab.jsx` | `src/pages/dashboard/Referential/` | Dashboard overview showing 4 dataset cards, sync health summary table, and admin sync trigger |
| `EquipmentActivitiesExplorer.jsx` | `src/pages/dashboard/Referential/` | Search and filter table for DCSA activity codes, expandable EDI rows, and sync button |
| `VesselsExplorer.jsx` | `src/pages/dashboard/Referential/` | Search table for vessel fleet by IMO/name/callsign with live MSC query toggle and copy pills |
| `UNLocationsExplorer.jsx` | `src/pages/dashboard/Referential/` | Search table for UNECE port terminals with country code filter and coordinates |
| `HSCodesExplorer.jsx` | `src/pages/dashboard/Referential/` | Commodity tariff codes table with 2-6 digit prefix search and chapter/heading breakdown |
| `ReferentialDetailDrawer.jsx` | `src/pages/dashboard/Referential/` | Slide-out inspection drawer displaying full attribute grid, glossary, and raw JSON |
| `mscReferentialService.js` | `src/services/` | Centralized frontend API client routing through LogisticsHQ backend |

---

## 4. Details of All Four Dataset Explorers

### A. Equipment Activity Codes Explorer
- **Search Capabilities:** Search keyword by activity description or activity code.
- **Filters:** Event Type (`EQUIPMENT`, `SHIPMENT`, `TRANSPORT`), Equipment Status (`LADEN`, `EMPTY`).
- **Displayed Columns:** Expand Toggle, Code (e.g. `LOAD`, `DISC`), Activity Description, DCSA Event Type, Classifier, Transport Mode, Facility Type, Equipment Status, EDI Mappings count, Action.
- **Nested EDI Mappings:** Expandable sub-rows display carrier activity codes, equipment status codes, and shipment status codes without flattening or losing hierarchical relationships.
- **Administrative Sync:** Admins can trigger immediate catalog synchronization via a dedicated button with live status feedback.

### B. Fleet Vessels Explorer
- **Search Capabilities:** Real-time search across vessel names, 7-digit IMO numbers, and radio call signs.
- **Live Lookup Toggle:** Allows users to query the live upstream MSC API if a vessel is missing from local cache.
- **Copyable IMO Pills:** Users can copy the 7-digit IMO number directly with visual feedback.
- **Displayed Columns:** Vessel Name, IMO Number, Call Sign, Flag State, Status (`ACTIVE`), Carrier (`MSC`), Inspect Action.

### C. UN/LOCODE Locations Explorer
- **Search Capabilities:** Search by port/terminal name or 5-character UN/LOCODE (e.g. `USNYC`, `NLRTM`).
- **Country Filter:** 2-character country code filter (e.g. `US`, `CN`, `NL`, `DE`).
- **Live Lookup Toggle:** Queries live MSC API if the port is not yet cached.
- **Displayed Columns:** UN/LOCODE (copyable pill with port icon), Port/Terminal Name, Country Code, Subdivision, Status (`AI`), Coordinates, Action.

### D. Harmonized System (HS) Codes Explorer
- **Search Capabilities:** Numeric prefix search (2, 4, or 6 digits) or text keyword search across commodity descriptions.
- **Hierarchy Breakdown:** Automatically extracts Chapter (2 digits) and Heading (4 digits) for customs tariff alignment.
- **Displayed Columns:** Formatted HS Code (e.g. `0901.21`), Chapter badge (`Ch. 09`), Heading (`0901`), Commodity Description, Status (`ACTIVE`), Action.

---

## 5. Internal API Integration Details

All frontend requests route through `mscReferentialService.js`:

| Method | Service Call | Backend Endpoint | Query / Body Parameters |
|--------|--------------|------------------|-------------------------|
| `GET` | `getEquipmentActivities(params)` | `/api/v1/carriers/msc/referential/equipment-activities` | `search`, `eventType`, `equipmentStatus`, `limit`, `offset` |
| `POST` | `syncEquipmentActivities()` | `/api/v1/carriers/msc/referential/equipment-activities/sync` | None (enforces `ADMIN` / `CARRIER_MANAGER`) |
| `GET` | `searchVessels(params)` | `/api/v1/carriers/msc/referential/vessels` | `search`, `liveLookup` (`live=true`), `limit`, `offset` |
| `GET` | `getVessel(vesselId)` | `/api/v1/carriers/msc/referential/vessels/:vesselId` | Path: `vesselId` (IMO or name) |
| `GET` | `searchUNLocations(params)` | `/api/v1/carriers/msc/referential/unlocationcodes` | `search`, `countryCode`, `liveLookup`, `limit`, `offset` |
| `GET` | `getUNLocation(unLocode)` | `/api/v1/carriers/msc/referential/unlocationcodes/:unLocode` | Path: `unLocode` (5-char code) |
| `GET` | `searchHSCodes(params)` | `/api/v1/carriers/msc/referential/hs-codes` | `search`, `prefix`, `liveLookup`, `limit`, `offset` |
| `GET` | `getHSCode(hsCode)` | `/api/v1/carriers/msc/referential/hs-codes/:hsCode` | Path: `hsCode` (6-digit code) |
| `GET` | `getSyncStatus()` | `/api/v1/carriers/msc/referential/sync-status` | None |
| `GET` | `getOverviewStats()` | Aggregates 5 parallel calls | Aggregated counts & sync metadata |

---

## 6. Search and Pagination Behavior

- **Clean Parameter Serialization:** Empty strings and undefined parameters are stripped before sending HTTP requests.
- **Standardized Pagination Controls:** Displays current page, total pages (`Page X of Y`), total items, and previous/next navigation buttons across all four explorers.
- **Search Reset:** Each explorer features a one-click "Reset" button that clears query fields, restores default pagination, and reloads the initial dataset.
- **Safe Response Normalization:** Handles both array and wrapped object structures (`res.items`, `res.data`, `res.total`) gracefully.

---

## 7. Synchronization UI Behavior

- **Visual Sync Health Table:** The Overview tab presents a dedicated card summarizing the synchronization state of all four reference datasets with status badges (`SUCCESS`, `PENDING`, `FAILED`), timestamps, and error messages.
- **In-Flight Request Protection:** While synchronization is in progress, the sync button is disabled, displays an inline CSS loading spinner, and prevents duplicate submissions.
- **Real Backend Confirmation:** The UI only displays a success alert after the backend responds with HTTP 200 and a valid sync confirmation payload.
- **RBAC-Gated Actions:** The sync action is only visible and accessible to users with `ADMIN`, `SUPER_ADMIN`, `CARRIER_MANAGER`, or `OWNER` roles. Read-only viewers see an informational restricted notice instead.

---

## 8. RBAC and Security Handling

- **Protected Route Access:** Guarded by `ProtectedRoute` and `useRBAC()`.
- **Read Permission Check:** Users without `SETTINGS:READ` are presented with a branded "Access Restricted" alert card and cannot access referential data.
- **Zero Secret Leakage:** No MSC subscription keys (`Ocp-Apim-Subscription-Key`), carrier credentials, or API secret tokens are present in frontend source code, state, or network calls.
- **Tenant Isolation:** All upstream requests automatically utilize the authenticated tenant organization's credentials via backend session validation.

---

## 9. Responsive Design Considerations

- **Adaptive Grid Layout:** Overview metric cards and EDI mapping cards automatically collapse from 4 columns to 2 columns on tablets, and 1 column on mobile screens.
- **Horizontal Scrolling Tables:** All data tables are wrapped in `.ref-table-container` with `overflow-x: auto` and `white-space: nowrap` headers to prevent layout breakage on smaller screens.
- **Slide-Out Drawer:** The `ReferentialDetailDrawer` adjusts its width to 100% on viewports below 768px, ensuring full readability of JSON payloads and attributes on mobile devices.
- **Touch-Friendly Controls:** Buttons, tabs, and copy pills maintain minimum 44px tap targets for mobile usability.

---

## 10. Files Created and Modified

### Created Files:
1. `frontend/src/services/mscReferentialService.js`: API client for all 9 referential endpoints.
2. `frontend/src/pages/dashboard/Referential/MscReferentialPage.jsx`: Main container page with tabs and switcher.
3. `frontend/src/pages/dashboard/Referential/MscReferentialPage.css`: Comprehensive design system stylesheet.
4. `frontend/src/pages/dashboard/Referential/ReferentialOverviewTab.jsx`: Overview cards and sync health table.
5. `frontend/src/pages/dashboard/Referential/EquipmentActivitiesExplorer.jsx`: Equipment activity codes table with nested EDI panel.
6. `frontend/src/pages/dashboard/Referential/VesselsExplorer.jsx`: Vessel fleet explorer with IMO copy pills and live lookup.
7. `frontend/src/pages/dashboard/Referential/UNLocationsExplorer.jsx`: UN/LOCODE port explorer with country filters.
8. `frontend/src/pages/dashboard/Referential/HSCodesExplorer.jsx`: Harmonized System commodity tariff explorer.
9. `frontend/src/pages/dashboard/Referential/ReferentialDetailDrawer.jsx`: Slide-out inspection drawer with raw JSON copy.
10. `frontend/src/__tests__/pages/Referential/MscReferentialPage.test.jsx`: 15 comprehensive Vitest tests.

### Modified Files:
1. `frontend/src/App.jsx`: Registered `/dashboard/referential` and `/dashboard/msc-referential` routes.
2. `frontend/src/layouts/AppShell/Sidebar.jsx`: Added `MSC Referential` item under `OPERATIONS`.
3. `frontend/src/services/demoInterceptor.js`: Added mock fallbacks for all referential endpoints in demo/offline sessions.
4. `frontend/src/pages/dashboard/ContractRates/MscContractRatesPage.jsx`: Updated 5-way switcher with Referential link.
5. `frontend/src/pages/dashboard/Schedules/SchedulesPage.jsx`: Updated 5-way switcher with Referential link.
6. `frontend/src/pages/dashboard/Schedules/OperationalVesselSchedulePage.jsx`: Updated 5-way switcher with Referential link.
7. `frontend/src/pages/dashboard/Schedules/JitEventsPage.jsx`: Updated 5-way switcher with Referential link.

---

## 11. Tests Executed and Actual Results

### A. Dedicated Referential Test Suite
```bash
npx vitest run src/__tests__/pages/Referential/MscReferentialPage.test.jsx
```

**Results:**
```
 ✓ src/__tests__/pages/Referential/MscReferentialPage.test.jsx (15 tests) 308ms
   ✓ TASK 4: MSC Referential — React Frontend Implementation (15)
     ✓ 1. renders page header, compliance badges, and 5-way navigation switcher
     ✓ 2. restricts access and renders unauthorized message when SETTINGS:READ is absent
     ✓ 3. displays aggregate metric cards and synchronization health table on overview tab
     ✓ 4. loads and renders equipment activity codes with DCSA and EDI mapping counts
     ✓ 5. expands nested EDI mappings row on toggle click without losing details
     ✓ 6. triggers filtered query when searching equipment activities by keyword and status
     ✓ 7. allows admin user to trigger equipment activity catalog synchronization
     ✓ 8. hides catalog synchronization trigger button for viewers without admin rights
     ✓ 9. searches vessel fleet records and allows copy of IMO identifier
     ✓ 10. passes liveLookup flag when enabled in vessel fleet search
     ✓ 11. searches UN/LOCODE locations and filters by country code
     ✓ 12. displays HS tariff codes and breaks down chapter and heading levels
     ✓ 13. opens detail slide-out drawer on inspect click with complete attribute grid
     ✓ 14. displays informative error banner when carrier service rejects search request
     ✓ 15. switches tabs smoothly and updates active navigation state

Test Files  1 passed (1)
     Tests  15 passed (15)
```

### B. Full Carrier Regression Suite
```bash
npx vitest run src/__tests__/pages/ContractRates/ src/__tests__/pages/Schedules/ src/__tests__/pages/Referential/
```

**Results:**
```
 ✓ src/__tests__/pages/Referential/MscReferentialPage.test.jsx (15 tests)
 ✓ src/__tests__/pages/ContractRates/MscContractRatesPage.test.jsx (17 tests)
 ✓ src/__tests__/pages/Schedules/JitEventsPage.test.jsx (14 tests)
 ✓ src/__tests__/pages/Schedules/OperationalVesselSchedulePage.test.jsx (18 tests)
 ✓ src/__tests__/pages/Schedules/SchedulesPage.test.jsx (12 tests)

Test Files  5 passed (5)
     Tests  76 passed (76)
  Duration  2.67s
```

### C. Frontend Production Build Verification
```bash
npm run build
```
**Results:** `vite build` completed in 2.68s with **zero errors**.

---

## 12. Screen Evidence & Interaction Flow

1. **Header & Navigation Switcher:**
   - Visual tags: `FREIGHT OS LOGISTICS`, `MSC MEDITERRANEAN SHIPPING COMPANY`, `REFERENTIAL API V1.0`, `Live Adapter Connected`
   - Switcher pills allow instant 1-click toggling between Commercial Schedules, Operational Schedules, JIT Calls, Contract Rates, and Referential.
2. **Overview Dashboard:**
   - 4 clickable KPI cards displaying live record counts for Equipment Activities, Fleet Vessels, UN/LOCODE Ports, and HS Codes.
   - Synchronization health table displaying spec standards, sync status, cached counts, and last sync timestamps.
3. **Equipment Activity Codes Explorer:**
   - Interactive table with DCSA tags (`EQUIPMENT`, `LADEN`, `ACT`).
   - Accordion expander displaying nested EDI mapping cards (`carrierEquipmentActivityCode`, `equipmentStatusCode`, `shipmentStatusCode`).
4. **Vessel Fleet Explorer:**
   - Search by name or IMO with copyable IMO pill and live carrier query toggle.
5. **UN/LOCODE Location Explorer:**
   - Search by port name with 2-letter country code filter (`US`, `NL`, `CN`).
6. **Harmonized System Explorer:**
   - 6-digit code directory with automatic Chapter (`Ch. 09`) and Heading (`0901`) badge breakdown.
7. **Inspection Drawer:**
   - Slide-out panel displaying formatted attributes and full raw JSON payload with a "Copy JSON" action.

---

## 13. Known Limitations

1. **Upstream Bulk Downloads:** MSC OpenAPI does not support wildcard queries to download their entire 100,000+ port catalog in a single call. As a result, vessel and UN/LOCODE records are discovered dynamically on lookup and persisted into local MySQL storage.
2. **Demo Interceptor in Tests:** When running in offline or demo modes, `demoInterceptor.js` provides mock fixtures. In live production environments with valid credentials, queries reach the live MSC APIM endpoint.

---

## 14. Dependencies & Readiness for Task 5

The frontend implementation is fully complete, tested, and ready for **Task 5: End-to-End, Security & Regression Testing**:
1. **Mock MSC Server Endpoints:** The mock MSC server script or live sandbox can validate full end-to-end network flows from frontend UI down to backend adapters.
2. **Role Verification:** Admin vs Viewer roles can be verified in end-to-end integration flows.
3. **Cross-Feature Verification:** Verified that Schedules, JIT, Contract Rates, and Referential navigate cleanly without collisions or memory leaks.

---
*Report compiled and verified following Task 4 completion.*

