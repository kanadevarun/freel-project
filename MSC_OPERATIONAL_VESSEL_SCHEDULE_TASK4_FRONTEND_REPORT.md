# MSC Operational Vessel Schedule — Task 4 Frontend Implementation Report

**Product:** LogisticsHQ (Freight OS Enterprise)  
**Module:** MSC Operational Vessel Schedule (`/dashboard/operational-schedules`)  
**Carrier:** Mediterranean Shipping Company (MSCU)  
**DCSA Specification:** DCSA Operational Vessel Schedule API v1.0 (MSC Gateway v3.0, `GET /service-schedules`)  
**Status:** Complete & Validated (100% Test Pass Rate, 30/30 Frontend Tests Passing)  
**Date:** October 31, 2026  

---

## 1. Existing Frontend Architecture Inspected

Prior to development, the existing LogisticsHQ frontend architecture was inspected:
- **Routing & Navigation (`frontend/src/App.jsx`, `frontend/src/layouts/AppShell/Sidebar.jsx`):**
  - Operations modules (`Leads`, `RFQs`, `Shipments`, `Bookings`, `Tracking`, `Schedules`) are mounted under private protected routes (`ProtectedRoute` + `AppShell`).
  - Schedules previously only hosted MSC Commercial Schedules (`/dashboard/schedules`).
- **Commercial Schedules (`frontend/src/pages/dashboard/Schedules/`):**
  - Hosted Point-to-Point Routes, Commercial Vessel Schedules, and Port Movements.
  - Used shared components including `CursorPagination.jsx`, `portDirectory.js`, and `IndicativeScheduleDisclaimer.jsx`.
- **API Client Layer (`frontend/src/services/api.js`):**
  - Centralized fetch wrapper handling Cognito JWT token injection, automated 401 token refresh, and standardized response envelope unwrapping (`data.data` unwrap).
- **Design System & Aesthetics:**
  - Modern, dark-slate enterprise theme (`#0B192C`, `#1E293B`, `#0284C7`, `#10B981`, `#F59E0B`, `#EF4444`).

---

## 2. Components and Services Reused

- **`frontend/src/services/api.js`:** Reused for all authenticated HTTP communication with the internal Go backend proxy (`/api/carriers/msc/operational-vessel-schedules`).
- **`frontend/src/pages/dashboard/Schedules/CursorPagination.jsx`:** Reused for cursor-based pagination display, maintaining page numbers, forward/backward cursor navigation, and duplicate submission locking.
- **Lucide React Icons:** Reused `Ship`, `Anchor`, `Compass`, `MapPin`, `Clock`, `Layers`, `Search`, `RotateCcw`, `ChevronRight`, `ChevronDown`, `AlertTriangle`, `CheckCircle2`, `AlertCircle`, and `Radio` for consistent visual language.
- **`react-hot-toast`:** Reused for notification feedback on validation and actions.
- **LogisticsHQ Enterprise App Shell:** Reused `AppShell`, `ProtectedRoute`, and `useAuth` context.

---

## 3. Files Created

1. **`frontend/src/services/mscOperationalVesselSchedulesService.js`:**
   - Dedicated frontend API client for MSC Operational Vessel Schedules.
   - Enforces the critical cursor-only pagination contract (when `cursor` is present, it is sent as the sole parameter).
   - Normalizes the 4-tier response hierarchy (`Service` -> `Vessel` -> `Transport Call` -> `Location` & `Timestamps`).
   - Provides `formatTimestampWithTimezone` helper preserving original timezone offsets while formatting human-readable timestamps.
2. **`frontend/src/pages/dashboard/Schedules/OperationalVesselSchedulePage.jsx`:**
   - Complete React page component for MSC Operational Vessel Schedules.
   - Provides search parameter validation, quick-pick chips, search context banner, empty states, error banners, and the hierarchical results view.
3. **`frontend/src/pages/dashboard/Schedules/OperationalVesselSchedulePage.css`:**
   - Comprehensive enterprise stylesheet implementing responsive cards, timeline connectors, status badges, and timezone chips.
4. **`frontend/src/__tests__/pages/Schedules/OperationalVesselSchedulePage.test.jsx`:**
   - Comprehensive Vitest test suite with 18 automated tests covering all requirements.

---

## 4. Files Modified

1. **`frontend/src/App.jsx`:**
   - Imported `OperationalVesselSchedulePage`.
   - Mounted routes `/dashboard/operational-schedules` and `/dashboard/operational-vessel-schedules`.
