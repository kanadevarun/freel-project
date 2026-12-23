# LOGISTICSHQ — TASK 4: MICROSOFT OUTLOOK OAUTH & GRAPH PROVIDER IMPLEMENTATION REPORT

**Document Version:** 1.0.0  
**Date:** November 9, 2026  
**Status:** COMPLETED & VERIFIED  
**Target Platform:** LogisticsHQ Enterprise Communications Workspace  
**Authentication Standard:** Microsoft Entra ID Delegated OAuth 2.0 with PKCE (RFC 7636)  
**Provider API:** Microsoft Graph API v1.0 (`https://graph.microsoft.com/v1.0`)  

---

## 1. Architecture Implemented

Task 4 establishes the production-grade **Microsoft Outlook & Microsoft Graph** integration for the standalone Communications Workspace. The implementation is cleanly separated into specialized architectural layers:

```
+---------------------------------------------------------------------------------------------------------+
|                                        Frontend Web Application                                         |
|  - ConnectedAccountsPage.jsx (/dashboard/communications/accounts)                                       |
|  - Interactive "Launch Microsoft Authorization" action with live configuration detection                |
|  - Automated URL query parameter feedback handling (?connection=success, ?connection=error)            |
|  - Untrusted HTML email body sanitization via DOMParser                                                 |
|  - communicationsService.js API client                                                                  |
+---------------------------------------------------------------------------------------------------------+
                                                     |
                                                     v
+---------------------------------------------------------------------------------------------------------+
|                                    HTTP Transport (Chi Router)                                          |
|  - GET  /api/v1/communications/oauth/{provider}/config      (configuration check)                       |
|  - GET  /api/v1/communications/oauth/{provider}/authorize   (generates PKCE challenge & state token)    |
|  - POST /api/v1/communications/oauth/{provider}/callback    (programmatic token exchange)               |
|  - GET  /api/v1/communications/oauth/{provider}/callback    (browser redirect callback from Entra)      |
|  - POST /api/v1/communications/accounts/{id}/sync-folders   (synchronizes mailbox folders)              |
|  - GET  /api/v1/communications/accounts/{id}/messages       (paginated message retrieval)               |
|  - GET  /api/v1/communications/accounts/{id}/messages/{id}  (message detail & attachments)              |
|  - POST /api/v1/communications/accounts/{id}/disconnect     (secure token purge & disconnection)        |
+---------------------------------------------------------------------------------------------------------+
                                                     |
                                                     v
+---------------------------------------------------------------------------------------------------------+
|                                  Communications Business Service Layer                                  |
|  - Enforces multi-tenant organization isolation (WHERE org_id = ?)                                      |
|  - Enforces mailbox privacy & access policies (PRIVATE, SHARED_TEAM, ORGANIZATION)                      |
|  - Serialized token refresh with sync.Map mutexes to prevent concurrent refresh race conditions         |
|  - OAuthStateStore: 32-byte cryptographic state token with 10-minute TTL and one-time consumption       |
|  - Automatic population of comm_folders upon successful mailbox connection                              |
+---------------------------------------------------------------------------------------------------------+
                         |                                                    |
                         v                                                    v
+-------------------------------------------------+  +----------------------------------------------------+
|               MySQL Repository                  |  |              Microsoft Graph Provider              |
|  - comm_accounts (tokens encrypted at rest)     |  |  - Implements provider.EmailProvider               |
|  - comm_folders                                 |  |  - RFC 7636 PKCE code exchange & token rotation    |
|  - comm_threads                                 |  |  - Resilient GraphClient with Retry-After (429)    |
|  - comm_messages                                |  |  - Exponential backoff on transient 5xx errors     |
|  - comm_attachments                             |  |  - Mandatory HTTP Header: Prefer: IdType="ImmutableId"
|  - comm_lead_associations                       |  |  - User profile (/me), folders (/mailFolders),     |
|  - comm_customer_associations                   |  |    messages (/messages), attachments               |
+-------------------------------------------------+  +----------------------------------------------------+
                         |
                         v
+-------------------------------------------------+
|            AES-256-GCM Token Cipher             |
|  - Authenticated encryption with 12-byte nonces |
|  - Tokens never logged or sent to frontend      |
+-------------------------------------------------+
```

