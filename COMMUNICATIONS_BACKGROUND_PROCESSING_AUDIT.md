# PHASE 0 — COMMUNICATIONS BACKGROUND PROCESSING & SYNCHRONIZATION AUDIT

**Document Reference:** `COMMUNICATIONS_BACKGROUND_PROCESSING_AUDIT.md`  
**Task:** Task 15 — LogisticsHQ Background Processing and Email Synchronization Reliability  
**Date:** 2026-11-14T01:10:00+05:30  
**Status:** Audit Complete — Architecture Roadmap Finalized  

---

## 1. Executive Summary

This audit assesses the resilience, fault-tolerance, idempotency, and concurrency safety of the background synchronization, email ingestion, webhook notification, AI extraction, and outbound communication systems in LogisticsHQ.

While Tasks 10–14 established the core interfaces, database models, and UI workflows for Communications, the background execution model currently relies heavily on **in-memory Go channels** and **unbounded, unpersisted goroutines**. Process restarts, network blips, AI sidecar timeouts, or database transaction rollbacks risk dropped messages, unrecovered jobs, or inconsistent sync cursors.

Task 15 will establish a **durable, database-backed background job queue (`comm_background_jobs`)**, **lease-based distributed job claiming**, **exponential backoff with jitter**, **dead-letter recovery**, and **fine-grained operational monitoring**.

---

## 2. Comprehensive Subsystem Audit

### 2.1 Gmail Synchronization & History API
- **Implementation:** `backend/internal/communications/provider/gmail/client.go` (`FetchDeltaMessages`, `initialSync`).
- **Cursor Persistence:** `comm_folders.sync_cursor` stores the last processed `historyId`.
- **410 Gone / Expired History Recovery:** `client.go` line 287 explicitly checks `resp.StatusCode == 410 || resp.StatusCode == 404`, returning `ResyncNeeded: true`. `delta_sync.go` resets the cursor via `checkpoint.ResetCheckpoint()` and executes full folder reconciliation.
- **Identified Gap:** If a batch fails midway through parsing, the History ID could be skipped or lost if not committed strictly after DB insertion.

### 2.2 Gmail Pub/Sub Webhook Handling & Watch Renewal
- **Implementation:** `sync/webhook_handler.go` (`HandleGmailWebhook`), `sync/subscription_manager.go` (`RenewExpiringSubscriptions`).
- **Push Handling:** Validates base64 data envelope, extracts `emailAddress` and `historyId`, and enqueues sync via `worker.Enqueue()`.
- **Identified Gap:** The webhook returns HTTP 200 before synchronization completes. Because `worker.Enqueue()` uses an in-memory channel, a process restart immediately after returning HTTP 200 drops the sync event without durable retry.

### 2.3 Outlook Microsoft Graph Delta Sync & Webhooks
- **Implementation:** `provider/graph/provider.go` (`FetchDeltaMessages`), `sync/webhook_handler.go` (`HandleMicrosoftWebhook`).
- **Security Check:** Validates `clientState` against encrypted secret (`client_state_encrypted`) stored during subscription creation.
- **Validation Handshake:** Correctly echoes `validationToken` query param on subscription creation.
- **Identified Gap:** `HandleMicrosoftWebhook` marks events as `PROCESSED` in `comm_webhook_events` immediately upon enqueuing into the in-memory channel before delta sync actually executes.

### 2.4 Existing Sync Engine & Worker Architecture
- **Implementation:** `sync/worker.go` (`SyncWorker`), `sync/delta_sync.go` (`DeltaSynchronizer`).
- **Queue Mechanism:** Fixed-size in-memory channel `chan SyncJob` (capacity 200) with in-flight deduplication map `inFlight map[int64]bool`.
- **Identified Gap:**
  - Zero database persistence of queued tasks.
  - No visibility into queued, running, or failed synchronization tasks.
  - If queue capacity (200) is reached, jobs are dropped silently (`sync queue saturated; dropping sync job`).

### 2.5 AI Triage & RFQ Extraction Triggering
- **Implementation:** `sync/delta_sync.go` line 155 (`go func() { ds.aiTriage.ProcessMessage(...) }()`).
- **Identified Gap:**
  - Unbounded goroutine spawning on every message upsert. Syncing a folder with 500 new emails spawns 500 concurrent goroutines calling AI services.
  - Failures in `ProcessMessage` are ignored (`_, _ = ...`).
  - No retry mechanism if Gemini, OpenAI, or the Python sidecar is temporarily unavailable or rate-limited.

