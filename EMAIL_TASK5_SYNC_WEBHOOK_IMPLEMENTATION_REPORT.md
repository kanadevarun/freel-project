# LogisticsHQ — Task 5: Microsoft Graph Delta Synchronization & Webhook Engine Implementation Report

**Document Status:** Complete & Verified  
**Date:** November 2026  
**Module:** Standalone Email & Communications Workspace (`backend/internal/communications/sync/`)  
**Scope:** Initial Mailbox Sync, Incremental Delta Synchronization, Webhook Subscriptions, Validation Token Handshake, Deduplication, Thread Rollups, and Resync Recovery  

---

## 1. Executive Summary

Task 5 delivers a production-grade, asynchronous email synchronization engine for LogisticsHQ. The implementation integrates directly with Microsoft Graph's delta query APIs (`/me/mailFolders/{id}/messages/delta`) and change notification webhooks (`POST /v1.0/subscriptions`).

The architecture guarantees:
1. **Resilience & Eventual Consistency:** Local mailbox state is kept continuously synchronized via push webhook notifications, backed by periodic polling and automated reconciliation.
2. **Strict Checkpoint Consistency:** Folder delta tokens (`comm_folders.sync_cursor`) are never committed until all message creations, updates, moves, deletions, and thread rollup calculations have safely committed to the database.
3. **Automated Error Recovery:** Invalidated delta tokens (HTTP 410 Gone / `resyncRequired`) trigger an automatic cursor reset and safe folder re-synchronization without crashing or losing data.
4. **Defense-in-Depth Security:** Webhook payloads require verified `clientState` matching cryptographically encrypted AES-256-GCM secrets. Validation handshakes (`?validationToken=...`) return within milliseconds with `text/plain` formatting.
5. **Atomic Deduplication:** Inbound webhook notifications are recorded and deduplicated in `comm_webhook_events` via unique constraint keys before processing.

---

## 2. Architecture & Subsystem Design

The synchronization engine is decoupled into modular components within `backend/internal/communications/sync/`:

```
backend/internal/communications/
├── domain/
│   └── models.go               # EmailAccount, EmailFolder, EmailThread, EmailMessage models
├── provider/
│   ├── provider.go             # EmailProvider & WebhookCapableProvider contracts
│   └── graph/
│       ├── client.go           # Graph HTTP client with delta paging & subscription APIs
│       └── provider.go         # FetchDeltaMessages & WebhookCapableProvider implementation
├── repository/
│   └── repository.go           # MySQL repository with thread rollups & webhook telemetry
├── service/
│   ├── service.go              # Business service & GetValidAccessToken with token refresh
│   └── crypto.go               # AES-256-GCM TokenCipher
└── sync/
    ├── checkpoint.go           # Safe cursor commit & reset boundary
    ├── delta_sync.go           # Delta query runner, deletions, moves, and thread rollups
    ├── subscription_manager.go # Webhook creation, renewal, deletion & clientState encryption
    ├── webhook_handler.go      # Handshake (text/plain) & change event ingestion / deduplication
    ├── worker.go               # In-memory worker queue with per-account concurrency guard
    ├── scheduler.go            # Periodic subscription renewal & delta sync reconciliation
    ├── service.go              # SyncService orchestrator & server lifecycle wiring
    └── sync_test.go            # Comprehensive unit and integration test suite
```

### 2.1 Component Responsibilities

| Component | Responsibility |
| :--- | :--- |
| **`CheckpointManager`** | Enforces that `sync_cursor` is updated only *after* database transactions succeed. Manages cursor resets on HTTP 410 Gone. |
| **`DeltaSynchronizer`** | Retrieves paginated delta changes from Graph, correlates messages to threads, updates thread rollups (`comm_threads`), applies moves, and removes deleted records. |
| **`SubscriptionManager`** | Manages Graph change notification subscriptions (max 4,230 min lifetime), generates random 32-byte `clientState`, encrypts secrets with AES-256-GCM, and proactively renews subscriptions. |
| **`WebhookHandler`** | Responds to Microsoft Graph validation handshakes with plain text 200 OK within 10 seconds; validates `clientState` on incoming notifications, deduplicates events, enqueues mailbox sync, and replies HTTP 202 Accepted. |
| **`SyncWorker`** | Thread-safe background worker pool; serializes concurrent sync jobs per account using a `sync.Map` mutex guard to prevent duplicate parallel runs. Updates account telemetry (`status`, `last_synced_at`, `sync_retry_count`). |
| **`Scheduler`** | Periodic background tickers: sweeps expiring subscriptions every 6 hours and runs background delta reconciliation every 15 minutes. |
| **`SyncService`** | Master interface unifying worker management, scheduler lifecycle, on-demand synchronization triggers, and handler registration. |

