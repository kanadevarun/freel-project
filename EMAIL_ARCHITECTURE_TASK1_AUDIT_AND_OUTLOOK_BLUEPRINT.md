# LOGISTICSHQ — TASK 1: COMPLETE EMAIL ARCHITECTURE AUDIT, LEGACY REPLACEMENT & OUTLOOK INTEGRATION BLUEPRINT

**Document Version:** 1.0.0  
**Date:** November 7, 2026  
**Status:** COMPLETE AUDIT & ARCHITECTURE BLUEPRINT  
**Target Release:** LogisticsHQ v1.0 Production Release  
**Author:** LogisticsHQ System Architecture & Communications Team  
**Scope:** Strict Audit & Architecture Design Only (No source code modification or destructive migrations in this task)

---

## 1. Executive Summary

As LogisticsHQ prepares for its first production release, a modern, resilient, enterprise-grade **Email & Communications Workspace** is required. The existing email implementation—conceived early as a lead-intake prototype—is tightly coupled to Google Gmail, lacks user-level authorization, drops non-logistics communications at the front door, lacks attachment handling, and buries email viewing and composing inside a 3,500-line Lead Detail drawer component (`LeadDetailPanel.jsx`).

This Task 1 audit establishes that:
1. **The current implementation is NOT production-ready** and should be cleanly replaced rather than patched for legacy backward compatibility.
2. **Microsoft Outlook / Microsoft 365 (via Microsoft Graph v1.0)** must be the primary, authoritative provider, architected through a provider-independent adapter layer capable of future Gmail and IMAP extensions.
3. **Email must become a first-class Communications Workspace** in the LogisticsHQ navigation hierarchy, featuring a 3-column client experience (Folders/Accounts, Conversation List, Conversation Reader/Composer) with bidirectional linking to Leads, RFQs, and Customers.
4. **Data model separation is essential:** General email message storage, threading, folder synchronization, and MIME attachments must be decoupled from CRM-specific records (`lead_interactions`), while preserving lightweight association pointers (`email_lead_associations`, `email_customer_associations`).
5. **Security and tenant boundaries must be hardened:** Delegated OAuth2 with PKCE, user-level mailbox ownership, AES-256-GCM credential encryption, strict organization partitioning, and zero secret leakage to client logs or DOM.

---

## 2. Existing Provider Integrations Audit

An exhaustive code inspection across `backend/` and `frontend/` revealed the following provider footprint:

```mermaid
graph TD
    A["Existing Codebase Providers"] --> B["Gmail (Google API v1)"]
    A --> C["Microsoft 365 / Outlook"]
    A --> D["Generic IMAP"]
    A --> E["SMTP Fallback"]
    A --> F["AWS SES (Notifications Engine)"]

    B -->|"Active (Incomplete)"| B1["OAuth2, Polling, Send API in provider.go"]
    C -->|"Empty Stub"| C1["provider.go:448 (Returns nil, No Outbound)"]
    D -->|"Empty Stub"| D1["provider.go:455 (Returns nil, No Outbound)"]
    E -->|"Embedded Fallback"| E1["provider.go:648 (PlainAuth net/smtp)"]
    F -->|"Separate Subsystem"| F1["integrations/ses_provider.go (System Alerts)"]
```

### Detailed Findings by Provider:

1. **Google Gmail API (`provider.go:63-447, 525-708`):**
   - Implemented via `GmailProvider` struct.
   - Uses `https://gmail.googleapis.com/gmail/v1/users/me/messages` (REST API).
   - Sync is strictly polling-based (1-minute background loop). No Google Cloud Pub/Sub push notifications.
   - Hardcoded OAuth scopes: `gmail.readonly`, `gmail.send`, `userinfo.email`.
   - Ignores attachments entirely: MIME parsing only extracts `text/plain` and `text/html`.
   - Ingestion drops non-logistics emails: if AI classifies an email as non-logistics, it is dropped or marked `IGNORED` without permanent inbox storage.

2. **Microsoft 365 / Outlook (`provider.go:448-454`):**
   - Exists solely as an empty dummy struct:
     ```go
     // MicrosoftProvider implements MailboxProvider for Outlook/Office365 accounts.
     type MicrosoftProvider struct{}
     func (p *MicrosoftProvider) SyncMailbox(...) error { return nil }
     ```
   - Zero authentication, zero Microsoft Graph API calls, does NOT implement `OutboundMailProvider`.
   - No Microsoft OAuth handler exists in the entire backend.

3. **Generic IMAP (`provider.go:455-460`):**
   - Exists solely as an empty dummy struct:
     ```go
     type IMAPProvider struct{}
     func (p *IMAPProvider) SyncMailbox(...) error { return nil }
     ```

4. **SMTP Sending (`provider.go:648-701`):**
   - Embedded as a fallback inside `GmailProvider.SendEmail` when the Gmail HTTP API fails.
   - Reads global environment variables (`SMTP_HOST`, `SMTP_PORT`, `SMTP_USERNAME`, `SMTP_PASSWORD`).
   - Uses standard Go `net/smtp.SendMail`.

5. **Amazon SES (`backend/internal/integrations/ses_provider.go`, `126_email_delivery_tracking.sql`):**
   - Dedicated subsystem for automated system notifications, dispatch tracking, bounces, and suppressions (`email_messages`, `email_suppressions`).
   - Used by `notifications.send_email` action (`internal/integrations/email_action.go`).
   - Completely independent from interactive mailbox synchronization. Must remain intact.

---

## 3. Existing OAuth and Account Connection Architecture

### Account Connection Flow:

```mermaid
sequenceDiagram
    autonumber
    actor Admin as Workspace User
    participant FE as EmailSettingsPage.jsx
    participant BE as Organization Handler & Service
    participant Google as Google Identity Services
    participant DB as org_connected_mailboxes

    Admin->>FE: Click "Connect Gmail Account"
    FE->>BE: GET /api/v1/organizations/mailboxes/connect/gmail
    BE->>BE: GenerateOAuthState(orgID) [HMAC-SHA256 signature]
    BE-->>FE: Return Google Auth URL with state
    FE->>Google: Redirect browser to Google Consent Screen
    Google-->>BE: Callback: GET /api/v1/organizations/mailboxes/connect/gmail/callback?code=...&state=...
    BE->>BE: ValidateOAuthState(state) [Verify OrgID & 15m expiration]
    BE->>Google: POST https://oauth2.googleapis.com/token (code exchange)
    Google-->>BE: access_token, refresh_token, expires_in, scope
    BE->>Google: GET /gmail/v1/users/me/profile (fetch email address)
    Google-->>BE: emailAddress
    BE->>BE: Encrypt tokens via AES-256-GCM (MAILBOX_ENCRYPTION_KEY)
    BE->>DB: UPSERT INTO org_connected_mailboxes (org_id, email, encrypted tokens)
    BE-->>FE: HTTP 302 Redirect to /dashboard/settings/email-settings?oauth=success
```

### Critical Architectural Defects in Existing Connection Model:
1. **No User Ownership:** `org_connected_mailboxes` stores `org_id` but has **no `user_id` foreign key**. Every mailbox connected belongs to the organization as a whole. Any user in the tenant can read, send from, or disconnect any mailbox.
2. **Missing Delegated Security:** Personal executive mailboxes cannot be kept private from operational staff.
3. **No Revocation Handling:** Disconnecting a mailbox (`POST /api/v1/organizations/mailboxes/{id}/disconnect`) merely updates `status = 'DISCONNECTED'`. It never revokes the refresh token at the identity provider, leaving active grants orphaned.
4. **Custom State Generation in Service Layer:** State tokens are generated using custom HMAC hashing directly inside `organization/provider.go:464` rather than using a centralized OAuth token manager.

---

## 4. Incoming Email Lifecycle Trace

