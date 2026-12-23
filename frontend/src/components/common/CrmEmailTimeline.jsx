import React, { useState, useEffect, useCallback } from 'react';
import PropTypes from 'prop-types';
import { useNavigate } from 'react-router-dom';
import { 
  Mail, ExternalLink, Plus, Trash2, Paperclip, 
  Clock, User, RefreshCw, AlertCircle, CheckCircle2, X, Lock
} from 'lucide-react';
import communicationsService from '../../services/communicationsService';
import './CrmEmailTimeline.css';

/**
 * Reusable CRM Email Activity Timeline component.
 * Embeds seamlessly inside Leads, Customers, and RFQs to display linked
 * email conversation threads without duplicating email storage or embedding full client state.
 */
export default function CrmEmailTimeline({
  entityType,
  entityId,
  entityTitle,
  onOpenThread,
}) {
  const navigate = useNavigate();
  const [threads, setThreads] = useState([]);
  const [isLoading, setIsLoading] = useState(true);
  const [error, setError] = useState(null);
  const [feedback, setFeedback] = useState(null);

  // Link modal state
  const [showLinkModal, setShowLinkModal] = useState(false);
  const [threadIdToLink, setThreadIdToLink] = useState('');
  const [isLinking, setIsLinking] = useState(false);
  const [linkError, setLinkError] = useState(null);

  // Unlinking confirmation state
  const [unlinkingThreadId, setUnlinkingThreadId] = useState(null);

  const fetchThreads = useCallback(async () => {
    if (!entityId || !entityType) return;
    setIsLoading(true);
    setError(null);
    try {
      const data = await communicationsService.getThreadsForEntity(entityType, entityId);
      setThreads(Array.isArray(data) ? data : []);
    } catch (err) {
      console.warn(`Failed to fetch email threads for ${entityType} #${entityId}:`, err);
      setError(err?.message || 'Failed to load linked email conversations.');
    } finally {
      setIsLoading(false);
    }
  }, [entityType, entityId]);

  useEffect(() => {
    fetchThreads();
  }, [fetchThreads]);

  const handleOpenThread = (thread) => {
    if (onOpenThread) {
      onOpenThread(thread);
      return;
    }
    // Default: deep link to standalone communications workspace
    navigate(`/dashboard/communications/email?threadId=${thread.id}`);
  };

  const handleViewAllInWorkspace = () => {
    const paramKey = `${entityType.toLowerCase()}Id`;
    navigate(`/dashboard/communications/email?${paramKey}=${entityId}`);
  };

  const handleLinkThread = async (e) => {
    e.preventDefault();
    if (!threadIdToLink.trim()) return;

    setIsLinking(true);
    setLinkError(null);
    try {
      const tid = Number(threadIdToLink.trim());
      if (isNaN(tid) || tid <= 0) {
        throw new Error('Please enter a valid positive conversation Thread ID.');
      }

      const normalized = entityType.toUpperCase();
      if (normalized === 'LEAD') {
        await communicationsService.associateLead(tid, entityId);
      } else if (normalized === 'CUSTOMER') {
        await communicationsService.associateCustomer(tid, entityId);
      } else if (normalized === 'RFQ') {
        await communicationsService.associateRFQ(tid, entityId);
      }

      setShowLinkModal(false);
      setThreadIdToLink('');
      setFeedback('Email conversation successfully linked!');
      setTimeout(() => setFeedback(null), 4000);
      await fetchThreads();
    } catch (err) {
      setLinkError(err?.response?.data?.error || err.message || 'Failed to link thread.');
    } finally {
      setIsLinking(false);
    }
  };

  const handleUnlink = async (threadId) => {
    const confirmed = window.confirm(
      'Remove this email conversation from this record? The email will remain safe in Communications.'
    );
    if (!confirmed) return;

    setUnlinkingThreadId(threadId);
    try {
      await communicationsService.removeAssociation(threadId, entityType, entityId);
      setThreads((prev) => prev.filter((t) => t.id !== threadId));
      setFeedback('Conversation unlinked successfully.');
      setTimeout(() => setFeedback(null), 4000);
    } catch (err) {
      alert(`Failed to unlink conversation: ${err?.response?.data?.error || err.message}`);
    } finally {
      setUnlinkingThreadId(null);
    }
  };

  const formatTimestamp = (isoString) => {
    if (!isoString) return '';
    try {
      const date = new Date(isoString);
      const now = new Date();
      const diffMs = now - date;
      const diffHours = Math.floor(diffMs / (1000 * 60 * 60));
      const diffDays = Math.floor(diffHours / 24);

      if (diffHours < 1) return 'Just now';
      if (diffHours < 24) return `${diffHours}h ago`;
      if (diffDays < 7) return `${diffDays}d ago`;
      return date.toLocaleDateString(undefined, { month: 'short', day: 'numeric', year: 'numeric' });
    } catch {
      return isoString;
    }
  };

  return (
    <div className="crm-email-timeline" data-testid="crm-email-timeline">
      {/* Header */}
      <div className="crm-email-timeline-header">
        <div className="crm-email-timeline-title-area">
          <h4 className="crm-email-timeline-title">
            <Mail size={18} className="text-primary" />
            <span>Email Communications</span>
          </h4>
          <span className="crm-email-timeline-badge" data-testid="crm-email-count-badge">
            {threads.length} {threads.length === 1 ? 'thread' : 'threads'}
          </span>
          {entityTitle && (
            <span className="text-xs text-muted">
              ({entityType} • {entityTitle})
            </span>
          )}
        </div>

        <div className="crm-email-timeline-actions">
          <button
            type="button"
            className="crm-email-timeline-btn"
            onClick={fetchThreads}
            title="Refresh linked email threads"
            aria-label="Refresh emails"
          >
            <RefreshCw size={13} className={isLoading ? 'spin' : ''} />
            <span>Refresh</span>
          </button>

          <button
            type="button"
            className="crm-email-timeline-btn"
            onClick={handleViewAllInWorkspace}
            title="Open all emails for this record in Communications Workspace"
            data-testid="crm-email-view-all-btn"
          >
            <ExternalLink size={13} />
            <span>Workspace</span>
          </button>

          <button
            type="button"
            className="crm-email-timeline-btn primary"
            onClick={() => setShowLinkModal(true)}
            data-testid="crm-email-link-btn"
          >
            <Plus size={13} />
            <span>Link Thread</span>
          </button>
        </div>
      </div>

      {/* Feedback banner */}
      {feedback && (
        <div className="alert alert-success text-xs py-2 px-3 flex items-center gap-2">
          <CheckCircle2 size={14} />
          <span>{feedback}</span>
        </div>
      )}

      {/* Error banner */}
      {error && (
        <div className="alert alert-danger text-xs py-2 px-3 flex items-center gap-2">
          <AlertCircle size={14} />
          <span>{error}</span>
        </div>
      )}

      {/* Content Body */}
      {isLoading ? (
        <div className="crm-email-empty">
          <RefreshCw size={24} className="spin text-muted mb-2" />
          <p className="text-xs text-muted">Loading linked correspondence...</p>
        </div>
      ) : threads.length === 0 ? (
        <div className="crm-email-empty" data-testid="crm-email-empty-state">
          <Mail size={32} className="crm-email-empty-icon" />
          <div className="crm-email-empty-title">No email conversations linked</div>
          <div className="crm-email-empty-desc">
            Connect client correspondence or carrier inquiries to this {entityType.toLowerCase()} to maintain a complete communication record.
          </div>
          <button
            type="button"
            className="crm-email-timeline-btn primary"
            onClick={() => setShowLinkModal(true)}
          >
            <Plus size={13} />
            <span>Link Conversation</span>
          </button>
        </div>
      ) : (
        <div className="crm-email-list" data-testid="crm-email-list">
          {threads.map((thread) => {
            const isUnread = (thread.unread_count || 0) > 0;
            const isUnlinking = unlinkingThreadId === thread.id;

            return (
              <div 
                key={thread.id} 
                className={`crm-email-card ${isUnread ? 'unread' : ''}`}
                data-testid={`crm-email-thread-${thread.id}`}
              >
                <div className="crm-email-card-header">
                  <div className="crm-email-card-subject-wrap">
                    {isUnread && <span className="crm-email-unread-dot" title="Unread message" />}
                    <span 
                      className="crm-email-card-subject"
                      onClick={() => handleOpenThread(thread)}
                      title={`Open "${thread.subject || '(No subject)'}" in Communications`}
                    >
                      {thread.subject || '(No subject)'}
                    </span>
                    {thread.is_restricted && (
                      <span className="badge badge-warning text-xs flex items-center gap-1 ml-2" data-testid="crm-email-privacy-badge">
                        <Lock size={11} />
                        <span>Private Mailbox — Access Restricted</span>
                      </span>
                    )}
                  </div>

                  <div className="crm-email-card-header-actions">
                    <button
                      type="button"
                      className="crm-email-icon-btn"
                      onClick={() => handleOpenThread(thread)}
                      title="Open conversation in Email Workspace"
                      aria-label="Open in Workspace"
                    >
                      <ExternalLink size={14} />
                    </button>
                    <button
                      type="button"
                      className="crm-email-icon-btn delete"
                      onClick={() => handleUnlink(thread.id)}
                      disabled={isUnlinking}
                      title="Remove link to this conversation"
                      aria-label="Unlink conversation"
                    >
                      <Trash2 size={14} />
                    </button>
                  </div>
                </div>

                {thread.snippet && (
                  <div className="crm-email-card-snippet">
                    {thread.snippet}
                  </div>
                )}

                <div className="crm-email-card-meta">
                  <div className="crm-email-card-meta-left">
                    <span className="crm-email-meta-item">
                      <Clock size={12} />
                      <span>{formatTimestamp(thread.last_message_at || thread.created_at)}</span>
                    </span>
                    <span className="crm-email-meta-item">
                      <Mail size={12} />
                      <span>{thread.message_count || 1} msg</span>
                    </span>
                    {thread.has_attachments && (
                      <span className="crm-email-meta-item" title="Contains attachments">
                        <Paperclip size={12} className="text-primary" />
                        <span>Attachment</span>
                      </span>
                    )}
                  </div>

                  <div className="crm-email-card-meta-right">
                    <button
                      type="button"
                      className="btn-link text-xs"
                      onClick={() => handleOpenThread(thread)}
                      style={{ background: 'none', border: 'none', color: '#2563eb', cursor: 'pointer', padding: 0 }}
                    >
                      View in Communications →
                    </button>
                  </div>
                </div>
              </div>
            );
          })}
        </div>
      )}

      {/* Link Thread Modal */}
      {showLinkModal && (
        <div className="crm-email-modal-overlay" onClick={() => setShowLinkModal(false)}>
          <div 
            className="crm-email-modal" 
            onClick={(e) => e.stopPropagation()} 
            role="dialog" 
            aria-modal="true" 
            aria-labelledby="crm-link-modal-title"
          >
            <div className="crm-email-modal-header">
              <h3 id="crm-link-modal-title" className="crm-email-modal-title">
                Link Conversation to {entityType} #{entityId}
              </h3>
              <button 
                type="button" 
                className="crm-email-icon-btn" 
                onClick={() => setShowLinkModal(false)}
                aria-label="Close"
              >
                <X size={16} />
              </button>
            </div>

            <form onSubmit={handleLinkThread}>
              <div className="crm-email-modal-body">
                <p className="text-xs text-muted">
                  Enter the conversation <strong>Thread ID</strong> from your Communications Workspace to link it to this {entityType.toLowerCase()} record.
                </p>

                {linkError && (
                  <div className="alert alert-danger text-xs py-2 px-3">
                    {linkError}
                  </div>
                )}

                <div>
                  <label className="text-xs font-semibold block mb-1">
                    Conversation Thread ID
                  </label>
                  <input
                    type="number"
                    className="comm-search-input"
                    placeholder="e.g. 50"
                    value={threadIdToLink}
                    onChange={(e) => setThreadIdToLink(e.target.value)}
                    required
                    min="1"
                    autoFocus
                    data-testid="crm-link-thread-input"
                    style={{
                      width: '100%',
                      padding: '0.5rem 0.75rem',
                      borderRadius: '0.375rem',
                      border: '1px solid #cbd5e1',
                      fontSize: '0.875rem'
                    }}
                  />
                </div>
              </div>

              <div className="crm-email-modal-footer">
                <button
                  type="button"
                  className="crm-email-timeline-btn"
                  onClick={() => setShowLinkModal(false)}
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  className="crm-email-timeline-btn primary"
                  disabled={isLinking || !threadIdToLink.trim()}
                  data-testid="crm-link-submit-btn"
                >
                  {isLinking ? 'Linking...' : 'Link Conversation'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}

CrmEmailTimeline.propTypes = {
  entityType: PropTypes.oneOf(['LEAD', 'CUSTOMER', 'RFQ']).isRequired,
  entityId: PropTypes.oneOfType([PropTypes.number, PropTypes.string]).isRequired,
  entityTitle: PropTypes.string,
  onOpenThread: PropTypes.func,
};

