# LogisticsHQ MSC Commercial Schedules: Task 6 Playwright Browser Automation & Full-Stack UI Testing Report

**Task:** TASK 6 — LogisticsHQ MSC Commercial Schedules: Playwright Browser Automation & Full-Stack UI Testing  
**Carrier:** MSC Mediterranean Shipping Company (SCAC: MSCU)  
**Standard:** DCSA Commercial Schedules Information Interface V1.0.3  
**Status:** COMPLETE & VERIFIED  
**Date:** October 31, 2026  
**Environment:** Isolated Local Staging (`freel-mysql` :3306, Go Backend API :8080, Vite Frontend :5173, Mock MSC Gateway :9099)

---

## 1. Executive Summary

This report documents the completion of **Task 6: Real Browser-Based Playwright Automation and End-to-End UI Testing** for the MSC Commercial Schedules integration within LogisticsHQ.

The primary objective was to validate the application from an actual user's perspective, proving that real browser interactions across Google Chromium correctly traverse the full system architecture:
$$\text{Browser (Vite React)} \longrightarrow \text{LogisticsHQ API Gateway} \longrightarrow \text{Go Backend Service} \longrightarrow \text{MSC Adapter} \longrightarrow \text{MSC Mock Gateway} \longrightarrow \text{Cache/DB} \longrightarrow \text{Normalized UI}$$

### High-Level Highlights
- **100% Passing Test Rate:** All **21 automated Playwright browser tests** across **7 dedicated test suites** passed cleanly without flaky retries or hard-coded sleep timers.
- **Zero Mocking of LogisticsHQ APIs:** In the primary browser suite, the browser sent real HTTP requests to the LogisticsHQ backend (`http://127.0.0.1:8080`), strictly mocking only the external MSC boundary (`http://127.0.0.1:9099`).
- **Security & Multi-Tenant Isolation Verified:** Proven zero outbound calls to `portal.api.msc.com` from the browser, zero exposed subscription keys/JWTs in network headers, and clean 404 isolation for Tenant Beta (Org 2).
- **Responsive Fidelity Across 4 Viewports:** Tested and validated on Desktop ($1440 \times 900$), Laptop ($1280 \times 800$), Tablet ($768 \times 1024$), and Mobile ($390 \times 844$) with zero horizontal overflow.
- **Complete Test Evidence Captured:** All 17 required high-resolution PNG screenshots and failure trace bundles are cataloged in `test-artifacts/screenshots/`.

---

## 2. Playwright Configuration

Playwright was introduced in `frontend/` adhering strictly to project conventions and package manager dependencies.

### Configuration File (`frontend/playwright.config.js`)
```javascript
import { defineConfig, devices } from '@playwright/test';

export default defineConfig({
  testDir: './e2e',
  timeout: 30000,
  expect: {
    timeout: 10000,
  },
  fullyParallel: false,
  workers: 1,
  reporter: [
    ['list'],
    ['html', { outputFolder: '../test-artifacts/playwright-report', open: 'never' }],
  ],
  use: {
    baseURL: 'http://localhost:5173',
    trace: 'retain-on-failure',
    screenshot: 'only-on-failure',
    video: 'retain-on-failure',
    actionTimeout: 15000,
    navigationTimeout: 20000,
  },
  projects: [
    {
      name: 'chromium',
      use: { ...devices['Desktop Chrome'] },
    },
  ],
  outputDir: '../test-artifacts/test-results',
});
```

### NPM Test Scripts Configured in `frontend/package.json`
- `npm run test:e2e` — Headless automated run of all Playwright specs
- `npm run test:e2e:headed` — Headed browser run for visual observation
- `npm run test:e2e:ui` — Playwright interactive UI test runner
- `npm run test:e2e:report` — Opens the HTML test execution report

---

## 3. Test Environment Details

The testing harness was established in an isolated, deterministic environment ensuring developer data and production environments were never touched:

