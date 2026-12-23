# LOGISTICSHQ — MICROSOFT OUTLOOK & ENTRA ID SETUP GUIDE

**Document Version:** 1.0.0  
**Target Subsystem:** Standalone Email & Communications Workspace  
**API Engine:** Microsoft Graph v1.0  
**Authentication Standard:** Microsoft Entra ID (formerly Azure AD) OAuth 2.0 with PKCE (RFC 7636)  

---

## 1. Overview

LogisticsHQ integrates with Microsoft Outlook through Microsoft Graph to empower freight dispatchers and customer account executives to manage email communications, booking confirmations, and shipping documents directly from the standalone Communications Workspace.

This guide provides step-by-step instructions for organization administrators to register an Entra ID application in the Microsoft Azure portal and configure the required environment variables.

> [!IMPORTANT]
> LogisticsHQ strictly adheres to delegated authentication. LogisticsHQ never asks for or stores user Microsoft passwords, and personal employee mailboxes remain confidential.

---

## 2. Azure Portal Registration Steps

### Step 1: Access Microsoft Entra ID
1. Log in to the [Microsoft Azure Portal](https://portal.azure.com/) using an administrator account.
2. Search for and select **Microsoft Entra ID** (or Azure Active Directory).
3. In the left navigation menu, under the **Manage** section, click on **App registrations**.
4. Click on **+ New registration**.

---

### Step 2: Register the Application
1. **Name:** Enter a descriptive application name, e.g.:
   ```
   LogisticsHQ Communications Workspace
   ```
2. **Supported Account Types:**
   Choose the account type that matches your organization's operational model:
   - **Accounts in this organizational directory only (Single tenant):** Choose this if LogisticsHQ will only ever connect mailboxes belonging to your specific company's Microsoft 365 tenant.
   - **Accounts in any organizational directory (Any Microsoft Entra ID directory - Multitenant):** *(Recommended for B2B SaaS)* Choose this if LogisticsHQ serves multiple corporate logistics organizations with different Office 365 tenants.
   - **Accounts in any organizational directory and personal Microsoft accounts:** Choose this (`/common`) if users may also connect `@outlook.com`, `@live.com`, or `@hotmail.com` accounts alongside organizational accounts.
3. **Redirect URI (Web):**
   - Platform: Select **Web**.
   - URL:
     - Development: `http://localhost:8080/api/v1/communications/oauth/microsoft/callback`
     - Production: `https://<your-api-domain>/api/v1/communications/oauth/microsoft/callback`
4. Click **Register**.

---

### Step 3: Note Application & Directory Identifiers
From the application's **Overview** page, record the following values:
- **Application (client) ID:** A GUID identifying this application in Microsoft Entra.
- **Directory (tenant) ID:** Your Azure tenant GUID (or use `common` if multitenant).

---

### Step 4: Configure Client Secret (Confidential Web Application Flow)
1. In the left navigation, click **Certificates & secrets**.
2. Click **+ New client secret**.
3. Description: e.g., `LogisticsHQ Backend API Secret`.
4. Expires: Select an appropriate validity duration (e.g., 180 days or 365 days).
5. Click **Add**.
6. **Immediately copy the Value** (not the Secret ID). The value will never be displayed again after you leave this page.

---

### Step 5: Configure Delegated Microsoft Graph API Permissions
1. In the left navigation, click **API permissions**.
2. Click **+ Add a permission** and select **Microsoft Graph**.
3. Choose **Delegated permissions** (do *not* select Application permissions).
4. Select the following required permissions:

| Permission | Type | Justification / Operational Scope |
| :--- | :---: | :--- |
| `User.Read` | Delegated | Retrieve basic user profile (`GET /v1.0/me`), display name, and primary mailbox address. |
| `Mail.ReadWrite` | Delegated | Read incoming freight correspondence, organize folder hierarchies, and flag messages. |
| `Mail.Send` | Delegated | Transmit outbound freight rate quotations, booking requests, and vessel notifications. |
| `offline_access` | Delegated | Receive a refresh token to perform background folder synchronization without re-authenticating. |

5. Click **Add permissions**.
6. *(Optional for Tenants)* Click **Grant admin consent for <Your Organization>** if you want to pre-approve these permissions for all corporate employees.

---

## 3. Environment Variables Configuration

Add the following environment variables to your LogisticsHQ backend environment file (`backend/.env` or deployment secrets manager):

```ini
# ==============================================================================
# LogisticsHQ — Microsoft Outlook & Graph Provider Configuration
# ==============================================================================

# 1. Application (Client) ID from Azure App Registration
MICROSOFT_CLIENT_ID=xxxxxxxx-xxxx-xxxx-xxxx-xxxxxxxxxxxx

# 2. Client Secret Value generated in Certificates & Secrets
MICROSOFT_CLIENT_SECRET=your_entra_app_client_secret_value

# 3. OAuth 2.0 Redirect URI matching Azure registration
# Must match exactly what was entered in Step 2
MICROSOFT_REDIRECT_URI=http://localhost:8080/api/v1/communications/oauth/microsoft/callback

# 4. Identity Authority
# Use 'https://login.microsoftonline.com/common' for multi-tenant and personal mailboxes
# Or 'https://login.microsoftonline.com/<your-tenant-id>' for single-tenant corporate installations
MICROSOFT_AUTHORITY=https://login.microsoftonline.com/common

# 5. Delegated OAuth Scopes (space-separated)
MICROSOFT_SCOPES=offline_access User.Read Mail.ReadWrite Mail.Send

# 6. AES-256-GCM Token Encryption Key (32 hex-encoded bytes)
# Used to encrypt access and refresh tokens at rest in comm_accounts
COMMUNICATIONS_TOKEN_KEY=0123456789abcdef0123456789abcdef0123456789abcdef0123456789abcdef

# 7. Frontend Application URL (used for browser callback redirects)
FRONTEND_URL=http://localhost:5173
```

> [!CAUTION]
> Never commit `MICROSOFT_CLIENT_SECRET` or `COMMUNICATIONS_TOKEN_KEY` to source control. In production environments, use AWS Secrets Manager, HashiCorp Vault, or Google Cloud Secret Manager.

---

## 4. Verification & Testing

1. **Verify Backend Status:**
   Make an authenticated request to check if Microsoft OAuth is recognized:
   ```bash
   curl -H "Authorization: Bearer <your-jwt>" http://localhost:8080/api/v1/communications/oauth/microsoft/config
   ```
   Expected response:
   ```json
   {
     "success": true,
     "message": "OAuth configuration status retrieved",
     "data": {
       "configured": true,
       "provider": "OUTLOOK"
     }
   }
   ```

2. **Verify Frontend UI:**
   Navigate to `/dashboard/communications/accounts` in LogisticsHQ.
   - Click **Connect Outlook**.
   - Notice that the **Launch Microsoft Authorization** button is enabled.
   - Clicking the button redirects you to Microsoft sign-in (`https://login.microsoftonline.com/...`).
   - After signing in and consenting, Microsoft redirects back to LogisticsHQ and displays your connected mailbox in the grid.

