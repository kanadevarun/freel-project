# LOGISTICSHQ — TASK 1.1: EMAIL ARCHITECTURE CORRECTIONS & IMPLEMENTATION READINESS REVIEW

**Document Version:** 1.0.0  
**Date:** November 9, 2026  
**Status:** COMPLETE ARCHITECTURAL CORRECTION & READINESS REVIEW  
**Scope:** Strictly Read-Only Audit Verification & Technical Readiness Review  
**Target Platform:** LogisticsHQ Enterprise Communications Workspace  

---

## 1. Executive Summary

This readiness review constitutes a rigorous, secondary verification of the initial Task 1 audit against the active LogisticsHQ repository. The objective is to eliminate incorrect assumptions, identify critical database and architectural collisions, validate Microsoft Graph v1.0 protocol realities, and establish an uncompromised blueprint for implementation.

### Key Corrections & Breakthrough Findings:
1. **Critical Table Collision Resolved (`email_messages`):**
   - The initial Task 1 blueprint proposed creating `email_messages`.
   - **Correction:** Migration `126_email_delivery_tracking.sql` **already created** `email_messages` for the AWS SES system notification and delivery tracking subsystem (`ses_provider.go`, `ses_webhook.go`, `sportal/repository.go`). Creating a second `email_messages` table would cause an immediate table collision or silent failure.
   - **Resolution:** The new communications workspace tables will be cleanly namespaced using the **`comm_`** prefix (`comm_accounts`, `comm_folders`, `comm_threads`, `comm_messages`, `comm_attachments`, `comm_subscriptions`, `comm_lead_associations`, `comm_customer_associations`), completely isolating user-facing interactive mail from transactional SES system alerts.
2. **Database Engine & Migration Sequence Corrected:**
   - The initial audit erroneously referenced PostgreSQL types (`BIGSERIAL`, `JSONB`, `TIMESTAMPTZ`).
   - **Correction:** The actual LogisticsHQ backend engine is **MySQL 8.0 GA / MariaDB / AWS RDS for MySQL** (`github.com/go-sql-driver/mysql v1.8.1`). All tables must adhere to canonical MySQL 8 syntax (`BIGINT AUTO_INCREMENT PRIMARY KEY`, `JSON`, `DATETIME`/`TIMESTAMP`, `MEDIUMTEXT`, `ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci`).
   - **Migration Numbering:** Migration `127_sportal_platform_settings.sql` already exists, and migrations extend up to `137_carrier_one_contract_rates.sql`. The new migration must be **`138_communications_email_workspace.sql`**.
3. **Microsoft Graph Protocol Realities Hardened:**
   - **Immutable Message IDs:** In Exchange Online, default message IDs change when messages are moved between folders. The adapter must send the `Prefer: IdType="ImmutableId"` HTTP header on all Graph requests to ensure stable IDs.
   - **Token Revocation Reality:** Microsoft Entra ID does **not** support RFC 7009 token revocation for delegated user tokens. Account disconnection must securely purge local encrypted credentials and cancel Graph webhooks (`DELETE /v1.0/subscriptions/{id}`) rather than attempting a nonexistent RFC 7009 revocation endpoint.
   - **Draft & Attachment Sequence:** Attachments cannot be uploaded without a parent message. In Graph, the workflow requires creating a draft message (`POST /me/messages`), uploading attachments (`createUploadSession` for files >3MB), and then sending (`POST /me/messages/{id}/send`).
4. **Mailbox Authorization Model Formalized:**
   - Defined strict authorization policies for `PRIVATE`, `SHARED_TEAM`, and `ORGANIZATION` mailboxes. Administrator access to private employee mailboxes is restricted to protect confidentiality and GDPR/data privacy.
5. **UI-First Implementation Sequence Approved:**
   - Validated that introducing the navigation group (`COMMUNICATIONS`), routes, page shells, and Connected Accounts UI in Task 3 enables rapid end-to-end OAuth validation before backend synchronization complexity is tackled.

---

## 2. Verified Repository Findings vs. Original Audit

Every significant claim from the previous audit was cross-referenced with the actual codebase:

