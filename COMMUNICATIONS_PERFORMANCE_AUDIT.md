# LogisticsHQ Communications Workspace — Performance & Scalability Audit
**Document ID:** `COMMUNICATIONS_PERFORMANCE_AUDIT.md`  
**Phase:** 0 (Comprehensive Read-Only Performance Audit)  
**Target Module:** Communications, Email Workspace, AI Triage & Background Synchronization  
**Status:** Completed  
**Audit Date:** 2026-11-14  

---

## 1. Executive Summary

A comprehensive, read-only performance audit of the LogisticsHQ Communications architecture was conducted across backend services, database schema and query access patterns, background workers, AI triage pipelines, and the React frontend workspace.

The system features robust architectural foundations established in Tasks 10–16 (OAuth token encryption, multi-tenant isolation, idempotent outbound operations, and human-in-the-loop RFQ creation). However, critical scalability bottlenecks were identified that threaten performance under high-concurrency enterprise workloads (hundreds of connected mailboxes, high-volume synchronization, and thousands of incoming emails per hour):

1. **Unbounded Goroutine Spawning:** In `sync/delta_sync.go`, an unthrottled goroutine is spawned for every single newly synchronized email to execute AI triage and entity extraction. Under initial sync or bulk email import, this triggers hundreds of concurrent LLM calls, causing provider rate-limiting (HTTP 429), memory spikes, and database pool starvation.
2. **Sequential Multi-Query Round Trips:** `GetAIProcessingActivity` executes 8 individual SQL queries sequentially for telemetry data that can be resolved in a single conditional aggregation query. Similarly, `GetThreadDetail` executes 5 separate database queries sequentially.
3. **Missing High-Cardinality Composite Indexes:** `comm_threads` lacks a composite index on `(org_id, account_id, last_message_at DESC)`, forcing MySQL to perform index merges or filesorts. `comm_messages` lacks `(folder_id, thread_id)` and `(org_id, thread_id, received_at ASC)`.
4. **Memory-Intensive Full Message & Attachment Loading:** `ListMessagesByThread` eagerly queries full `MEDIUMTEXT` bodies (`body_text`, `body_html`) for every message in a thread. `DownloadAttachment` loads the entire file into memory via `os.ReadFile` rather than streaming chunked bytes.
5. **Worker Queue Drop on Saturation:** `SyncWorker` relies on an in-memory channel of size 200 with 2 workers; when saturated, incoming synchronization jobs are silently dropped without persistent dead-letter or backpressure mechanisms.
6. **Frontend Cascading Renders & Un-debounced Search:** `EmailWorkspacePage` triggers 4 cascading `useEffect` updates on mailbox selection, lacks request cancellation (`AbortController`) on fast thread switching, and executes un-debounced client-side filtering on every keystroke.

---

## 2. Current Communications Architecture

The Communications module comprises the following core components:
```
                                 ┌─────────────────────────────────┐
                                 │       React Frontend            │
                                 │   (/dashboard/communications)   │
                                 └───────────────┬─────────────────┘
                                                 │ HTTP / JSON
                                                 ▼
                                 ┌─────────────────────────────────┐
                                 │     Communications Handler      │
                                 │      (transport/handler.go)     │
                                 └───────────────┬─────────────────┘
                                                 │
                                                 ▼
                                 ┌─────────────────────────────────┐
                                 │     Communications Service      │
                                 │      (service/service.go)       │
                                 └───────┬───────────────┬─────────┘
                                         │               │
                 ┌───────────────────────┘               └───────────────────────┐
                 ▼                                                               ▼
  ┌───────────────────────────────┐                               ┌───────────────────────────────┐
  │     AI Triage Service         │                               │     Provider Registry         │
  │     (service/ai_triage.go)    │                               │     (Gmail & MS Graph)        │
  └──────────────┬────────────────┘                               └──────────────┬────────────────┘
                 │                                                               │
                 ▼                                                               ▼
  ┌───────────────────────────────┐                               ┌───────────────────────────────┐
  │    Python Sidecar / LLM       │                               │   Delta Synchronizer / Sync   │
  │    (ai.SidecarClient)         │                               │   (sync/delta_sync.go)        │
  └───────────────────────────────┘                               └──────────────┬────────────────┘
                                                                                 │
                                                                                 ▼
                                                                  ┌───────────────────────────────┐
                                                                  │     MySQL 8.0 Repository      │
                                                                  │   (repository/repository.go)  │
                                                                  └───────────────────────────────┘
```