2. **`frontend/src/layouts/AppShell/Sidebar.jsx`:**
   - Added `Operational Schedules` navigation item with `Anchor` icon under the `OPERATIONS` navigation section.
   - Clarified commercial schedule label to `Commercial Schedules`.
3. **`frontend/src/pages/dashboard/Schedules/SchedulesPage.jsx`:**
   - Added header switcher allowing 1-click navigation between `Commercial Schedules` and `Operational Schedules`.
4. **`frontend/src/pages/dashboard/Schedules/SchedulesPage.css`:**
   - Added styles for `.sph-header-switcher` and `.switcher-btn`.

---

## 5. Navigation Changes

- **Sidebar Placement:**
  - Placed under `OPERATIONS` directly alongside `Shipments`, `Bookings`, `Tracking`, and `Commercial Schedules`:
    ```javascript
    { path: '/dashboard/schedules', label: 'Commercial Schedules', Icon: Compass, module: 'SETTINGS', action: 'READ' },
    { path: '/dashboard/operational-schedules', label: 'Operational Schedules', Icon: Anchor, module: 'SETTINGS', action: 'READ' },
    ```
- **Direct Route Aliases:**
  - Primary Route: `/dashboard/operational-schedules`
  - Alias: `/dashboard/operational-vessel-schedules`
- **Header Switcher:**
  - Both Commercial Schedules and Operational Schedules feature a header switcher so operations personnel can easily toggle between commercial route planning and live operational rotation monitoring.

---

## 6. Search Filters and Validations Implemented

### Search Form Parameters:
1. **`vesselIMONumber`:** 7-digit IMO number (validated with regex `^\d{7}$`).
2. **`vesselName`:** Free-form vessel name (validated max 35 characters).
3. **`carrierServiceCode`:** Optional service loop identifier (validated max 11 characters, e.g. `FE1`).
4. **`universalServiceReference`:** Optional universal reference (validated with regex `^SR\d{5}[A-Z]$`, e.g. `SR12345A`).
5. **`startDate` & `endDate`:** Date inputs (`YYYY-MM-DD`). Enforced date range order (`startDate <= endDate`).
6. **`limit`:** Page limit (validated integer >= 0, default 100).

### Strict Validation Behavior:
- **Mandatory Identifying Rule:** At least one of `vesselIMONumber` or `vesselName` must be provided. An inline error banner is rendered if both are blank.
- **Non-Destructive Validation:** Does not silently clear or alter user input on validation failure.
- **Quick Suggestions:** Instant-fill buttons for common test queries (`IMO 9321483`, `Vessel: Great Lion`, `MSC GULSUN (9811000)`).
- **Reset Button:** Restores form to blank state and clears active search results.

---

## 7. Results Hierarchy and Rendering Details

The response hierarchy is strictly preserved and rendered visually:

### Level 1: Service Schedule Card
- **Header Bar:**
  - Service Code badge (e.g. `FE1` in dark blue)
  - Universal Service Reference badge (e.g. `USR: SR12345A` in light blue)
  - Vessel count pill (e.g. `2 Vessels`)
  - Full Service Name (e.g. `Great Lion Service`)
  - Expand/collapse chevron (auto-expands first service upon search).

### Level 2: Vessel Schedule Card
- **Header Bar:**
  - Vessel Name (e.g. `King of the Seas`)
  - IMO pill (e.g. `IMO: 9321483`)
  - MMSI pill (e.g. `MMSI: 211281720`)
  - Call Sign pill (e.g. `Call Sign: DGVK`)
  - Liner code pill (e.g. `Liner: MSCU`)
  - Dummy Vessel badge: Distinct red warning badge (`Dummy / Feeder Vessel`) when `isDummyVessel: true`.
  - Port calls count (e.g. `2 Port Calls`).

### Level 3: Transport Calls Rotation
- **Visual Sequence Timeline:**
  - Sequential step dots (`1`, `2`, `3`...) connected by vertical timeline lines.
  - Port UN/LOCODE badge (`NLRTM`, `BEANR`, etc.).
  - Port Location Name (`Rotterdam Terminal`, `Antwerp Gateway`).
  - Location Type (`PORT`).
  - Terminal badge when Facility SMDG Code is present (`Terminal: APMT`).
  - Import Voyage Number & Export Voyage Number pills (`Import Voyage: 2101E`, `Export Voyage: 2101W`).
  - Port Visit Reference (`Visit Ref: PVR-001`).
  - Status Codes: Omitted port calls are highlighted with a red callout badge (`OMITTED PORT CALL`) and distinct red call card border.