| Claim / Component | Audit Reference | Codebase Verification | Status | Verified Details & File References |
| :--- | :--- | :--- | :---: | :--- |
| **Database Engine** | Task 1, Sec 12, 19 | `backend/internal/database/db.go:15` | **INCORRECT** | Uses `sqlx.Connect("mysql", dbURL)` and `go-sql-driver/mysql v1.8.1`. NOT PostgreSQL. |
| **Migration Sequence** | Task 1, Sec 12 | `backend/internal/database/migrations/` | **INCORRECT** | `127_sportal_platform_settings.sql` exists. Current head is `137_carrier_one_contract_rates.sql`. Next is **`138`**. |
| **`email_messages` Table** | Task 1, Sec 12 | `126_email_delivery_tracking.sql:7` | **INCORRECT (COLLISION)** | `email_messages` is already in use by AWS SES notification tracking. Must use `comm_messages`. |
| **Gmail Implementation** | Task 1, Sec 2 | `internal/organization/provider.go:63` | **VERIFIED** | `GmailProvider` implements polling sync and send via Google Gmail REST API. |
| **MicrosoftProvider Stub** | Task 1, Sec 2 | `internal/organization/provider.go:448` | **VERIFIED** | `type MicrosoftProvider struct{}` returns `nil`. Zero Graph API calls, no outbound send. |
| **IMAPProvider Stub** | Task 1, Sec 2 | `internal/organization/provider.go:455` | **VERIFIED** | `type IMAPProvider struct{}` returns `nil`. Completely unimplemented. |
| **Overloaded `lead_interactions`**| Task 1, Sec 6 | `013c`, `035`, `036`, `037`, `038` | **VERIFIED** | Stores `raw_email_id`, `thread_id`, `rfc_message_id`, `in_reply_to`, `mailbox_id`, etc. |
| **No Email Attachments** | Task 1, Sec 2 | `organization/provider.go:350-440`| **VERIFIED** | MIME parsing extracts only `text/plain` and `text/html`. File attachments are ignored. |
| **Front-Door Ingestion Filter** | Task 1, Sec 4 | `internal/leads/bl.go:819-832` | **VERIFIED** | Non-logistics emails are classified by AI and dropped (`status = 'IGNORED'`). |
| **Auto-Lead Generation** | Task 1, Sec 4 | `internal/leads/bl.go:925-941` | **VERIFIED** | Unmatched emails automatically call `CreateLead` with `Inbound Lead (<email>)`. |
| **3,500-line Lead Drawer** | Task 1, Sec 7 | `frontend/.../LeadDetailPanel.jsx` | **VERIFIED** | Lines 46-147, 408-452, 2940-3135 embed email thread viewer, composer, and draft hooks. |
| **AWS SES Independence** | Task 1, Sec 2 | `internal/integrations/ses_provider.go` | **VERIFIED** | Used solely for notification dispatch tracking and webhooks. Distinct from interactive mail. |
| **RFC 7009 Token Revocation** | Task 1, Sec 10 | Microsoft Graph OAuth Spec | **INCORRECT** | Microsoft Entra does NOT support RFC 7009 revocation for delegated tokens. |
| **Graph Message ID Stability** | Task 1, Sec 13 | Microsoft Graph API Docs | **INCORRECT (OMISSION)** | Default IDs change when messages are moved. Requires `Prefer: IdType="ImmutableId"`. |
| **User-Scoped Mailbox Ownership** | Task 1, Sec 10 | Architectural Proposal | **PROPOSED** | Solves lack of `user_id` in `org_connected_mailboxes`. |
| **Lightweight CRM Join Tables** | Task 1, Sec 18 | Architectural Proposal | **PROPOSED** | Cleanly decouples email storage from CRM leads and customers. |

---

## 3. Database Engine & Schema Verification

### 3.1. Engine & Migration Architecture
- **Engine:** MySQL 8.0 GA / MariaDB 10.5+ / AWS RDS for MySQL.
- **Driver:** `github.com/go-sql-driver/mysql` v1.8.1 via `github.com/jmoiron/sqlx`.
- **Migration Runner:** `backend/internal/database/migrations/runner.go`
  - Embeds all `*.sql` files via `//go:embed *.sql`.
  - Sorts lexicographically by filename.
  - Tracks executed migrations in `schema_migrations (version VARCHAR(255) PRIMARY KEY, applied_at TIMESTAMP)`.
  - Normalizes statements using regex (`NormalizeForMySQL8`), but modern migrations must directly write native MySQL 8 syntax.
- **Migration Head:**
  - `136_carrier_commercial_schedules.sql`
  - `137_carrier_one_contract_rates.sql`
  - **Target Migration Number:** **`138_communications_email_workspace.sql`**.

### 3.2. Critical Conflict Analysis: The SES Collision
Migration `126_email_delivery_tracking.sql` created:
```sql
CREATE TABLE IF NOT EXISTS email_messages (
    id BIGINT AUTO_INCREMENT PRIMARY KEY,
    org_id BIGINT NOT NULL,
    provider VARCHAR(50) NOT NULL DEFAULT 'AWS_SES',
    message_id VARCHAR(150) NULL,
    to_email VARCHAR(255) NOT NULL,
    from_email VARCHAR(255) NOT NULL,
    subject VARCHAR(255) NOT NULL,
    body_preview VARCHAR(255) NOT NULL,
    status VARCHAR(50) NOT NULL DEFAULT 'QUEUED',
    ...
    idempotency_key VARCHAR(128) NOT NULL,
    correlation_id VARCHAR(100) NOT NULL,
    created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    updated_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
    ...
);
```
This table is actively queried by `backend/internal/integrations/ses_provider.go` (lines 353–370) and `ses_webhook.go` (lines 150–270). Attempting to reuse or alter `email_messages` for interactive email threads, folders, and MIME bodies would cause disastrous schema conflicts.

### 3.3. Corrected Canonical Schema: Migration 138 Design
All interactive communications tables are prefixed with **`comm_`**:

