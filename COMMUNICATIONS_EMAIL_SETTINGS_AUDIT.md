# COMMUNICATIONS_EMAIL_SETTINGS_AUDIT.md
## LogisticsHQ Email Settings & Configuration Architecture Audit (Task 11 — Phase 0)
**Date:** November 13, 2026  
**Auditor:** Antigravity AI  
**Scope:** Read-only audit of `/dashboard/settings/email-settings`, legacy mailboxes vs. Task 10 Communications accounts, database schemas, RBAC, and AI processing settings.

---

### 1. Executive Summary & Core Architectural Findings

1. **Frontend Reference Page**:
   - Location: `frontend/src/pages/dashboard/Settings/EmailSettingsPage.jsx` (`/dashboard/settings/email-settings`).
   - Renders 5 key sections: Summary Cards, Connected Mailboxes Table, AI Email Processing Toggles ("Process customer logistics inquiries", "Track entire email threads", "Smart filtering"), Connect Mailbox Modal, and Configure Mailbox Modal.
   - **Crucial Gap**: The AI toggles (`defaultChecked`) were previously static HTML inputs with no state, no API persistence, and zero runtime enforcement. The summary cards displayed hardcoded numbers and static statuses ("Active", "Enabled", "Operational", "Last checked: 2 mins ago").

2. **Source of Truth Conflict (Legacy Prototype vs. Task 10 Communications)**:
   - Early migration `025_org_email_settings.sql` created two tables:
     - `org_email_settings`: basic 3-boolean table (`process_logistics_inquiries`, `track_email_threads`, `smart_filtering`).
     - `org_connected_mailboxes`: legacy prototype table seeded with dummy records (`sales@abcfreight.com`, etc.) without real OAuth tokens, PKCE, or sync cursors.
   - Task 10 implemented the enterprise Communications subsystem (`comm_accounts`, `comm_folders`, `comm_threads`, `comm_messages`, `comm_ai_insights`, `comm_sync_telemetry`), with AES-256-GCM token encryption, Google Workspace / Gmail REST adapter, Microsoft Graph v1.0 adapter, delta synchronization, and `AITriageService`.
   - **Mandatory Decision**: `comm_accounts` must be the single source of truth for mailbox management. The legacy `org_connected_mailboxes` endpoints (`/api/v1/organizations/mailboxes`) must either bridge to `comm_accounts` or `EmailSettingsPage` must consume the unified communications settings service, ensuring zero duplicate tables or conflicting mailbox realities.

3. **Required Migration (143)**:
   - `org_email_settings` needs expansion beyond the initial 3 booleans to persist:
     - RFQ detection enablement (`rfq_detection_enabled`)
     - Granular extraction toggles (`extract_routes`, `extract_equipment`, `extract_weights`, `extract_volumes`, `extract_incoterms`, `extract_ready_dates`, `extract_attachments`)
     - RFQ review & confidence threshold (`confidence_threshold` e.g. 0.80, `require_manual_review`, `flag_missing_fields`, `flag_ambiguous_fields`)
     - Automation safety policies (`require_rfq_approval` = true [non-negotiable], `require_reply_approval` = true [non-negotiable], `clarification_drafts_enabled`, `failure_notifications_enabled`)

---

### 2. Comprehensive Settings Inventory

| Setting Name | Existing UI Control | Backend API | Database Persistence | Actual Runtime Effect | Audit Finding & Gap |
| :--- | :--- | :--- | :--- | :--- | :--- |
| **Connected Mailboxes Listing** | Table in `EmailSettingsPage.jsx` | `GET /api/v1/organizations/mailboxes` | Reads legacy `org_connected_mailboxes` | None on Task 10 sync engine | **Broken disconnect**: Does not show Task 10 `comm_accounts` (Gmail/Outlook). Must be unified to `comm_accounts`. |
| **Mailbox Access Level** | Dropdown in Configure modal | `PUT /api/v1/organizations/mailboxes/{id}` | `mailbox_type` in legacy table | None | Must map to `access_level` (`PRIVATE`, `SHARED_TEAM`, `ORGANIZATION`) and enforce strict RBAC. |
| **Mailbox Status** | Status badge & dot | Static strings (`Connected`, etc.) | Stored in legacy table | None | Shows "Up to date" even if never synced. Must display real sync state (`CONNECTED`, `SYNCING`, `ERROR`, `DISCONNECTED`) and timestamp. |
| **Manual Mailbox Sync** | "Sync Now" in row dropdown | `POST /api/v1/organizations/mailboxes/{id}/sync` | None | Stubs success toast | Must trigger real `syncTrigger.TriggerSync(accountID, orgID, false)` on Task 10 delta synchronizer. |
| **Mailbox Disconnect** | "Disconnect" / "Remove" | `POST .../disconnect`, `DELETE .../{id}` | Updates legacy table | None | Must securely revoke tokens in `comm_accounts` without deleting historical business records or RFQs. |
| **Process Customer Logistics Inquiries** | Toggle switch in AI Email Processing | None | None (was `defaultChecked`) | None | **Completely unpersisted**. Must persist in `org_email_settings` and gate `aiTriage.ProcessMessage`. |
| **Track Entire Email Threads** | Toggle switch in AI Email Processing | None | None (was `defaultChecked`) | None | **Completely unpersisted**. Must persist in `org_email_settings` and control thread rollup correlation. |
| **Smart Filtering** | Toggle switch in AI Email Processing | None | None (was `defaultChecked`) | None | **Completely unpersisted**. Must persist in `org_email_settings` and enforce exclusion of non-logistics emails (`EXCLUDED`). |
| **RFQ Detection** | Missing in existing UI | None | None | None | **Missing control**. Must be added to allow toggling RFQ intent extraction. |
| **Granular Freight Extraction Toggles** | Missing in existing UI | None | None | None | **Missing control**. Must provide toggles for route, equipment, weight, volume, incoterms, ready date, attachments. |
| **Confidence Threshold** | Missing in existing UI | None | None | None | **Missing control**. Must provide validated numeric slider/input (0.50 – 0.99) and enforce in AI triage. |
| **Missing / Ambiguous Field Flags** | Missing in existing UI | None | None | None | **Missing control**. Must allow configuring review requirements for missing critical RFQ entities. |
| **Approval Policies (Human-in-the-Loop)** | Missing in existing UI | None | None | Enforced hardcoded in code | **Missing UI confirmation**. Must expose safety rule cards confirming mandatory human approval. |
| **AI Processing Activity Metrics** | 4 static cards at top | None | None | None | **Static dummy data**. Must execute real database queries across `comm_messages` and `comm_ai_insights`. |

