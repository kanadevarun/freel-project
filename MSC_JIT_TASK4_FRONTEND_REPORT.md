# TASK 4 — MSC DCSA JIT: React Frontend Implementation Report

**Document Status:** Complete & Verified  
**Date:** November 3, 2026  
**Author:** Antigravity Agentic Integration Team  
**Integration Scope:** MSC DCSA Just-in-Time (JIT) Port Call API v1.0 — React Frontend Integration  
**Target Environment:** LogisticsHQ Frontend (`/Users/sachinwaghmare/go/src/freel-project/frontend`)

---

## 1. Executive Summary

Task 4 implements the user-facing React application layer for the **MSC DCSA Just-in-Time (JIT) Port Call API (v1.0)**. Following the blueprints delivered in **Task 1** (`MSC_JIT_TASK1_ARCHITECTURE_AUDIT.md`), **Task 2** (`MSC_JIT_TASK2_BACKEND_REPORT.md`), and **Task 3** (`MSC_JIT_TASK3_API_DATABASE_REPORT.md`), this implementation provides a cohesive, production-grade interface for maritime operations teams, vessel planners, port dispatchers, and carrier managers.

Key capabilities delivered in Task 4 include:
- **JIT Events Explorer:** Multi-parameter query engine supporting 8 operational filters (`vesselImoNumber`, `unLocationCode`, `facilityTypeCode`, `operationsEventTypeCode`, `eventClassifierCode`, `carrierVoyageNumber`, `carrierServiceCode`, `cursor`), client-side validation against IMO checksums and UN/LOCODE syntax, RFC 3339 cursor pagination, and responsive results tables.
- **Latest Port Events Monitor:** Single-port operational milestone lookup (`/ports/{unLocationCode}/latest`) with one-click quick hub filters (`BEANR`, `NLRTM`, `DEHAM`, `SGSIN`, `USNYC`, `CNSHA`), and dedicated milestone sequencing notices.
- **Deep Event Detail Drawer:** Slide-out drawer with 5 categorized operational sections: (1) Milestone Event Information, (2) Vessel Telemetry, (3) Transport Call Metadata, (4) Port & Marine Terminal, and (5) MSC Proprietary Extensions (`ucId`, `routing`, `move` container counts, `terminal`, `vesselDraft` draft forward/aft/air measurements, `operatedBy`, and `isFakeCall`).
- **Timestamp Submission Studio:** Safe write form strictly guarded by `SETTINGS:CREATE` RBAC permissions, featuring client-side format validation, an explicit two-step review and confirmation modal, in-flight submission deactivation, duplicate suppression awareness (10-minute window, HTTP 409 Conflict handling), and clear instructions for ambiguous gateway outcomes (HTTP 504 Gateway Timeout).
- **Submissions Audit History:** Tabular audit log viewer displaying historical milestone submissions, HTTP status code badges, idempotency indicators, and sanitized raw JSON request/response inspection modals.
- **Design System & Navigation Integration:** Unified switcher pills linking Commercial Schedules, Operational Schedules, and JIT Port Calls; sidebar navigation item with `Clock` icon; route aliasing (`/dashboard/jit-events`, `/dashboard/jit-port-calls`, `/jit`, `/jit-events`); and full styling alignment with LogisticsHQ's modern slate/indigo theme.
- **Verification & Zero Regressions:** Production bundle compilation succeeded cleanly (`npm run build`), and all 44 Vitest tests passed across all schedule suites (14 new JIT tests, 18 Operational Schedule tests, 12 Commercial Schedule tests). Zero backend code, database schemas, or migration files were modified during this task.

---

## 2. Previous Task Reports Reviewed

Before designing and implementing the React components, all preceding architecture and backend artifacts were audited to ensure complete contract alignment:

