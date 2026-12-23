# Communications Thread Intelligence & CRM Integration Test Plan (Task 13)

## 1. Overview & Scope

This document specifies the comprehensive test plan for **LogisticsHQ Email Thread Intelligence and CRM Integration (Task 13)**. It establishes 100 exhaustive test scenarios across 7 core architectural categories, ensuring provider independence across Gmail and Microsoft Outlook, multi-signal Customer matching, RFQ continuity and duplicate prevention, human-in-the-loop shipment change detection and review, and strict multi-tenant privacy enforcement in CRM timelines.

---

## 2. Test Scenarios by Category

### Category 1: Provider-Independent Threading & Normalization (15 Scenarios)

| ID | Title | Objective | Expected Result |
|---|---|---|---|
| C1-01 | Gmail Thread ID Association | Verify incoming Gmail messages with identical `threadId` group under one `comm_threads` record. | Grouped into single thread, `provider_thread_id` matches. |
| C1-02 | Outlook Conversation ID Association | Verify Outlook messages sharing `conversationId` group into one `comm_threads` record. | Grouped into single thread, `provider_thread_id` matches. |
| C1-03 | In-Reply-To Header Threading | Verify fallback thread grouping using RFC 5322 `In-Reply-To` when provider thread ID is absent. | Child message attaches to parent thread. |
| C1-04 | References Header Graph Resolution | Verify multiple messages with shared `References` header chain merge into unified conversation. | All messages resolve to existing thread ID. |
| C1-05 | Chronological Message Ordering | Verify thread messages sort strictly by `received_at ASC` in reader stream. | Messages render oldest to newest. |
| C1-06 | Multi-Recipient To Parsing | Verify complex comma-separated `To` recipients with display names parse cleanly. | Address list normalized into `Name` and `Email`. |
| C1-07 | CC & BCC Normalization | Verify CC and BCC recipients parse without leaking BCC to other participants. | CC stored and rendered; BCC redacted on replies. |
| C1-08 | Thread Message Counter Accuracy | Verify `message_count` updates atomically as messages are ingested. | `message_count` matches exact row count in `comm_messages`. |
| C1-09 | Thread Unread Counter Tracking | Verify `unread_count` increments on incoming unread messages and decrements on read. | Accurately reflects unread messages. |
| C1-10 | Star Status Persistence | Verify starring/unstarring a thread persists and syncs across views. | `is_starred` updates in database and UI. |
| C1-11 | Archive Status Persistence | Verify archiving a thread removes it from main inbox filter while retaining data. | `is_archived = true`, filtered from active inbox. |
| C1-12 | Attachment Detection Flag | Verify `has_attachments` flips to true when any message in thread includes file attachments. | `has_attachments = true` on thread. |
| C1-13 | Malformed Header Sanitization | Verify control characters (`\r\n\0`) in email headers are rejected or sanitized. | RFC 5322 validator rejects header injection. |
| C1-14 | Unicode Subject Support | Verify UTF-8 international characters and emojis in subjects are preserved. | Subject renders correctly without mojibake. |
| C1-15 | Empty Subject Fallback | Verify messages with empty subjects default to `(No subject)`. | UI renders `(No subject)` without breaking layout. |

---

### Category 2: Multi-Signal Customer Matching & Resolution (15 Scenarios)

| ID | Title | Objective | Expected Result |
|---|---|---|---|
| C2-01 | Exact Sender Email Match | Match sender email against active `customers.contact_email`. | Returns `EXACT_MATCH` with HIGH confidence. |
| C2-02 | Recipient Email Match | Match email found in `To` or `CC` against `customers.contact_email`. | Returns `EXACT_MATCH` with HIGH confidence. |
| C2-03 | Corporate Domain Match | Match `@company.com` against `customers.domain`. | Returns `HIGH_CONFIDENCE_MATCH` with HIGH confidence. |
| C2-04 | Website URL Domain Match | Match sender domain against `customers.website`. | Returns `HIGH_CONFIDENCE_MATCH`. |
| C2-05 | Public Provider Domain Exclusion | Ensure generic domains (`gmail.com`, `yahoo.com`, `outlook.com`) do not trigger domain match. | Ignored for domain matching; no false positives. |
| C2-06 | Multiple Customer Match Detection | When a domain matches multiple subsidiaries, flag `MULTIPLE_MATCHES`. | Returns `MULTIPLE_MATCHES` with candidate list. |
| C2-07 | No Match Detection | When no customer email or domain exists in database, return `NO_MATCH`. | Returns `NO_MATCH` outcome; suggest creation or search. |
| C2-08 | Manual Customer Search by Name | Search customers by substring name in Link Modal. | Returns active customers matching search string. |
| C2-09 | Manual Customer Search by Contact Email | Search customers by partial email in Link Modal. | Returns matching customer accounts. |
| C2-10 | Customer Association Creation | Link thread to customer record via API. | Creates row in `comm_customer_associations`. |
| C2-11 | Customer Association Idempotency | Attempt linking same thread to customer twice. | Second request returns `409 Conflict` (duplicate prevented). |
| C2-12 | Customer Association Disassociation | Remove customer link from thread. | Deletes association record; thread remains safe. |
| C2-13 | Cross-Tenant Customer Link Rejection | Attempt linking thread to customer from different organization. | Returns `404 Not Found` (tenant isolation). |
| C2-14 | Already Linked Flagging | Suggested associations mark `is_already_linked: true` for existing links. | Checkmark icon and "Already Linked" badge in UI. |
| C2-15 | Case-Insensitive Email Matching | Verify `Customer@Company.COM` matches `customer@company.com`. | Matches cleanly regardless of casing. |

