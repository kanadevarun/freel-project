# LogisticsHQ — Communications Workspace: Outbound Email Operations Guide

**Scope:** Operations, API Contracts, Idempotency, Attachment Security, and Troubleshooting for Outbound Email, Drafts, Replies, and Forwarding  
**Release Target:** Post-Task 6  
**Audience:** Platform Engineering, API Consumers, Frontend Developers, SRE, and Support Engineers  

---

## 1. Overview & System Topology

The LogisticsHQ Email & Communications Workspace provides enterprise outbound email communication backed by Microsoft Graph. All outbound transmissions operate through authenticated, delegated OAuth user accounts or shared team accounts, adhering to multi-tenant isolation rules.

```
                              +---------------------------------------+
                              |         LogisticsHQ Frontend          |
                              |   (Composer / Reply / Forward Modals) |
                              +---------------------------------------+
                                                  |
                          HTTPS REST API (with Idempotency-Key Header)
                                                  v
                              +---------------------------------------+
                              |         Communications Service        |
                              |   - Tenant Isolation Check            |
                              |   - Recipient & File Sanitization     |
                              |   - Idempotency Deduplication         |
                              |   - AES-256-GCM Token Decryption      |
                              +---------------------------------------+
                                         /                 \
                     1. Write Local State /                 \ 2. Provider API Call
                                         v                   v
                    +------------------------+   +------------------------+
                    | MariaDB / MySQL DB     |   |  Microsoft Graph API   |
                    | - comm_outbound_ops    |   |  - /me/sendMail        |
                    | - comm_messages        |   |  - /me/messages (draft)|
                    | - comm_attachments     |   |  - /me/messages/send   |
                    +------------------------+   +------------------------+
```

---

## 2. API Endpoint Reference

All endpoints are mounted under `/api/v1/communications` and require JWT authentication via the `Authorization: Bearer <token>` header. Tenant context (`org_id` and `user_id`) is extracted automatically from the JWT.

---

### 2.1 Send New Email
Transmits an outbound email immediately via Microsoft Graph.

- **Method:** `POST`
- **Path:** `/api/v1/communications/accounts/{accountId}/send`
- **Headers:**
  - `Content-Type: application/json`
  - `Idempotency-Key: <unique-uuid-or-client-token>` *(Highly recommended)*
- **Request Body:**
```json
{
  "to": [
    { "name": "MSC Booking Desk", "email": "booking@msc.com" },
    { "name": "Cargo Broker", "email": "broker@freight.com" }
  ],
  "cc": [
    { "name": "Operations Team", "email": "ops@freel.com" }
  ],
  "bcc": [
    { "name": "Audit Archive", "email": "audit@freel.com" }
  ],
  "subject": "Booking Request: MSC ULYSSES / 2x40HC / CNSHA to USLAX",
  "body_text": "Please confirm space allocation for 2x40HC dry containers.",
  "body_html": "<p>Please confirm space allocation for <strong>2x40HC dry containers</strong>.</p>",
  "attachments": [
    {
      "file_name": "PackingList_PL889.pdf",
      "content_type": "application/pdf",
      "size_bytes": 1048576,
      "content_base64": "<base64-encoded-data>"
    }
  ]
}
```
- **Response:** `202 Accepted`
```json
{
  "success": true,
  "data": {
    "id": 101,
    "org_id": 1001,
    "account_id": 1,
    "user_id": 2001,
    "idempotency_key": "c8b417c8-4720-410a-8d7b-94943fcfd466",
    "operation_type": "SEND_NEW",
    "status": "SUCCEEDED",
    "provider_message_id": "AAMkAGI2T...AAA=",
    "created_at": "2026-11-09T22:50:00Z"
  }
}
```

---

### 2.2 Draft Operations

#### Create Draft
Creates an unsent draft message in both Microsoft Graph and the local database.
- **Method:** `POST`
- **Path:** `/api/v1/communications/accounts/{accountId}/drafts`
- **Request Body:** Same schema as Send Email (`to`, `cc`, `bcc`, `subject`, `body_html`, `body_text`).
- **Response:** `201 Created`

#### List Drafts
Retrieves all unsent drafts for the mailbox.
- **Method:** `GET`
- **Path:** `/api/v1/communications/accounts/{accountId}/drafts?limit=25&offset=0`
- **Response:** `200 OK` (Array of `EmailMessage` objects where `is_draft: true`).

#### Get Draft Detail
- **Method:** `GET`
- **Path:** `/api/v1/communications/accounts/{accountId}/drafts/{draftId}`
- **Response:** `200 OK` (Draft message including linked `attachments`).