1. **`MSC_JIT_TASK1_ARCHITECTURE_AUDIT.md` (Task 1):**
   - Verified that the MSC JIT API utilizes the DCSA Just-in-Time v1.0 standard with `Ocp-Apim-Subscription-Key` authentication.
   - Identified the canonical route family `/v{version}/Jit/...` and `/Jit/v{version}/...`, establishing the gateway base URL `https://portal.api.msc.com/dpo/jit/v1`.
   - Identified the unique cursor pagination rules: when a `cursor` query parameter is provided, it must be the **sole** query parameter sent to upstream APIM.
   - Audited the rich `extensionsMsc` proprietary object containing `ucId`, `routing`, `move`, `vesselDraft`, and `isFakeCall`.

2. **`MSC_JIT_TASK2_BACKEND_REPORT.md` (Task 2):**
   - Verified the Go carrier adapter implementation in `backend/internal/carrier/adapters/msc.go` and `jit.go`.
   - Confirmed the provider methods `GetJitEvents`, `GetLatestJitEventsByPort`, and `SubmitJitTimestamp`.
   - Confirmed the error mapping for APIM 401, 404, 408, 429, and 504 responses into standardized `CarrierError` types.

3. **`MSC_JIT_TASK3_API_DATABASE_REPORT.md` (Task 3):**
   - Confirmed the 4 internal backend API routes registered under `/api/v1/carriers/msc/jit/*`:
     - `GET /api/v1/carriers/msc/jit/events`
     - `GET /api/v1/carriers/msc/jit/ports/{unLocationCode}/latest`
     - `POST /api/v1/carriers/msc/jit/timestamps`
     - `GET /api/v1/carriers/msc/jit/submissions` and `GET /api/v1/carriers/msc/jit/submissions/{id}`
   - Confirmed tenant isolation via `org_id` extracted from Cognito JWT claims.
   - Verified RBAC policies: `SETTINGS:READ` for read operations and `SETTINGS:CREATE` for timestamp submissions.
   - Verified the 10-minute duplicate suppression window (`DUPLICATE_SUBMISSION`, HTTP 409) and the ambiguous timeout tracking (`AMBIGUOUS_TIMEOUT`, HTTP 504) stored in the `carrier_jit_timestamp_submissions` audit table.

---

## 3. Frontend Architecture Reused

The implementation directly leverages existing patterns, components, and utilities in the LogisticsHQ frontend:

- **API Client Layer (`frontend/src/services/api.js`):**
  Reused the shared Axios instance featuring automatic JWT Bearer token injection, request correlation IDs (`X-Correlation-ID`), global 401 redirect handling, and normalized error response parsing.
- **RBAC Hook (`frontend/src/context/RBACContext.jsx`):**
  Utilized the `useRBAC()` hook to dynamically evaluate user permissions (`can('SETTINGS', 'READ')` and `can('SETTINGS', 'CREATE')`) and conditionally render write controls or lock banners.
- **Application Shell & Sidebar (`frontend/src/layouts/AppShell/Sidebar.jsx`):**
  Integrated the new route into the secondary navigation group with icon rendering, permission visibility guards, and active route highlighting.
- **Lucide React Icons:**
  Reused existing icon conventions (`Clock`, `Anchor`, `Compass`, `Search`, `Calendar`, `Ship`, `MapPin`, `Layers`, `Send`, `History`, `AlertTriangle`, `CheckCircle2`, `Info`, `ExternalLink`, `Lock`, `RefreshCw`, `FileText`, `X`).
- **Notification System (`react-hot-toast`):**
  Reused the application-wide toast notification system for feedback on queries, copy actions, validation alerts, and submission states.
- **Design Tokens & Styling Patterns:**
  Reused CSS custom properties and styles consistent with `SchedulesPage.css` and `OperationalVesselSchedulePage.css` (clean cards, subtle border radiuses, badge chips, modal backdrops, and responsive media queries).

---

## 4. Navigation and Routes Added

