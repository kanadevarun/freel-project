# COMMUNICATIONS INCIDENT RESPONSE RUNBOOK
**Target Module:** LogisticsHQ Communications & Email Workspace  
**Document:** Standard Operating Procedures (SOPs) for Operational Incidents  
**Audience:** Site Reliability Engineers, On-Call Engineers, Support Escalation  
**Status:** APPROVED & ACTIVE

---

## 1. Incident Classification & Severity Matrix

| Severity | Definition | Target MTTA | Target MTTR | Escalation Path |
| :---: | :--- | :---: | :---: | :--- |
| **SEV-1** | Total communications outage, tenant isolation breach, or encrypted credential corruption | 5 mins | 30 mins | On-Call Lead + VP Engineering + Security Lead |
| **SEV-2** | Provider synchronization halted across multiple organizations, or outbound email failing | 15 mins | 2 hours | Primary On-Call SRE + Backend Tech Lead |
| **SEV-3** | Single mailbox sync failure, webhook delay, or AI classification falling back to heuristics | 30 mins | 8 hours | On-Call Engineer |
| **SEV-4** | Cosmetic UI issue, minor telemetry discrepancy, non-blocking warning logs | 4 hours | Next Sprint | Bug Triage Queue |

---

## 2. Standard Operating Procedures (SOPs)

### SOP-01: Microsoft Graph Throttling & Outage (HTTP 429 / 503)
- **Symptoms**: Logs show `graph: request failed with status 429 Too Many Requests` or `Retry-After` headers.
- **Root Cause**: Organization mailbox exceeded Microsoft Graph tenant request rate quotas.
- **Mitigation**:
  1. Inspect `Retry-After` header value in application logs.
  2. Verify backoff logic in `backend/internal/communications/provider/graph/client.go`:
     - System automatically applies exponential backoff with jitter up to 5 retries.
  3. If tenant-wide throttle persists, temporarily increase sync poll interval:
     - Update `POLL_INTERVAL=30m` in worker configuration.
  4. Check Microsoft 365 Service Health Dashboard at `portal.office.com`.

### SOP-02: Google Pub/Sub Webhook Delivery Failure & 410 Recovery
- **Symptoms**: Delta sync stops advancing; logs show `gmail: History ID expired or invalidated (HTTP 404/410)`.
- **Root Cause**: Google Gmail History IDs expire after ~7 days or after heavy bulk folder updates.
- **Mitigation**:
  1. The sync engine automatically handles `resync_needed = true` by purging obsolete cursors and falling back to a full incremental reconciliation.
  2. To manually trigger a fresh sync for an affected account:
     ```bash
     curl -X POST -H "Authorization: Bearer $ADMIN_JWT" \
       https://api.logisticshq.in/api/v1/communications/accounts/{account_id}/sync?force_full=true
     ```
  3. Verify Google Cloud Pub/Sub subscription health in GCP Console:
     `gcloud pubsub subscriptions describe logisticshq-gmail-sub`

### SOP-03: AI Provider Outage or Timeout (Gemini / OpenAI)
- **Symptoms**: Email ingestion succeeds, but AI triage status remains `PENDING` or displays `Fallback Heuristic Extraction`.
- **Root Cause**: Upstream LLM provider latency spike or service degradation.
- **Mitigation**:
  1. Verify AI Gateway circuit breaker state:
     - Timeout is strictly bounded to 8 seconds; worker does not hang.
  2. The system automatically engages deterministic regex-based freight entity extractors:
     - Standard container sizes (20ft, 40ft, 40HC) and port codes (UN/LOCODE) continue to be extracted without LLM dependency.
  3. When upstream LLM recovers, trigger batch re-triage:
     ```bash
     curl -X POST -H "Authorization: Bearer $ADMIN_JWT" \
       https://api.logisticshq.in/api/v1/communications/threads/{thread_id}/triage
     ```

### SOP-04: Database Connection Pool Exhaustion
- **Symptoms**: API returns HTTP 500 with `Error 1040: Too many connections` or queries timing out waiting for pool connection.
- **Mitigation**:
  1. Inspect active MySQL connection count:
     ```sql
     SHOW STATUS LIKE 'Threads_connected';
     SHOW FULL PROCESSLIST;
     ```
  2. Check for long-running transactions blocking `comm_threads` table:
     ```sql
     SELECT * FROM information_schema.innodb_trx ORDER BY trx_started ASC;
     ```
  3. Adjust pool sizing in ECS task definition:
     - Set `DB_MAX_OPEN_CONNS=50` and `DB_MAX_IDLE_CONNS=25`.

### SOP-05: OAuth Credential Rotation (Google / Microsoft Secret Expiry)
- **Symptoms**: Token code exchanges fail with `invalid_client` or `AADSTS7000215`.
- **Mitigation**:
  1. In Google Cloud Console or Microsoft Entra ID, generate a new Client Secret.
  2. Update secret in AWS Secrets Manager:
     ```bash
     aws secretsmanager update-secret \
       --secret-id logisticshq/prod/communications \
       --secret-string '{"GOOGLE_CLIENT_SECRET":"new_secret_val"}'
     ```
  3. Restart backend API tasks to load the rotated secret:
     ```bash
     aws ecs update-service --cluster logisticshq-prod --service backend-api --force-new-deployment
     ```
  4. Note: Existing encrypted user tokens remain valid; only new connections and token refreshes utilize the rotated client secret.

### SOP-06: Outbound Email Dispatch Duplication Protection
- **Symptoms**: Customer reports receiving duplicate quotation emails.
- **Root Cause**: Upstream network timeout caused client retry while initial message sent successfully.
- **Mitigation**:
  1. Query `comm_outbound_operations` table to inspect the idempotency key:
     ```sql
     SELECT * FROM comm_outbound_operations WHERE idempotency_key = '...' OR mailbox_id = '...';
     ```
  2. The system checks `comm_outbound_operations` prior to invoking provider `SendEmail`:
     - If key exists with status `SENT`, duplicate dispatch is rejected with HTTP 409 / idempotent cached response.