```mermaid
flowchart TD
    T["1-Minute Ticker (MailboxSyncWorker)"] --> Q["Query org_connected_mailboxes (provider=GMAIL, status!=DISCONNECTED)"]
    Q --> L["Acquire in-memory Mutex Lock per Mailbox ID"]
    L --> D["Decrypt Access & Refresh Tokens in Memory"]
    D --> R{"Token Expired?"}
    R -- Yes --> Ref["Google Token Refresh & Update Encrypted DB Record"]
    R -- No --> Fetch["Fetch Gmail Messages (GET /messages?q=label:INBOX)"]
    Ref --> Fetch
    Fetch --> Det["Fetch Full Message Details (GET /messages/{id}?format=full)"]
    Det --> Parse["Extract Headers, Decode Body, Skip Sent-By-Self"]
    Parse --> Ingest["Callback: leadsBL.ProcessInboundEmail()"]
    
    subgraph Leads_Coupling["Tightly Coupled Leads Ingestion"]
        Ingest --> F1{"Blacklist / Spam Check"}
        F1 -- Blacklisted --> Drop1["Drop Email (Return IGNORED)"]
        F1 -- Clean --> F2{"AI Logistics Classifier"}
        F2 -- Non-Logistics --> Drop2["Drop Email (Return IGNORED)"]
        F2 -- Logistics --> Dup{"Check RawEmailID in lead_interactions"}
        Dup -- Exists --> Idem["Mark Idempotent & Skip"]
        Dup -- New --> Match{"Thread & RFC Message-ID Match"}
        Match -- Matched --> LinkLead["Link to Existing Lead"]
        Match -- Unmatched --> CreateLead["Auto-Create Brand New Lead!"]
        LinkLead --> SaveInter["Insert into lead_interactions"]
        CreateLead --> SaveInter
        SaveInter --> AISidecar["Enqueue EMAIL_PARSE task to Python Sidecar"]
    end
```

### Critical Architectural Flaws:
- **Destructive Filtering:** Legitimate operational, financial, or vendor communications that fail the AI logistics prompt are discarded with `status = 'IGNORED'`. The user cannot view them in LogisticsHQ.
- **Forced Lead Creation:** Unmatched emails automatically generate new Lead entities (`spec.Lead`) with company name `Inbound Lead (<email>)`. Spam or vendor inquiries pollute the sales CRM.
- **No Independent Mailbox Repository:** If an email is not associated with a lead, it cannot exist in the system.

---

## 5. Outgoing Email Lifecycle Trace

### Outbound Trigger Points:
1. `POST /api/v1/leads/{id}/interactions/reply` (`email_handler.go:617`).
2. `POST /api/v1/leads/drafts/{id}/approve` (`email_handler.go:488`).
3. Automated clarification sender `SendClarificationEmail` (`leads/bl.go:1034`).

### Execution Trace:
1. **Mailbox Resolution:**
   - Heuristic 1: Matches connected mailbox matching the inbound message's recipient address.
   - Heuristic 2: Primary mailbox (`is_primary = true`).
   - Heuristic 3: First available mailbox in organization.
   - *Failure Mode:* If no Gmail mailbox is connected, falls back to a simulated outbox (`dispatched via safe outbox simulation`), generating dummy IDs without user alert.
2. **Payload Construction:**
   - Injects `Re: ` into subject.
   - Generates synthetic RFC Message-ID: `<unixnano.email@freel-platform.local>`.
   - Constructs RFC 822 MIME payload in memory.
   - Embeds `In-Reply-To` and `References` headers for threading.
3. **Dispatch:**
   - Base64URL encodes payload.
   - Transmits to `POST https://gmail.googleapis.com/gmail/v1/users/me/messages/send`.
   - On HTTP failure, attempts fallback to `net/smtp.SendMail`.
4. **Persistence & Activity:**
   - Inserts record into `lead_interactions` (`direction = 'OUTBOUND'`).
   - Inserts row into `activities` table (`type = 'EMAIL_OUTBOUND_SENT'`).
   - Sets draft status to `SENT`.

---

## 6. Existing Thread and Message Models

Currently, **no standalone email tables exist**. Email storage is overloaded onto `lead_interactions`:

```sql
-- Existing Overloaded Table: lead_interactions (from 013c, 013d, 013e, 035, 036, 037, 038)
CREATE TABLE lead_interactions (
    id                      BIGSERIAL PRIMARY KEY,
    org_id                  BIGINT NOT NULL REFERENCES organizations(id),
    lead_id                 BIGINT NOT NULL REFERENCES leads(id),
    channel                 VARCHAR(50) NOT NULL,      -- 'EMAIL'
    direction               VARCHAR(10) NOT NULL,      -- 'INBOUND' | 'OUTBOUND'
    subject                 VARCHAR(500),
    content                 TEXT NOT NULL,
    raw_email_id            VARCHAR(255),              -- Gmail Message ID
    thread_id               VARCHAR(255),              -- Gmail Thread ID
    sentiment               VARCHAR(50),
    intent                  VARCHAR(50),
    linked_rfq_id           BIGINT REFERENCES rfqs(id),
    ai_confidence           INT DEFAULT 0,
    created_at              TIMESTAMPTZ DEFAULT NOW(),
    ai_summary              TEXT,
    drafted_reply           TEXT,
    parent_interaction_id   BIGINT REFERENCES lead_interactions(id),
    partial_rfq_context     JSONB DEFAULT '{}',
    rfc_message_id          VARCHAR(255),              -- RFC 822 Message-ID
    in_reply_to             VARCHAR(255),              -- RFC 822 In-Reply-To
    references_header       TEXT,                      -- RFC 822 References
    sender                  VARCHAR(255),              -- From Header
    recipients              TEXT,                      -- To Header
    cc_recipients           TEXT,                      -- Cc Header
    mailbox_id              BIGINT REFERENCES org_connected_mailboxes(id),
    status                  VARCHAR(50) DEFAULT 'SENT',
    retry_count             INT NOT NULL DEFAULT 0,
    last_retry_at           DATETIME NULL,
    last_error              TEXT NULL
);
```

### Consequences of This Modeling:
- Cannot represent standard email folders (`Inbox`, `Sent Items`, `Drafts`, `Archive`, `Trash`).
- Cannot track read/unread status independently from lead workflow status.
- Cannot store file attachments.
- CC and BCC recipients are stored as flat unindexed text strings.
- All email queries require joining or filtering the CRM `leads` table.

---

## 7. Existing Lead Conversation UI Implementation