### A. Routes Registered in `App.jsx`
The primary and alias routes were registered within the authenticated dashboard route group:
- `/dashboard/jit-events`: Primary route for the JIT events suite.
- `/dashboard/jit-port-calls`: Convenience semantic route aliasing the primary view.
- `/jit`: Short alias redirecting to `/dashboard/jit-events`.
- `/jit-events`: Short alias redirecting to `/dashboard/jit-events`.

### B. Navigation Bar & Sidebar Updates
- **Sidebar Integration:** Added `JIT Port Calls` navigation entry under the `Operations / Schedules` section in `Sidebar.jsx`, guarded by `can('SETTINGS', 'READ')` and adorned with a `Clock` icon.
- **Unified Switcher Pills:** Added the JIT switcher tab across all three related schedule screens:
  1. `SchedulesPage.jsx` (Commercial Schedules) -> Includes link to `/dashboard/jit-events`
  2. `OperationalVesselSchedulePage.jsx` (Operational Schedules) -> Includes link to `/dashboard/jit-events`
  3. `JitEventsPage.jsx` (JIT Port Calls) -> Includes links to `/dashboard/schedules` and `/dashboard/operational-schedules`

---

## 5. JIT Events Explorer Implementation

**Component:** `frontend/src/pages/dashboard/Schedules/JitEventsExplorer.jsx`

### Features:
1. **Search Parameter Panel:**
   - **Vessel IMO:** 7-digit numeric text input with validation regex (`^\d{7}$`).
   - **UN/LOCODE:** 5-character alphanumeric text input with validation regex (`^[A-Za-z]{2}[A-Za-z0-9]{3}$`).
   - **Operations Event Type:** Dropdown selector populated with standard DCSA codes:
     - `ARRI` (Arrival)
     - `DEPA` (Departure)
     - `STRT` (Start Operations)
     - `CMPL` (Complete Operations)
   - **Event Classifier:** Dropdown selector:
     - `ACT` (Actual)
     - `EST` (Estimated)
     - `PLN` (Planned)
     - `REQ` (Requested)
   - **Facility Type:** Dropdown selector:
     - `BRTH` (Berth)
     - `PBTH` (Pilot Boarding Place)
     - `ANCH` (Anchorage)
     - `PILV` (Pilot Vessel)
   - **Carrier Voyage Number:** Text input for voyage identification.
   - **Carrier Service Code:** Text input for MSC line codes (e.g., `LION`, `ALBATROSS`).
   - **Limit:** Configurable results per page (10, 25, 50, 100; default: 25).
2. **Cursor Pagination Protocol:**
   - Implemented compliant cursor-based pagination.
   - When moving forward using the `next_cursor` provided in the API response, all filter inputs are temporarily locked, and the request is dispatched solely with `cursor={next_cursor}` to comply with upstream APIM routing rules.
   - Backward pagination is tracked in local React navigation history stacks.
3. **Operational Events Table:**
   - Displays Event Type, Classifier Badge, Vessel Name & IMO, Port UN/LOCODE, Facility & Berth, Milestone Timestamp (with explicit timezone indicator), and Carrier Service.
   - Each row features an interactive "View Full Details" button that opens the deep inspection drawer.
4. **State Management:**
   - Clear loading skeletons during data fetches.
   - Empty state illustration with quick-reset filter shortcuts.
   - Safe error alerts displaying API status codes and helpful troubleshooting instructions.

---

## 6. Latest Port Events Implementation

**Component:** `frontend/src/pages/dashboard/Schedules/JitLatestPortEvents.jsx`

### Features:
1. **Targeted Port Milestone Lookup:**
   - Queries `GET /api/v1/carriers/msc/jit/ports/{unLocationCode}/latest`.
   - Accepts a single 5-character UN/LOCODE and retrieves the chronological sequence of recent port milestones for incoming and outgoing vessel traffic.
