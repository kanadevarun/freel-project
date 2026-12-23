# Phase 0: LogisticsHQ Email Workspace UI/UX Audit

**Date:** November 13, 2026  
**Auditor:** LogisticsHQ Engineering  
**Scope:** Email Workspace (`/dashboard/communications/email`), Connected Accounts (`/dashboard/communications/accounts`), and Email Settings (`/dashboard/settings/email-settings`)  
**Status:** Audit Complete — Phase 0 Sign-off  

---

## 1. Executive Summary & Routing Verification

LogisticsHQ implements a dedicated top-level **Communications** module within the enterprise sidebar. The module cleanly isolates three core operational areas:
1. **Email Workspace (`/dashboard/communications/email`):** Daily email triage, freight thread exploration, CRM linking, AI RFQ extraction review, clarification composition, and thread actions.
2. **Connected Accounts (`/dashboard/communications/accounts`):** Mailbox authorization (Microsoft 365 / Entra ID and Google Workspace), access levels (`PRIVATE`, `SHARED_TEAM`, `ORGANIZATION`), and manual sync triggers.
3. **Email Settings (`/dashboard/settings/email-settings`):** Global enterprise configuration, automated AI triage toggles, commercial inquiry tracking, and smart filtering preferences.

> [!NOTE]
> The Email Workspace is completely independent of Leads and does not duplicate CRM entities or introduce secondary inboxes.

---

## 2. Component Inventory & Architectural Responsibilities

| Component | File Path | Architectural Responsibility | Current State & Gaps |
| :--- | :--- | :--- | :--- |
| **EmailWorkspacePage** | `frontend/src/pages/dashboard/Communications/EmailWorkspacePage.jsx` | Orchestrator container; manages account selection, folder navigation, thread query state, thread selection, and modal lifecycles. | **Gaps Found:** Missing column wrapper classes (`.column-wrapper`) needed by responsive media queries. Missing `mobileView` state (`folders` \| `conversations` \| `reader`). Missing wiring of `onReply`, `onReplyAll`, `onForward`, `onDownloadAttachment`, and `onBackToList` props to `MessageReaderColumn`. |
| **FolderNavColumn** | `frontend/src/pages/dashboard/Communications/components/FolderNavColumn.jsx` | Mailbox switcher dropdown, "New Email" primary action, standard folder trees (Inbox, Sent, Drafts, Archive, Trash, Starred), and unread badges. | **Functional:** Proper account dropdown, unread count pills, folder switching callbacks, and accessible navigation roles. |
| **ConversationListColumn** | `frontend/src/pages/dashboard/Communications/components/ConversationListColumn.jsx` | Search input, filter chips (`ALL`, `RFQ`, `UNREAD`, `ATTACHMENTS`, `STARRED`), thread card rendering, time formatting, and selection state. | **Gaps Found:** Lacks sorting controls (Newest, Oldest, Unread first). Search does not debounce rapid keystrokes. Missing count indicator showing filtered vs total threads. |
| **MessageReaderColumn** | `frontend/src/pages/dashboard/Communications/components/MessageReaderColumn.jsx` | Displays complete message thread history with accordion expansion, safe HTML rendering, sanitization via DOMParser, attachment preview/download, CRM entity linkage (`LEAD`, `CUSTOMER`, `RFQ`), and AI RFQ intelligence card embedding. | **Gaps Found:** Expand All / Collapse All controls present in CSS but needs top-bar action trigger. Direct attachment download needs robust blob streaming. Reply/Reply-all/Forward buttons rendered but not wired to parent modal opener. |
| **AiRfqInsightsCard** | `frontend/src/pages/dashboard/Communications/components/AiRfqInsightsCard.jsx` | Real-time AI extraction card showing freight corridor, equipment, gross weight, Incoterms, and missing commercial parameters. | **Gaps Found:** Parses `sourceEvidence` and `ambiguousFields` from payload but did not render them to the DOM. Needs interactive source snippet accordion and ambiguous corridor warning badges. |
| **ReviewAndCreateRfqModal** | `frontend/src/pages/dashboard/Communications/components/ReviewAndCreateRfqModal.jsx` | Human-in-the-loop validation modal allowing operators to audit AI-extracted shipment details, select a customer, edit fields, and generate confirmed RFQ records. | **Functional:** Mandatory field validation, customer entity search prefill, idempotency and duplicate prevention. |
| **EmailComposerModal** | `frontend/src/pages/dashboard/Communications/EmailComposerModal.jsx` | Rich email composer supporting compose, reply, reply-all, forward, and draft modes with attachment size guards (25MB limit) and blocked extension safety. | **Functional:** Full mode handling and recipient parsing. Needs explicit parent state connection in `EmailWorkspacePage` for reply/forward presets. |

---

## 3. UI Inconsistencies & Detailed Defect Analysis

### 3.1 Reply and Forward Action Disconnection
- **Symptom:** Clicking "Reply", "Reply All", or "Forward" in `MessageReaderColumn` did not open the composer or populate quoted message text.
- **Root Cause:** In `EmailWorkspacePage.jsx`, `onReply`, `onReplyAll`, and `onForward` callbacks were omitted from `<MessageReaderColumn />`. Furthermore, `EmailWorkspacePage` only held `showComposeModal: boolean` without state for `composerMode`, `composerOriginalMessage`, or `composerInitialDraft`.
- **Remediation:** Introduce `openComposer({ mode, originalMessage, initialDraft })` handler in `EmailWorkspacePage.jsx` and pass corresponding callbacks down to `MessageReaderColumn`.

