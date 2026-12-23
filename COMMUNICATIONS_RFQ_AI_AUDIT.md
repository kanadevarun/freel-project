# LogisticsHQ Communications, Gmail Integration & RFQ AI Architecture Audit
## Task 10 — Phase 0: Read-Only Repository Audit & Architectural Blueprint

**Document Version:** 1.0.0  
**Audit Date:** November 13, 2026  
**Auditor:** Antigravity Autonomous Lead Architect  
**Status:** PHASE 0 AUDIT COMPLETE (Read-Only Mode strictly observed)

---

## 1. Executive Summary

This audit assesses the state of the **LogisticsHQ Communications Subsystem** (`backend/internal/communications/` & `frontend/src/pages/dashboard/Communications/`), the **AI Runtime & Intelligence Subsystem** (`backend/internal/ai/` & `ai_sidecar/`), and the **RFQ Processing Subsystem** (`backend/internal/rfq/`).

### Key Findings
1. **Existing AI Integration Identified:** LogisticsHQ already contains an enterprise AI infrastructure consisting of:
   - A Go **AI Gateway** (`backend/internal/ai/gateway.go`) supporting Gemini (`gemini-1.5-flash`), OpenAI (`gpt-4o-mini`), and deterministic fallback mock providers.
   - A Go **Prompt Manager** (`backend/internal/ai/prompt_manager.go`) with registered templates for:
     - `sales.email_classification` (intent classification, logistics relevance, sentiment).
     - `sales.reply_draft` (clarification draft generator for missing RFQ parameters).
     - `rfq.extract_shipment_request` (structured parameters, confidence score, missing fields).
   - An authoritative **Python AI Sidecar** (`ai_sidecar/`) running FastAPI on port 8090 with `RFQParserAgent`, `EmailClassifierAgent`, and `doc_extract_node`.
   - A Go **RFQ Business Logic** endpoint (`backend/internal/rfq/bl.go:560`, `ParseShipmentRequest`) and Pricing Workflow (`backend/internal/rfq/pricing_workflow/service.go:227`, `ExtractRequirements`).
   **Finding:** No replacement AI system is needed. We will reuse these exact contracts and services.

2. **Outlook Integration Status:** Production-ready backend and frontend implementation via Microsoft Graph v1.0 (OAuth 2.0 PKCE, Delta Sync `@odata.deltaLink`, Webhooks, Outbound Sending, Drafts, Idempotency Guard).
3. **Gmail Integration Status:** Interface-ready (`EmailProvider`, `OutboundEmailProvider`, `ProviderGmail = "GMAIL"`), but missing the Google OAuth 2.0 PKCE handler, Gmail REST API v1 adapter, History sync worker, and Google Cloud Pub/Sub push notification listener.
4. **Email Workspace UI:** Complete 3-column layout implemented under top-level `COMMUNICATIONS` route (`/dashboard/communications/email`), with CRM associations across Leads, Customers, and RFQs. It now needs:
   - AI Insights Drawer / Panel for classified RFQs.
   - Dual-provider connection management (Outlook + Gmail) in `ConnectedAccountsPage.jsx`.
   - Extracted RFQ Review & Creation Modal.
   - Customer Clarification Draft Composer with human-in-the-loop confirmation.

---

## 2. Actual Existing Architecture & Code Inventory

### 2.1 Backend Communications Architecture (`backend/internal/communications/`)

| Package / File | Role | Actual Implementation Status |
| :--- | :--- | :--- |
| `provider/provider.go` | Core interfaces: `EmailProvider`, `OutboundEmailProvider`, `WebhookCapableProvider`, `Registry` | **Complete.** Provider-agnostic contracts defining `ExchangeCode`, `RefreshToken`, `FetchFolders`, `FetchDeltaMessages`, `SendEmail`, `CreateDraft`, etc. |
| `provider/graph/` | Microsoft Graph v1.0 adapter | **Complete.** PKCE authorization, token refresh, `ImmutableId` support, retry with exponential backoff, rate limit handling. |
| `sync/delta_sync.go` | Delta Synchronization Engine | **Complete.** Incremental folder delta sync using `@odata.deltaLink`, handles moves, deletes, and HTTP 410 Gone recovery. |
| `sync/webhook_handler.go` | Push Webhooks | **Complete.** Handshake validation token, clientState encryption verification, 1MB payload ceiling. |
| `service/service.go` | Communications Service | **Complete.** Account ownership verification (`WHERE org_id = ?`), folder listing, thread querying, message detail parsing. |
| `service/outbound.go` | Outbound Email & Draft Lifecycle | **Complete.** Send, reply, reply-all, forward, drafts, 25MB attachment limit, executable extension blocking, HTML sanitization. |
| `service/cipher.go` | Token Encryption | **Complete.** AES-256-GCM cipher for token persistence at rest. |
| `repository/repository.go` | MySQL persistence layer | **Complete.** Full SQL queries for `comm_accounts`, `comm_folders`, `comm_threads`, `comm_messages`, `comm_attachments`, `comm_outbound_operations`, `comm_rfq_associations`. |
| `transport/handler.go` | REST HTTP Handlers | **Complete.** 28 REST endpoints mounted under `/api/v1/communications/`. |