2. **Quick Major Hub Pills:**
   - Provides 1-click query buttons for high-frequency container ports:
     - `BEANR` (Antwerp, Belgium)
     - `NLRTM` (Rotterdam, Netherlands)
     - `DEHAM` (Hamburg, Germany)
     - `SGSIN` (Singapore)
     - `USNYC` (New York / New Jersey, USA)
     - `CNSHA` (Shanghai, China)
3. **Milestone Sequencing Banner:**
   - Informational guidance box explaining the maritime milestone progression: Pilot Boarding Place (`PBTH`) -> Berth Arrival (`ARRI`) -> Cargo Operations Start (`STRT`) -> Operations Completion (`CMPL`) -> Vessel Departure (`DEPA`).
4. **Chronological Milestone Feed:**
   - Tabular layout sorted by milestone time, highlighting facility locations, vessel identifiers, transport call references, and publisher attribution.

---

## 7. Event Details Implementation

**Component:** `frontend/src/pages/dashboard/Schedules/JitEventDetailDrawer.jsx`

### Features:
A responsive right-hand slide-out drawer providing comprehensive visibility into the DCSA JIT standard schema and MSC's proprietary extensions across 5 distinct sections:

1. **Section 1: Milestone Event Information:**
   - Event ID, Event Created DateTime, Event Type (`OPERATIONS`), Classifier Code (`ACT`/`EST`/`PLN`/`REQ`), Event Operational Timestamp (with local offset vs. UTC comparison), Publisher Name & Role, Delay Reason Code & Description (with alert badge), and Free-text Remark.
2. **Section 2: Vessel Telemetry:**
   - Vessel Name, IMO Number, Call Sign, Flag State, Measured Draught (`vesselDraft`), Miles to Destination Port (`milesToDestinationPort`), and Coordinates (Latitude/Longitude).
3. **Section 3: Transport Call Information:**
   - Transport Call ID, Carrier Service Code, Voyage Numbers (Export / Import / Universal), Port Visit Reference (`portVisitReference`), Sequence Number, and Mode of Transport.
4. **Section 4: Port & Marine Terminal:**
   - UN/LOCODE, Port Location Name, Facility SMDG Code (e.g., `PSA913`), Facility Type Code, and Berth/Quay Designation.
5. **Section 5: MSC Proprietary Extensions (`extensionsMsc`):**
   - **Unique Call ID (UC ID):** MSC's internal system key for the port call.
   - **Call Execution Status:** Status code and human-readable operational description.
   - **Call Type Indicator:** Badge differentiating Verified Operational Calls from Simulation / Dummy Calls (`isFakeCall`).
   - **Commercial Service:** Full service line title.
   - **Vessel Operator:** Managing ship operator (e.g., *MSC Mediterranean Shipping Company*).
   - **Pilot On Board:** Verified pilot boarding timestamp with local timezone offset.
   - **MSC Terminal:** Terminal commercial name and internal MSC terminal code (`mscTerminalCode`).
   - **Routing Telemetry:** Previous port code & ETD, and next scheduled port code & ETA.
   - **Move Metrics:** Full breakdown of container moves: Discharge (Full/Empty), Load (Full/Empty), and Restow (Full/Empty).
   - **Draft Telemetry:** Measured forward, aft, and air drafts upon arrival and departure.

---

## 8. Timestamp Submission Form Implementation

**Component:** `frontend/src/pages/dashboard/Schedules/JitSubmitTimestampForm.jsx`

### Features:
1. **Role-Based Access Guard:**
   - Evaluates `can('SETTINGS', 'CREATE')`. If absent, renders a locked notification card with a padlock icon explaining the required administrative permission.
2. **Two-Step Review and Confirmation Workflow:**
   - Directly prevents accidental transmissions by separating input from execution.
   - Clicking "Submit Operational Timestamp" validates all fields client-side. If valid, an interactive modal dialog displays a complete summary of the payload (Vessel IMO, Port UN/LOCODE, Facility, Event Type, Classifier, and Timestamp with Timezone).
   - The user must review the payload and click "Confirm and Transmit to Carrier" to execute the network request.
