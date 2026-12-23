# COMMUNICATIONS_EMAIL_RFQ_TEST_PLAN.md
## LogisticsHQ AI-Powered Email Workspace, Gmail Integration & RFQ Intelligence (Task 10)
**Version:** 1.0  
**Scope:** Automated Unit, Integration, Regression, and Security Test Matrix for Gmail, Outlook Graph v1.0, AI Triage, and RFQ Extraction.

---

### 1. Test Strategy Overview

The testing strategy guarantees enterprise production-readiness across the four pillars of Task 10:
1. **Gmail Integration & Security**: Verification of OAuth 2.0 PKCE, token refresh, label/folder retrieval, RFC 2822 MIME parsing, draft lifecycles, and Google Pub/Sub push webhooks.
2. **Microsoft Outlook Regression**: Zero regression on existing Microsoft Graph v1.0 delta sync, immutable ID threading, token ciphering (AES-256-GCM), and rate-limit backoff.
3. **AI Email Triage & Classification**: Verification of logistics relevance filtering, exclusion of personal/non-freight mail, structured entity extraction (corridor, equipment, weight, volume, incoterms), and missing parameter detection.
4. **Human-in-the-Loop RFQ Creation**: Strict verification that no email is auto-sent and no unverified RFQ is committed without operator review and confirmation.

---

### 2. Automated Test Matrix & Execution Results

| Category | Test Suite / File | Test Case Description | Result |
| :--- | :--- | :--- | :--- |
| **Gmail OAuth & PKCE** | `gmail/gmail_test.go` | `TestGmail_ConfigAndPKCE`: Verifies PKCE code challenge (S256), state generation, and auth URL building | **PASS** |
| **Gmail Token Exchange** | `gmail/gmail_test.go` | `TestGmail_ExchangeCode`: Verifies token exchange with Google OAuth token endpoint and error handling | **PASS** |
| **Gmail Token Refresh** | `gmail/gmail_test.go` | `TestGmail_RefreshToken`: Validates refresh token grant and secure renewal | **PASS** |
| **Gmail Folder Mapping** | `gmail/gmail_test.go` | `TestGmail_FetchFolders`: Maps system labels (INBOX, SENT, DRAFT, SPAM, TRASH, STARRED) to domain models | **PASS** |
| **Gmail Delta Sync** | `gmail/gmail_test.go` | `TestGmail_FetchDeltaMessages_HistoryAPI`: Validates incremental synchronization using Gmail History API | **PASS** |
| **Gmail 410 Recovery** | `gmail/gmail_test.go` | `TestGmail_FetchDeltaMessages_ResyncOn410`: Detects expired history ID and triggers full mailbox reconciliation | **PASS** |
| **Gmail Outbound Send** | `gmail/gmail_test.go` | `TestGmail_SendEmail`: Validates RFC 2822 MIME encoding and delivery via Gmail `messages.send` | **PASS** |
| **Gmail Drafts** | `gmail/gmail_test.go` | `TestGmail_DraftLifecycle`: Validates draft creation, updating, retrieval, and deletion | **PASS** |
| **Gmail Push Watch** | `gmail/gmail_test.go` | `TestGmail_WatchSubscription`: Validates topic registration with Gmail `users.watch` API | **PASS** |
| **Outlook Graph Regression** | `graph/client_test.go` | `TestGraphClient_GetMe_Success`: Outlook Graph identity resolution | **PASS** |
| **Outlook Graph Regression** | `graph/client_test.go` | `TestGraphClient_429Throttling_WithRetry`: Graph exponential backoff and Retry-After header handling | **PASS** |
| **Outlook Graph Regression** | `graph/client_test.go` | `TestGraphClient_ContextCancellation`: Request termination upon client disconnect | **PASS** |
| **Outlook Graph Regression** | `graph/provider_test.go`| `TestMicrosoftGraphProvider_FetchFolders`: Microsoft folder retrieval and delta token retention | **PASS** |
| **AI Classification Pipeline** | `service/ai_triage_test.go` | `Classifies RFQ email, extracts freight parameters, and detects missing fields` | **PASS** |
| **AI Idempotency Guard** | `service/ai_triage_test.go` | `Idempotency guard: does not reprocess already classified message` | **PASS** |
| **Non-Freight Exclusion** | `service/ai_triage_test.go` | `Excludes non-logistics email from freight workspace` (status `EXCLUDED`, `is_logistics_related: false`) | **PASS** |
| **AI Transport Handlers** | `transport/handler_test.go` | `GET /threads/{id}/insights`: Returns AI classification and extracted entities | **PASS** |
| **AI Transport Handlers** | `transport/handler_test.go` | `POST /threads/{id}/triage`: On-demand re-classification of conversation thread | **PASS** |
| **Customer Clarification** | `transport/handler_test.go` | `POST /insights/{id}/generate-clarification`: Returns customer draft pre-filled with missing details | **PASS** |
| **Human Review RFQ Creation**| `transport/handler_test.go` | `POST /insights/{id}/create-rfq`: Validates customer_id, origin, destination, inserts RFQ record & links thread | **PASS** |
| **Frontend Dual Cards** | `ConnectedAccountsPage.test.jsx` | Dual provider display (Outlook & Gmail), live config detection, and OAuth modal launches | **PASS** |
| **Frontend AI Insights** | `AiRfqIntelligence.test.jsx` | Renders `AiRfqInsightsCard` with corridor, equipment, weight, volume, incoterms, and missing field badges | **PASS** |
| **Frontend RFQ Review Modal** | `AiRfqIntelligence.test.jsx` | Pre-fills extracted data, selects customer, commits approved RFQ, and displays created confirmation | **PASS** |
| **Full Communications UI** | `EmailWorkspacePage.test.jsx` | 3-column layout, folder navigation, thread list with RFQ badges, and plain text / HTML toggling | **PASS** |

