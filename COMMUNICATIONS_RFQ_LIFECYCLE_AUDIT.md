# PHASE 0 — RFQ LIFECYCLE & CUSTOMER COMMUNICATION ARCHITECTURE AUDIT

**Module:** Communications & RFQ Lifecycle Automation  
**Task:** Task 14 — LogisticsHQ RFQ Lifecycle and Customer Communication Automation  
**Timestamp:** 2026-11-14T00:30:00+05:30  
**Status:** Audit Complete — Ready for Implementation  

---

## 1. Executive Summary

LogisticsHQ requires an end-to-end, email-driven RFQ lifecycle connecting:
1. Communications Email Workspace (`/dashboard/communications/email`)
2. AI-powered freight extraction & missing information detection
3. Customer & Lead CRM matching and timeline associations
4. RFQ management (`rfqs`, `rfq_items`, `quotes`, `quote_charges`)
5. Pricing and quotation approval workflow
6. Inbound customer response classification & quotation acceptance/negotiation handling
7. Outbound email generation and human-confirmed dispatch via Gmail / Outlook

### Core Non-Negotiable Safety Invariants
- **Zero Silent Automation:** No customer email may be sent automatically by AI. Every outbound email (clarification request, quote proposal, booking confirmation) requires explicit human review and dispatch confirmation.
- **Zero Unconfirmed RFQ Mutations:** No RFQ record may be created or modified silently from an email. Any parameter delta must generate a pending change record (`comm_shipment_changes`) requiring human approval.
- **Pricing Authority Isolation:** AI must never invent, calculate, or modify approved carrier quotes or profit margins. Pricing is strictly governed by the pricing desk and carrier quote records.
- **Multi-Tenant & Mailbox Isolation:** Mailbox data remains strictly isolated by `org_id` and mailbox owner (`user_id`). Shared team mailboxes respect RBAC.

---

## 2. Codebase & Service Audit

### 2.1 Existing RFQ & Quotation APIs
- **RFQ Creation:** `POST /api/v1/rfqs` handled by `CreateRFQEP` (`backend/internal/rfq/transport.go`), supporting `customer_id`, `origin`, `destination`, `incoterms`, `target_date`, `lead_id`, and `items`.
- **RFQ Stages (`backend/internal/rfq/spec/const.go`):**
  - `DocStageRFQ` ("RFQ"): Initial freight request received and pending quote collection.
  - `DocStageQuotation` ("QUOTATION"): Rates evaluated, quotes received, customer proposal issued.
  - `DocStageBooking` ("BOOKING"): Customer accepted rate, carrier booking requested.
- **Quote Statuses:**
  - `QuoteStatusDraft` ("DRAFT")
  - `QuoteStatusRequested` ("REQUESTED")
  - `QuoteStatusReceived` ("RECEIVED")
  - `QuoteStatusUnderReview` ("UNDER_REVIEW")
  - `QuoteStatusRecommended` ("RECOMMENDED")
  - `QuoteStatusAccepted` ("ACCEPTED")
  - `QuoteStatusRejected` ("REJECTED")
  - `QuoteStatusExpired` ("EXPIRED")
  - `QuoteStatusWithdrawn` ("WITHDRAWN")
- **Quote Selection & Approval:**
  - `POST /api/v1/rfqs/{id}/quotes/{quoteId}/approve`: Pricing desk approves carrier rate.
  - `POST /api/v1/rfqs/{id}/quotes/{quoteId}/select`: Selects quote as recommended proposal for customer.

### 2.2 Communications & AI Intelligence Layer
- **AI Triage (`backend/internal/communications/service/ai_triage.go`):**
  - `ClassifyAndExtract`: Identifies `is_rfq_candidate`, confidence score, shipment parameters (origin, destination, weight, volume, container type, incoterms, cargo description), and detects missing required fields (`Origin`, `Destination`, `Incoterms`, `WeightOrVolume`).
  - `GenerateClarificationDraft`: Produces polite, structured inquiries requesting missing information.
  - `CreateRFQFromInsight`: Converts AI insight into confirmed RFQ and creates `comm_rfq_associations` link.
  - `detectShipmentChanges`: Identifies differences between subsequent customer emails and active RFQ data, persisting them to `comm_shipment_changes`.