```sql
-- ==============================================================================
-- 138_communications_email_workspace.sql
-- Canonical Schema for LogisticsHQ Standalone Email & Communications Workspace
-- Target Engine: MySQL 8.0 GA / MariaDB / AWS RDS MySQL
-- ==============================================================================

-- 1. Connected Email Accounts (User-Scoped & Shared)
CREATE TABLE IF NOT EXISTS comm_accounts (
    id BIGINT AUTO_INCREMENT PRIMARY KEY,
    org_id BIGINT NOT NULL,
    user_id BIGINT NOT NULL,
    provider VARCHAR(50) NOT NULL DEFAULT 'OUTLOOK', -- 'OUTLOOK', 'GMAIL'
    email_address VARCHAR(255) NOT NULL,
    display_name VARCHAR(255) NOT NULL DEFAULT '',
    access_level VARCHAR(50) NOT NULL DEFAULT 'PRIVATE', -- 'PRIVATE', 'SHARED_TEAM', 'ORGANIZATION'
    allowed_roles JSON NULL, -- e.g. ["OPERATIONS", "PRICING"] when access_level = 'SHARED_TEAM'
    status VARCHAR(50) NOT NULL DEFAULT 'CONNECTED', -- 'CONNECTED', 'SYNCING', 'ERROR', 'DISCONNECTED'
    is_primary BOOLEAN NOT NULL DEFAULT FALSE,
    access_token_encrypted TEXT NULL,
    refresh_token_encrypted TEXT NULL,
    token_expires_at DATETIME NULL,
    oauth_scopes TEXT NULL,
    provider_account_id VARCHAR(255) NOT NULL DEFAULT '',
    last_synced_at DATETIME NULL,
    last_sync_error TEXT NULL,
    created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    updated_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
    UNIQUE KEY uq_comm_account_org_email (org_id, email_address),
    INDEX idx_comm_account_user (org_id, user_id),
    INDEX idx_comm_account_status (org_id, status)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- 2. Mailbox Folders
CREATE TABLE IF NOT EXISTS comm_folders (
    id BIGINT AUTO_INCREMENT PRIMARY KEY,
    account_id BIGINT NOT NULL,
    org_id BIGINT NOT NULL,
    provider_folder_id VARCHAR(255) NOT NULL,
    display_name VARCHAR(255) NOT NULL,
    folder_type VARCHAR(50) NOT NULL DEFAULT 'CUSTOM', -- 'INBOX', 'SENT', 'DRAFTS', 'ARCHIVE', 'TRASH', 'CUSTOM'
    parent_folder_id BIGINT NULL,
    total_item_count INT NOT NULL DEFAULT 0,
    unread_item_count INT NOT NULL DEFAULT 0,
    sync_cursor TEXT NULL, -- OData DeltaLink for Microsoft Graph
    last_synced_at DATETIME NULL,
    created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    updated_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
    UNIQUE KEY uq_comm_folder_provider (account_id, provider_folder_id),
    INDEX idx_comm_folder_account_type (account_id, folder_type),
    CONSTRAINT fk_comm_folder_account FOREIGN KEY (account_id) REFERENCES comm_accounts(id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- 3. Consolidated Conversation Threads
CREATE TABLE IF NOT EXISTS comm_threads (
    id BIGINT AUTO_INCREMENT PRIMARY KEY,
    account_id BIGINT NOT NULL,
    org_id BIGINT NOT NULL,
    provider_thread_id VARCHAR(255) NOT NULL, -- Microsoft Graph conversationId
    subject VARCHAR(500) NOT NULL DEFAULT '',
    snippet VARCHAR(500) NOT NULL DEFAULT '',
    first_message_at DATETIME NOT NULL,
    last_message_at DATETIME NOT NULL,
    message_count INT NOT NULL DEFAULT 1,
    unread_count INT NOT NULL DEFAULT 0,
    has_attachments BOOLEAN NOT NULL DEFAULT FALSE,
    is_archived BOOLEAN NOT NULL DEFAULT FALSE,
    is_starred BOOLEAN NOT NULL DEFAULT FALSE,
    created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    updated_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
    UNIQUE KEY uq_comm_thread_provider (account_id, provider_thread_id),
    INDEX idx_comm_thread_last_msg (account_id, last_message_at DESC),
    INDEX idx_comm_thread_org (org_id, last_message_at DESC),
    CONSTRAINT fk_comm_thread_account FOREIGN KEY (account_id) REFERENCES comm_accounts(id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- 4. Interactive Email Messages
CREATE TABLE IF NOT EXISTS comm_messages (
    id BIGINT AUTO_INCREMENT PRIMARY KEY,
    account_id BIGINT NOT NULL,
    thread_id BIGINT NOT NULL,
    folder_id BIGINT NULL,
    org_id BIGINT NOT NULL,
    provider_message_id VARCHAR(255) NOT NULL, -- Microsoft Graph ImmutableId
    internet_message_id VARCHAR(255) NULL,     -- Standard RFC 822 Message-ID
    conversation_index VARCHAR(255) NULL,      -- Graph conversationIndex
    sender_name VARCHAR(255) NOT NULL DEFAULT '',
    sender_email VARCHAR(255) NOT NULL,
    recipients JSON NOT NULL,                  -- [{"name": "...", "email": "..."}]
    cc_recipients JSON NULL,
    bcc_recipients JSON NULL,
    subject VARCHAR(500) NOT NULL DEFAULT '',
    body_snippet VARCHAR(500) NOT NULL DEFAULT '',
    body_text MEDIUMTEXT NULL,
    body_html MEDIUMTEXT NULL,
    has_attachments BOOLEAN NOT NULL DEFAULT FALSE,
    is_read BOOLEAN NOT NULL DEFAULT FALSE,
    is_draft BOOLEAN NOT NULL DEFAULT FALSE,
    sent_at DATETIME NULL,
    received_at DATETIME NOT NULL,
    in_reply_to VARCHAR(255) NULL,
    references_header TEXT NULL,
    created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    UNIQUE KEY uq_comm_msg_provider (account_id, provider_message_id),
    INDEX idx_comm_msg_thread (thread_id, received_at ASC),
    INDEX idx_comm_msg_folder (folder_id, received_at DESC),
    INDEX idx_comm_msg_rfc (internet_message_id),
    INDEX idx_comm_msg_sender (org_id, sender_email),
    CONSTRAINT fk_comm_msg_thread FOREIGN KEY (thread_id) REFERENCES comm_threads(id) ON DELETE CASCADE,
    CONSTRAINT fk_comm_msg_account FOREIGN KEY (account_id) REFERENCES comm_accounts(id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- 5. Email Attachments
CREATE TABLE IF NOT EXISTS comm_attachments (
    id BIGINT AUTO_INCREMENT PRIMARY KEY,
    message_id BIGINT NOT NULL,
    org_id BIGINT NOT NULL,
    provider_attachment_id VARCHAR(255) NOT NULL,
    file_name VARCHAR(255) NOT NULL,
    content_type VARCHAR(150) NOT NULL DEFAULT 'application/octet-stream',
    size_bytes BIGINT NOT NULL DEFAULT 0,
    is_inline BOOLEAN NOT NULL DEFAULT FALSE,
    content_id VARCHAR(255) NULL,
    storage_path VARCHAR(500) NOT NULL, -- Local encrypted path or S3 key
    created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    INDEX idx_comm_att_message (message_id),
    CONSTRAINT fk_comm_att_message FOREIGN KEY (message_id) REFERENCES comm_messages(id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- 6. Graph Webhook Change Subscriptions
CREATE TABLE IF NOT EXISTS comm_subscriptions (
    id BIGINT AUTO_INCREMENT PRIMARY KEY,
    account_id BIGINT NOT NULL,
    org_id BIGINT NOT NULL,
    provider_subscription_id VARCHAR(255) NOT NULL,
    resource_path VARCHAR(255) NOT NULL, -- e.g. "me/mailFolders('inbox')/messages"
    change_type VARCHAR(100) NOT NULL DEFAULT 'created,updated',
    notification_url VARCHAR(500) NOT NULL,
    client_state_encrypted TEXT NOT NULL,
    expires_at DATETIME NOT NULL,
    created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    renewed_at DATETIME NULL,
    UNIQUE KEY uq_comm_sub_provider (provider_subscription_id),
    INDEX idx_comm_sub_expires (expires_at),
    CONSTRAINT fk_comm_sub_account FOREIGN KEY (account_id) REFERENCES comm_accounts(id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- 7. CRM Lead Associations Bridge
CREATE TABLE IF NOT EXISTS comm_lead_associations (
    id BIGINT AUTO_INCREMENT PRIMARY KEY,
    org_id BIGINT NOT NULL,
    thread_id BIGINT NOT NULL,
    message_id BIGINT NULL,
    lead_id BIGINT NOT NULL,
    associated_by_user_id BIGINT NOT NULL,
    association_type VARCHAR(50) NOT NULL DEFAULT 'MANUAL_LINK', -- 'AUTOMATIC_MATCH', 'MANUAL_LINK', 'AI_CLASSIFIED'
    created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    UNIQUE KEY uq_comm_lead_thread (thread_id, lead_id),
    INDEX idx_comm_lead_assoc (org_id, lead_id),
    CONSTRAINT fk_comm_lead_thread FOREIGN KEY (thread_id) REFERENCES comm_threads(id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- 8. CRM Customer Associations Bridge
CREATE TABLE IF NOT EXISTS comm_customer_associations (
    id BIGINT AUTO_INCREMENT PRIMARY KEY,
    org_id BIGINT NOT NULL,
    thread_id BIGINT NOT NULL,
    message_id BIGINT NULL,
    customer_id BIGINT NOT NULL,
    associated_by_user_id BIGINT NOT NULL,
    association_type VARCHAR(50) NOT NULL DEFAULT 'MANUAL_LINK',
    created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    UNIQUE KEY uq_comm_cust_thread (thread_id, customer_id),
    INDEX idx_comm_cust_assoc (org_id, customer_id),
    CONSTRAINT fk_comm_cust_thread FOREIGN KEY (thread_id) REFERENCES comm_threads(id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
```