#### Update Draft
Updates subject, recipients, and body of an existing draft on both Microsoft Graph and local DB.
- **Method:** `PUT`
- **Path:** `/api/v1/communications/accounts/{accountId}/drafts/{draftId}`
- **Response:** `200 OK`

#### Send Draft
Transmits an existing draft message. Upon dispatch, the draft is converted into a sent message (`is_draft: false`), moved to the Sent folder, and recorded in `comm_outbound_operations`.
- **Method:** `POST`
- **Path:** `/api/v1/communications/accounts/{accountId}/drafts/{draftId}/send`
- **Headers:** `Idempotency-Key: <unique-uuid>`
- **Response:** `202 Accepted`

#### Delete Draft
Permanently deletes the draft from Microsoft Graph and the local database.
- **Method:** `DELETE`
- **Path:** `/api/v1/communications/accounts/{accountId}/drafts/{draftId}`
- **Response:** `200 OK` (`{"success": true, "message": "Draft message deleted"}`)

---

### 2.3 Draft Attachments

#### Add Attachment to Draft
- **Method:** `POST`
- **Path:** `/api/v1/communications/accounts/{accountId}/drafts/{draftId}/attachments`
- **Request Body:**
```json
{
  "file_name": "Commercial_Invoice.pdf",
  "content_type": "application/pdf",
  "size_bytes": 245000,
  "content_base64": "<base64-encoded-data>"
}
```
- **Response:** `201 Created`

#### Remove Attachment from Draft
- **Method:** `DELETE`
- **Path:** `/api/v1/communications/accounts/{accountId}/drafts/{draftId}/attachments/{attachmentId}`
- **Response:** `200 OK`

---

### 2.4 Replies and Forwarding

#### Reply to Message
Creates a reply draft linked to the existing conversation thread, addressed to the original sender.
- **Method:** `POST`
- **Path:** `/api/v1/communications/accounts/{accountId}/messages/{messageId}/reply`
- **Request Body:**
```json
{
  "comment": "<p>Acknowledged. Container release authorization confirmed.</p>"
}
```
- **Response:** `201 Created`

#### Reply All to Message
Creates a reply draft addressed to the sender and all CC/to recipients on the original message.
- **Method:** `POST`
- **Path:** `/api/v1/communications/accounts/{accountId}/messages/{messageId}/reply-all`
- **Request Body:** Same as Reply.
- **Response:** `201 Created`

#### Forward Message
Creates a forwarded message draft preserving original quoted content and headers.
- **Method:** `POST`
- **Path:** `/api/v1/communications/accounts/{accountId}/messages/{messageId}/forward`
- **Request Body:**
```json
{
  "to": [{ "name": "Warehouse Ops", "email": "wh-ops@freel.com" }],
  "comment": "<p>FYI see container pickup appointment below.</p>"
}
```
- **Response:** `201 Created`

---

### 2.5 Attachment Download
Streams stored attachment binary content directly with safe headers.
- **Method:** `GET`
- **Path:** `/api/v1/communications/accounts/{accountId}/attachments/{attachmentId}/download`
- **Response:** `200 OK`
- **Response Headers:**
  - `Content-Disposition: attachment; filename="<sanitized-filename>"`
  - `Content-Type: <content-type>`
  - `Content-Length: <bytes>`

---

### 2.6 Outbound Operation Telemetry
Allows clients to inspect the status of an asynchronous outbound operation by idempotency key.
- **Method:** `GET`
- **Path:** `/api/v1/communications/accounts/{accountId}/operations/{idempotencyKey}`
- **Response:** `200 OK` (`domain.EmailOutboundOperation`)

---

## 3. Idempotency & Duplicate Prevention Guide

### 3.1 Idempotency Mechanics
Network glitches, client retries, or rapid double-clicks on the "Send" button can result in duplicated email transmissions. The communications service guarantees exactly-once transmission via client idempotency keys:

1. **Client Generation:** The frontend generates a UUID (v4) for each distinct user send action:
   ```javascript
   const idempotencyKey = crypto.randomUUID();
   ```
2. **Payload Fingerprinting:** The backend computes a deterministic SHA-256 hash of `(to_recipients, subject, body_html)`.
3. **Collision Detection:**
   - If an operation with the same `(org_id, account_id, idempotency_key)` exists with status `SUCCEEDED` and matching `payload_hash`, the backend **immediately returns the cached operation without contacting Microsoft Graph again**.
   - If the operation is currently `PROCESSING`, the backend returns `409 Conflict` (`ERR_IDEMPOTENCY_CONFLICT`) to avoid concurrent race conditions.
   - If an existing operation has a **different** payload hash, the backend returns `409 Conflict`, indicating an illegal reuse of an idempotency key.

---