---

### Category 3: RFQ Continuity & Duplicate Prevention (15 Scenarios)

| ID | Title | Objective | Expected Result |
|---|---|---|---|
| C3-01 | Subject RFQ Reference Detection | Parse `RFQ-2026-0042` from subject line. | Returns `EXACT_EXISTING_RFQ` match. |
| C3-02 | Body RFQ Reference Detection | Parse `Quote #Q-9901` from email body text. | Identifies RFQ candidate with HIGH confidence. |
| C3-03 | Customer + Corridor Continuity Match | When customer is known and origin/destination match open RFQ. | Returns `LIKELY_EXISTING_RFQ` match. |
| C3-04 | Corridor-Only Match | Origin + destination match open RFQ but sender is unknown. | Returns `LIKELY_EXISTING_RFQ` with MEDIUM confidence. |
| C3-05 | Multiple Possible RFQs Match | Customer has 2 active RFQs on the same trade corridor. | Returns `MULTIPLE_POSSIBLE_RFQS` with candidates. |
| C3-06 | New RFQ Candidate Detection | Inbound email has route/cargo entities but no matching open RFQ. | Returns `NEW_RFQ_CANDIDATE`. |
| C3-07 | Prevent Auto-Duplicate RFQ on Inbound Email | Verify incoming follow-up email never automatically inserts new `rfqs` row. | Zero duplicate RFQs created in database. |
| C3-08 | Thread Association to RFQ | Link conversation thread to existing active RFQ. | Row created in `comm_rfq_associations`. |
| C3-09 | RFQ Association Idempotency | Re-submitting same RFQ link returns conflict error. | Duplicate prevented via unique database constraint. |
| C3-10 | Cross-Tenant RFQ Link Rejection | Attempt linking thread to RFQ owned by another organization. | Returns `404 Not Found` (tenant boundary enforced). |
| C3-11 | RFQ Association Disassociation | Unlink RFQ from conversation thread. | Removes link; RFQ and email thread preserved. |
| C3-12 | RFQ Conversion Modal Pre-population | "Convert to RFQ" modal pre-fills with extracted freight entities. | Origin, destination, container type pre-populated. |
| C3-13 | RFQ Created Review Status Transition | Upon human RFQ creation, AI insight review status flips to `RFQ_CREATED`. | Status updated and linked `created_rfq_id` recorded. |
| C3-14 | Terminal Stage RFQ Handling | Follow-up on `CANCELLED` or `BOOKED` RFQ alerts user of terminal state. | Flags historical RFQ status to prevent invalid updates. |
| C3-15 | RFQ Reference Regex Variations | Test regex against `RFQ 1234`, `Quote: Q-5678`, `Quotation_990`. | All reference formats recognized accurately. |

---

### Category 4: Human-in-the-Loop Shipment Change Detection (15 Scenarios)