---

## 3. Backend Performance Bottlenecks

### 3.1 Unbounded AI Goroutine Creation in Delta Sync
- **Location:** `backend/internal/communications/sync/delta_sync.go:152-165`
- **Issue:** For every message in an ingested batch, the synchronizer launches a separate goroutine:
  ```go
  if ds.aiTriage != nil && msg.ID > 0 {
      go func() {
          _, _ = ds.aiTriage.ProcessMessage(asyncCtx, oID, mID)
      }()
  }
  ```
- **Impact:** Ingesting 500 emails spawns 500 simultaneous goroutines. This overwhelms the database connection pool, exhausts Python AI sidecar sockets, and exceeds upstream Gemini/OpenAI rate limits (HTTP 429).
- **Recommendation:** Implement a bounded AI worker pool with a buffered channel and rate limiter (e.g. semaphore bounded to 4–8 concurrent AI workers).

### 3.2 Sequential Database Queries in Telemetry and Thread Detail
- **Location 1:** `backend/internal/communications/repository/repository.go:1978-2026` (`GetAIProcessingActivity`)
  - **Issue:** Executes 8 sequential `SELECT COUNT(*)` and `SELECT MAX(...)` queries.
  - **Impact:** 8 round trips at 5–15ms latency per query adds 40–120ms unnecessary overhead per telemetry poll.
  - **Recommendation:** Consolidate into a single conditional aggregation query:
    ```sql
    SELECT 
      COUNT(*) AS total_synchronized,
      SUM(CASE WHEN is_logistics_related = 1 THEN 1 ELSE 0 END) AS logistics_identified,
      SUM(CASE WHEN is_logistics_related = 0 OR processing_status = 'EXCLUDED' THEN 1 ELSE 0 END) AS non_logistics_excluded,
      SUM(CASE WHEN intent = 'RFQ_REQUEST' THEN 1 ELSE 0 END) AS potential_rfqs,
      SUM(CASE WHEN intent = 'RFQ_REQUEST' AND review_status = 'PENDING' THEN 1 ELSE 0 END) AS rfqs_awaiting_review,
      SUM(CASE WHEN processing_status = 'FAILED' THEN 1 ELSE 0 END) AS failed_jobs,
      MAX(CASE WHEN processing_status = 'PROCESSED' THEN updated_at END) AS last_success_at
    FROM comm_ai_insights WHERE org_id = ?;
    ```
- **Location 2:** `backend/internal/communications/service/service.go:338-364` (`GetThreadDetail`)
  - **Issue:** 5 sequential queries (`GetThreadByID`, `ListMessagesByThread`, `ListLeadAssociationsByThread`, `ListCustomerAssociationsByThread`, `ListRFQAssociationsByThread`).
  - **Recommendation:** Parallelize association queries or batch CRM lookups into a single joined query.

### 3.3 Duplicate Association Lookup in AI Triage
- **Location:** `backend/internal/communications/service/ai_triage.go:144` and `ai_triage.go:214`
- **Issue:** `s.repo.ListRFQAssociationsByThread(ctx, orgID, msg.ThreadID)` is executed twice within the same execution path of `ProcessMessage`.
- **Recommendation:** Cache `rfqAssocs` from the first lookup and reuse it for shipment change detection.

### 3.4 In-Memory Full File Buffering in Attachment Downloads
- **Location:** `backend/internal/communications/service/outbound.go:727`
- **Issue:** `os.ReadFile(cleanPath)` loads the entire attachment into a byte array in memory before sending it via HTTP.
- **Impact:** Downloading multiple 25MB attachments concurrently consumes hundreds of megabytes of heap memory and triggers frequent GC pauses.
- **Recommendation:** Expose an `io.ReadCloser` (or `io.Reader`) streaming interface and stream files directly to the HTTP response using `io.Copy` with a bounded 32KB buffer.

### 3.5 Worker Queue Saturation and Dropped Jobs
- **Location:** `backend/internal/communications/sync/worker.go:80-103`
- **Issue:** `queue` channel has capacity 200. On saturation, `select { case w.queue <- job: default: ... }` drops the job with only a log message.
- **Recommendation:** Implement persistent retry tracking (`sync_retry_count` in `comm_accounts`) and a dead-letter recovery mechanism for dropped sync tasks.

---

## 4. Database Performance and Index Analysis