In the frontend, email functionality is entirely housed within [`frontend/src/pages/dashboard/Leads/LeadDetailPanel.jsx`](file:///Users/sachinwaghmare/go/src/freel-project/frontend/src/pages/dashboard/Leads/LeadDetailPanel.jsx):
- Spans **3,500 lines of code**.
- Contains:
  - An inline email thread browser grouping interactions by `thread_id` (lines 408–452).
  - Quoted text expand/collapse formatting logic (`EmailContentFormatter`, lines 46–147).
  - Full email reply composer with fields for `from`, `to`, `cc`, `subject`, and `body` (lines 2940–3065).
  - Quick reply floating action bar (lines 3072–3135).
  - Draft saving, loading, approval, and rejection hooks (lines 526–640).
  - Outbound interaction retry action buttons (lines 3408–3435).

This structure violates single-responsibility design: viewing customer emails requires opening the Lead Management page, locating the lead, opening a side drawer, switching to the "Emails" tab, and scrolling through interaction cards.

---

## 8. Complete Dependency Map

```mermaid
graph TD
    subgraph Frontend_Layer["Frontend Layer"]
        ESP["EmailSettingsPage.jsx"]
        LDP["LeadDetailPanel.jsx (Emails Tab)"]
        LP["LeadsPage.jsx"]
        Outreach["OutreachPage.jsx"]
    end

    subgraph Transport_Routes["API Routes (server/routes.go)"]
        R_OAuth["/api/v1/organizations/mailboxes/connect/gmail/*"]
        R_Mailbox["/api/v1/organizations/mailboxes/*"]
        R_Interactions["/api/v1/leads/{id}/interactions/*"]
        R_InboundMock["/api/v1/emails/inbound"]
    end

    subgraph Service_Layer["Backend Service Layer"]
        OrgHandler["organization/handler.go"]
        OrgService["organization/service.go"]
        LeadsEmailHandler["leads/email_handler.go"]
        LeadsBL["leads/bl.go"]
        SyncWorker["jobs/mailbox_sync_worker.go"]
        GmailProv["organization/provider.go (GmailProvider)"]
    end

    subgraph Data_Layer["Database Tables"]
        T_Mailbox["org_connected_mailboxes"]
        T_OrgSettings["org_email_settings"]
        T_Interactions["lead_interactions"]
        T_Drafts["lead_email_drafts"]
        T_Leads["leads"]
    end

    subgraph External_Systems["External Systems"]
        GoogleAPI["Google Gmail REST API"]
        Sidecar["Python AI Sidecar (/internal/sales/callback)"]
    end

    ESP --> R_OAuth & R_Mailbox
    LDP --> R_Interactions
    R_OAuth & R_Mailbox --> OrgHandler --> OrgService
    R_Interactions --> LeadsEmailHandler --> LeadsBL
    R_InboundMock --> LeadsEmailHandler
    SyncWorker --> GmailProv --> GoogleAPI
    SyncWorker --> LeadsBL
    OrgService --> GmailProv
    OrgService --> T_Mailbox & T_OrgSettings
    LeadsBL --> T_Interactions & T_Drafts & T_Leads
    LeadsBL --> Sidecar
```

---

## 9. Legacy Removal Assessment

Because LogisticsHQ is pre-release, we recommend a clean excision of the legacy email prototype in Task 2.

| Exact File / Table | Current Purpose | Depending Components | Safe to Delete? | Replacement Component | Cleanup / Migration Notes |
| :--- | :--- | :--- | :---: | :--- | :--- |
| `backend/internal/organization/provider.go` | Gmail API client, OAuth state generator, empty Microsoft/IMAP stubs | `organization/service.go`, `jobs/mailbox_sync_worker.go` | **YES** | New `communications/provider/` adapter hierarchy | Remove completely. Zero dependencies outside email. |
| `backend/internal/organization/gmail_sync_test.go` | Unit tests for old Gmail provider | Test runner | **YES** | Provider test suite for Microsoft Graph & unified adapter | Delete file. |
| `backend/internal/organization/mailbox_test.go` | Old mailbox CRUD tests | Test runner | **YES** | Communications account service tests | Replace with new account management tests. |
| `backend/internal/jobs/mailbox_sync_worker.go` | 1-minute Gmail polling loop | `server/server.go` initialization | **YES** | New `communications/sync/` worker with Delta Sync | Safe to replace entirely. |
| `backend/internal/leads/email_handler.go` | Inbound mock webhook, lead reply/draft endpoints | `server/routes.go`, `LeadDetailPanel.jsx` | **PARTIAL** | Core email actions move to `communications/transport/` | Retain non-email lead handlers; remove email send/reply/draft endpoints. |
| `table: org_connected_mailboxes` | Stores Gmail tokens and sync cursor | `organization/repository.go` | **YES** | `email_accounts` | Drop or migrate cleanly. |
| `table: org_email_settings` | 3 legacy Boolean flags | `organization/repository.go` | **YES** | `email_account_settings` | Safe to drop. |
| `table: lead_email_drafts` | Draft table tied to lead interaction | `leads/dl.go`, `LeadDetailPanel.jsx` | **YES** | Standard `email_messages` with `is_draft = true` | Drop table. |
| `lead_interactions (email columns)` | RFC headers, raw email ID, mailbox ID | `leads/dl.go`, `leads/bl.go` | **MIGRATE** | `email_messages` + `email_lead_associations` | Retain `lead_interactions` for CRM activities, drop email protocol columns. |
| `frontend/src/pages/dashboard/Settings/EmailSettingsPage.jsx` | Old Gmail mailbox connection settings | `App.jsx`, Sidebar | **YES** | `/dashboard/communications/accounts` | Replace with new Connected Accounts management view. |
| `frontend/src/pages/dashboard/Leads/LeadDetailPanel.jsx (Emails Tab)` | 3,500-line embedded email composer & thread viewer | `LeadsPage.jsx` | **REFACTOR** | Embedded summary stream with deep link to Email Workspace | Remove lines 2900–3200 composer, replace with lightweight stream. |
| Env vars: `GOOGLE_CLIENT_ID`, `GOOGLE_CLIENT_SECRET`, `GOOGLE_REDIRECT_URI` | Google OAuth credentials | `config/config.go` | **YES** | Microsoft Entra ID env vars (`MICROSOFT_CLIENT_ID`, etc.) | Deprecate in `.env.example`. |

---

## 10. New Provider-Independent Email Architecture

```mermaid
graph TD
    subgraph Communications_Module["internal/communications/"]
        subgraph Transport_Layer["Transport / API Layer"]
            HTTP["REST Handlers (Chi Router)"]
            Webhook["Microsoft Graph Webhook Receiver"]
        end

        subgraph Service_Layer["Domain Service Layer"]
            AccountSvc["Account & Credentials Service"]
            MailboxSvc["Mailbox & Folder Service"]
            SyncEngine["Delta Synchronization Engine"]
            OutboundSvc["Outbound Email & MIME Service"]
            AssociationSvc["CRM Lead & Customer Association Service"]
        end

        subgraph Provider_Abstraction["Provider Abstraction Layer"]
            AdapterIntf["EmailProvider Interface"]
            Registry["Provider Registry"]
            GraphAdapter["Microsoft Graph Provider (v1.0)"]
            FutureGmail["Future Gmail Provider"]
            FutureIMAP["Future IMAP/SMTP Provider"]
        end

        subgraph Storage_Layer["Repository Layer"]
            AccountRepo["Account Repository"]
            MessageRepo["Message & Thread Repository"]
            AttachmentRepo["Attachment Storage (S3 / Local Encrypted)"]
            SyncRepo["Sync State & Checkpoints"]
            AssocRepo["Lead/Customer Association Repository"]
        end
    end

    HTTP --> AccountSvc & MailboxSvc & OutboundSvc & AssociationSvc
    Webhook --> SyncEngine
    SyncEngine --> AdapterIntf
    OutboundSvc --> AdapterIntf
    AdapterIntf --> Registry
    Registry --> GraphAdapter & FutureGmail & FutureIMAP
    AccountSvc --> AccountRepo
    MailboxSvc --> MessageRepo
    SyncEngine --> SyncRepo & MessageRepo
    AssociationSvc --> AssocRepo
```

### Provider Interface Specification (`internal/communications/provider/interface.go`):

```go
package provider

import (
	"context"
	"io"
	"time"

	"github.com/freel/backend/internal/communications/domain"
)

// EmailProvider defines the standard contractual capabilities required of any email provider.
type EmailProvider interface {
	// ID & Capability
	ProviderCode() domain.ProviderCode // "OUTLOOK", "GMAIL", etc.

	// Authentication & Identity
	GetAuthorizationURL(ctx context.Context, state string, redirectURI string) (string, error)
	ExchangeCode(ctx context.Context, code string, redirectURI string) (*domain.OAuthTokenBundle, error)
	RefreshToken(ctx context.Context, refreshToken string) (*domain.OAuthTokenBundle, error)
	RevokeToken(ctx context.Context, token string) error
	GetAuthenticatedUserProfile(ctx context.Context, accessToken string) (*domain.UserProfile, error)

	// Folder Operations
	ListFolders(ctx context.Context, account *domain.EmailAccount) ([]domain.EmailFolder, error)

	// Synchronization & Messages
	SyncDeltaMessages(ctx context.Context, account *domain.EmailAccount, folder *domain.EmailFolder, deltaCursor string) (*domain.DeltaSyncResult, error)
	GetMessage(ctx context.Context, account *domain.EmailAccount, providerMessageID string) (*domain.EmailMessage, error)
	GetThreadMessages(ctx context.Context, account *domain.EmailAccount, providerThreadID string) ([]domain.EmailMessage, error)

	// Outbound Dispatch
	SendMail(ctx context.Context, account *domain.EmailAccount, draft *domain.OutboundDraft) (*domain.SendResult, error)
	ReplyMail(ctx context.Context, account *domain.EmailAccount, parentMessageID string, draft *domain.OutboundDraft, replyAll bool) (*domain.SendResult, error)
	ForwardMail(ctx context.Context, account *domain.EmailAccount, parentMessageID string, draft *domain.OutboundDraft) (*domain.SendResult, error)

	// Attachments
	DownloadAttachment(ctx context.Context, account *domain.EmailAccount, providerMessageID string, providerAttachmentID string) (io.ReadCloser, *domain.AttachmentMetadata, error)
	UploadAttachment(ctx context.Context, account *domain.EmailAccount, providerMessageID string, att *domain.AttachmentUpload) (*domain.UploadedAttachmentInfo, error)

	// Push Change Subscriptions / Webhooks
	CreateSubscription(ctx context.Context, account *domain.EmailAccount, webhookURL string, clientState string) (*domain.SubscriptionInfo, error)
	RenewSubscription(ctx context.Context, account *domain.EmailAccount, subscriptionID string) (time.Time, error)
	DeleteSubscription(ctx context.Context, account *domain.EmailAccount, subscriptionID string) error
}
```

---

## 11. New Shared Email Domain Models

Located in `backend/internal/communications/domain/models.go`:

```go
package domain

import (
	"time"
)

type ProviderCode string

const (
	ProviderOutlook ProviderCode = "OUTLOOK"
	ProviderGmail   ProviderCode = "GMAIL"
)

type MailboxAccessLevel string

const (
	AccessPrivate      MailboxAccessLevel = "PRIVATE"       // Only owner user can read/send
	AccessSharedTeam   MailboxAccessLevel = "SHARED_TEAM"   // Designated team members
	AccessOrganization MailboxAccessLevel = "ORGANIZATION"  // Entire org
)

type FolderType string

const (
	FolderInbox   FolderType = "INBOX"
	FolderSent    FolderType = "SENT"
	FolderDrafts  FolderType = "DRAFTS"
	FolderArchive FolderType = "ARCHIVE"
	FolderTrash   FolderType = "TRASH"
	FolderCustom  FolderType = "CUSTOM"
)

// EmailAccount represents a user or shared connected mailbox.
type EmailAccount struct {
	ID                    int64              `json:"id" db:"id"`
	OrgID                 int64              `json:"org_id" db:"org_id"`
	UserID                int64              `json:"user_id" db:"user_id"` // User who connected the account
	Provider              ProviderCode       `json:"provider" db:"provider"`
	EmailAddress          string             `json:"email_address" db:"email_address"`
	DisplayName           string             `json:"display_name" db:"display_name"`
	AccessLevel           MailboxAccessLevel `json:"access_level" db:"access_level"`
	Status                string             `json:"status" db:"status"` // CONNECTED, SYNCING, ERROR, DISCONNECTED, REVOKED
	IsPrimary             bool               `json:"is_primary" db:"is_primary"`
	AccessTokenEncrypted  *string            `json:"-" db:"access_token_encrypted"`
	RefreshTokenEncrypted *string            `json:"-" db:"refresh_token_encrypted"`
	TokenExpiresAt        *time.Time         `json:"token_expires_at" db:"token_expires_at"`
	OAuthScopes           string             `json:"oauth_scopes" db:"oauth_scopes"`
	ProviderAccountID     string             `json:"provider_account_id" db:"provider_account_id"`
	LastSyncedAt          *time.Time         `json:"last_synced_at" db:"last_synced_at"`
	LastError             *string            `json:"last_error" db:"last_error"`
	CreatedAt             time.Time          `json:"created_at" db:"created_at"`
	UpdatedAt             time.Time          `json:"updated_at" db:"updated_at"`
}

// EmailFolder represents a synced folder.
type EmailFolder struct {
	ID               int64      `json:"id" db:"id"`
	AccountID        int64      `json:"account_id" db:"account_id"`
	OrgID            int64      `json:"org_id" db:"org_id"`
	ProviderFolderID string     `json:"provider_folder_id" db:"provider_folder_id"`
	DisplayName      string     `json:"display_name" db:"display_name"`
	FolderType       FolderType `json:"folder_type" db:"folder_type"`
	ParentFolderID   *int64     `json:"parent_folder_id" db:"parent_folder_id"`
	TotalItemCount   int        `json:"total_item_count" db:"total_item_count"`
	UnreadItemCount  int        `json:"unread_item_count" db:"unread_item_count"`
	SyncCursor       *string    `json:"sync_cursor" db:"sync_cursor"`
	LastSyncedAt     *time.Time `json:"last_synced_at" db:"last_synced_at"`
}

// EmailThread represents a consolidated conversation thread.
type EmailThread struct {
	ID                int64     `json:"id" db:"id"`
	AccountID         int64     `json:"account_id" db:"account_id"`
	OrgID             int64     `json:"org_id" db:"org_id"`
	ProviderThreadID  string    `json:"provider_thread_id" db:"provider_thread_id"` // Graph ConversationId
	Subject           string    `json:"subject" db:"subject"`
	Snippet           string    `json:"snippet" db:"snippet"`
	FirstMessageAt    time.Time `json:"first_message_at" db:"first_message_at"`
	LastMessageAt     time.Time `json:"last_message_at" db:"last_message_at"`
	MessageCount      int       `json:"message_count" db:"message_count"`
	UnreadCount       int       `json:"unread_count" db:"unread_count"`
	HasAttachments    bool      `json:"has_attachments" db:"has_attachments"`
	IsArchived        bool      `json:"is_archived" db:"is_archived"`
	IsStarred         bool      `json:"is_starred" db:"is_starred"`
}

// EmailMessage represents a single immutable incoming or outgoing message.
type EmailMessage struct {
	ID                 int64      `json:"id" db:"id"`
	AccountID          int64      `json:"account_id" db:"account_id"`
	ThreadID           int64      `json:"thread_id" db:"thread_id"`
	FolderID           *int64     `json:"folder_id" db:"folder_id"`
	OrgID              int64      `json:"org_id" db:"org_id"`
	ProviderMessageID  string     `json:"provider_message_id" db:"provider_message_id"`
	InternetMessageID  string     `json:"internet_message_id" db:"internet_message_id"` // RFC Message-ID
	ConversationIndex  *string    `json:"conversation_index" db:"conversation_index"`
	SenderName         string     `json:"sender_name" db:"sender_name"`
	SenderEmail        string     `json:"sender_email" db:"sender_email"`
	Recipients         string     `json:"recipients" db:"recipients"`             // JSON array
	CcRecipients       string     `json:"cc_recipients" db:"cc_recipients"`       // JSON array
	BccRecipients      string     `json:"bcc_recipients" db:"bcc_recipients"`     // JSON array
	Subject            string     `json:"subject" db:"subject"`
	BodySnippet        string     `json:"body_snippet" db:"body_snippet"`
	BodyText           string     `json:"body_text" db:"body_text"`
	BodyHTML           string     `json:"body_html" db:"body_html"`
	HasAttachments     bool       `json:"has_attachments" db:"has_attachments"`
	IsRead             bool       `json:"is_read" db:"is_read"`
	IsDraft            bool       `json:"is_draft" db:"is_draft"`
	SentAt             *time.Time `json:"sent_at" db:"sent_at"`
	ReceivedAt         time.Time  `json:"received_at" db:"received_at"`
	InReplyTo          *string    `json:"in_reply_to" db:"in_reply_to"`
	ReferencesHeader   *string    `json:"references_header" db:"references_header"`
	CreatedAt          time.Time  `json:"created_at" db:"created_at"`
}

// EmailAttachment represents message attachments.
type EmailAttachment struct {
	ID                   int64     `json:"id" db:"id"`
	MessageID            int64     `json:"message_id" db:"message_id"`
	OrgID                int64     `json:"org_id" db:"org_id"`
	ProviderAttachmentID string    `json:"provider_attachment_id" db:"provider_attachment_id"`
	FileName             string    `json:"file_name" db:"file_name"`
	ContentType          string    `json:"content_type" db:"content_type"`
	SizeBytes            int64     `json:"size_bytes" db:"size_bytes"`
	IsInline             bool      `json:"is_inline" db:"is_inline"`
	ContentID            *string   `json:"content_id" db:"content_id"`
	StoragePath          string    `json:"storage_path" db:"storage_path"` // Secure S3 or encrypted local file pointer
	CreatedAt            time.Time `json:"created_at" db:"created_at"`
}
```

---

## 12. Database Redesign Proposal

A dedicated migration file `127_communications_email_workspace.sql` will establish the clean data foundation:

```sql
-- ==============================================================================
-- 127_communications_email_workspace.sql
-- Canonical Schema for LogisticsHQ Standalone Email & Communications Workspace
-- ==============================================================================

-- 1. Connected Email Accounts (User-scoped, Multi-tenant)
CREATE TABLE IF NOT EXISTS email_accounts (
    id BIGINT AUTO_INCREMENT PRIMARY KEY,
    org_id BIGINT NOT NULL,
    user_id BIGINT NOT NULL,
    provider VARCHAR(50) NOT NULL DEFAULT 'OUTLOOK', -- 'OUTLOOK', 'GMAIL'
    email_address VARCHAR(255) NOT NULL,
    display_name VARCHAR(255) NOT NULL,
    access_level VARCHAR(50) NOT NULL DEFAULT 'PRIVATE', -- 'PRIVATE', 'SHARED_TEAM', 'ORGANIZATION'
    status VARCHAR(50) NOT NULL DEFAULT 'CONNECTED', -- 'CONNECTED', 'SYNCING', 'ERROR', 'DISCONNECTED', 'REVOKED'
    is_primary BOOLEAN NOT NULL DEFAULT FALSE,
    access_token_encrypted TEXT NULL,
    refresh_token_encrypted TEXT NULL,
    token_expires_at TIMESTAMP NULL,
    oauth_scopes TEXT NULL,
    provider_account_id VARCHAR(255) NOT NULL,
    last_synced_at TIMESTAMP NULL,
    last_error TEXT NULL,
    created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
    updated_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
    UNIQUE KEY uq_org_email_account (org_id, email_address),
    INDEX idx_email_account_user (org_id, user_id),
    INDEX idx_email_account_status (status)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- 2. Email Folders
CREATE TABLE IF NOT EXISTS email_folders (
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
    last_synced_at TIMESTAMP NULL,
    created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
    updated_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
    UNIQUE KEY uq_account_provider_folder (account_id, provider_folder_id),
    INDEX idx_folder_account (account_id, folder_type),
    CONSTRAINT fk_email_folder_account FOREIGN KEY (account_id) REFERENCES email_accounts(id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- 3. Email Threads
CREATE TABLE IF NOT EXISTS email_threads (
    id BIGINT AUTO_INCREMENT PRIMARY KEY,
    account_id BIGINT NOT NULL,
    org_id BIGINT NOT NULL,
    provider_thread_id VARCHAR(255) NOT NULL, -- Graph ConversationId
    subject VARCHAR(500) NOT NULL DEFAULT '',
    snippet VARCHAR(500) NOT NULL DEFAULT '',
    first_message_at TIMESTAMP NOT NULL,
    last_message_at TIMESTAMP NOT NULL,
    message_count INT NOT NULL DEFAULT 1,
    unread_count INT NOT NULL DEFAULT 0,
    has_attachments BOOLEAN NOT NULL DEFAULT FALSE,
    is_archived BOOLEAN NOT NULL DEFAULT FALSE,
    is_starred BOOLEAN NOT NULL DEFAULT FALSE,
    created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
    updated_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
    UNIQUE KEY uq_account_provider_thread (account_id, provider_thread_id),
    INDEX idx_thread_last_msg (account_id, last_message_at DESC),
    INDEX idx_thread_org (org_id, last_message_at DESC),
    CONSTRAINT fk_email_thread_account FOREIGN KEY (account_id) REFERENCES email_accounts(id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- 4. Email Messages
CREATE TABLE IF NOT EXISTS email_messages (
    id BIGINT AUTO_INCREMENT PRIMARY KEY,
    account_id BIGINT NOT NULL,
    thread_id BIGINT NOT NULL,
    folder_id BIGINT NULL,
    org_id BIGINT NOT NULL,
    provider_message_id VARCHAR(255) NOT NULL,
    internet_message_id VARCHAR(255) NULL, -- RFC Message-ID
    conversation_index VARCHAR(255) NULL,
    sender_name VARCHAR(255) NOT NULL DEFAULT '',
    sender_email VARCHAR(255) NOT NULL,
    recipients JSON NOT NULL,     -- [{"name": "...", "email": "..."}]
    cc_recipients JSON NULL,
    bcc_recipients JSON NULL,
    subject VARCHAR(500) NOT NULL DEFAULT '',
    body_snippet VARCHAR(500) NOT NULL DEFAULT '',
    body_text MEDIUMTEXT NULL,
    body_html MEDIUMTEXT NULL,
    has_attachments BOOLEAN NOT NULL DEFAULT FALSE,
    is_read BOOLEAN NOT NULL DEFAULT FALSE,
    is_draft BOOLEAN NOT NULL DEFAULT FALSE,
    sent_at TIMESTAMP NULL,
    received_at TIMESTAMP NOT NULL,
    in_reply_to VARCHAR(255) NULL,
    references_header TEXT NULL,
    created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
    UNIQUE KEY uq_account_provider_msg (account_id, provider_message_id),
    INDEX idx_msg_thread (thread_id, received_at ASC),
    INDEX idx_msg_folder (folder_id, received_at DESC),
    INDEX idx_msg_rfc (internet_message_id),
    INDEX idx_msg_sender (sender_email),
    CONSTRAINT fk_email_msg_thread FOREIGN KEY (thread_id) REFERENCES email_threads(id) ON DELETE CASCADE,
    CONSTRAINT fk_email_msg_account FOREIGN KEY (account_id) REFERENCES email_accounts(id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- 5. Email Attachments
CREATE TABLE IF NOT EXISTS email_attachments (
    id BIGINT AUTO_INCREMENT PRIMARY KEY,
    message_id BIGINT NOT NULL,
    org_id BIGINT NOT NULL,
    provider_attachment_id VARCHAR(255) NOT NULL,
    file_name VARCHAR(255) NOT NULL,
    content_type VARCHAR(150) NOT NULL DEFAULT 'application/octet-stream',
    size_bytes BIGINT NOT NULL DEFAULT 0,
    is_inline BOOLEAN NOT NULL DEFAULT FALSE,
    content_id VARCHAR(255) NULL,
    storage_path VARCHAR(500) NOT NULL, -- S3 key or encrypted local storage
    created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
    INDEX idx_att_message (message_id),
    CONSTRAINT fk_email_att_message FOREIGN KEY (message_id) REFERENCES email_messages(id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- 6. Email Webhook Subscriptions (Microsoft Graph change notifications)
CREATE TABLE IF NOT EXISTS email_provider_subscriptions (
    id BIGINT AUTO_INCREMENT PRIMARY KEY,
    account_id BIGINT NOT NULL,
    org_id BIGINT NOT NULL,
    provider_subscription_id VARCHAR(255) NOT NULL,
    resource_path VARCHAR(255) NOT NULL, -- e.g. "me/mailFolders('inbox')/messages"
    change_type VARCHAR(100) NOT NULL DEFAULT 'created,updated',
    notification_url VARCHAR(500) NOT NULL,
    client_state_encrypted TEXT NOT NULL,
    expires_at TIMESTAMP NOT NULL,
    created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
    renewed_at TIMESTAMP NULL,
    UNIQUE KEY uq_provider_sub (provider_subscription_id),
    INDEX idx_sub_expires (expires_at),
    CONSTRAINT fk_email_sub_account FOREIGN KEY (account_id) REFERENCES email_accounts(id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- 7. Email CRM Associations (Lightweight Polymorphic Bridges)
CREATE TABLE IF NOT EXISTS email_lead_associations (
    id BIGINT AUTO_INCREMENT PRIMARY KEY,
    org_id BIGINT NOT NULL,
    thread_id BIGINT NOT NULL,
    message_id BIGINT NULL,
    lead_id BIGINT NOT NULL,
    associated_by_user_id BIGINT NOT NULL,
    association_type VARCHAR(50) NOT NULL DEFAULT 'MANUAL_LINK', -- 'AUTOMATIC_MATCH', 'MANUAL_LINK', 'AI_CLASSIFIED'
    created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
    UNIQUE KEY uq_thread_lead (thread_id, lead_id),
    INDEX idx_assoc_lead (org_id, lead_id),
    CONSTRAINT fk_assoc_thread FOREIGN KEY (thread_id) REFERENCES email_threads(id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS email_customer_associations (
    id BIGINT AUTO_INCREMENT PRIMARY KEY,
    org_id BIGINT NOT NULL,
    thread_id BIGINT NOT NULL,
    message_id BIGINT NULL,
    customer_id BIGINT NOT NULL,
    associated_by_user_id BIGINT NOT NULL,
    association_type VARCHAR(50) NOT NULL DEFAULT 'MANUAL_LINK',
    created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
    UNIQUE KEY uq_thread_customer (thread_id, customer_id),
    INDEX idx_assoc_customer (org_id, customer_id),
    CONSTRAINT fk_assoc_cust_thread FOREIGN KEY (thread_id) REFERENCES email_threads(id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
```

---

## 13. Microsoft Graph Integration Blueprint

### Authentication Architecture:
- Uses Microsoft Entra ID (v2.0) OAuth Authorization Code flow with PKCE.
- Authorization Endpoint: `https://login.microsoftonline.com/common/oauth2/v2.0/authorize`
- Token Endpoint: `https://login.microsoftonline.com/common/oauth2/v2.0/token`

### Delegated vs Application Permissions Decision:
> [!IMPORTANT]
> **Architectural Decision:** LogisticsHQ will strictly use **Delegated Permissions**.
> Each user connects their own business Microsoft 365 account. Application-wide permissions (`Mail.ReadWrite` as an app grant) would grant the application unrestricted access to every employee's mailbox in the entire corporate Microsoft 365 tenant, creating unacceptable security and regulatory compliance liability.

### Verified Microsoft Graph API Endpoints (v1.0):

| Operation | Microsoft Graph Endpoint | Method | Purpose & Payload |
| :--- | :--- | :---: | :--- |
| **User Profile** | `/v1.0/me` | `GET` | Obtain user's principal email, display name, ID. |
| **List Folders** | `/v1.0/me/mailFolders?$top=100` | `GET` | Sync standard and custom mail folders. |
| **Delta Message Sync** | `/v1.0/me/mailFolders/{id}/messages/delta?$top=50` | `GET` | Sync messages incrementally using `@odata.deltaLink`. |
| **Get Message** | `/v1.0/me/messages/{id}` | `GET` | Retrieve full headers, body (HTML/Text), and properties. |
| **Get Attachments** | `/v1.0/me/messages/{id}/attachments` | `GET` | List all file attachments and inline assets. |
| **Download Attachment** | `/v1.0/me/messages/{id}/attachments/{attId}/$value` | `GET` | Stream raw attachment binary bytes. |
| **Send New Mail** | `/v1.0/me/sendMail` | `POST` | Send outbound message with recipients, body, attachments. |
| **Create Reply Draft** | `/v1.0/me/messages/{id}/createReply` | `POST` | Initialize server-side reply preserving thread headers. |
| **Reply to Mail** | `/v1.0/me/messages/{id}/reply` | `POST` | Send reply to single sender with comment body. |
| **Reply All** | `/v1.0/me/messages/{id}/replyAll` | `POST` | Send reply preserving To and CC list. |
| **Forward Mail** | `/v1.0/me/messages/{id}/forward` | `POST` | Forward message with commentary and attachments. |
| **Create Subscription** | `/v1.0/subscriptions` | `POST` | Register webhook for real-time change events. |
| **Renew Subscription** | `/v1.0/subscriptions/{id}` | `PATCH` | Extend expiration date (max 4,230 minutes). |
| **Delete Subscription** | `/v1.0/subscriptions/{id}` | `DELETE` | Cancel webhook subscription upon account disconnect. |

---

## 14. Microsoft Entra ID Setup Checklist

### Step-by-Step Entra App Configuration:
1. **Azure Portal Navigation:** Navigate to Microsoft Entra ID -> App registrations -> New registration.
2. **Name:** `LogisticsHQ Communications Platform`.
3. **Supported Account Types:** Select `Accounts in any organizational directory (Any Microsoft Entra ID tenant - Multitenant) and personal Microsoft accounts (e.g. Skype, Xbox)` or `Accounts in any organizational directory (Multitenant)`.
4. **Redirect URI:**
   - Platform: `Web`.
   - Local URI: `http://localhost:8080/api/v1/communications/oauth/microsoft/callback`.
   - Production URI: `https://api.logisticshq.com/api/v1/communications/oauth/microsoft/callback`.
5. **Client Credentials:**
   - Under `Certificates & secrets`, create a new Client Secret (24-month validity).
   - Securely record secret value in password manager.
6. **API Permissions:**
   - Select `Microsoft Graph` -> `Delegated permissions`.
   - Add: `openid`, `profile`, `email`, `offline_access`, `Mail.ReadWrite`, `Mail.Send`, `User.Read`.
7. **Branding & Verification:**
   - Upload official LogisticsHQ logo, Privacy Statement URL, and Terms of Service URL for Microsoft publisher consent prompt.

---

## 15. Graph Permissions Matrix

| Permission Name | Type | Admin Consent Required? | Explicit Reason Needed by LogisticsHQ |
| :--- | :---: | :---: | :--- |
| `openid` | Delegated | No | Verifies user's identity token via OpenID Connect standard. |
| `profile` | Delegated | No | Fetches user's first name, last name, and display avatar. |
| `email` | Delegated | No | Obtains the primary SMTP email address of the authenticated user. |
| `offline_access` | Delegated | No | Issues OAuth2 refresh tokens allowing continuous background synchronization when the user is not actively logged in. |
| `User.Read` | Delegated | No | Accesses user profile to ensure account validity and detect tenant changes. |
| `Mail.ReadWrite` | Delegated | No | Fetches folders, delta messages, marks emails read/unread, creates and deletes draft emails. |
| `Mail.Send` | Delegated | No | Authorizes the user to dispatch new emails, replies, and forwards through their personal corporate account. |

---

## 16. Webhook and Synchronization Strategy

```mermaid
sequenceDiagram
    autonumber
    participant MS as Microsoft Graph
    participant WH as Webhook Endpoint (/communications/webhooks/microsoft)
    participant Worker as Sync Worker
    participant DB as Database (email_messages & folders)

    Note over MS,WH: 1. Subscription Validation Handshake
    MS->>WH: POST ?validationToken=xyz123 (Initial Handshake)
    WH-->>MS: 200 OK (Content-Type: text/plain, body: xyz123)

    Note over MS,WH: 2. Real-Time Change Notification
    MS->>WH: POST Notification Payload (clientState, resource: Messages)
    WH->>WH: Verify clientState matches decrypted secret
    WH-->>MS: 202 Accepted (Immediate ACK within 3 seconds)
    WH->>Worker: Enqueue Delta Sync Job for Account & Folder

    Note over Worker,DB: 3. Resilient Delta Pull
    Worker->>MS: GET /mailFolders/inbox/messages/delta?$deltatoken=cursor
    MS-->>Worker: Changed Messages + new @odata.deltaLink
    Worker->>DB: Upsert Messages, Update Thread Metadata, Persist new DeltaLink
```

### High-Reliability Safeguards:
1. **Delta Token Checkpoints:** The sync engine uses Microsoft Graph `@odata.deltaLink`. Only changes (new messages, reads, deletes) since the last checkpoint are returned.
2. **Missed Notification Self-Healing:** Webhooks can be lost during network partitions. A cron job checks every 15 minutes for any account whose last successful sync is older than 20 minutes, triggering an incremental delta pull.
3. **Automated Subscription Renewal:** Microsoft Graph mail subscriptions expire after at most 4,230 minutes (~2.9 days). A background worker runs every 12 hours to renew subscriptions expiring within 24 hours (`PATCH /v1.0/subscriptions/{id}`).

---

## 17. Standalone Email Workspace UI Blueprint

### Layout Architecture:
A full-screen, dedicated workspace accessible via `/dashboard/communications/email`:

```
+-----------------------------------------------------------------------------------------------------------------------------------+
| LogisticsHQ TopBar                                                                             [Org: Freel Global] [User: Neha S] |
+-----------------------+---------------------------------------------+-------------------------------------------------------------+
| LEFT PANEL (240px)    | MIDDLE PANEL (380px)                        | RIGHT PANEL (Flexible / 600px+)                             |
|                       |                                             |                                                             |
| [+ Compose Email]     | [ Search messages, contacts, RFQs...     ]  | [Re: Ocean Freight Rates SGSIN -> USLAX] [Star] [Trash]     |
|                       | Filter: [All v] [Unread] [Has Attachment]   | From: David Chen <david@asiapacificfreight.com>             |
| ACCOUNTS:             |---------------------------------------------| To: Neha Sharma <neha@freel-logistics.com>                  |
| [*] neha@freel.com    | David Chen               10:42 AM           | Date: Nov 7, 2026, 10:42 AM                                 |
| [ ] ops@freel.com     | Ocean Freight Rates SGSIN -> USLAX          | Attachments: [PackingList_SGSIN.pdf (240KB)] [Download]    |
|                       | Hi Neha, please provide rate quote for...   |-------------------------------------------------------------|
| FOLDERS:              |---------------------------------------------| Hi Neha,                                                    |
| > Inbox           (4) | Maersk Line Notification  9:15 AM           |                                                             |
|   Sent Items          | Booking Confirmation MAEU-982182            | Could you please provide contract rates for 2x40HC dry      |
|   Drafts          (1) | Your booking request has been confirmed...  | from Singapore (SGSIN) to Los Angeles (USLAX)?              |
|   Archive             |---------------------------------------------| Target departure date is Nov 24, 2026.                      |
|   Trash               | Trans-Pacific Logistics  Yesterday          |                                                             |
|                       | Incomplete RFQ Information                  | Best regards,                                               |
| CRM CONTEXT:          | Thanks for the clarification, here are t... | David Chen                                                  |
| > Linked to Lead      |---------------------------------------------|-------------------------------------------------------------|
| > Linked to Customer  | MSC Status Alert         Nov 5              | CRM CONTEXT BAR:                                            |
|                       | Vessel Schedule Update: MSC OSCAR           | [Lead: Pacific Traders Inc] [RFQ #RFQ-9921] [Convert to RFQ]|
|                       | Departure delayed by 24 hours at port...    |-------------------------------------------------------------|
|                       |                                             | [ Quick Reply Box / Rich Text Composer                    ] |
+-----------------------+---------------------------------------------+-------------------------------------------------------------+
```

### Component Breakdown:
1. `EmailWorkspacePage.jsx`: Master container with CSS grid layout.
2. `EmailAccountFolderSidebar.jsx`: Left column with account pills, folder hierarchy, unread counts, and compose trigger.
3. `EmailConversationList.jsx`: Middle virtualized list with search, sorting, filtering, and multi-select.
4. `EmailConversationDetail.jsx`: Right reading pane with chronological message bubbles, RFC header inspector, inline attachments, and download buttons.
5. `EmailQuickComposer.jsx`: Rich reply bar with attachments uploader, CC/BCC inputs, and send button.
6. `EmailCRMContextCard.jsx`: Right sidebar widget showing matched Lead/Customer, active quotes, and "Convert to RFQ" action.

---

## 18. Lead and Customer Integration Strategy

```mermaid
flowchart LR
    EM["Email Messages & Threads (email_messages / email_threads)"]
    
    subgraph CRM_Association_Bridges["Lightweight Join Tables"]
        ELA["email_lead_associations"]
        ECA["email_customer_associations"]
    end
    
    subgraph Consumers["Downstream Consumers"]
        EW["Email Workspace (/communications/email)"]
        LDD["Lead Detail Drawer (Summary Stream)"]
        CDD["Customer Detail Drawer (Summary Stream)"]
        RFQ["RFQ Generator (/rfqs?fromEmail=true)"]
    end
    
    EM --> ELA & ECA
    EM --> EW
    ELA --> LDD
    ECA --> CDD
    EM --> RFQ
```

### Replacing the 3,500-Line Lead Detail Panel:
1. **Remove Heavy Components from Lead Drawer:** Delete the embedded email composer, folder navigation, and raw RFC message parser from `LeadDetailPanel.jsx`.
2. **Add Lightweight Email Activity Stream:** Replace with a compact `LeadEmailTimeline`:
   - Queries `GET /api/v1/communications/threads?leadId={leadId}`.
   - Renders clean 2-line cards: Subject, sender, timestamp, and AI intent badge.
   - "Open in Email Workspace" button links directly to `/dashboard/communications/email?threadId={threadId}`.
   - "Send Email to Lead" opens the Email Workspace composer pre-addressed to the lead contact.
3. **Automatic Association:** When an email is synced, the association engine checks if the sender or recipient matches an existing Lead or Customer email address. If matched, it automatically inserts an `email_lead_associations` record without duplicating email content.

---

## 19. Security, Multi-Tenancy & Access Policies

### Security Safeguards:
1. **Multi-Tenant Isolation:** Every table (`email_accounts`, `email_folders`, `email_threads`, `email_messages`, `email_attachments`, `email_provider_subscriptions`, `email_lead_associations`) includes an indexed `org_id`. All queries strictly filter by the authenticated session's tenant ID.
2. **User Ownership & Access Control:**
   - Accounts have `access_level`:
     - `PRIVATE` (default): Only the `user_id` who authenticated the account can read or send emails.
     - `SHARED_TEAM`: Accessible to members of the specific department (e.g. Operations, Sales).
     - `ORGANIZATION`: Shared organizational mailboxes (e.g., `inquiries@company.com`).
3. **Encrypted Token Vault:** Tokens are encrypted in PostgreSQL using AES-256-GCM via `MAILBOX_ENCRYPTION_KEY`. Tokens are decrypted in memory only at the moment of provider API dispatch.
4. **Zero Client Leakage:** Account credentials, refresh tokens, client secrets, and provider webhook secrets are never serialized in JSON responses to the browser.
5. **Attachment Sandboxing:** File attachments are scanned for MIME type and malicious extensions, stored with randomized UUID filenames, and served via signed temporary download URLs.

---

## 20. Migration and Cleanup Strategy

Because LogisticsHQ is preparing for its first release, we will use a **Clean Excision Strategy**:
1. **New Tables Creation:** Apply `127_communications_email_workspace.sql` to establish the new schema.
2. **Legacy Tables Drop:** Deprecate and drop `org_connected_mailboxes`, `org_email_settings`, and `lead_email_drafts`.
3. **Lead Interactions Schema Cleanup:** In `lead_interactions`, drop legacy columns (`raw_email_id`, `rfc_message_id`, `in_reply_to`, `references_header`, `sender`, `recipients`, `cc_recipients`, `mailbox_id`).
4. **Codebase Cleanup:** Delete legacy Gmail files (`provider.go`, `gmail_sync_test.go`, `mailbox_sync_worker.go`) in Task 2 before introducing the new service layer.

---

## 21. Exact Implementation Sequence & Roadmap

```mermaid
flowchart TD
    T1["Task 1: Complete Email Architecture Audit (THIS TASK)"] --> T2["Task 2: Legacy Excision & Shared Communications Domain"]
    T2 --> T3["Task 3: Microsoft Entra OAuth & Secure Account Connection"]
    T3 --> T4["Task 4: Microsoft Graph Provider Adapter (v1.0)"]
    T4 --> T5["Task 5: Delta Sync Engine & Webhook Infrastructure"]
    T5 --> T6["Task 6: Outbound Mail, MIME Composer & Attachment Pipeline"]
    T6 --> T7["Task 7: Standalone Email Workspace Frontend"]
    T7 --> T8["Task 8: CRM Lead & Customer Association Integration"]
    T8 --> T9["Task 9: Playwright E2E, Security & Regression Validation"]
```

### Detailed Phase Tasks:

#### Task 2: Legacy Excision & Shared Communications Domain
- **Objective:** Safely delete dead legacy code, create migration `127_communications_email_workspace.sql`, and implement the core `communications` Go domain layer.
- **Backend Scope:** Expose `internal/communications/domain/`, repositories, and provider interface.
- **Database Scope:** Apply migration 127; drop obsolete tables.
- **Tests:** Database repository unit tests, encryption tests.

#### Task 3: Microsoft Entra OAuth & Secure Account Connection
- **Objective:** Implement Microsoft OAuth2 authorization code flow with PKCE, state token validation, token encryption, and account connection API.
- **Backend Scope:** `StartMicrosoftOAuth`, `CompleteMicrosoftOAuth`, account disconnect & token revocation.
- **Frontend Scope:** Connected Accounts management UI (`/dashboard/communications/accounts`).
- **Tests:** Mock OAuth code exchange tests, token refresh unit tests.

#### Task 4: Microsoft Graph Provider Adapter
- **Objective:** Build concrete `MicrosoftGraphProvider` implementing `EmailProvider` interface.
- **Backend Scope:** Microsoft Graph v1.0 HTTP client, folder listing, message delta sync, batch fetching.
- **Tests:** Mock Graph responses conforming to Microsoft Graph API specs.

#### Task 5: Delta Sync Engine & Webhook Infrastructure
- **Objective:** Implement real-time change notifications, subscription lifecycle management, and delta synchronization.
- **Backend Scope:** Webhook receiver endpoint (`/webhooks/microsoft`), validation handshake, subscription renewal worker, delta sync runner.
- **Tests:** Webhook validation tests, delta token replay and pagination tests.

#### Task 6: Outbound Mail, MIME Composer & Attachment Pipeline
- **Objective:** Implement sending, replying, forwarding, and attachment upload/download.
- **Backend Scope:** Microsoft Graph `sendMail`, `createReply`, `forward`, attachment streaming to local/S3 storage.
- **Tests:** RFC MIME generation tests, attachment streaming unit tests.

#### Task 7: Standalone Email Workspace Frontend
- **Objective:** Build the modern 3-column Email Workspace UI.
- **Frontend Scope:** `/dashboard/communications/email`, folders sidebar, conversation list, conversation reader, compose modal.
- **Tests:** Vitest component tests, mock service fixtures.

#### Task 8: CRM Lead & Customer Association Integration
- **Objective:** Connect Email Workspace with Leads and Customers; refactor `LeadDetailPanel.jsx`.
- **Backend Scope:** `email_lead_associations` APIs, "Convert to RFQ" linking.
- **Frontend Scope:** Refactor `LeadDetailPanel.jsx` to replace embedded email client with lightweight timeline stream.
- **Tests:** CRM association tests, end-to-end linking tests.

#### Task 9: Playwright E2E, Security & Regression Validation
- **Objective:** Full browser-based validation, security checks, and carrier regression suite.
- **Scope:** 15+ Playwright E2E tests, multi-viewport tests (Desktop, Tablet, Mobile), zero-leakage security audit.
- **Tests:** Playwright E2E suite; verify MSC, ONE, and DCSA regression suites pass 100%.

---

## 22. Exact Files Inspected

### Backend Files Inspected:
- `backend/internal/organization/provider.go` (Lines 1–708: GmailProvider, MicrosoftProvider stub, IMAPProvider stub, OAuth state)
- `backend/internal/organization/service.go` (Lines 290–340, 475–650: StartGmailOAuth, CompleteGmailOAuth, SyncMailbox)
- `backend/internal/organization/handler.go` (Lines 189–370, 502–550: Mailbox CRUD and OAuth endpoints)
- `backend/internal/organization/types.go` (Lines 117–179: ConnectedMailbox struct, EmailSettings struct)
- `backend/internal/organization/sync.go` (Lines 1–180: Background sync logic)
- `backend/internal/jobs/mailbox_sync_worker.go` (Lines 1–236: 1-minute ticker, Gmail sync loop, LeadsBL coupling)
- `backend/internal/leads/email_handler.go` (Lines 1–961: Inbound mock webhook, RFQ creation, draft approval/rejection)
- `backend/internal/leads/bl.go` (Lines 800–1210: ProcessInboundEmail, conversation matching, SendClarificationEmail)
- `backend/internal/server/routes.go` (Lines 48–55, 265–285, 560–570: Routing definitions)
- `backend/internal/config/config.go` (Lines 11–60, 110–130: Environment variable declarations)
- `backend/internal/integrations/ses_provider.go` (Lines 1–400: AWS SES notification engine)
- `backend/internal/shipments/carrier_email_handler.go` (Lines 1–61: Carrier tracking email regex parser)
- `backend/internal/outreach/bl.go` & `dl.go` (Campaign sequencing logic)

### Migrations Inspected:
- `backend/internal/database/migrations/013c_sales_crm.sql`
- `backend/internal/database/migrations/013d_interaction_ai_response.sql`
- `backend/internal/database/migrations/013e_thread_context.sql`
- `backend/internal/database/migrations/025_org_email_settings.sql`
- `backend/internal/database/migrations/026_mailbox_settings.sql`
- `backend/internal/database/migrations/034_secure_connected_mailboxes.sql`
- `backend/internal/database/migrations/035_interaction_email_headers.sql`
- `backend/internal/database/migrations/036_lead_interaction_mailbox.sql`
- `backend/internal/database/migrations/037_interaction_status.sql`
- `backend/internal/database/migrations/038_interaction_retry_metadata.sql`
- `backend/internal/database/migrations/039_email_reply_drafts.sql`
- `backend/internal/database/migrations/083_lead_email_drafts_approval.sql`
- `backend/internal/database/migrations/126_email_delivery_tracking.sql`

### Frontend Files Inspected:
- `frontend/src/pages/dashboard/Settings/EmailSettingsPage.jsx` (Lines 1–719)
- `frontend/src/pages/dashboard/Leads/LeadDetailPanel.jsx` (Lines 1–3500)
- `frontend/src/layouts/AppShell/Sidebar.jsx` (Navigation items)
- `frontend/src/services/api.js`
- `frontend/src/App.jsx` (Route definitions)

---

## 23. External Setup Requirements

To operate the Microsoft Outlook / 365 integration, the following external resources and environment variables must be configured:

### Required Environment Variables:
```env
# ==============================================================================
# Microsoft Entra ID / Microsoft Graph Integration
# ==============================================================================
MICROSOFT_CLIENT_ID=00000000-0000-0000-0000-000000000000
MICROSOFT_CLIENT_SECRET=your_entra_app_client_secret_here
MICROSOFT_REDIRECT_URI=http://localhost:8080/api/v1/communications/oauth/microsoft/callback
MICROSOFT_WEBHOOK_CALLBACK_URL=https://your-public-domain.com/api/v1/communications/webhooks/microsoft

# Mailbox Encryption Key (AES-256-GCM 32-byte secret)
MAILBOX_ENCRYPTION_KEY=0123456789abcdef0123456789abcdef0123456789abcdef0123456789abcdef
```

### Local Development Webhook Tooling:
- Microsoft Graph change notifications require a publicly accessible HTTPS callback URL.
- For local developer testing, an HTTPS tunnel (e.g. ngrok, Cloudflare Tunnel, or Localtunnel) pointing to `http://localhost:8080` is required.
- In automated CI/CD and unit testing, a deterministic mock server will simulate Microsoft Graph webhook events.

---

## 24. Risks and Unresolved Decisions

1. **Microsoft Graph Webhook Expiration Limit:**
   - *Risk:* Mail subscriptions expire in ~2.9 days. If the backend is paused or fails to renew, webhooks will cease firing.
   - *Mitigation:* The delta polling fallback worker runs periodically (every 15 minutes) to ensure no messages are missed regardless of webhook state.
2. **Personal vs Work/School Accounts:**
   - *Decision Point:* Should we support personal `@outlook.com` / `@hotmail.com` accounts or strictly corporate Microsoft 365 (work/school) accounts?
   - *Recommendation:* Support both by registering the Entra app with `common` authority endpoint, allowing forwarders with either personal or business Microsoft accounts to connect.
3. **Large Attachment Uploads:**
   - *Risk:* Microsoft Graph `sendMail` with inline attachments fails for files larger than 3MB.
   - *Mitigation:* The provider adapter will implement Microsoft Graph Upload Sessions (`/messages/{id}/attachments/createUploadSession`), supporting files up to 150MB.

---

## 25. Final Readiness Assessment

- **Audit Status:** **100% COMPLETE.** Every file, table, and workflow has been traced and documented.
- **Architectural Clarity:** The domain separation between interactive Communications and CRM Leads is fully resolved.
- **Next Step:** Ready to begin **Task 2: Legacy Excision & Shared Communications Domain**.

---
*(End of Task 1 Architecture Audit & Outlook Blueprint)*