### 2.6 Outbound Email Operations
- **Implementation:** `comm_outbound_operations` (Migration 140).
- **Idempotency:** Enforces unique constraint on `(org_id, account_id, idempotency_key)`.
- **Identified Gap:** Unknown provider outcomes (e.g., timeout after request sent) remain in `PENDING` without automated status reconciliation against the provider Sent folder.

### 2.7 Database Schema & Transactions
- **Existing Tables:** `comm_accounts`, `comm_folders`, `comm_threads`, `comm_messages`, `comm_attachments`, `comm_subscriptions`, `comm_webhook_events`, `comm_outbound_operations`, `comm_rfq_associations`, `comm_ai_insights`, `comm_email_settings`, `comm_shipment_changes`.
- **Next Migration:** Migration 145 will introduce `comm_background_jobs` to provide enterprise-grade durability.

---

## 3. Reliability & Architecture Gaps Summary

| Subsystem | Current State | Risk / Vulnerability | Required Enhancement for Task 15 |
| :--- | :--- | :--- | :--- |
| **Job Queue** | In-memory Go channel (`chan SyncJob`) | Jobs lost on server restart or crash; queue saturation drops jobs | Durable MySQL table `comm_background_jobs` with transactional claiming and heartbeat leases |
| **AI Processing** | Unbounded `go func()` in delta sync loop | High concurrency spikes, DB connection exhaustion, unhandled errors | Queued `EMAIL_CLASSIFICATION` & `RFQ_EXTRACTION` jobs with exponential backoff |
| **Webhook Processing** | Marked `PROCESSED` upon enqueuing into RAM | Premature acknowledgement; if worker crashes, event is lost | Persist durable `EMAIL_INGESTION` job before acknowledging webhook |
| **Dead-Letter Queue** | None; failed jobs disappear | Silent failure of customer emails or RFQs | Explicit `DEAD_LETTER` status with operator inspection and manual retry endpoints |
| **Job Concurrency** | Unbounded for AI; fixed 2 workers for sync | Resource contention and lack of backpressure | Bounded worker pool with priority queues and configurable lease durations |
| **Operational Monitoring**| Settings page shows basic aggregate counts | Operators cannot see pending jobs, failed jobs, or retry history | Monitoring endpoints & UI cards for job telemetry and manual recovery |

---

## 4. Phase Roadmap & Execution Strategy

1. **Migration 145:** Create `comm_background_jobs` table supporting job types (`EMAIL_SYNC`, `EMAIL_INGESTION`, `EMAIL_CLASSIFICATION`, `RFQ_EXTRACTION`, `ATTACHMENT_EXTRACTION`, `THREAD_RECONCILIATION`, `CRM_ASSOCIATION`, `OUTBOUND_EMAIL`, `SUBSCRIPTION_RENEWAL`) and states (`PENDING`, `QUEUED`, `PROCESSING`, `SUCCEEDED`, `RETRY_WAIT`, `FAILED`, `DEAD_LETTER`, `CANCELLED`).
2. **Durable Job Engine (`backend/internal/communications/jobs/`):** Implement `JobQueue` and `JobWorkerPool` with atomic MySQL claiming (`UPDATE ... WHERE status = 'QUEUED' AND locked_at IS NULL LIMIT 1`), heartbeats, and exponential backoff retry.
3. **Integration with Sync & Webhooks:** Transition `webhook_handler.go` and `delta_sync.go` to enqueue durable jobs instead of spawning unmonitored goroutines.
4. **Operational Monitoring & Recovery APIs:** Add `GET /api/v1/communications/jobs`, `POST /api/v1/communications/jobs/{id}/retry`, and `GET /api/v1/communications/jobs/metrics`.
5. **Frontend Operational Visibility:** Expose background job health, queue depth, dead-letter count, and manual retry buttons in Email Settings / Workspace.
6. **Testing & Verification:** Comprehensive unit tests, 90+ scenario test plan, Playwright browser test suite with screenshot capture, and full regression verification.
