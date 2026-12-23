# ONE Commercial Schedules — Task 5: Frontend Integration & End-to-End Testing Report

## Executive Summary

Task 5 delivers the frontend integration, multi-carrier presentation, telemetry status display, and end-to-end testing for the **ONE Commercial Schedules** integration (DCSA Commercial Schedules 1.0.0, OpenAPI 3.0.3 v1.0.9) in LogisticsHQ.

Building upon:
1. `ONE_COMMERCIAL_SCHEDULES_TASK1_ARCHITECTURE_AUDIT.md`
2. `ONE_COMMERCIAL_SCHEDULES_TASK2_BACKEND_FOUNDATIONS_REPORT.md`
3. `ONE_COMMERCIAL_SCHEDULES_TASK3_ADAPTER_IMPLEMENTATION_REPORT.md`
4. `ONE_COMMERCIAL_SCHEDULES_TASK4_PERSISTENCE_SYNC_REPORT.md`
5. The official ONE Commercial Schedules Swagger specification (`Pasted text(20261106-095457).txt`)

The existing schedules architecture has been unified into a multi-carrier system supporting both **Ocean Network Express (ONE)** and **Mediterranean Shipping Company (MSC)**. Users can query verified Point-to-Point routes, Vessel voyage rotations, and Port terminal calls, view relational persistence cache freshness, trigger on-demand sync operations, and seamlessly convert discovered route corridors into RFQ quotation drafts.

All **22 frontend unit and component tests** (12 in `OneCommercialSchedules.test.jsx`, 10 in `commercialSchedulesService.test.js`) passed with zero errors, alongside 100% passing tests across existing schedule modules (56 tests total in `src/__tests__/pages/Schedules/`), ONE Track & Trace (6 tests), and all 29 Go backend verification tests. Production Vite compilation succeeded in 2.51s with 0 errors.

---

## 1. Findings from Tasks 1–4 Reused

- **Task 1 (Architecture Audit):** Identified that the Schedules module hardcoded MSC SCAC (`MSCU`) and DCSA CS v1.0.3 styling. Confirmed that ONE DCSA CS v1.0.0 uses identical core corridor structures (`placeOfReceipt`, `placeOfDelivery`, `receiptTypeAtOrigin`, `deliveryTypeAtDestination`, `cargoType`) but lacks cursor pagination.
- **Task 2 (Backend Foundations):** Established OAuth2 Client Credentials negotiation (`POST /v1/oauth/accesstoken`), `apikey` header propagation, token caching, AES-256-GCM credential encryption, and `domain.CapCommercialSchedules` capability checks.
- **Task 3 (Adapter Implementation):** Implemented dual-format JSON decoding in `OneAdapter`, resolving both wrapped `{ "solutions": [...] }` and direct array `[ ... ]` responses, alongside normalizers for partner codes and UTC ISO 8601 timestamps.
- **Task 4 (Persistence & Synchronization):** Established MySQL tables (Migration 136), composite unique indexes, in-memory multi-tenant caching (`ScheduleCache`), and background synchronization (`CarrierSyncEngine`) with fallback preservation of successful data on upstream failures.

---

## 2. Existing Frontend Architecture Reused

1. **Enterprise Design System:** Reused LogisticsHQ's CSS tokens, typography, breadcrumb headers, card layouts, loading spinners, alert banners, and drawer modals from `SchedulesPage.css`.
2. **Component Library:** Reused `RouteJourneyTimeline`, `IndicativeScheduleDisclaimer`, `RouteCard`, `RouteDetailDrawer`, `CursorPagination`, and Lucide icons (`Compass`, `Ship`, `MapPin`, `Anchor`, `Clock`, `RotateCw`, `FilePlus`).
3. **Internal API Client:** Reused `frontend/src/services/api.js` with standard request interceptors, authorization bearer headers, and tenant isolation.
4. **Port Directory:** Extended `frontend/src/pages/dashboard/Schedules/portDirectory.js` with Duisburg (`DEFBG`) to resolve UN/LOCODEs and hub ports.