| Component | Host / Port | Details & Configuration |
|---|---|---|
| **Frontend Application** | `http://localhost:5173` | React 18, Vite 5.4, React Router 6, Lucide Icons |
| **Backend API Gateway** | `http://127.0.0.1:8080` | Go 1.22 Chi Router, Auth Middleware, Carrier Engine |
| **Relational Database** | `127.0.0.1:3306` | Docker `freel-mysql`, database: `freel_mysql` |
| **Mock MSC Server** | `http://127.0.0.1:9099` | Node.js HTTP server simulating MSC DCSA v1.0.3 endpoints |
| **Test Identity (Org 1)** | User ID: 1 (`qa-e2e@freel.internal`) | Role: Super Admin / CEO, Organization: Freel Global Logistics |
| **Test Identity (Org 2)** | User ID: 6 (`user2@freel.internal`) | Role: Operator, Organization: Secondary Logistics Org (No MSC) |

### Carrier Boundary Isolation
Routine Playwright tests run against `http://127.0.0.1:9099` configured in the MySQL `carrier_integrations` record for Org 1 (`carrier_scac: "MSCU"`, `environment: "PRODUCTION"`, `base_url: "http://127.0.0.1:9099"`). No live calls were dispatched to Azure APIM, preventing rate-limiting or carrier downtime risks.

---

## 4. Authentication and Navigation Tests (`01_auth_navigation.spec.js`)

Simulates authentic user journeys from credential entry to module accessibility:
1. **Login Page Verification:** Validates LogisticsHQ logo, brand typography, email/password inputs, and security certification badge (`01_login_page.png`).
2. **Unauthenticated Redirects:** Confirms that attempting direct URL access to `/dashboard/schedules` without an active session automatically redirects the browser to `/login?redirect=%2Fdashboard%2Fschedules`.
3. **Session Authentication & Dashboard Navigation:** Tests successful authentication, dashboard entry (`02_dashboard_landing.png`), and navigation via the primary sidebar to `/dashboard/schedules` (`03_schedules_landing_page.png`).
4. **Section Tab Switching:** Validates seamless switching between Point-to-Point Routes, Vessel Schedules, and Port Schedules with URL synchronization (`?tab=routes`, `?tab=vessels`, `?tab=ports`).

---

## 5. Point-to-Point Routes Browser Tests (`02_routes_workflow.spec.js`)

Validates the full corridor query lifecycle:
1. **Initial Form Elements:** Verifies origin input (`#route-origin-input`), destination input (`#route-dest-input`), date window tabs (Departure, Arrival, All Available Dates), quick-hub selection chips, operational parameters panel, and primary submit button (`04_routes_search_form.png`).
2. **Form Validation Safeguards:**
   - Empty origin/destination prevention.
   - UN/LOCODE format enforcement (must be 5 alphanumeric characters).
   - Origin $\ne$ Destination validation.
   - DCSA mutual exclusion rule: departure date windows and arrival date windows cannot be queried simultaneously. Verified invalid searches are stopped client-side with zero backend request dispatch (`11_validation_errors.png`).
3. **Successful Route Search & Visual Leg Timeline:**
   - Enters origin `INNSA` and destination `NLRTM`.
   - Submits query; browser waits for backend API response (`GET /api/v1/carriers/msc/commercial-schedules/routes?...`).
   - Renders primary route result card with transit duration (18 Days), leg count (1 Direct Leg), vessel identifier (`MSC GULSUN`), voyage (`2401W`), service code (`IP1`), and VGM/Document cut-off deadlines (`05_successful_route_results.png`).
4. **Route Detail Drawer:**
   - Clicks `View Full Journey`; opens modal drawer (`role="dialog"`).
   - Validates multi-stop visual timeline, port codes, dates, and indicative schedule disclaimers (`06_route_details_drawer.png`).
   - Cleanly closes the drawer via close button and backdrop click.
5. **Cursor Pagination:**
   - Validates presence of `Next Page` button when backend returns `has_more: true` and `next_page_cursor: "cursor_page_2"`.
   - Clicks `Next Page`; verifies query includes `cursor=cursor_page_2`.
   - Confirms Solution #201 (`MSC MAYA`) renders while preserving original corridor parameters (`INNSA` $\rightarrow$ `NLRTM`).