### 4.1 Index Coverage Review
| Table | Existing Indexes | Missing / Sub-Optimal Indexes | Impact |
|---|---|---|---|
| `comm_threads` | `uq_comm_thread_provider (account_id, provider_thread_id)`<br>`idx_comm_thread_last_msg (account_id, last_message_at DESC)`<br>`idx_comm_thread_org (org_id, last_message_at DESC)` | Composite: `(org_id, account_id, last_message_at DESC)`<br>Filter index: `(org_id, account_id, is_starred, last_message_at DESC)` | Filter queries filtering by `org_id` and `account_id` cannot use a single index covering both tenant and mailbox scope while maintaining sort order. |
| `comm_messages` | `uq_comm_msg_provider (account_id, provider_message_id)`<br>`idx_comm_msg_thread (thread_id, received_at ASC)`<br>`idx_comm_msg_folder (folder_id, received_at DESC)` | Composite: `(org_id, thread_id, received_at ASC)`<br>Join index: `(folder_id, thread_id)` | Listing thread messages requires secondary index lookup on `thread_id` and table lookup for `org_id`. Joining `folder_id` in thread list triggers filesort. |
| `comm_attachments` | `idx_comm_att_message (message_id)` | Composite: `(org_id, message_id)` | Scoped attachment lookup requires secondary filtering. |
| `comm_ai_insights` | `uk_comm_msg_insight (org_id, message_id)`<br>`idx_comm_insights_thread (org_id, thread_id)`<br>`idx_comm_insights_status (org_id, processing_status, is_logistics_related)` | Existing indexes are well-structured; add `(org_id, created_at DESC)` for operational history. | Operational metrics and history queries scan broader ranges. |
| `comm_outbound_operations` | `uq_comm_outbound_idempotency (org_id, account_id, idempotency_key)`<br>`idx_comm_outbound_status (account_id, status)` | Composite: `(org_id, account_id, status, created_at DESC)` | Outbound audit dashboard requires filesort on timestamp. |

### 4.2 Query Optimization for `ListThreadsByAccount` and Folder Filtering
In `repository.go:620-631`:
```sql
SELECT DISTINCT t.id, t.account_id, t.org_id, t.provider_thread_id, t.subject,
       t.snippet, t.first_message_at, t.last_message_at, t.message_count,
       t.unread_count, t.has_attachments, t.is_archived, t.is_starred,
       t.created_at, t.updated_at
FROM comm_threads t
JOIN comm_messages m ON m.thread_id = t.id
WHERE t.org_id = ? AND t.account_id = ? AND m.folder_id = ?
ORDER BY t.last_message_at DESC
LIMIT ? OFFSET ?;
```
- **Bottleneck:** `SELECT DISTINCT` with `ORDER BY t.last_message_at DESC` across an un-indexed join on `(folder_id, thread_id)` causes MySQL to create an on-disk temporary table and filesort.
- **Remedy:** Add index `idx_comm_msg_folder_thread (folder_id, thread_id)` to `comm_messages` and rewrite the query using an `EXISTS` subquery to avoid `DISTINCT` deduplication overhead:
  ```sql
  SELECT t.id, t.account_id, t.org_id, t.provider_thread_id, t.subject,
         t.snippet, t.first_message_at, t.last_message_at, t.message_count,
         t.unread_count, t.has_attachments, t.is_archived, t.is_starred,
         t.created_at, t.updated_at
  FROM comm_threads t
  WHERE t.org_id = ? AND t.account_id = ?
    AND EXISTS (
      SELECT 1 FROM comm_messages m 
      WHERE m.thread_id = t.id AND m.folder_id = ?
    )
  ORDER BY t.last_message_at DESC
  LIMIT ? OFFSET ?;
  ```

---

## 5. Frontend Performance Bottlenecks

### 5.1 Cascading `useEffect` Waterfall
In `frontend/src/pages/dashboard/Communications/EmailWorkspacePage.jsx`:
1. `loadAccounts()` resolves and updates `activeAccount`.
2. `useEffect([activeAccount])` fires `loadFolders()`, updating `activeFolder`.
3. `useEffect([activeAccount, activeFolder])` fires `loadThreads()`, updating `threads` and `selectedThread`.
4. `useEffect([selectedThread, activeAccount])` fires `loadThreadDetail()`.
- **Impact:** 4 sequential HTTP round-trips and 4 re-render cycles before the user sees message content.
- **Remedy:** Coordinate mailbox initialization to fetch initial folder and thread lists in parallel or in a single consolidated payload.