---

## 3. Navigation and Routing Changes

- **Route Preservation:** Preserved standard URL `/dashboard/schedules`.
- **Carrier Query Parameter Support:** Added `?carrier=one` and `?carrier=msc` query parameter synchronization.
  - When no carrier parameter is present, defaults safely to `'msc'`, preserving 100% backward compatibility for existing links and tests.
  - When switched to ONE, header title displays `ONE Commercial Schedules`, carrier badge displays `OCEAN NETWORK EXPRESS (ONE)` with ONE magenta branding (`#BE185D` / `#FDF2F8`), and specification tag displays `DCSA COMMERCIAL SCHEDULES V1.0.0`.
- **Carrier Switcher:** Added an accessible carrier switch button group in the page header allowing one-click toggling between MSC and ONE.

---

## 4. Screens and Components Implemented

### 4.1 Multi-Carrier Client Service (`commercialSchedulesService.js`)
Handles all communication with LogisticsHQ backend schedule endpoints:
- `searchRoutes(carrier, params)`: `GET /api/v1/carriers/{carrier}/commercial-schedules/routes`
- `searchVessels(carrier, params)`: `GET /api/v1/carriers/{carrier}/commercial-schedules/vessels`
- `searchPorts(carrier, params)`: `GET /api/v1/carriers/{carrier}/commercial-schedules/ports`
- `getSyncStatus(carrier, scheduleType)`: `GET /api/v1/carriers/{carrier}/commercial-schedules/sync-status`
- `triggerSync(carrier, payload)`: `POST /api/v1/carriers/{carrier}/commercial-schedules/sync`
- `getPersistedRoutes(carrier, params)`: `GET /api/v1/carriers/{carrier}/commercial-schedules/routes/persisted`
- `getPersistedPorts(carrier, params)`: `GET /api/v1/carriers/{carrier}/commercial-schedules/ports/persisted`
- `getPersistedVessels(carrier, params)`: `GET /api/v1/carriers/{carrier}/commercial-schedules/vessels/persisted`
Includes robust normalizers (`normalizeRouteSolution`, `normalizeVesselSchedules`, `normalizePortSchedules`) accommodating both ONE and MSC response formats.

### 4.2 Sync Telemetry & Freshness Bar (`SchedulesPage.jsx`)
Rendered directly above the section tabs:
- Carrier Tag: `ONE (ONEY)` in magenta vs `MSC (MSCU)` in amber.
- Sync Status Pill: `FRESH` (green), `STALE` (amber), `SYNCING` (blue), or `FAILED` (red).
- Last Synced Timestamp: Displays human-readable time from `fetched_at` metadata.
- "Sync Now" Button: Dispatches on-demand background synchronization with animated spinning indicator and toast feedback.

### 4.3 Adapted Point-to-Point Routes (`RouteSearchForm.jsx`, `RouteCard.jsx`, `RouteDetailDrawer.jsx`)
- Default corridor for ONE set to Duisburg (`DEFBG`) → Antwerp (`BEANR`).
- Supports documented receipt/delivery types (`CY`, `SD`, `CFS`) and cargo types (`DRY`, `REEFER`).
- Enforces DCSA mutual exclusion between departure date windows and arrival date windows.
- Masks cursor pagination when ONE is selected (since ONE DCSA CS 1.0.0 does not specify cursor pagination).
- "Use This Route for RFQ" prefills RFQ creation draft with `carrier: 'ONEY'`, `carrier_name: 'Ocean Network Express (ONE)'`, origin, destination, vessel name, voyage number, service code, and ETD/ETA.

### 4.4 Adapted Vessel Schedules (`VesselScheduleSection.jsx`)
- Default IMO set to `9792682` (`ONE APUS`), operator code `ONEY`.
- Title and loading banners dynamically brand to `Search ONE Vessel Schedules`.
- Renders voyage rotations, port call sequence, facility codes, and distinguishes Actual (`ACT`) vs Estimated (`EST`) timestamps.