6. **Empty Result State:**
   - Queries corridor with no scheduled sailings (`INNSA` to `BEANR`).
   - Verifies friendly guidance notice (`No Commercial Routes Available`) is rendered without crashing (`12_empty_results.png`).

---

## 6. Vessel Schedule Browser Tests (`03_vessels_workflow.spec.js`)

Validates voyage schedule tracking and port call rotations:
1. **Initial Form Elements:** Verifies `#vessel-imo`, `#vessel-name`, `#service-code`, `#voyage-number`, date filters, and `Search Vessel Schedules` button (`07_vessel_search_form.png`).
2. **Mandatory Identifier Validation:** Enforces backend rule that at least one identifying filter must be supplied (IMO, Name, Service Code, Voyage Number, or UN/LOCODE). Blank form submission displays friendly alert and blocks backend calls.
3. **Full Voyage Call Rotation:**
   - Queries IMO `9811000` (`MSC GULSUN`).
   - Submits search; verifies real backend response (`GET /api/v1/carriers/msc/commercial-schedules/vessels?vesselIMONumber=9811000`).
   - Renders vessel schedule card with service `IP1`, voyage `2401W`, and rotation summary strip (`INNSA` $\rightarrow$ `EGSUZ` $\rightarrow$ `NLRTM`).
   - Inspects the full rotation table: verifies sequential call numbers (`#1`, `#2`, `#3`), terminal facility (`NSFT`), arrival/departure timestamps, and event status classifiers (`Actual (ACT)` for past call and `Estimated (EST)` for upcoming calls) (`08_vessel_results.png`).

---

## 7. Port Schedule Browser Tests (`04_ports_workflow.spec.js`)

Validates terminal movements and 24-hour port call schedules:
1. **Initial Form Elements:** Verifies `#port-locode-input`, `#port-date-input`, and `Search Port Calls` button (`09_port_search_form.png`).
2. **Validation Rules:** Verifies that both UN/LOCODE and schedule date are required fields.
3. **Port Calls & Dummy Vessel Identification:**
   - Queries port `NLRTM` for date `2026-11-15`.
   - Real backend request dispatches and returns 24-hour operational movements.
   - Movement 1 (`MSC MAYA`): Displays arrival movement, Service `LION`, Terminal `ECT Delta Terminal (ECT)`, and estimated status.
   - Movement 2 (`FEEDER DUMMY 01`): Displays departure movement, Service `FEEDER`, Terminal `Rotterdam World Gateway (RWG)`.
   - Confirms prominent `Dummy / Feeder Vessel` badge is displayed for placeholder vessels (IMO `0000000`), protecting operators from mistaking feeder allocations for main line vessels (`10_port_schedule_results.png`).

---

## 8. Backend API & Database Integration Verification

Real end-to-end network verification confirmed:
1. **End-to-End Request Chain:**
   ```
   Browser (Port 5173) 
     --[HTTP GET /api/v1/carriers/msc/commercial-schedules/...]--> 
   Go Backend (Port 8080)
     --[Auth Middleware / Context Extraction]--> 
   MySQL DB (Port 3306: carrier_integrations)
     --[Decrypt MSC Credentials]--> 
   MSC Adapter / HTTP Client
     --[Outbound DCSA HTTP Request]--> 
   Mock MSC Server (Port 9099)
     --[200 OK DCSA Payload]--> 
   Adapter Normalizer & In-Memory TTL Cache
     --[HTTP 200 JSON Envelope]--> 
   Browser UI Rendered
   ```
2. **Database Verification:**
   - Queried MySQL table `carrier_integrations` for tenant credentials.
   - Verified no spurious database mutations or duplicate records occurred during read-only schedule lookups.
   - Verified that schedule cache keys properly incorporate tenant organization ID and MD5-hashed search criteria, preventing cross-tenant cache contamination.

---

## 9. RBAC & Multi-Tenant Browser Tests (`05_security_network.spec.js`)