### 2.2 Database Schema (Migrations 138 – 141)

| Table | Migration | Purpose | Status in Local DB |
| :--- | :--- | :--- | :--- |
| `comm_accounts` | 138 | Connected mailboxes (Outlook/Gmail), tokens encrypted with AES-256-GCM, visibility (`PRIVATE`, `SHARED_TEAM`, `ORGANIZATION`), RBAC roles. | **Applied (151/151)** |
| `comm_folders` | 138 | Mailbox folders (`INBOX`, `SENT`, `DRAFTS`, `ARCHIVE`, `TRASH`, `CUSTOM`), delta cursors. | **Applied (151/151)** |
| `comm_threads` | 138 | Consolidated conversations with subject, snippet, unread count, timestamps. | **Applied (151/151)** |
| `comm_messages` | 138 | RFC 822 / Graph messages, body text/HTML, recipients JSON, in_reply_to headers. | **Applied (151/151)** |
| `comm_attachments` | 138 | File attachment metadata, storage path, content type, size limits. | **Applied (151/151)** |
| `comm_subscriptions` | 138 | Provider webhook subscription metadata, expiration timestamps, client states. | **Applied (151/151)** |
| `comm_lead_associations` | 138 | Thread-to-Lead bridge (`thread_id`, `lead_id`, `association_type`). | **Applied (151/151)** |
| `comm_customer_associations` | 138 | Thread-to-Customer bridge (`thread_id`, `customer_id`, `association_type`). | **Applied (151/151)** |
| `comm_webhook_events` | 139 | Webhook deduplication and telemetry (`account_id`, `subscription_id`, `event_id`). | **Applied (151/151)** |
| `comm_outbound_operations` | 140 | Outbound idempotency tracking (`org_id`, `account_id`, `idempotency_key`). | **Applied (151/151)** |
| `comm_rfq_associations` | 141 | Thread-to-RFQ bridge (`thread_id`, `rfq_id`, `association_type`). | **Applied (151/151)** |

---

## 3. Existing AI Integration & Exact Code Paths

LogisticsHQ has a multi-tier AI execution architecture:

```
┌────────────────────────────────────────────────────────────────────────┐
│                        AI Execution Architecture                       │
├───────────────────────────────┬────────────────────────────────────────┤
│     Go AI Gateway Layer       │       Python AI Sidecar Layer          │
│   (backend/internal/ai/)      │             (ai_sidecar/)              │
├───────────────────────────────┼────────────────────────────────────────┤
│ • Gateway (gateway.go)        │ • FastAPI HTTP server (:8090)          │
│ • Gemini 1.5 Flash (gemini.go)│ • RFQParserAgent (rfq_parser_agent.py) │
│ • OpenAI GPT-4o (openai.go)   │ • EmailClassifierAgent (classifier.py) │
│ • Sidecar Client (sidecar.go) │ • DocExtractNode (doc_extract_node.py) │
│ • PromptManager (prompts.go)  │ • Heuristic Regex Fallbacks            │
└───────────────────────────────┴────────────────────────────────────────┘
```

### Exact Code Paths

