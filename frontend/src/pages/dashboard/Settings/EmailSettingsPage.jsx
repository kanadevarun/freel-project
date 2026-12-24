import React, { useState, useEffect, useCallback } from 'react';
import { createPortal } from 'react-dom';
import {
  Mail, Info, Plus, Users, User, MoreHorizontal, Settings,
  CheckCircle2, Inbox, RefreshCcw, BrainCircuit, Workflow, Filter, ExternalLink, Activity,
  ChevronLeft, ChevronRight, Clock, FileText, Lock, SlidersHorizontal, ShieldAlert,
  Building, Sparkles, AlertCircle, ArrowUpRight
} from 'lucide-react';
import toast from 'react-hot-toast';
import communicationsService from '../../../services/communicationsService';
import api from '../../../services/api';
import { isDemoSession } from '../../../services/demoInterceptor';
import './EmailSettingsPage.css';

// The sample mailbox exists in demo mode only. On a real company it used to be
// added whenever Gmail/Outlook wasn't set up, so a customer saw a "connected"
// mailbox that never received or sent anything.
const providerLabel = (p) => (p === 'gmail' ? 'Gmail' : 'Outlook');
const notAvailable = (p) => `${providerLabel(p)} isn't available for your workspace yet. Please contact LogisticsHQ support.`;
import ConfirmModal from './ConfirmModal';