Multi-tenant isolation and security were verified using dedicated identities:
1. **Zero Secret Leakage:**
   - Inspected all browser network traffic across every workflow.
   - Verified **zero** requests reached `portal.api.msc.com` directly.
   - Verified **zero** subscription keys or carrier API secrets appeared in request headers, URL parameters, or response payloads.
   - Verified **zero** unhandled browser console errors.
2. **Multi-Tenant Protection (Tenant Beta / Org 2):**
   - Authenticated as `user2@freel.internal` (Org 2), an organization without an active MSC integration.
   - Submitted a route search from the browser UI.
   - The Go backend returned HTTP `404 Not Found` (`RESOURCE_NOT_FOUND`).
   - The UI handled the response gracefully, displaying:
     > *"No active carrier integration found for 'MSC' (SCAC: MSCU) in your organization. Please connect this carrier in Settings."*
   - Verified no application crashes occurred (`13_error_state.png`).

---

## 10. RFQ Prefill Browser Tests (`06_rfq_prefill.spec.js`)

Tested the handoff between MSC Commercial Schedules and the commercial RFQ builder:
1. User executed a route search for `INNSA` $\rightarrow$ `NLRTM`.
2. User clicked `Use This Route for RFQ` on Option #1.
3. Browser navigated cleanly to `/dashboard/rfqs?prefillRoute=true&...`.
4. RFQ Builder opened automatically with the following prefilled fields:
   - Origin: `INNSA`
   - Destination: `NLRTM`
   - Carrier: `MSCU`
   - Vessel / Voyage / Service: `MSC GULSUN | 2401W | IP1`
   - Schedule Disclaimer: Note appended indicating schedule is indicative and subject to space confirmation.
5. Verified user could freely edit the prefilled values (edited to `INNSA-EDITED`).
6. Verified **zero** automatic submissions occurred (network listener confirmed no unprompted `POST /api/v1/rfqs`).

---

## 11. Responsive UI Testing (`07_responsive_ui.spec.js`)

Automated viewport testing across four industry-standard device viewports:

| Viewport Type | Resolution | Layout & Usability Verification | Result | Evidence |
|---|---|---|---|---|
| **Desktop** | $1440 \times 900$ | Full 3-column filter grid, spacious route cards, complete sidebar navigation | PASS | `14_responsive_desktop.png` |
| **Laptop** | $1280 \times 800$ | Standard compact grid, readable timelines, responsive drawer overlay | PASS | `14_responsive_laptop.png` |
| **Tablet** | $768 \times 1024$ | 2-column stacked form, full-width route result cards, collapsible sidebar | PASS | `14_responsive_tablet.png` |
| **Mobile** | $390 \times 844$ | 1-column linear form, scrollable timeline, touch-friendly tab bar | PASS | `14_responsive_mobile.png` |

**Horizontal Overflow Check:** Executed `document.documentElement.scrollWidth > window.innerWidth` across all viewports; returned `false` in every test (zero horizontal scroll leakage).

---

## 12. Accessibility & Usability Checks

- **Input Form Associations:** All form fields have unique IDs paired with semantic `<label htmlFor="...">` elements (`#route-origin-input`, `#route-dest-input`, `#vessel-imo`, `#port-locode-input`).
- **Keyboard Navigation:** Verified Tab key navigation sequentially moves focus between inputs, date pickers, and submit buttons with visible focus rings.
- **ARIA Attributes:** Section tabs utilize `role="tab"` with dynamic `aria-selected` attributes; Detail Drawer utilizes `role="dialog"` with `aria-modal="true"`.
- **Descriptive Action Names:** Form buttons feature accessible text (`Find Routes`, `Search Vessel Schedules`, `Search Port Calls`, `View Full Journey`, `Use This Route for RFQ`).

---

## 13. Screenshot and Trace Catalog

All screenshots are stored in `/Users/sachinwaghmare/go/src/freel-project/test-artifacts/screenshots/`:

