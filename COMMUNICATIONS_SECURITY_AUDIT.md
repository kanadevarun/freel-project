# COMMUNICATIONS_SECURITY_AUDIT.md
# LogisticsHQ Communications Workspace — Complete Security, Privacy & Multi-Tenant Audit

**Document Status:** Complete (Phase 0 Audit)  
**Date:** November 14, 2026  
**Module:** `backend/internal/communications/`, `frontend/src/pages/dashboard/Communications/`  
**Classification:** Confidential — Freight OS Security Architecture  

---

## 1. Executive Summary

LogisticsHQ operates a multi-tenant Freight Forwarding SaaS platform where multiple independent logistics enterprises ("Organizations") share computational, database, and AI infrastructure. Within each tenant organization, individual logistics operators (sales reps, operations agents, pricing coordinators, and executives) connect business mailboxes via Microsoft Graph (Exchange Online) and Google Workspace (Gmail).

Because freight emails routinely contain confidential commercial agreements, proprietary rate sheets, bills of lading, customer identities, and sensitive trade lane pricing, **multi-tenant isolation** and **mailbox privacy** are paramount.

This audit evaluates the complete security posture of Tasks 10–15 Communications architecture across:
1. Authentication, token verification, and tenant context extraction.
2. Mailbox authorization (`PRIVATE`, `SHARED_TEAM`, `ORGANIZATION`).
3. OAuth 2.0 PKCE, token storage, and credential encryption at rest.
4. Database scoping and repository query isolation.
5. Inbound/outbound email sanitization and attachment streaming.
6. AI prompt injection, extraction guardrails, and context isolation.
7. CRM timelines, RFQ associations, and background synchronization jobs.

---

## 2. Existing Security Architecture

### 2.1 Authentication & Context Binding
- **JWT Verification:** All endpoints under `/api/v1/communications` are gated by `authGuard.RequireAuth` (Cognito RS256 JWT validation).
- **Tenant Context:** Requests carry a trusted `middleware.UserContext` extracted from verified JWT claims:
  - `UserID` (`int64`): Unique primary key of the authenticated employee.
  - `OrgID` (`int64`): Unique primary key of the tenant Freight Forwarder enterprise.
  - `Role` (`string`): Assigned organizational role (e.g. `SUPER_ADMIN`, `ADMIN`, `SALES`, `OPERATIONS`, `PRICING`).
- **No Client Spoofing:** Server handlers strictly read `userCtx.OrgID` and `userCtx.UserID` from request context. Client-provided `org_id` in headers or body parameters is explicitly ignored.

### 2.2 Mailbox Visibility & Policy Evaluation
LogisticsHQ defines three visibility tiers in `domain.EmailAccount`:
```go
const (
    AccessLevelPrivate      = "PRIVATE"
    AccessLevelSharedTeam   = "SHARED_TEAM"
    AccessLevelOrganization = "ORGANIZATION"
)
```
- **Policy Enforcement Method:** `AuthorizeAccountAccess(ctx, accountID, action ActionType)`:
  - **PRIVATE:** Only `account.UserID == userCtx.UserID` may read, send, or manage emails. Super Admins may disconnect an orphaned mailbox, but **cannot** read or send private correspondence.
  - **SHARED_TEAM:** Restricted to users possessing an organizational role specified in `account.AllowedRoles`, or Super Admins.
  - **ORGANIZATION:** Accessible to any authenticated member sharing the same `OrgID`.
  - **Cross-Tenant Guard:** Returns `ErrAccountNotFound` (HTTP 404) if `account.OrgID != userCtx.OrgID`, preventing tenant existence enumeration.

### 2.3 Cryptography & Token Protection
- **Cipher:** `service.TokenCipher` provides authenticated **AES-256-GCM** encryption for OAuth access tokens, refresh tokens, and webhook secrets.
- **Key Derivation:** Cryptographic keys are derived using **SHA-256** from environment variables (`COMMUNICATIONS_ENCRYPTION_KEY` or `MAILBOX_ENCRYPTION_KEY`).
- **Nonce Randomness:** A 12-byte cryptographically secure random nonce (`crypto/rand`) is prepended to each ciphertext.
- **Zero Token Leakage:** Sensitive fields (`access_token_encrypted`, `refresh_token_encrypted`, `oauth_scopes`) carry `json:"-"` struct tags and are stripped before API serialization.