---

## 4. Mailbox Ownership and Authorization Model

### 4.1. Access Level Definitions:
1. **`PRIVATE` (Personal Mailbox):**
   - Belongs to a single employee (`user_id`).
   - Personal emails, private correspondence, and direct vendor emails.
2. **`SHARED_TEAM` (Departmental Mailbox):**
   - E.g., `pricing@company.com`, `ops@company.com`, `documentation@company.com`.
   - Access restricted to users with assigned roles matching `allowed_roles` (JSON list).
3. **`ORGANIZATION` (Company-wide Shared Mailbox):**
   - E.g., `info@freel-logistics.com`, `inquiries@company.com`.
   - Accessible to all active members of the tenant organization.

### 4.2. Concrete Authorization Matrix:

| Action / Operation | PRIVATE Mailbox | SHARED_TEAM Mailbox | ORGANIZATION Mailbox |
| :--- | :--- | :--- | :--- |
| **Connect Mailbox** | Any authenticated user (`userCtx.UserID`) | `SUPER_ADMIN` only | `SUPER_ADMIN` only |
| **View Folders & Threads** | Owner user only (`userCtx.UserID == account.user_id`) | Users with role in `account.allowed_roles` | All active org members |
| **Read Message Body & Attachments** | Owner user only | Users with role in `account.allowed_roles` | All active org members |
| **Compose & Send Emails** | Owner user only | Users with role in `account.allowed_roles` | All active org members |
| **Disconnect Mailbox** | Owner user OR `SUPER_ADMIN` | `SUPER_ADMIN` only | `SUPER_ADMIN` only |
| **Can Administrator Read Message Content?** | **NO** (Blocked for privacy compliance) | **YES** | **YES** |
| **Can Administrator Re-sync or Disconnect?** | **YES** (Administrative maintenance) | **YES** | **YES** |
| **View in CRM Context (Linked Thread)** | All users with read access to that Lead/Customer | All users with read access to that Lead/Customer | All users with read access to that Lead/Customer |

