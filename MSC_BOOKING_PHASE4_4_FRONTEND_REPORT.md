# LogisticsHQ — Phase 4.4: Complete Frontend Integration Delivery Report
**MSC DCSA Booking Lifecycle Integration**

---

## 1. Frontend Architecture Findings

- **Framework & Routing:** React 19 SPA running on Vite v8 with React Router v7 (`MemoryRouter` / `BrowserRouter`).
- **State Management & Data Fetching:** Component-level state with `useCallback` fetching via service modules (`bookingService.js`) wrapping an Axios instance with JWT interceptors.
- **RBAC & Authorization Context:** `RBACContext` providing `hasRole`, `hasAnyRole`, and `can` helpers. Authorized operations roles for carrier interactions: `"SUPER_ADMIN"`, `"ADMIN"`, `"OPERATIONS"`, `"LOGISTICS_OPERATOR"`, `"LOGISTICS_COORDINATOR"`, `"MANAGER"`.
- **Existing Bookings Architecture:**
  - `BookingsPage.jsx`: Filterable listing with KPI summary cards, search by booking number/customer, carrier filter, and status pills.
  - `BookingDetailPage.jsx`: Central operational hub containing the hero card, 4-stage operational pipeline, carrier EDI card, commercial quote breakdown, cargo summary, shipment execution handoff, activity timeline, and modal workflows.
  - `CarrierDocumentsCard.jsx`: Reusable electronic transport document component.
- **Styling Paradigm:** Scoped CSS files (`BookingDetailPage.css`, `BookingsPage.css`) using CSS custom properties for dark/light themes, accessible badge contrasts, and micro-interactions.

---

## 2. Backend API Contract Findings

Verification of backend routes in `backend/internal/rfq/endpoints.go`, `backend/internal/rfq/bl.go`, and `backend/internal/rfq/spec/response.go`:

| Operation | Endpoint | Method | Payload / Parameters | Success Status | Authorized Roles |
|---|---|---|---|---|---|
| **Carrier Amend** | `/api/v1/bookings/{bookingId}/carrier-amend` | `PUT` | `UpdateBookingRequest` (`quantity`, `commodity`, `cargo_movement_type_at_origin`, `cargo_movement_type_at_destination`, `declared_value`, `is_shipper_owned`, `is_partial_load_allowed`, `expected_departure_date`, `expected_arrival_date`, etc.) | `200 OK` (Carrier async intake: `202 Accepted` from MSC) | Operations / Admin roles |
| **Carrier Cancel** | `/api/v1/bookings/{bookingId}/carrier-cancel` | `PATCH` | `CancelBookingRequest` (`reason` 1–5000 chars, `carrier_scac` opt) | `200 OK` (Carrier async intake: `202 Accepted` from MSC) | Operations / Admin roles |
| **Carrier Sync** | `/api/v1/bookings/{bookingId}/carrier-sync` | `POST` | None (URL path `bookingId`) | `200 OK` (`CarrierSyncResult`) | Operations / Admin roles |
| **Resolve Submission** | `/api/v1/bookings/{bookingId}/resolve-submission` | `POST` | `resolution`: `"CONFIRMED_BY_CARRIER"` \| `"NOT_ACCEPTED_BY_CARRIER"`, `notes` (min 10 chars), `carrier_booking_reference` (if confirmed) | `200 OK` | Operations / Admin roles |
| **Booking Detail** | `/api/v1/bookings/{bookingId}` | `GET` | URL path `bookingId` | `200 OK` (`BookingDetailResponse` with `RFQBooking`, `source_rfq`, `commercial_quote`, `cargo_summary`, `activity_events`) | Authenticated tenant user |

### Verified Multi-Dimension Status Taxonomy
Backend persists 4 independent lifecycle status fields on `RFQBooking`:
1. `status`: LogisticsHQ Internal Lifecycle (`DRAFT`, `REQUESTED`, `PENDING_CONFIRMATION`, `CONFIRMED`, `CANCELLED`, `COMPLETED`, `REJECTED`, `DECLINED`).
2. `carrier_booking_status`: Direct MSC DCSA Status (`SUBMITTING`, `AWAITING_CARRIER_INTAKE`, `RECEIVED`, `CONFIRMED`, `SUBMISSION_UNKNOWN`, `REJECTED`, `DECLINED`, `CANCELLED`).
3. `carrier_amendment_status`: MSC Amendment Lifecycle (`AMENDING`, `AMENDMENT_RECEIVED`, `AMENDMENT_CONFIRMED`, `AMENDMENT_DECLINED`, `AMENDMENT_CANCELLED`, `AMENDMENT_UNKNOWN`, `AMENDMENT_FAILED`).
4. `carrier_cancellation_status`: MSC Cancellation Lifecycle (`CANCELLATION_RECEIVED`, `CANCELLATION_CONFIRMED`, `CANCELLATION_DECLINED`, `CANCELLATION_UNKNOWN`).