### 2.4 OAuth 2.0 PKCE Implementation
- **RFC 7636 PKCE:** Both Gmail and Microsoft Graph implement `code_challenge_method=S256` using 32 random bytes (43-character Base64URL verifier).
- **Atomic State Store:** `graph.MemoryStateStore` stores authorization requests with a 15-minute TTL.
- **One-Time Consumption:** `Consume(stateToken)` retrieves and deletes the state record in a single atomic transaction, preventing replay attacks and OAuth CSRF.

---

## 3. Data-Flow Architecture

```mermaid
flowchart TD
    subgraph Client ["Frontend User Agent"]
        BrowserUI["React Dashboard / Email Workspace"]
    end

    subgraph API_Gateway ["Security Gateway & Middleware"]
        JWTGuard["AuthGuard (Cognito RS256)"]
        UserCtx["UserContext (OrgID, UserID, Role)"]
        CommRouter["Chi Router /api/v1/communications"]
    end

    subgraph Service_Boundary ["Communications Service Layer"]
        AuthAcc["AuthorizeAccountAccess() Policy"]
        CommSvc["CommunicationsService"]
        OutboundSvc["Outbound Email & Draft Service"]
        AITriage["AI Triage & RFQ Extraction Service"]
        TokenCipher["AES-256-GCM TokenCipher"]
    end

    subgraph Storage ["Database & File Vault"]
        MySQL[("MySQL Relational Schema (org_id Scoped)")]
        LocalDisk[("Attachment Vault (Sanitized StoragePath)")]
    end

    subgraph External ["External Providers"]
        GraphAPI["Microsoft Graph (OAuth 2.0 / Deltas)"]
        GmailAPI["Google Workspace Gmail (OAuth 2.0 / Deltas)"]
        AISidecar["Python AI Sidecar (LangGraph / Ollama)"]
    end

    BrowserUI -->|JWT Bearer Token| JWTGuard
    JWTGuard -->|Validate Claims| UserCtx
    UserCtx --> CommRouter
    CommRouter --> CommSvc

    CommSvc --> AuthAcc
    AuthAcc -->|Check OrgID & AccessLevel| MySQL

    CommSvc -->|Encrypt/Decrypt Tokens| TokenCipher
    TokenCipher -->|OAuth Requests| GraphAPI
    TokenCipher -->|OAuth Requests| GmailAPI

    OutboundSvc -->|Sanitize HTML| CommSvc
    CommSvc -->|Download Attachment| LocalDisk

    AITriage -->|Structured Schema| AISidecar
    AISidecar -->|Logistics Intent & Entities| AITriage
    AITriage -->|Store Insight| MySQL
```

---

## 4. Identified Vulnerabilities & Security Gaps

| ID | Title | Severity | Impacted Area | File & Line |
|---|---|---|---|---|
| **VULN-01** | Mailbox Privacy Bypass in AI Insights Endpoints | **HIGH** | AI Insights API | `handler.go:1364`, `ai_triage.go:252` |
| **VULN-02** | Unauthorized RFQ Creation from Private Mailbox Insights | **HIGH** | RFQ Creation API | `ai_triage.go:289` |
| **VULN-03** | Mailbox Privacy Bypass in CRM Associations Linkage | **HIGH** | CRM Association API | `service.go:380-450` |
| **VULN-04** | Subject & Team Mailbox Leak in CRM Timeline Previews | **HIGH** | CRM Timelines | `service.go:510-545` |
| **VULN-05** | Missing Mailbox Authorization on Shipment Change Review | **MEDIUM** | Shipment Changes API | `service.go:860-910` |
| **VULN-06** | Inbound Email HTML Sanitization Defense-in-Depth | **MEDIUM** | Ingestion & Storage | `delta_sync.go:135` |
| **VULN-07** | Storage Directory Boundary Enforcement on Attachments | **MEDIUM** | Attachment Vault | `outbound.go:720` |
| **VULN-08** | Unauthenticated Gmail Webhook Push Ingestion | **LOW** | Webhook Telemetry | `webhook_handler.go:160` |

---

### Detailed Vulnerability Analysis

#### VULN-01 (HIGH) — Mailbox Privacy Bypass in AI Insights Endpoints
- **Description:** `GET /api/v1/communications/threads/{threadId}/insights` calls `aiTriage.GetThreadInsights(ctx, userCtx.OrgID, threadID)`. While `userCtx.OrgID` is enforced against `comm_ai_insights.org_id`, the handler does not verify whether `threadId` belongs to an email account accessible by `userCtx.UserID`.
- **Exploitation:** If Operator B in Organization 1 knows or guesses `threadID` of Operator A's `PRIVATE` mailbox in Organization 1, Operator B can inspect the full AI classification, extracted freight details, cargo quantities, and clarification drafts.
- **Fix:** Resolve `thread.AccountID` and call `s.AuthorizeAccountAccess(ctx, thread.AccountID, ActionRead)` before returning AI insights.