---

## 2. OAuth Authorization Flow

The complete OAuth lifecycle strictly enforces security, CSRF protection, and authorization-code replay prevention:

```mermaid
sequenceDiagram
    autonumber
    actor User as Authenticated Dispatcher
    participant FE as LogisticsHQ Frontend
    participant API as LogisticsHQ Backend API
    participant Store as OAuthStateStore (In-Memory)
    participant Entra as Microsoft Entra ID (login.microsoftonline.com)
    participant Graph as Microsoft Graph (graph.microsoft.com)
    participant DB as MySQL (comm_accounts, comm_folders)

    User->>FE: Click "Connect Outlook"
    FE->>API: GET /api/v1/communications/oauth/microsoft/authorize
    Note over API: Validates JWT OrgID & UserID.<br/>Generates 43-char PKCE verifier & S256 challenge.<br/>Generates 64-char crypto state token.
    API->>Store: Save(stateToken, orgID, userID, verifier, TTL=10m)
    API-->>FE: Return { auth_url: "https://login.microsoftonline.com/common/..." }
    FE->>Entra: Browser redirect to Microsoft Sign-In
    User->>Entra: Authenticates & consents to delegated scopes
    Entra-->>API: Browser Redirect: GET /api/v1/communications/oauth/microsoft/callback?code=...&state=...
    API->>Store: Consume(stateToken) [Atomic: Read & Delete]
    Note over API: Replay Check: If token already consumed or expired, fail.
    API->>Entra: POST /oauth2/v2.0/token (code, code_verifier, client_id, client_secret)
    Entra-->>API: Return { access_token, refresh_token, expires_in, scope }
    API->>Graph: GET /v1.0/me (Header: Prefer: IdType="ImmutableId")
    Graph-->>API: Return { id, displayName, mail, userPrincipalName }
    Note over API: Encrypts access_token & refresh_token using AES-256-GCM.
    API->>DB: Upsert comm_accounts (status="CONNECTED", tokens=encrypted)
    API->>Graph: GET /v1.0/me/mailFolders?$top=100
    Graph-->>API: Return folder hierarchy (Inbox, Sent, Drafts, etc.)
    API->>DB: Upsert comm_folders
    API-->>FE: HTTP 307 Redirect to /dashboard/communications/accounts?connection=success&email=...
    FE-->>User: Display Success Banner & Connected Mailbox Card
```

### Flow Safety & Error Protections:
- **CSRF & Replay Prevention:** `OAuthStateStore.Consume` atomically deletes the state token upon lookup. Any attempt to replay a code exchange or submit a reused state token fails immediately with `ErrStateNotFound`.
- **Session Validation:** The user context (`orgID`, `userID`) is bound during state generation on the server and is never read or trusted from frontend request bodies.
- **Error Redirect Handling:** If a user cancels consent at Microsoft's prompt, Entra redirects with `?error=access_denied&error_description=...`. The backend callback intercepts this and redirects back to the frontend with `?connection=error&message=...` so the user receives a clean, actionable error banner.

---

## 3. Microsoft Entra Configuration Requirements

The integration supports both enterprise multi-tenant directories and single-tenant organizational installations:

- **Application Type:** Registered as a **Web application** in Microsoft Entra ID.
- **Authority:** Configurable via `MICROSOFT_AUTHORITY`:
  - `https://login.microsoftonline.com/common` (Default: supports any work/school account plus personal Outlook/Hotmail accounts).
  - `https://login.microsoftonline.com/organizations` (Work/school accounts only).
  - `https://login.microsoftonline.com/{tenant-id}` (Single-tenant dedicated corporate deployment).