### 4.3. Enforcement Mechanism in Backend:
A dedicated domain authorization method executes in the service layer before any mailbox action:
```go
func (s *Service) AuthorizeMailboxAccess(ctx context.Context, accountID int64, action ActionType) (*domain.CommAccount, error) {
    userCtx, ok := middleware.GetUserContext(ctx)
    if !ok || userCtx.OrgID <= 0 {
        return nil, domain.ErrUnauthorized
    }

    account, err := s.repo.GetAccountByID(ctx, userCtx.OrgID, accountID)
    if err != nil {
        return nil, domain.ErrAccountNotFound
    }

    // Tenant Isolation Guard
    if account.OrgID != userCtx.OrgID {
        return nil, domain.ErrAccountNotFound // Return 404 to avoid leaking existence across tenants
    }

    // Role-based Access Evaluation
    switch account.AccessLevel {
    case domain.AccessPrivate:
        if action == ActionDisconnect && userCtx.Role == rbac.RoleSuperAdmin {
            return account, nil // Admin can disconnect an orphaned private mailbox
        }
        if account.UserID != userCtx.UserID {
            return nil, domain.ErrForbiddenPrivateMailbox
        }
    case domain.AccessSharedTeam:
        if userCtx.Role == rbac.RoleSuperAdmin {
            return account, nil
        }
        if !account.HasRole(userCtx.Role) {
            return nil, domain.ErrForbiddenTeamMailbox
        }
    case domain.AccessOrganization:
        return account, nil
    }

    return account, nil
}
```

---

## 5. Microsoft Outlook & OAuth Architecture

### 5.1. OAuth 2.0 Authorization Code Flow with PKCE
LogisticsHQ connects mailboxes through standard OAuth2 Authorization Code flow augmented with **PKCE** (Proof Key for Code Exchange, RFC 7636):
1. **Authorization Request:**
   - URL: `https://login.microsoftonline.com/common/oauth2/v2.0/authorize`
   - Parameters:
     - `client_id`: Environment variable `MICROSOFT_CLIENT_ID`.
     - `response_type`: `code`.
     - `redirect_uri`: `http://localhost:8080/api/v1/communications/oauth/microsoft/callback`.
     - `response_mode`: `query`.
     - `scope`: `openid profile email offline_access User.Read Mail.ReadWrite Mail.Send`.
     - `state`: HMAC-SHA256 signed token containing `orgID:userID:timestamp:nonce:signature`.
     - `code_challenge`: SHA-256 hash of random 128-byte `code_verifier`.
     - `code_challenge_method`: `S256`.
     - `prompt`: `select_account` (allows users with multiple Microsoft accounts to pick).
2. **Token Exchange:**
   - `POST https://login.microsoftonline.com/common/oauth2/v2.0/token`
   - Transmits `code`, `client_id`, `client_secret`, `redirect_uri`, `grant_type=authorization_code`, and `code_verifier`.
   - Returns: `access_token`, `refresh_token`, `expires_in`, `scope`, `id_token`.

### 5.2. Personal vs. Work/School Account Realities:

| Dimension | Personal Microsoft Accounts (`@outlook.com`, `@hotmail.com`) | Work/School Accounts (Microsoft 365 Exchange Online) |
| :--- | :--- | :--- |
| **Entra ID Authority** | `https://login.microsoftonline.com/common` | `https://login.microsoftonline.com/common` or `/organizations` |
| **Entra Registration Setting**| `Multitenant and personal Microsoft accounts` | `Accounts in any organizational directory (Multitenant)` |
| **Admin Consent** | Not required (user gives personal consent) | May be blocked if tenant admin restricts third-party apps |
| **Conditional Access** | N/A | Tenant policies (MFA, IP fencing, Intune) apply automatically |
| **Shared Mailboxes** | Not supported | Fully supported via Exchange shared mailboxes |
| **Throttling Thresholds** | Stricter (lower requests per minute) | Higher enterprise capacity limits |

**Entra App Recommendation:** Register the Entra App as **`Accounts in any organizational directory (Any Microsoft Entra ID tenant - Multitenant) and personal Microsoft accounts`** with authority `/common`. This guarantees zero barrier for both enterprise freight forwarders and independent logistics contractors.

### 5.3. Token Revocation Reality in Microsoft Entra:
- **Critical Finding:** Microsoft Entra ID does **NOT** implement an RFC 7009 token revocation endpoint for delegated user tokens.
- Calling `POST /oauth2/v2.0/revoke` returns HTTP 400/404.
- **Corrected Disconnect Procedure:**
  1. Delete all active Microsoft Graph webhook subscriptions for the account (`DELETE /v1.0/subscriptions/{id}`).
  2. Overwrite and purge encrypted access and refresh tokens in `comm_accounts` (`access_token_encrypted = NULL, refresh_token_encrypted = NULL`).
  3. Mark `status = 'DISCONNECTED'`.
  4. Display user prompt advising that they can revoke app permissions in their Microsoft account portal (`https://myapps.microsoft.com` or `https://account.live.com/consent/Manage`).

