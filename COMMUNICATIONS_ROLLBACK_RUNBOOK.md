# COMMUNICATIONS ROLLBACK RUNBOOK
**Target Module:** LogisticsHQ Communications & Email Workspace  
**Document:** Emergency Rollback & Forward-Fix Procedure  
**Authority:** Site Reliability Engineering (SRE) & Principal Architect  
**Status:** PRODUCTION STANDARD

---

## 1. Rollback Trigger Criteria

An immediate rollback of the Communications release must be initiated if any of the following occur within 60 minutes post-deployment:

1. **Service Availability Degradation**: Backend API sustained 5xx error rate exceeds 2.0% over a 5-minute window.
2. **Crash Loops**: Backend containers fail liveness checks or crash repeatedly on startup.
3. **Data Integrity Violation**: Cross-tenant data leakage, unauthorized mailbox access, or token encryption corruption detected.
4. **Provider Rejection**: Cloud OAuth code exchange consistently rejected by Google Cloud or Microsoft Entra due to non-recoverable redirect URI or scope errors.
5. **Database Deadlocks**: Database lock wait timeouts consistently occurring on `comm_threads` or `comm_messages` during synchronization.

---

## 2. Emergency Rollback Execution Sequence

```mermaid
flowchart TD
    Trigger[Incident Triggered] --> Decision{Can Defect Be Forward-Fixed within 15m?}
    Decision -- Yes --> ForwardFix[Deploy Hotfix Branch via Fast-Track Pipeline]
    Decision -- No --> InitiateRollback[Initiate Application Rollback]
    InitiateRollback --> RevertFrontend[Revert S3 / CloudFront to Previous Release Tag]
    InitiateRollback --> RevertBackend[Roll Back Backend Tasks to Previous Docker Tag]
    RevertBackend --> StopWorkers[Gracefully Terminate Sync Workers]
    StopWorkers --> EvaluateDB{Did Migrations Modify Pre-Existing Tables?}
    EvaluateDB -- No Additive Only --> KeepSchema[Leave Migrations 138-145 in Place]
    EvaluateDB -- Yes --> RestoreSnapshot[Restore RDS Cluster Snapshot]
    KeepSchema --> PostRollbackSmoke[Execute Smoke Verification on Previous Version]
    RestoreSnapshot --> PostRollbackSmoke
```

### Step 1: Revert Frontend Client
Roll back CloudFront and S3 assets to the previous release artifact:
```bash
# 1. Verify backup bundle exists and contains index.html before destructive sync
aws s3 ls s3://logisticshq-deploy-backups/frontend-v1.17.0/index.html || { echo "ERROR: Backup bundle missing! Aborting."; exit 1; }

# 2. Execute dry-run to preview deletions and overwrites
aws s3 sync s3://logisticshq-deploy-backups/frontend-v1.17.0/ s3://app.logisticshq.in/ --delete --dryrun

# 3. Deploy previous stable static bundle
aws s3 sync s3://logisticshq-deploy-backups/frontend-v1.17.0/ s3://app.logisticshq.in/ --delete
aws cloudfront create-invalidation \
  --distribution-id $PROD_CLOUDFRONT_DIST_ID \
  --paths "/*"
```

### Step 2: Revert Backend Service Containers
Revert ECS / Kubernetes deployment to the prior stable container digest:
```bash
aws ecs update-service \
  --cluster logisticshq-prod \
  --service backend-api \
  --task-definition backend-api:v1.17.0
```

---

## 3. Database Migration Rollback vs. Forward-Fix Strategy

> [!IMPORTANT]
> Rolling back application container images does **NOT** automatically revert database schema migrations.

### Schema Safety Analysis (Migrations 138–145):
All 8 communications migrations are **purely additive**:
- They create new dedicated isolated tables: `comm_mailbox_accounts`, `comm_threads`, `comm_messages`, `comm_attachments`, `comm_sync_history`, `comm_webhook_events`, `comm_outbound_operations`, `comm_rfq_associations`, `comm_ai_insights`, `comm_email_settings`, and `comm_shipment_changes`.
- They add composite indexes on communications tables.
- **None** of migrations 138–145 alter or drop columns on core legacy tables (`rfqs`, `leads`, `shipments`, `users`, `organizations`).

### Recommended Action:
**Leave communications tables intact during an application rollback.**
The previous version of the application (v1.17.0) does not query `comm_*` tables and is completely immune to their presence. Deleting tables during an incident risks permanent loss of synced email data and association history.

### Destructive Schema Teardown (Only if Mandated by Critical Corruption):
If a complete database revert is explicitly ordered by the Lead Architect:
```sql
-- DANGER: Drops all communications tables. Run only if approved.
DROP TABLE IF EXISTS comm_shipment_changes;
DROP TABLE IF EXISTS comm_email_settings;
DROP TABLE IF EXISTS comm_ai_insights;
DROP TABLE IF EXISTS comm_rfq_associations;
DROP TABLE IF EXISTS comm_outbound_operations;
DROP TABLE IF EXISTS comm_webhook_events;
DROP TABLE IF EXISTS comm_sync_history;
DROP TABLE IF EXISTS comm_attachments;
DROP TABLE IF EXISTS comm_messages;
DROP TABLE IF EXISTS comm_threads;
DROP TABLE IF EXISTS comm_mailbox_accounts;
```

---

## 4. Post-Rollback Data Integrity Verification

After completing application rollback:
1. Verify `/health` on all instances returns HTTP 200.
2. Confirm legacy modules (RFQs, Leads, Shipments, Bookings, Tracking) function without errors.
3. Check database CPU, connection count, and active locks have returned to baseline (<15% CPU, <20 active conns).
4. Issue incident notification to `#eng-war-room`.