- **Communications Repository & Outbound Sending (`backend/internal/communications/`):**
  - Multi-provider outbound dispatch supporting Gmail REST API and Microsoft Graph API.
  - Thread continuity via `comm_threads`, `comm_messages`, and `comm_rfq_associations`.

---

## 3. Gap Analysis & Architecture Additions

| Component | Current State | Required for Task 14 |
| :--- | :--- | :--- |
| **Quotation Communication** | Approved quotes exist in RFQ module, but cannot be formatted directly into customer proposal emails from Communications. | Implement `POST /rfqs/{rfqId}/prepare-quotation-draft` to construct formal freight quotation emails from approved/selected quotes. |
| **Customer Reply Classification** | Classifies incoming emails as RFQ candidate, inquiry, or operational, but lacks granular quotation response intents. | Implement intent detection on RFQ-linked threads: `QUOTATION_ACCEPTED`, `QUOTATION_REJECTED`, `PRICE_NEGOTIATION`, `MORE_INFO_REQUESTED`, `BOOKING_CONFIRMATION`. |
| **Shipment Parameter Change Review** | Individual approve/reject per field exists. | Add `PUT /shipment-changes/{id}` (edit proposed value prior to approval) and `POST /shipment-changes/bulk-approve`. |
| **Clarification Integration** | Clarification draft generated in insights table. | Connect "Draft Clarification" button in Message Reader directly into `EmailComposerModal` with pre-filled thread recipient, subject, and editable missing parameter questions. |
| **RFQ Lifecycle Visibility** | Customer timeline displays associated emails. | Display RFQ lifecycle banner in Message Reader when viewing emails linked to an RFQ, showing RFQ Number, Stage, Quote count, and Quick Actions. |

---

## 4. Workflows Defined

- **Workflow A (RFQ Creation from Email):** Customer emails request -> AI extracts parameters -> Human clicks "Review & Create RFQ" -> Form populated -> Human confirms -> RFQ created & linked.
- **Workflow B (Missing Incoterms Clarification):** Customer omits Incoterms -> AI detects missing field -> Forwarder clicks "Draft Clarification" -> Email composer opens with structured question -> Forwarder edits and sends -> Sent email linked to thread.
- **Workflow C (Customer Clarification Reply):** Customer replies "Incoterms is CIF Rotterdam" -> System matches thread to RFQ -> Proposes parameter diff -> Forwarder approves -> RFQ updated with audit trail.
- **Workflow D (Shipment Parameter Change Review):** Customer updates container count from 2 to 4 -> Diff modal displays current vs proposed -> Forwarder can edit or approve -> RFQ item quantity updated.
- **Workflow E (Quotation Communication):** Quote approved in RFQ desk -> Forwarder clicks "Draft Quotation Email" in Communications -> Rate details, validity, and terms populated -> Forwarder reviews and dispatches.
- **Workflow F (Customer Quote Response):** Customer responds "Rates are approved, proceed with booking" -> AI tags intent as `QUOTATION_ACCEPTED` -> System notifies forwarder with one-click transition to Booking stage.
- **Workflow G (Multi-Device Responsiveness):** Full workflow verified on Desktop (1280px), Tablet (768px), and Mobile (375px).

---

## 5. Verification Gate Criteria
- Strict human-in-the-loop verified (no automatic email dispatch).
- Minimum 100 test cases defined in `COMMUNICATIONS_RFQ_LIFECYCLE_TEST_PLAN.md`.
- Backend unit and service tests passing.
- Frontend Vitest suites passing.
- Playwright E2E browser tests passing for Workflows A through G with screenshots.