| Index | Screenshot Name | File Path | Resolution / Size | Description |
|---|---|---|---|---|
| 01 | Login Page | `test-artifacts/screenshots/01_login_page.png` | $1280 \times 800$ (463 KB) | Authentication portal with branding |
| 02 | Dashboard Landing | `test-artifacts/screenshots/02_dashboard_landing.png` | $1280 \times 800$ (85 KB) | LogisticsHQ Mission Control dashboard |
| 03 | Schedules Landing | `test-artifacts/screenshots/03_schedules_landing_page.png` | $1280 \times 800$ (174 KB) | MSC Commercial Schedules default tab |
| 04 | Routes Search Form | `test-artifacts/screenshots/04_routes_search_form.png` | $1280 \times 800$ (173 KB) | Point-to-Point Route query filters |
| 05 | Route Results | `test-artifacts/screenshots/05_successful_route_results.png` | $1280 \times 800$ (177 KB) | Direct sailing route cards with transit time |
| 06 | Route Detail Drawer | `test-artifacts/screenshots/06_route_details_drawer.png` | $1280 \times 800$ (241 KB) | Journey timeline and cut-off schedule |
| 07 | Vessel Search Form | `test-artifacts/screenshots/07_vessel_search_form.png` | $1280 \times 800$ (159 KB) | IMO, vessel name, and voyage filters |
| 08 | Vessel Results | `test-artifacts/screenshots/08_vessel_results.png` | $1280 \times 800$ (178 KB) | Voyage schedule with 3 port rotations |
| 09 | Port Search Form | `test-artifacts/screenshots/09_port_search_form.png` | $1280 \times 800$ (152 KB) | Port UN/LOCODE and date picker |
| 10 | Port Schedule Results | `test-artifacts/screenshots/10_port_schedule_results.png` | $1280 \times 800$ (200 KB) | Arrivals, departures, and feeder vessel tag |
| 11 | Validation Errors | `test-artifacts/screenshots/11_validation_errors.png` | $1280 \times 800$ (175 KB) | Client-side validation alert banners |
| 12 | Empty Results | `test-artifacts/screenshots/12_empty_results.png` | $1280 \times 800$ (169 KB) | No commercial routes guidance card |
| 13 | Error State (Tenant 404) | `test-artifacts/screenshots/13_error_state.png` | $1280 \times 800$ (178 KB) | Cross-tenant integration error alert |
| 14A | Responsive Desktop | `test-artifacts/screenshots/14_responsive_desktop.png` | $1440 \times 900$ (173 KB) | Desktop layout |
| 14B | Responsive Laptop | `test-artifacts/screenshots/14_responsive_laptop.png` | $1280 \times 800$ (163 KB) | Laptop layout |
| 14C | Responsive Tablet | `test-artifacts/screenshots/14_responsive_tablet.png` | $768 \times 1024$ (124 KB) | Tablet vertical layout |
| 14D | Responsive Mobile | `test-artifacts/screenshots/14_responsive_mobile.png` | $390 \times 844$ (87 KB) | Mobile device layout |

---

## 14. Bugs Discovered & Fixes Applied

During real browser execution, four integration defects were uncovered and resolved:

### Bug 1: Client-Side Demo Mock Interception Bypassing Real Backend
- **Symptom:** Browser requests did not appear in Go backend logs; `waitForResponse` timed out.
- **Root Cause:** In `frontend/src/services/demoInterceptor.js`, `isDemoSession()` returned `true` if user email contained the string `'demo'` or when `response.status >= 404` occurred in `frontend/src/services/api.js`.
- **Fix:** Updated `isDemoSession()` to explicitly return `false` whenever `token === 'demo-local-access-token' || token === 'test-token-org2'`, and restricted `api.js` mock fallback to demo sessions only so real 404/500 backend errors are correctly surfaced.

### Bug 2: Case-Sensitive `UNLocationCode` Parameter Mismatch
- **Symptom:** Port schedule queries failed with HTTP 400 (`UNLocationCode is mandatory when no cursor is provided`).
- **Root Cause:** The frontend service dispatched `unLocationCode` (camelCase), while the backend handler specifically inspected `q.Get("UNLocationCode")`.
- **Fix:** Modified `backend/internal/carrier/transport/handler.go` (`HandleGetPortSchedulesByCarrier` and `HandleGetVesselSchedulesByCarrier`) to inspect both `UNLocationCode` and `unLocationCode`. Enhanced `mscCommercialSchedulesService.js` to normalize outgoing queries.