#### VULN-02 (HIGH) — Unauthorized RFQ Creation from Private Mailbox Insights
- **Description:** `POST /api/v1/communications/insights/{id}/create-rfq` invokes `aiTriage.CreateRFQFromInsight(ctx, orgID, userID, insightID, input)`. The method creates an RFQ and associates it with `insight.ThreadID` without validating whether `userID` has `ActionWrite` permission on the mailbox that received the original email.
- **Exploitation:** An unauthorized employee can trigger official RFQ creation from private executive or confidential communications.
- **Fix:** Fetch the parent insight, lookup `accountID`, and enforce `AuthorizeAccountAccess(ctx, insight.AccountID, ActionWrite)` before mutating RFQ tables.

#### VULN-03 (HIGH) — Mailbox Privacy Bypass in CRM Associations Linkage
- **Description:** `AssociateLead`, `AssociateCustomer`, `AssociateRFQ`, `RemoveLeadAssociation`, and `GetCRMContext` in `service.go` check `thread.OrgID == userCtx.OrgID`, but omit calling `AuthorizeAccountAccess(ctx, thread.AccountID, ActionWrite)`.
- **Exploitation:** An employee can link or unlink another user's private email conversations to public CRM records.
- **Fix:** Look up `thread.AccountID` and verify `AuthorizeAccountAccess(ctx, thread.AccountID, ActionWrite)`.

#### VULN-04 (HIGH) — Subject & Team Mailbox Leak in CRM Timeline Previews
- **Description:** `redactRestrictedThreads()` only checks `AccessLevelPrivate && account.UserID != userID`. If restricted, it sets `t.Snippet = "[Private Mailbox — Access Restricted]"`, but leaves `t.Subject`, `t.SenderEmail`, and `t.LastMessageAt` intact. Furthermore, it does not evaluate `SHARED_TEAM` role restrictions.
- **Exploitation:** Employees outside an authorized team can observe confidential subjects (e.g. "Confidential Bid Proposal", "Executive Inquiry") on customer timelines.
- **Fix:** Redact `t.Subject` to `"[Private Conversation]"`, mask sender addresses, and evaluate `account.CanAccess(userCtx.UserID, userCtx.Role)` for both `PRIVATE` and `SHARED_TEAM` mailboxes.

#### VULN-05 (MEDIUM) — Missing Mailbox Authorization on Shipment Change Review
- **Description:** `GetThreadShipmentChanges` and `ApproveShipmentChange` verify `org_id`, but do not verify whether the operator has access to the mailbox that originated the change proposal.
- **Fix:** Enforce `AuthorizeAccountAccess` on the thread's mailbox prior to listing or approving shipment changes.

#### VULN-06 (MEDIUM) — Inbound Email HTML Sanitization Defense-in-Depth
- **Description:** Inbound emails ingested via `DeltaSynchronizer.SyncFolder` store raw HTML from Microsoft/Google directly into `comm_messages.body_html`. Although the React frontend applies DOMParser-based sanitization in `MessageReaderColumn.jsx`, backend storage should sanitize HTML upon ingestion to protect against future non-browser consumers or exported reports.
- **Fix:** Apply `SanitizeHTML(*msg.BodyHTML)` in `delta_sync.go` before database insertion.

#### VULN-07 (MEDIUM) — Storage Directory Boundary Enforcement on Attachments
- **Description:** `DownloadAttachment` checks `!strings.Contains(cleanPath, "..")`, but does not verify that `cleanPath` is strictly anchored inside `storageDir`. An absolute path stored in `comm_attachments.storage_path` could theoretically point to arbitrary files.
- **Fix:** Enforce `strings.HasPrefix(cleanPath, filepath.Clean(s.storageDir))` or resolve paths relative to the storage directory.

#### VULN-08 (LOW) — Unauthenticated Gmail Webhook Push Ingestion
- **Description:** `HandleGmailWebhook` receives Pub/Sub push notifications and looks up accounts by email without verifying an authorization header or shared secret token.
- **Fix:** Add an optional/configurable webhook shared secret query parameter (`?secret=...`) or bearer token check matching `COMMUNICATIONS_WEBHOOK_SECRET`.