| ID | Title | Objective | Expected Result |
|---|---|---|---|
| C4-01 | Origin Port Change Detection | Follow-up email states "Change origin from Shanghai to Ningbo". | `comm_shipment_changes` record created with field `origin`. |
| C4-02 | Destination Port Change Detection | Email requests "Deliver to Rotterdam instead of Hamburg". | `destination` change detected with diff values. |
| C4-03 | Container Count Increase Detection | Email states "We need 4 containers instead of 2". | `container_count` diff detected (Previous: 2, New: 4). |
| C4-04 | Container Count Decrease Detection | Email requests reduction from 5 to 3 containers. | `container_count` diff detected with high confidence. |
| C4-05 | Container Type Change Detection | Email changes equipment from `20GP` to `40HC`. | `container_type` change detected with source snippet. |
| C4-06 | Cargo Weight Modification Detection | Follow-up email clarifies weight is 22,000 kg instead of 18,000 kg. | `weight_kg` diff recorded with previous/new values. |
| C4-07 | Cargo Volume Modification Detection | Volume updated from 35 CBM to 48 CBM in reply. | `volume_cbm` diff logged in `comm_shipment_changes`. |
| C4-08 | Incoterms Change Detection | Customer requests switch from `FOB` to `CIF`. | `incoterms` diff detected with 90%+ confidence. |
| C4-09 | Target Ready Date Shift Detection | Customer pushes cargo ready date by 2 weeks. | `target_date` diff recorded. |
| C4-10 | Source Snippet Capture | Verify verbatim sentence containing change is stored. | `source_snippet` contains exact quoted text. |
| C4-11 | Initial Status PENDING_APPROVAL | Verify all detected changes default to `PENDING_APPROVAL`. | `status = 'PENDING_APPROVAL'` in database. |
| C4-12 | Zero Silent Overwrite Guarantee | Verify `rfqs` table is NOT modified when change is detected. | RFQ record remains identical to initial values. |
| C4-13 | Multiple Diffs in Single Message | Email updates both origin and container count simultaneously. | 2 separate diff records created under same message ID. |
| C4-14 | Identical Parameters Ignored | Email restates existing origin and destination without changes. | Zero change records created (no false positive diffs). |
| C4-15 | Confidence Threshold Guard | Diff with low AI confidence (<0.80) flagged for extra caution. | Confidence score accurately stored in database. |

---

### Category 5: Change Approval, Rejection & Controlled Mutation (15 Scenarios)

| ID | Title | Objective | Expected Result |
|---|---|---|---|
| C5-01 | Approve Origin Change | User approves detected origin change via UI/API. | `rfqs.origin` updated to new value; status `APPROVED`. |
| C5-02 | Approve Destination Change | User approves destination change. | `rfqs.destination` updated; `applied_at` recorded. |
| C5-03 | Approve Incoterms Change | User approves incoterms modification. | `rfqs.incoterms` updated; reviewer user ID logged. |
| C5-04 | Approve Container Count Change | User approves container count change. | `rfq_items.quantity` updated on active line item. |
| C5-05 | Approve Weight Modification | User approves weight change. | `rfq_items.weight_kg` updated cleanly. |
| C5-06 | Approve Volume Modification | User approves volume change. | `rfq_items.volume_cbm` updated cleanly. |
| C5-07 | Approve Container Type Change | User approves container equipment change. | `rfq_items.description` amended with container spec. |
| C5-08 | Reject Change Leaves RFQ Intact | User rejects detected change. | `status = 'REJECTED'`; RFQ remains completely unchanged. |
| C5-09 | Re-approval Prevention | Attempt to approve an already approved change. | State remains `APPROVED`; idempotent execution. |
| C5-10 | Re-rejection Prevention | Attempt to reject an already rejected change. | State remains `REJECTED`. |
| C5-11 | Audit Trail Verification | Verify `reviewed_by_user_id` and `reviewed_at` are stamped. | Audit fields match authenticated reviewer. |
| C5-12 | Cross-Tenant Approval Rejection | User from Org B attempts approving change from Org A. | Returns `404 Not Found` (tenant isolation). |
| C5-13 | Invalid Change ID Handling | Call approval endpoint with non-existent ID. | Returns `404 Not Found` (`SHIPMENT_CHANGE_NOT_FOUND`). |
| C5-14 | UI Status Pill Transition | In review modal, status transitions immediately to "Approved & Applied". | Green badge displayed without requiring full page reload. |
| C5-15 | Alert Banner Dismissal | When all pending changes are reviewed, banner count updates or clears. | Banner reflects 0 pending changes. |

---

### Category 6: Email-to-CRM Timeline & Mailbox Privacy Protection (15 Scenarios)