---

## 6. Microsoft Graph Implementation Readiness

### 6.1. Immutable Message IDs (`Prefer: IdType="ImmutableId"`)
- **Problem:** By default in Microsoft Graph, a message ID is tied to the folder store. If an email is moved from `Inbox` to `Archive` or `Trash`, or if the mailbox is reorganized, the message ID **changes**.
- **Solution:** Every request made to Microsoft Graph by LogisticsHQ must include:
  ```http
  Prefer: IdType="ImmutableId"
  ```
- **Impact:** Microsoft Graph returns an Immutable ID that never changes across folder moves, preventing duplicate messages, broken foreign keys, and dangling CRM associations.

### 6.2. Two-Step Draft and Attachment Lifecycle
Microsoft Graph cannot attach files to non-existent messages:
```mermaid
sequenceDiagram
    autonumber
    actor User as User in Email Workspace
    participant FE as Frontend Composer
    participant BE as LogisticsHQ Backend
    participant Graph as Microsoft Graph v1.0

    User->>FE: Types email & attaches file (>3MB)
    FE->>BE: POST /api/v1/communications/drafts
    BE->>Graph: POST /v1.0/me/messages (Create Draft Message)
    Graph-->>BE: 201 Created (Draft Message ID: AAMkAD...)
    BE-->>FE: Draft Created (id: AAMkAD...)
    
    Note over FE,Graph: Upload Large Attachment Session
    FE->>BE: POST /communications/drafts/{id}/attachments (Upload file)
    BE->>Graph: POST /v1.0/me/messages/{id}/attachments/createUploadSession
    Graph-->>BE: Upload URL & Chunk parameters
    BE->>Graph: PUT Chunk 1, Chunk 2... (multiples of 320 KiB)
    Graph-->>BE: 201 Created (Attachment ID)
    
    User->>FE: Clicks "Send"
    FE->>BE: POST /api/v1/communications/drafts/{id}/send
    BE->>Graph: POST /v1.0/me/messages/{id}/send
    Graph-->>BE: 202 Accepted (Message dispatched)
```

### 6.3. Throttling and Resilience (HTTP 429 & Retry-After)
- The Microsoft Graph adapter must inspect response headers for `Retry-After`.
- If `HTTP 429 Too Many Requests` or `HTTP 503 Service Unavailable` occurs:
  1. Read `Retry-After` header (seconds).
  2. If present, sleep for `Retry-After` seconds + jitter (100–500ms).
  3. If missing, use exponential backoff: $2^n \times 1000\text{ ms} + \text{jitter}$.
  4. Retry up to 3 times before returning a structured error.

### 6.4. Delta Token Expiration (`410 Gone / resyncRequired`)
- When querying incremental changes:
  `GET /v1.0/me/mailFolders/{id}/messages/delta?$deltatoken={cursor}`
- If the token expires (typically after 30 days or substantial mailbox modifications), Graph returns:
  `HTTP 410 Gone` with code `resyncRequired`.
- **Handling:** Catch `410 Gone`, clear `comm_folders.sync_cursor = NULL`, and execute a full delta baseline fetch without a cursor.

---

## 7. Webhook & Background Synchronization Architecture

### 7.1. Webhook Lifecycle & Safeguards:
1. **Subscription Expiration Limit:**
   - Mail subscriptions on Microsoft Graph have a maximum lifetime of **4,230 minutes** (~2.93 days).
   - Any subscription request with `expirationDateTime` beyond 4,230 minutes is rejected with `HTTP 400 Bad Request`.
2. **Validation Handshake:**
   - Handshake request arrives as `POST /api/v1/communications/webhooks/microsoft?validationToken={token}`.
   - Endpoint must immediately reply with `HTTP 200 OK`, `Content-Type: text/plain`, body: `{token}` within 10 seconds.
3. **Notification Verification:**
   - Payload contains `clientState`.
   - Backend compares `clientState` against decrypted secret in `comm_subscriptions`. If invalid, request is discarded with `HTTP 401`.
4. **Scheduled Automated Renewal:**
   - Background worker runs every 12 hours.
   - Queries `comm_subscriptions` where `expires_at <= NOW() + INTERVAL 24 HOUR`.
   - Executes `PATCH /v1.0/subscriptions/{id}` setting new expiration to `NOW() + 4200 minutes`.

### 7.2. Fallback Delta Synchronization (Missed Notifications Recovery):
Webhooks are an optimization, not a guarantee.
- A background ticker runs every **15 minutes**.
- Queries `comm_accounts` where `status = 'CONNECTED'` and `last_synced_at <= NOW() - INTERVAL 20 MINUTE`.
- Triggers incremental delta sync for inbox and sent items, ensuring 100% data consistency even if webhooks fail or drop during maintenance.

---

## 8. Legacy Email Removal & Dependency Verification