### 3.2 Responsive Column Collapsing Disconnect
- **Symptom:** On viewports `<= 1024px` (tablets and mobile devices), the 3-column layout broke into overlapping or squished divs instead of switching cleanly between folders, conversation list, and message reader.
- **Root Cause:** `EmailWorkspacePage.css` defined selectors like `.email-workspace-columns.view-mode-folders .column-wrapper.col-folders`, but `EmailWorkspacePage.jsx` rendered `<FolderNavColumn>`, `<ConversationListColumn>`, and `<MessageReaderColumn>` directly as sibling divs without `.column-wrapper` parents, and did not set `view-mode-*` on the outer container.
- **Remediation:** Wrap each column in `<div className="column-wrapper col-folders">` etc., manage active `mobileView` (`'folders' | 'conversations' | 'reader'`), and wire `onBackToList` and mobile folder navigation buttons.

### 3.3 Unrendered AI Insights Attributes
- **Symptom:** AI insights payload containing `sourceEvidence` (exact quotation from email) and `ambiguousFields` (e.g. uncertain container types) was parsed into memory but invisible to the user.
- **Root Cause:** In `AiRfqInsightsCard.jsx`, lines 54-59 parsed `ambiguousFields` and `sourceEvidence`, but the JSX only returned `missingFields` and the basic corridor grid.
- **Remediation:** Render ambiguous field warning chips alongside missing fields, and provide a collapsible "AI Source Evidence" drawer revealing the exact cited text snippet.

### 3.4 Conversation List Sorting Controls
- **Symptom:** Users could only filter by chip (`ALL`, `RFQ`, `UNREAD`, `FILES`, `STARRED`), but could not sort conversations (e.g. oldest first or unread first).
- **Remediation:** Add a sorting dropdown select (`Newest First`, `Oldest First`, `Unread First`) with accessible aria labels and reactive memoized re-ordering.

---

## 4. API Endpoints & State Verification

The existing backend communications service provides clean, production-grade endpoints verified in Task 10 and Task 11:
- `GET /api/v1/communications/accounts` — List connected mailboxes
- `GET /api/v1/communications/accounts/{id}/folders` — Fetch mailbox folders
- `GET /api/v1/communications/accounts/{id}/threads` — Fetch conversation threads with folder filtering
- `GET /api/v1/communications/accounts/{id}/threads/{threadId}` — Fetch full thread detail, messages, and attachments
- `POST /api/v1/communications/threads/{id}/triage` — Trigger on-demand AI RFQ extraction
- `GET /api/v1/communications/threads/{id}/insights` — Retrieve latest AI freight insights
- `POST /api/v1/communications/insights/{id}/generate-clarification` — Generate AI clarification draft for missing commercial fields
- `POST /api/v1/communications/insights/{id}/create-rfq` — Confirm and create persistent RFQ in LogisticsHQ
- `POST /api/v1/communications/threads/{id}/lead-associations` / `customer-associations` / `rfq-associations` — CRM linking
- `POST /api/v1/communications/send` & `POST /api/v1/communications/drafts` — Outbound dispatch

**Mock/Fixture Fallback Policy:**
When no live mailboxes are connected or during development mode, `EmailWorkspacePage` gracefully falls back to `DEV_FIXTURE_ACCOUNT` and `DEV_FIXTURE_THREADS` while displaying an informational preview banner. When live accounts are connected, it automatically switches to live backend REST queries.

---

## 5. Accessibility & Design System Conformance

- **Color Contrast:** Purple accent palette (`#7c3aed`, `#581c87`, `#faf5ff`) meets WCAG 2.1 AA standards (contrast ratio >= 4.5:1 against text).
- **Interactive Targets:** Buttons, dropdown items, and filter chips maintain a minimum height of 32px (mobile touch targets >= 44px).
- **Keyboard Navigation:** All thread cards, accordion triggers, and filter chips support `tabIndex={0}`, `onKeyDown` (Enter/Space), and semantic roles.
- **Screen Reader Support:** Critical icons have descriptive `aria-label` tags (`"AI Detected Freight RFQ"`, `"Refresh conversations"`, `"Search conversations"`).

---

## 6. Current Test Coverage Baseline

- **Vitest Unit Tests:** 4 test files, 22 passing tests in `frontend/src/__tests__/pages/Communications/` (`AiRfqIntelligence.test.jsx`, `ConnectedAccountsPage.test.jsx`, `EmailComposerModal.test.jsx`, `EmailWorkspacePage.test.jsx`).
- **Backend Go Tests:** 100% passing across domain, provider (gmail & graph), repository, service, sync, and transport.
- **Playwright E2E Baseline:** Existing `email-settings.spec.js` verified 6/6 tests passing (100%).
- **Task 12 Target:** Expand test suite with 100+ UI test scenarios in `COMMUNICATIONS_EMAIL_WORKSPACE_UI_TEST_PLAN.md` and complete browser workflow verification in `frontend/e2e/email-workspace.spec.js` (Workflows A through G).