---

## 3. Key Technical Implementations

### 3.1 Migration 139: Webhook Telemetry & Deduplication
- **File:** `backend/internal/database/migrations/139_communications_sync_telemetry.sql`
- **Tables & Columns Added:**
  - `comm_webhook_events`: Stores inbound notification events with composite unique constraint `uq_comm_webhook_dedup (account_id, subscription_id, event_id)` preventing duplicate processing.
  - `comm_accounts.last_sync_attempt_at`: Timestamp tracking when a sync worker started processing.
  - `comm_accounts.sync_retry_count`: Consecutive failure counter for exponential backoff and error flagging.

### 3.2 Microsoft Graph Delta Query Mechanics
Microsoft Graph folder delta endpoints (`/me/mailFolders/{id}/messages/delta?$select=...`) return pages of changes using `@odata.nextLink` until the final page, which returns `@odata.deltaLink`:
- For each page, created or updated messages are upserted into `comm_messages`.
- Conversation thread correlation matches `conversationId` against `comm_threads.provider_thread_id`. If absent, a new thread is created; if existing, snippet and `last_message_at` are rolled up.
- Thread statistics (`message_count`, `unread_count`, `has_attachments`) are atomically recomputed via `RecomputeThreadStats`.
- Deletions flagged via `@removed: {"reason": "deleted"}` purge the local record from `comm_messages` and update thread counters.
- Moves flagged via `@removed: {"reason": "changed"}` update `comm_messages.folder_id` to the destination folder.
- Only after database operations for the page succeed is `UpdateFolderSyncCursor` executed.

### 3.3 HTTP 410 Gone / `resyncRequired` Recovery
When Microsoft Graph expires a delta token or resets its internal sync state, it returns HTTP 410 Gone with error code `resyncRequired` or `SyncStateNotFound`.
- `GraphClient.FetchDeltaPage` intercepts HTTP 410 and maps it to `ErrGraphResyncRequired`.
- `DeltaSynchronizer.SyncFolder` detects `batch.ResyncNeeded`, calls `CheckpointManager.ResetCheckpoint` to clear `sync_cursor`, and restarts the delta query from scratch without requiring manual operator intervention.

### 3.4 Webhook Validation & Handshake Lifecycle
- **Handshake Verification:** When Microsoft Graph creates a subscription, it dispatches an HTTP request with `?validationToken={token}`. `WebhookHandler` detects this query parameter, sets header `Content-Type: text/plain; charset=utf-8`, writes `{token}` directly into the response body, and responds with HTTP 200 OK.
- **Client State Security:** Every subscription registers a distinct 32-byte cryptographically random `clientState`, stored encrypted in `comm_subscriptions.client_state_encrypted`. Incoming change notifications must supply this secret in plaintext; mismatched secrets are immediately dropped with security warnings logged.
- **Fast HTTP 202 Response:** Graph requires notification webhooks to reply within milliseconds. The handler verifies client state, records and deduplicates the event in `comm_webhook_events`, enqueues the account in the background `SyncWorker` queue, and immediately returns HTTP 202 Accepted.

### 3.5 Subscription Renewal Sweeper
- Graph mail subscriptions expire in at most 4,230 minutes (~2.93 days).
- LogisticsHQ sets subscription duration to 70 hours (4,200 minutes).
- `Scheduler` runs every 6 hours, querying `comm_subscriptions` expiring within 24 hours.
- Expiring subscriptions are patched via `PATCH /v1.0/subscriptions/{id}` with a renewed expiration.
- If Microsoft reports HTTP 404 (subscription already expired on Microsoft side), `SubscriptionManager` automatically recreates the subscription.

---

## 4. Verification and Test Results

### 4.1 Backend Communications Suite (`go test -count=1 ./internal/communications/...`)