export default function EmailSettingsPage() {
  const DEMO = isDemoSession();
  const [mailboxes, setMailboxes] = useState([]);
  const [activity, setActivity] = useState({
    total_emails_synchronized: 0,
    emails_awaiting_classification: 0,
    logistics_emails_identified: 0,
    non_logistics_excluded: 0,
    potential_rfqs_detected: 0,
    rfqs_awaiting_review: 0,
    failed_processing_jobs: 0
  });
  const [settings, setSettings] = useState({
    process_logistics_inquiries: true,
    track_email_threads: true,
    smart_filtering: true,
    rfq_detection_enabled: true,
    extract_routes: true,
    extract_equipment: true,
    extract_weights: true,
    extract_volumes: true,
    extract_incoterms: true,
    extract_ready_dates: true,
    extract_attachments: true,
    confidence_threshold: 0.80,
    require_manual_review: true,
    flag_missing_fields: true,
    flag_ambiguous_fields: true,
    clarification_drafts_enabled: true,
    failure_notifications_enabled: true,
    require_rfq_approval: true,
    require_reply_approval: true
  });

  const [isLoading, setIsLoading] = useState(true);
  const [isSavingSettings, setIsSavingSettings] = useState(false);
  const [currentPage, setCurrentPage] = useState(1);
  const itemsPerPage = 7;

  // Dropdown & Modal states
  const [openDropdownId, setOpenDropdownId] = useState(null);
  const [isConfigureModalOpen, setIsConfigureModalOpen] = useState(false);
  const [editingMailbox, setEditingMailbox] = useState(null);
  const [isConfirmDisconnectOpen, setIsConfirmDisconnectOpen] = useState(false);
  const [disconnectingAccount, setDisconnectingAccount] = useState(null);
  const [isActionLoading, setIsActionLoading] = useState(false);
  const [syncingAccountId, setSyncingAccountId] = useState(null);
  const [oauthConfigs, setOauthConfigs] = useState({
    microsoft: { configured: false },
    gmail: { configured: false },
  });

  // Load all data
  const fetchData = useCallback(async () => {
    setIsLoading(true);
    try {
      const [accountsRes, settingsRes, activityRes, msOauthRes, gmailOauthRes] = await Promise.allSettled([
        communicationsService.getAccounts(),
        communicationsService.getEmailSettings(),
        communicationsService.getAIProcessingActivity(),
        communicationsService.getOAuthStatus ? communicationsService.getOAuthStatus('microsoft') : Promise.resolve({ configured: false }),
        communicationsService.getOAuthStatus ? communicationsService.getOAuthStatus('gmail') : Promise.resolve({ configured: false })
      ]);

      if (msOauthRes.status === 'fulfilled' || gmailOauthRes.status === 'fulfilled') {
        setOauthConfigs({
          microsoft: msOauthRes.status === 'fulfilled' ? (msOauthRes.value?.data || msOauthRes.value) : { configured: false },
          gmail: gmailOauthRes.status === 'fulfilled' ? (gmailOauthRes.value?.data || gmailOauthRes.value) : { configured: false },
        });
      }

      if (accountsRes.status === 'fulfilled') {
        const list = Array.isArray(accountsRes.value) ? accountsRes.value : (Array.isArray(accountsRes.value?.data) ? accountsRes.value.data : []);
        setMailboxes(list);
      } else {
        // Fallback to legacy organization mailboxes if needed
        try {
          const legacyRes = await api.get('/api/v1/organizations/mailboxes');
          const legacyList = Array.isArray(legacyRes) ? legacyRes : (Array.isArray(legacyRes?.data) ? legacyRes.data : []);
          setMailboxes(legacyList);
        } catch (_) {
          setMailboxes([]);
        }
      }

      if (settingsRes.status === 'fulfilled' && settingsRes.value) {
        const s = settingsRes.value?.data || settingsRes.value;
        if (s && typeof s === 'object') {
          setSettings(prev => ({
            ...prev,
            ...s,
            // Non-negotiable mandatory approvals enforced
            require_rfq_approval: true,
            require_reply_approval: true
          }));
        }
      }

      if (activityRes.status === 'fulfilled' && activityRes.value) {
        const a = activityRes.value?.data || activityRes.value;
        if (a && typeof a === 'object') {
          setActivity(prev => ({ ...prev, ...a }));
        }
      }
    } catch (error) {
      console.error('Failed to load email settings data:', error);
      toast.error('Failed to load email settings.');
    } finally {
      setIsLoading(false);
    }
  }, []);

  useEffect(() => {
    fetchData();
  }, [fetchData]);

  // Handle OAuth redirect params
  useEffect(() => {
    const params = new URLSearchParams(window.location.search);
    const oauthStatus = params.get('oauth');
    const message = params.get('message');
    if (oauthStatus === 'success') {
      toast.success('Email account connected successfully!');
      window.history.replaceState({}, document.title, window.location.pathname);
      fetchData();
    } else if (oauthStatus === 'error') {
      toast.error(`Account connection failed: ${message || 'Authorization rejected'}`);
      window.history.replaceState({}, document.title, window.location.pathname);
      fetchData();
    }
  }, [fetchData]);

  // Close dropdown on outside click
  useEffect(() => {
    const handleClickOutside = () => setOpenDropdownId(null);
    document.addEventListener('click', handleClickOutside);
    return () => document.removeEventListener('click', handleClickOutside);
  }, []);

  // Save Settings helper
  const saveSettings = async (updatedFields) => {
    const newSettings = {
      ...settings,
      ...updatedFields,
      // Enforce mandatory safety locks
      require_rfq_approval: true,
      require_reply_approval: true
    };
    setSettings(newSettings);
    setIsSavingSettings(true);
    try {
      const res = await communicationsService.updateEmailSettings(newSettings);
      const saved = res?.data || res;
      setSettings(prev => ({ ...prev, ...saved, require_rfq_approval: true, require_reply_approval: true }));
      toast.success('Email settings updated');
    } catch (error) {
      console.error('Failed to update settings:', error);
      toast.error('Failed to save settings: ' + (error.response?.data?.message || error.message));
      fetchData(); // Rollback
    } finally {
      setIsSavingSettings(false);
    }
  };

  // Provider OAuth Initiations
  const handleConnectProvider = async (providerName) => {
    // If provider is already known to be unconfigured on this server instance, connect demo fallback immediately
    if (oauthConfigs[providerName]?.configured === false) {
      if (DEMO) handleConnectDemoMailbox(providerName);
      else toast.error(notAvailable(providerName));
      return;
    }

    try {
      const authUrl = await communicationsService.getAuthorizeUrl(providerName, 'SHARED_TEAM', ['OPERATIONS', 'SALES']);
      if (authUrl) {
        window.location.href = authUrl;
      } else {
        toast.error(`Unable to start ${providerName} authorization.`);
      }
    } catch (error) {
      console.warn('OAuth initiation notice:', error);
      const isConfigError =
        error?.code === 'PROVIDER_NOT_CONFIGURED' ||
        error?.status === 503 ||
        error?.status === 400 ||
        error?.message?.toLowerCase().includes('not configured') ||
        error?.message?.includes('PROVIDER_NOT_CONFIGURED') ||
        error?.details?.error_code === 'PROVIDER_NOT_CONFIGURED' ||
        error?.response?.data?.error?.code === 'PROVIDER_NOT_CONFIGURED';

      if (isConfigError) {
        if (DEMO) handleConnectDemoMailbox(providerName);
        else toast.error(notAvailable(providerName));
      } else {
        toast.error(`Could not open the ${providerLabel(providerName)} sign-in page. Please try again.`);
      }
    }
  };

  const handleConnectDemoMailbox = (providerName = 'gmail') => {
    const isGmail = providerName === 'gmail';
    const newDemoAccount = {
      id: isGmail ? 9992 : 9991,
      org_id: 1,
      user_id: 1,
      email_address: isGmail ? 'pricing.sea@freel-logistics.com' : 'ops.eur@freel-logistics.com',
      display_name: isGmail ? 'Freight Pricing Desk (Gmail Demo)' : 'Logistics Operations Desk (Outlook Demo)',
      provider: isGmail ? 'GMAIL' : 'OUTLOOK',
      access_level: 'SHARED_TEAM',
      allowed_roles: ['OPERATIONS', 'SALES'],
      sync_status: 'ACTIVE',
      processing_enabled: true,
      last_synced_at: new Date().toISOString(),
      created_at: new Date().toISOString(),
    };

    setMailboxes(prev => {
      const filtered = prev.filter(m => m.id !== newDemoAccount.id);
      return [newDemoAccount, ...filtered];
    });
    toast.success(`Sample ${isGmail ? 'Gmail' : 'Outlook'} mailbox added.`);
  };

  // Mailbox Actions
  const handleTriggerSync = async (account) => {
    setSyncingAccountId(account.id);
    const loadingToast = toast.loading(`Synchronizing ${account.email_address || account.email}...`);
    try {
      await communicationsService.triggerSync(account.id);
      toast.success('Mailbox synchronization triggered', { id: loadingToast });
      fetchData();
    } catch (error) {
      toast.error('Failed to sync mailbox: ' + (error.response?.data?.message || error.message), { id: loadingToast });
    } finally {
      setSyncingAccountId(null);
      setOpenDropdownId(null);
    }
  };

  const handleToggleMailboxProcessing = async (account) => {
    try {
      const res = await communicationsService.toggleAccountProcessing(account.id);
      const newState = res?.processing_enabled ?? !account.processing_enabled;
      toast.success(newState ? 'AI processing resumed for this mailbox' : 'AI processing paused for this mailbox');
      fetchData();
    } catch (error) {
      toast.error('Failed to toggle mailbox processing');
    } finally {
      setOpenDropdownId(null);
    }
  };

  const handleConfigureClick = (account) => {
    setEditingMailbox({
      id: account.id,
      email: account.email_address || account.email,
      display_name: account.display_name || account.owner_name || '',
      access_level: account.access_level || 'SHARED_TEAM',
      allowed_roles: account.allowed_roles || ['OPERATIONS', 'SALES'],
      processing_enabled: account.processing_enabled ?? true
    });
    setIsConfigureModalOpen(true);
    setOpenDropdownId(null);
  };

  const handleConfigureSubmit = async (e) => {
    e.preventDefault();
    setIsActionLoading(true);
    try {
      await communicationsService.updateAccountConfiguration(editingMailbox.id, {
        display_name: editingMailbox.display_name,
        access_level: editingMailbox.access_level,
        allowed_roles: editingMailbox.allowed_roles,
        processing_enabled: editingMailbox.processing_enabled
      });
      toast.success('Mailbox configuration updated');
      setIsConfigureModalOpen(false);
      fetchData();
    } catch (error) {
      toast.error('Failed to update mailbox configuration');
    } finally {
      setIsActionLoading(false);
    }
  };

  const handleDisconnectClick = (account) => {
    setDisconnectingAccount(account);
    setIsConfirmDisconnectOpen(true);
    setOpenDropdownId(null);
  };

  const confirmDisconnect = async () => {
    if (!disconnectingAccount) return;
    setIsActionLoading(true);
    try {
      await communicationsService.disconnectAccount(disconnectingAccount.id);
      toast.success('Mailbox disconnected');
      setIsConfirmDisconnectOpen(false);
      fetchData();
    } catch (error) {
      toast.error('Failed to disconnect mailbox');
    } finally {
      setIsActionLoading(false);
      setDisconnectingAccount(null);
    }
  };

  const formatAbsolute = (dateString) => {
    if (!dateString) return 'Never synced';
    return new Date(dateString).toLocaleString('en-US', {
      month: 'short', day: 'numeric', year: 'numeric',
      hour: 'numeric', minute: '2-digit', hour12: true
    });
  };

  const getAvatarClass = (index) => {
    const classes = ['green', 'cyan', 'purple'];
    return classes[index % classes.length];
  };

  if (isLoading) {
    return (
      <div className="ws-page">
        <div style={{ height: 120, background: '#f1f5f9', borderRadius: 8, animation: 'pulse 1.5s infinite' }}></div>
      </div>
    );
  }

  return (
    <div className="ws-page email-settings-page" data-testid="email-settings-page">
      {/* Header */}
      <div className="ws-header">
        <h1 className="ws-title">
          <div className="ws-title-icon">
            <Mail size={24} />
          </div>
          Email Settings & Configuration
        </h1>
        <p className="ws-subtitle">
          Manage enterprise mailbox connections, AI logistics triage policies, structured RFQ extraction parameters, and mandatory review safeguards.
        </p>
      </div>

      {/* Summary Telemetry Cards */}
      <div className="ws-summary-grid">
        <div className="ws-summary-card">
          <div className="ws-summary-icon-wrapper blue">
            <Mail size={24} />
          </div>
          <div className="ws-summary-content">
            <span className="ws-summary-label">Connected Mailboxes</span>
            <span className="ws-summary-value">{mailboxes.length}</span>
            <span className="ws-summary-desc">Active provider mailboxes</span>
          </div>
        </div>

        <div className="ws-summary-card">
          <div className="ws-summary-icon-wrapper green">
            <CheckCircle2 size={24} />
          </div>
          <div className="ws-summary-content">
            <span className="ws-summary-label">Logistics Emails</span>
            <span className="ws-summary-value">{activity.logistics_emails_identified}</span>
            <span className="ws-summary-desc">Identified for freight processing</span>
          </div>
        </div>

        <div className="ws-summary-card">
          <div className="ws-summary-icon-wrapper orange">
            <BrainCircuit size={24} />
          </div>
          <div className="ws-summary-content">
            <span className="ws-summary-label">RFQs Detected</span>
            <span className="ws-summary-value">{activity.potential_rfqs_detected}</span>
            <span className="ws-summary-desc">{activity.rfqs_awaiting_review} awaiting human review</span>
          </div>
        </div>

        <div className="ws-summary-card">
          <div className="ws-summary-icon-wrapper purple">
            <Filter size={24} />
          </div>
          <div className="ws-summary-content">
            <span className="ws-summary-label">Smart Filtered</span>
            <span className="ws-summary-value">{activity.non_logistics_excluded}</span>
            <span className="ws-summary-desc">Non-freight emails excluded</span>
          </div>
        </div>
      </div>

      <div className="ws-grid" style={{ display: 'block' }}>
        <div className="ws-main-col">

          {/* Connected Mailboxes Table Card */}
          <div className="ws-card">
            <div className="ws-card-header">
              <div className="ws-card-title-row">
                <h2 className="ws-card-title">Connected Mailboxes</h2>
                <div style={{ display: 'flex', gap: 10, flexWrap: 'wrap' }}>
                  {DEMO && (
                  <button
                    type="button"
                    className="ws-btn ws-btn-outline"
                    style={{ display: 'flex', alignItems: 'center', gap: 6 }}
                    onClick={() => handleConnectDemoMailbox('gmail')}
                  >
                    <Sparkles size={16} /> Use sample mailbox
                  </button>
                  )}
                  <button
                    className="ws-btn ws-btn-primary"
                    style={{ background: '#0078d4', borderColor: '#0078d4', display: 'flex', alignItems: 'center', gap: 6 }}
                    onClick={() => handleConnectProvider('microsoft')}
                  >
                    <ExternalLink size={16} /> Connect Microsoft Outlook
                  </button>
                  <button
                    className="ws-btn ws-btn-primary"
                    style={{ background: '#db4437', borderColor: '#db4437', display: 'flex', alignItems: 'center', gap: 6 }}
                    onClick={() => handleConnectProvider('gmail')}
                  >
                    <ExternalLink size={16} /> Connect Gmail
                  </button>
                </div>
              </div>
              <p className="ws-card-desc">
                Monitored freight mailboxes for customer communications, rate inquiries, and AI-assisted RFQ extraction.
              </p>
            </div>

            {(!oauthConfigs.microsoft?.configured || !oauthConfigs.gmail?.configured) && (
              <div style={{
                background: '#eff6ff',
                border: '1px solid #bfdbfe',
                borderRadius: '8px',
                padding: '12px 16px',
                margin: '12px 24px',
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'space-between',
                gap: '12px',
                flexWrap: 'wrap'
              }}>
                <div style={{ display: 'flex', alignItems: 'center', gap: '10px' }}>
                  <Info size={18} style={{ color: '#2563eb', flexShrink: 0 }} />
                  <span style={{ fontSize: '0.875rem', color: '#1e40af' }}>
                    <strong>Gmail and Outlook aren't available yet.</strong> Connecting mailboxes hasn't been switched on for your workspace. Please contact LogisticsHQ support.
                  </span>
                </div>
              </div>
            )}

            <div className="ws-table-responsive">
              <table className="ws-mailbox-table">
                <thead>
                  <tr>
                    <th>Mailbox & Identity</th>
                    <th>Access Level</th>
                    <th>AI Processing</th>
                    <th>Last Synchronized</th>
                    <th>Sync Health</th>
                    <th>Actions</th>
                  </tr>
                </thead>
                <tbody>
                  {mailboxes.length === 0 ? (
                    <tr>
                      <td colSpan="6" style={{ padding: '60px 24px', textAlign: 'center' }}>
                        <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', gap: 16 }}>
                          <div style={{
                            width: 64, height: 64,
                            background: 'linear-gradient(135deg, #eff6ff 0%, #dbeafe 100%)',
                            borderRadius: '16px', display: 'flex', alignItems: 'center',
                            justifyContent: 'center', color: '#2563eb',
                            boxShadow: '0 4px 14px rgba(37, 99, 235, 0.1)',
                            transform: 'rotate(-5deg)',
                            marginBottom: '8px'
                          }}>
                            <Mail size={32} />
                          </div>
                          <div style={{ fontWeight: 600, color: '#0f172a', fontSize: '1.125rem' }}>No connected mailboxes</div>
                          <div style={{ color: '#64748b', fontSize: '0.875rem', maxWidth: 420, margin: '0 auto', lineHeight: 1.6 }}>
                            Connect your Outlook or Gmail inbox so customer emails, RFQs and replies show up in LogisticsHQ.
                          </div>
                            <div style={{ display: 'flex', gap: 12, marginTop: 12, flexWrap: 'wrap', justifyContent: 'center' }}>
                              {DEMO && (
                              <button type="button" className="ws-btn ws-btn-outline" style={{ display: 'flex', alignItems: 'center', gap: 6 }} onClick={() => handleConnectDemoMailbox('gmail')}>
                                <Sparkles size={14} /> Use sample mailbox
                              </button>
                              )}
                              <button className="ws-btn ws-btn-primary" style={{ background: '#0078d4', borderColor: '#0078d4' }} onClick={() => handleConnectProvider('microsoft')}>
                                Connect Outlook
                              </button>
                              <button className="ws-btn ws-btn-primary" style={{ background: '#db4437', borderColor: '#db4437' }} onClick={() => handleConnectProvider('gmail')}>
                                Connect Gmail
                              </button>
                            </div>
                          </div>
                      </td>
                    </tr>
                  ) : (
                    mailboxes.slice((currentPage - 1) * itemsPerPage, currentPage * itemsPerPage).map((mb, idx) => {
                      const emailAddr = mb.email_address || mb.email || '—';
                      const displayName = mb.display_name || mb.owner_name || 'Mailbox';
                      const providerName = (mb.provider || 'GRAPH').toUpperCase();
                      const accessLevel = (mb.access_level || 'SHARED_TEAM').toUpperCase();
                      const isProcessing = mb.processing_enabled !== false;
                      const isSyncing = syncingAccountId === mb.id || mb.status === 'SYNCING';

                      let dotColor = '#10b981'; // Green Connected
                      if (isSyncing) dotColor = '#2563eb'; // Blue
                      if (mb.status === 'ERROR') dotColor = '#ef4444'; // Red
                      if (mb.status === 'DISCONNECTED') dotColor = '#94a3b8'; // Grey

                      return (
                        <tr key={mb.id}>
                          <td>
                            <div className="ws-mailbox-cell">
                              <div className={`ws-avatar ${getAvatarClass(idx)}`}>
                                {emailAddr.charAt(0).toUpperCase()}
                              </div>
                              <div>
                                <div className="ws-mailbox-email">
                                  {emailAddr}
                                </div>
                                <div className="ws-mailbox-owner" style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
                                  <span>{displayName}</span>
                                  <span style={{
                                    fontSize: '0.6875rem',
                                    padding: '1px 6px',
                                    borderRadius: 4,
                                    background: providerName.includes('GMAIL') ? '#fef2f2' : '#eff6ff',
                                    color: providerName.includes('GMAIL') ? '#b91c1c' : '#1d4ed8',
                                    fontWeight: 600
                                  }}>
                                    {providerName.includes('GMAIL') ? 'Gmail' : 'Outlook'}
                                  </span>
                                </div>
                              </div>
                            </div>
                          </td>
                          <td>
                            <div className="ws-type-cell">
                              {accessLevel === 'PRIVATE' && <User size={14} color="#64748b" />}
                              {accessLevel === 'SHARED_TEAM' && <Users size={14} color="#0284c7" />}
                              {accessLevel === 'ORGANIZATION' && <Building size={14} color="#059669" />}
                              <span style={{ fontWeight: 500, fontSize: '0.8125rem' }}>
                                {accessLevel === 'PRIVATE' ? 'Private Mailbox' : accessLevel === 'SHARED_TEAM' ? 'Shared Team' : 'Organization-Wide'}
                              </span>
                            </div>
                          </td>
                          <td>
                            <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                              <span style={{
                                display: 'inline-flex',
                                alignItems: 'center',
                                gap: 4,
                                padding: '3px 8px',
                                borderRadius: 12,
                                fontSize: '0.75rem',
                                fontWeight: 600,
                                background: isProcessing ? '#ecfdf5' : '#fef3c7',
                                color: isProcessing ? '#047857' : '#b45309'
                              }}>
                                <span style={{ width: 6, height: 6, borderRadius: '50%', background: isProcessing ? '#10b981' : '#f59e0b' }}></span>
                                {isProcessing ? 'AI Active' : 'AI Paused'}
                              </span>
                              <button
                                className="ws-btn ws-btn-outline"
                                style={{ padding: '2px 8px', fontSize: '0.75rem', height: 'auto' }}
                                onClick={() => handleToggleMailboxProcessing(mb)}
                                title={isProcessing ? "Pause AI triage for this mailbox" : "Resume AI triage for this mailbox"}
                              >
                                {isProcessing ? 'Pause' : 'Resume'}
                              </button>
                            </div>
                          </td>
                          <td>
                            <div style={{ fontSize: '0.8125rem', color: '#334155' }}>
                              {formatAbsolute(mb.last_sync_at || mb.last_sync_success_at)}
                            </div>
                          </td>
                          <td>
                            <div className="ws-status" style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
                              <div className="ws-status-dot" style={{ backgroundColor: dotColor, width: 8, height: 8, borderRadius: '50%' }}></div>
                              <span style={{ fontWeight: 500, fontSize: '0.8125rem' }}>
                                {isSyncing ? 'Syncing...' : (mb.status || 'CONNECTED')}
                              </span>
                            </div>
                          </td>
                          <td>
                            <div className="ws-actions-cell" style={{ position: 'relative' }}>
                              <button
                                className="ws-btn ws-btn-outline"
                                onClick={(e) => { e.stopPropagation(); handleConfigureClick(mb); }}
                              >
                                Configure
                              </button>
                              <button
                                className="ws-btn-icon"
                                onClick={(e) => { e.stopPropagation(); setOpenDropdownId(openDropdownId === mb.id ? null : mb.id); }}
                              >
                                <MoreHorizontal size={16} />
                              </button>

                              {openDropdownId === mb.id && (
                                <div style={{
                                  position: 'absolute', top: '100%', right: 0,
                                  background: '#fff', border: '1px solid #e2e8f0',
                                  borderRadius: '8px', boxShadow: '0 4px 12px rgba(0,0,0,0.1)',
                                  zIndex: 50, minWidth: '190px', padding: '4px'
                                }}>
                                  <button
                                    onClick={() => handleTriggerSync(mb)}
                                    style={{ width: '100%', textAlign: 'left', padding: '8px 12px', background: 'transparent', border: 'none', cursor: 'pointer', fontSize: '0.875rem', color: '#334155', borderRadius: '4px', display: 'flex', alignItems: 'center', gap: 8 }}
                                  >
                                    <RefreshCcw size={14} className={isSyncing ? "ws-spin" : ""} /> Sync Mailbox
                                  </button>
                                  <button
                                    onClick={() => handleToggleMailboxProcessing(mb)}
                                    style={{ width: '100%', textAlign: 'left', padding: '8px 12px', background: 'transparent', border: 'none', cursor: 'pointer', fontSize: '0.875rem', color: '#334155', borderRadius: '4px', display: 'flex', alignItems: 'center', gap: 8 }}
                                  >
                                    <Activity size={14} /> {isProcessing ? 'Pause AI Triage' : 'Resume AI Triage'}
                                  </button>
                                  <div style={{ height: 1, background: '#e2e8f0', margin: '4px 0' }}></div>
                                  <button
                                    onClick={() => handleDisconnectClick(mb)}
                                    style={{ width: '100%', textAlign: 'left', padding: '8px 12px', background: 'transparent', border: 'none', cursor: 'pointer', fontSize: '0.875rem', color: '#ef4444', borderRadius: '4px', display: 'flex', alignItems: 'center', gap: 8 }}
                                  >
                                    <AlertCircle size={14} /> Disconnect Mailbox
                                  </button>
                                </div>
                              )}
                            </div>
                          </td>
                        </tr>
                      );
                    })
                  )}
                </tbody>
              </table>
            </div>

            {mailboxes.length > itemsPerPage && (
              <div className="ws-pagination">
                <div className="ws-pagination-text">
                  Showing {(currentPage - 1) * itemsPerPage + 1} to {Math.min(currentPage * itemsPerPage, mailboxes.length)} of {mailboxes.length} mailboxes
                </div>
                <div className="ws-pagination-controls">
                  <button
                    className="ws-page-btn"
                    disabled={currentPage === 1}
                    onClick={() => setCurrentPage(p => p - 1)}
                  >
                    <ChevronLeft size={16} />
                  </button>
                  <button
                    className="ws-page-btn"
                    disabled={currentPage * itemsPerPage >= mailboxes.length}
                    onClick={() => setCurrentPage(p => p + 1)}
                  >
                    <ChevronRight size={16} />
                  </button>
                </div>
              </div>
            )}

            <div style={{ padding: '12px 24px', background: '#f8fafc', borderTop: '1px solid #e2e8f0', fontSize: '0.875rem', color: '#475569', display: 'flex', alignItems: 'center', gap: 8, borderBottomLeftRadius: 8, borderBottomRightRadius: 8 }}>
              <Info size={16} color="#3b82f6" />
              Tenant Mailbox Security: Tokens are encrypted at rest with AES-256-GCM. Personal mailboxes remain strictly isolated.
            </div>
          </div>

          {/* Section 2: AI Email Processing Toggles */}
          <div className="ws-card" style={{ marginTop: 24 }}>
            <div className="ws-card-header borderless">
              <h2 className="ws-card-title">AI Email Processing</h2>
              <p className="ws-card-desc" style={{ marginTop: 4 }}>
                Configure real-time classification, conversation thread tracking, and smart filtering policies.
              </p>
            </div>

            <div className="ws-toggle-row">
              <div className="ws-toggle-left">
                <div className="ws-toggle-icon purple">
                  <FileText size={20} />
                </div>
                <div className="ws-toggle-text">
                  <div className="ws-toggle-title">Process customer logistics inquiries</div>
                  <div className="ws-toggle-desc">Analyze incoming emails and process only logistics, shipment, and rate-related conversations.</div>
                </div>
              </div>
              <div className="ws-toggle-actions">
                <label className="ws-toggle-switch">
                  <input
                    type="checkbox"
                    checked={settings.process_logistics_inquiries}
                    onChange={e => saveSettings({ process_logistics_inquiries: e.target.checked })}
                    disabled={isSavingSettings}
                  />
                  <span className="ws-toggle-slider"></span>
                </label>
              </div>
            </div>

            <div className="ws-toggle-row">
              <div className="ws-toggle-left">
                <div className="ws-toggle-icon orange">
                  <Workflow size={20} />
                </div>
                <div className="ws-toggle-text">
                  <div className="ws-toggle-title">Track entire email threads</div>
                  <div className="ws-toggle-desc">Automatically maintain conversation thread history, participant references (To/CC), and context.</div>
                </div>
              </div>
              <div className="ws-toggle-actions">
                <label className="ws-toggle-switch">
                  <input
                    type="checkbox"
                    checked={settings.track_email_threads}
                    onChange={e => saveSettings({ track_email_threads: e.target.checked })}
                    disabled={isSavingSettings}
                  />
                  <span className="ws-toggle-slider"></span>
                </label>
              </div>
            </div>

            <div className="ws-toggle-row">
              <div className="ws-toggle-left">
                <div className="ws-toggle-icon teal">
                  <Filter size={20} />
                </div>
                <div className="ws-toggle-text">
                  <div className="ws-toggle-title">Smart filtering</div>
                  <div className="ws-toggle-desc">Exclude non-logistics emails (spam, newsletters, marketing, personal messages) from the freight workspace.</div>
                </div>
              </div>
              <div className="ws-toggle-actions">
                <label className="ws-toggle-switch">
                  <input
                    type="checkbox"
                    checked={settings.smart_filtering}
                    onChange={e => saveSettings({ smart_filtering: e.target.checked })}
                    disabled={isSavingSettings}
                  />
                  <span className="ws-toggle-slider"></span>
                </label>
              </div>
            </div>

            <div className="ws-toggle-row">
              <div className="ws-toggle-left">
                <div className="ws-toggle-icon blue">
                  <BrainCircuit size={20} />
                </div>
                <div className="ws-toggle-text">
                  <div className="ws-toggle-title">Autonomous RFQ detection</div>
                  <div className="ws-toggle-desc">Identify quotation requests and freight inquiries to automatically draft actionable RFQ records.</div>
                </div>
              </div>
              <div className="ws-toggle-actions">
                <label className="ws-toggle-switch">
                  <input
                    type="checkbox"
                    checked={settings.rfq_detection_enabled}
                    onChange={e => saveSettings({ rfq_detection_enabled: e.target.checked })}
                    disabled={isSavingSettings}
                  />
                  <span className="ws-toggle-slider"></span>
                </label>
              </div>
            </div>

            <div className="ws-toggle-row">
              <div className="ws-toggle-left">
                <div className="ws-toggle-icon green">
                  <Sparkles size={20} />
                </div>
                <div className="ws-toggle-text">
                  <div className="ws-toggle-title">Customer clarification drafts</div>
                  <div className="ws-toggle-desc">Automatically compose polite follow-up drafts when customer emails omit required freight details.</div>
                </div>
              </div>
              <div className="ws-toggle-actions">
                <label className="ws-toggle-switch">
                  <input
                    type="checkbox"
                    checked={settings.clarification_drafts_enabled}
                    onChange={e => saveSettings({ clarification_drafts_enabled: e.target.checked })}
                    disabled={isSavingSettings}
                  />
                  <span className="ws-toggle-slider"></span>
                </label>
              </div>
            </div>
          </div>

          {/* Section 3: Structured RFQ Extraction Intelligence */}
          <div className="ws-card" style={{ marginTop: 24 }}>
            <div className="ws-card-header borderless">
              <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
                <SlidersHorizontal size={20} color="#2563eb" />
                <h2 className="ws-card-title">Structured RFQ Extraction Intelligence</h2>
              </div>
              <p className="ws-card-desc" style={{ marginTop: 4 }}>
                Control confidence thresholds and specify which parameters the AI extracts from email bodies and shipping documents.
              </p>
            </div>

            {/* Confidence Threshold Slider */}
            <div style={{ padding: '16px 20px', background: '#f8fafc', borderRadius: 8, margin: '0 24px 20px', border: '1px solid #e2e8f0' }}>
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 8 }}>
                <label style={{ fontWeight: 600, fontSize: '0.875rem', color: '#1e293b' }}>
                  AI Extraction Confidence Threshold
                </label>
                <span style={{
                  fontWeight: 700,
                  fontSize: '0.875rem',
                  color: '#2563eb',
                  padding: '2px 8px',
                  background: '#eff6ff',
                  borderRadius: 6
                }}>
                  {Math.round(settings.confidence_threshold * 100)}%
                </span>
              </div>
              <p style={{ fontSize: '0.8125rem', color: '#64748b', margin: '0 0 12px' }}>
                Emails evaluated below this threshold are flagged for manual operator inspection before RFQ staging.
              </p>
              <input
                type="range"
                min="0.50"
                max="0.95"
                step="0.05"
                value={settings.confidence_threshold}
                onChange={e => setSettings(prev => ({ ...prev, confidence_threshold: parseFloat(e.target.value) }))}
                onMouseUp={e => saveSettings({ confidence_threshold: parseFloat(e.target.value) })}
                onTouchEnd={e => saveSettings({ confidence_threshold: parseFloat(e.target.value) })}
                style={{ width: '100%', accentColor: '#2563eb', cursor: 'pointer' }}
              />
              <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: '0.75rem', color: '#94a3b8', marginTop: 4 }}>
                <span>50% (Permissive)</span>
                <span>80% (Recommended)</span>
                <span>95% (Strict)</span>
              </div>
            </div>

            {/* Entity Checkboxes Grid */}
            <div style={{ padding: '0 24px 20px' }}>
              <div style={{ fontWeight: 600, fontSize: '0.875rem', color: '#1e293b', marginBottom: 12 }}>
                Active Freight Entities to Extract
              </div>
              <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(280px, 1fr))', gap: 12 }}>

                <label style={{ display: 'flex', alignItems: 'center', gap: 10, padding: '10px 14px', border: '1px solid #e2e8f0', borderRadius: 8, cursor: 'pointer', background: settings.extract_routes ? '#f0fdf4' : '#fff' }}>
                  <input
                    type="checkbox"
                    checked={settings.extract_routes}
                    onChange={e => saveSettings({ extract_routes: e.target.checked })}
                    style={{ accentColor: '#16a34a' }}
                  />
                  <div>
                    <div style={{ fontWeight: 600, fontSize: '0.8125rem', color: '#0f172a' }}>Origin & Destination Ports</div>
                    <div style={{ fontSize: '0.75rem', color: '#64748b' }}>Ports of loading and discharge</div>
                  </div>
                </label>

                <label style={{ display: 'flex', alignItems: 'center', gap: 10, padding: '10px 14px', border: '1px solid #e2e8f0', borderRadius: 8, cursor: 'pointer', background: settings.extract_equipment ? '#f0fdf4' : '#fff' }}>
                  <input
                    type="checkbox"
                    checked={settings.extract_equipment}
                    onChange={e => saveSettings({ extract_equipment: e.target.checked })}
                    style={{ accentColor: '#16a34a' }}
                  />
                  <div>
                    <div style={{ fontWeight: 600, fontSize: '0.8125rem', color: '#0f172a' }}>Equipment & Container Types</div>
                    <div style={{ fontSize: '0.75rem', color: '#64748b' }}>20GP, 40GP, 40HC, reefer breakdown</div>
                  </div>
                </label>

                <label style={{ display: 'flex', alignItems: 'center', gap: 10, padding: '10px 14px', border: '1px solid #e2e8f0', borderRadius: 8, cursor: 'pointer', background: settings.extract_weights ? '#f0fdf4' : '#fff' }}>
                  <input
                    type="checkbox"
                    checked={settings.extract_weights}
                    onChange={e => saveSettings({ extract_weights: e.target.checked })}
                    style={{ accentColor: '#16a34a' }}
                  />
                  <div>
                    <div style={{ fontWeight: 600, fontSize: '0.8125rem', color: '#0f172a' }}>Cargo Weight</div>
                    <div style={{ fontSize: '0.75rem', color: '#64748b' }}>Gross weight in KG and Metric Tons</div>
                  </div>
                </label>

                <label style={{ display: 'flex', alignItems: 'center', gap: 10, padding: '10px 14px', border: '1px solid #e2e8f0', borderRadius: 8, cursor: 'pointer', background: settings.extract_volumes ? '#f0fdf4' : '#fff' }}>
                  <input
                    type="checkbox"
                    checked={settings.extract_volumes}
                    onChange={e => saveSettings({ extract_volumes: e.target.checked })}
                    style={{ accentColor: '#16a34a' }}
                  />
                  <div>
                    <div style={{ fontWeight: 600, fontSize: '0.8125rem', color: '#0f172a' }}>Cargo Volume</div>
                    <div style={{ fontSize: '0.75rem', color: '#64748b' }}>Cubic meters (CBM) and dimensions</div>
                  </div>
                </label>

                <label style={{ display: 'flex', alignItems: 'center', gap: 10, padding: '10px 14px', border: '1px solid #e2e8f0', borderRadius: 8, cursor: 'pointer', background: settings.extract_incoterms ? '#f0fdf4' : '#fff' }}>
                  <input
                    type="checkbox"
                    checked={settings.extract_incoterms}
                    onChange={e => saveSettings({ extract_incoterms: e.target.checked })}
                    style={{ accentColor: '#16a34a' }}
                  />
                  <div>
                    <div style={{ fontWeight: 600, fontSize: '0.8125rem', color: '#0f172a' }}>Incoterms</div>
                    <div style={{ fontSize: '0.75rem', color: '#64748b' }}>FOB, CIF, EXW, DDP, CFR recognition</div>
                  </div>
                </label>

                <label style={{ display: 'flex', alignItems: 'center', gap: 10, padding: '10px 14px', border: '1px solid #e2e8f0', borderRadius: 8, cursor: 'pointer', background: settings.extract_attachments ? '#f0fdf4' : '#fff' }}>
                  <input
                    type="checkbox"
                    checked={settings.extract_attachments}
                    onChange={e => saveSettings({ extract_attachments: e.target.checked })}
                    style={{ accentColor: '#16a34a' }}
                  />
                  <div>
                    <div style={{ fontWeight: 600, fontSize: '0.8125rem', color: '#0f172a' }}>Shipping Documents & Attachments</div>
                    <div style={{ fontSize: '0.75rem', color: '#64748b' }}>PDF packing lists and rate request specs</div>
                  </div>
                </label>
              </div>

              {/* Validation & Flagging Options */}
              <div style={{ display: 'flex', gap: 20, marginTop: 16, paddingTop: 16, borderTop: '1px solid #e2e8f0', flexWrap: 'wrap' }}>
                <label style={{ display: 'flex', alignItems: 'center', gap: 8, cursor: 'pointer', fontSize: '0.8125rem', color: '#334155' }}>
                  <input
                    type="checkbox"
                    checked={settings.flag_missing_fields}
                    onChange={e => saveSettings({ flag_missing_fields: e.target.checked })}
                    style={{ accentColor: '#2563eb' }}
                  />
                  <span>Flag missing commercial details for customer clarification</span>
                </label>

                <label style={{ display: 'flex', alignItems: 'center', gap: 8, cursor: 'pointer', fontSize: '0.8125rem', color: '#334155' }}>
                  <input
                    type="checkbox"
                    checked={settings.flag_ambiguous_fields}
                    onChange={e => saveSettings({ flag_ambiguous_fields: e.target.checked })}
                    style={{ accentColor: '#2563eb' }}
                  />
                  <span>Flag ambiguous port corridors or multi-option dates</span>
                </label>
              </div>
            </div>
          </div>

          {/* Section 4: Mandatory Human-in-the-Loop Governance & Safety Locks */}
          <div className="ws-card" style={{ marginTop: 24, borderLeft: '4px solid #f59e0b' }}>
            <div className="ws-card-header borderless">
              <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
                <Lock size={20} color="#b45309" />
                <h2 className="ws-card-title">Mandatory Human Review & Governance Safeguards</h2>
              </div>
              <p className="ws-card-desc" style={{ marginTop: 4 }}>
                Enterprise constraints enforcing human-in-the-loop validation for all AI recommendations.
              </p>
            </div>

            <div style={{ padding: '0 24px 20px', display: 'flex', flexDirection: 'column', gap: 14 }}>
              <div style={{
                display: 'flex', justifyContent: 'space-between', alignItems: 'center',
                padding: '12px 16px', background: '#fffbeb', borderRadius: 8, border: '1px solid #fef3c7'
              }}>
                <div style={{ display: 'flex', alignItems: 'center', gap: 12 }}>
                  <CheckCircle2 size={18} color="#b45309" />
                  <div>
                    <div style={{ fontWeight: 600, fontSize: '0.875rem', color: '#78350f' }}>
                      Enforce Human Review Before RFQ Creation
                    </div>
                    <div style={{ fontSize: '0.8125rem', color: '#92400e' }}>
                      AI will never create binding RFQs or book container capacity without explicit operator approval.
                    </div>
                  </div>
                </div>
                <span style={{
                  display: 'flex', alignItems: 'center', gap: 4,
                  fontSize: '0.75rem', fontWeight: 700, color: '#92400e',
                  background: '#fde68a', padding: '4px 10px', borderRadius: 12
                }}>
                  <Lock size={12} /> ENFORCED (LOCKED)
                </span>
              </div>

              <div style={{
                display: 'flex', justifyContent: 'space-between', alignItems: 'center',
                padding: '12px 16px', background: '#fffbeb', borderRadius: 8, border: '1px solid #fef3c7'
              }}>
                <div style={{ display: 'flex', alignItems: 'center', gap: 12 }}>
                  <CheckCircle2 size={18} color="#b45309" />
                  <div>
                    <div style={{ fontWeight: 600, fontSize: '0.875rem', color: '#78350f' }}>
                      Enforce Operator Approval Before Customer Reply Dispatch
                    </div>
                    <div style={{ fontSize: '0.8125rem', color: '#92400e' }}>
                      AI-generated clarification emails and rate responses must be reviewed and sent manually by an operator.
                    </div>
                  </div>
                </div>
                <span style={{
                  display: 'flex', alignItems: 'center', gap: 4,
                  fontSize: '0.75rem', fontWeight: 700, color: '#92400e',
                  background: '#fde68a', padding: '4px 10px', borderRadius: 12
                }}>
                  <Lock size={12} /> ENFORCED (LOCKED)
                </span>
              </div>
            </div>
          </div>

        </div>
      </div>

      {/* Configure Mailbox Modal */}
      {isConfigureModalOpen && editingMailbox && createPortal(
        <div className="ws-modal-overlay">
          <div className="ws-modal" style={{ maxWidth: 540 }}>
            <div className="ws-modal-header">
              <h2 className="ws-modal-title">Configure Mailbox</h2>
              <button className="ws-modal-close" onClick={() => setIsConfigureModalOpen(false)}>
                &times;
              </button>
            </div>
            <form onSubmit={handleConfigureSubmit}>
              <div className="ws-modal-body" style={{ display: 'flex', flexDirection: 'column', gap: 16 }}>
                <div className="ws-form-group">
                  <label>Email Address</label>
                  <input
                    type="email"
                    className="ws-input"
                    value={editingMailbox.email}
                    disabled
                    style={{ backgroundColor: '#f1f5f9', cursor: 'not-allowed' }}
                  />
                  <div style={{ fontSize: '0.75rem', color: '#64748b', marginTop: 4 }}>
                    Email identity verified via OAuth provider.
                  </div>
                </div>

                <div className="ws-form-group">
                  <label>Mailbox Display Name</label>
                  <input
                    type="text"
                    required
                    className="ws-input"
                    value={editingMailbox.display_name}
                    onChange={e => setEditingMailbox({ ...editingMailbox, display_name: e.target.value })}
                    placeholder="e.g. Asia-Europe Operations"
                  />
                </div>

                <div className="ws-form-group">
                  <label>Access Level & Multi-Tenant Boundary</label>
                  <div style={{ display: 'flex', flexDirection: 'column', gap: 8, marginTop: 4 }}>
                    <label style={{
                      display: 'flex', alignItems: 'flex-start', gap: 10,
                      padding: '10px 12px', border: '1px solid #e2e8f0', borderRadius: 8,
                      background: editingMailbox.access_level === 'PRIVATE' ? '#eff6ff' : '#fff',
                      cursor: 'pointer'
                    }}>
                      <input
                        type="radio"
                        name="access_level"
                        value="PRIVATE"
                        checked={editingMailbox.access_level === 'PRIVATE'}
                        onChange={e => setEditingMailbox({ ...editingMailbox, access_level: e.target.value })}
                        style={{ marginTop: 2 }}
                      />
                      <div>
                        <div style={{ fontWeight: 600, fontSize: '0.875rem', color: '#0f172a' }}>Private Mailbox</div>
                        <div style={{ fontSize: '0.75rem', color: '#64748b' }}>
                          Only the connecting employee has access. Administrators cannot read private emails.
                        </div>
                      </div>
                    </label>

                    <label style={{
                      display: 'flex', alignItems: 'flex-start', gap: 10,
                      padding: '10px 12px', border: '1px solid #e2e8f0', borderRadius: 8,
                      background: editingMailbox.access_level === 'SHARED_TEAM' ? '#eff6ff' : '#fff',
                      cursor: 'pointer'
                    }}>
                      <input
                        type="radio"
                        name="access_level"
                        value="SHARED_TEAM"
                        checked={editingMailbox.access_level === 'SHARED_TEAM'}
                        onChange={e => setEditingMailbox({ ...editingMailbox, access_level: e.target.value })}
                        style={{ marginTop: 2 }}
                      />
                      <div>
                        <div style={{ fontWeight: 600, fontSize: '0.875rem', color: '#0f172a' }}>Shared Team Mailbox</div>
                        <div style={{ fontSize: '0.75rem', color: '#64748b' }}>
                          Accessible to authorized operational roles (Operations, Pricing, Sales).
                        </div>
                      </div>
                    </label>

                    <label style={{
                      display: 'flex', alignItems: 'flex-start', gap: 10,
                      padding: '10px 12px', border: '1px solid #e2e8f0', borderRadius: 8,
                      background: editingMailbox.access_level === 'ORGANIZATION' ? '#eff6ff' : '#fff',
                      cursor: 'pointer'
                    }}>
                      <input
                        type="radio"
                        name="access_level"
                        value="ORGANIZATION"
                        checked={editingMailbox.access_level === 'ORGANIZATION'}
                        onChange={e => setEditingMailbox({ ...editingMailbox, access_level: e.target.value })}
                        style={{ marginTop: 2 }}
                      />
                      <div>
                        <div style={{ fontWeight: 600, fontSize: '0.875rem', color: '#0f172a' }}>Organization-Wide</div>
                        <div style={{ fontSize: '0.75rem', color: '#64748b' }}>
                          Accessible to all authenticated members of this tenant organization.
                        </div>
                      </div>
                    </label>
                  </div>
                </div>

                <div className="ws-form-group">
                  <label style={{ display: 'flex', alignItems: 'center', gap: 10, cursor: 'pointer' }}>
                    <input
                      type="checkbox"
                      checked={editingMailbox.processing_enabled}
                      onChange={e => setEditingMailbox({ ...editingMailbox, processing_enabled: e.target.checked })}
                      style={{ width: 18, height: 18, accentColor: '#2563eb' }}
                    />
                    <div>
                      <div style={{ fontWeight: 600, fontSize: '0.875rem', color: '#0f172a' }}>Enable AI Processing for this Mailbox</div>
                      <div style={{ fontSize: '0.75rem', color: '#64748b' }}>
                        When disabled, synchronization continues but AI classification and RFQ extraction are skipped.
                      </div>
                    </div>
                  </label>
                </div>
              </div>

              <div className="ws-modal-footer">
                <button type="button" className="ws-btn ws-btn-outline" onClick={() => setIsConfigureModalOpen(false)}>
                  Cancel
                </button>
                <button type="submit" className="ws-btn ws-btn-primary" disabled={isActionLoading}>
                  {isActionLoading ? 'Saving...' : 'Save Configuration'}
                </button>
              </div>
            </form>
          </div>
        </div>,
        document.body
      )}

      {/* Confirm Disconnect Modal */}
      {isConfirmDisconnectOpen && disconnectingAccount && (
        <ConfirmModal
          isOpen={isConfirmDisconnectOpen}
          onClose={() => setIsConfirmDisconnectOpen(false)}
          onConfirm={confirmDisconnect}
          title="Disconnect Mailbox"
          message={`Are you sure you want to disconnect ${disconnectingAccount.email_address || disconnectingAccount.email}? Mailbox synchronization will stop, and cached OAuth credentials will be securely wiped.`}
          confirmText={isActionLoading ? "Disconnecting..." : "Disconnect Mailbox"}
          type="danger"
        />
      )}
    </div>
  );
}