| ID | Title | Objective | Expected Result |
|---|---|---|---|
| C6-01 | Lead Details Timeline Rendering | Embed `CrmEmailTimeline` in Lead details emails tab. | Displays all threads linked to lead ID. |
| C6-02 | Customer Details Timeline Rendering | Embed `CrmEmailTimeline` in Customer details communications tab. | Displays all threads linked to customer ID. |
| C6-03 | RFQ Details Timeline Rendering | Embed `CrmEmailTimeline` in RFQ details correspondence tab. | Displays all threads linked to RFQ ID. |
| C6-04 | Private Mailbox Redaction for Other Users | Viewer without ownership visits CRM record with private thread. | `is_restricted: true`, snippet redacted to `[Private Mailbox — Access Restricted]`. |
| C6-05 | Private Mailbox Unredacted for Owner | Mailbox owner visits same CRM record. | Full snippet and subject visible (`is_restricted: false`). |
| C6-06 | Shared Team Mailbox Visibility | Members with authorized role view team mailbox thread in CRM timeline. | Fully visible and unredacted. |
| C6-07 | Organization Mailbox Visibility | Any user in organization views organization mailbox thread in CRM timeline. | Fully visible and unredacted. |
| C6-08 | Privacy Badge UI Rendering | When `is_restricted: true`, render distinct amber privacy badge. | "Private Mailbox — Access Restricted" rendered. |
| C6-09 | Deep Link to Standalone Communications | Clicking thread title navigates to `/dashboard/communications/email?threadId=N`. | Seamless transition to full email reader. |
| C6-10 | Empty State Rendering in Timeline | When entity has no linked correspondence. | Displays clean empty state with "Link Conversation" CTA. |
| C6-11 | Inline Thread Linking from CRM Timeline | Enter valid thread ID in timeline modal to link. | Thread immediately appears in timeline. |
| C6-12 | Inline Thread Unlinking from CRM Timeline | Click trash icon to unlink thread from entity. | Confirmation dialog shown; thread unlinked. |
| C6-13 | Timeline Loading Skeleton/Spinner | Verify responsive loading spinner during network fetch. | Loading indicator prevents layout shift. |
| C6-14 | Attachment Icon in Timeline Card | Thread with attachments shows paperclip indicator in timeline card. | Paperclip badge rendered with count. |
| C6-15 | Unread Indicator in Timeline Card | Unread thread displays blue dot and bold styling in CRM timeline. | Unread visual hierarchy maintained. |

---

### Category 7: Multi-Tenant Isolation & Resilience (10 Scenarios)

| ID | Title | Objective | Expected Result |
|---|---|---|---|
| C7-01 | Cross-Tenant Thread Fetch Rejection | Request `/api/v1/communications/threads/N` from different organization. | Returns `404 Not Found` (never leaks data across tenants). |
| C7-02 | Cross-Tenant Lead Threads Isolation | Request `/crm/leads/{leadId}/threads` across tenants. | Returns `404 Not Found` (`CRM_RECORD_NOT_FOUND`). |
| C7-03 | Cross-Tenant Customer Threads Isolation | Request `/crm/customers/{id}/threads` across tenants. | Returns `404 Not Found` (`CRM_RECORD_NOT_FOUND`). |
| C7-04 | Cross-Tenant RFQ Threads Isolation | Request `/crm/rfqs/{id}/threads` across tenants. | Returns `404 Not Found` (`CRM_RECORD_NOT_FOUND`). |
| C7-05 | SQL Injection Protection in CRM Search | Pass SQL injection strings in `?q=` search parameter. | Parameterized queries prevent injection. |
| C7-06 | Rate Limiter Protection | Send rapid repeated requests to suggestions endpoint. | Throttled gracefully without crashing. |
| C7-07 | Orphaned Association Cleanup | When a thread is purged, cascade delete associated CRM links. | No orphaned association records remain. |
| C7-08 | Backend Server Reconnection Handling | Simulate temporary backend downtime during timeline load. | Displays friendly error banner with retry option. |
| C7-09 | Concurrent Change Approval Concurrency | Two users click approve on the same shipment change at identical time. | DB lock ensures single atomic update without race condition. |
| C7-10 | Large Thread Chronology (50+ Messages) | Render timeline for thread with 50+ back-and-forth messages. | Smooth performance, lazy rendering without browser lag. |

---

## 3. Test Automation & Execution Strategy

1. **Go Unit & Integration Tests:**
   - `backend/internal/communications/repository/`: CRUD operations, domain matching, corridor matching, shipment changes.
   - `backend/internal/communications/service/thread_crm_test.go`: Matching outcome resolution, mailbox privacy redaction, approval/rejection logic.
   - `backend/internal/communications/transport/shipment_changes_handler_test.go`: HTTP handler contract tests.
2. **Frontend Vitest Unit & Component Tests:**
   - `frontend/src/__tests__/components/CrmEmailTimeline.test.jsx`: Component rendering, empty state, privacy badge, unlinking.
   - `frontend/src/__tests__/pages/Communications/EmailThreadCrm.test.jsx`: Diff table rendering, approval, rejection, state management.
3. **Playwright E2E Browser Testing:**
   - `frontend/e2e/email-thread-crm.spec.js`: Workflows A through E with high-resolution screenshot evidence in `test-artifacts/screenshots/`.

