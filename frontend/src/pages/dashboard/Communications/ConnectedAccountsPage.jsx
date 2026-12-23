import { useState, useEffect } from 'react';
import { 
  Mail, AtSign, Shield, ShieldCheck, RefreshCw, AlertCircle, 
  CheckCircle2, XCircle, Info, ExternalLink, Unlink, Plus, User, Users, Building, Sparkles
} from 'lucide-react';
import { communicationsService } from '../../../services/communicationsService';
import { DEV_FIXTURE_ACCOUNT } from './fixtures/mockEmailData';
import './ConnectedAccountsPage.css';

export default function ConnectedAccountsPage() {
  const [accounts, setAccounts] = useState([]);
  const [isLoading, setIsLoading] = useState(true);
  const [error, setError] = useState(null);
  const [disconnectingId, setDisconnectingId] = useState(null);
  const [syncingId, setSyncingId] = useState(null);
  const [confirmDisconnectAccount, setConfirmDisconnectAccount] = useState(null);
  const [connectProvider, setConnectProvider] = useState(null); // 'microsoft' | 'gmail' | null
  const [accessLevel, setAccessLevel] = useState('PRIVATE');
  const [oauthConfigs, setOauthConfigs] = useState({
    microsoft: { configured: false },
    gmail: { configured: false },
  });

  useEffect(() => {
    fetchAccounts();
    checkOAuthStatuses();
  }, []);

  const checkOAuthStatuses = async () => {
    try {
      const [msRes, gmailRes] = await Promise.allSettled([
        communicationsService.getOAuthStatus('microsoft'),
        communicationsService.getOAuthStatus('gmail'),
      ]);
      setOauthConfigs({
        microsoft: msRes.status === 'fulfilled' ? msRes.value : { configured: false },
        gmail: gmailRes.status === 'fulfilled' ? gmailRes.value : { configured: false },
      });
    } catch {
      setOauthConfigs({
        microsoft: { configured: false },
        gmail: { configured: false },
      });
    }
  };

  const fetchAccounts = async () => {
    setIsLoading(true);
    setError(null);
    try {
      const data = await communicationsService.getAccounts();
      setAccounts(Array.isArray(data) ? data : []);
    } catch (err) {
      console.error('Failed to load email accounts:', err);
      setError(err.message || 'Unable to load connected email accounts.');
    } finally {
      setIsLoading(false);
    }
  };

  const handleConnectDemo = () => {
    setAccounts([DEV_FIXTURE_ACCOUNT]);
  };

  const handleDisconnect = async (account) => {
    setDisconnectingId(account.id);
    try {
      if (account.id === 9991) {
        setAccounts(prev => prev.filter(a => a.id !== 9991));
        setConfirmDisconnectAccount(null);
        return;
      }
      await communicationsService.disconnectAccount(account.id);
      setConfirmDisconnectAccount(null);
      await fetchAccounts();
    } catch (err) {
      alert(`Failed to disconnect account: ${err.message || 'Unknown error'}`);
    } finally {
      setDisconnectingId(null);
    }
  };

  const handleSyncAccount = async (account) => {
    setSyncingId(account.id);
    try {
      if (account.id === 9991) {
        await new Promise(r => setTimeout(r, 600));
        setAccounts(prev => prev.map(a => a.id === 9991 ? { ...a, last_synced_at: new Date().toISOString() } : a));
        return;
      }
      await communicationsService.triggerSync(account.id, false);
      await fetchAccounts();
    } catch (err) {
      alert(`Failed to synchronize account: ${err.message || 'Unknown error'}`);
    } finally {
      setSyncingId(null);
    }
  };

  const handleLaunchOAuth = async () => {
    if (!connectProvider) return;
    try {
      const res = await communicationsService.initiateOAuth(connectProvider, { accessLevel });
      if (res?.auth_url) {
        window.location.href = res.auth_url;
      }
    } catch (err) {
      alert(err.message || `Failed to initiate ${connectProvider} OAuth`);
    }
  };

  const getAccessLevelBadge = (level) => {
    switch (level) {
      case 'PRIVATE':
        return (
          <span className="comm-badge comm-badge-private" title="Personal mailbox visible only to the owner">
            <User size={13} /> Private
          </span>
        );
      case 'SHARED_TEAM':
        return (
          <span className="comm-badge comm-badge-team" title="Shared team mailbox visible to authorized roles">
            <Users size={13} /> Shared Team
          </span>
        );
      case 'ORGANIZATION':
        return (
          <span className="comm-badge comm-badge-org" title="Organization-wide mailbox accessible to all team members">
            <Building size={13} /> Organization
          </span>
        );
      default:
        return <span className="comm-badge">{level}</span>;
    }
  };

  const getStatusBadge = (status) => {
    switch (status) {
      case 'CONNECTED':
        return (
          <span className="comm-status-badge status-connected">
            <CheckCircle2 size={13} /> Connected
          </span>
        );
      case 'SYNCING':
        return (
          <span className="comm-status-badge status-syncing">
            <RefreshCw size={13} className="spin-icon" /> Syncing
          </span>
        );
      case 'ERROR':
        return (
          <span className="comm-status-badge status-error">
            <AlertCircle size={13} /> Sync Error
          </span>
        );
      case 'DISCONNECTED':
        return (
          <span className="comm-status-badge status-disconnected">
            <XCircle size={13} /> Disconnected
          </span>
        );
      default:
        return <span className="comm-status-badge">{status}</span>;
    }
  };

  return (
    <div className="connected-accounts-container">
      {/* Header */}
      <div className="connected-accounts-header">
        <div>
          <h1 className="connected-accounts-title">Connected Accounts</h1>
          <p className="connected-accounts-subtitle">
            Manage provider connections, mailbox ownership, and email synchronization for your enterprise workspace.
          </p>
        </div>
        <div className="header-actions">
          <button 
            type="button"
            className="btn btn-secondary" 
            onClick={fetchAccounts} 
            disabled={isLoading}
            aria-label="Refresh accounts"
          >
            <RefreshCw size={15} className={isLoading ? 'spin-icon' : ''} />
            Refresh
          </button>
          <button 
            type="button"
            className="btn btn-secondary"
            onClick={() => setConnectProvider('gmail')}
            data-testid="connect-gmail-header-btn"
          >
            <AtSign size={15} />
            Connect Gmail
          </button>
          <button 
            type="button"
            className="btn btn-primary"
            onClick={() => setConnectProvider('microsoft')}
            data-testid="connect-outlook-header-btn"
          >
            <Mail size={15} />
            Connect Outlook
          </button>
        </div>
      </div>

      {/* Security Assurance Banner */}
      <div className="security-assurance-banner" role="region" aria-label="Security and privacy assurance">
        <div className="security-icon-wrapper">
          <ShieldCheck size={20} className="security-icon" />
        </div>
        <div className="security-content">
          <h2 className="security-title">Enterprise Security & Multi-Tenant Privacy</h2>
          <p className="security-text">
            LogisticsHQ connects to Microsoft Graph &amp; Google Gmail via OAuth 2.0 with PKCE. Tokens are stored encrypted at rest using AES-256-GCM. 
            We never collect or store your passwords. Personal employee mailboxes remain strictly private and inaccessible to workspace administrators.
          </p>
        </div>
      </div>

      {/* Provider Status Notices */}
      {oauthConfigs.microsoft && !oauthConfigs.microsoft.configured && (
        <div className="comm-alert-banner warning" role="status">
          <AlertCircle size={16} />
          <div>
            <strong>Microsoft Entra ID Integration Pending Server Setup:</strong> Microsoft OAuth credentials (MICROSOFT_CLIENT_ID) have not been configured on this instance.
          </div>
        </div>
      )}

      {oauthConfigs.gmail && !oauthConfigs.gmail.configured && (
        <div className="comm-alert-banner warning" role="status" style={{ marginTop: '0.5rem' }}>
          <AlertCircle size={16} />
          <div>
            <strong>Google Workspace Integration Pending Server Setup:</strong> Google OAuth credentials (GMAIL_CLIENT_ID) have not been configured on this instance.
          </div>
        </div>
      )}

      {/* Error state */}
      {error && (
        <div className="comm-error-banner" role="alert">
          <AlertCircle size={18} />
          <span>{error}</span>
          <button type="button" onClick={fetchAccounts} className="btn-link">Try again</button>
        </div>
      )}

      {/* Main Content Area */}
      {isLoading ? (
        <div className="accounts-loading-state" role="status" aria-live="polite">
          <RefreshCw size={28} className="spin-icon text-muted" />
          <p>Loading connected email accounts...</p>
        </div>
      ) : accounts.length === 0 ? (
        <div className="accounts-empty-state">
          <div className="empty-icon-circle">
            <Mail size={36} />
          </div>
          <h2 className="empty-title">No Email Accounts Connected</h2>
          <p className="empty-description">
            Connect your Microsoft Outlook or Google Gmail mailbox to receive and send freight correspondence, detect RFQs with AI, and track customer shipments directly within LogisticsHQ.
          </p>
          <div className="empty-state-actions">
            <button 
              type="button"
              className="btn btn-secondary"
              onClick={() => setConnectProvider('gmail')}
              data-testid="connect-gmail-empty-btn"
            >
              <AtSign size={15} />
              Connect Google Gmail
            </button>
            <button 
              type="button"
              className="btn btn-primary"
              onClick={() => setConnectProvider('microsoft')}
              data-testid="connect-outlook-empty-btn"
            >
              <Mail size={15} />
              Connect Microsoft Outlook
            </button>
            {(!oauthConfigs.microsoft?.configured || !oauthConfigs.gmail?.configured) && (
              <button
                type="button"
                className="btn btn-outline-primary"
                onClick={handleConnectDemo}
                data-testid="connect-demo-mailbox-btn"
                title="Connect a simulated Logistics Operations mailbox for local testing"
              >
                <Sparkles size={15} />
                Connect Demo Mailbox
              </button>
            )}
          </div>
        </div>
      ) : (
        <div className="accounts-card-grid">
          {accounts.map((account) => (
            <div key={account.id} className="account-card">
              <div className="account-card-header">
                <div className="provider-logo-badge">
                  {account.provider === 'OUTLOOK' ? (
                    <div className="outlook-avatar">
                      <Mail size={20} />
                    </div>
                  ) : (
                    <div className="gmail-avatar">
                      <AtSign size={20} />
                    </div>
                  )}
                  <div>
                    <h3 className="account-display-name">{account.display_name || account.email_address}</h3>
                    <p className="account-email">{account.email_address}</p>
                  </div>
                </div>
                {getStatusBadge(account.status)}
              </div>

              <div className="account-card-body">
                <div className="account-metadata-row">
                  <span className="metadata-label">Provider</span>
                  <span className="metadata-value font-medium">
                    {account.provider === 'OUTLOOK' ? 'Microsoft Outlook / Graph' : 'Google Gmail / Workspace'}
                  </span>
                </div>
                <div className="account-metadata-row">
                  <span className="metadata-label">Mailbox Visibility</span>
                  <div style={{ display: 'flex', gap: '0.375rem', alignItems: 'center' }}>
                    {getAccessLevelBadge(account.access_level)}
                    {account.id === 9991 && (
                      <span className="comm-badge comm-badge-demo" title="Simulation mailbox for local operations testing">
                        <Sparkles size={11} /> Demo Mailbox
                      </span>
                    )}
                  </div>
                </div>
                {account.access_level === 'SHARED_TEAM' && account.allowed_roles?.length > 0 && (
                  <div className="account-metadata-row">
                    <span className="metadata-label">Permitted Roles</span>
                    <span className="metadata-value roles-tags">
                      {account.allowed_roles.map((role) => (
                        <span key={role} className="role-tag">{role}</span>
                      ))}
                    </span>
                  </div>
                )}
                <div className="account-metadata-row">
                  <span className="metadata-label">Last Synced</span>
                  <span className="metadata-value text-muted">
                    {account.last_synced_at ? new Date(account.last_synced_at).toLocaleString() : 'Not yet synced'}
                  </span>
                </div>
                {account.last_sync_error && (
                  <div className="account-sync-error">
                    <AlertCircle size={14} />
                    <span>{account.last_sync_error}</span>
                  </div>
                )}
              </div>

              <div className="account-card-footer">
                <button
                  type="button"
                  className="btn btn-secondary btn-sm"
                  onClick={() => handleSyncAccount(account)}
                  disabled={syncingId === account.id || account.status === 'DISCONNECTED'}
                  title="Trigger manual delta synchronization"
                >
                  <RefreshCw size={13} className={syncingId === account.id ? 'spin-icon' : ''} />
                  {syncingId === account.id ? 'Syncing...' : 'Sync Now'}
                </button>
                <button
                  type="button"
                  className="btn btn-outline-danger btn-sm"
                  onClick={() => setConfirmDisconnectAccount(account)}
                  disabled={disconnectingId === account.id || account.status === 'DISCONNECTED'}
                >
                  <Unlink size={13} />
                  {disconnectingId === account.id ? 'Disconnecting...' : 'Disconnect'}
                </button>
              </div>
            </div>
          ))}
        </div>
      )}

      {/* Connect Modal */}
      {connectProvider && (
        <div className="modal-backdrop" onClick={() => setConnectProvider(null)}>
          <div className="modal-card" onClick={(e) => e.stopPropagation()} role="dialog" aria-modal="true" aria-labelledby="connect-modal-title">
            <div className="modal-header">
              <div className="modal-title-with-icon">
                {connectProvider === 'microsoft' ? (
                  <div className="outlook-avatar">
                    <Mail size={20} />
                  </div>
                ) : (
                  <div className="gmail-avatar">
                    <AtSign size={20} />
                  </div>
                )}
                <div>
                  <h2 id="connect-modal-title" className="modal-title">
                    Connect {connectProvider === 'microsoft' ? 'Microsoft Outlook' : 'Google Gmail'}
                  </h2>
                  <p className="modal-subtitle">
                    {connectProvider === 'microsoft' ? 'Microsoft Entra ID OAuth 2.0 Integration' : 'Google Workspace OAuth 2.0 Integration'}
                  </p>
                </div>
              </div>
              <button type="button" className="close-btn" onClick={() => setConnectProvider(null)} aria-label="Close modal">×</button>
            </div>

            <div className="modal-body">
              <div className="info-callout">
                <Info size={18} className="info-callout-icon" />
                <div>
                  <h3 className="font-semibold text-sm">OAuth 2.0 Delegated Permissions</h3>
                  <p className="text-sm text-muted mt-1">
                    LogisticsHQ requests standard delegated permissions to synchronize freight communications:
                  </p>
                  {connectProvider === 'microsoft' ? (
                    <ul className="text-xs text-muted list-disc ml-5 mt-2 space-y-1">
                      <li><code>User.Read</code> — Access basic profile information</li>
                      <li><code>Mail.ReadWrite</code> — Read and organize freight conversation threads</li>
                      <li><code>Mail.Send</code> — Transmit outbound quotations and shipping updates</li>
                      <li><code>offline_access</code> — Secure background token refresh</li>
                    </ul>
                  ) : (
                    <ul className="text-xs text-muted list-disc ml-5 mt-2 space-y-1">
                      <li><code>userinfo.email</code> — Identify mailbox address</li>
                      <li><code>gmail.modify</code> — Synchronize labels and message read states</li>
                      <li><code>gmail.send</code> — Transmit outbound quotations and clarify requirements</li>
                      <li><code>gmail.compose</code> — Prepare drafted replies for operator confirmation</li>
                    </ul>
                  )}
                </div>
              </div>

              {/* Mailbox Access Level Selection */}
              <div style={{ marginTop: '1.25rem' }}>
                <label className="metadata-label" style={{ display: 'block', marginBottom: '0.5rem', fontWeight: 600 }}>
                  Mailbox Visibility &amp; Ownership
                </label>
                <div style={{ display: 'flex', flexDirection: 'column', gap: '0.5rem' }}>
                  <label style={{ display: 'flex', alignItems: 'center', gap: '0.5rem', cursor: 'pointer', fontSize: '0.875rem' }}>
                    <input 
                      type="radio" 
                      name="accessLevel" 
                      value="PRIVATE" 
                      checked={accessLevel === 'PRIVATE'} 
                      onChange={(e) => setAccessLevel(e.target.value)} 
                    />
                    <span><strong>Private:</strong> Personal employee mailbox (visible only to you)</span>
                  </label>
                  <label style={{ display: 'flex', alignItems: 'center', gap: '0.5rem', cursor: 'pointer', fontSize: '0.875rem' }}>
                    <input 
                      type="radio" 
                      name="accessLevel" 
                      value="SHARED_TEAM" 
                      checked={accessLevel === 'SHARED_TEAM'} 
                      onChange={(e) => setAccessLevel(e.target.value)} 
                    />
                    <span><strong>Shared Team:</strong> Pricing / Commercial desk mailbox for your team</span>
                  </label>
                  <label style={{ display: 'flex', alignItems: 'center', gap: '0.5rem', cursor: 'pointer', fontSize: '0.875rem' }}>
                    <input 
                      type="radio" 
                      name="accessLevel" 
                      value="ORGANIZATION" 
                      checked={accessLevel === 'ORGANIZATION'} 
                      onChange={(e) => setAccessLevel(e.target.value)} 
                    />
                    <span><strong>Organization:</strong> Shared across entire forwarding organization</span>
                  </label>
                </div>
              </div>

              <div className="provider-specs mt-4">
                <div className="spec-row">
                  <span className="spec-label">Authority</span>
                  <span className="spec-val">{connectProvider === 'microsoft' ? 'login.microsoftonline.com/common' : 'accounts.google.com'}</span>
                </div>
                <div className="spec-row">
                  <span className="spec-label">Security Protocol</span>
                  <span className="spec-val">OAuth 2.0 + PKCE (RFC 7636)</span>
                </div>
                <div className="spec-row">
                  <span className="spec-label">Token Encryption</span>
                  <span className="spec-val">AES-256-GCM at rest</span>
                </div>
                <div className="spec-row">
                  <span className="spec-label">Delta Sync Engine</span>
                  <span className="spec-val">{connectProvider === 'microsoft' ? 'MS Graph Delta API' : 'Gmail History API'}</span>
                </div>
              </div>
            </div>

            <div className="modal-footer">
              <button 
                type="button" 
                className="btn btn-secondary" 
                onClick={() => setConnectProvider(null)}
              >
                Close
              </button>
              {!oauthConfigs[connectProvider]?.configured && (
                <button
                  type="button"
                  className="btn btn-outline-primary"
                  onClick={() => {
                    handleConnectDemo();
                    setConnectProvider(null);
                  }}
                  title="Connect demo mailbox for development testing"
                >
                  <Sparkles size={14} />
                  Use Demo Mailbox
                </button>
              )}
              <button 
                type="button" 
                className="btn btn-primary" 
                disabled={!oauthConfigs[connectProvider]?.configured}
                title={oauthConfigs[connectProvider]?.configured ? `Launch ${connectProvider} authorization` : `${connectProvider} OAuth credentials pending server configuration`}
                onClick={handleLaunchOAuth}
              >
                Launch {connectProvider === 'microsoft' ? 'Microsoft' : 'Google'} Authorization
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Confirm Disconnect Dialog */}
      {confirmDisconnectAccount && (
        <div className="modal-backdrop" onClick={() => setConfirmDisconnectAccount(null)}>
          <div className="modal-card modal-sm" onClick={(e) => e.stopPropagation()} role="dialog" aria-modal="true" aria-labelledby="disconnect-modal-title">
            <div className="modal-header">
              <h2 id="disconnect-modal-title" className="modal-title text-danger">Disconnect Mailbox</h2>
              <button type="button" className="close-btn" onClick={() => setConfirmDisconnectAccount(null)} aria-label="Close modal">×</button>
            </div>
            <div className="modal-body">
              <p className="text-sm">
                Are you sure you want to disconnect <strong>{confirmDisconnectAccount.email_address}</strong>?
              </p>
              <p className="text-xs text-muted mt-2">
                This will purge all encrypted OAuth tokens and cancel real-time synchronization. Existing archived conversation threads in LogisticsHQ will remain preserved.
              </p>
            </div>
            <div className="modal-footer">
              <button 
                type="button" 
                className="btn btn-secondary" 
                onClick={() => setConfirmDisconnectAccount(null)}
              >
                Cancel
              </button>
              <button 
                type="button" 
                className="btn btn-danger" 
                onClick={() => handleDisconnect(confirmDisconnectAccount)}
                disabled={disconnectingId === confirmDisconnectAccount.id}
              >
                {disconnectingId === confirmDisconnectAccount.id ? 'Disconnecting...' : 'Yes, Disconnect'}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