---

## 5. Existing Protections Assessment

| Security Layer | Status | Verification Summary |
|---|---|---|
| **JWT Verification** | **VERIFIED** | Enforced on all Chi `/api/v1/communications/*` endpoints via `AuthGuard.RequireAuth`. |
| **Org Context Binding** | **VERIFIED** | `userCtx.OrgID` extracted exclusively from server-verified JWT claims; client headers ignored. |
| **Mailbox AccessLevel (PRIVATE)** | **PARTIALLY VERIFIED** | Strict owner enforcement in `AuthorizeAccountAccess`. Bypassed in certain thread/insight endpoints (fixed in Task 16). |
| **Mailbox AccessLevel (SHARED_TEAM)** | **VERIFIED** | Role list match enforced; SuperAdmin has override capability. |
| **Mailbox AccessLevel (ORG)** | **VERIFIED** | Full intra-org access permitted; cross-org strictly rejected. |
| **Token Encryption (AES-GCM)** | **VERIFIED** | 256-bit AES-GCM with unique 12-byte nonce per encryption. Excluded from JSON serialization. |
| **OAuth PKCE (RFC 7636)** | **VERIFIED** | S256 code challenge with 43-character high-entropy verifier. State token single-use consumed. |
| **Outbound XSS Defense** | **VERIFIED** | Active scripts, dangerous elements, and event handlers stripped via `SanitizeHTML`. |
| **Frontend XSS Defense** | **VERIFIED** | `DOMParser` removes scripts, iframes, and inline handlers; links forced to `rel="noopener noreferrer"`. |
| **Human-in-the-Loop RFQ** | **VERIFIED** | AI never autonomously creates RFQs or sends emails; human confirmation required. |

---

## 6. Recommended Remediation Plan

1. **Service Layer Authorization Centralization:**
   - Add helper `AuthorizeThreadAccess(ctx, threadID, action ActionType) (*domain.EmailAccount, *domain.EmailThread, error)` in `service.go`.
   - Update `AssociateLead`, `AssociateCustomer`, `AssociateRFQ`, `RemoveLeadAssociation`, `RemoveCustomerAssociation`, `RemoveRFQAssociation`, `GetCRMContext`, `GetThreadShipmentChanges`, and `ApproveShipmentChange` to verify mailbox ownership.
2. **AI Triage Security Hardening:**
   - Inject `service.Service` into `AITriageService` or pass account authorization checks in `GetThreadInsights` and `CreateRFQFromInsight`.
3. **CRM Timeline Privacy Redaction:**
   - Update `redactRestrictedThreads()` to use `account.CanAccess(userCtx.UserID, userCtx.Role)` and sanitize both `Snippet` and `Subject` (`"[Private Conversation]"`).
4. **Inbound Storage Sanitization:**
   - Apply `SanitizeHTML()` in `delta_sync.go` upon message ingestion.
5. **Attachment Vault Sandbox:**
   - Validate `strings.HasPrefix(filepath.Clean(att.StoragePath), filepath.Clean(storageDir))` in `DownloadAttachment()`.
6. **Comprehensive Security Test Suite:**
   - Author at least 120 automated test cases covering positive and negative authorization matrices.
   - Run Playwright E2E security tests verifying cross-tenant and private mailbox isolation in real browser sessions.

---

## 7. Affected Files & Database Tables

### Backend Files:
- `backend/internal/communications/service/service.go`
- `backend/internal/communications/service/ai_triage.go`
- `backend/internal/communications/service/outbound.go`
- `backend/internal/communications/sync/delta_sync.go`
- `backend/internal/communications/sync/webhook_handler.go`
- `backend/internal/communications/transport/handler.go`

### Frontend Files:
- `frontend/src/pages/dashboard/Communications/components/ConversationListColumn.jsx`
- `frontend/src/pages/dashboard/Communications/components/MessageReaderColumn.jsx`
- `frontend/src/pages/dashboard/Communications/components/AiRfqInsightsCard.jsx`
- `frontend/src/components/common/CrmEmailTimeline.jsx`

### Database Tables:
- `comm_email_accounts`
- `comm_threads`
- `comm_messages`
- `comm_attachments`
- `comm_ai_insights`
- `comm_lead_associations`
- `comm_customer_associations`
- `comm_rfq_associations`
- `comm_shipment_changes`
- `comm_background_jobs`

---
*End of Phase 0 Audit Report.*