1. **Email Classification & Intent Triage:**
   - **Go Prompt Key:** `sales.email_classification` in [`backend/internal/ai/prompt_manager.go:85-117`](file:///Users/sachinwaghmare/go/src/freel-project/backend/internal/ai/prompt_manager.go#L85-L117).
   - **Python Sidecar Agent:** `EmailClassifierAgent` in [`ai_sidecar/app/agents/email_classifier_agent.py:28-147`](file:///Users/sachinwaghmare/go/src/freel-project/ai_sidecar/app/agents/email_classifier_agent.py#L28-L147).
   - **Sidecar Client Method:** `ai.SidecarClient.ClassifyEmail(ctx, req)` in [`backend/internal/ai/sidecar_client.go:163`](file:///Users/sachinwaghmare/go/src/freel-project/backend/internal/ai/sidecar_client.go#L163).
   - **Output Contract:**
     ```json
     {
       "is_logistics_related": true,
       "intent": "RFQ_REQUEST",
       "sentiment": "NEUTRAL",
       "confidence": 0.92,
       "extracted_entities": {
         "origin_port": "Shanghai",
         "destination_port": "Rotterdam",
         "incoterms": "FOB"
       }
     }
     ```

2. **RFQ Parameter Extraction:**
   - **Go Prompt Key:** `rfq.extract_shipment_request` in [`backend/internal/ai/prompt_manager.go:261-288`](file:///Users/sachinwaghmare/go/src/freel-project/backend/internal/ai/prompt_manager.go#L261-L288).
   - **Python Sidecar Agent:** `RFQParserAgent` in [`ai_sidecar/app/agents/rfq_parser_agent.py:38-156`](file:///Users/sachinwaghmare/go/src/freel-project/ai_sidecar/app/agents/rfq_parser_agent.py#L38-L156).
   - **Go Business Logic:** `businessLogic.ParseShipmentRequest(ctx, rawText)` in [`backend/internal/rfq/bl.go:566-635`](file:///Users/sachinwaghmare/go/src/freel-project/backend/internal/rfq/bl.go#L566-L635).
   - **HTTP Endpoint:** `POST /api/v1/rfq/parse-shipment-request` in [`backend/internal/rfq/transport.go:46`](file:///Users/sachinwaghmare/go/src/freel-project/backend/internal/rfq/transport.go#L46).
   - **Output Contract:**
     ```json
     {
       "data": {
         "origin": "Shanghai",
         "destination": "Rotterdam",
         "incoterms": "FOB",
         "weight": "18000 kg",
         "volume": "1x40HC"
       },
       "confidence_score": 88,
       "missing_fields": ["cargo_ready_date"]
     }
     ```

3. **Customer Clarification Generation:**
   - **Go Prompt Key:** `sales.reply_draft` in [`backend/internal/ai/prompt_manager.go:120-138`](file:///Users/sachinwaghmare/go/src/freel-project/backend/internal/ai/prompt_manager.go#L120-L138).
   - **Variables:** `Subject`, `Body`, `Today`, `MissingFields`, `ReplyContext`, `Greeting`.
   - **Output:** Polite, concise clarification email draft focusing strictly on the detected missing/ambiguous parameters.

4. **Document Attachment Extraction:**
   - Handled via `ai_sidecar/app/agents/doc_extract_node.py` and `backend/internal/documents/` OCR text extraction.

---

## 4. Outlook Capabilities vs. Gmail Capabilities

| Capability | Microsoft Outlook | Google Gmail | Status / Architectural Requirement |
| :--- | :---: | :---: | :--- |
| **Provider Enum** | `OUTLOOK` | `GMAIL` | Enums defined in `domain/models.go` and migration 138. |
| **OAuth Protocol** | OAuth 2.0 + PKCE (`S256`) | Missing | Implement Google OAuth 2.0 PKCE flow in `provider/gmail/oauth.go`. |
| **Token Refresh** | Automated background refresh | Missing | Implement Google token refresh in `provider/gmail/client.go`. |
| **Folder / Labels** | Well-known Graph Folders (`inbox`, `sentitems`, etc.) | Labels in Gmail API | Map Gmail System Labels (`INBOX`, `SENT`, `DRAFT`, `TRASH`, `STARRED`, `UNREAD`) to `comm_folders`. |
| **Incremental Sync** | Delta Sync (`@odata.deltaLink`) | Missing | Implement Gmail History API (`users.history.list` with `startHistoryId`). |
| **Webhooks / Push** | Graph Webhook (`validationToken`) | Missing | Implement Google Cloud Pub/Sub push notification listener (`users.watch`). |
| **Message Retrieval** | Microsoft Graph `/messages` | Missing | Implement Gmail REST API `users.messages.get?format=full`. |
| **Outbound Send** | Graph `/me/sendMail` | Missing | Implement Gmail REST API `users.messages.send` (base64url RFC 2822 MIME). |
| **Draft Management** | Graph `/me/messages` (isDraft) | Missing | Implement Gmail REST API `users.drafts` endpoints. |
| **Attachments** | Graph `$value` download | Missing | Implement Gmail attachment retrieval `users.messages.attachments.get`. |
| **Connected UI** | Connect Modal active | Mock badge only | Add "Connect Gmail" authorization trigger and status card in `ConnectedAccountsPage.jsx`. |

---

## 5. Mock versus Live Functionality

| Layer | Component | Live vs Mock Status | Details |
| :--- | :--- | :--- | :--- |
| **Communications** | Outlook Backend Client | **Live** | Complete code in place; tested via unit/integration suites; requires server credentials (`MICROSOFT_CLIENT_ID`) for external Microsoft connection. |
| **Communications** | Outlook Sync Worker | **Live** | In-process background delta sync worker actively scheduled. |
| **Communications** | Gmail Backend Client | **Missing** | No provider adapter registered in `commReg`. |
| **Frontend** | Communications Workspace | **Hybrid Live/Dev** | When connected accounts exist, queries real DB `/api/v1/communications/`. When empty, gracefully presents visual dev fixtures (`DEV_FIXTURE_ACCOUNT`, etc.) with clear banner. |
| **AI Subsystem** | Go AI Gateway | **Live with Auto-Fallback** | If `GEMINI_API_KEY` or `OPENAI_API_KEY` is present, calls live LLMs. If absent or in offline test mode, falls back to `mockProvider` or Python Sidecar. |
| **AI Subsystem** | Python AI Sidecar | **Live / Heuristic Fallback** | `RFQParserAgent` calls LLM if keys configured; otherwise runs deterministic regex extractors (`re.search` for ports, incoterms, weight, volume). |
| **RFQ Creation** | RFQ Service | **Live** | `CreateRFQ` persists to real MySQL database tables (`rfqs`, `rfq_items`). |

---

## 6. Existing RFQ Schema, Fields, and Validation Rules

In [`backend/internal/rfq/spec/response.go`](file:///Users/sachinwaghmare/go/src/freel-project/backend/internal/rfq/spec/response.go) and [`backend/internal/rfq/bl.go`](file:///Users/sachinwaghmare/go/src/freel-project/backend/internal/rfq/bl.go):

### Primary RFQ Fields (`rfqs` table)
- `id` (INT32 PRIMARY KEY)
- `org_id` (INT32 NOT NULL)
- `rfq_number` (VARCHAR(64), format `RFQ-YYYY-XXXX`)
- `customer_id` (INT32 NOT NULL, references `customers.id`)
- `stage` (`DRAFT`, `RECEIVED`, `PRICING_IN_PROGRESS`, `QUOTE_READY`, `QUOTE_SENT`, `ACCEPTED`, `REJECTED`, `EXPIRED`)
- `origin` (VARCHAR(255) — Port, City, or UN/LOCODE)
- `destination` (VARCHAR(255) — Port, City, or UN/LOCODE)
- `incoterms` (VARCHAR(10) — `FOB`, `CIF`, `EXW`, `DDP`, `DAP`, `CFR`, `FCA`, `CPT`, `CIP`)
- `target_date` (DATETIME — Expected readiness / sailing target)
- `sales_assignee_id` (INT32 NULL)
- `pricing_assignee_id` (INT32 NULL)
- `health_score` (INT 0–100)
- `agent_status` (VARCHAR(64))
- `status` (VARCHAR(64))
- `lead_id` (BIGINT NULL, references `leads.id`)

### RFQ Item Cargo Details (`rfq_items` table)
- `id` (INT32 PRIMARY KEY)
- `rfq_id` (INT32 NOT NULL)
- `description` (TEXT NOT NULL — commodity description)
- `quantity` (INT NOT NULL DEFAULT 1 — number of containers or packages)
- `weight_kg` (FLOAT NULL — gross weight in kilograms)
- `volume_cbm` (FLOAT NULL — total volume in cubic meters)

### Business & Validation Rules for RFQ Creation
1. **Mandatory Core Fields:** `customer_id`, `origin`, and `destination` are strictly required.
2. **Conditional Validation (Incoterms):** If Incoterms is missing, the RFQ can be saved as `DRAFT` or `RECEIVED`, but cannot advance to `QUOTE_SENT`.
3. **Cargo Quantities:** Must specify either container equipment (`quantity` of standard types: `20GP`, `40GP`, `40HC`) OR package breakdown with `weight_kg` / `volume_cbm`.
4. **Dimensions:** Standard container bookings do NOT require item dimensions. Break-bulk or LCL cargo flags dimensions as needed.
5. **Multi-Tenant Constraint:** `org_id` must match authenticated token context. `customer_id` and `lead_id` must belong to the caller's organization.

---

## 7. Identified Gaps & Missing Integration Points

1. **Email-to-AI Trigger Gap:**
   When an email arrives via Delta Sync or Webhook, there is currently no hook dispatching the message text and attachments to `ai.SidecarClient.ClassifyEmail` or `rfqBL.ParseShipmentRequest`.
2. **Classification Telemetry Table Gap:**
   Currently, email metadata is stored in `comm_messages`, but there is no dedicated table storing the AI classification results, confidence scores, extracted entities, missing fields, and human review status for incoming emails.
3. **Gmail Adapter Missing:**
   The `provider.EmailProvider` interface exists, but only `commGraph.NewMicrosoftGraphProvider` is implemented. A `commGmail.NewGmailProvider` must be added and registered in `provider.Registry`.
4. **AI Insights UI Missing:**
   `MessageReaderColumn.jsx` displays messages and attachments, but does not display the AI Insights panel (classification, confidence pill, extracted fields, missing fields warnings, suggested clarification email button, or "Create RFQ" button).
5. **Clarification Drafting Workflow Missing:**
   No endpoint currently exists to ask the AI Gateway (`sales.reply_draft`) to generate an editable clarification draft pre-filled with missing RFQ parameters and open it in the `EmailComposerModal`.

---

## 8. Proposed Architectural Plan

```
┌─────────────────────────────────────────────────────────────────────────┐
│                      Task 10 Target Architecture                        │
├─────────────────────────────────────────────────────────────────────────┤
│ 1. Database (Migration 142):                                            │
│    • comm_ai_insights: Stores classification, intent, confidence,       │
│      extracted freight JSON, missing fields JSON, review status.        │
│                                                                         │
│ 2. Backend Services:                                                    │
│    • provider/gmail/: Google OAuth 2.0, Gmail REST API, History sync.   │
│    • service/ai_triage.go: Asynchronous pipeline calling existing AI    │
│      (ClassifyEmail & ParseShipmentRequest) on incoming emails.         │
│    • transport/ai_handlers.go: Endpoints for AI insights, clarification│
│      drafts, and Convert-to-RFQ action.                                 │
│                                                                         │
│ 3. Frontend Enhancements:                                               │
│    • MessageReaderColumn.jsx: AI Insights Panel & Extracted RFQ Card.  │
│    • EmailComposerModal.jsx: Pre-fill clarification questions.         │
│    • ConnectedAccountsPage.jsx: Dual Outlook & Gmail connection.        │
│    • ReviewAndCreateRfqModal.jsx: Human review & RFQ creation.          │
└─────────────────────────────────────────────────────────────────────────┘
```

---

## 9. Risk Assessment & Safety Controls

| Risk | Mitigation |
| :--- | :--- |
| **Breaking Outlook Functionality** | Outlook Graph provider code will remain untouched. Gmail will be added alongside as an independent provider package in `provider/gmail/`. |
| **AI Hallucinations in RFQs** | No automated RFQ creation. Extracted fields are strictly proposals presented to the human operator in an editable review modal. |
| **Malicious Prompt Injections** | Email text is treated strictly as data parameters passed to structured JSON extraction schemas, never as system instructions. |
| **Sync Blocking** | AI classification and parsing run asynchronously in background workers; sync never waits on external LLMs. |
| **Accidental Emails to Customers** | Clarification emails are created only as editable drafts in `EmailComposerModal`. No automatic sending without user click. |
| **Cross-Tenant IDOR** | All AI insight queries, email fetches, and RFQ associations enforce `WHERE org_id = ?`. |

---

## 10. Audit Conclusion & Next Steps

The existing AI infrastructure (`ai.Gateway`, `prompt_manager`, `sidecar_client`, `rfqBL.ParseShipmentRequest`) is complete, robust, and directly usable.

**Phase 0 is complete.** We are ready to proceed with:
- **Phase 1:** UI Improvements (3-column layout, AI Insights panel, dual-provider Connected Accounts).
- **Phase 2:** Gmail Integration (OAuth, REST Client, History sync, Pub/Sub webhook).
- **Phase 3 & 4:** Asynchronous AI Pipeline & Clarification Draft Generator.
- **Phase 5:** Review & Create RFQ Workflow.
- **Phase 6 – 10:** Reliability, Security Audit, E2E Verification, and Final Report.