- **Client Authentication:** Confidential Client flow utilizing Client Secret alongside PKCE (RFC 7636).
- **Redirect URIs:**
  - Development: `http://localhost:8080/api/v1/communications/oauth/microsoft/callback`
  - Production: `https://<api-domain>/api/v1/communications/oauth/microsoft/callback`

---

## 4. Required Permissions & Justification

The integration requests **Delegated permissions** only (never Application permissions), strictly adhering to the principle of least privilege:

| Permission | Scope Type | Justification / Operational Usage |
| :--- | :---: | :--- |
| `User.Read` | Delegated | Resolves user profile identity (`GET /v1.0/me`), primary email address, display name, and Azure Object ID. |
| `Mail.ReadWrite` | Delegated | Required to read inbox/sent folder messages, synchronize folder structures, and update read/starred status. |
| `Mail.Send` | Delegated | Required for dispatching freight rate quotes, booking confirmations, and shipping notices. |
| `offline_access` | Delegated | Required by OAuth 2.0 to issue refresh tokens for background synchronization without requiring constant re-authentication. |

---

## 5. Environment Variables

The backend application reads configuration from standard environment variables with sensible defaults:

| Variable Name | Required | Default Value | Description |
| :--- | :---: | :--- | :--- |
| `MICROSOFT_CLIENT_ID` | **Yes** | *None* | Azure application client ID GUID from Entra ID App Registration. |
| `MICROSOFT_CLIENT_SECRET` | **Yes** | *None* | Client secret value from Azure Certificates & secrets. |
| `MICROSOFT_REDIRECT_URI` | **Yes** | *None* | OAuth redirect URI matching the Azure Portal registration. |
| `MICROSOFT_AUTHORITY` | No | `https://login.microsoftonline.com/common` | Identity authority URL. |
| `MICROSOFT_SCOPES` | No | `offline_access User.Read Mail.ReadWrite Mail.Send` | Delegated permissions. |
| `MICROSOFT_GRAPH_URL` | No | `https://graph.microsoft.com/v1.0` | Base endpoint for Microsoft Graph API. |
| `COMMUNICATIONS_TOKEN_KEY` | **Yes** | Test dev key | 32-byte hex-encoded cryptographic key for AES-256-GCM token cipher. |
| `FRONTEND_URL` | No | `http://localhost:5173` | Frontend base URL for OAuth browser callback redirects. |

---

## 6. Database Changes