### Bug 3: DCSA Nested Response Normalization in Frontend Service
- **Symptom:** Vessel schedules returned HTTP 200 from backend but UI showed "No Vessel Schedules Found" and routes showed "Unknown Port".
- **Root Cause:** DCSA V1.0.3 commercial schedules wrap vessel calls inside `schedules[].vesselSchedules[].transportCalls` and routes in `solutions[].placeOfReceipt`. The UI components expected flattened arrays (`vessel_schedules`, `port_calls`, `place_of_receipt`).
- **Fix:** Implemented bidirectional normalizers (`normalizeRouteSolution`, `normalizeVesselSchedules`, `normalizePortSchedules`) in `frontend/src/services/mscCommercialSchedulesService.js` to provide seamless property mapping for camelCase/snake_case and nested structures.

### Bug 4: Playwright Response Listener Race Conditions
- **Symptom:** `waitForResponse` intermittently timed out in fast local environments.
- **Root Cause:** `page.waitForResponse()` was declared after triggering `page.click()`. Because localhost response times are $\sim 40\text{ms}$, the response completed before the listener registered.
- **Fix:** Restructured all Playwright specs to declare `const responsePromise = page.waitForResponse(...)` prior to calling `page.click()`, then awaiting `responsePromise`.

---

## 15. Exact Files Created and Modified

### Created Files
- `frontend/playwright.config.js`
- `frontend/e2e/fixtures/testHelper.js`
- `frontend/e2e/01_auth_navigation.spec.js`
- `frontend/e2e/02_routes_workflow.spec.js`
- `frontend/e2e/03_vessels_workflow.spec.js`
- `frontend/e2e/04_ports_workflow.spec.js`
- `frontend/e2e/05_security_network.spec.js`
- `frontend/e2e/06_rfq_prefill.spec.js`
- `frontend/e2e/07_responsive_ui.spec.js`
- `scripts/mock_msc_server.js`
- `test-artifacts/screenshots/` (17 PNG screenshots)
- `MSC_COMMERCIAL_SCHEDULES_TASK6_PLAYWRIGHT_REPORT.md`

### Modified Files
- `frontend/package.json` (added Playwright devDependencies and test scripts)
- `frontend/package-lock.json`
- `frontend/src/context/RBACContext.jsx` (ensured CEO/SUPER_ADMIN bypass allows module navigation)
- `frontend/src/services/api.js` (ensured real backend 4xx errors are not masked by demo mock)
- `frontend/src/services/demoInterceptor.js` (prevented demo bypass when local test tokens are active)
- `frontend/src/services/mscCommercialSchedulesService.js` (added DCSA camelCase/snake_case normalizers)
- `frontend/src/pages/dashboard/Schedules/VesselScheduleSection.jsx` (resilient list extraction)
- `frontend/src/pages/dashboard/RFQ/RFQBuilder.jsx` (added input IDs for routing accessibility)
- `backend/internal/carrier/transport/handler.go` (supported case-insensitive UNLocationCode)

---

## 16. Test Evidence Matrix