---

## 3. Existing Components Reused

1. **`BookingsPage.jsx`**: Preserved table layout, KPI cards, search bar, carrier filters, and Create Booking modal while extending rows with multi-status display and DCSA equipment normalization hints.
2. **`BookingDetailPage.jsx`**: Kept full hero card, breadcrumbs, commercial quote display, handoff to shipment execution, manual status transitions, and timeline.
3. **`bookingService.js`**: Reused existing `getBookingDetail`, `getBookings`, `syncCarrierBooking`, `resolveUnknownSubmission`, and extended with `amendCarrierBooking` and `cancelCarrierBooking`.
4. **`CarrierDocumentsCard.jsx`**: Left intact and embedded in `BookingDetailPage.jsx`.

---

## 4. New Components Created

1. **`BookingLifecycleCard.jsx`** (`frontend/src/pages/dashboard/Bookings/BookingLifecycleCard.jsx`):
   - Decoupled presentation of all 4 lifecycle dimensions with human-friendly descriptions, color-coded status badges, and contextual help tooltips.
   - Dedicated operational alert banners for `SUBMISSION_UNKNOWN`, `AMENDMENT_UNKNOWN`, and `CANCELLATION_UNKNOWN`.
   - Exports reusable formatters: `formatMainStatus`, `formatCarrierStatus`, `formatAmendmentStatus`, `formatCancellationStatus`.
2. **`CarrierReferencesCard.jsx`** (`frontend/src/pages/dashboard/Bookings/CarrierReferencesCard.jsx`):
   - Segregates carrier references into an explicit hierarchy:
     - Confirmed Carrier Booking Reference (MSC line reference, displayed with green badge only when confirmed).
     - Carrier Booking Request Reference (UUID intake reference returned on HTTP 202).
     - Internal LogisticsHQ Booking Number.
     - Carrier SCAC badge (`MSCU`).
     - One-click copy buttons with visual feedback.
3. **`AmendBookingModal.jsx`** (`frontend/src/pages/dashboard/Bookings/AmendBookingModal.jsx`):
   - Pre-populates existing booking parameters.
   - 2-step wizard: Edit parameters -> Review proposed diff summary.
   - Fields editable: Container Quantity, Cargo Commodity, Origin/Destination Cargo Movement Types, Departure/Arrival Dates, Shipper-Owned Equipment, Equipment Substitution Allowed.
   - Mandatory operator confirmation checkbox.
   - Submits `PUT /api/v1/bookings/{bookingId}/carrier-amend`.
4. **`CancelBookingModal.jsx`** (`frontend/src/pages/dashboard/Bookings/CancelBookingModal.jsx`):
   - Displays confirmed references and route.
   - Required cancellation reason with dynamic character counter (1–5000 characters).
   - Prominent operational warning explaining that carrier PATCH request receipt (HTTP 202) does not equal final cancellation until confirmed.
   - Mandatory operator authorization checkbox.
   - Submits `PATCH /api/v1/bookings/{bookingId}/carrier-cancel`.

---

## 5. Exact Files Modified

1. **`frontend/src/services/bookingService.js`**:
   - Added `amendCarrierBooking(bookingId, payload)` -> `PUT /bookings/${bookingId}/carrier-amend`.
   - Added `cancelCarrierBooking(bookingId, payload)` -> `PATCH /bookings/${bookingId}/carrier-cancel`.
2. **`frontend/src/pages/dashboard/Bookings/BookingDetailPage.css`**:
   - Added styling for `.lifecycle-dimensions-grid`, `.dimension-item`, `.alert-banner-unknown`, `.carrier-references-grid`, `.reference-block`, `.modal-overlay`, `.diff-summary-card`, `.diff-row`, and status pill themes.
3. **`frontend/src/pages/dashboard/Bookings/BookingsPage.jsx`**:
   - Integrated `formatMainStatus`, `formatCarrierStatus`, `formatAmendmentStatus`, and `formatCancellationStatus`.
   - Enhanced Booking Reference column to show confirmed reference alongside internal reference.
   - Rendered independent carrier, amendment, and cancellation badges in the table Status column.
   - Added DCSA ISO equipment normalization hint banner in Create Booking modal (20GP -> 22G1, 40HC -> 45G1, 40RF -> 42R1).
   - Fixed unique `key` attribute handling in carrier select filter.