```mermaid
graph TD
    subgraph SAFE_TO_REMOVE["Removable Legacy Email Components (Clean Replacement)"]
        R1["internal/organization/provider.go (GmailProvider & Stubs)"]
        R2["internal/organization/gmail_sync_test.go"]
        R3["internal/organization/mailbox_test.go"]
        R4["internal/jobs/mailbox_sync_worker.go"]
        R5["internal/leads/email_handler.go (Inbound webhook, reply, drafts)"]
        R6["frontend/.../EmailSettingsPage.jsx & .css"]
        R7["frontend/.../LeadDetailPanel.jsx (Embedded Composer & Thread Viewer)"]
        R8["table: org_connected_mailboxes"]
        R9["table: org_email_settings"]
        R10["table: lead_email_drafts"]
    end

    subgraph MUST_PRESERVE["Protected Shared Subsystems (DO NOT DELETE)"]
        P1["internal/integrations/ses_provider.go (AWS SES Engine)"]
        P2["table: email_messages & email_suppressions (SES Tracking)"]
        P3["internal/shipments/carrier_email_handler.go (Tracking Event Parser)"]
        P4["internal/outreach/ (Sales Campaign Sequencing & Templates)"]
        P5["table: lead_interactions (Core CRM Interaction History)"]
        P6["table: leads & customers (Master Data Records)"]
        P7["ai_sidecar/app/agents/email_parser_agent.py (RFQ Field Extractor)"]
    end
```

### Preservation Plan:
1. **Preserve `email_messages` & `email_suppressions`:** Untouched. These belong exclusively to the SES transactional notifications engine.
2. **Preserve `carrier_email_handler.go`:** Untouched. Extracts container tracking events from carrier emails.
3. **Preserve `lead_interactions`:** Core CRM interaction records remain intact for phone calls, meetings, notes, and general activities. Only email protocol columns are deprecated.
4. **Preserve AI Sidecar (`email_parser_agent.py`):** The sidecar remains the brain for extracting UN/LOCODEs and cargo details from emails. In the new architecture, it will be invoked from `comm_messages`.

---

## 9. Frontend UI-First Sequencing

### 9.1. Early Navigation & Shell Strategy
To provide rapid visual feedback and enable isolated OAuth testing before full sync engine integration:
1. **Task 3 introduces the Navigation Group:**
   In `frontend/src/layouts/AppShell/Sidebar.jsx`:
   ```javascript
   {
     section: 'COMMUNICATIONS',
     items: [
       { path: '/dashboard/communications/email', label: 'Email Workspace', Icon: Mail, badgeKey: 'unread_emails', module: 'SETTINGS', action: 'READ' },
       { path: '/dashboard/communications/accounts', label: 'Connected Accounts', Icon: AtSign, module: 'SETTINGS', action: 'READ' },
     ],
   }
   ```
2. **Task 3 builds the Connected Accounts Page:**
   - Route: `/dashboard/communications/accounts` (`ConnectedAccountsPage.jsx`).
   - Displays Microsoft Outlook card with "Connect Account" button.
   - Shows active mailboxes, ownership badge (`Private`, `Shared Team`, `Org`), sync status, and "Disconnect" action.
   - Handles OAuth callback query params (`?oauth=success` / `?oauth=error`).
3. **Task 3 builds the Email Workspace Shell:**
   - Route: `/dashboard/communications/email` (`EmailWorkspacePage.jsx`).
   - 3-column responsive wireframe with mock state and zero-state illustrations.

### 9.2. Decoupling the Lead Detail Drawer
- The 3,500-line `LeadDetailPanel.jsx` is relieved of its embedded composer, quoted text parser, and draft management.
- Replaced with a lightweight `LeadEmailActivityStream.jsx`:
  - Displays chronological cards of associated emails (`From`, `Subject`, `Date`, AI status).
  - "Open in Email Workspace" button deep-links to `/dashboard/communications/email?threadId={threadId}`.
  - "Send Email" launches the Email Workspace composer pre-addressed to the lead.

---

## 10. Security & Operational Readiness

1. **Encryption at Rest:**
   - Tokens encrypted via AES-256-GCM using `MAILBOX_ENCRYPTION_KEY` (32-byte secret).
   - Nonce (12 bytes) prepended to ciphertext; authenticated with 16-byte GCM tag.
2. **HTML Sanitization & CSS Isolation:**
   - Incoming email HTML is sanitized using DOMPurify with strict whitelist (disallowing `<script>`, `<object>`, `<embed>`, `<iframe>`, `onload`, `javascript:` URLs).
   - Rendered in a sandboxed iframe with `sandbox="allow-popups allow-popups-to-escape-sandbox"` to prevent CSS bleeding and session hijacking.
3. **Remote Image Protection:**
   - External tracking pixels and remote images blocked by default with user prompt: "Load Remote Images".
4. **Attachment Security:**
   - Files stored with randomized UUID filenames in encrypted local directory or private S3 bucket.
   - Content-Disposition header set to `attachment; filename="safe_filename.ext"`.
   - Block execution of executable extensions (`.exe`, `.bat`, `.sh`, `.vbs`, `.js`).

---

## 11. Final Corrected Implementation Sequence