```
=== RUN   TestEmailAccount_Validation
--- PASS: TestEmailAccount_Validation (0.00s)
=== RUN   TestEmailAccount_RoleEvaluation
--- PASS: TestEmailAccount_RoleEvaluation (0.00s)
=== RUN   TestEmailAccount_CanAccess
--- PASS: TestEmailAccount_CanAccess (0.00s)
=== RUN   TestEmailAccount_ToSummary
--- PASS: TestEmailAccount_ToSummary (0.00s)
=== RUN   TestJSONRoles_Scan
--- PASS: TestJSONRoles_Scan (0.00s)
ok  	github.com/freel/backend/internal/communications/domain	0.317s

=== RUN   TestGraphClient_GetMe_Success
--- PASS: TestGraphClient_GetMe_Success (0.00s)
=== RUN   TestGraphClient_429Throttling_WithRetry
--- PASS: TestGraphClient_429Throttling_WithRetry (1.00s)
=== RUN   TestGraphClient_5xxServerError_WithBackoff
--- PASS: TestGraphClient_5xxServerError_WithBackoff (0.04s)
=== RUN   TestGraphClient_GetMailFolders_Pagination
--- PASS: TestGraphClient_GetMailFolders_Pagination (0.00s)
=== RUN   TestGraphClient_GetMessages_And_Detail
--- PASS: TestGraphClient_GetMessages_And_Detail (0.00s)
=== RUN   TestMicrosoftGraphProvider_ExchangeCode_Success
--- PASS: TestMicrosoftGraphProvider_ExchangeCode_Success (0.00s)
=== RUN   TestMicrosoftGraphProvider_RefreshToken_Success
--- PASS: TestMicrosoftGraphProvider_RefreshToken_Success (0.00s)
ok  	github.com/freel/backend/internal/communications/provider/graph	2.164s

=== RUN   TestRepository_AccountCRUD
--- PASS: TestRepository_AccountCRUD (0.00s)
=== RUN   TestRepository_FolderAndThreadOperations
--- PASS: TestRepository_FolderAndThreadOperations (0.00s)
=== RUN   TestRepository_MessageOperations
--- PASS: TestRepository_MessageOperations (0.00s)
=== RUN   TestRepository_SubscriptionOperations
--- PASS: TestRepository_SubscriptionOperations (0.00s)
=== RUN   TestRepository_WebhookTelemetryOperations
--- PASS: TestRepository_WebhookTelemetryOperations (0.00s)
ok  	github.com/freel/backend/internal/communications/repository	0.761s

=== RUN   TestService_OAuthLifecycle
--- PASS: TestService_OAuthLifecycle (0.00s)
=== RUN   TestService_AuthorizeAccountAccess
--- PASS: TestService_AuthorizeAccountAccess (0.00s)
=== RUN   TestService_DisconnectAccount
--- PASS: TestService_DisconnectAccount (0.00s)
=== RUN   TestService_CRMAssociations
--- PASS: TestService_CRMAssociations (0.00s)
ok  	github.com/freel/backend/internal/communications/service	0.485s

=== RUN   TestDeltaSync_MessageCreationAndUpdate
--- PASS: TestDeltaSync_MessageCreationAndUpdate (0.00s)
=== RUN   TestDeltaSync_DeletionsAndMoves
--- PASS: TestDeltaSync_DeletionsAndMoves (0.00s)
=== RUN   TestDeltaSync_RecoveryFromExpiredDeltaToken_410Gone
--- PASS: TestDeltaSync_RecoveryFromExpiredDeltaToken_410Gone (0.00s)
=== RUN   TestWebhookHandler_ValidationTokenHandshake
--- PASS: TestWebhookHandler_ValidationTokenHandshake (0.00s)
=== RUN   TestWebhookHandler_ChangeNotification_ValidAndDuplicateDeduplication
--- PASS: TestWebhookHandler_ChangeNotification_ValidAndDuplicateDeduplication (0.00s)
=== RUN   TestSubscriptionManager_CreationAndRenewal
--- PASS: TestSubscriptionManager_CreationAndRenewal (0.00s)
=== RUN   TestSyncWorker_ConcurrencyControl
--- PASS: TestSyncWorker_ConcurrencyControl (0.00s)
ok  	github.com/freel/backend/internal/communications/sync	1.224s

=== RUN   TestCommunicationsHandler_GetAccounts
--- PASS: TestCommunicationsHandler_GetAccounts (0.00s)
=== RUN   TestCommunicationsHandler_DisconnectAccount
--- PASS: TestCommunicationsHandler_DisconnectAccount (0.00s)
=== RUN   TestCommunicationsHandler_OAuthFlow
--- PASS: TestCommunicationsHandler_OAuthFlow (0.00s)
ok  	github.com/freel/backend/internal/communications/transport	1.454s
```
**Result:** 100% PASS across all Communications packages.

### 4.2 Migration Verification (`go test -v ./internal/database/migrations/...`)
```
=== RUN   TestMigration138_SyntaxAndCompatibility
--- PASS: TestMigration138_SyntaxAndCompatibility (0.00s)
=== RUN   TestMigration139_SyntaxAndCompatibility
--- PASS: TestMigration139_SyntaxAndCompatibility (0.00s)
PASS
ok  	github.com/freel/backend/internal/database/migrations	0.626s
```