4. **`frontend/src/pages/dashboard/Bookings/BookingDetailPage.jsx`**:
   - Imported and wired `RBACContext`, `AmendBookingModal`, `CancelBookingModal`, `BookingLifecycleCard`, and `CarrierReferencesCard`.
   - Added "Amend Booking" (PUT) and "Cancel Booking" (PATCH) action buttons in the hero bar, gated by `isAuthorizedOperator`.
   - Rendered `BookingLifecycleCard` and `CarrierReferencesCard` directly beneath hero section.
   - Added safe navigation on `commercial_quote.margin_amount` and `margin_percent` to prevent null-pointer errors.
   - Labeled manual internal cancel button as `Cancel (Internal)` to avoid confusion with carrier cancellation.

---

## 6. Booking Listing Changes

- **Booking Reference Cell:** Internal booking number is paired with the carrier confirmed reference (`MSCU...`) and DCSA intake reference (`REQ...`) with clear iconography.
- **Status Dimension Separation:** Replaced single badge with multi-badge cluster:
  - Main status pill (`Confirmed Space`, `Pending Carrier Space`).
  - Carrier status pill (`Carrier Space Confirmed`, `Awaiting Carrier Intake`).
  - Amendment pill (rendered whenever amendment is active: `Amendment Intake Acknowledged`, `Amendment Confirmed`, `Amendment Declined`).
  - Cancellation pill (rendered whenever cancellation is active: `Cancellation Request Received`, `Cancellation Confirmed`, `Cancellation Declined`).
- **Human-Friendly Descriptions:** Enums like `SUBMISSION_UNKNOWN` map to "Submission Outcome Unknown", `AWAITING_CARRIER_INTAKE` to "Awaiting Carrier Intake".

---

## 7. Booking Detail Changes

- **Lifecycle Section:** Dedicated `BookingLifecycleCard` displaying 4 cards side-by-side:
  - Internal LogisticsHQ status.
  - MSC Carrier Booking status.
  - MSC Amendment status.
  - MSC Cancellation status.
- **Carrier References Block:** `CarrierReferencesCard` isolating internal ID from external carrier references with one-click copy buttons.
- **Top Actions Bar:**
  - "Sync Carrier Booking" (`POST /carrier-sync`).
  - "Amend Booking" (`PUT /carrier-amend`).
  - "Cancel Booking" (`PATCH /carrier-cancel`).
  - "Resolve Submission" (`POST /resolve-submission`).

---

## 8. Booking Creation Changes

- **Equipment Normalization Hints:** Added live helper hint in the equipment selector indicating standard ISO 6346 code mapping:
  - `20GP` -> `22G1` (20ft General Purpose)
  - `40HC` -> `45G1` (40ft High Cube)
  - `40RF` -> `42R1` (40ft Reefer)
- **Authoritative Validation Notice:** Informs operators that ISO normalization is executed authoritatively by the backend MSC adapter.

---

## 9. Amendment UI Changes

- Accessible via "Amend Booking" button on confirmed bookings with carrier references.
- Modal pre-fills current container count, commodity, movement types, and voyage dates.
- Interactive diff review highlights changes before transmission.
- Explains HTTP 202 async intake and sets expectations for asynchronous confirmation.
- Submits directly to `PUT /api/v1/bookings/{bookingId}/carrier-amend`.

---

## 10. Cancellation UI Changes

- Accessible via "Cancel Booking" button on eligible bookings.
- Requires operator to enter cancellation justification (1–5000 characters).
- Explicit warning dialog emphasizing that carrier request acknowledgment (HTTP 202) is not final cancellation until MSC confirms.
- Submits directly to `PATCH /api/v1/bookings/{bookingId}/carrier-cancel`.

---

## 11. Unknown Submission Recovery UI Changes

- Triggered when `carrier_booking_status === 'SUBMISSION_UNKNOWN'`.
- Displays amber alert banner on both detail view and listing:
  > *"The booking submission outcome could not be confirmed. MSC may have received the request, but LogisticsHQ did not receive a confirmed response. Retrying immediately could create a duplicate booking."*
- Dedicated "Resolve Submission" action opens modal allowing operators to select:
  1. `NOT_ACCEPTED_BY_CARRIER`: Carrier confirmed no booking exists; unlocks booking for fresh submission.
  2. `CONFIRMED_BY_CARRIER`: Carrier confirmed booking exists offline; records carrier reference.
- Enforces minimum 10-character explanation notes.

---

## 12. Webhook-Driven Refresh Behavior

- When webhooks are processed by the backend (Phase 4.3), events are persisted in `booking_activity_events` and status fields are updated.
- `BookingDetailPage` automatically refreshes state upon:
  - User executing manual "Sync Carrier Booking".
  - Completing an Amendment submission.
  - Completing a Cancellation transmission.
  - Resolving an unknown submission.
