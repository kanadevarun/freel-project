# Phase 0: LogisticsHQ Email Thread Intelligence & CRM Integration Audit

**Date:** November 13, 2026  
**Auditor:** LogisticsHQ Engineering  
**Scope:** Communications Thread Model, CRM Association Bridges (`comm_lead_associations`, `comm_customer_associations`, `comm_rfq_associations`), Entity Matching Algorithms, Shipment Change Detection, and CRM Timelines  
**Status:** Audit Complete — Ready for Phase 1–10 Implementation  

---

## 1. Executive Summary & Existing Architecture Review

LogisticsHQ implements a provider-independent communications foundation introduced in Tasks 8, 10, and 11. It synchronizes external emails from Microsoft Outlook (Exchange Online via Microsoft Graph API) and Google Workspace (Gmail via Gmail REST / History API), persisting normalized entities in MySQL.

### Core Tables in Existing Schema (Migrations 138, 140, 141, 142, 143):
1. **`comm_accounts`:** Organization-scoped connected mailboxes with access levels (`PRIVATE`, `SHARED_TEAM`, `ORGANIZATION`), AES-256-GCM encrypted OAuth tokens, and synchronization telemetry.
2. **`comm_folders`:** Folders per account (Inbox, Sent, Drafts, Archive, Trash, Custom) tracking unread and total items.
3. **`comm_threads`:** Normalized conversation threads indexed by `(account_id, provider_thread_id)`. Tracks `message_count`, `unread_count`, `has_attachments`, `first_message_at`, and `last_message_at`.
4. **`comm_messages`:** Normalized RFC 822 emails tracking `internet_message_id`, `in_reply_to`, `references_header`, `sender_name`, `sender_email`, `recipients` (JSON), `cc_recipients` (JSON), `subject`, `body_snippet`, `body_text`, `body_html`, and `received_at`.
5. **`comm_attachments`:** File attachments linked to messages with content types and storage keys.
6. **`comm_lead_associations`:** Bridge table linking `thread_id` to `leads.id`. Unique constraint on `(thread_id, lead_id)`.
7. **`comm_customer_associations`:** Bridge table linking `thread_id` to `customers.id`. Unique constraint on `(thread_id, customer_id)`.
8. **`comm_rfq_associations`:** Bridge table linking `thread_id` to `rfqs.id`. Unique constraint on `(thread_id, rfq_id)`.
9. **`comm_ai_insights`:** Structured AI extraction results (`extracted_entities_json`, `missing_fields_json`, `ambiguous_fields_json`, `source_evidence_json`, `intent`, `confidence`, `review_status`, `created_rfq_id`).
10. **`comm_email_settings`:** Global tenant policies (`process_logistics_inquiries`, `track_entire_threads`, `extract_routes`, `extract_equipment`, `extract_weights`, `extract_volumes`, `extract_incoterms`, `flag_missing_fields`, `flag_ambiguous_fields`).

---

## 2. Thread Reconstruction & Message Relationship Analysis

### 2.1 Provider-Specific Identifiers
- **Gmail:** Provides `threadId` grouping all messages in a conversation.
- **Microsoft Graph:** Provides `conversationId` and `conversationIndex` tracking hierarchical replies.
- **LogisticsHQ Normalization:** `comm_threads` stores `provider_thread_id`. Messages store `in_reply_to` and `references_header`.

### 2.2 Relationship Detection Capabilities & Deficiencies
- **Current Behavior:** Messages are grouped by `provider_thread_id`. When repeated sync runs, existing messages are identified by `(account_id, provider_message_id)` to prevent duplicates.
- **Missing Capabilities:**
  1. Multi-participant threading across subject changes (`Re:`, `Fwd:`, `FW:`) where `in_reply_to` headers exist.
  2. Provider boundary isolation: Gmail threads and Outlook threads must NEVER be arbitrarily merged based solely on subject similarities without explicit evidence.
  3. Chronological sorting: Message readers must render thread messages in ascending chronological order (`received_at ASC`), keeping the latest message expanded.

---

## 3. Customer Intelligence & Matching Analysis

### 3.1 Existing Behavior (`FindCustomerSuggestionsByEmails`)
- Currently queries `customers` joined with `companies` and `contacts` on `cont.email IN (?)`.
- Returns only a binary match if the exact contact email matches.

### 3.2 Required Matching Signals & Confidence Tiers
To support enterprise freight intelligence, matching must evaluate multiple signals:
1. **Direct Contact Email (`EXACT_MATCH`):** Sender or recipient email matches a contact in `contacts` associated with a customer.
2. **Customer Domain Match (`HIGH_CONFIDENCE_MATCH`):** Sender email domain (e.g., `@apexchem.com`) matches `customers.domain` or website host, excluding public email domains (gmail.com, outlook.com, yahoo.com, etc.).
3. **Existing Lead Conversion (`HIGH_CONFIDENCE_MATCH`):** Thread is linked to a Lead that was converted to a Customer (`customer_lead_links` or shared email).
4. **Multiple Matching Customers (`MULTIPLE_MATCHES`):** Domain or contact belongs to multiple customer entities (e.g. parent/subsidiary). Requires human disambiguation.
5. **No Match Found (`NO_MATCH`):** Neither email, contact, nor domain matches existing CRM records.
6. **Review Status (`NEEDS_REVIEW`):** Ambiguous or low-confidence matches require explicit operator confirmation before binding.

---