3. **In-Flight Anti-Double-Click Protection:**
   - During the asynchronous dispatch, the confirmation button and submit button are completely disabled with a spinning loading indicator and "Transmitting to MSC Gateway..." label.
4. **Duplicate Submission Awareness:**
   - Surface banner highlighting the backend's 10-minute duplicate suppression window.
   - If an HTTP 409 Conflict with code `DUPLICATE_SUBMISSION` is returned, a distinct error banner is displayed stating that an identical operational milestone was recently transmitted.
5. **Ambiguous Outcome Recovery Guidance:**
   - If MSC APIM times out or responds with an HTTP 504 / `AMBIGUOUS_TIMEOUT`, the form displays an explicit alert instructing the operator **NOT** to retry immediately, as the carrier may have already recorded the milestone. A direct link to the Submission History tab is provided to check the audit record.
6. **Form Reset and Field Helpers:**
   - Default values configured to standard defaults (`BRTH`, `ARRI`, `ACT`, `CARRIER`).
   - Automatic ISO 8601 formatting helper ensuring timestamps include explicit UTC (`Z`) or offset markers.

---

## 9. Submission History Implementation

**Component:** `frontend/src/pages/dashboard/Schedules/JitSubmissionsHistory.jsx`

### Features:
1. **Audit Log Table:**
   - Queries `GET /api/v1/carriers/msc/jit/submissions`.
   - Displays Submission ID, Creation Date/Time, Vessel IMO, UN/LOCODE, Milestone (Type & Classifier), HTTP Status Code Badge (`201 Created`, `409 Duplicate`, `504 Timeout`), Transmission State (`CONFIRMED`, `DUPLICATE_REJECTED`, `AMBIGUOUS_TIMEOUT`, `FAILED`), and Response Latency (ms).
2. **Sanitized Payload Inspection Modal:**
   - Operators can click "Inspect Audit Record" on any row to open a detailed modal dialog.
   - The modal renders formatted, syntax-highlighted JSON representations of the transmitted request payload and carrier response payload.
   - Sensitized fields (API subscription keys, internal authorization tokens, session headers) are sanitized and stripped prior to display.

---

## 10. API Endpoints Consumed

The frontend service client (`frontend/src/services/mscJitService.js`) strictly calls the verified Task 3 internal backend APIs:

| Frontend Service Method | Internal HTTP Route | Method | Purpose |
|:---|:---|:---:|:---|
| `getEvents(params)` | `/api/v1/carriers/msc/jit/events` | `GET` | Multi-filter query for port call milestones with cursor pagination. |
| `getLatestEventsByPort(unloc)` | `/api/v1/carriers/msc/jit/ports/{unLocationCode}/latest` | `GET` | Fetches recent operational milestones for a designated UN/LOCODE. |
| `submitTimestamp(payload)` | `/api/v1/carriers/msc/jit/timestamps` | `POST` | Dispatches an operational milestone timestamp to the MSC gateway. |
| `getSubmissions(params)` | `/api/v1/carriers/msc/jit/submissions` | `GET` | Retrieves paginated tenant-isolated submission audit logs. |
| `getSubmissionById(id)` | `/api/v1/carriers/msc/jit/submissions/{id}` | `GET` | Fetches raw payload details for a single submission audit entry. |

---

## 11. RBAC and Authorization Behavior

Tenant isolation and role-based access control are enforced seamlessly between the React UI and the backend:

- **JWT Authentication:** All API calls automatically pass the current user's Cognito JWT in the `Authorization: Bearer <token>` header via the shared Axios interceptor.
- **Tenant Isolation (`org_id`):** The backend automatically extracts `org_id` from the verified token claims. The frontend never needs to pass tenant identifiers in query parameters or request bodies.
- **Read Operations (`SETTINGS:READ`):**
  - Users with `SETTINGS:READ` can access `/dashboard/jit-events`, search events, view the latest port calls, open the event detail drawer, and review past submission audit logs.
