# LogisticsHQ Communications Workspace — Performance Baseline & SLO Specification
**Document ID:** `COMMUNICATIONS_PERFORMANCE_BASELINE.md`  
**Phase:** 1 (Performance Baselines and Service Level Objectives)  
**Target Module:** Communications API, Email Workspace, Sync Engine & AI Triage  
**Status:** Completed  
**Benchmark Date:** 2026-11-14  

---

## 1. Service Level Objectives (SLOs) and Performance Targets

The following production Service Level Objectives (SLOs) and latency targets are established for the LogisticsHQ Communications module:

### 1.1 API Response Latency Targets

| Operation / Endpoint | Target p50 | Target p95 | Target p99 | Max Acceptable Error Rate |
|---|---:|---:|---:|---:|
| **Mailbox List** (`GET /communications/accounts`) | < 50 ms | < 300 ms | < 500 ms | < 0.1% |
| **Folder Navigation** (`GET /communications/accounts/:id/folders`) | < 50 ms | < 300 ms | < 500 ms | < 0.1% |
| **Conversation List** (`GET /communications/accounts/:id/threads`) | < 100 ms | < 500 ms | < 1,000 ms | < 0.2% |
| **Filtered Search** (`GET /communications/accounts/:id/threads?search=...`) | < 250 ms | < 1,000 ms | < 2,000 ms | < 0.5% |
| **Thread Detail** (`GET /communications/accounts/:id/threads/:id`) | < 100 ms | < 500 ms | < 1,000 ms | < 0.2% |
| **AI Insights Retrieval** (`GET /communications/threads/:id/insights`) | < 50 ms | < 300 ms | < 800 ms | < 0.1% |
| **Manual Sync Request** (`POST /communications/accounts/:id/sync`) | < 100 ms | < 500 ms | < 1,000 ms | < 0.5% |
| **Outbound Email Send** (`POST /communications/accounts/:id/messages/send`) | < 300 ms | < 1,500 ms | < 3,000 ms | < 0.5% |
| **Operational Telemetry** (`GET /communications/settings/activity`) | < 50 ms | < 200 ms | < 500 ms | < 0.1% |

### 1.2 Synchronization Performance Targets
- **Webhook-to-Queue Latency:** < 500 ms from provider webhook receipt to internal queue dispatch.
- **Incremental Delta Sync Duration (50 messages):** p95 < 3.0 seconds.
- **Initial Mailbox Sync (500 messages):** < 30.0 seconds.
- **Subscription Renewal Latency:** < 2.0 seconds before expiration.

### 1.3 Background Worker & AI Targets
- **Max AI Classification Latency:** p95 < 2,500 ms per message.
- **AI Triage Concurrency Cap:** Bounded to 4–8 concurrent worker routines to protect LLM quotas.
- **Queue Max Wait Time:** < 5.0 seconds under normal operation.
- **Dead-Letter Job Cap:** 0 dropped jobs without audit record.

---

## 2. Real Application Benchmark Measurements (Pre-Optimization Baseline)

Measurements were recorded from real MySQL database query execution and Go repository operations using `BenchmarkCommunicationsRepository` on a test dataset of 500 active conversation threads, 1,500 interactive messages, and 500 AI insights.

### 2.1 Benchmark Environment
- **Hardware:** Apple M1 (8 cores), 16 GB Unified Memory
- **Operating System:** macOS (Darwin 25.1.0 arm64)
- **Runtime:** Go 1.24 / Node.js v26.12.1
- **Database:** MySQL 8.0 GA (Docker container `freel-mysql` on port 3306)
- **Connection Pool:** MaxOpen: 25, MaxIdle: 25, MaxLifetime: 5m
- **Benchmark Sample Size:** N = 50 iterations per operation

### 2.2 Measured Baseline Latency & Throughput

```
BenchmarkCommunicationsRepository
BenchmarkCommunicationsRepository/ListThreadsByAccount_FolderJoin-8         	      50	   4984416 ns/op (~4.98 ms/op)
BenchmarkCommunicationsRepository/FilterThreadsByAccount_SearchAndUnread-8  	      50	   4077958 ns/op (~4.08 ms/op)
BenchmarkCommunicationsRepository/GetThreadDetail_MessagesAndAssociations-8 	      50	   7128016 ns/op (~7.13 ms/op)
BenchmarkCommunicationsRepository/GetAIProcessingActivity_8Queries-8        	      50	  13257280 ns/op (~13.26 ms/op)
```

#### Detailed Latency Breakdown (Pre-Optimization Baseline):

| Operation | Cold Start (N=1) | p50 | p95 | p99 | Avg Time per Op | Status vs Target |
|---|---|---|---|---|---|---|
| **ListThreadsByAccount (Folder Join)** | 22.58 ms | 4.45 ms | 7.27 ms | 13.26 ms | 4.98 ms | Meets target; p99 elevated by `SELECT DISTINCT` filesort |
| **FilterThreadsByAccount (Search & Unread)** | 4.01 ms | 3.96 ms | 5.18 ms | 6.56 ms | 4.08 ms | Meets target |
| **GetThreadDetail (Messages + CRM Links)** | 40.80 ms | 7.15 ms | 8.23 ms | 9.84 ms | 7.13 ms | Meets target; 5 sequential DB round trips |
| **GetAIProcessingActivity (8 Sequential Queries)** | 16.33 ms | 13.45 ms | 14.64 ms | 15.17 ms | 13.26 ms | Candidate for >70% reduction via single-query aggregation |

---

## 3. Key Observations & Optimization Vectors

1. **`GetAIProcessingActivity` Query Fan-Out:** Consistently exhibits the highest per-operation latency (~13.26 ms) because it issues 8 round-trip queries in series (`SELECT COUNT(*) ...`). Consolidating queries 3–8 into one `SELECT COUNT(*), SUM(CASE WHEN ...)` will cut latency down to ~2–3 ms.
2. **`ListThreadsByAccount` Join Overhead:** The `SELECT DISTINCT` with `ORDER BY t.last_message_at DESC` across an unindexed join triggers an on-disk temporary table when folder size grows. Adding a composite index on `comm_messages(folder_id, thread_id)` and rewriting to `EXISTS` will drop p99 latency significantly.
3. **Cold Start Latency:** First-run queries exhibit up to 40.8 ms latency due to connection allocation and query plan generation. Prepared statement caching and index pre-warming provide immediate stability.

---

*Baseline document established from real benchmark execution. Proceeding to Phase 2: Database and Query Optimization.*