### 4.3 Frontend Communications Suite (`npm test -- --run src/__tests__/pages/Communications/`)
```
 ✓ src/__tests__/pages/Communications/ConnectedAccountsPage.test.jsx (6 tests) 179ms
 ✓ src/__tests__/pages/Communications/EmailWorkspacePage.test.jsx (3 tests) 271ms

 Test Files  2 passed (2)
      Tests  9 passed (9)
```

### 4.4 Full Backend Build (`go build ./...`)
```
cd backend && go build ./...
Exit Code: 0 (Clean compilation across all backend packages)
```

---

## 5. Files Changed & Created

| File | Status | Description |
| :--- | :--- | :--- |
| `backend/internal/database/migrations/139_communications_sync_telemetry.sql` | Created | Migration for `comm_webhook_events` and sync telemetry columns |
| `backend/internal/database/migrations/migration_139_test.go` | Created | Syntax and schema validation unit test |
| `backend/internal/communications/domain/models.go` | Modified | Added telemetry fields & `ProviderThreadID` |
| `backend/internal/communications/provider/provider.go` | Modified | Extended `DeltaBatch` & defined `WebhookCapableProvider` |
| `backend/internal/communications/provider/graph/client.go` | Modified | Implemented `FetchDeltaPage`, `CreateSubscription`, `RenewSubscription`, `DeleteSubscription` |
| `backend/internal/communications/provider/graph/provider.go` | Modified | Implemented `FetchDeltaMessages` & webhook subscription methods |
| `backend/internal/communications/repository/repository.go` | Modified | Added thread rollups, webhook deduplication, active accounts query |
| `backend/internal/communications/service/service.go` | Modified | Exported `GetValidAccessToken` for token management reuse |
| `backend/internal/communications/sync/checkpoint.go` | Created | Safe checkpoint persistence and cursor reset logic |
| `backend/internal/communications/sync/delta_sync.go` | Created | Incremental delta synchronization runner |
| `backend/internal/communications/sync/subscription_manager.go` | Created | Graph change notification subscription manager |
| `backend/internal/communications/sync/worker.go` | Created | Async worker pool with per-account concurrency locking |
| `backend/internal/communications/sync/webhook_handler.go` | Created | Validation token handshake & notification handler |
| `backend/internal/communications/sync/scheduler.go` | Created | Periodic background subscription renewal & delta polling |
| `backend/internal/communications/sync/service.go` | Created | `SyncService` constructor, config loader, and lifecycle wiring |
| `backend/internal/communications/sync/sync_test.go` | Created | Unit & integration tests for all sync workflows |
| `backend/internal/communications/transport/handler.go` | Modified | Added `SetSyncTrigger` and `HandleTriggerSync` (`POST /accounts/{id}/sync`) |
| `backend/internal/server/server.go` | Modified | Integrated `SyncService` into server lifecycle (`Start()` and `Shutdown()`) |
| `backend/internal/server/routes.go` | Modified | Mounted public webhook route `/api/v1/communications/webhooks/microsoft` |

---

## 6. Acceptance Criteria Verification

- [x] **Initial Mailbox Synchronization:** Discovers folders, retrieves messages with conversation grouping, and initiates delta cursor tracking.
- [x] **Incremental Delta Synchronization:** Accurately processes creations, updates (read/unread, drafts), moves between folders, and deletions via `@removed`.
- [x] **Checkpoint Consistency Invariant:** Never commits delta cursor until database records and thread statistics are fully persisted.
- [x] **HTTP 410 Gone / `resyncRequired` Handling:** Automatically resets folder cursor and re-syncs entire folder cleanly.
- [x] **Webhook Validation Token Handshake:** Returns plain text HTTP 200 OK with `validationToken` within 10 seconds.
- [x] **Webhook Security & Deduplication:** Enforces `clientState` matching encrypted secrets; atomic deduplication in `comm_webhook_events`.
- [x] **Subscription Renewal Sweeper:** Proactively extends subscriptions within 24 hours of expiration; recovers cleanly from 404.
- [x] **Preservation of Existing Systems:** AWS SES (`ses_provider.go`, `email_messages`) and carrier email parsing (`carrier_email_handler.go`) remain 100% untouched.
- [x] **Test Verification:** 100% pass across all tests; backend builds cleanly.

Task 5 is fully accomplished. Execution has stopped and awaits review prior to commencing Task 6.