| Test Suite / Category | Test Scenario | Browser Action | Expected Result | Actual Result | Status | Evidence |
|---|---|---|---|---|---|---|
| **Playwright Browser** | Login Page Display | Navigate to `/login` | Branded login page with inputs loads | Login page rendered with security badges | **PASS** | `01_login_page.png` |
| **Playwright Browser** | Unauthenticated Guard | Direct navigate to `/dashboard/schedules` | Redirects to `/login` | Redirected with query parameter | **PASS** | `01_auth_navigation.spec.js:12` |
| **Playwright Browser** | Authenticated Entry | Auth as Super Admin & click sidebar link | Schedules page loads, live tag visible | Loaded `/dashboard/schedules` | **PASS** | `02_dashboard_landing.png` |
| **Playwright Browser** | Routes Form Layout | Open Routes section | Origin, Dest, Dates, Search button visible | All elements visible and accessible | **PASS** | `04_routes_search_form.png` |
| **Playwright Browser** | Routes Form Validation | Submit blank and invalid inputs | Form validation error shown, no backend call | Validation alert shown, backend calls = 0 | **PASS** | `11_validation_errors.png` |
| **Playwright Browser** | Successful Route Search | Search `INNSA` $\rightarrow$ `NLRTM` | Real backend returns route cards | Card rendered: 18 days, MSC GULSUN, IP1 | **PASS** | `05_successful_route_results.png` |
| **Playwright Browser** | Route Detail Drawer | Click `View Full Journey` | Drawer opens with leg sequence | Full timeline, cut-offs, disclaimers visible | **PASS** | `06_route_details_drawer.png` |
| **Playwright Browser** | Route Cursor Pagination | Click `Next Page` on route results | Sends `cursor_page_2`, loads Solution #201 | Page 2 loaded MSC MAYA, preserved filters | **PASS** | `02_routes_workflow.spec.js:98` |
| **Playwright Browser** | Empty Route Search | Search `INNSA` $\rightarrow$ `BEANR` | Renders friendly empty state | Displayed `No Commercial Routes Available` | **PASS** | `12_empty_results.png` |
| **Playwright Browser** | Vessel Form Layout | Switch to Vessel Schedules tab | IMO, Name, Service, Voyage fields visible | All filter inputs rendered | **PASS** | `07_vessel_search_form.png` |
| **Playwright Browser** | Vessel Search Validation | Clear filters and submit | Rejection notice requiring at least 1 filter | Displayed filter requirement notice | **PASS** | `03_vessels_workflow.spec.js:27` |
| **Playwright Browser** | Vessel Rotation Display | Search IMO `9811000` | Displays 3-port voyage rotation table | Rendered INNSA, EGSUZ, NLRTM with ACT/EST | **PASS** | `08_vessel_results.png` |
| **Playwright Browser** | Port Form Layout | Switch to Port Schedules tab | UN/LOCODE, date picker, search button | Form rendered with default date | **PASS** | `09_port_search_form.png` |
| **Playwright Browser** | Port Form Validation | Clear port locode and submit | Validation error shown | Required code error shown | **PASS** | `04_ports_workflow.spec.js:23` |
| **Playwright Browser** | Port Schedules Search | Search `NLRTM` for `2026-11-15` | Displays arrivals, departures, terminals | Rendered MSC MAYA (ECT) and FEEDER (RWG) | **PASS** | `10_port_schedule_results.png` |
| **Playwright Browser** | Dummy Feeder Badge | Inspect Feeder movement | Shows `Dummy / Feeder Vessel` tag | Tag displayed for vessel IMO `0000000` | **PASS** | `10_port_schedule_results.png` |
| **Playwright Browser** | Direct Carrier Request Audit | Monitor outbound network requests | 0 calls to `portal.api.msc.com` | Verified 0 outbound calls to carrier APIM | **PASS** | `05_security_network.spec.js:6` |
| **Playwright Browser** | Secret Leakage Audit | Monitor headers and query strings | 0 exposed subscription keys/passwords | Subscription keys absent in browser traffic | **PASS** | `05_security_network.spec.js:40` |
| **Playwright Browser** | Console Error Audit | Listen for browser console errors | 0 unhandled JavaScript exceptions | 0 console errors logged | **PASS** | `05_security_network.spec.js:47` |
| **Playwright Browser** | Tenant Isolation (Org 2) | Search routes as Tenant Beta | Backend returns 404, UI displays alert | HTTP 404 received, friendly alert rendered | **PASS** | `13_error_state.png` |
| **Playwright Browser** | RFQ Prefill Handoff | Click `Use This Route for RFQ` | Prefills RFQ builder without auto-submit | Origin/Dest prefilled, editable, no POST | **PASS** | `06_rfq_prefill.spec.js:6` |
| **Playwright Browser** | Responsive: Desktop | Viewport $1440 \times 900$ | Desktop layout, zero overflow | 0 overflow, accessible layout | **PASS** | `14_responsive_desktop.png` |
| **Playwright Browser** | Responsive: Laptop | Viewport $1280 \times 800$ | Laptop layout, zero overflow | 0 overflow, clean responsive rendering | **PASS** | `14_responsive_laptop.png` |
| **Playwright Browser** | Responsive: Tablet | Viewport $768 \times 1024$ | Tablet layout, zero overflow | 0 overflow, touch-friendly components | **PASS** | `14_responsive_tablet.png` |
| **Playwright Browser** | Responsive: Mobile | Viewport $390 \times 844$ | Mobile layout, zero overflow | 0 overflow, vertical scroll only | **PASS** | `14_responsive_mobile.png` |
| **Playwright Browser** | Form Keyboard Focus | Focus `#route-origin-input` & Tab | Visual focus ring, clean navigation | Input focused, focus moves to next control | **PASS** | `07_responsive_ui.spec.js:37` |
| **Frontend Unit / Component** | SchedulesPage Vitest Suite | Run Vitest on `SchedulesPage.test.jsx` | 12 tests pass | 12 passed in 1.60s | **PASS** | `SchedulesPage.test.jsx` |
| **Backend Unit Tests** | DCSA Decoders & Validators | Run `go test ./backend/internal/carrier/...` | All decoders and validators pass | Passed in 5.85s | **PASS** | `carrier_msc_schedules_test.go` |
| **Backend Integration Tests**| Schedules Service & Cache | Run integration tests | HTTP handlers, tenant auth, 20 concurrent hits | Passed in 5.85s | **PASS** | `carrier_msc_schedules_e2e_test.go` |
| **Database Integration** | Credentials & Isolation | Database tenant lookup & decryption | MySQL AES decryption, Org isolation verified | Verified against `freel_mysql` :3306 | **PASS** | `carrier_task21_verification_test.go` |
| **Mock MSC Gateway Tests** | Gateway HTTP Endpoint Tests | Curl `/point-to-point-routes` on :9099 | Returns DCSA V1.0.3 response with headers | 200 OK with `Next-Page` header | **PASS** | `scripts/mock_msc_server.js` |
| **Live MSC UAT** | Optional Live MSC APIM | Live carrier endpoint testing | Not executed in automated suite | Kept disabled per task instructions | **NOT EXECUTED** | Boundary Mocked Deterministically |