No destructive database changes or additional migrations were required for Task 4. The canonical migration established in Task 2 ([`138_communications_email_workspace.sql`](file:///Users/sachinwaghmare/go/src/freel-project/backend/internal/database/migrations/138_communications_email_workspace.sql)) already established all necessary columns:
- `comm_accounts.access_token_encrypted`
- `comm_accounts.refresh_token_encrypted`
- `comm_accounts.token_expires_at`
- `comm_accounts.oauth_scopes`
- `comm_accounts.provider_account_id`
- `comm_folders.provider_folder_id`, `folder_type`, `total_item_count`, `unread_item_count`
- `comm_messages.provider_message_id`, `internet_message_id`, `body_html`, `body_text`

---

## 7. API Endpoints

All endpoints are registered under `/api/v1/communications/*`:

| Method | Endpoint | Auth Required | Description |
| :--- | :--- | :---: | :--- |
| `GET` | `/oauth/{provider}/config` | JWT | Checks whether provider is configured on server (returns `{ configured: bool, provider: string }`). |
| `GET` | `/oauth/{provider}/authorize` | JWT | Generates PKCE challenge and secure state token, returning `{ auth_url: string }`. |
| `POST` | `/oauth/{provider}/callback` | JWT | Programmatic token exchange with code and state payload. |
| `GET` | `/oauth/{provider}/callback` | Public (Browser) | Browser redirect callback from Microsoft Entra; completes code exchange and redirects to frontend. |
| `GET` | `/accounts` | JWT | Lists all connected accounts accessible to the caller. |
| `GET` | `/accounts/{id}` | JWT | Retrieves single account summary (tokens stripped). |
| `POST` | `/accounts/{id}/disconnect` | JWT | Securely purges tokens and marks mailbox `DISCONNECTED`. |
| `GET` | `/accounts/{id}/folders` | JWT | Lists cached mailbox folders from database. |
| `POST` | `/accounts/{id}/sync-folders` | JWT | Directly queries Microsoft Graph and synchronizes folder tree. |
| `GET` | `/accounts/{id}/messages` | JWT | Retrieves paginated messages from Microsoft Graph. |
| `GET` | `/accounts/{id}/messages/{messageId}` | JWT | Retrieves message details and attachment metadata from Graph. |

---

## 8. Provider Implementation

The Microsoft integration implements the generic `provider.EmailProvider` interface defined in Task 2:

- **Package:** `backend/internal/communications/provider/graph/`
- **Class:** `MicrosoftGraphProvider`
- **Identifier:** `OUTLOOK`
- **Immutable Message IDs:** In Exchange Online, default message IDs change when messages are moved between folders. The `GraphClient` sends the HTTP header **`Prefer: IdType="ImmutableId"`** on every Graph request to guarantee stable, persistent IDs across folder moves.
- **Resilient HTTP Engine (`GraphClient`):**
  - **Context-Aware:** All requests respect `context.Context` cancellation and timeouts.
  - **Rate-Limiting (HTTP 429):** Automatically parses the `Retry-After` header (seconds or RFC 1123 date), pauses execution, and retries up to 3 times.
  - **Transient Errors (HTTP 500, 502, 503, 504):** Executes exponential backoff with randomized jitter.
  - **Pagination:** Recursively follows OData continuation links (`@odata.nextLink`) or `$skiptoken`.
  - **Safe Logging:** Never logs `Authorization` headers, token values, or user passwords.

---

## 9. Token Security & Encryption Approach

Token security adheres to enterprise cryptographic standards:
1. **Authenticated Encryption at Rest (AES-256-GCM):**
   - Access tokens and refresh tokens are encrypted before being written to `comm_accounts`.
   - Each encryption operation generates a unique, cryptographically random 12-byte nonce prepended to the ciphertext.
   - GCM authentication tag verification ensures tamper resistance; tampered tokens fail decryption.
2. **Key Isolation:**
   - Keys are retrieved from `COMMUNICATIONS_TOKEN_KEY` and never hardcoded in source code.
3. **Token Sanitization:**
   - Public representations (`EmailAccountSummary`) omit token fields (`json:"-"`).
   - REST API responses never return plaintext or encrypted credentials to the frontend.
4. **Serialized Refresh Engine:**
   - Access tokens expiring within 5 minutes trigger automated background refresh.
   - The service utilizes a `sync.Map` mutex per account ID (`accountRefreshMu`) to ensure that multiple concurrent API requests do not trigger parallel refresh calls against Microsoft Entra, which would cause refresh-token rotation collisions.

---

## 10. Security Controls & Privacy Governance

1. **Multi-Tenant Isolation:** Every SQL query in `repository.go` explicitly binds `WHERE org_id = ?` from the caller's validated JWT token. Cross-tenant access attempts return 404/unauthorized.
2. **Mailbox Privacy Policy:**
   - `PRIVATE`: Accessible solely to the creating user (`user_id`). Workspace administrators cannot read private emails (compliance with privacy regulations). Administrators are limited to account disconnection/cleanup.
   - `SHARED_TEAM`: Restricted to users whose role matches `allowed_roles` (or Super Admin).
   - `ORGANIZATION`: Accessible tenant-wide.
3. **Frontend Untrusted HTML Sanitization:**
   - Implemented `sanitizeEmailHtml` in [`MessageReaderColumn.jsx`](file:///Users/sachinwaghmare/go/src/freel-project/frontend/src/pages/dashboard/Communications/components/MessageReaderColumn.jsx) using the browser `DOMParser`.
   - Strips dangerous elements (`<script>`, `<object>`, `<embed>`, `<link>`, `<meta>`).
   - Strips all inline event handlers (`onclick`, `onerror`, `onload`, etc.) and `javascript:` URLs.
   - Enforces `target="_blank"` and `rel="noopener noreferrer"` on all outbound hyperlinks.

---

## 11. Test Verification & Actual Results

### 11.1. Backend Go Test Suite
Command executed:
```bash
cd backend && go test -count=1 ./internal/communications/... ./internal/database/migrations/...
```
Result:
```
ok   github.com/freel/backend/internal/communications/domain          0.500s
ok   github.com/freel/backend/internal/communications/provider/graph  1.866s
ok   github.com/freel/backend/internal/communications/repository      1.143s
ok   github.com/freel/backend/internal/communications/service         0.919s
ok   github.com/freel/backend/internal/communications/transport       1.754s
ok   github.com/freel/backend/internal/database/migrations            1.983s
```
**Outcome: 100% PASS** across all domain, graph provider, repository, service, transport, and migration suites.

#### Key Scenarios Covered in Tests:
- PKCE verifier generation (RFC 7636 length 43-128 chars, URL-safe) and S256 challenge validation (`config_test.go`).
- OAuth state generation, 10-minute expiration, and atomic one-time consumption (`state_test.go`).
- GraphClient mocked tests (`client_test.go`):
  - HTTP 200 `GetMe` with `Prefer: IdType="ImmutableId"` verification and `userPrincipalName` fallback.
  - HTTP 401 Unauthorized mapping to `ErrGraphUnauthorized`.
  - HTTP 429 Throttling with `Retry-After` header parsing and successful second attempt.
  - HTTP 503 Server Error with backoff and recovery.
  - Multi-page `GetMailFolders` following `@odata.nextLink`.
  - `GetMessages` with `$select` parameters and `$skiptoken`.
  - `GetMessageDetail` with HTML body and attachment metadata.
  - Context timeout cancellation.
- MicrosoftGraphProvider tests (`provider_test.go`):
  - Code exchange with mock token endpoint and profile query.
  - Refresh token rotation handling.
  - `invalid_grant` token error handling.
- Service OAuth Lifecycle tests (`service_oauth_test.go`):
  - `InitiateOAuth` producing secure auth URL.
  - `CompleteOAuth` consuming state, encrypting tokens, and upserting account.
  - Replay attack rejection when attempting to consume the same state twice.
- Transport tests (`handler_test.go`):
  - Status codes and envelope responses for `/oauth/{provider}/config`, `/authorize`, `/callback`.
  - Browser redirect with `?connection=success` and `?connection=error`.

### 11.2. Frontend Vitest Suite
Command executed:
```bash
cd frontend && npx vitest run src/__tests__/services/communicationsService.test.js src/__tests__/pages/Communications/
```
Result:
```
✓ src/__tests__/services/communicationsService.test.js (15 tests)
✓ src/__tests__/pages/Communications/ConnectedAccountsPage.test.jsx (6 tests)
✓ src/__tests__/pages/Communications/EmailWorkspacePage.test.jsx (3 tests)

Test Files  3 passed (3)
Tests       24 passed (24)
Duration    1.29s
```
**Outcome: 100% PASS** (24 of 24 tests passing).

### 11.3. Frontend Production Build Verification
Command executed:
```bash
cd frontend && npm run build
```
Result:
```
vite v8.0.12 building client environment for production...
✓ 3225 modules transformed.
dist/index.html                           2.95 kB │ gzip:   0.92 kB
dist/assets/index-DDW4dv8M.css        1,799.94 kB │ gzip: 275.57 kB
dist/assets/index-Gugx9CYa.js         3,838.25 kB │ gzip: 780.27 kB
✓ built in 2.51s
```
**Outcome: 100% PASS** (Zero build warnings or errors).

---

## 12. Files Created & Modified

### Files Created:
1. [`backend/internal/communications/provider/graph/config.go`](file:///Users/sachinwaghmare/go/src/freel-project/backend/internal/communications/provider/graph/config.go): Entra configuration loader and RFC 7636 PKCE generator/challenge derivations.
2. [`backend/internal/communications/provider/graph/config_test.go`](file:///Users/sachinwaghmare/go/src/freel-project/backend/internal/communications/provider/graph/config_test.go): Unit tests for PKCE and configuration URL building.
3. [`backend/internal/communications/provider/graph/state.go`](file:///Users/sachinwaghmare/go/src/freel-project/backend/internal/communications/provider/graph/state.go): OAuth state models, crypto token generation, and thread-safe `MemoryStateStore`.
4. [`backend/internal/communications/provider/graph/state_test.go`](file:///Users/sachinwaghmare/go/src/freel-project/backend/internal/communications/provider/graph/state_test.go): Unit tests for state expiration and replay prevention.
5. [`backend/internal/communications/provider/graph/client.go`](file:///Users/sachinwaghmare/go/src/freel-project/backend/internal/communications/provider/graph/client.go): Resilient Microsoft Graph HTTP client with `ImmutableId` headers, 429 throttling, and 5xx backoff.
6. [`backend/internal/communications/provider/graph/client_test.go`](file:///Users/sachinwaghmare/go/src/freel-project/backend/internal/communications/provider/graph/client_test.go): Mock server tests for GraphClient operations.
7. [`backend/internal/communications/provider/graph/provider.go`](file:///Users/sachinwaghmare/go/src/freel-project/backend/internal/communications/provider/graph/provider.go): `MicrosoftGraphProvider` implementing `provider.EmailProvider`.
8. [`backend/internal/communications/provider/graph/provider_test.go`](file:///Users/sachinwaghmare/go/src/freel-project/backend/internal/communications/provider/graph/provider_test.go): Unit tests for provider token exchange, rotation, and folder fetching.
9. [`backend/internal/communications/service/service_oauth_test.go`](file:///Users/sachinwaghmare/go/src/freel-project/backend/internal/communications/service/service_oauth_test.go): Unit tests for business service OAuth initiation, completion, and token encryption.
10. [`MICROSOFT_OUTLOOK_SETUP.md`](file:///Users/sachinwaghmare/go/src/freel-project/MICROSOFT_OUTLOOK_SETUP.md): Comprehensive Azure Entra ID registration guide.
11. [`EMAIL_TASK4_OUTLOOK_OAUTH_GRAPH_REPORT.md`](file:///Users/sachinwaghmare/go/src/freel-project/EMAIL_TASK4_OUTLOOK_OAUTH_GRAPH_REPORT.md): This report.

### Files Modified:
1. [`backend/internal/communications/service/service.go`](file:///Users/sachinwaghmare/go/src/freel-project/backend/internal/communications/service/service.go): Added `InitiateOAuth`, `CompleteOAuth`, `GetOAuthStatus`, `SyncMailboxFolders`, `GetAccountMessages`, `GetAccountMessageDetail`, and concurrency-safe `getValidAccessToken`.
2. [`backend/internal/communications/transport/handler.go`](file:///Users/sachinwaghmare/go/src/freel-project/backend/internal/communications/transport/handler.go): Registered `/oauth/*`, `/sync-folders`, and `/messages` endpoints.
3. [`backend/internal/communications/transport/handler_test.go`](file:///Users/sachinwaghmare/go/src/freel-project/backend/internal/communications/transport/handler_test.go): Added unit tests for OAuth routes and redirects.
4. [`backend/internal/server/routes.go`](file:///Users/sachinwaghmare/go/src/freel-project/backend/internal/server/routes.go): Registered `MicrosoftGraphProvider` in provider registry and mounted public OAuth browser redirect route.
5. [`frontend/src/services/communicationsService.js`](file:///Users/sachinwaghmare/go/src/freel-project/frontend/src/services/communicationsService.js): Added API client methods for OAuth status, authorization, folder sync, and messages.
6. [`frontend/src/pages/dashboard/Communications/ConnectedAccountsPage.jsx`](file:///Users/sachinwaghmare/go/src/freel-project/frontend/src/pages/dashboard/Communications/ConnectedAccountsPage.jsx): Integrated live OAuth initiation, configuration notices, and URL feedback notifications.
7. [`frontend/src/pages/dashboard/Communications/ConnectedAccountsPage.css`](file:///Users/sachinwaghmare/go/src/freel-project/frontend/src/pages/dashboard/Communications/ConnectedAccountsPage.css): Added styling for notification banners and configuration notices.
8. [`frontend/src/pages/dashboard/Communications/components/MessageReaderColumn.jsx`](file:///Users/sachinwaghmare/go/src/freel-project/frontend/src/pages/dashboard/Communications/components/MessageReaderColumn.jsx): Added DOMParser sanitization for external email HTML.
9. [`frontend/src/__tests__/services/communicationsService.test.js`](file:///Users/sachinwaghmare/go/src/freel-project/frontend/src/__tests__/services/communicationsService.test.js): Added unit tests for OAuth service methods.
10. [`frontend/src/__tests__/pages/Communications/ConnectedAccountsPage.test.jsx`](file:///Users/sachinwaghmare/go/src/freel-project/frontend/src/__tests__/pages/Communications/ConnectedAccountsPage.test.jsx): Added unit tests for OAuth status, launch trigger, and disconnect flow.

---

## 13. Known Limitations

1. **Microsoft RFC 7009 Token Revocation Limitation:**
   As verified in Task 1.1, Microsoft Entra ID does not support RFC 7009 token revocation for delegated user tokens. Disconnecting an account securely purges the stored encrypted access and refresh tokens from LogisticsHQ, rendering the local connection inactive. If a user wishes to fully revoke application consent, they must do so from their Microsoft account dashboard (`myaccount.microsoft.com`).
2. **Delta Sync & Webhooks:**
   Continuous background message synchronization, delta cursor storage, and Microsoft Graph change notifications (webhooks) are intentionally deferred to Task 5 in accordance with project scoping.
3. **Outbound Sending & Upload Sessions:**
   Live email transmission and multi-part upload sessions for attachments >3MB are deferred to Task 6.

---

## 14. Manual Setup Required for Live Verification

To connect a live corporate or personal Outlook mailbox:
1. Follow the steps in [`MICROSOFT_OUTLOOK_SETUP.md`](file:///Users/sachinwaghmare/go/src/freel-project/MICROSOFT_OUTLOOK_SETUP.md) to register an Azure Entra ID app.
2. Populate `MICROSOFT_CLIENT_ID`, `MICROSOFT_CLIENT_SECRET`, and `MICROSOFT_REDIRECT_URI` in `backend/.env`.
3. Set `COMMUNICATIONS_TOKEN_KEY` to a random 32-byte hex string.
4. Launch the application and click **Connect Outlook** from `/dashboard/communications/accounts`.

---

## 15. Next Recommended Task

The natural and logical progression for the communications subsystem is:

### **TASK 5 — DELTA SYNCHRONIZATION & MICROSOFT GRAPH WEBHOOKS**
- Implement Microsoft Graph webhook subscription creation and renewal (`POST /v1.0/subscriptions`, lifetime max 4,230 minutes).
- Implement webhook endpoint with validation token handshake (`POST /api/v1/communications/webhooks/microsoft`).
- Implement asynchronous delta synchronization engine using OData `@odata.deltaLink` cursors.
- Handle delta sync HTTP 410 Gone / `resyncRequired` by falling back to full reconciliation.
- Incrementally update `comm_threads` and `comm_messages` as changes arrive from Exchange Online.