### 4.5 Adapted Port Schedules (`PortScheduleSection.jsx`)
- Supports UN/LOCODE querying (e.g. `NLRTM`, `JPTYO`, `BEANR`).
- Title and loading banners dynamically brand to `Search ONE Port Schedules & Vessel Calls`.
- Renders scheduled arrivals and departures, vessel IMO, carrier service codes, and terminal facility names.

---

## 5. Search Forms and Validation Behavior

| Form | Field | Validation Rule | Error Feedback |
| :--- | :--- | :--- | :--- |
| **P2P Routes** | `placeOfReceipt` | Required, 5 alphanumeric UN/LOCODE | `"Place of Receipt (Origin UN/LOCODE) is required"` / `"Invalid UN/LOCODE format"` |
| **P2P Routes** | `placeOfDelivery` | Required, 5 alphanumeric UN/LOCODE | `"Place of Delivery (Destination UN/LOCODE) is required"` / `"Invalid UN/LOCODE format"` |
| **P2P Routes** | Port Pair | Origin cannot equal Destination | `"Destination must be different from origin port"` |
| **P2P Routes** | Date Range Mode | Departure OR Arrival (mutually exclusive) | `"Carrier API restriction: You can filter by Departure Dates OR Arrival Dates, but not both simultaneously."` |
| **P2P Routes** | Date Ordering | End Date cannot precede Start Date | `"End Date cannot be before Start Date"` |
| **Vessel** | Identifier | At least one identifying filter required | `"Please provide at least one identifying filter (e.g. Vessel IMO, Name, Service Code, Voyage Number, or UN/LOCODE)."` |
| **Vessel** | `vesselIMONumber` | Exactly 7 numeric digits | `"Vessel IMO Number must be exactly 7 digits (e.g. 9811000)."` |
| **Port** | `unLocationCode` | Required, 5 alphanumeric UN/LOCODE | `"UN/LOCODE is required (e.g. NLRTM, INNSA, SGSIN)."` |
| **Port** | `scheduleDate` | Required, ISO date `YYYY-MM-DD` | `"Schedule Date is required (YYYY-MM-DD)."` |

---

## 6. Backend API Integration Details

```mermaid
sequenceDiagram
    autonumber
    actor User as LogisticsHQ Operator
    participant UI as SchedulesPage (React)
    participant Svc as commercialSchedulesService
    participant Backend as LogisticsHQ API (/api/v1/carriers/one/...)
    participant Cache as ScheduleCache (In-Memory)
    participant DB as MySQL (Migration 136)
    participant Adapter as OneAdapter
    participant ONE as ONE Carrier DCSA Gateway

    User->>UI: Selects "ONE" Carrier & Submits Route Search (DEFBG -> BEANR)
    UI->>Svc: searchRoutes('one', params)
    Svc->>Backend: GET /api/v1/carriers/one/commercial-schedules/routes?placeOfReceipt=DEFBG&placeOfDelivery=BEANR
    Backend->>Cache: Lookup tenant cache key (Org:1, ONE, DEFBG:BEANR)
    alt Cache Miss
        Backend->>DB: Query carrier_schedule_point_to_point_routes
        alt Not in DB or Stale
            Backend->>Adapter: GetPointToPointRoutes(ctx, req)
            Adapter->>ONE: GET /v1/point-to-point-routes (Bearer token + apikey)
            ONE-->>Adapter: 200 OK (DCSA JSON)
            Adapter-->>Backend: Normalized Routes
            Backend->>DB: Upsert route solutions & sync_status='FRESH'
            Backend->>Cache: Store in tenant memory cache
        end
    end
    Backend-->>Svc: 200 OK { solutions: [...], total_solutions: 1 }
    Svc->>Svc: normalizeRouteSolution(...)
    Svc-->>UI: Render Route Cards & Visual Timeline
```

---

## 7. Results Presentation