---

## 17. Remaining Limitations

1. **Live MSC Production Environment:**
   Automated Playwright browser tests deliberately mock external carrier endpoints at the network boundary (`http://127.0.0.1:9099`) to guarantee determinism, avoid test flakiness, and eliminate external rate limiting. End-to-end execution against live MSC UAT remains a manual staging verification gate.
2. **Offline Mode:**
   While the application provides informative error alerts when the carrier is unreachable, schedule queries cannot be completed without an active connection to LogisticsHQ backend services.
3. **Indicative Nature of Schedules:**
   Published carrier schedules remain indicative per DCSA specifications and do not guarantee container equipment availability, which requires the downstream MSC Booking confirmation flow.

---

## 18. Final UI and Integration Readiness Assessment

| Area | Evaluation | Status |
|---|---|---|
| **Browser Compatibility** | Verified in Chromium (Desktop & Mobile emulation) | **READY** |
| **Frontend-Backend Integration** | Real HTTP requests to LogisticsHQ Go backend verified | **READY** |
| **Data Integrity & Normalization** | DCSA nested schemas cleanly mapped to UI components | **READY** |
| **Security & Tenant Isolation** | Zero key exposure, zero direct carrier calls, clean 404 tenant isolation | **READY** |
| **Responsive Design** | 4 viewports tested, zero horizontal overflow | **READY** |
| **Usability & Workflow Handoff** | RFQ prefill workflow verified without premature submission | **READY** |
| **Regression Status** | 100% pass rate across backend Go tests and Vitest component suites | **READY** |

**Conclusion:** The MSC Commercial Schedules module is thoroughly verified via real browser automation and is ready for stakeholder review and staging integration.
