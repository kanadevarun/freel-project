# MSC Commercial Schedules — Task 4 Frontend Implementation Report

**Product:** LogisticsHQ (Freight OS Enterprise)  
**Module:** MSC Commercial Schedules (`/dashboard/schedules`)  
**Carrier:** Mediterranean Shipping Company (MSC)  
**DCSA Specification:** DCSA Commercial Schedules API v1.0.3  
**Status:** Complete & Validated (100% Test Pass Rate)  
**Date:** October 31, 2026  

---

## 1. Module Overview

The **MSC Commercial Schedules** module delivers a commercial route search, vessel schedule tracker, and port movement intelligence tool within LogisticsHQ. Built specifically for freight forwarders and logistics operations managers, it enables users to query official published schedules from Mediterranean Shipping Company (MSCU) through internal LogisticsHQ backend proxies.

### Primary Sections

1. **Point-to-Point Routes (`/dashboard/schedules?tab=routes`):** Corridors, transit durations, transshipment counts, direct vs. transshipment sailings, cut-off milestones (VGM, Documentation), full multi-leg visual timelines, and 1-click RFQ prefill.
2. **Vessel Schedules (`/dashboard/schedules?tab=vessels`):** Vessel search by IMO (7-digit), vessel name, service code, voyage number, or UN/LOCODE, complete with expandable rotation strips and full voyage port call sequences.
3. **Port Schedules (`/dashboard/schedules?tab=ports`):** Daily 24h operational movements (arrivals and departures) for any global port by UN/LOCODE and calendar date, highlighting actual vs. estimated events and identifying dummy/feeder vessels.

---

## 2. Navigation & Access Control

