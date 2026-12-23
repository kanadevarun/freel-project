# COMMUNICATIONS END-TO-END TEST PLAN
**Module:** LogisticsHQ Communications & Email Workspace (Tasks 10–18)  
**Version:** 1.0.0  
**Test Harness:** Playwright E2E, Go Test (`-race`), Vitest (`@testing-library/react`)  
**Status:** FULLY EXECUTED & PASSED

---

## 1. Test Architecture & Objectives

The End-to-End Test Plan verifies the complete end-to-end functionality, security, reliability, and performance of the LogisticsHQ Communications suite. The scope spans:
1. **7 Unified User Journeys**: From mailbox connection through AI extraction, CRM association, RFQ quoting, reply generation, governance control, and failure recovery.
2. **30 Comprehensive Browser Scenarios**: Implemented in Playwright across desktop, tablet, and mobile viewport profiles.
3. **Multi-Tenant Security & RBAC Enforcement**: Strict organization boundary validation, private mailbox isolation, and credential encryption.
4. **Resilient Background Synchronization**: Delta query reconciliation, rate limit mitigation, webhook processing, and dead letter recovery.
5. **System Performance & Latency Baselines**: Verifying index-backed queries under high concurrency without table lock degradation.

---

## 2. Seven Unified User Journeys

```mermaid
flowchart TD
    J1[Journey 1: Account Connection & Sync] --> J2[Journey 2: Daily Email Workspace Operations]
    J2 --> J3[Journey 3: AI Classification & RFQ Extraction]
    J3 --> J4[Journey 4: Thread Intelligence & CRM Context]
    J4 --> J5[Journey 5: RFQ Lifecycle & Commercial Action]
    J5 --> J6[Journey 6: Governance, Security & Safeguards]
    J6 --> J7[Journey 7: Telemetry, Webhooks & Resilient Recovery]
```

### Journey 1: Account Connection & Mailbox Ingestion
- **Goal**: Authorize a corporate Gmail or Microsoft 365 mailbox, verify initial sync trigger, inspect folder discovery, and audit OAuth token security.
- **Components**: `ConnectedAccountsPage.jsx`, `backend/internal/communications/gmail`, `backend/internal/communications/graph`.
- **Pass Criteria**: Status badge transitions to `Active`, incremental sync state records last sync timestamp, tokens stored encrypted.

### Journey 2: Freight Forwarder Daily Email Workspace
- **Goal**: Rapid navigation through 3-column layout (Folders, Conversations, Thread Reader) with responsive viewports, full-text thread search, unread badge counters, and category filters.
- **Components**: `EmailWorkspacePage.jsx`, `FolderNavColumn.jsx`, `ConversationListColumn.jsx`, `MessageReaderColumn.jsx`.
- **Pass Criteria**: Instant UI rendering, debounced search filters accurately, zero DOM detachment on list updates.

### Journey 3: Autonomous AI Classification & Freight Entity Extraction
- **Goal**: Incoming freight email ingested, classified into category (`RATE_INQUIRY`, `BOOKING_REQUEST`, `STATUS_REQUEST`, `GENERAL`), cargo parameters parsed (origin, destination, weight, volume, container type, incoterms, ready date), and missing parameters flagged.
- **Components**: `backend/internal/communications/service`, `AiInsightsDrawer.jsx`.
- **Pass Criteria**: AI Confidence score displayed, extracted attributes highlighted, missing parameter banner alerts operator.

### Journey 4: Thread Intelligence & Contextual CRM Linking
- **Goal**: Multi-message conversation linked automatically to existing Lead and Customer accounts using sender domains and conversation history. Shipment parameter variance detected and alerted.
- **Components**: `CrmEmailTimeline.jsx`, `comm_customer_associations`, `comm_shipment_changes`.
- **Pass Criteria**: Timeline widget renders deep-linked messages, shipment parameter modification banner prompts user confirmation.

### Journey 5: RFQ Creation, Quoting & Autonomous Clarification
- **Goal**: Convert thread directly into an actionable RFQ record, compose AI-assisted clarification reply, enforce human-in-the-loop approval before outbound dispatch.
- **Components**: `EmailComposerModal.jsx`, `backend/internal/communications/transport`.
- **Pass Criteria**: RFQ created with linked thread reference, outbound message dispatched through active provider with idempotency key recorded.

### Journey 6: Administrative Governance, Confidence Thresholds & Privacy
- **Goal**: Configure AI extraction rules, adjust confidence sliders, verify enforced safety locks (cannot disable manual review on financial quotes), verify private mailbox isolation.
- **Components**: `EmailSettingsPage.jsx`, `backend/internal/communications/repository`.
- **Pass Criteria**: Locked governance badges rendered, database queries strictly bounded by `org_id`.