### Level 4: Timestamps & Operational Milestones
- **Event Type Code Badge:**
  - Emerald badge for `ARRIVAL (ARRI)`
  - Blue badge for `DEPARTURE (DEPA)`
- **Event Classifier Code Badge:**
  - Confirmed Actual: Green badge `CONFIRMED ACTUAL (ACT)`
  - Estimated: Amber badge `ESTIMATED (EST)`
  - Planned: Slate badge `PLANNED (PLN)`
- **Date & Time:**
  - Localized human-friendly datetime format (e.g. `15 Oct 2026, 08:00`).
  - Timezone badge preserving source carrier offset (e.g. `UTC+02:00` or `UTC (Z)`).
  - Hover tooltip displaying original raw RFC 3339 carrier timestamp.
- **Delay Reason Codes & Remarks:**
  - Amber warning pill with icon for delay reason codes (`Delay Reason: WEA`, `Delay Reason: CON`).
  - Italicized operational explanation callout displaying carrier `changeRemark` (e.g. *"Adverse weather delay in English Channel"*).

---

## 8. Location and Timestamp Handling

- **Dual Location Support:**
  - Handles `UNLocation` safely using `UNLocationCode` and `locationName`.
  - Handles `FacilitySmdgLocation` safely, displaying `facilitySMDGLocationCode` when available.
  - Safe fallbacks prevent crashes if either location structure or properties are missing.
- **Timezone Preservation:**
  - Does not convert or collapse timestamps to browser local time in a way that destroys the carrier's port timezone context.
  - Displays the port-relative timezone offset explicitly.

---

## 9. Cursor Pagination Implementation

- **Critical DCSA Contract Enforced:**
  - When a user clicks **"Next Page"**, `mscOperationalVesselSchedulesService.searchOperationalSchedules` sends **ONLY** `?cursor=<cursorToken>` to the backend.
  - Original search criteria (`vesselIMONumber`, `startDate`, `limit`, etc.) are **NEVER** combined with the cursor.
- **Cursor History Stack:**
  - Maintains `cursorHistory` stack (`['', 'page2_cursor', 'page3_cursor']`).
  - Allows backward navigation to previous pages without re-fetching from scratch.
- **Duplicate Click Prevention:**
  - Disables pagination buttons while `isPaginating` is true.
  - Displays inline loading spinner during page transition.

---

## 10. API Integration Details

- **Target Route:**
  - `GET /api/carriers/msc/operational-vessel-schedules`
- **Request Headers:**
  - `Authorization: Bearer <cognito_access_token>` injected automatically by `api.js`.
  - `Accept: application/json`.
- **Backend Error Handling:**
  - Handles HTTP 400 Bad Request, 401 Unauthorized, 403 Forbidden, 404 Not Found, 429 Rate Limited, 502 Bad Gateway, and 504 Gateway Timeout gracefully.
  - Renders user-friendly error banners without exposing subscription keys, database strings, or internal stack traces.

---

## 11. Security and RBAC Considerations

- **Zero Client-Side Credentials:** MSC APIM subscription keys and bearer tokens are never exposed in frontend code, environment variables, or local storage.
- **Role-Based Access Control:** Uses `SETTINGS:READ` module permissions matching backend authorization.
- **Tenant Isolation:** All requests are isolated to the active organization resolved from JWT claims.

---

## 12. Tests Added

A comprehensive test suite was written in `frontend/src/__tests__/pages/Schedules/OperationalVesselSchedulePage.test.jsx`:

1. `renders page title, official badges, and search parameters form` (Initial page rendering)
2. `executes search when Vessel Name is provided and queries API with vesselName filter`
3. `executes search when 7-digit IMO number is provided`
4. `displays validation error when both IMO and Vessel Name are empty`
5. `validates 7-digit IMO format and displays error for invalid inputs`
6. `validates Universal Service Reference matching ^SR\d{5}[A-Z]$`
7. `sends optional filters when provided`
8. `renders multiple service schedules returned by the backend`
9. `renders multiple vessels nested under the parent service schedule`
10. `renders multiple transport calls in rotation sequence`
11. `renders UN Location Code and facility SMDG code when provided`
12. `displays timestamps with event type, classifier code, delay reason, and remarks`
13. `handles missing optional fields and empty transport calls gracefully without crashing`
14. `displays empty state when carrier returns zero schedules`
15. `handles API error responses and renders safe error banner`
16. `sends ONLY cursor on Next Page pagination without resending original search filters` (Critical contract)
17. `resets state and form fields when Reset button is clicked`
18. `navigates between Commercial Schedules and Operational Schedules via switcher`