```mermaid
flowchart TD
    T1["Task 1 & 1.1: Architecture Audit & Readiness Review (COMPLETE)"] --> T2["Task 2: Legacy Excision & Canonical Communications Database (Migration 138)"]
    T2 --> T3["Task 3: UI-First Navigation, Page Shells & Microsoft OAuth Account Connection"]
    T3 --> T4["Task 4: Microsoft Graph Provider Adapter (v1.0 ImmutableId Client)"]
    T4 --> T5["Task 5: Delta Synchronization Engine & Webhook Infrastructure"]
    T5 --> T6["Task 6: Outbound Email, Draft Lifecycle & Attachment Pipeline"]
    T6 --> T7["Task 7: Complete Standalone Email Workspace Frontend Integration"]
    T7 --> T8["Task 8: CRM Lead & Customer Association Integration & Lead Drawer Refactoring"]
    T8 --> T9["Task 9: Playwright E2E Browser Testing, Security Audit & Regression Validation"]
```

### Detailed Task Specifications:

#### Task 2: Legacy Excision & Canonical Communications Database
- **Objective:** Safely remove dead legacy Gmail files, apply migration `138_communications_email_workspace.sql`, and establish `internal/communications/` domain contracts.
- **Backend Scope:** Create `internal/communications/domain/`, repositories (`comm_accounts`, `comm_folders`, `comm_threads`, `comm_messages`, `comm_attachments`).
- **Database Scope:** Apply migration 138 with MySQL 8 InnoDB syntax.
- **Removals:** Delete `provider.go`, `gmail_sync_test.go`, `mailbox_test.go`, `mailbox_sync_worker.go`.
- **Tests:** Database repository unit tests, encryption roundtrip tests.

#### Task 3: UI-First Navigation, Page Shells & Microsoft OAuth
- **Objective:** Deliver frontend navigation, page shells, and complete Microsoft Entra OAuth connection flow.
- **Backend Scope:** `StartMicrosoftOAuth`, `CompleteMicrosoftOAuth`, account disconnect, PKCE handling.
- **Frontend Scope:** Add `COMMUNICATIONS` sidebar group, create `/dashboard/communications/accounts`, create `/dashboard/communications/email` shell.
- **Tests:** OAuth state validation tests, token encryption tests, frontend rendering tests.

#### Task 4: Microsoft Graph Provider Adapter (v1.0)
- **Objective:** Implement concrete `MicrosoftGraphProvider` with `Prefer: IdType="ImmutableId"`.
- **Backend Scope:** Folder discovery, message retrieval, thread mapping, error handling with `Retry-After`.
- **Tests:** Mock Microsoft Graph HTTP unit test suite covering 200, 401, 404, 429 backoff, 503.

#### Task 5: Delta Synchronization Engine & Webhook Infrastructure
- **Objective:** Real-time push notifications, automated subscription renewal, and delta sync fallback.
- **Backend Scope:** Webhook receiver (`/api/v1/communications/webhooks/microsoft`), validation handshake, 12h renewal worker, 15m polling safety net.
- **Tests:** Webhook validation handshake tests, delta token pagination tests, `410 Gone / resyncRequired` recovery tests.

#### Task 6: Outbound Email, Draft Lifecycle & Attachment Pipeline
- **Objective:** Two-step draft creation, attachment upload sessions, send, reply, reply-all, and forward.
- **Backend Scope:** `createReply`, `createUploadSession` (>3MB chunking), MIME generation, attachment download streaming.
- **Tests:** Draft lifecycle tests, chunked attachment upload unit tests, reply threading verification.

#### Task 7: Complete Standalone Email Workspace Frontend
- **Objective:** Fully connect the 3-column Email Workspace with real backend communications APIs.
- **Frontend Scope:** Virtualized conversation list, search/filters, conversation reader, HTML sanitization, attachments download chips, full composer modal.
- **Tests:** Vitest component tests, draft autosave tests.

#### Task 8: CRM Lead & Customer Association Integration
- **Objective:** Link Email Workspace with Leads and Customers; streamline `LeadDetailPanel.jsx`.
- **Backend Scope:** `comm_lead_associations` APIs, "Convert to RFQ" trigger.
- **Frontend Scope:** Replace 3,500-line composer in `LeadDetailPanel.jsx` with lightweight `LeadEmailActivityStream.jsx`.
- **Tests:** Association linking tests, conversion workflow verification.

#### Task 9: Playwright E2E Testing, Security Audit & Regression Validation
- **Objective:** Browser end-to-end testing, visual audit, security verification, and platform regression tests.
- **Scope:** 15+ Playwright E2E tests, multi-viewport tests, network inspection for zero secrets leakage.
- **Regression Tests:** Verify MSC, ONE, and DCSA regression suites pass 100%.

---

## 12. Blockers & Decisions Requiring Product-Owner Confirmation

1. **Microsoft Entra Application Registration Credentials:**
   - To execute live OAuth testing in Task 3, a Microsoft Entra ID Application Registration must be created by the product owner or system administrator with delegated permissions (`User.Read`, `Mail.ReadWrite`, `Mail.Send`, `offline_access`).
   - Mock OAuth and mock Graph testing can proceed in development without unblocking credentials.
2. **Local Webhook Ingress (Public HTTPS Tunnel):**
   - Testing real Microsoft Graph push notifications in local development requires a public HTTPS tunnel (e.g. Cloudflare Tunnel, ngrok). Automated tests will use simulated webhook payloads.
3. **Deprecation Approval for Legacy Gmail Mailboxes:**
   - Confirmation that all existing demo records in `org_connected_mailboxes` can be dropped without retaining backward compatibility, since LogisticsHQ is in pre-release status.

---
*(End of Task 1.1 Architecture Corrections & Implementation Readiness Review)*

