# LogisticsHQ — Communications Workspace: Synchronization & Webhook Operations Guide

**Scope:** Operations, Monitoring, Configuration, and Troubleshooting for Microsoft Graph Delta Synchronization & Webhook Notification Engine  
**Release Target:** Post-Task 5  
**Audience:** Platform Engineering, DevOps, SRE, and Systems Administrators  

---

## 1. Overview & System Topology

The LogisticsHQ Email & Communications Workspace uses a hybrid push-pull synchronization engine:
- **Push Notifications (Microsoft Graph Webhooks):** Real-time change events are sent to `/api/v1/communications/webhooks/microsoft`, authenticated via `clientState`, deduplicated in `comm_webhook_events`, and enqueued for immediate worker execution.
- **Incremental Delta Queries (Microsoft Graph Delta Sync):** Asynchronous workers query `/me/mailFolders/{id}/messages/delta` using delta links (`comm_folders.sync_cursor`), handling message ingestion, status updates, folder moves, and deletions.
- **Eventual Consistency Sweeper (Background Scheduler):** Periodic background tickers ensure active accounts are reconciled every 15 minutes, and expiring webhook subscriptions are renewed every 6 hours before their 70-hour expiration.

```
                      +-----------------------------+
                      |    Microsoft Graph API      |
                      +-----------------------------+
                        ^         |               |
   1. Periodic Delta    |         | 2. Push       | 3. Subscriptions
   Queries & Checkpoint |         |    Webhooks   |    (POST / PATCH)
                        v         v               v
               +--------------------------------------+
               |    LogisticsHQ Communications Engine |
               |                                      |
               |  +--------------------------------+  |
               |  |  WebhookHandler                |  |
               |  |  - Token Handshake (?token=..) |  |
               |  |  - HMAC clientState Verify     |  |
               |  |  - Atomic Event Deduplication  |  |
               |  +--------------------------------+  |
               |                  |                   |
               |                  v                   |
               |  +--------------------------------+  |
               |  |  SyncWorker Queue              |  |
               |  |  - Per-account mutex lock      |  |
               |  |  - Delta query loop            |  |
               |  |  - Thread & message rollup     |  |
               |  |  - Safe checkpoint commit      |  |
               |  +--------------------------------+  |
               |                  |                   |
               |                  v                   |
               |  +--------------------------------+  |
               |  |  Scheduler                     |  |
               |  |  - 6hr Sub renewal sweep       |  |
               |  |  - 15min Delta reconciliation  |  |
               |  +--------------------------------+  |
               +--------------------------------------+
                                  |
                                  v
                      +-----------------------------+
                      |   MySQL Database (Tenant)   |
                      |   - comm_accounts           |
                      |   - comm_folders            |
                      |   - comm_threads            |
                      |   - comm_messages           |
                      |   - comm_subscriptions      |
                      |   - comm_webhook_events     |
                      +-----------------------------+
```

---

## 2. Configuration & Environment Variables

The synchronization engine reads the following environment variables on startup:

| Variable | Required | Default | Description |
| :--- | :---: | :---: | :--- |
| `COMMUNICATIONS_WEBHOOK_URL` | **Yes** | — | Fully qualified public HTTPS notification URL (e.g., `https://api.logisticshq.com/api/v1/communications/webhooks/microsoft`). Microsoft Graph rejects non-HTTPS or private IP URLs. |
| `COMMUNICATIONS_TOKEN_KEY` | **Yes** | — | 32-byte hexadecimal or base64 key used by `TokenCipher` (AES-256-GCM) to encrypt OAuth tokens and webhook `clientState`. |
| `MICROSOFT_CLIENT_ID` | **Yes** | — | Azure Entra Application (client) ID. |
| `MICROSOFT_CLIENT_SECRET` | **Yes** | — | Azure Entra Application client secret for confidential token exchange. |
| `MICROSOFT_REDIRECT_URI` | **Yes** | — | Backend OAuth redirect URI (e.g., `https://api.logisticshq.com/api/v1/communications/oauth/outlook/callback`). |
| `MICROSOFT_AUTHORITY` | No | `https://login.microsoftonline.com/common` | Authority URL (`/common` for multi-tenant / work / school accounts). |
| `COMMUNICATIONS_SYNC_WORKERS` | No | `3` | Number of concurrent worker goroutines for processing account sync jobs. |
| `COMMUNICATIONS_RENEWAL_INTERVAL` | No | `6h` | Frequency of proactive webhook subscription renewal sweeps. |
| `COMMUNICATIONS_POLL_INTERVAL` | No | `15m` | Frequency of background delta reconciliation sweeps for active accounts. |