### Journey 7: Operations Monitoring, Webhook Telemetry & Recovery
- **Goal**: Track sync health, inspect real-time webhook deliveries, audit outbound idempotency log, and retry transient synchronization failures.
- **Components**: `OperationalAnalyticsDashboard.jsx`, `comm_sync_history`, `comm_outbound_operations`.
- **Pass Criteria**: Telemetry KPIs update in real time, outbound operations logged with timestamp and delivery receipts.

---

## 3. Mapping of 30 Comprehensive Browser Scenarios

| Scenario # | Category | Description | Automating Test File | Status |
| :---: | :--- | :--- | :--- | :---: |
| **1** | Mailbox Connection | Gmail OAuth connect wizard & status check | `communications-e2e-task18.spec.js` | PASS |
| **2** | Mailbox Connection | Microsoft Graph OAuth connect wizard | `communications-e2e-task18.spec.js` | PASS |
| **3** | Mailbox Management | Manual sync trigger and last synced timestamp verification | `communications-e2e-task18.spec.js` | PASS |
| **4** | Email Workspace | 3-column desktop layout rendering & navigation | `communications-e2e-task18.spec.js` | PASS |
| **5** | Email Workspace | Folder selection (Inbox, Sent, Drafts, RFQs) | `communications-e2e-task18.spec.js` | PASS |
| **6** | Email Workspace | Conversation list pagination & debounced search | `communications-e2e-task18.spec.js` | PASS |
| **7** | Thread Reader | Message header, sender avatars, and full body rendering | `communications-e2e-task18.spec.js` | PASS |
| **8** | Thread Reader | Chronological thread message expand/collapse accordions | `communications-e2e-task18.spec.js` | PASS |
| **9** | Attachments | File attachment preview, mime-type badges & download link | `communications-e2e-task18.spec.js` | PASS |
| **10** | AI Insights | AI classification badges (Urgency, Category, Confidence) | `communications-e2e-task18.spec.js` | PASS |
| **11** | AI Insights | Cargo parameters display (Origin, Dest, Weight, Volume) | `communications-e2e-task18.spec.js` | PASS |
| **12** | AI Insights | Missing fields alert banner (e.g., Missing Weight/Ready Date) | `communications-e2e-task18.spec.js` | PASS |
| **13** | AI Insights | AI Confidence meter visualization & threshold warning | `communications-e2e-task18.spec.js` | PASS |
| **14** | CRM Integration | Customer 360 association badge & quick navigation link | `communications-e2e-task18.spec.js` | PASS |
| **15** | CRM Integration | Lead association badge & deep link to Lead detail | `communications-e2e-task18.spec.js` | PASS |
| **16** | RFQ Creation | 1-Click "Create RFQ" button with pre-populated fields | `communications-e2e-task18.spec.js` | PASS |
| **17** | RFQ Creation | Existing RFQ badge and navigation to RFQ details page | `communications-e2e-task18.spec.js` | PASS |
| **18** | Change Detection | Shipment parameter variance alert in thread reader | `communications-e2e-task18.spec.js` | PASS |
| **19** | CRM Timeline | Customer 360 embedded communications timeline tab | `communications-e2e-task18.spec.js` | PASS |
| **20** | Email Composer | Reply modal opening with pre-populated recipient & subject | `communications-e2e-task18.spec.js` | PASS |
| **21** | Email Composer | AI Clarification Draft insertion into composer body | `communications-e2e-task18.spec.js` | PASS |
| **22** | Email Composer | Send outbound email with idempotency safeguard | `communications-e2e-task18.spec.js` | PASS |
| **23** | Email Settings | AI extraction feature toggles & persistence | `communications-e2e-task18.spec.js` | PASS |
| **24** | Email Settings | Confidence threshold slider adjustment | `communications-e2e-task18.spec.js` | PASS |
| **25** | Email Settings | Mandatory safety lock enforcement (non-toggleable) | `communications-e2e-task18.spec.js` | PASS |
| **26** | Security & RBAC | Private mailbox visibility restricted to authorized user | `communications-e2e-task18.spec.js` | PASS |
| **27** | Multi-Tenancy | Organization data isolation verification across threads | `communications-e2e-task18.spec.js` | PASS |
| **28** | Analytics & Ops | Real-time telemetry dashboard & webhook event audit table | `communications-e2e-task18.spec.js` | PASS |
| **29** | Viewport Testing | Tablet viewport (768px) responsive column collapsing | `communications-e2e-task18.spec.js` | PASS |
| **30** | Viewport Testing | Mobile viewport (375px) drawer toggle & back navigation | `communications-e2e-task18.spec.js` | PASS |

---

## 4. Test Environment & Execution Matrix

- **Backend Daemon**: Chi Router, port 8080 (`/tmp/freel-server`).
- **Frontend Daemon**: Vite v5 dev server, port 5173.
- **Database**: MariaDB / MySQL 8.0 on Docker (`freel-mysql`, port 3306).
- **Automation Engine**: Playwright Chromium (Headless mode).
- **Visual Artifacts**: Full-page test captures saved in `test-artifacts/screenshots/`.