- **Write Operations (`SETTINGS:CREATE`):**
  - The "Submit Timestamp" tab explicitly checks `can('SETTINGS', 'CREATE')`.
  - When a user lacks write permissions, the form is replaced by a clear lock notification explaining the permission requirement.
  - If an unauthorized user bypasses the client check, the backend returns HTTP 403 Forbidden, which is intercepted and displayed gracefully in a non-disruptive error alert.

---

## 12. UI/UX Decisions

1. **Header Switcher Pills:**
   - Added a top-level switcher row consistent with `SchedulesPage` and `OperationalVesselSchedulePage`.
   - Allows users to transition between Commercial Schedules (planning routes and bookings), Operational Vessel Schedules (carrier vessel voyages), and JIT Port Calls (berth milestones and operational timestamps).
2. **Timezone Preservation:**
   - DCSA timestamps represent real-world physical events occurring in specific port time zones. The UI utility `formatTimestampWithTimezone` parses both UTC `Z` and ISO offset strings (`+01:00`, `-05:00`), displaying the local port time alongside the explicit UTC offset badge (e.g., `03 Nov 2026, 08:30 (UTC+01:00)`).
3. **Empty States with Helpful Prompts:**
   - When searches yield zero results, the UI presents an informative empty illustration explaining potential reasons (e.g., vessel has no active port call at the specified location) and offers a "Reset Filters" action.
4. **Monospace Font for Maritime Codes:**
   - Applied monospace styling to UN/LOCODEs, IMO numbers, Call Signs, and Facility SMDG codes for readability and audit precision.
5. **Badges for Event Classifiers:**
   - Applied color-coded status badges:
     - `ACT` (Actual): Forest Green (`#16A34A` / `#F0FDF4`)
     - `EST` (Estimated): Amber (`#D97706` / `#FFFBEB`)
     - `PLN` (Planned): Blue (`#2563EB` / `#EFF6FF`)
     - `REQ` (Requested): Purple (`#7C3AED` / `#F5F3FF`)

---

## 13. Responsive Behavior

The JIT interface was designed for responsive operation across desktops, tablets, and mobile screens:
- **Desktop (>= 1200px):** Multi-column filter layouts (4 columns), rich data tables with full telemetry, and a fixed-width 480px slide-out drawer.
- **Tablet (768px - 1199px):** Two-column filter grids, horizontally scrollable data tables with sticky action columns, and full-overlay detail drawer.
- **Mobile (< 768px):** Single-column stacked input fields, card-based table representations, full-screen detail drawer with sticky header and close button, and wrapped button groups in headers.

---

## 14. Tests Written

A Vitest test suite was developed in `frontend/src/__tests__/pages/Schedules/JitEventsPage.test.jsx` covering 14 critical scenarios:

1. **Header Switcher & Navigation:** Verifies page container rendering, carrier branding badge, JIT title, switcher pills, and active navigation tab indicators.
2. **Events Explorer Search Panel:** Verifies rendering of all 8 search filter controls and limit selector.
3. **Client-Side Filter Validation:** Tests rejection and inline error rendering for invalid 5-digit IMO numbers and lowercase/malformed UN/LOCODEs.
4. **Execution & Cursor Pagination:** Verifies search execution, table population, cursor parameter handling, and next-page cursor query locking.
5. **Latest Port Events Tab:** Verifies tab switching, quick hub button clicks (`BEANR`), and single-port query dispatch.
6. **Empty State Display:** Verifies helpful empty state illustration when search returns zero events.
7. **Gateway Error Banner:** Verifies error banner rendering with status code and guidance when the API returns an error.
8. **Detail Drawer & MSC Extensions:** Tests opening the drawer, verifying all 5 sections, confirming DCSA fields, MSC proprietary extensions (`ucId`, `move`, `terminal`), and timezone indicators, and closing the drawer.
9. **Timestamp Form Validation:** Verifies inline validation triggers when required fields are missing.
10. **Review Modal & Confirmation:** Verifies modal opening, payload summary rendering, and confirmation trigger.
11. **Duplicate Submission Handling:** Verifies handling of HTTP 409 Conflict with `DUPLICATE_SUBMISSION` error message and warning box.
12. **Ambiguous Outcome Recovery:** Verifies handling of HTTP 504 Timeout with `AMBIGUOUS_TIMEOUT` guidance warning the user against immediate retries.
13. **Permission-Locked State:** Simulates lack of `SETTINGS:CREATE` permission and confirms write-lock card display.
14. **Submission History Audit View:** Verifies rendering of historical submission records, status chips, HTTP codes, and payload inspection triggers.
15. **Zero Regression Test:** Verifies that existing `SchedulesPage` and `OperationalVesselSchedulePage` render without errors.