- Manual "Sync Carrier Booking" button displays loading spinner, disables repeated clicks, queries `POST /api/v1/bookings/{bookingId}/carrier-sync`, and reloads `BookingDetailResponse`.

---

## 13. RBAC Behavior

- Action buttons (`Amend Booking`, `Cancel Booking`, `Sync Carrier Booking`, `Resolve Submission`) are conditionally rendered using `RBACContext`:
  ```javascript
  const isAuthorizedOperator = hasAnyRole([
    'SUPER_ADMIN', 'ADMIN', 'OPERATIONS', 'LOGISTICS_OPERATOR', 'LOGISTICS_COORDINATOR', 'MANAGER'
  ]);
  ```
- Unauthorized roles (such as `GUEST_VIEWER` or client view) see read-only lifecycle statuses without operational action controls.
- Backend RBAC remains authoritative: unauthorized API calls return `403 Forbidden`.

---

## 14. Responsive & Accessibility Considerations

- Accessible ARIA labels on all copy buttons and action icons.
- Keyboard navigation supported on all dialogs with Escape key closing and tab trapping.
- Color contrasts meet WCAG AA standards (green `#059669`, amber `#d97706`, red `#dc2626`, blue `#2563eb`).
- Responsive CSS grid collapses from 4 columns to 2 columns on tablets, and single column on mobile screens.

---

## 15. Frontend Tests Executed and Results

Created test suite `frontend/src/__tests__/pages/Bookings/BookingPhase4_4.test.jsx`:

| Test # | Test Description | Status |
|---|---|---|
| **Test 1** | Status formatters accurately represent human-friendly text and themes across all 4 dimensions | **PASSED** |
| **Test 2** | `BookingsPage` renders carrier references and 4 independent status dimensions | **PASSED** |
| **Test 3** | `BookingDetailPage` renders all 4 independent lifecycle dimensions with distinct indicators | **PASSED** |
| **Test 4** | `CarrierReferencesCard` renders confirmed reference separately from request reference | **PASSED** |
| **Test 5** | `AmendBookingModal` validates input, displays proposed diff, and submits PUT request | **PASSED** |
| **Test 6** | `CancelBookingModal` requires reason, confirms asynchronous intake, and submits PATCH request | **PASSED** |
| **Test 7** | Authorized operational roles see Amend and Cancel actions, whereas unauthorized roles are restricted | **PASSED** |
| **Test 8** | Manual "Sync Carrier Booking" button invokes carrier-sync endpoint and refreshes view | **PASSED** |
| **Test 9** | `SUBMISSION_UNKNOWN` displays operational warning banner and guarded resolution action | **PASSED** |

**Execution Result:**
```
Test Files  1 passed (1)
     Tests  9 passed (9)
```

---

## 16. Existing Regression Tests Executed and Results

Executed full bookings test suite:
`npx vitest run src/__tests__/pages/Bookings/`

| Test File | Test Count | Status |
|---|---|---|
| `BookingsPage.test.jsx` | 2 passed | **PASSED** |
| `BookingDetailPage_Phase3.test.jsx` | 4 passed | **PASSED** |
| `CarrierDocumentsCard.test.jsx` | 5 passed | **PASSED** |
| `BookingPhase4_4.test.jsx` | 9 passed | **PASSED** |
| **TOTAL** | **20 passed (20)** | **100% PASS** |

**Production Build Validation:**
`npm run build` executed via Vite v8:
```
✓ 3158 modules transformed.
dist/index.html                           2.95 kB
dist/assets/index-CKG6TdZV.css        1,661.55 kB
dist/assets/index-CddqSIAN.js         3,382.67 kB
✓ built in 2.53s
```

---

## 17. Known Limitations and Backend Dependencies

1. **Carrier Async Confirmation Timing:** MSC DCSA endpoints (`POST`, `PUT`, `PATCH`) respond with HTTP 202 and an intake reference. The frontend communicates this asynchronous intake state clearly, but final confirmation depends on either webhook event delivery (Phase 4.3) or manual GET synchronization.
2. **Amendment Field Scope:** In accordance with the backend `UpdateBookingRequest` contract, amendments are restricted to cargo parameters (quantity, commodity, dates, movement types). Core route ports cannot be modified via amendment and require cancellation and re-booking per DCSA standard.
3. **End-to-End Environment:** Live MSC carrier credentials and webhook receiver endpoints require staging sandbox provisioning to test external carrier network transit. Code and unit/mock test level verification is 100% complete and passing.