---

## 3. Microsoft Entra ID & Networking Prerequisites

### 3.1 Public Endpoint Requirements for Webhook Handshake
1. **Public HTTPS Reachability:** Microsoft Graph will only dispatch notifications to publicly reachable endpoints using standard SSL/TLS with trusted certificates (Let's Encrypt, DigiCert, AWS ACM). Self-signed certificates are rejected by Microsoft Graph.
2. **Strict Handshake Timeout (< 10 seconds):** When Microsoft Graph verifies a notification URL, it sends an HTTP request containing `?validationToken={token}`. The webhook handler must return HTTP 200 OK with `Content-Type: text/plain` and the plain token body within 10 seconds.
3. **Reverse Proxy / Load Balancer Configuration:** Ensure upstream reverse proxies (NGINX, Cloudflare, AWS ALB) preserve query parameters and do not transform `text/plain` bodies or drop incoming POST requests without an `Authorization` header.

### 3.2 Required Microsoft Graph API Scopes
The Entra ID app registration must have the following delegated permissions consented:
- `Mail.ReadWrite`: Required for reading messages, updating read/unread status, moving messages, and delta queries.
- `offline_access`: Required for maintaining persistent access via OAuth refresh tokens.
- `User.Read`: Required for retrieving user email and profile metadata during mailbox onboarding.

---

## 4. Telemetry & Monitoring

### 4.1 Log Prefixes & Severity
All synchronization logs emit structured prefixes for easy filtering in CloudWatch, Datadog, or Grafana Loki:

| Prefix | Level | Description |
| :--- | :---: | :--- |
| `[COMM_SYNC]` | INFO / WARN | Account sync lifecycle events (worker start, folder sync, checkpoints, retries). |
| `[COMM_WEBHOOK]` | INFO | Inbound change notifications, deduplication skips, and subscription matching. |
| `[COMM_WEBHOOK_SECURITY]` | **WARN / ALERT** | Invalid `clientState` received; possible spoofing or unauthorized payload attempt. |

### 4.2 Database Health Checks

#### Query 1: Active Mailboxes and Sync Status
```sql
SELECT 
    id, 
    org_id, 
    email_address, 
    status, 
    sync_retry_count, 
    last_synced_at, 
    last_sync_attempt_at, 
    last_sync_error
FROM comm_accounts
ORDER BY last_synced_at DESC;
```
*Healthy state:* `status = 'CONNECTED'`, `sync_retry_count = 0`, `last_sync_error IS NULL`.

#### Query 2: Active Webhook Subscriptions and Expiration
```sql
SELECT 
    id, 
    account_id, 
    org_id, 
    provider_subscription_id, 
    resource_path, 
    expires_at, 
    TIMESTAMPDIFF(HOUR, NOW(), expires_at) AS hours_until_expiration,
    renewed_at
FROM comm_subscriptions
ORDER BY expires_at ASC;
```
*Healthy state:* `hours_until_expiration > 12`. If `hours_until_expiration < 0`, subscription has expired and renewal is overdue.

#### Query 3: Recent Inbound Webhook Events & Deduplication
```sql
SELECT 
    account_id, 
    change_type, 
    status, 
    COUNT(*) AS event_count, 
    MAX(received_at) AS latest_event
FROM comm_webhook_events
WHERE received_at >= NOW() - INTERVAL 24 HOUR
GROUP BY account_id, change_type, status;
```

---

## 5. Operational Runbooks

### Runbook 1: Manual On-Demand Mailbox Synchronization
When an operator or user needs to force an immediate synchronization of a connected account:
1. Identify the target `account_id` and an authenticated admin session token.
2. Execute the trigger endpoint:
```bash
curl -X POST https://api.logisticshq.com/api/v1/communications/accounts/{account_id}/sync \
  -H "Authorization: Bearer <AUTH_TOKEN>"
```
3. To force a full folder reconciliation (resetting cursors):
```bash
curl -X POST "https://api.logisticshq.com/api/v1/communications/accounts/{account_id}/sync?force=true" \
  -H "Authorization: Bearer <AUTH_TOKEN>"
```
*Expected response:* HTTP 202 Accepted (`{"status":"accepted"}`).

---

### Runbook 2: Investigating Account in ERROR Status (`sync_retry_count >= 5`)
**Symptom:** Mailbox has `status = 'ERROR'` in `comm_accounts` and `sync_retry_count >= 5`.

1. **Check `last_sync_error` in Database:**
   ```sql
   SELECT email_address, last_sync_error, sync_retry_count, token_expires_at 
   FROM comm_accounts WHERE status = 'ERROR';
   ```
2. **Common Root Causes & Resolutions:**
   - **Invalid / Revoked Refresh Token (`invalid_grant`):** The user changed their Microsoft password or revoked consent. Ask the user to reconnect Outlook via `/settings/communications`.
   - **Graph Throttling (HTTP 429):** The mailbox received excessive API calls. The engine automatically backs off according to `Retry-After`. If persistent, reduce worker concurrency via `COMMUNICATIONS_SYNC_WORKERS`.
   - **Corrupt Mailbox Data:** Trigger a full sync via Runbook 1 (`?force=true`).

---

### Runbook 3: Investigating HTTP 410 Gone / `resyncRequired`
**Symptom:** Log entry shows:
`[COMM_SYNC] Delta token expired/invalid for folder X. Initiating full folder reconciliation.`

1. **Behavior:** This is normal Microsoft Graph behavior when a delta cursor expires (older than ~30 days) or Microsoft undergoes internal mailbox reorganization.
2. **Automated Recovery:** The `DeltaSynchronizer` automatically resets `comm_folders.sync_cursor` to empty string and restarts initial delta query pagination.
3. **Action Required:** None, unless the log reports `delta resync required loop detected`. In that rare case, verify if Microsoft 365 Exchange Online is having service incidents.

---

### Runbook 4: Verifying Webhook Endpoint Health
To verify from an external host that the webhook endpoint is properly accepting validation handshakes:
```bash
curl -i -X POST "https://api.logisticshq.com/api/v1/communications/webhooks/microsoft?validationToken=test-probe-12345"
```
**Expected Response:**
```http
HTTP/1.1 200 OK
Content-Type: text/plain; charset=utf-8

test-probe-12345
```
*If HTTP 403 or HTML is returned:* The load balancer, WAF, or AuthGuard is incorrectly blocking the unauthenticated webhook path. Verify route exclusion in `backend/internal/server/routes.go`.

---

## 6. Disaster Recovery & Rollback

### Rollback Migration 139
If Migration 139 needs to be rolled back:
```bash
cd backend
# Execute migrate down
go run internal/database/migrations/runner.go down
```
*SQL executed:*
```sql
ALTER TABLE comm_accounts DROP COLUMN IF EXISTS sync_retry_count;
ALTER TABLE comm_accounts DROP COLUMN IF EXISTS last_sync_attempt_at;
DROP TABLE IF EXISTS comm_webhook_events;
```

### Resetting Stuck Mailbox Locks
Worker concurrency uses in-memory `sync.Map` locks tied to process execution. If a server process terminates unexpectedly mid-sync, restarting the server container immediately clears all active locks. The background scheduler will automatically pick up and reconcile all accounts within 15 minutes.