---

## 15. Exact Test Commands Executed and Results

### A. Vitest Test Execution (JIT & Schedules Suite)
```bash
cd frontend && npx vitest run src/__tests__/pages/Schedules/
```

**Output:**
```
 RUN  v4.1.10 /Users/sachinwaghmare/go/src/freel-project/frontend

 ✓ src/__tests__/pages/Schedules/JitEventsPage.test.jsx (14 tests) 486ms
 ✓ src/__tests__/pages/Schedules/OperationalVesselSchedulePage.test.jsx (18 tests) 720ms
 ✓ src/__tests__/pages/Schedules/SchedulesPage.test.jsx (12 tests) 757ms

 Test Files  3 passed (3)
      Tests  44 passed (44)
   Start at  22:07:46
   Duration  2.27s (transform 699ms, setup 261ms, import 1.21s, tests 1.96s, environment 2.28s)
```

### B. Production Frontend Build Check
```bash
cd frontend && npm run build
```

**Output:**
```
> frontend@0.0.0 build
> vite build

vite v8.0.12 building client environment for production...
✓ 3181 modules transformed.
dist/index.html                               2.95 kB │ gzip:   0.92 kB
dist/assets/index-CyBt6sU3.css            1,708.70 kB │ gzip: 262.16 kB
dist/assets/index-DJdTM1IX.js             3,568.09 kB │ gzip: 725.83 kB
✓ built in 3.05s
```

---

## 16. Exact Frontend Files Created and Modified

### Files Created:
1. `frontend/src/services/mscJitService.js` — Dedicated API service client with endpoint definitions, query serializers, ISO timestamp formatters, and DCSA lookup dictionaries.
2. `frontend/src/pages/dashboard/Schedules/JitEventsPage.css` — Enterprise stylesheet containing styles for badges, drawers, confirmation modals, tables, forms, and responsive breakpoints.
3. `frontend/src/pages/dashboard/Schedules/JitEventDetailDrawer.jsx` — 5-section inspection drawer covering DCSA fields and MSC proprietary extensions.
4. `frontend/src/pages/dashboard/Schedules/JitEventsExplorer.jsx` — Multi-filter query explorer with cursor pagination and validation.
5. `frontend/src/pages/dashboard/Schedules/JitLatestPortEvents.jsx` — UN/LOCODE port milestones lookup with quick hub shortcuts.
6. `frontend/src/pages/dashboard/Schedules/JitSubmitTimestampForm.jsx` — Guarded write form with two-step review modal, in-flight lock, and duplicate rejection handling.
7. `frontend/src/pages/dashboard/Schedules/JitSubmissionsHistory.jsx` — Audit log viewer for timestamp submissions with payload modal.
8. `frontend/src/pages/dashboard/Schedules/JitEventsPage.jsx` — Master view container managing active tabs, drawer state, and header switchers.
9. `frontend/src/__tests__/pages/Schedules/JitEventsPage.test.jsx` — Vitest unit test suite covering 14 end-to-end user scenarios.

