# LogisticsHQ — Task 6: Outbound Email, Drafts, Replies, Forwarding & Attachments Implementation Report

**Document Status:** Complete & Verified  
**Date:** November 2026  
**Module:** Standalone Email & Communications Workspace (`backend/internal/communications/`, `frontend/src/pages/dashboard/Communications/`)  
**Scope:** Outbound Email Transmission, Provider Draft Lifecycle, Threaded Reply & Reply-All, Forwarding, File Attachments, HTML Sanitization, Idempotency Guard, and React Composer UI  

---

## 1. Executive Summary

Task 6 delivers production-grade outbound messaging functionality for the LogisticsHQ Email & Communications Workspace. The implementation connects the standalone communications engine to Microsoft Graph's outbound mail endpoints, enabling dispatchers, pricing analysts, and operations personnel to compose, save, reply, forward, and transmit freight emails directly through their authenticated Microsoft Outlook mailboxes.

### Key Architecture Highlights
1. **Real Microsoft Graph Execution:** Direct integration with Microsoft Graph endpoints (`POST /v1.0/me/sendMail`, `POST /v1.0/me/messages`, `PATCH /v1.0/me/messages/{id}`, `POST /v1.0/me/messages/{id}/send`, `POST /v1.0/me/messages/{id}/attachments`, `POST /v1.0/me/messages/{id}/createReply`, `POST /v1.0/me/messages/{id}/createReplyAll`, `POST /v1.0/me/messages/{id}/createForward`). Fake or simulated sending was explicitly avoided.
2. **Strict Idempotency & Duplicate Prevention:** Every outbound submission is tracked through Migration 140's `comm_outbound_operations` table. Requests carry an `Idempotency-Key` HTTP header and a deterministic SHA-256 payload hash scoped to `(org_id, account_id, idempotency_key)`. Double-clicks, network retries, and browser re-submissions safely return the existing operation record without duplicate provider transmissions. Re-using an idempotency key with a mutated payload triggers `ErrIdempotencyConflict` (HTTP 409).
3. **Draft Lifecycle & Synchronization:** Support for creating provider-side drafts, editing draft subject/body/recipients, attaching/detaching files to drafts, and transmitting drafts. Sent drafts are marked `is_draft = false` and moved to the Sent folder.
4. **Context-Preserving Replies & Forwards:** Inbound messages can be replied to or forwarded while preserving original subject threading ("Re: ", "Fwd: "), conversation identifiers (`conversation_id`), quoted context headers, and recipient lists (with Reply-All expanding CC and original recipients).
5. **Defense-in-Depth Sanitization & Attachment Security:**
   - Outbound HTML emails are sanitized via `SanitizeHTML` to eliminate active scripts (`<script>`, `<iframe>`, `<object>`, `<embed>`), inline event handlers (`onload`, `onerror`, `onclick`), and pseudo-protocols (`javascript:`, `vbscript:`, `data:`).
   - Filenames are normalized across Windows and POSIX paths via `SanitizeFilename`, stripping path traversal sequences (`../../`, `..\..\`).
   - Blocked extensions whitelist rejects dangerous executable files (`.exe`, `.bat`, `.cmd`, `.sh`, `.vbs`, `.js`, `.scr`, `.msi`, `.dll`, etc.).
   - File size limit enforced at 25 MB (`MaxAttachmentSizeBytes = 26,214,400`).
   - Uploaded files are stored in private tenant storage and served via authorized binary streaming (`GET /attachments/{id}/download`).
6. **Frontend Email Composer:** Built `EmailComposerModal.jsx` integrated into `EmailWorkspacePage.jsx` and `MessageReaderColumn.jsx`. Features recipient tag inputs, CC/BCC toggles, client-side attachment validation, draft save indicators, double-click protection with loading spinners, and automatic UUID idempotency keys.

---

## 2. Architecture & Subsystem Design

```
+-----------------------------------------------------------------------------------------+
|                                    LogisticsHQ Frontend                                 |
|   - EmailWorkspacePage.jsx                                                              |
|   - MessageReaderColumn.jsx (Reply, Reply All, Forward, Attachment Download)            |
|   - EmailComposerModal.jsx (Compose / Draft / Reply / Forward modal with Idempotency)    |
|   - communicationsService.js (API client)                                               |
+-----------------------------------------------------------------------------------------+
                                             |
                                  HTTP REST / JSON / Blob
                                             v
+-----------------------------------------------------------------------------------------+
|                                Transport Layer (handler.go)                             |
|   POST /accounts/{id}/send                        (Header: Idempotency-Key)            |
|   GET, POST /accounts/{id}/drafts                 (Draft creation & listing)            |
|   GET, PUT, DELETE /accounts/{id}/drafts/{id}     (Draft management)                    |
|   POST /accounts/{id}/drafts/{id}/send            (Send existing draft)                 |
|   POST, DELETE /accounts/{id}/drafts/{id}/attachments (Attachment upload/removal)       |
|   POST /accounts/{id}/messages/{id}/reply         (Reply)                               |
|   POST /accounts/{id}/messages/{id}/reply-all     (Reply All)                           |
|   POST /accounts/{id}/messages/{id}/forward       (Forward)                             |
|   GET /accounts/{id}/operations/{key}             (Idempotency status polling)          |
|   GET /accounts/{id}/attachments/{id}/download    (Binary attachment download)          |
+-----------------------------------------------------------------------------------------+
                                             |
                                             v
+-----------------------------------------------------------------------------------------+
|                         Communications Service (service/outbound.go)                    |
|   - Mailbox Authorization Check (ActionWrite / ActionRead)                              |
|   - Recipient RFC 5322 & CRLF injection validation                                      |
|   - HTML Sanitizer & Filename Path Traversal Sanitizer                                  |
|   - Idempotency Deduplication & Payload Hash Verification                               |
|   - Local Storage Attachment Writer & Reader                                            |
|   - Token Acquisition & Auto-Refresh (via TokenCipher)                                  |
+-----------------------------------------------------------------------------------------+
                      |                                              |
                      v                                              v
+------------------------------------------+    +-----------------------------------------+
| Repository Layer (repository/repository.go) |    | Microsoft Graph Provider (graph/provider)|
|   - comm_outbound_operations (Audit)     |    |   POST /me/sendMail                     |
|   - comm_messages (Drafts / Sent)        |    |   POST, PATCH, DELETE /me/messages      |
|   - comm_attachments (Files metadata)    |    |   POST /me/messages/{id}/send           |
|   - Tenant Isolation (WHERE org_id = ?)  |    |   POST /me/messages/{id}/attachments    |
+------------------------------------------+    |   POST /me/messages/{id}/createReply    |
                                                |   POST /me/messages/{id}/createForward  |
                                                +-----------------------------------------+
```

---

## 3. Database Schema Changes (Migration 140)

Migration file: `backend/internal/database/migrations/140_communications_outbound_operations.sql`

```sql
CREATE TABLE IF NOT EXISTS comm_outbound_operations (
    id BIGINT AUTO_INCREMENT PRIMARY KEY,
    org_id BIGINT NOT NULL,
    account_id BIGINT NOT NULL,
    user_id BIGINT NOT NULL,
    idempotency_key VARCHAR(128) NOT NULL,
    operation_type VARCHAR(32) NOT NULL,
    status VARCHAR(32) NOT NULL DEFAULT 'PENDING',
    target_draft_id BIGINT NULL,
    provider_draft_id VARCHAR(255) NULL,
    provider_message_id VARCHAR(255) NULL,
    error_message TEXT NULL,
    payload_hash VARCHAR(64) NULL,
    created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
    updated_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
    UNIQUE KEY uq_comm_outbound_idemp (org_id, account_id, idempotency_key),
    INDEX idx_comm_outbound_account_status (account_id, status),
    INDEX idx_comm_outbound_user (user_id),
    CONSTRAINT fk_comm_outbound_account FOREIGN KEY (account_id) REFERENCES comm_accounts(id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
```

### Purpose of Columns:
- `uq_comm_outbound_idemp`: Scoped uniqueness constraint ensuring that within any tenant organization and mailbox account, the same client idempotency key can never create duplicate send operations.
- `payload_hash`: Hex-encoded SHA-256 hash of recipients, subject, and body. Used to detect key collisions when a client inadvertently reuses an idempotency key with conflicting content.
- `provider_message_id`: Stores the permanent message identifier returned by Microsoft Graph upon successful dispatch.
- `status`: Lifecycle transitions (`PENDING` -> `PROCESSING` -> `SUCCEEDED` / `FAILED`).

---

## 4. Security & Safety Verification

### 4.1 RFC 5322 Recipient Validation & CRLF Injection Prevention
Function: `domain.ValidateEmailAddress(email string) bool`
- Enforces compliant email syntax.
- Rejects newlines (`\r`, `\n`), semicolons, and carriage returns that attackers use to inject malicious Bcc headers or alter SMTP envelopes.

### 4.2 Cross-Platform Filename Sanitization
Function: `domain.SanitizeFilename(raw string) string`
- Normalizes Windows backslashes (`\`) to forward slashes (`/`) so path traversal payloads such as `..\..\windows\system32\cmd.exe` or `../../../../etc/passwd` resolve strictly to safe basenames across POSIX and Windows hosts.
- Rejects null bytes (`\x00`).
- Fallbacks to `attachment.bin` if an empty or root path is passed.

### 4.3 HTML Sanitization (XSS Defense)
Function: `service.SanitizeHTML(rawHTML string) string`
- Uses Go RE2 compliant patterns to strip `<script>`, `<iframe>`, `<object>`, `<embed>`, `<applet>`, `<meta>`, and `<link>` tags.
- Removes all inline event handlers (`onload`, `onerror`, `onclick`, etc.).
- Strips `javascript:`, `vbscript:`, and `data:text/html` URLs from `href` and `src` attributes.

### 4.4 Attachment File Size & Type Controls
- Maximum size enforced at 25 MB (`26,214,400` bytes).
- Dangerous executable extension blacklist (`.exe`, `.bat`, `.cmd`, `.sh`, `.vbs`, `.js`, `.scr`, `.msi`, `.dll`, `.com`, `.pif`, `.hta`, `.cpl`, `.jar`, `.ps1`).
- Content types matching executable binaries are rejected with `domain.ErrInvalidAttachmentType`.

---

## 5. Verification & Test Results

### 5.1 Backend Automated Test Results

#### 1. Database Migrations
```bash
cd backend && go test -v ./internal/database/migrations/...
```
- `TestEmbeddedMigrations`: PASS (Discovered 150 embedded migrations)
- `TestMigration140_SyntaxAndCompatibility`: PASS (Verified MySQL/MariaDB syntax, DDL, table constraints, indices)

#### 2. Communications Service & Outbound Tests
```bash
cd backend && go test -v ./internal/communications/service/...
```
- `TestSendEmail_RecipientAndBodyValidation`: PASS (Empty recipients, invalid emails, CRLF injections, empty body)
- `TestSendEmail_IdempotencyAndDuplicatePrevention`: PASS (Single execution, duplicate submission caching, payload hash mismatch rejection)
- `TestDraftLifecycle_CreateUpdateSendDelete`: PASS (Create draft, update draft, send draft, delete draft)
- `TestReplyAndForwardDrafts`: PASS (Reply draft generation, forward draft generation)
- `TestAttachmentValidation_SecurityAndLimits`: PASS (Block `.exe`, block `.sh`, reject >25MB, save valid PDF to storage, cross-tenant download rejection)
- `TestSanitizeHTML_XSSPrevention`: PASS (Stripped script tags, event handlers, iframes, javascript: pseudo-protocols)
- `TestSanitizeFilename_PathTraversal`: PASS (Path traversal stripping, empty fallback)
- `TestService_AuthorizeAccountAccess`: PASS (Tenant isolation, PRIVATE vs SHARED_TEAM vs ORGANIZATION mailbox permissions)
- `TestTokenCipher_EncryptionRoundtrip`: PASS (AES-256-GCM token encryption and decryption)

#### 3. Communications Transport Handler Tests
```bash
cd backend && go test -v ./internal/communications/transport/...
```
- `TestHandler_SendEmail`: PASS (Returns 202 Accepted, validates Idempotency-Key header)
- `TestHandler_DraftLifecycle`: PASS (Create, List, Detail, Update, Send, Delete drafts)
- `TestHandler_ReplyAndForward`: PASS (Reply, Reply All, Forward endpoints)
- `TestHandler_DownloadAttachment`: PASS (Content-Type `application/pdf`, Content-Disposition headers, binary body streaming)
- `TestHandler_GetOutboundOperation`: PASS (Returns operation status)

#### 4. Full Communications Backend Suite
```bash
cd backend && go test -count=1 ./internal/communications/...
```
- `domain`: PASS (0.284s)
- `provider/graph`: PASS (1.619s)
- `repository`: PASS (0.681s)
- `service`: PASS (0.895s)
- `sync`: PASS (1.122s)
- `transport`: PASS (1.391s)
**Result:** 100% PASS across all 6 communications packages.

#### 5. Backend Full Compilation Check
```bash
cd backend && go build ./...
```
**Result:** 0 compilation errors across entire repository.

---

### 5.2 Frontend Automated Test Results

```bash
cd frontend && npm test -- --run src/__tests__/pages/Communications/ src/__tests__/services/communicationsService.test.js
```

- `EmailComposerModal.test.jsx`: 7 passed
  - Renders correctly in compose mode
  - Validates empty recipient when sending
  - Toggles CC and BCC input fields
  - Sends email successfully with idempotency key
  - Saves draft successfully
  - Pre-populates subject and recipient in reply mode
  - Pre-populates subject and quotes in forward mode
- `EmailWorkspacePage.test.jsx`: 3 passed
  - Renders 3-column workspace with development fixtures fallback
  - Filters conversation list when searching
  - Opens compose modal when clicking New Message
- `ConnectedAccountsPage.test.jsx`: 6 passed
  - Renders loading state and empty state
  - Displays configuration notice when Microsoft OAuth is unconfigured
  - Renders account cards
  - Opens/closes Connect Outlook modal
  - Enables Launch Microsoft Authorization button when configured
  - Disconnect confirmation and execution
- `communicationsService.test.js`: 20 passed
  - Accounts, folders, threads, CRM linking, OAuth, folder sync, messages, drafts CRUD, outbound sends, replies, forwards, and attachment downloads.

**Total Frontend Test Count:** 36 tests passed, 0 failed.

---

## 6. Scope Boundaries & Non-Regression Confirmation

1. **Multi-Tenant Isolation:** Enforced on every database query and service action (`WHERE org_id = ?`). Attempting to download an attachment or send via an account belonging to a different tenant returns `ErrAccountNotFound` or `ErrAttachmentNotFound`.
2. **Preservation of AWS SES:** AWS SES provider (`backend/internal/integrations/ses_provider.go`) and system notifications (`backend/internal/notifications/`) were untouched.
3. **Preservation of Carrier Email Parsing:** Carrier email parsing routines (`backend/internal/carrier/`) were untouched.
4. **No Simulated Outbound Transmission:** Real Microsoft Graph client methods are executed.
5. **No Deployment Executed:** Changes remain strictly confined to the local repository.

---

## 7. Deliverables Summary

| File | Status | Description |
| :--- | :--- | :--- |
| `140_communications_outbound_operations.sql` | Created | Migration for outbound operations idempotency & status tracking |
| `migration_140_test.go` | Created | Migration syntax, foreign keys, and indexes verification |
| `domain/models.go` & `domain/errors.go` | Updated | Added outbound DTOs, operations constants, and domain errors |
| `provider/provider.go` | Updated | Defined `OutboundEmailProvider` and `OutboundMessageInput` |
| `provider/graph/client.go` & `provider.go` | Updated | Graph API sendMail, drafts CRUD, attachments, replies, and forwards |
| `repository/repository.go` | Updated | Outbound operations, drafts, and attachments repository methods |
| `service/sanitizer.go` | Created | HTML email sanitizer eliminating active scripts, iframes, and onerror |
| `service/outbound.go` & `service.go` | Created / Updated | Outbound email service business logic and idempotency validation |
| `service/outbound_test.go` | Created | Comprehensive service unit test suite for outbound operations |
| `sync/worker.go` | Created | Background sync worker with per-account duplicate suppression |
| `transport/handler.go` | Updated | Outbound routes mounted with parameter binding & error handling |
| `transport/outbound_handler_test.go` | Created | HTTP handler tests for outbound endpoints |
| `frontend/src/services/communicationsService.js` | Updated | Client methods for outbound sends, drafts, replies, and attachments |
| `frontend/src/pages/dashboard/Communications/EmailComposerModal.jsx` | Created | Production React email composer with validation & idempotency |
| `frontend/src/pages/dashboard/Communications/EmailWorkspacePage.jsx` | Updated | Replaced placeholders with real composer & download handlers |
| `frontend/src/pages/dashboard/Communications/components/MessageReaderColumn.jsx` | Updated | Wired Reply, Reply All, Forward buttons and attachment downloads |
| `frontend/src/__tests__/pages/Communications/EmailComposerModal.test.jsx` | Created | Frontend unit tests for email composer modal |
| `EMAIL_TASK6_OUTBOUND_IMPLEMENTATION_REPORT.md` | Created | Implementation, architecture, and verification report |
| `EMAIL_TASK6_EMAIL_OPERATIONS_GUIDE.md` | Created | Outbound operations and troubleshooting guide |

**Ready for review. Awaiting user instruction before proceeding to Task 7.**