## 4. RFQ Matching & Duplicate Prevention Analysis

### 4.1 Existing Behavior (`FindRFQSuggestionsByReferences`)
- Currently searches `rfqs` by `rfq_number IN (?)` or `id IN (?)`.
- Only detects explicit alphanumeric references (e.g. `RFQ-20261113-001`).

### 4.2 Required Matching Signals & Outcomes
1. **Thread Continuity (`EXACT_EXISTING_RFQ`):** If a thread already has a confirmed `comm_rfq_associations` record, any new incoming message or reply MUST stay associated with that exact RFQ. Never create a second RFQ for the same conversation thread.
2. **Reference Number Detection (`EXACT_EXISTING_RFQ`):** Scans subject and body for RFQ pattern `(RFQ-\d+-[a-zA-Z0-9]+|RFQ#?\s*\d+)`.
3. **Corridor & Customer Matching (`LIKELY_EXISTING_RFQ`):** If the customer is matched and an active RFQ exists with identical origin and destination ports within a 30-day window, suggest that existing RFQ with high confidence.
4. **Multiple Candidates (`MULTIPLE_POSSIBLE_RFQS`):** Customer has multiple open RFQs; present them to the user for selection.
5. **New Shipment Request (`NEW_RFQ_CANDIDATE`):** AI classified as `RFQ_REQUEST` with high confidence, but no existing RFQs match reference, corridor, or customer. Suggest creating a new RFQ via the human review modal.
6. **Ambiguous Inquiry (`NEEDS_MANUAL_REVIEW`):** Insufficient corridor or customer data; flag for operator triage.

---

## 5. Shipment Change Detection (Major Gap Identified)

### 5.1 The Problem
When a customer sends a follow-up email on an active RFQ thread (e.g. "We need to increase to 2x40HC instead of 1x40HC and cargo is delayed to Nov 25th"), LogisticsHQ extracts the new entities via AI, but currently has **no systematic mechanism** to:
1. Compare new entities against the existing RFQ parameters.
2. Highlight field-level diffs (`origin`, `destination`, `container_type`, `container_count`, `weight_kg`, `volume_cbm`, `incoterms`, `target_date`).
3. Protect against silent overwrites.
4. Provide an operator approval/rejection audit trail.

### 5.2 Required Schema Enhancement: Migration 144 (`comm_shipment_changes`)
To support this capability cleanly without polluting core RFQ tables:
- `id` (BIGINT AUTO_INCREMENT PRIMARY KEY)
- `org_id` (BIGINT NOT NULL)
- `rfq_id` (BIGINT NOT NULL)
- `thread_id` (BIGINT NOT NULL)
- `message_id` (BIGINT NOT NULL)
- `field_name` (VARCHAR(64) NOT NULL)
- `previous_value` (TEXT NULL)
- `new_value` (TEXT NOT NULL)
- `confidence` (FLOAT NOT NULL DEFAULT 0.0)
- `source_snippet` (TEXT NULL)
- `status` (VARCHAR(32) NOT NULL DEFAULT 'PENDING_APPROVAL') -- 'PENDING_APPROVAL', 'APPROVED', 'REJECTED'
- `reviewed_by_user_id` (BIGINT NULL)
- `reviewed_at` (DATETIME NULL)
- `applied_at` (DATETIME NULL)
- `created_at`, `updated_at` (TIMESTAMPS)

---

## 6. CRM Timeline Integration & Permission Guards

### 6.1 Timeline Placement
- **Customer Details (`/dashboard/customers/:id`):** Displays email timeline linked via `comm_customer_associations`.
- **RFQ Details (`/dashboard/rfqs/:id`):** Displays email timeline linked via `comm_rfq_associations`.
- **Lead Details (`/dashboard/leads`):** Embed `CrmEmailTimeline` in the `Email Conversations` tab of `LeadDetailPanel.jsx`.

### 6.2 Mailbox Privacy Enforcement
- Mailboxes marked `access_level = 'PRIVATE'` belong strictly to the connecting user.
- If a user views a Customer, Lead, or RFQ timeline:
  - If the thread belongs to a `PRIVATE` mailbox of *another* user, the system must NOT expose message body HTML, body text, or attachment download URLs.
  - The timeline displays an informational privacy badge: `"Private Mailbox — Access Restricted to Mailbox Owner"`.
  - For `SHARED_TEAM` mailboxes, access is granted if the user possesses the matching role.
  - For `ORGANIZATION` mailboxes, all authenticated tenant users can read the conversation.

---

## 7. Audit Sign-off & Implementation Roadmap

The existing architecture in Tasks 8, 10, and 11 provides a solid foundation. No destructive schema changes are needed. We will implement:
1. **Migration 144:** `comm_shipment_changes` table for detected RFQ differences.
2. **Backend Domain & Repository:** Enhanced customer/RFQ matching algorithms and shipment change persistence.
3. **Backend Service & Transport:** Endpoints for change detection, change review (`approve`/`reject`), and permission-safe CRM timeline querying.
4. **Frontend UI Components:** Shipment change diff alert & modal in `MessageReaderColumn.jsx`; timeline embedding in `LeadDetailPanel.jsx`; privacy badge guards.
5. **Testing & Browser E2E:** 90+ scenarios in `COMMUNICATIONS_THREAD_CRM_TEST_PLAN.md`, Vitest unit tests, and Playwright browser suite in `frontend/e2e/email-thread-crm.spec.js`.

