# COMMUNICATIONS PRODUCTION CONFIGURATION SPECIFICATION
**Module:** LogisticsHQ Communications & Email Workspace  
**Document:** Environment Variables & Operational Configuration  
**Status:** VERIFIED & GOVERNED

---

## 1. Master Environment Variable Matrix

This specification details every configuration parameter utilized by the LogisticsHQ Communications subsystem. In accordance with zero-trust security standards, no actual secret values are committed to source control or logged.

| Variable Name | Purpose | Required / Optional | Target Environments | Contains Secret | Validation Behavior When Missing |
| :--- | :--- | :---: | :---: | :---: | :--- |
| `APP_ENV` | Application runtime environment profile | **Required** | Dev, Staging, Prod | No | Defaults to `development` if omitted |
| `PORT` | HTTP server binding port | **Required** | Dev, Staging, Prod | No | Defaults to `8080` |
| `FRONTEND_URL` | Base URL of web client for OAuth redirect landing | **Required** | Dev, Staging, Prod | No | Defaults to `http://localhost:5173` |
| `DB_URL` | MySQL / AWS RDS connection string with parameters | **Required** | Dev, Staging, Prod | **Yes** | Server fails to boot; fatal connection error |
| `DB_MAX_OPEN_CONNS` | Maximum open database pool connections | Optional | Staging, Prod | No | Defaults to `25` |
| `DB_MAX_IDLE_CONNS` | Maximum idle connections in pool | Optional | Staging, Prod | No | Defaults to `25` |
| `DB_CONN_MAX_LIFETIME`| Maximum connection reuse duration | Optional | Staging, Prod | No | Defaults to `5m` |
| `COMMUNICATIONS_ENCRYPTION_KEY` | 32-byte Base64 key for AES-256-GCM token cipher | **Required in Prod** | Staging, Prod | **Yes** | **Prod**: Server panic on boot; **Dev**: Fallback key with warning |
| `MAILBOX_ENCRYPTION_KEY` | Secondary alias for AES-256-GCM token cipher | Optional | Staging, Prod | **Yes** | Evaluated if `COMMUNICATIONS_ENCRYPTION_KEY` is empty |
| `GOOGLE_CLIENT_ID` | Google Cloud OAuth 2.0 Web Client ID | **Required in Prod** | Staging, Prod | No | Gmail OAuth initiation returns `ErrProviderNotConfigured` |
| `GOOGLE_CLIENT_SECRET` | Google Cloud OAuth 2.0 Web Client Secret | **Required in Prod** | Staging, Prod | **Yes** | Token code exchange fails with authentication error |
| `GOOGLE_REDIRECT_URI` | Whitelisted OAuth redirect endpoint for Google | **Required in Prod** | Staging, Prod | No | Mismatch error rejected by Google Cloud Auth |
| `GOOGLE_AUTH_URL` | Google OAuth authorization URL | Optional | Dev, Staging, Prod | No | Defaults to `https://accounts.google.com/o/oauth2/v2/auth` |
| `GOOGLE_TOKEN_URL` | Google OAuth token exchange URL | Optional | Dev, Staging, Prod | No | Defaults to `https://oauth2.googleapis.com/token` |
| `MICROSOFT_CLIENT_ID` | Microsoft Entra Application (Client) ID | **Required in Prod** | Staging, Prod | No | Graph OAuth initiation returns `ErrProviderNotConfigured` |
| `MICROSOFT_CLIENT_SECRET` | Microsoft Entra Client Secret Key | **Required in Prod** | Staging, Prod | **Yes** | Token code exchange rejected with AADSTS7000215 |
| `MICROSOFT_REDIRECT_URI` | Whitelisted Microsoft Entra redirect URI | **Required in Prod** | Staging, Prod | No | Mismatch error rejected by Entra ID |
| `MICROSOFT_AUTHORITY` | Entra ID tenant authority URL | Optional | Dev, Staging, Prod | No | Defaults to `https://login.microsoftonline.com/common` |
| `MICROSOFT_GRAPH_URL` | Base URL for Microsoft Graph API | Optional | Dev, Staging, Prod | No | Defaults to `https://graph.microsoft.com/v1.0` |
| `COMMUNICATIONS_WEBHOOK_URL`| Public ingress URL for provider push notifications | **Required in Prod** | Staging, Prod | No | Webhook subscriptions disabled; fallback to periodic polling |
| `S3_BUCKET` | AWS S3 Bucket name for freight email attachments | **Required in Prod** | Staging, Prod | No | Falls back to local directory `./uploads` |
| `AWS_REGION` | AWS region for S3 and Cognito services | **Required in Prod** | Staging, Prod | No | Defaults to `ap-south-1` |
| `AWS_ACCESS_KEY_ID` | IAM credential for S3 attachment storage | **Required in Prod** | Staging, Prod | **Yes** | S3 initialization failure in production |
| `AWS_SECRET_ACCESS_KEY` | IAM secret for S3 attachment storage | **Required in Prod** | Staging, Prod | **Yes** | S3 initialization failure in production |
| `OPENAI_API_KEY` | Production API key for AI Gateway extraction | Optional | Staging, Prod | **Yes** | AI Gateway switches to configured fallback / deterministic heuristics |
| `GEMINI_API_KEY` | Google Gemini API key for multimodal extraction | Optional | Staging, Prod | **Yes** | Evaluated if primary provider is Gemini |

---

## 2. Startup Validation & Hardening Checks

The server incorporates explicit boot-time validation:
1. **Production Encryption Key Enforcement**:
   - In `backend/internal/communications/service/crypto.go`:
   ```go
   if secret == "" {
       env := os.Getenv("APP_ENV")
       if env == "" {
           env = os.Getenv("ENVIRONMENT")
       }
       if strings.EqualFold(env, "production") {
           panic("FATAL: COMMUNICATIONS_ENCRYPTION_KEY or MAILBOX_ENCRYPTION_KEY must be set in production environment")
       }
   }
   ```
2. **Database Schema Verification**:
   - On startup, the server validates database connectivity. Migration runner (`backend/internal/database/migrations/runner.go`) confirms tables `comm_mailbox_accounts`, `comm_threads`, `comm_messages`, `comm_attachments`, `comm_sync_history`, `comm_rfq_associations`, and `comm_ai_insights` exist.
3. **Provider Initialization Gracefulness**:
   - If `GOOGLE_CLIENT_ID` or `MICROSOFT_CLIENT_ID` are unconfigured, the system boots normally, but OAuth connect endpoints return user-friendly `ErrProviderNotConfigured` errors with actionable guidance rather than runtime crashes.

---

## 3. Strict Environment Separation

1. **Callback Isolation**:
   - Local: `http://localhost:8080/api/v1/communications/oauth/{provider}/callback`
   - Staging: `https://staging-api.logisticshq.in/api/v1/communications/oauth/{provider}/callback`
   - Production: `https://api.logisticshq.in/api/v1/communications/oauth/{provider}/callback`
   - **Enforcement**: Providers validate exact string matching on redirect URIs; development redirects cannot be exchanged in staging/production.
2. **Database Isolation**:
   - Production instances use dedicated AWS RDS Aurora clusters in private subnets with VPC security groups restricting access solely to application container tasks.
   - Development databases (`freel_mysql` on Docker) use entirely distinct credentials and schemas.