### 5.2 Lack of Stale Request Cancellation (`AbortController`)
- **Issue:** When a user navigates quickly through conversations in `ConversationListColumn`, multiple `getThreadDetail` promises are in flight simultaneously. If an earlier slow request completes after a newer request, stale thread details overwrite the UI state.
- **Remedy:** Attach an `AbortController` signal to `communicationsService.getThreadDetail` and cancel previous in-flight requests on thread selection change.

### 5.3 Client-Side Search and Missing Debounce
- **Issue:** In `ConversationListColumn.jsx:23-32`, search filtering is computed synchronously in `useMemo` on every keystroke (`onChange={(e) => setSearchQuery(e.target.value)}`). For large conversation lists, this blocks the main UI thread. Furthermore, it only searches the locally loaded threads, not the full mailbox dataset.
- **Remedy:** Implement a 300ms debounce on the search input and integrate backend search querying (`/threads?search=...`).

### 5.4 Missing Pagination / Infinite Scrolling in Conversation List
- **Issue:** `ConversationListColumn` only displays the first 50 threads loaded initially. There is no pagination UI or "Load More" trigger, making messages beyond item 50 inaccessible.
- **Remedy:** Add pagination controls or an infinite scroll trigger that fetches subsequent pages with offset/cursor parameters.

---

## 6. Existing Monitoring Capabilities vs Missing Metrics

### 6.1 Existing Capabilities
- Webhook deduplication and status logging in `comm_webhook_events`.
- Mailbox `last_synced_at`, `last_sync_error`, `sync_retry_count` in `comm_accounts`.
- Outbound idempotency and status in `comm_outbound_operations`.
- Aggregated AI triage metrics in `GetAIProcessingActivity`.

### 6.2 Missing Metrics (Phase 8 Requirements)
1. **API Latency & Throughput:** No histogram tracking p50, p95, p99 for mailbox, thread, or search endpoints.
2. **Sync Duration & Failure Rates:** No duration timing on delta sync cycles or provider throttling counts (HTTP 429).
3. **Queue Health:** No queue depth gauges, oldest pending job age, or active worker pool utilization metrics.
4. **AI Latency & Token Telemetry:** No measurement of LLM classification duration, fallback rates, or token usage counters.
5. **End-to-End Tracing:** Lack of structured correlation IDs propagated across:
   `Webhook Notification -> Delta Sync -> Message Ingestion -> AI Triage -> RFQ Creation -> Outbound Send`.

---

## 7. Prioritized Optimization Roadmap

| Priority | Category | Action Item | Target Phase | Expected Impact |
|---|---|---|---|---|
| **P0** | Backend / AI | Bound AI triage goroutine concurrency with buffered worker pool & rate limiter | Phase 4, Phase 5 | Eliminates HTTP 429 throttling; caps memory usage. |
| **P0** | Database | Add composite indexes `comm_threads(org_id, account_id, last_message_at DESC)` and `comm_messages(folder_id, thread_id)` | Phase 2 | Prevents table scans & filesorts; cuts query latency >70%. |
| **P1** | Database | Optimize `ListThreadsByAccount` with `EXISTS` subquery to remove `SELECT DISTINCT` filesort | Phase 2 | Eliminates temporary disk tables on folder listings. |
| **P1** | Backend | Consolidate 8-query `GetAIProcessingActivity` into single conditional aggregation | Phase 2 | Reduces telemetry query round trips from 8 to 2. |
| **P1** | Frontend | Implement `AbortController` cancellation for rapid conversation navigation | Phase 7 | Prevents race conditions and stale thread renders. |
| **P1** | Frontend | Debounce search input (300ms) and add pagination controls to conversation list | Phase 7 | Eliminates keystroke UI lag; enables browsing beyond 50 items. |
| **P2** | Backend / Storage | Stream attachment downloads via `io.Copy` with 32KB buffer instead of `os.ReadFile` | Phase 6 | Prevents large heap allocations during concurrent file downloads. |
| **P2** | Observability | Implement structured metrics collector and operational analytics dashboard | Phase 8, Phase 9 | Provides real-time visibility into queue depth, sync lag, and errors. |

---

*Phase 0 Performance Audit completed. Proceeding to Phase 1: Performance Baselines and SLOs.*