1. **Route Results:**
   - Solution badge: `ONE Option #1`.
   - Corridor summary: Origin (`DEFBG Duisburg`) with ETD, Destination (`BEANR Antwerp`) with ETA, total transit duration (`14 Days`), and direct/transshipment badge (`Direct Sailing`).
   - Vessel strip: Vessel Name (`ONE APUS`), IMO chip (`IMO 9792682`), Voyage (`2405E`), and Service (`FE3`).
   - Cut-off chips: VGM Cut-Off and Documentation Cut-Off.
   - Interactive Route Journey Timeline showing origin gate-in, vessel voyage, and destination discharge.
2. **Route Detail Drawer:**
   - Header with carrier pill (`Ocean Network Express (ONE)`), SCAC (`ONEY`), and specification (`DCSA CS v1.0.0`).
   - Detailed transport leg breakdown with facilities, timestamps, and cut-off deadlines.
   - "Use This Route for RFQ" action button.
3. **Vessel Schedules List:**
   - Vessel card with vessel name, IMO, carrier service code, and voyage number.
   - Interactive accordion expanding complete voyage call sequence table with sequence number, port code, terminal name, arrival/departure timestamps, and ACT/EST event classifiers.
4. **Port Schedules Grid:**
   - Header with resolved port name, country, and query date.
   - Movement filter tabs: All Movements, Arrivals, Departures.
   - Table detailing movement direction, event timestamp, actual vs estimated status, vessel name, IMO number, voyage, service, and terminal code.

---

## 8. Data Freshness and Synchronization Status Display

- **Telemetry Badge:** Directly exposes the persistence status returned by the backend:
  - `FRESH`: Data was synchronized and verified within TTL.
  - `STALE`: Data is preserved from a previous successful fetch but exceeded standard refresh interval.
  - `SYNCING`: Background synchronization task is actively querying upstream carrier endpoints.
  - `FAILED`: Indicates an upstream synchronization issue occurred, but existing schedule records remain preserved for continuous operational visibility.
- **Data Source Indicator:** Informs the operator that data is loaded from verified relational persistence with live gateway fallback.
- **Non-Destructive Error Policy:** Upstream HTTP 5xx errors or timeouts present a visible alert box (`"ONE DCSA Commercial Schedules upstream gateway timeout"`) without wiping previously retrieved or persisted routes.

---

## 9. Authentication and Authorization Handling

- All requests route through LogisticsHQ's internal API (`/api/v1/...`).
- No provider API keys, client secrets, or OAuth tokens are ever stored in `localStorage`, `sessionStorage`, cookies, or browser memory.
- Backend verifies `authGuard.RequireAuth` and RBAC permission `RequirePermission(rbac.ResourceSettings, rbac.ActionRead)`.
- Tenant isolation: Multi-tenant partitioning by `userCtx.OrgID` ensures users only access commercial schedules configured for their organization.

---

## 10. Responsive Design and Accessibility Checks

- **Desktop (1440px+):** Full 3-column corridor summary, inline action buttons, and complete voyage tables.
- **Tablet (768px - 1024px):** Form fields reflow into 2-column grid; drawer expands to 80% screen width.
- **Mobile (375px - 640px):** Single-column layout; quick select buttons wrap cleanly; horizontal overflow eliminated; tap targets exceed 44px.
- **Accessibility:**
  - Form inputs linked to `<label>` elements via `htmlFor` / `id`.
  - Section tabs implement `role="tab"`, `aria-selected`, and `role="tablist"`.
  - Drawer modal includes `role="dialog"`, `aria-modal="true"`, and accessible close button (`aria-label="Close drawer"`).
  - Screen reader friendly text and semantic HTML throughout.

---

## 11. Exact Files Created and Modified

### Created Files
1. `frontend/src/services/commercialSchedulesService.js` — Unified multi-carrier schedules API client service with DCSA normalizers.
2. `frontend/src/__tests__/pages/Schedules/OneCommercialSchedules.test.jsx` — 12 Vitest tests covering ONE Commercial Schedules UI, validation, and multi-carrier workflows.
3. `frontend/src/__tests__/services/commercialSchedulesService.test.js` — 10 Vitest tests covering service query builders, normalizers, and endpoint routing.

