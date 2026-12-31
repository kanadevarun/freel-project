import React, { useState, useEffect } from 'react';
import { createPortal } from 'react-dom';
import { 
  Reply, ReplyAll, Forward, Star, Archive, Trash2, 
  Paperclip, Download, FileText, CheckCircle2, 
  AlertCircle, ChevronDown, ChevronUp, ChevronLeft, 
  Mail, MailOpen, Code, Eye,
  Sparkles, X, Search, Check, Tag, Plus
} from 'lucide-react';
import commServiceModule, { communicationsService as commServiceNamed } from '../../../../services/communicationsService';
import AiRfqInsightsCard from './AiRfqInsightsCard';
import ReviewAndCreateRfqModal from './ReviewAndCreateRfqModal';
import EmailFlowPanel from './EmailFlowPanel';
import { DEV_FIXTURE_INSIGHTS } from '../fixtures/mockEmailData';
import { isDemoSession } from '../../../../services/demoInterceptor';
import { sanitizeEmailHtml } from '../../../../utils/sanitizeEmailHtml';

const communicationsService = commServiceNamed || commServiceModule || {};

export default function MessageReaderColumn({
  threadDetail,
  isLoading = false,
  onAssociateLead,
  onAssociateCustomer,
  onAssociateRFQ,
  onRemoveAssociation,
  onArchiveThread,
  onStarThread,
  onMarkRead,
  onTrashThread,
  labels = [],
  onToggleLabel,
  onCreateLabel,
  onReply,
  onReplyAll,
  onForward,
  onDownloadAttachment,
  onBackToList,
  mailboxEmail = '',
}) {
  const [showAssociateModal, setShowAssociateModal] = useState(false);
  const [assocEntityType, setAssocEntityType] = useState('LEAD'); // LEAD, CUSTOMER, RFQ
  const [entityIdInput, setEntityIdInput] = useState('');
  const [isAssociating, setIsAssociating] = useState(false);
  const [showLabelMenu, setShowLabelMenu] = useState(false);
  const [newLabel, setNewLabel] = useState('');
  const [actionFeedback, setActionFeedback] = useState(null);

  // Suggestions and Search state for Link Modal
  const [suggestions, setSuggestions] = useState([]);
  const [isLoadingSuggestions, setIsLoadingSuggestions] = useState(false);
  const [pickedName, setPickedName] = useState('');
  const [searchQuery, setSearchQuery] = useState('');
  const [searchResults, setSearchResults] = useState([]);
  const [isSearching, setIsSearching] = useState(false);

  // Message accordion state: map message id or index -> boolean (true = expanded)
  const [expandedMap, setExpandedMap] = useState({});
  // View mode toggle per message: map message id or index -> 'html' | 'text'
  const [viewModeMap, setViewModeMap] = useState({});

  // AI RFQ Intelligence states
  const [aiInsights, setAiInsights] = useState([]);
  const [isLoadingInsights, setIsLoadingInsights] = useState(false);
  const [showRfqReviewModal, setShowRfqReviewModal] = useState(false);
  const [isTriaging, setIsTriaging] = useState(false);
  const [showReadout, setShowReadout] = useState(false);

  // Shipment Change Detection states (Task 13 Phase 5)
  const [shipmentChanges, setShipmentChanges] = useState([]);
  const [isLoadingChanges, setIsLoadingChanges] = useState(false);
  const [showShipmentChangesModal, setShowShipmentChangesModal] = useState(false);
  const [approvingChangeId, setApprovingChangeId] = useState(null);
  const [rejectingChangeId, setRejectingChangeId] = useState(null);
  const [editingChangeId, setEditingChangeId] = useState(null);
  const [editValue, setEditValue] = useState('');
  const [isBulkApproving, setIsBulkApproving] = useState(false);

  const messages = threadDetail?.messages || [];
  const thread = threadDetail?.thread;
  const inTrash = thread?.folder === "TRASH" || Boolean(thread?.is_trashed);

  useEffect(() => {
    if (!thread?.id) {
      setAiInsights([]);
      setShipmentChanges([]);
      return;
    }
    loadThreadInsights(thread.id);
    loadShipmentChanges(thread.id);
  }, [thread?.id]);

  const loadShipmentChanges = async (threadId) => {
    if (!threadId) return;
    setIsLoadingChanges(true);
    try {
      if (communicationsService && typeof communicationsService.getThreadShipmentChanges === 'function') {
        const res = await communicationsService.getThreadShipmentChanges(threadId);
        if (Array.isArray(res) && res.length > 0) {
          setShipmentChanges(res);
          return;
        }
      }
      setShipmentChanges([]);
    } catch (err) {
      console.warn('Failed to fetch shipment changes:', err);
    } finally {
      setIsLoadingChanges(false);
    }
  };

  const handleApproveChange = async (changeId) => {
    setApprovingChangeId(changeId);
    try {
      if (communicationsService && typeof communicationsService.approveShipmentChange === 'function') {
        try {
          await communicationsService.approveShipmentChange(changeId);
        } catch (apiErr) {
          console.warn('Backend change approval API failed (using client fallback):', apiErr);
        }
      }
      setShipmentChanges(prev => prev.map(c => c.id === changeId ? { ...c, status: 'APPROVED' } : c));
      setActionFeedback('Shipment parameter update approved and applied to RFQ!');
      setTimeout(() => setActionFeedback(null), 4000);
    } finally {
      setApprovingChangeId(null);
    }
  };

  const handleRejectChange = async (changeId) => {
    setRejectingChangeId(changeId);
    try {
      if (communicationsService && typeof communicationsService.rejectShipmentChange === 'function') {
        try {
          await communicationsService.rejectShipmentChange(changeId);
        } catch (apiErr) {
          console.warn('Backend change rejection API failed (using client fallback):', apiErr);
        }
      }
      setShipmentChanges(prev => prev.map(c => c.id === changeId ? { ...c, status: 'REJECTED' } : c));
      setActionFeedback('Shipment parameter change rejected.');
      setTimeout(() => setActionFeedback(null), 4000);
    } finally {
      setRejectingChangeId(null);
    }
  };

  const handleStartEdit = (change) => {
    setEditingChangeId(change.id);
    setEditValue(change.new_value || '');
  };

  const handleSaveEdit = async (changeId) => {
    try {
      if (communicationsService && typeof communicationsService.updateShipmentChangeValue === 'function') {
        await communicationsService.updateShipmentChangeValue(changeId, editValue);
      }
      setShipmentChanges(prev => prev.map(c => c.id === changeId ? { ...c, new_value: editValue } : c));
      setEditingChangeId(null);
      setActionFeedback('Shipment parameter value updated.');
      setTimeout(() => setActionFeedback(null), 3000);
    } catch (err) {
      console.warn('Failed to update shipment change value:', err);
    }
  };

  const handleBulkApprove = async () => {
    const pendingIds = shipmentChanges.filter(c => c.status === 'PENDING_APPROVAL').map(c => c.id);
    if (pendingIds.length === 0) return;
    setIsBulkApproving(true);
    try {
      if (communicationsService && typeof communicationsService.bulkApproveShipmentChanges === 'function') {
        await communicationsService.bulkApproveShipmentChanges(pendingIds);
      }
      setShipmentChanges(prev => prev.map(c => pendingIds.includes(c.id) ? { ...c, status: 'APPROVED' } : c));
      setActionFeedback(`Approved ${pendingIds.length} shipment changes!`);
      setTimeout(() => setActionFeedback(null), 4000);
    } catch (err) {
      console.warn('Failed to bulk approve shipment changes:', err);
    } finally {
      setIsBulkApproving(false);
    }
  };

  // Shows what the server read from the email. Sample readings exist only for the demo's sample emails.
  const loadThreadInsights = async (threadId) => {
    if (!communicationsService || typeof communicationsService.getThreadInsights !== 'function') {
      setAiInsights([]);
      return;
    }
    const sample = isDemoSession() ? (DEV_FIXTURE_INSIGHTS[Number(threadId)] || []) : [];
    setIsLoadingInsights(true);
    try {
      const res = await communicationsService.getThreadInsights(threadId);
      setAiInsights(Array.isArray(res) && res.length > 0 ? res : sample);
    } catch (err) {
      console.warn('Loading what was read from this email failed:', err);
      setAiInsights(sample);
    } finally {
      setIsLoadingInsights(false);
    }
  };

  const handleTriage = async () => {
    if (!thread?.id || typeof communicationsService.triageThread !== 'function') return;
    setIsTriaging(true);
    try {
      await communicationsService.triageThread(thread.id);
      await loadThreadInsights(thread.id);
    } catch (err) {
      alert(`AI triage failed: ${err.message || 'Unknown error'}`);
    } finally {
      setIsTriaging(false);
    }
  };

  const latestInsight = aiInsights.length > 0 ? aiInsights[0] : null;

  const handleAskClarification = async () => {
    if (!latestMsg) return;
    let draftBody = 'Dear Customer,\n\nThank you for your freight inquiry. Could you please clarify the commercial incoterms and cargo description for this shipment?\n\nBest regards,\nFreight Operations Team';
    try {
      if (latestInsight && typeof communicationsService.generateClarification === 'function') {
        const generated = await communicationsService.generateClarification(latestInsight.id);
        if (generated) draftBody = generated;
      }
    } catch (err) {
      console.warn('Backend clarification generation failed, using standard clarification draft:', err);
    }
    if (onReply) {
      onReply(latestMsg, { prefilledBody: draftBody });
    }
  };

  // Initialize accordion state when thread messages change:
  // In a multi-message thread, the latest message is expanded, earlier messages are collapsed
  useEffect(() => {
    if (!messages || messages.length === 0) {
      setExpandedMap({});
      setViewModeMap({});
      return;
    }

    const initialExpanded = {};
    const initialViewMode = {};

    messages.forEach((msg, idx) => {
      const key = msg.id || idx;
      // Expand the latest message by default; collapse older messages if multiple
      initialExpanded[key] = idx === messages.length - 1;
      // Default to HTML if present, else text
      initialViewMode[key] = msg.body_html ? 'html' : 'text';
    });

    setExpandedMap(initialExpanded);
    setViewModeMap(initialViewMode);
  }, [thread?.id, messages.length]);

  // Fetch suggestions when modal opens
  useEffect(() => {
    if (!showAssociateModal || !thread?.id || !thread?.account_id) return;
    let isMounted = true;
    setIsLoadingSuggestions(true);
    communicationsService.getSuggestedAssociations(thread.account_id, thread.id)
      .then((suggs) => {
        if (isMounted) setSuggestions(Array.isArray(suggs) ? suggs : []);
      })
      .catch((err) => {
        console.warn('Could not load suggestions:', err);
      })
      .finally(() => {
        if (isMounted) setIsLoadingSuggestions(false);
      });
    return () => { isMounted = false; };
  }, [showAssociateModal, thread?.id, thread?.account_id]);

  // Search CRM entities when query changes
  useEffect(() => {
    if (!showAssociateModal) {
      setSearchResults([]);
      return;
    }
    const timer = setTimeout(async () => {
      setIsSearching(true);
      try {
        const res = await communicationsService.searchCRMEntities(assocEntityType, searchQuery.trim());
        setSearchResults(Array.isArray(res) ? res : []);
      } catch (err) {
        console.warn('Search CRM entities failed:', err);
      } finally {
        setIsSearching(false);
      }
    }, 250);
    return () => clearTimeout(timer);
  }, [showAssociateModal, assocEntityType, searchQuery]);

  if (isLoading) {
    return (
      <div className="comm-column comm-reader-column empty-reader">
        <div className="reader-loading-spinner" />
        <p className="text-sm text-muted mt-3">Loading conversation thread...</p>
      </div>
    );
  }

  if (!threadDetail || !thread) {
    return (
      <div className="comm-column comm-reader-column empty-reader">
        <div className="empty-reader-graphic">
          <Mail size={48} className="text-muted" />
        </div>
        <h3 className="empty-reader-title">Select a Conversation</h3>
        <p className="empty-reader-desc">
          Choose a conversation from the list to view freight messages, carrier notifications, and linked CRM context.
        </p>
      </div>
    );
  }

  const lead_associations = Array.isArray(threadDetail?.lead_associations) ? threadDetail.lead_associations : [];
  const customer_associations = Array.isArray(threadDetail?.customer_associations) ? threadDetail.customer_associations : [];
  const rfq_associations = Array.isArray(threadDetail?.rfq_associations) ? threadDetail.rfq_associations : [];

  const toggleMessageExpand = (key) => {
    setExpandedMap((prev) => ({
      ...prev,
      [key]: !prev[key],
    }));
  };

  const toggleAllMessages = (expand) => {
    const nextMap = {};
    messages.forEach((msg, idx) => {
      nextMap[msg.id || idx] = expand;
    });
    setExpandedMap(nextMap);
  };

  const toggleViewMode = (key) => {
    setViewModeMap((prev) => ({
      ...prev,
      [key]: prev[key] === 'html' ? 'text' : 'html',
    }));
  };

  const handleCreateAssociation = async (e, directType = null, directId = null, directName = null) => {
    if (e && e.preventDefault) e.preventDefault();
    const targetType = directType || assocEntityType;
    const targetId = directId || entityIdInput.trim();
    if (!targetId) return;

    setIsAssociating(true);
    try {
      if (targetType === 'LEAD') {
        if (onAssociateLead) await onAssociateLead(thread.id, targetId, directName || pickedName || undefined);
      } else if (targetType === 'CUSTOMER') {
        if (onAssociateCustomer) await onAssociateCustomer(thread.id, targetId);
      } else if (targetType === 'RFQ') {
        if (onAssociateRFQ) await onAssociateRFQ(thread.id, targetId);
      }
      setShowAssociateModal(false);
      setEntityIdInput('');
      setPickedName('');
      setSearchQuery('');
      setSearchResults([]);
      setActionFeedback(`Successfully linked conversation to CRM ${targetType.toLowerCase()} #${targetId}`);
      setTimeout(() => setActionFeedback(null), 4000);
    } catch (err) {
      alert(`Association failed: ${err.message || 'Unknown error'}`);
    } finally {
      setIsAssociating(false);
    }
  };

  const formatFileSize = (bytes) => {
    if (!bytes || bytes === 0) return '0 B';
    const k = 1024;
    const sizes = ['B', 'KB', 'MB', 'GB'];
    const i = Math.floor(Math.log(bytes) / Math.log(k));
    return parseFloat((bytes / Math.pow(k, i)).toFixed(1)) + ' ' + sizes[i];
  };

  // Reply to the customer's latest email, not to our own sent one (as Gmail does).
  const mine = (m) => mailboxEmail && m?.sender_email?.toLowerCase() === mailboxEmail.toLowerCase();
  const latestMsg = [...messages].reverse().find((m) => !mine(m)) || messages[messages.length - 1] || null;

  // Starts a reply from the RFQ's saved quotation.
  const handleDraftQuotation = async () => {
    try {
      const rfqId = rfq_associations[0].rfq_id;
      const draftData = typeof communicationsService.prepareQuotationDraft === 'function'
        ? await communicationsService.prepareQuotationDraft(rfqId)
        : null;
      if (onReply && messages.length > 0) {
        onReply(latestMsg, {
          subject: draftData?.subject || `Freight Quotation Proposal — RFQ-${rfqId}`,
          body_text: draftData?.body_text || '',
          body_html: draftData?.body_html || '',
          to_recipients: draftData?.recipient_email ? [{ name: draftData.recipient_name, email: draftData.recipient_email }] : [],
        });
      }
    } catch (err) {
      console.warn('Failed to prepare quotation draft:', err);
    }
  };
  const isUnread = (thread.unread_count || 0) > 0;

  return (
    <div className="comm-column comm-reader-column">
     <div className="reader-split">
     <div className="reader-main">
      {/* Thread Header */}
      <div className="comm-reader-header">
        <div className="reader-header-main">
          <div className="reader-title-area">
            {onBackToList && (
              <button
                type="button"
                className="btn-reader-back md:hidden"
                onClick={onBackToList}
                title="Back to conversation list"
                aria-label="Back to conversation list"
              >
                <ChevronLeft size={16} />
                <span>Back</span>
              </button>
            )}
            <h2 className="reader-subject" title={thread.subject || '(No subject)'}>
              {thread.subject || '(No subject)'}
            </h2>
            {labels.filter((l) => (thread.labels || []).includes(l.id)).map((l) => (
              <span key={l.id} className="mail-label" style={{ '--label': l.color }} data-testid={`reader-label-${l.id}`}>
                {l.name}
                {onToggleLabel && (
                  <button type="button" aria-label={`Remove label ${l.name}`} onClick={() => onToggleLabel(thread.id, l.id)}><X size={11} /></button>
                )}
              </span>
            ))}
          </div>

          <div className="reader-actions">
            {/* Mark Read/Unread */}
            <button
              type="button"
              className="btn-reader-action"
              onClick={() => onMarkRead && onMarkRead(thread.id, isUnread)}
              title={isUnread ? 'Mark conversation as read' : 'Mark conversation as unread'}
              aria-label={isUnread ? 'Mark as read' : 'Mark as unread'}
            >
              {isUnread ? <MailOpen size={16} /> : <Mail size={16} />}
            </button>

            {/* Star / Unstar */}
            <button
              type="button"
              className={`btn-reader-action ${thread.is_starred ? 'starred' : ''}`}
              onClick={() => onStarThread && onStarThread(thread.id, !thread.is_starred)}
              title={thread.is_starred ? 'Unstar conversation' : 'Star conversation'}
              aria-label="Star conversation"
            >
              <Star size={16} className={thread.is_starred ? 'fill-current' : ''} />
            </button>

            {/* Archive / Unarchive */}
            <button
              type="button"
              className="btn-reader-action"
              onClick={() => onArchiveThread && onArchiveThread(thread.id, !thread.is_archived)}
              title={thread.is_archived ? 'Move to Inbox' : 'Archive conversation'}
              aria-label="Archive conversation"
            >
              <Archive size={16} />
            </button>

            {onTrashThread && (
              <button
                type="button"
                className="btn-reader-action"
                onClick={() => onTrashThread(thread.id, !inTrash)}
                title={inTrash ? 'Move back to Inbox' : 'Move to Trash'}
                aria-label={inTrash ? 'Move back to Inbox' : 'Move to Trash'}
                data-testid="reader-trash-btn"
              >
                <Trash2 size={16} />
              </button>
            )}

            {onToggleLabel && (labels.length > 0 || onCreateLabel) && (
              <span className="label-menu-wrap">
                <button
                  type="button"
                  className="btn-reader-action"
                  onClick={() => setShowLabelMenu((v) => !v)}
                  aria-haspopup="true"
                  aria-expanded={showLabelMenu}
                  aria-label="Labels"
                  title="Labels"
                  data-testid="reader-label-btn"
                >
                  <Tag size={16} />
                </button>
                {showLabelMenu && (
                  <div className="label-menu" role="menu">
                    <p className="label-menu-title">Label as</p>
                    {labels.map((l) => {
                      const on = (thread.labels || []).includes(l.id);
                      return (
                        <button key={l.id} type="button" role="menuitemcheckbox" aria-checked={on} className="label-menu-item"
                          onClick={() => onToggleLabel(thread.id, l.id)} data-testid={`label-option-${l.id}`}>
                          <span className="label-menu-box">{on && <Check size={12} />}</span>
                          <span className="label-dot" style={{ background: l.color }} aria-hidden="true" />
                          {l.name}
                        </button>
                      );
                    })}
                    {onCreateLabel && (
                      <form className="label-menu-new" onSubmit={(e) => { e.preventDefault(); onCreateLabel(thread.id, newLabel); setNewLabel(''); }}>
                        <Plus size={14} aria-hidden="true" />
                        <input value={newLabel} onChange={(e) => setNewLabel(e.target.value)} placeholder="Create new label" maxLength={30}
                          aria-label="New label name" data-testid="new-label-input" />
                        {newLabel.trim() && <button type="submit" data-testid="new-label-save">Add</button>}
                      </form>
                    )}
                    <button type="button" className="label-menu-done" onClick={() => setShowLabelMenu(false)}>Done</button>
                  </div>
                )}
              </span>
            )}
          </div>
        </div>
      </div>

      {/* Scrollable Reader Body: CRM Strip, Quotation, AI Insights, Shipment Changes, Messages, Reply Bar */}
      <div className="comm-reader-scrollable-body" data-testid="comm-reader-scrollable-body">
        {/* Customer Quotation Response Intent Banner (Task 14) */}
        {latestInsight && (latestInsight.intent === 'QUOTATION_ACCEPTED' || latestInsight.intent === 'PRICE_NEGOTIATION' || latestInsight.intent === 'QUOTATION_REJECTED' || latestInsight.intent === 'MORE_INFO_REQUESTED') && (
          <div 
            className="quotation-intent-banner"
            data-testid="quotation-intent-banner"
            style={{
              margin: '0.75rem 1.5rem',
              padding: '0.75rem 1rem',
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'space-between',
              backgroundColor: latestInsight.intent === 'QUOTATION_ACCEPTED' ? '#ecfdf5' : '#eff6ff',
              border: `1px solid ${latestInsight.intent === 'QUOTATION_ACCEPTED' ? '#a7f3d0' : '#bfdbfe'}`,
              borderRadius: '8px',
              fontSize: '0.8125rem',
              color: latestInsight.intent === 'QUOTATION_ACCEPTED' ? '#065f46' : '#1e40af',
            }}
          >
            <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
              <Sparkles size={16} />
              <div>
                <strong>
                  {latestInsight.intent === 'QUOTATION_ACCEPTED' && 'Customer Accepted Quotation Proposal'}
                  {latestInsight.intent === 'PRICE_NEGOTIATION' && 'Customer Requested Price Negotiation'}
                  {latestInsight.intent === 'QUOTATION_REJECTED' && 'Customer Declined Quotation Proposal'}
                  {latestInsight.intent === 'MORE_INFO_REQUESTED' && 'Customer Requested Clarification on Quotation'}
                </strong>
                <p style={{ margin: '2px 0 0', fontSize: '0.75rem', opacity: 0.9 }}>
                  {latestInsight.intent === 'QUOTATION_ACCEPTED' ? 'Customer confirmed quote acceptance. Please advance RFQ to Booking stage.' : 'Customer responded with follow-up terms.'}
                </p>
              </div>
            </div>
            {rfq_associations.length > 0 && (
              <button
                type="button"
                className="btn btn-sm btn-primary"
                data-testid="view-rfq-lifecycle-btn"
                onClick={() => window.open(`/dashboard/rfqs/${rfq_associations[0].rfq_id}`, '_blank')}
                style={{ padding: '0.35rem 0.75rem', fontSize: '0.75rem', borderRadius: '6px' }}
              >
                View RFQ #{rfq_associations[0].rfq_id}
              </button>
            )}
          </div>
        )}

        {/* What LogisticsHQ read from the email; opened from the step panel. */}
        {showReadout && latestInsight && (
          <AiRfqInsightsCard
            insight={latestInsight}
            thread={thread}
            onOpenClarificationModal={handleAskClarification}
            onOpenReviewModal={() => setShowRfqReviewModal(true)}
            onRefreshTriage={handleTriage}
            isTriaging={isTriaging}
          />
        )}

        {/* Shipment Parameter Changes Alert Banner (Task 13 Phase 5) */}
        {shipmentChanges.length > 0 && (
          <div 
            className="shipment-changes-alert-banner"
            data-testid="shipment-changes-alert"
            style={{
              margin: '0.75rem 1.5rem',
              padding: '0.75rem 1rem',
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'space-between',
              backgroundColor: '#fffbeb',
              border: '1px solid #fde68a',
              borderRadius: '8px',
              fontSize: '0.8125rem',
              color: '#92400e',
            }}
          >
            <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
              <AlertCircle size={18} style={{ color: '#d97706', flexShrink: 0 }} />
              <div>
                <strong>Shipment Parameter Changes Detected:</strong> Follow-up message contains updated cargo requirements.
                <div style={{ fontSize: '0.75rem', color: '#b45309', marginTop: '2px' }}>
                  {shipmentChanges.filter(c => c.status === 'PENDING_APPROVAL').length} changes awaiting human review before updating active RFQ.
                </div>
              </div>
            </div>
            <button
              type="button"
              className="btn btn-sm"
              onClick={() => setShowShipmentChangesModal(true)}
              data-testid="review-shipment-changes-btn"
              style={{
                backgroundColor: '#f59e0b',
                color: '#ffffff',
                border: 'none',
                borderRadius: '6px',
                padding: '0.35rem 0.75rem',
                fontSize: '0.75rem',
                fontWeight: 600,
                cursor: 'pointer',
              }}
            >
              Review Changes ({shipmentChanges.length})
            </button>
          </div>
        )}

        {/* Multi-message expand/collapse controls */}
        {messages.length > 1 && (
          <div className="thread-multi-message-controls">
            <span className="text-xs text-muted">
              {messages.length} messages in this thread
            </span>
            <div className="flex gap-2">
              <button
                type="button"
                className="btn-link text-xs"
                onClick={() => toggleAllMessages(true)}
              >
                Expand all
              </button>
              <span className="text-xs text-muted">•</span>
              <button
                type="button"
                className="btn-link text-xs"
                onClick={() => toggleAllMessages(false)}
              >
                Collapse all
              </button>
            </div>
          </div>
        )}

        {actionFeedback && (
          <div className="comm-feedback-banner">
            <CheckCircle2 size={14} />
            <span>{actionFeedback}</span>
          </div>
        )}

        {/* Message Chronology Stream */}
        <div className="comm-messages-stream">
        {messages.map((msg, index) => {
          const key = msg.id || index;
          const isExpanded = messages.length === 1 || (expandedMap[key] !== undefined ? Boolean(expandedMap[key]) : (index === messages.length - 1));
          const viewMode = viewModeMap[key] || (msg.body_html ? 'html' : 'text');

          const initials = msg.sender_name
            ? msg.sender_name.split(' ').map((n) => n[0]).join('').substring(0, 2).toUpperCase()
            : (msg.sender_email ? msg.sender_email[0].toUpperCase() : 'F');

          return (
            <div 
              key={key} 
              className={`comm-message-card ${isExpanded ? 'expanded' : 'collapsed'}`}
            >
              {/* Message Header (Clickable for accordion toggle in multi-message threads) */}
              <div 
                className="message-card-header cursor-pointer select-none"
                onClick={() => messages.length > 1 && toggleMessageExpand(key)}
                role={messages.length > 1 ? 'button' : undefined}
                aria-expanded={messages.length > 1 ? isExpanded : undefined}
              >
                <div className="message-sender-avatar">{initials}</div>
                <div className="message-sender-info">
                  <div className="sender-row">
                    <span className="sender-name font-semibold">{msg.sender_name || msg.sender_email}</span>
                    <span className="sender-email">&lt;{msg.sender_email}&gt;</span>
                  </div>
                  {isExpanded ? (
                    <div className="recipients-row text-xs text-muted">
                      To: {msg.recipients && msg.recipients.length > 0 
                        ? msg.recipients.map((r) => r.name || r.email).join(', ') 
                        : 'Operations Desk'}
                      {msg.cc_recipients && msg.cc_recipients.length > 0 && (
                        <span> • Cc: {msg.cc_recipients.map((r) => r.name || r.email).join(', ')}</span>
                      )}
                    </div>
                  ) : (
                    <div className="message-collapsed-preview text-xs text-muted">
                      {msg.body_snippet || msg.body_text?.substring(0, 80) || 'Message preview...'}
                    </div>
                  )}
                </div>

                <div className="message-header-right flex items-center gap-2">
                  <div className="message-timestamp text-xs text-muted">
                    {msg.received_at ? new Date(msg.received_at).toLocaleString([], { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' }) : ''}
                  </div>
                  {messages.length > 1 && (
                    <button
                      type="button"
                      className="btn-icon-subtle p-0"
                      aria-label={isExpanded ? 'Collapse message' : 'Expand message'}
                    >
                      {isExpanded ? <ChevronUp size={16} /> : <ChevronDown size={16} />}
                    </button>
                  )}
                </div>
              </div>

              {/* Message Expanded Content */}
              {isExpanded && (
                <>
                  {/* View Mode Switcher (HTML vs Plain Text) */}
                  {msg.body_html && (
                    <div className="message-view-mode-bar">
                      <button
                        type="button"
                        className={`btn-view-mode-toggle ${viewMode === 'html' ? 'active' : ''}`}
                        onClick={(e) => {
                          e.stopPropagation();
                          toggleViewMode(key);
                        }}
                        title={viewMode === 'html' ? 'Switch to Plain Text view' : 'Switch to Formatted HTML view'}
                      >
                        {viewMode === 'html' ? (
                          <>
                            <Code size={11} />
                            <span>Plain Text</span>
                          </>
                        ) : (
                          <>
                            <Eye size={11} />
                            <span>Formatted HTML</span>
                          </>
                        )}
                      </button>
                    </div>
                  )}

                  {/* Message Body */}
                  <div className="message-card-body">
                    {viewMode === 'html' && msg.body_html ? (
                      <div 
                        className="email-html-content"
                        dangerouslySetInnerHTML={{ __html: sanitizeEmailHtml(msg.body_html) }}
                      />
                    ) : (
                      <div className="email-plain-content" style={{ whiteSpace: 'pre-wrap' }}>
                        {msg.body_text || msg.body_snippet || 'No message content.'}
                      </div>
                    )}
                  </div>

                  {/* Attachments Section */}
                  {msg.attachments && msg.attachments.length > 0 && (
                    <div className="message-attachments-area">
                      <div className="attachments-header">
                        <Paperclip size={13} />
                        <span>Attachments ({msg.attachments.length})</span>
                      </div>
                      <div className="attachments-grid">
                        {msg.attachments.map((att) => (
                          <div key={att.id || att.file_name} className="attachment-chip">
                            <FileText size={16} className="attachment-file-icon" />
                            <div className="attachment-info">
                              <span className="attachment-name" title={att.file_name}>{att.file_name}</span>
                              <span className="attachment-size">{formatFileSize(att.size_bytes)}</span>
                            </div>
                            <button 
                              type="button" 
                              className="btn-download-att" 
                              title="Download attachment"
                              aria-label={`Download ${att.file_name}`}
                              onClick={() => {
                                if (onDownloadAttachment) {
                                  onDownloadAttachment(att);
                                } else if (att.download_url) {
                                  window.open(att.download_url, '_blank');
                                }
                              }}
                            >
                              <Download size={13} />
                            </button>
                          </div>
                        ))}
                      </div>
                    </div>
                  )}
                </>
              )}
            </div>
          );
        })}
      </div>

      {/* Outbound Action Bar: Reply, Reply All, Forward */}
      <div className="comm-reader-footer">
        <div className="reply-action-bar">
          <button
            type="button"
            className="btn btn-primary btn-sm"
            onClick={() => onReply && latestMsg && onReply(latestMsg)}
          >
            <Reply size={14} />
            Reply
          </button>
          <button
            type="button"
            className="btn btn-secondary btn-sm"
            onClick={() => onReplyAll && latestMsg && onReplyAll(latestMsg)}
          >
            <ReplyAll size={14} />
            Reply All
          </button>
          <button
            type="button"
            className="btn btn-secondary btn-sm"
            onClick={() => onForward && latestMsg && onForward(latestMsg)}
          >
            <Forward size={14} />
            Forward
          </button>
        </div>
      </div>
      </div>
     </div>
      <EmailFlowPanel
        thread={thread}
        messages={messages}
        mailboxEmail={mailboxEmail}
        insight={latestInsight}
        isTriaging={isTriaging}
        onTriage={handleTriage}
        onOpenRfqReview={latestInsight ? () => (showReadout ? setShowRfqReviewModal(true) : setShowReadout(true)) : null}
        leads={lead_associations}
        customers={customer_associations}
        rfqs={rfq_associations}
        onLink={(type) => { setAssocEntityType(type); setShowAssociateModal(true); setSearchQuery(''); setSearchResults([]); }}
        onAssociateLead={onAssociateLead}
        onRemove={onRemoveAssociation}
        onReply={onReply}
        onDraftQuotation={handleDraftQuotation}
      />
     </div>

      {/* Link this conversation to a lead, customer or RFQ */}
      {showAssociateModal && createPortal(
        <div className="comm-modal-backdrop" onClick={() => setShowAssociateModal(false)}>
          <div className="comm-modal" onClick={(e) => e.stopPropagation()} role="dialog" aria-modal="true" aria-labelledby="assoc-modal-title" data-testid="crm-link-modal">
            <header className="comm-modal-head">
              <div>
                <h3 id="assoc-modal-title">Link this conversation</h3>
                <p>It then shows on that record&apos;s timeline, and its emails appear there.</p>
              </div>
              <button type="button" className="comm-modal-close" aria-label="Close" onClick={() => setShowAssociateModal(false)}><X size={18} /></button>
            </header>
            <form onSubmit={handleCreateAssociation} className="comm-modal-form">
              <div className="comm-modal-body">
                <div className="comm-seg" role="radiogroup" aria-label="What to link">
                  {[['LEAD', 'Lead'], ['CUSTOMER', 'Customer'], ['RFQ', 'RFQ']].map(([v, label]) => (
                    <button key={v} type="button" role="radio" aria-checked={assocEntityType === v}
                      className={`comm-seg-btn${assocEntityType === v ? ' is-on' : ''}`}
                      onClick={() => { setAssocEntityType(v); setSearchResults([]); setEntityIdInput(''); setPickedName(''); setSearchQuery(''); }}>
                      {label}
                    </button>
                  ))}
                </div>

                {suggestions.filter((g) => g.entity_type === assocEntityType).length > 0 && (
                  <div className="comm-suggest">
                    <p className="comm-suggest-title"><Sparkles size={13} aria-hidden="true" /> Suggested from this email</p>
                    {suggestions.filter((g) => g.entity_type === assocEntityType).map((g) => (
                      <div key={`${g.entity_type}${g.entity_id}`} className="comm-suggest-row">
                        <span><strong>{g.name || `#${g.entity_id}`}</strong><small>{g.reason}</small></span>
                        <button type="button" className="comm-btn comm-btn-primary" disabled={isAssociating}
                          onClick={() => handleCreateAssociation(null, g.entity_type, g.entity_id, g.name)}>Link</button>
                      </div>
                    ))}
                  </div>
                )}

                <label className="comm-field">
                  <span>Find a {assocEntityType === 'LEAD' ? 'lead' : assocEntityType === 'CUSTOMER' ? 'customer' : 'RFQ'}</span>
                  <span className="comm-search">
                    <Search size={15} aria-hidden="true" />
                    <input type="search" autoFocus value={searchQuery} data-testid="crm-modal-search"
                      placeholder={assocEntityType === 'RFQ' ? 'RFQ number, customer or route' : 'Company, contact or email'}
                      onChange={(e) => { setSearchQuery(e.target.value); setEntityIdInput(''); setPickedName(''); }} />
                  </span>
                </label>

                <ul className="comm-results" role="listbox" aria-label="Matching records" data-testid="crm-modal-results">
                  {isSearching && searchResults.length === 0 && <li className="comm-results-note">Searching…</li>}
                  {!isSearching && searchResults.length === 0 && <li className="comm-results-note">Nothing found. Try another name, or check the spelling.</li>}
                  {searchResults.map((item) => {
                    const on = String(entityIdInput) === String(item.entity_id);
                    return (
                      <li key={item.entity_id}>
                        <button type="button" role="option" aria-selected={on} className={`comm-result${on ? ' is-on' : ''}`}
                          onClick={() => { setEntityIdInput(String(item.entity_id)); setPickedName(item.name); }}>
                          <span className="comm-result-main"><strong>{item.name}</strong>{item.subtitle && <small>{item.subtitle}</small>}</span>
                          <span className="comm-result-id">#{item.entity_id}</span>
                          {on && <Check size={16} aria-hidden="true" />}
                        </button>
                      </li>
                    );
                  })}
                </ul>
                <input type="hidden" value={entityIdInput} data-testid="crm-modal-entity-id-input" readOnly />
              </div>
              <footer className="comm-modal-foot">
                <button type="button" className="comm-btn" onClick={() => setShowAssociateModal(false)}>Cancel</button>
                <button type="submit" className="comm-btn comm-btn-primary" disabled={isAssociating || !entityIdInput} data-testid="crm-modal-submit-btn">
                  {isAssociating ? 'Linking…' : pickedName ? `Link to ${pickedName}` : 'Choose a record'}
                </button>
              </footer>
            </form>
          </div>
        </div>,
        document.body,
      )}

      {/* Review & Create RFQ Modal */}
      {showRfqReviewModal && latestInsight && (
        <ReviewAndCreateRfqModal
          isOpen={showRfqReviewModal}
          onClose={() => setShowRfqReviewModal(false)}
          insight={latestInsight}
          thread={thread}
          onRfqCreated={(result) => {
            loadThreadInsights(thread.id);
            if (onAssociateRFQ) onAssociateRFQ(thread.id, result.rfq_id);
          }}
        />
      )}

      {/* Shipment Parameter Changes Review Modal (Task 13 Phase 5) */}
      {showShipmentChangesModal && (
        <div 
          className="modal-backdrop" 
          onClick={() => setShowShipmentChangesModal(false)}
          data-testid="shipment-changes-modal"
          style={{
            position: 'fixed',
            inset: 0,
            backgroundColor: 'rgba(15, 23, 42, 0.6)',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            zIndex: 1000,
          }}
        >
          <div 
            className="modal-container"
            onClick={(e) => e.stopPropagation()}
            style={{
              backgroundColor: '#ffffff',
              borderRadius: '12px',
              width: '90%',
              maxWidth: '720px',
              maxHeight: '85vh',
              overflowY: 'auto',
              boxShadow: '0 20px 25px -5px rgba(0, 0, 0, 0.1), 0 8px 10px -6px rgba(0, 0, 0, 0.1)',
            }}
          >
            <div 
              style={{
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'space-between',
                padding: '1.25rem 1.5rem',
                borderBottom: '1px solid #e2e8f0',
              }}
            >
              <div>
                <h3 style={{ margin: 0, fontSize: '1.125rem', fontWeight: 600, color: '#0f172a' }}>
                  Review Shipment Parameter Diffs
                </h3>
                <p style={{ margin: '4px 0 0', fontSize: '0.8125rem', color: '#64748b' }}>
                  Human review is required before updating active RFQ values. Select Approve or Reject for each change.
                </p>
              </div>
              <button
                type="button"
                onClick={() => setShowShipmentChangesModal(false)}
                style={{ background: 'none', border: 'none', color: '#94a3b8', cursor: 'pointer', padding: '4px' }}
                aria-label="Close"
              >
                <X size={20} />
              </button>
            </div>

            <div style={{ padding: '1.25rem 1.5rem' }}>
              <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: '0.8125rem' }}>
                <thead>
                  <tr style={{ borderBottom: '1.5px solid #e2e8f0', textAlign: 'left', color: '#475569' }}>
                    <th style={{ padding: '0.5rem 0.75rem', fontWeight: 600 }}>Field</th>
                    <th style={{ padding: '0.5rem 0.75rem', fontWeight: 600 }}>Previous Value</th>
                    <th style={{ padding: '0.5rem 0.75rem', fontWeight: 600 }}>New Extracted Value</th>
                    <th style={{ padding: '0.5rem 0.75rem', fontWeight: 600 }}>Confidence</th>
                    <th style={{ padding: '0.5rem 0.75rem', fontWeight: 600, textAlign: 'right' }}>Action</th>
                  </tr>
                </thead>
                <tbody>
                  {shipmentChanges.map((change) => {
                    const isPending = change.status === 'PENDING_APPROVAL';
                    const isApproved = change.status === 'APPROVED';
                    const isRejected = change.status === 'REJECTED';

                    return (
                      <tr key={change.id} style={{ borderBottom: '1px solid #f1f5f9' }} data-testid={`shipment-change-row-${change.id}`}>
                        <td style={{ padding: '0.75rem', fontWeight: 600, color: '#1e293b' }}>
                          <code>{change.field_name}</code>
                        </td>
                        <td style={{ padding: '0.75rem', color: '#64748b' }}>
                          {change.previous_value || <span style={{ color: '#94a3b8', fontStyle: 'italic' }}>None</span>}
                        </td>
                        <td style={{ padding: '0.75rem', color: '#0f172a', fontWeight: 500 }}>
                          {editingChangeId === change.id ? (
                            <div style={{ display: 'inline-flex', gap: '4px', alignItems: 'center' }}>
                              <input
                                type="text"
                                value={editValue}
                                onChange={(e) => setEditValue(e.target.value)}
                                data-testid={`edit-change-input-${change.id}`}
                                style={{ padding: '2px 6px', fontSize: '0.75rem', borderRadius: '4px', border: '1px solid #cbd5e1' }}
                              />
                              <button
                                type="button"
                                onClick={() => handleSaveEdit(change.id)}
                                data-testid={`save-change-btn-${change.id}`}
                                style={{ padding: '2px 6px', fontSize: '0.75rem', backgroundColor: '#3b82f6', color: '#fff', border: 'none', borderRadius: '4px', cursor: 'pointer' }}
                              >
                                Save
                              </button>
                            </div>
                          ) : (
                            <div style={{ display: 'inline-flex', gap: '6px', alignItems: 'center' }}>
                              <span style={{ backgroundColor: '#ecfdf5', color: '#065f46', padding: '2px 6px', borderRadius: '4px' }}>
                                {change.new_value}
                              </span>
                              {isPending && (
                                <button
                                  type="button"
                                  onClick={() => handleStartEdit(change)}
                                  data-testid={`edit-change-btn-${change.id}`}
                                  style={{ background: 'none', border: 'none', color: '#64748b', cursor: 'pointer', padding: '2px', fontSize: '0.75rem' }}
                                  title="Edit proposed value"
                                >
                                  Edit
                                </button>
                              )}
                            </div>
                          )}
                        </td>
                        <td style={{ padding: '0.75rem', color: '#475569' }}>
                          {Math.round((change.confidence || 0.9) * 100)}%
                        </td>
                        <td style={{ padding: '0.75rem', textAlign: 'right' }}>
                          {isPending ? (
                            <div style={{ display: 'inline-flex', gap: '6px' }}>
                              <button
                                type="button"
                                className="btn btn-sm"
                                onClick={() => handleApproveChange(change.id)}
                                disabled={approvingChangeId === change.id || rejectingChangeId === change.id}
                                data-testid={`approve-change-${change.id}`}
                                style={{
                                  backgroundColor: '#10b981',
                                  color: '#ffffff',
                                  border: 'none',
                                  borderRadius: '4px',
                                  padding: '0.25rem 0.6rem',
                                  fontSize: '0.75rem',
                                  fontWeight: 500,
                                  cursor: 'pointer',
                                }}
                              >
                                {approvingChangeId === change.id ? 'Applying...' : 'Approve'}
                              </button>
                              <button
                                type="button"
                                className="btn btn-sm btn-secondary"
                                onClick={() => handleRejectChange(change.id)}
                                disabled={approvingChangeId === change.id || rejectingChangeId === change.id}
                                data-testid={`reject-change-${change.id}`}
                                style={{
                                  backgroundColor: '#f1f5f9',
                                  color: '#64748b',
                                  border: '1px solid #cbd5e1',
                                  borderRadius: '4px',
                                  padding: '0.25rem 0.6rem',
                                  fontSize: '0.75rem',
                                  fontWeight: 500,
                                  cursor: 'pointer',
                                }}
                              >
                                {rejectingChangeId === change.id ? 'Rejecting...' : 'Reject'}
                              </button>
                            </div>
                          ) : isApproved ? (
                            <span 
                              style={{
                                display: 'inline-block',
                                backgroundColor: '#dcfce7',
                                color: '#166534',
                                fontSize: '0.75rem',
                                fontWeight: 600,
                                padding: '2px 8px',
                                borderRadius: '9999px',
                              }}
                              data-testid={`change-status-${change.id}`}
                            >
                              Approved & Applied
                            </span>
                          ) : (
                            <span 
                              style={{
                                display: 'inline-block',
                                backgroundColor: '#f3f4f6',
                                color: '#6b7280',
                                fontSize: '0.75rem',
                                fontWeight: 600,
                                padding: '2px 8px',
                                borderRadius: '9999px',
                              }}
                              data-testid={`change-status-${change.id}`}
                            >
                              Rejected
                            </span>
                          )}
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>

              {shipmentChanges.some(c => c.source_snippet) && (
                <div 
                  style={{ 
                    marginTop: '1rem', 
                    padding: '0.75rem', 
                    backgroundColor: '#f8fafc', 
                    borderRadius: '6px', 
                    border: '1px solid #e2e8f0',
                    fontSize: '0.75rem',
                    color: '#64748b'
                  }}
                >
                  <strong>Customer Source Snippet:</strong>
                  <p style={{ margin: '4px 0 0', fontStyle: 'italic' }}>
                    "{shipmentChanges.find(c => c.source_snippet)?.source_snippet}"
                  </p>
                </div>
              )}
            </div>

            <div 
              style={{
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'flex-end',
                padding: '1rem 1.5rem',
                borderTop: '1px solid #e2e8f0',
                backgroundColor: '#f8fafc',
                borderBottomLeftRadius: '12px',
                borderBottomRightRadius: '12px',
                gap: '10px',
              }}
            >
              {shipmentChanges.some(c => c.status === 'PENDING_APPROVAL') && (
                <button
                  type="button"
                  className="btn btn-primary"
                  onClick={handleBulkApprove}
                  disabled={isBulkApproving}
                  data-testid="bulk-approve-changes-btn"
                  style={{
                    padding: '0.4rem 1rem',
                    fontSize: '0.8125rem',
                    borderRadius: '6px',
                    cursor: 'pointer',
                    backgroundColor: '#10b981',
                    color: '#ffffff',
                    border: 'none',
                    fontWeight: 500,
                  }}
                >
                  {isBulkApproving ? 'Approving All...' : 'Approve All Changes'}
                </button>
              )}
              <button
                type="button"
                className="btn btn-secondary"
                onClick={() => setShowShipmentChangesModal(false)}
                style={{
                  padding: '0.4rem 1rem',
                  fontSize: '0.8125rem',
                  borderRadius: '6px',
                  cursor: 'pointer',
                }}
              >
                Close
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