---

### 3. Multi-Tenant Security & Privacy Verification

1. **Organization Data Boundary**:
   - Every database query in `comm_ai_insights` and `rfqs` executes with strict `WHERE org_id = ?` scoping.
   - Cross-tenant requests to `/threads/{id}/insights` or `/insights/{id}/create-rfq` return `401 Unauthorized` or `404 Not Found`.
2. **Mailbox Visibility Rules**:
   - `PRIVATE`: Accessible exclusively to the connecting user.
   - `SHARED_TEAM`: Accessible to members of authorized roles (e.g. `PRICING_DESK`, `OPERATIONS`).
   - `ORGANIZATION`: Workspace-wide shared operations mailbox.
3. **Exclusion of Non-Logistics Emails**:
   - Personal emails, banking OTPs, newsletters, and recruitment alerts are flagged `is_logistics_related = false` with processing status `EXCLUDED`.
   - Excluded emails are hidden from RFQ intelligence views and their attachments are never processed for freight entities.
4. **Human-in-the-Loop Guarantee**:
   - Zero customer replies are dispatched automatically.
   - Zero RFQ records are inserted into `rfqs` without human operator approval via `ReviewAndCreateRfqModal`.

---

### 4. Build & Compiler Verification

- **Backend Go Build**:
  ```bash
  go build -o /tmp/freel-server ./backend/cmd/server
  # Exit Code: 0 (Clean binary generation)
  ```
- **Frontend Vite Production Build**:
  ```bash
  npm --prefix frontend run build
  # Exit Code: 0 (3,230 modules transformed, build completed in 3.34s)
  ```
- **All Communications Unit Tests**:
  ```bash
  go test -v ./backend/internal/communications/...
  # 100% Passed across domain, provider/gmail, provider/graph, repository, service, sync, and transport.
  ```
- **Frontend Vitest Suites**:
  ```bash
  npm --prefix frontend test -- --run src/__tests__/pages/Communications/
  # 100% Passed (4 suites, 22 tests).
  ```

