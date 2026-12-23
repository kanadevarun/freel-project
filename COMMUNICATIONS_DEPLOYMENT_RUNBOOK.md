# COMMUNICATIONS DEPLOYMENT RUNBOOK
**Target System:** LogisticsHQ Communications & Email Workspace  
**Deployment Model:** Zero-Downtime Blue/Green or Rolling Deployment  
**Required Role:** Release Engineer / DevOps Lead with Production Access  
**Status:** PRODUCTION STANDARD

---

## 1. Pre-Deployment Prerequisites

Before executing a production deployment, ensure the following steps are confirmed:

- [ ] **Database Snapshot**: Create a manual pre-deployment snapshot of the AWS RDS Aurora cluster.
  ```bash
  aws rds create-db-cluster-snapshot \
    --db-cluster-identifier logisticshq-prod-aurora \
    --db-cluster-snapshot-identifier logisticshq-pre-comm-deploy-$(date +%Y%m%d%H%M)
  ```
- [ ] **Secrets Verification**: Ensure AWS Secrets Manager contains valid keys:
  - `COMMUNICATIONS_ENCRYPTION_KEY` (32-byte Base64 key)
  - `GOOGLE_CLIENT_ID` & `GOOGLE_CLIENT_SECRET`
  - `MICROSOFT_CLIENT_ID` & `MICROSOFT_CLIENT_SECRET`
  - `S3_BUCKET` (Private bucket with SSE-S3 encryption enabled)
- [ ] **Domain & Ingress Whitelisting**:
  - Whitelist `https://api.logisticshq.in/api/v1/communications/oauth/gmail/callback` in Google Cloud Console.
  - Whitelist `https://api.logisticshq.in/api/v1/communications/oauth/outlook/callback` in Microsoft Entra Admin Center.
- [ ] **Build Artifacts Verified**:
  - Backend Docker image tagged: `registry.logisticshq.in/backend:v1.18.0`
  - Frontend production static bundle built and hashed: `npm run build`

---

## 2. Deployment Execution Sequence

```mermaid
sequenceDiagram
    autonumber
    participant DevOps as Release Engineer
    participant RDS as AWS RDS MySQL
    participant API as Backend Service (Go)
    participant Sync as Background Workers
    participant S3 as S3 / CloudFront (Frontend)

    DevOps->>RDS: Run Schema Migrations (138-145)
    RDS-->>DevOps: Migrations Applied Cleanly
    DevOps->>API: Deploy New Backend Container Tasks
    API->>RDS: Verify Database Connectivity & Pool
    API-->>DevOps: /health returns HTTP 200 Healthy
    DevOps->>Sync: Spin up Delta Sync & Webhook Worker Pool
    Sync-->>DevOps: Workers Active & Subscriptions Renewed
    DevOps->>S3: Invalidate & Sync Frontend Static Assets
    S3-->>DevOps: Asset Distribution Complete
    DevOps->>API: Execute Post-Deployment Smoke Verification
```

### Step 1: Database Schema Migrations
Execute communications migrations 138 through 145 using the database migration runner:
```bash
# In production bastion or maintenance task:
./freel-server --migrate-only
# Or via migration tool:
mysql -h $DB_HOST -u $DB_USER -p$DB_PASSWORD $DB_NAME < backend/internal/database/migrations/138_communications_email_workspace.sql
mysql -h $DB_HOST -u $DB_USER -p$DB_PASSWORD $DB_NAME < backend/internal/database/migrations/139_communications_sync_telemetry.sql
mysql -h $DB_HOST -u $DB_USER -p$DB_PASSWORD $DB_NAME < backend/internal/database/migrations/140_communications_outbound_operations.sql
mysql -h $DB_HOST -u $DB_USER -p$DB_PASSWORD $DB_NAME < backend/internal/database/migrations/141_communications_rfq_associations.sql
mysql -h $DB_HOST -u $DB_USER -p$DB_PASSWORD $DB_NAME < backend/internal/database/migrations/142_communications_ai_insights.sql
mysql -h $DB_HOST -u $DB_USER -p$DB_PASSWORD $DB_NAME < backend/internal/database/migrations/143_communications_email_settings.sql
mysql -h $DB_HOST -u $DB_USER -p$DB_PASSWORD $DB_NAME < backend/internal/database/migrations/144_communications_shipment_changes.sql
mysql -h $DB_HOST -u $DB_USER -p$DB_PASSWORD $DB_NAME < backend/internal/database/migrations/145_communications_performance_indexes.sql
```

### Step 2: Backend API Rolling Deployment
Update the ECS / Kubernetes deployment service:
```bash
aws ecs update-service \
  --cluster logisticshq-prod \
  --service backend-api \
  --force-new-deployment
```
Monitor the rollout until all tasks pass health checks.

### Step 3: Frontend Web Client Deployment
Deploy Vite build assets to S3 origin and invalidate CloudFront edge caches:
```bash
aws s3 sync frontend/dist s3://app.logisticshq.in/ --delete
aws cloudfront create-invalidation \
  --distribution-id $PROD_CLOUDFRONT_DIST_ID \
  --paths "/*"
```

---

## 3. Post-Deployment Verification & Smoke Tests

Execute the following automated verification suite against the live production endpoint:

1. **Health Endpoint Verification**:
   ```bash
   curl -fsSL https://api.logisticshq.in/health
   # Expected: {"status":"healthy","uptime":"..."}
   ```
2. **Communications Settings Endpoint**:
   ```bash
   curl -fsSL -H "Authorization: Bearer $SMOKE_TEST_JWT" \
     https://api.logisticshq.in/api/v1/communications/settings
   # Expected: HTTP 200 with JSON payload containing defaults
   ```
3. **Operational Telemetry Dashboard**:
   ```bash
   curl -fsSL -H "Authorization: Bearer $SMOKE_TEST_JWT" \
     https://api.logisticshq.in/api/v1/communications/analytics/telemetry
   # Expected: HTTP 200 with sync KPIs
   ```
4. **Browser Smoke Check**:
   - Log in as test operator.
   - Navigate to `/dashboard/communications/email` — ensure 3-column UI renders cleanly.
   - Navigate to `/dashboard/settings/email-settings` — verify safety locks are enforced.
   - Check browser console for zero unexpected exceptions or 404/500 asset errors.

---

## 4. Sign-off & Communication

Upon successful completion of all smoke checks, notify stakeholders in `#eng-announcements`:
> "LogisticsHQ Communications & Email Workspace (v1.18.0) is successfully deployed to production. Monitoring telemetry is active with zero anomalies."