## 4. Security & Sanitization Policies

### 4.1 HTML Sanitization Policy
All outbound HTML bodies are processed by `service.SanitizeHTML`:
- Elements stripped entirely: `<script>`, `<iframe>`, `<object>`, `<embed>`, `<applet>`, `<meta>`, `<link>`.
- Attributes stripped: all event handlers (`onload`, `onerror`, `onclick`, `onmouseover`, etc.).
- Attribute URLs stripped: any `href` or `src` starting with `javascript:`, `vbscript:`, or `data:text/html`.

### 4.2 Prohibited Attachment Extensions
Files matching the following extensions are rejected on both frontend and backend with `400 Bad Request` (`ERR_INVALID_ATTACHMENT_TYPE`):

| Blocked Extensions | Reason |
| :--- | :--- |
| `.exe`, `.msi`, `.dll`, `.com`, `.scr`, `.pif`, `.cpl` | Native executable binaries |
| `.bat`, `.cmd`, `.sh`, `.ps1`, `.vbs`, `.js`, `.jse`, `.hta` | Shell and scripting files |
| `.jar` | Java executable archive |

### 4.3 Size Limits
- Maximum single attachment size: **25 MB** (`26,214,400` bytes).
- Oversized attachments return `413 Payload Too Large` (`ERR_ATTACHMENT_TOO_LARGE`).

### 4.4 Filename Path Traversal Defense
Filenames undergo path normalization via `domain.SanitizeFilename`:
- Slashes and backslashes are normalized to prevent directory traversal (`../../etc/passwd` or `..\..\windows\system32\cmd.exe` becomes `passwd` or `cmd.exe`).
- Null bytes (`\x00`) are stripped.
- Empty or root filenames default safely to `attachment.bin`.

---

## 5. Troubleshooting & Runbook

### 5.1 Error Code Reference

| Error Code | HTTP Status | Root Cause | Resolution |
| :--- | :--- | :--- | :--- |
| `ERR_INVALID_RECIPIENT` | 400 | Recipient list is empty, contains non-RFC 5322 characters, or contains CRLF injection. | Verify email address format in the To/Cc field. Remove trailing commas or newlines. |
| `ERR_EMPTY_BODY` | 400 | Both subject and body were submitted empty. | Provide either a subject or email message body text. |
| `ERR_INVALID_ATTACHMENT_TYPE` | 400 | Attachment has an executable extension or disallowed MIME type. | Compress files into `.zip` if valid non-executable code or remove executable. |
| `ERR_ATTACHMENT_TOO_LARGE` | 413 | Attachment exceeds 25 MB. | Share file via secure cloud link (e.g. OneDrive / SharePoint) rather than inline email attachment. |
| `ERR_IDEMPOTENCY_CONFLICT` | 409 | Operation is currently in flight or idempotency key was reused with different email content. | Wait 5 seconds for in-flight send to complete, or generate a fresh UUID for new emails. |
| `ERR_PROVIDER_SEND_FAILED` | 502 | Microsoft Graph returned an error during transmission. | Check provider error details. Check mailbox sending quota and Entra app consent. |
| `ERR_TOKEN_EXPIRED` | 401 | OAuth refresh token is revoked or expired. | Direct user to Connected Accounts page to re-authenticate the mailbox. |

---

### 5.2 Common Operational Scenarios

#### Scenario 1: User Reports "Failed to Send Email"
1. Check `comm_outbound_operations` for the tenant:
   ```sql
   SELECT id, status, operation_type, error_message, updated_at
   FROM comm_outbound_operations
   WHERE account_id = <account_id>
   ORDER BY id DESC LIMIT 5;
   ```
2. If `error_message` indicates `AADSTS500133: Assertion is not within its valid time range` or token refresh failure, the user's refresh token has expired or credentials were reset in Microsoft Entra. Direct the user to **Settings -> Connected Accounts** and click **Connect Outlook** to renew authorization.

#### Scenario 2: Investigating Duplicate Email Reports
1. Verify if multiple records exist in `comm_outbound_operations` with distinct `idempotency_key` values:
   ```sql
   SELECT idempotency_key, created_at, status, provider_message_id
   FROM comm_outbound_operations
   WHERE account_id = <account_id> AND subject = '<email_subject>'
   ORDER BY id DESC;
   ```
2. If the frontend generated different keys for rapid clicks, ensure client form submission debounce and button disabled states are functioning.

#### Scenario 3: Large File Upload Handling
If attachments between 10MB and 25MB occasionally timeout on poor networks:
- Verify client connection timeout settings.
- Check reverse proxy (Nginx / ALB) `client_max_body_size` configuration (recommended setting: `35M` to allow Base64 overhead).

