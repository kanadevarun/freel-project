# LOGISTICSHQ — TASK 9: KNOWN ISSUES & LIMITATIONS CATALOG

**Document Version:** 1.0.0  
**Subsystem:** Email & Communications Workspace (Microsoft Outlook & Graph Integration)  

---

## Issue Catalog Summary

| ID | Issue Title | Severity | Impact | Status |
| :--- | :--- | :--- | :--- | :--- |
| **ISSUE-001** | Live Microsoft Integration Requires Public HTTPS & Azure Registration | Low / Operational | Live Graph calls cannot be executed on local loopback | Documented / Environment Bound |
| **ISSUE-002** | Attachment Uploads Limited to 25 MB Single-Part Payload | Low | Files > 25MB rejected | Documented Limitation |
| **ISSUE-003** | Delegated OAuth Disconnection Purges Local Tokens Only | Informational | Microsoft-side grant persists in user's Microsoft Account | Standard OAuth Protocol Behavior |
| **ISSUE-004** | Initial Mailbox Synchronization on Enterprise Inboxes (>50k Items) | Low | Potential Graph 429 throttling during massive backfills | Mitigated by Jitter & Backoff |
| **ISSUE-005** | Draft Synchronization is Folder-Bound | Informational | Active in-memory draft edits do not sync until saved | By Design |

---

### ISSUE-001: Live Microsoft Integration Requires Public HTTPS & Azure Registration

- **Severity:** Low / Operational
- **Component:** `backend/internal/communications/provider/graph/`
- **Description:**
  In local development and headless test environments without active Azure AD client credentials and a public HTTPS ingress, live OAuth authorization redirects and Microsoft Graph push webhooks cannot be reached by Microsoft cloud servers.
- **Impact:**
  Live end-to-end synchronization against a real production Microsoft 365 tenant can only be verified once the application is deployed to an HTTPS domain or exposed via an authorized tunnel (e.g., ngrok or Cloudflare Tunnel) with real credentials.
- **Reproduction Steps:**
  1. Set `MICROSOFT_CLIENT_ID` to empty.
  2. Navigate to `/dashboard/communications/accounts`.
  3. Notice system gracefully falls back to Development Preview Fixture mode.
- **Recommended Resolution:**
  Follow [EMAIL_TASK9_PRODUCTION_READINESS_CHECKLIST.md](file:///Users/sachinwaghmare/go/src/freel-project/EMAIL_TASK9_PRODUCTION_READINESS_CHECKLIST.md) to register the Azure App and inject production environment variables.

---

### ISSUE-002: Attachment Uploads Limited to 25 MB Single-Part Payload

- **Severity:** Low
- **Component:** `backend/internal/communications/service/outbound.go`
- **Description:**
  Microsoft Graph API supports up to 4MB for simple inline message uploads and up to 150MB using an `uploadSession` (`createUploadSession`). The current implementation safely allows attachments up to 25MB via standard multipart attachment upload.
- **Impact:**
  Users attempting to attach files larger than 25MB receive `ErrAttachmentTooLarge` ("Attachment exceeds maximum size of 25MB").
- **Reproduction Steps:**
  1. In email composer, attempt to attach a file larger than 26,214,400 bytes.
  2. Validation rejects file with `400 Bad Request`.
- **Recommended Resolution:**
  For post-release roadmap: implement Microsoft Graph `createUploadSession` chunked streaming for enterprise files between 25MB and 150MB.

---

### ISSUE-003: Delegated OAuth Disconnection Purges Local Tokens Only

- **Severity:** Informational
- **Component:** `backend/internal/communications/service/service.go` (`DisconnectAccount`)
- **Description:**
  When a user disconnects their Outlook mailbox in LogisticsHQ, all local tokens (access, refresh, ID tokens) and webhook subscriptions are purged from the database and status is set to `DISCONNECTED`. In standard OAuth 2.0 delegated flows, purging local refresh tokens immediately revokes LogisticsHQ's ability to access the mailbox, but the application remains listed under the user's "Apps with access to your account" in Microsoft account management.
- **Impact:**
  To completely revoke consent on Microsoft's servers, the user must click "Remove Access" in their Microsoft account settings portal (`myaccount.microsoft.com`).
- **Recommended Resolution:**
  Documented in user-facing Connected Accounts modal. Standard OAuth behavior across Google, Microsoft, and GitHub.

---

### ISSUE-004: Initial Mailbox Synchronization on Enterprise Inboxes (>50k Items)

- **Severity:** Low
- **Component:** `backend/internal/communications/sync/delta_sync.go`
- **Description:**
  When a user connects an enterprise mailbox with over 50,000 historical messages, the initial delta sync traverses paginated `@odata.nextLink` cursors. If Microsoft Graph throttles the requests with HTTP 429, the client pauses for the duration specified in the `Retry-After` header.
- **Impact:**
  Initial backfill may take several minutes to completely synchronize older messages.
- **Mitigation Implemented:**
  `GraphClient.executeRequest` automatically parses `Retry-After`, applies jittered exponential backoff, and resumes synchronization without failing the job or dropping messages.

---

### ISSUE-005: Draft Synchronization is Folder-Bound

- **Severity:** Informational
- **Component:** `frontend/src/pages/dashboard/Communications/components/MessageReaderColumn.jsx`
- **Description:**
  Draft messages created and saved via the Composer are persisted to Microsoft Graph `/me/messages` and assigned to the Drafts folder. However, uncommitted text typed in the active compose modal is not continuously streamed to Outlook until the user clicks "Save Draft" or "Send".
- **Impact:**
  Keeps Graph API traffic bounded and prevents unnecessary API throttling.
- **Recommended Resolution:**
  By design. Matches modern web email clients (e.g. Gmail/Outlook Web auto-save interval on blur or explicit save).