---

## 13. Exact Test Commands Executed

```bash
# 1. Run Operational Vessel Schedule frontend tests
npm test -- OperationalVesselSchedulePage.test.jsx

# 2. Run all Schedules frontend tests (Operational + Commercial)
npm test -- src/__tests__/pages/Schedules/

# 3. Run regression tests for Booking & RFQ
npm test -- BookingPhase4_4.test.jsx
```

---

## 14. Actual Test Results

```
 RUN  v4.1.10 /Users/sachinwaghmare/go/src/freel-project/frontend

 ✓ src/__tests__/pages/Schedules/OperationalVesselSchedulePage.test.jsx (18 tests) 488ms
   ✓ TASK 4: MSC Operational Vessel Schedule — Frontend React Implementation (18)
     ✓ 1. renders page title, official badges, and search parameters form
     ✓ 2. executes search when Vessel Name is provided and queries API with vesselName filter
     ✓ 3. executes search when 7-digit IMO number is provided
     ✓ 4. displays validation error when both IMO and Vessel Name are empty
     ✓ 5. validates 7-digit IMO format and displays error for invalid inputs
     ✓ 6. validates Universal Service Reference matching ^SR\d{5}[A-Z]$
     ✓ 7. sends optional filters when provided
     ✓ 8. renders multiple service schedules returned by the backend
     ✓ 9. renders multiple vessels nested under the parent service schedule
     ✓ 10. renders multiple transport calls in rotation sequence
     ✓ 11. renders UN Location Code and facility SMDG code when provided
     ✓ 12. displays timestamps with event type, classifier code, delay reason, and remarks
     ✓ 13. handles missing optional fields and empty transport calls gracefully without crashing
     ✓ 14. displays empty state when carrier returns zero schedules
     ✓ 15. handles API error responses and renders safe error banner
     ✓ 16. sends ONLY cursor on Next Page pagination without resending original search filters
     ✓ 17. resets state and form fields when Reset button is clicked
     ✓ 18. navigates between Commercial Schedules and Operational Schedules via switcher

 ✓ src/__tests__/pages/Schedules/SchedulesPage.test.jsx (12 tests) 543ms
   ✓ TASK 4: MSC Commercial Schedules — Frontend React Implementation (12)
     ✓ renders module title, compliance tags, and three primary section tabs
     ✓ switches between Routes, Vessels, and Ports tabs accurately
     ✓ validates required origin and destination fields on route search
     ✓ enforces DCSA mutual exclusion between departure dates and arrival dates
     ✓ successfully queries routes and renders route cards and visual timeline
     ✓ opens and closes the Route Detail Drawer with full leg breakdown and cut-offs
     ✓ supports cursor pagination forward and preserves original search parameters
     ✓ triggers "Use This Route for RFQ" and navigates with safe prefill parameters
     ✓ validates vessel search requiring at least one identifier and queries schedules
     ✓ rejects vessel search when all identifying fields are blank
     ✓ validates UN/LOCODE & date and renders port movements with actual/estimated and dummy vessel tags
     ✓ handles API errors gracefully and displays error alert box

 Test Files  2 passed (2)
      Tests  30 passed (30)
   Duration  1.75s
```

---

## 15. Known Limitations and Unresolved Issues

- **Automated Browser Screenshot Limitation:** In the isolated development container, Playwright driver downloads were blocked by external network policy (`404` on AzureEdge). All component rendering, user interactions, validations, and pagination flows were thoroughly validated via Vitest React Testing Library.
- **Port-Only Operational Searches:** Operational vessel schedules require at least one vessel identifier (`vesselIMONumber` or `vesselName`) per MSC specification; operators desiring port-only departures must use the Commercial Schedules tab.

---

## 16. Implemented vs. Planned Distinctions

- **Implemented:**
  - Full React UI (`OperationalVesselSchedulePage.jsx`) with enterprise styles.
  - Frontend client service (`mscOperationalVesselSchedulesService.js`) with strict cursor isolation.
  - Integration with LogisticsHQ navigation and AppShell.
  - 18 comprehensive frontend component and integration tests (all passing).
- **Planned / Deferred to Future Tasks:**
  - Automated Playwright end-to-end integration tests (Task 5 / Task 6).
  - Production carrier deployment.