### Modified Files
1. `frontend/src/pages/dashboard/Schedules/portDirectory.js` — Added Duisburg (`DEFBG`) to `PORT_DIRECTORY` and `COMMON_HUB_PORTS`.
2. `frontend/src/pages/dashboard/Schedules/SchedulesPage.jsx` — Added carrier selector (MSC vs ONE), telemetry status bar, on-demand "Sync Now" button, and dynamic carrier routing.
3. `frontend/src/pages/dashboard/Schedules/SchedulesPage.css` — Added ONE carrier badge styling (`#BE185D` / `#FDF2F8`), carrier switch button styles, and telemetry bar styling.
4. `frontend/src/pages/dashboard/Schedules/RouteSearchForm.jsx` — Added `carrier` awareness, default Duisburg (`DEFBG`) → Antwerp (`BEANR`) corridor for ONE, and filter masking.
5. `frontend/src/pages/dashboard/Schedules/RouteCard.jsx` — Dynamic carrier code, badge, and RFQ prefill carrier parameters.
6. `frontend/src/pages/dashboard/Schedules/RouteDetailDrawer.jsx` — Dynamic carrier branding, SCAC (`ONEY` vs `MSCU`), and specification tag.
7. `frontend/src/pages/dashboard/Schedules/VesselScheduleSection.jsx` — Dynamic carrier branding, default IMO `9792682` (`ONE APUS`), and carrier service routing.
8. `frontend/src/pages/dashboard/Schedules/PortScheduleSection.jsx` — Dynamic carrier branding, error messages, and carrier service routing.

---

## 12. Tests Added

### `frontend/src/__tests__/pages/Schedules/OneCommercialSchedules.test.jsx` (12 Tests)
1. `renders ONE header, ONE branding badges, DCSA v1.0.0 spec tag, and sync telemetry` (PASS)
2. `allows switching between MSC and ONE carriers with updated context` (PASS)
3. `triggers on-demand sync via Sync Now button and handles success` (PASS)
4. `defaults to Duisburg (DEFBG) -> Antwerp (BEANR) when carrier is ONE` (PASS)
5. `validates UN/LOCODE format and enforces mutual exclusion on ONE date filters` (PASS)
6. `queries ONE Point-to-Point routes and renders route cards and visual timeline` (PASS)
7. `handles empty route search results gracefully with clean message` (PASS)
8. `handles ONE gateway errors and renders alert banner` (PASS)
9. `opens Route Detail Drawer with ONE carrier tag, SCAC ONEY, and navigates to RFQ draft` (PASS)
10. `switches to Vessel Schedules tab with ONE defaults (IMO 9792682 / ONE APUS)` (PASS)
11. `queries ONE vessel schedules and renders voyage port calls sequence` (PASS)
12. `switches to Port Schedules tab and searches ONE port calls` (PASS)

### `frontend/src/__tests__/services/commercialSchedulesService.test.js` (10 Tests)
1. `buildQueryString: serializes non-empty parameters and omits null/undefined/empty` (PASS)
2. `buildQueryString: returns empty string when no valid parameters provided` (PASS)
3. `normalizeRouteSolution: normalizes DCSA route solutions and computes transit duration if missing` (PASS)
4. `normalizeVesselSchedules: flattens nested DCSA vesselSchedules and transportCalls` (PASS)
5. `searchRoutes calls /api/v1/carriers/one/commercial-schedules/routes` (PASS)
6. `searchVessels calls /api/v1/carriers/one/commercial-schedules/vessels` (PASS)
7. `searchPorts calls /api/v1/carriers/one/commercial-schedules/ports` (PASS)
8. `getSyncStatus calls /api/v1/carriers/one/commercial-schedules/sync-status` (PASS)
9. `triggerSync calls POST /api/v1/carriers/one/commercial-schedules/sync` (PASS)
10. `getPersistedRoutes calls /api/v1/carriers/one/commercial-schedules/routes/persisted` (PASS)