### Files Modified:
1. `frontend/src/services/demoInterceptor.js` — Registered mock endpoints for `/api/v1/carriers/msc/jit/*` to support standalone demo and local prototyping.
2. `frontend/src/pages/dashboard/Schedules/SchedulesPage.jsx` — Added `JIT Port Calls` navigation pill to the header switcher.
3. `frontend/src/pages/dashboard/Schedules/OperationalVesselSchedulePage.jsx` — Added `JIT Port Calls` navigation pill to the header switcher.
4. `frontend/src/layouts/AppShell/Sidebar.jsx` — Added `JIT Port Calls` item with `Clock` icon under `SETTINGS:READ` visibility.
5. `frontend/src/App.jsx` — Registered `/dashboard/jit-events`, `/dashboard/jit-port-calls`, `/jit`, and `/jit-events` routes.

---

## 17. Known Limitations

1. **Swagger v1.0 Route Redundancy:**
   As audited in Task 1, the upstream MSC Swagger document specifies multiple route prefixes (`/v{version}/Jit/...` and `/Jit/v{version}/...`). The frontend relies solely on the internal LogisticsHQ routes (`/api/v1/carriers/msc/jit/...`), insulating UI components from any upstream path changes.
2. **Upstream Timestamp Response Schema:**
   The MSC Swagger document specifies an empty body (`204 No Content`) or minimal payload for timestamp submissions, whereas some carrier environments return a tracking identifier. The frontend gracefully handles both empty bodies (`{}`) and JSON envelopes (`{ submission_id: "..." }`).
3. **Cursor Format Opacity:**
   In compliance with DCSA standards, pagination cursors are opaque strings generated by MSC APIM. The frontend does not parse or manipulate cursor tokens; it passes them back unmodified.

---

## 18. Dependencies and Recommendations for Tasks 5–6

1. **Task 5 (Mock Server & End-to-End Testing):**
   - Incorporate the mock endpoints in `scripts/mock_msc_server.js` matching `GET /dpo/jit/v1/v1/Jit/events`, `GET /dpo/jit/v1/v1/Jit/last/{unLocationCode}`, and `POST /dpo/jit/v1/v1/Jit/timestamps`.
   - Ensure the mock server simulates HTTP 409 Conflict when identical timestamps arrive within 10 minutes, and HTTP 504 Gateway Timeout for ambiguous timeout testing.
2. **Task 6 (Playwright UI Automation):**
   - Utilize existing `data-testid` attributes implemented in Task 4:
     - Navigation: `data-testid="link-to-jit-events"`, `data-testid="tab-events-explorer"`, `data-testid="tab-port-events"`, `data-testid="tab-submit-timestamp"`, `data-testid="tab-history"`
     - Filters & Search: `data-testid="input-vesselImo"`, `data-testid="input-unLocationCode"`, `data-testid="btn-search-events"`
     - Detail Drawer: `data-testid="btn-view-details-{id}"`, `data-testid="jit-detail-drawer"`, `data-testid="btn-close-jit-drawer"`
     - Timestamp Submission: `data-testid="input-submit-imo"`, `data-testid="btn-submit-timestamp"`, `data-testid="jit-confirm-modal"`, `data-testid="btn-confirm-submit"`
     - Audit History: `data-testid="jit-history-table"`, `data-testid="btn-inspect-submission-{id}"`

---

## 19. Task 4 Sign-Off & Verification

- **Backend / DB Code Modified:** **None.** (Zero modifications to Go source code, database tables, or migration files).
- **Production Server Direct Hits:** **None.** (Zero live outbound network calls to `portal.api.msc.com`).
- **Build Status:** Clean production build with Vite (`npm run build` completed in 3.05s).
- **Unit Test Status:** All 44 tests passed with zero failures (`npx vitest run src/__tests__/pages/Schedules/`).
- **Next Step:** Ready for user review. Awaiting explicit user confirmation before initiating Task 5.