---

### 3. Detailed Architecture Analysis

#### 3.1 Settings Scope & Classification
- **Organization-Wide Settings**:
  - AI Email Processing toggles (Process Logistics Inquiries, Track Threads, Smart Filtering, RFQ Detection).
  - RFQ Extraction configurations (Confidence threshold, extraction feature flags).
  - Approval policies and failure alert notifications.
  - Require `SETTINGS:WRITE` or `ADMIN` role to modify.
- **Mailbox-Specific Settings**:
  - Mailbox display name, primary designation (`is_primary`), processing enabled/paused per mailbox (`processing_enabled`).
  - Mailbox access level (`PRIVATE` vs `SHARED_TEAM` vs `ORGANIZATION`) and `allowed_roles`.
  - Owned by mailbox creator; editable by mailbox owner or organization Super Admin.
  - Super Admin cannot view private emails, but can manage orphaned mailboxes.

#### 3.2 Bridging Legacy Mailboxes to Task 10 Architecture
To eliminate duplicate sources of truth without breaking existing endpoints:
1. `backend/internal/organization/service.go` and `repository.go` will be updated to query `comm_accounts` for mailbox operations, seamlessly mapping domain models.
2. Direct endpoints under `/api/v1/communications/settings` will be added to the Communications router to handle:
   - `GET /api/v1/communications/settings`: Fetch effective organization email settings & AI processing policies.
   - `PUT /api/v1/communications/settings`: Update organization email settings with validation and audit logging.
   - `GET /api/v1/communications/settings/activity`: Query real live aggregation metrics from `comm_messages` and `comm_ai_insights`.
   - `PUT /api/v1/communications/settings/mailboxes/{id}`: Update mailbox-specific settings (display name, access level, processing enabled).

#### 3.3 Database Migration 143
Create `backend/internal/database/migrations/143_communications_email_settings.sql`:
- Extends `org_email_settings` with:
  - `rfq_detection_enabled BOOLEAN DEFAULT TRUE`
  - `extract_routes BOOLEAN DEFAULT TRUE`
  - `extract_equipment BOOLEAN DEFAULT TRUE`
  - `extract_weights BOOLEAN DEFAULT TRUE`
  - `extract_volumes BOOLEAN DEFAULT TRUE`
  - `extract_incoterms BOOLEAN DEFAULT TRUE`
  - `extract_ready_dates BOOLEAN DEFAULT TRUE`
  - `extract_attachments BOOLEAN DEFAULT TRUE`
  - `confidence_threshold DECIMAL(3,2) DEFAULT 0.80`
  - `require_manual_review BOOLEAN DEFAULT TRUE`
  - `flag_missing_fields BOOLEAN DEFAULT TRUE`
  - `flag_ambiguous_fields BOOLEAN DEFAULT TRUE`
  - `clarification_drafts_enabled BOOLEAN DEFAULT TRUE`
  - `failure_notifications_enabled BOOLEAN DEFAULT TRUE`
- Also adds `processing_enabled BOOLEAN DEFAULT TRUE` to `comm_accounts` if not already present.

---

### 4. Risk Mitigation & Non-Negotiable Rules

1. **Zero Auto-Commit**: Settings can never disable human review for RFQ creation (`require_rfq_approval` remains fixed at `true`).
2. **Zero Auto-Send**: Clarification drafts can be enabled/disabled, but automated dispatch without operator confirmation remains strictly forbidden.
3. **Multi-Tenant Protection**: Every query for settings, mailboxes, and activity metrics enforces `WHERE org_id = ?`.
4. **Outlook & Gmail Parity**: Reconnection and manual synchronization actions support both Gmail and Microsoft Graph v1.0.