---

## 13. Exact Commands Executed and Actual Results

| Test Suite / Command | Execution Command | Result | Duration | Notes |
| :--- | :--- | :--- | :--- | :--- |
| **ONE Commercial Schedules UI** | `npm test -- src/__tests__/pages/Schedules/OneCommercialSchedules.test.jsx --run` | **12 / 12 PASS** | 1.41s | Mocked API client |
| **Commercial Schedules Service** | `npm test -- src/__tests__/services/commercialSchedulesService.test.js --run` | **10 / 10 PASS** | 0.82s | Mocked Axios client |
| **All Schedules Pages** | `npm test -- src/__tests__/pages/Schedules/ --run` | **56 / 56 PASS** | 2.02s | Zero regression across MSC & JIT |
| **ONE Track & Trace UI** | `npm test -- src/__tests__/pages/Shipments/OneShipmentTracking.test.jsx --run` | **6 / 6 PASS** | 0.95s | Zero regression |
| **Frontend Production Build** | `npm run build` | **SUCCESS** | 2.51s | Vite bundle built with 0 errors |
| **ONE Backend Persistence & Sync** | `cd backend && go test -v ./internal/carrier -run "TestOne.*Schedules"` | **29 / 29 PASS** (52 sub-tests) | 3.29s | MySQL mock & real HTTP mock server |

---

## 14. Mocked Versus Actual Backend Test Coverage

- **Frontend Component Tests (`OneCommercialSchedules.test.jsx`):** Utilize Vitest mocked implementations of `commercialSchedulesService` and `react-hot-toast` to verify user interaction, validation states, DOM updates, tab transitions, drawer opening, RFQ prefill parameters, and error alert rendering deterministically.
- **Service Tests (`commercialSchedulesService.test.js`):** Test URL parameter encoding, DCSA tree normalization, and endpoint resolution against mock Axios `api.get` / `api.post`.
- **Backend Tests (`carrier_one_schedules_persistence_test.go`, etc.):** Execute full database persistence, table schema validation, unique constraint enforcement, sync engine background workers, concurrency mutex locks, and fallback fault-tolerance against `httptest.Server` simulating the live ONE DCSA Gateway.

---

## 15. Known Limitations and Unresolved Issues

1. **Cursor Pagination:** The official ONE DCSA Commercial Schedules v1.0.0 OpenAPI specification does not define cursor-based or offset-based pagination. Accordingly, cursor pagination controls are automatically hidden when ONE is selected, displaying all solutions returned in the initial payload (up to `limit: 50`).
2. **Voyage Reference Filters:** ONE's OpenAPI 3.0.3 schema does not support MSC's proprietary `universalServiceReference` or `universalVoyageReference` search filters. The UI cleanly hides or disables these when querying ONE vessel schedules.

---

## 16. Confirmation of Existing Modules Integrity

- **ONE Track & Trace:** Verified 100% functional (6/6 tests passing in `OneShipmentTracking.test.jsx`).
- **MSC Commercial Schedules:** Verified 100% functional (12/12 tests passing in `SchedulesPage.test.jsx`).
- **MSC Operational Schedules & JIT:** Verified 100% functional (18/18 tests in `OperationalVesselSchedulePage.test.jsx`, 14/14 tests in `JitEventsPage.test.jsx`).
- **Carrier Integrations Settings:** Unaltered, preserving existing credential encryption and testing workflows.

---

## 17. Stop Gate & Readiness for Task 6

Task 5 is fully complete. All frontend components, services, and tests for ONE Commercial Schedules have been verified and validated.

In accordance with strict project instructions:
- **No Playwright tests have been executed or added in Task 5.**
- **No changes have been deployed.**
- **Work is halted here awaiting user review and explicit approval before commencing Task 6 (Playwright Automation & Final Regression Validation).**