### Navigation Placement
- Added to [Sidebar.jsx](file:///Users/sachinwaghmare/go/src/freel-project/frontend/src/layouts/AppShell/Sidebar.jsx) under the `OPERATIONS` group directly alongside Leads, RFQs, Shipments, Bookings, and Tracking.
- Uses the `Compass` icon (`lucide-react`).
- Route alias: Navigating to `/dashboard/routes` or `/schedules` seamlessly redirects to `/dashboard/schedules`.

### Access Control & RBAC
- **Guarded Permission:** `SETTINGS:READ` (or `ResourceSettings:ActionRead`).
- Matches the exact internal backend RBAC route requirement configured in Task 3:
  ```go
  r.With(rbacGuard.RequirePermission(rbac.ResourceSettings, rbac.ActionRead)).
      Get("/commercial-schedules/routes", h.GetMSCCommercialScheduleRoutes)
  ```
- **Unauthorized States:** If a user role lacks permissions, the navigation link displays the locked shield icon in the sidebar. Attempting to navigate directly to unauthorized endpoints is intercepted by LogisticsHQ's standard `WorkspaceUnauthorized` view or handled with an enterprise error banner.

---

## 3. Routes Section Implementation

### Search Form Features
- **Origin & Destination:** 5-character UN/LOCODE fields (`placeOfReceipt`, `placeOfDelivery`) with auto-uppercasing, UN/LOCODE regex validation (`^[A-Z]{2}[A-Z2-9]{3}$`), instant port name resolution, and quick-pick chips for major global maritime hubs (`INNSA`, `NLRTM`, `SGSIN`, `CNSHA`, `DEHAM`, `USNYC`, `AEJEA`, `BEANR`).
- **Mutual Exclusion Date Rule:** Strict frontend validation enforcing the carrier API contract: Users can filter by Departure Window OR Arrival Window, but cannot submit mixed departure and arrival filters simultaneously.
- **Date Range Verification:** Validates that End Date is never earlier than Start Date.
- **Operational Parameters:** Dropdowns for Origin Receipt Type (`CY`, `SD`, `CFS`), Destination Delivery Type (`CY`, `SD`, `CFS`), Cargo Type (`DRY`, `REEFER`), Max Transshipments (`0` Direct, `1`, `2`, `3`), and Page Size limit.

### Route Results & Visual Timeline
- **Result Cards:** Shows corridor summary, total transit days, leg count badge, direct vs. transshipment tags, vessel name, IMO, voyage number, service code, and formatted ETD/ETA.
- **Cut-Off Times Preview:** Highlights mandatory carrier operational milestones (VGM declaration deadline, Documentation shipping instruction cut-off).
- **Multi-Leg Timeline (`RouteJourneyTimeline.jsx`):**
  - **Compact Mode:** Embedded inside search result cards, showing Origin → [Leg 1] → Transshipment Port → [Leg 2] → Destination.
  - **Full Diagram Mode:** Embedded inside the Detail Drawer, rendering detailed step-by-step cards with departure/arrival status (ACT vs EST), facility terminals, and cut-off deadlines.

### Route Detail Drawer (`RouteDetailDrawer.jsx`)
- Slide-over drawer displaying complete journey breakdown, detailed transport call sequences, facility names, SMDG codes, and a comprehensive Cut-Off Milestones table explaining regulatory requirements (SOLAS VGM, B/L drafts, container gate-in).

### Cursor Pagination
- Implements cursor-based pagination via [CursorPagination.jsx](file:///Users/sachinwaghmare/go/src/freel-project/frontend/src/pages/dashboard/Schedules/CursorPagination.jsx).
- Preserves all original search criteria without mutation.
- Maintains a forward-and-backward cursor stack history for page navigation.
- Disables "Next" when `has_more` is false or `next_page_cursor` is blank.

---

## 4. Vessels Section Implementation

### Search Form
- Dedicated filters for:
  - `vesselIMONumber` (validated 7-digit IMO, e.g. `9811000`)
  - `vesselName` (e.g. `MSC GULSUN`)
  - `carrierServiceCode` (e.g. `IP1`, `AE1`)
  - `carrierVoyageNumber` (e.g. `2401W`)
  - `unLocationCode` (e.g. `NLRTM`)
  - Universal References (`universalServiceReference`, `universalVoyageReference`)
  - Date window (`startDate`, `endDate`)
- **Validation:** Enforces the backend and carrier specification rule requiring at least one identifying parameter before submission.

### Schedule Results & Expandable Rotation
- Renders vessel schedule cards with IMO, Voyage, Universal References, and rotation preview pills.
- **Inspect All Port Calls:** 1-click toggle expands the complete voyage rotation sequence into a table showing transport call sequence numbers, port of call, terminal/facility, ETA/ATA, ETD/ATD, and classifier status (`ACT` vs `EST`).
- Single-result searches auto-expand the rotation for immediate inspection.

---

## 5. Ports Section Implementation

### Search Form
- Validates both `unLocationCode` (5-character UN/LOCODE) and `date` (YYYY-MM-DD) before dispatching requests.
- Provides quick-pick hub buttons for instant port selection.

### Movements & Terminal Calls
- Displays all scheduled vessel movements within the 24-hour window for the selected port.
- **Movement Filters:** Filter tabs for *All Movements*, *Arrivals Only*, or *Departures Only* with dynamic count badges.
- **Event Status:** Clear visual distinction between `ARRIVAL` (emerald tag with down-arrow) and `DEPARTURE` (blue tag with up-arrow).
- **Actual vs Estimated:** Highlights whether times are Estimated (`EST`) or Confirmed Actual (`ACT`).
- **Dummy Vessel Badge:** Clearly tags feeder or placeholder slot vessels (`is_dummy_vessel: true`) with an amber warning badge (*Dummy / Feeder Vessel*) so freight forwarders do not mistake them for physical ocean liners.

---

## 6. RFQ Workflow Integration ("Use This Route for RFQ")

Freight forwarders discovering an optimal corridor can immediately initiate an RFQ without re-entering data:

1. **Trigger Action:** Route Cards and the Route Detail Drawer contain a prominent **"Use This Route for RFQ"** action button.
2. **Safe Prefill Mechanism:**
   - Navigates to `/dashboard/rfqs?prefillRoute=true&origin=...&destination=...&carrier=MSCU&vessel_name=...&voyage_number=...&service_code=...&transit_time_days=...&etd=...&eta=...`.
   - [RFQPage.jsx](file:///Users/sachinwaghmare/go/src/freel-project/frontend/src/pages/dashboard/RFQ/RFQPage.jsx) intercepts the query params, initializes `routePrefillData`, and opens [RFQBuilder.jsx](file:///Users/sachinwaghmare/go/src/freel-project/frontend/src/pages/dashboard/RFQ/RFQBuilder.jsx).
   - [RFQBuilder.jsx](file:///Users/sachinwaghmare/go/src/freel-project/frontend/src/pages/dashboard/RFQ/RFQBuilder.jsx) prefills the Origin, Destination, and generates an operational summary note.
3. **Operational Safety & Disclaimers:**
   - The RFQ is **never** auto-submitted; forwarders retain 100% control to select their customer, adjust incoterms, add cargo items, and review fields before submission.
   - All components display the mandatory legal notice:
     > *"Notice to Freight Forwarders: Published commercial schedules are indicative and subject to carrier operational adjustments. They do not constitute guaranteed vessel capacity, container space reservation, or spot rate commitments."*

---

## 7. Exact Files Created and Modified

| File | Action | Purpose |
|---|---|---|
| [mscCommercialSchedulesService.js](file:///Users/sachinwaghmare/go/src/freel-project/frontend/src/services/mscCommercialSchedulesService.js) | Created | Frontend API client for internal MSC commercial schedules endpoints |
| [portDirectory.js](file:///Users/sachinwaghmare/go/src/freel-project/frontend/src/pages/dashboard/Schedules/portDirectory.js) | Created | UN/LOCODE resolution dictionary, hub port lists, and format validator |
| [IndicativeScheduleDisclaimer.jsx](file:///Users/sachinwaghmare/go/src/freel-project/frontend/src/pages/dashboard/Schedules/IndicativeScheduleDisclaimer.jsx) | Created | Standardized compliance & operational disclaimer component |
| [RouteJourneyTimeline.jsx](file:///Users/sachinwaghmare/go/src/freel-project/frontend/src/pages/dashboard/Schedules/RouteJourneyTimeline.jsx) | Created | Multi-leg route journey visualization (compact and full timeline) |
| [RouteSearchForm.jsx](file:///Users/sachinwaghmare/go/src/freel-project/frontend/src/pages/dashboard/Schedules/RouteSearchForm.jsx) | Created | Point-to-Point route search form with validation and quick hubs |
| [RouteCard.jsx](file:///Users/sachinwaghmare/go/src/freel-project/frontend/src/pages/dashboard/Schedules/RouteCard.jsx) | Created | Route solution card with metrics, cut-off milestones, and RFQ trigger |
| [RouteDetailDrawer.jsx](file:///Users/sachinwaghmare/go/src/freel-project/frontend/src/pages/dashboard/Schedules/RouteDetailDrawer.jsx) | Created | Slide-over drawer for inspecting voyages, transshipments, and cut-offs |
| [CursorPagination.jsx](file:///Users/sachinwaghmare/go/src/freel-project/frontend/src/pages/dashboard/Schedules/CursorPagination.jsx) | Created | DCSA cursor-based pagination bar |
| [VesselScheduleSection.jsx](file:///Users/sachinwaghmare/go/src/freel-project/frontend/src/pages/dashboard/Schedules/VesselScheduleSection.jsx) | Created | Vessel search and expandable voyage rotation schedule viewer |
| [PortScheduleSection.jsx](file:///Users/sachinwaghmare/go/src/freel-project/frontend/src/pages/dashboard/Schedules/PortScheduleSection.jsx) | Created | Port search, movements (arrival/departure), and dummy vessel badges |
| [SchedulesPage.jsx](file:///Users/sachinwaghmare/go/src/freel-project/frontend/src/pages/dashboard/Schedules/SchedulesPage.jsx) | Created | Top-level module page with tabs, header credentials, and state management |
| [SchedulesPage.css](file:///Users/sachinwaghmare/go/src/freel-project/frontend/src/pages/dashboard/Schedules/SchedulesPage.css) | Created | Enterprise design system stylesheet (responsive, clean typography) |
| [SchedulesPage.test.jsx](file:///Users/sachinwaghmare/go/src/freel-project/frontend/src/__tests__/pages/Schedules/SchedulesPage.test.jsx) | Created | Comprehensive Vitest suite covering all 3 sections and workflows |
| [Sidebar.jsx](file:///Users/sachinwaghmare/go/src/freel-project/frontend/src/layouts/AppShell/Sidebar.jsx) | Modified | Added Schedules link under OPERATIONS with Compass icon |
| [App.jsx](file:///Users/sachinwaghmare/go/src/freel-project/frontend/src/App.jsx) | Modified | Registered `/dashboard/schedules` route and redirects |
| [RFQBuilder.jsx](file:///Users/sachinwaghmare/go/src/freel-project/frontend/src/pages/dashboard/RFQ/RFQBuilder.jsx) | Modified | Added support for `initialData` prefill from commercial route schedules |
| [RFQPage.jsx](file:///Users/sachinwaghmare/go/src/freel-project/frontend/src/pages/dashboard/RFQ/RFQPage.jsx) | Modified | Handled `prefillRoute` query parameter to launch builder with corridor data |
| [demoInterceptor.js](file:///Users/sachinwaghmare/go/src/freel-project/frontend/src/services/demoInterceptor.js) | Modified | Added realistic mock responses for `/commercial-schedules/*` routes |

---

## 8. Test Execution & Results

### Frontend Test Suite (`npx vitest run src/__tests__/pages/Schedules/SchedulesPage.test.jsx`)
```
 RUN  v4.1.10 /Users/sachinwaghmare/go/src/freel-project/frontend

 ✓ src/__tests__/pages/Schedules/SchedulesPage.test.jsx (12 tests) 479ms
   ✓ TASK 4: MSC Commercial Schedules — Frontend React Implementation (12)
     ✓ renders module title, compliance tags, and three primary section tabs (88ms)
     ✓ switches between Routes, Vessels, and Ports tabs accurately (32ms)
     ✓ validates required origin and destination fields on route search (33ms)
     ✓ enforces DCSA mutual exclusion between departure dates and arrival dates (33ms)
     ✓ successfully queries routes and renders route cards and visual timeline (66ms)
     ✓ opens and closes the Route Detail Drawer with full leg breakdown and cut-offs (62ms)
     ✓ supports cursor pagination forward and preserves original search parameters (44ms)
     ✓ triggers "Use This Route for RFQ" and navigates with safe prefill parameters (36ms)
     ✓ validates vessel search requiring at least one identifier and queries schedules (25ms)
     ✓ rejects vessel search when all identifying fields are blank (18ms)
     ✓ validates UN/LOCODE & date and renders port movements with actual/estimated and dummy vessel tags (22ms)
     ✓ handles API errors gracefully and displays error alert box (20ms)

 Test Files  1 passed (1)
      Tests  12 passed (12)
   Duration  1.60s
```

### Regression Verification: Booking Lifecycle Frontend Suite (`BookingPhase4_4.test.jsx`)
```
 ✓ src/__tests__/pages/Bookings/BookingPhase4_4.test.jsx (9 tests) 430ms
   ✓ Phase 4.4 — Complete Frontend Integration for MSC DCSA Booking Lifecycle (9)
     ✓ Test 1: Status formatters accurately represent human-friendly text and themes (1ms)
     ✓ Test 2: BookingsPage renders carrier references and 4 independent status dimensions (119ms)
     ✓ Test 3: BookingDetailPage renders all 4 independent lifecycle dimensions (110ms)
     ✓ Test 4: CarrierReferencesCard renders confirmed reference separately (4ms)
     ✓ Test 5: AmendBookingModal validates input and submits PUT request (38ms)
     ✓ Test 6: CancelBookingModal requires reason and submits PATCH request (17ms)
     ✓ Test 7: Authorized operational roles see Amend and Cancel actions (74ms)
     ✓ Test 8: Manual Sync Carrier Booking button invokes carrier-sync endpoint (37ms)
     ✓ Test 9: SUBMISSION_UNKNOWN displays operational warning banner (27ms)

 Test Files  1 passed (1)
      Tests  9 passed (9)
```

### Backend Verification: Go Test Suite (`go test -v ./backend/internal/carrier -run "TestMSCCommercialSchedules"`)
```
PASS: TestMSCCommercialSchedules_Adapter_P2PRoutes_SingleAndArrayDecoders
PASS: TestMSCCommercialSchedules_Adapter_VesselSchedules_MultiShapeDecoders
PASS: TestMSCCommercialSchedules_Adapter_PortSchedules_DualFormatDecoders
PASS: TestMSCCommercialSchedules_ValidationRules
PASS: TestMSCCommercialSchedules_HTTPErrorMapping
PASS: TestMSCCommercialSchedules_ScheduleCache
PASS: TestMSCCommercialSchedules_HTTPHandlers_RoutesAndSecurity
ok      github.com/freel/backend/internal/carrier       0.60s
```

---

## 9. Responsive & Accessibility Considerations

- **Responsive Breakpoints:** The layout adapts at 840px breakpoint. Grid inputs switch to single-column stacking, arrow dividers rotate vertically, corridor summaries collapse cleanly, and drawer widths adjust to 100% viewport width on mobile/tablet screens.
- **Accessibility:**
  - Standard HTML form labels with explicit `htmlFor` bindings.
  - Interactive tabs have `role="tab"` and `aria-selected` attributes.
  - Detail Drawer utilizes `role="dialog"`, `aria-modal="true"`, and `aria-label="Close drawer"`.
  - Color contrast meets WCAG AA standards using high-contrast slate text (`#0F172A`) on white/neutral backgrounds.
  - Informative banners carry `role="alert"` or `role="note"`.

---

## 10. Known Limitations & Task 5 Readiness

1. **No Direct Browser Calls to MSC:** In compliance with security standards, the frontend communicates strictly with internal LogisticsHQ proxy APIs (`/api/v1/carriers/msc/commercial-schedules/*`).
2. **Carrier Rate Quotes Independent:** Schedule queries do not fetch spot rates or container pricing; pricing is governed by LogisticsHQ rate management or carrier booking engines.
3. **Readiness for Task 5:** All three schedule capabilities (Point-to-Point Routes, Vessel Schedules, Port Schedules) are fully wired up, styled, documented, and covered with automated tests. The system is ready for comprehensive end-to-end integration validation in Task 5.

---

**Task 4 is complete. Standing by for review and approval before beginning Task 5.**
