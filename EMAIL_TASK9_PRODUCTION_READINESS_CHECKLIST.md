# LOGISTICSHQ — TASK 9: PRODUCTION READINESS & DEPLOYMENT CHECKLIST

**Document Version:** 1.0.0  
**Target Environment:** Production / Staging  
**Subsystem:** Email & Communications Workspace (Microsoft Outlook & Graph Integration)  

---

## 1. Microsoft Entra ID (Azure AD) Configuration

Before enabling live Microsoft Outlook mailbox connections for production users, the Azure Entra tenant administrator must complete the following registration steps:

- [ ] **App Registration Created:**
  - Application (Client) ID obtained.
  - Directory (Tenant) ID obtained (or set to `common` / `organizations` for multi-tenant support).
- [ ] **Client Credentials Created:**
  - Client Secret generated with a valid expiration policy.
  - Secret value stored securely in an enterprise secrets manager (e.g., AWS Secrets Manager, HashiCorp Vault).
- [ ] **Redirect URIs Registered (Web Platform):**
  - Production: `https://<api-domain>/api/v1/communications/oauth/microsoft/callback`
  - Staging: `https://<staging-api-domain>/api/v1/communications/oauth/microsoft/callback`
  - *Note: Microsoft Entra strictly rejects HTTP redirect URIs (except `http://localhost`). HTTPS is mandatory.*
- [ ] **API Permissions Configured (Microsoft Graph - Delegated):**
  - `User.Read` — Read authenticated user profile and email address.
  - `Mail.ReadWrite` — Read and write user email, folders, and drafts.
  - `Mail.Send` — Send email messages on behalf of the user.
  - `offline_access` — Maintain token access via refresh tokens.
- [ ] **Admin Consent Granted:**
  - If required by organizational policy, ensure Microsoft 365 Admin Consent is granted for the registered permissions.

---

## 2. Server Environment Variables Configuration

Configure the following environment variables in the production container / systemd environment. Do not hardcode these values into git repositories:

```bash
# ------------------------------------------------------------------------------
# Microsoft Entra & Graph Provider Configuration
# ------------------------------------------------------------------------------
MICROSOFT_CLIENT_ID="<your-entra-application-client-id>"
MICROSOFT_CLIENT_SECRET="<your-entra-client-secret>"
MICROSOFT_TENANT_ID="common" # Or specific Azure Tenant UUID
MICROSOFT_REDIRECT_URI="https://<api-domain>/api/v1/communications/oauth/microsoft/callback"

# ------------------------------------------------------------------------------
# Communications Token Encryption (AES-256-GCM)
# ------------------------------------------------------------------------------
# Must be a high-entropy secret string (at least 32 characters)
COMMUNICATIONS_ENCRYPTION_KEY="<strong-random-32-byte-secret-key>"

# ------------------------------------------------------------------------------
# Webhook Push Notification Ingress
# ------------------------------------------------------------------------------
# Publicly reachable HTTPS endpoint for Microsoft Graph change notifications
COMMUNICATIONS_WEBHOOK_URL="https://<api-domain>/api/v1/communications/webhooks/microsoft"

# ------------------------------------------------------------------------------
# Local Private Storage for Email Attachments
# ------------------------------------------------------------------------------
ATTACHMENT_STORAGE_DIR="/var/data/logisticshq/attachments"
```

- [ ] `MICROSOFT_CLIENT_ID` injected and verified.
- [ ] `MICROSOFT_CLIENT_SECRET` injected and verified.
- [ ] `MICROSOFT_REDIRECT_URI` matches Azure Portal exactly.
- [ ] `COMMUNICATIONS_ENCRYPTION_KEY` injected with high entropy.
- [ ] `COMMUNICATIONS_WEBHOOK_URL` reachable from public internet with valid TLS certificate.
- [ ] `ATTACHMENT_STORAGE_DIR` directory created with `0750` permissions owned by application user.

---

## 3. Database Migrations Execution

Ensure database migrations 138 through 141 are applied sequentially in the target MySQL/MariaDB database:

- [ ] **Migration 138:** `138_communications_email_workspace.sql`
  - Creates: `comm_accounts`, `comm_folders`, `comm_threads`, `comm_messages`, `comm_attachments`, `comm_lead_associations`, `comm_customer_associations`.
- [ ] **Migration 139:** `139_communications_sync_telemetry.sql`
  - Creates: `comm_sync_states`, `comm_subscriptions`, and sync audit columns.
- [ ] **Migration 140:** `140_communications_outbound_operations.sql`
  - Creates: `comm_outbound_operations` (idempotency tracking table).
- [ ] **Migration 141:** `141_communications_rfq_associations.sql`
  - Creates: `comm_rfq_associations` (relational bridge table for RFQs).

---

## 4. Operational Ingress & Network Routing

- [ ] **Reverse Proxy / Ingress Routing:**
  - Route `/api/v1/communications/webhooks/microsoft` through reverse proxy without caching or body buffering delays.
  - Ensure reverse proxy allows up to 25MB request payloads on `/send` and `/drafts/{id}/attachments` endpoints for file attachments (`client_max_body_size 30m;` in NGINX).
- [ ] **TLS Certificate:**
  - Verify TLS certificate is valid, unexpired, and from a trusted public root CA (Let's Encrypt, DigiCert, etc.) as required by Microsoft Graph webhooks.

---

## 5. Background Services & Workers

- [ ] **Delta Sync Scheduler:**
  - Ensure `sync.Scheduler` starts with server startup:
    - Interval: 5 minutes default (configurable).
    - Concurrency limit: Bounded per organization.
- [ ] **Webhook Subscription Renewal Worker:**
  - Ensure subscription renewal routine runs hourly to renew subscriptions within 24 hours of expiration (Graph mailbox subscriptions expire in 4230 minutes / ~3 days max).
- [ ] **Orphaned Attachment Cleanup (Maintenance Cron):**
  - Ensure temporary drafts or removed draft attachments older than 30 days are purged by scheduled maintenance.

---

## 6. Monitoring, Logging & Alerting

- [ ] **Error Log Alerts:**
  - Alert on sustained occurrences of `ErrGraphThrottled` (HTTP 429).
  - Alert on sustained occurrences of `ErrGraphServerError` (HTTP 5xx).
  - Alert on `ErrDecryptionFailed` (indicates token encryption key mismatch).
- [ ] **Webhook Health:**
  - Monitor webhook validation token handshakes and notification processing latency.
  - Alert if delta sync fails consecutively for more than 3 intervals on any active account.
- [ ] **Security Auditing:**
  - Audit logging for account disconnection and token purging events.

