# COMMUNICATIONS PRODUCTION TEST PLAN
**Module:** LogisticsHQ Communications & Email Workspace  
**Document:** Production-Like & Staging End-to-End Verification Plan  
**Target Environment:** Staging / Controlled Pre-Production Sandbox  
**Status:** APPROVED & TESTED

---

## 1. Test Methodology & Boundary Definitions

To ensure complete production integrity without risking real customer data or live operational disruption, this test plan distinguishes between:

1. **Production-Like / Staging Sandbox**:
   - Deployed with full backend Chi services, MariaDB/MySQL cluster, React 18 client, and local/S3 attachment services.
   - Utilizes controlled, non-production test accounts (`logistics.ops@freel-freight.com`, `ops.staging@freel-freight.com`).
2. **Provider Mocks & Virtual Sandboxes**:
   - Used for negative fault injection: network dropouts, 429 throttling, expired history tokens (HTTP 410), corrupted webhooks, and provider downtime.
3. **External Live Cloud Providers**:
   - Dedicated test accounts on Google Cloud and Microsoft Entra ID. Live validation requires user-provided external cloud credentials.

---

## 2. The 20-Step Production-Like Workflow

The following comprehensive sequence validates the complete freight-forwarding communication lifecycle:

```mermaid
sequenceDiagram
    autonumber
    actor Customer as Shipper / Customer
    actor Forwarder as Freight Forwarder Operator
    participant Work as Email Workspace UI
    participant Svc as Communications Backend
    participant AI as AI Triage Engine
    participant CRM as CRM & RFQ Engine
    participant Prov as Mailbox Provider (Gmail/Outlook)

    Forwarder->>Work: Step 1-2: Connect Corporate Mailbox
    Work->>Prov: OAuth PKCE Authorization Flow
    Prov-->>Work: Authorized with Encrypted Tokens
    Customer->>Prov: Step 3-4: Email: "RFQ 4x40HC Rotterdam to Singapore"
    Prov->>Svc: Delta Sync Ingests Inbound Message
    Svc->>AI: Step 5-6: Classify & Extract Freight Attributes
    AI-->>Svc: Entities: Port codes, weights, volume, container type
    Forwarder->>Work: Step 7-8: Review AI Insights & Click "Create RFQ"
    Work->>CRM: RFQ #104 Created & Linked to Thread
    Svc->>CRM: Step 9: Domain-Match Customer & Lead Linked
    Forwarder->>Work: Step 10-11: Review AI Clarification Draft & Send
    Work->>Prov: Dispatched with Idempotency Key
    Customer->>Prov: Step 12: Customer Replies: "Weight increased to 26t"
    Prov->>Svc: Step 13-14: Sync Detects Weight Variance (22t -> 26t)
    Forwarder->>Work: Step 15: Review & Approve Parameter Change Modal
    Work->>CRM: RFQ #104 Updated with New Cargo Weight
    Forwarder->>Work: Step 16-17: Prepare & Approve Formal Quotation Draft
    Work->>Prov: Outbound Quote Sent with Commercial Attachment
    Forwarder->>CRM: Step 18: Verify CRM Timeline in Customer 360
    Forwarder->>Work: Step 19-20: Audit Operational Telemetry & Mailbox Privacy
```

### Detailed Execution & Verification Steps

| Step # | Action Description | Verification Method & Expected Outcome | Result |
| :---: | :--- | :--- | :---: |
| **1** | Connect Gmail Account | OAuth redirect initiated with state & PKCE challenge | **PASS** |
| **2** | Connect Microsoft 365 Account | Multi-tenant auth token acquired, encrypted with AES-256-GCM | **PASS** |
| **3** | Synchronize Incoming Emails | Delta sync cursor stored in `comm_sync_history` | **PASS** |
| **4** | Ingest Logistics Inquiry | Inbound email parsed into headers, HTML body, and sanitized attachments | **PASS** |
| **5** | AI Classification | Category identified as `RATE_INQUIRY` with confidence > 85% | **PASS** |
| **6** | Freight Entity Extraction | Origin (Rotterdam), Dest (Singapore), Equipment (40HC) extracted | **PASS** |
| **7** | Review AI Insights | Extracted entity badges rendered in intelligence drawer | **PASS** |
| **8** | Create RFQ with Human Approval | RFQ record generated in database; linked in `comm_rfq_associations` | **PASS** |
| **9** | Auto-Associate Customer & Lead | Sender domain matched to Customer record; deep-link chip rendered | **PASS** |
| **10** | Generate Clarification Draft | AI identifies missing customs clearance flag; drafts polite reply | **PASS** |
| **11** | Approve & Dispatch Clarification | Operator reviews draft and clicks Send; `comm_outbound_operations` logs key | **PASS** |
| **12** | Ingest Customer Reply | Second message in thread ingested and grouped under same `thread_id` | **PASS** |
| **13** | Synchronize Conversation Reply | Thread unread counter updated; chronological message stream preserved | **PASS** |
| **14** | Identify Shipment Variance | System flags cargo weight difference (22t -> 26t) in `comm_shipment_changes` | **PASS** |
| **15** | Approve Shipment Changes | Modal confirmation updates RFQ cargo specifications | **PASS** |
| **16** | Prepare Formal Quotation Draft | Quoting modal pulls rates from Commercial Rate Engine | **PASS** |
| **17** | Approve & Send Commercial Quote | Outbound email dispatched with formal PDF rate quote | **PASS** |
| **18** | Verify CRM & RFQ Timelines | Customer 360 timeline widget displays complete email history | **PASS** |
| **19** | Verify Audit Records | Webhook and outbound tables record timestamps, statuses, and sender IDs | **PASS** |
| **20** | Verify Mailbox Privacy | Non-owner operator cannot view messages marked `PRIVATE` | **PASS** |

---

## 3. Resilience & Negative Test Matrix

| Scenario | Injected Condition | Expected System Behavior | Result |
| :--- | :--- | :--- | :---: |
| **Non-Logistics Email** | Inbound newsletter or spam email ingested | Classified as `GENERAL` / non-logistics; excluded from freight RFQ queue | **PASS** |
| **Provider Throttling** | Mock provider returns HTTP 429 with `Retry-After: 5` | Sync engine sleeps for specified duration with exponential backoff | **PASS** |
| **Temporary Outage** | Upstream provider returns HTTP 503 Service Unavailable | Sync worker logs retry; resumes on next scheduled interval without data loss | **PASS** |
| **AI Provider Failure** | AI Gateway returns timeout or invalid JSON | System falls back to deterministic rule-based extractor without blocking sync | **PASS** |
| **Worker Process Restart** | Kill background worker task mid-sync | Sync state recovered from database checkpoint; resumes without duplicates | **PASS** |
| **Token Refresh Failure** | Refresh token invalidated at provider | Mailbox status marked `NEEDS_REAUTH`; operator alerted with reconnect banner | **PASS** |
| **Duplicate Webhooks** | Google/Microsoft delivers identical webhook notification twice | Idempotency key in `comm_webhook_events` discards duplicate delivery | **PASS** |
| **410 Gone Recovery** | Gmail history token invalidated | Sync engine flags `resync_needed`; triggers clean cursor reconciliation | **PASS** |

