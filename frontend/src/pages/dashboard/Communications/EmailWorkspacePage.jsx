import React, { useState, useEffect, useCallback, useRef } from 'react';
import toast from 'react-hot-toast';
import { buildLogisticsDocumentPdfBlob } from '../Documents/utils/logisticsDocumentPdfGenerator';
import { useSearchParams } from 'react-router-dom';
import { Mail, RefreshCw, AlertCircle, Info, CheckCircle2 } from 'lucide-react';
import { communicationsService } from '../../../services/communicationsService';
import FolderNavColumn from './components/FolderNavColumn';
import ConversationListColumn from './components/ConversationListColumn';
import MessageReaderColumn from './components/MessageReaderColumn';
import EmailComposerModal from './EmailComposerModal';
import {
  DEV_FIXTURE_ACCOUNT,
  DEV_FIXTURE_THREAD_DETAILS_MAP,
} from './fixtures/mockEmailData';
import { isDemoSession } from '../../../services/demoInterceptor';
import { demoLabels, createDemoLabel, demoFolders, demoThreads, demoThread, updateDemoThread } from './fixtures/demoMailbox';
import './EmailWorkspacePage.css';

// Text, subject and recipients a step (quote reply, quotation draft) asks the reply to start with.
function replyDraft(o = {}) {
  const body = o.prefilledBody || o.body_text || (o.body_html || '').replace(/<[^>]+>/g, '');
  if (!body && !o.subject) return null;
  return { subject: o.subject || undefined, body_text: body, to_recipients: o.to_recipients?.length ? o.to_recipients : undefined };
}

function timeAgo(iso) {
  const min = Math.max(0, Math.round((Date.now() - new Date(iso)) / 60000));
  if (min < 1) return 'just now';
  if (min < 60) return `${min} min ago`;
  const h = Math.round(min / 60);
  return h < 24 ? `${h} h ago` : new Date(iso).toLocaleDateString([], { day: 'numeric', month: 'short' });
}

export default function EmailWorkspacePage() {
  const [searchParams, setSearchParams] = useSearchParams();
  const urlThreadId = searchParams.get('threadId');

  const [accounts, setAccounts] = useState([]);
  const [activeAccount, setActiveAccount] = useState(null);
  const [folders, setFolders] = useState([]);
  const [labels, setLabels] = useState(demoLabels);
  const [activeFolder, setActiveFolder] = useState(null);
  const [threads, setThreads] = useState([]);
  const [selectedThread, setSelectedThread] = useState(null);
  const [threadDetail, setThreadDetail] = useState(null);

  const [isLoadingAccounts, setIsLoadingAccounts] = useState(true);
  const [isLoadingThreads, setIsLoadingThreads] = useState(false);
  const [isLoadingDetail, setIsLoadingDetail] = useState(false);
  const [isUsingDevFixtures, setIsUsingDevFixtures] = useState(false);
  // Sample emails are for demo mode only. A real company with no mailbox, an
  // empty folder or a failed load used to see invented MSC/ONE/Maersk emails.
  const demo = isDemoSession();
  const [noMailbox, setNoMailbox] = useState(false);
  const [loadError, setLoadError] = useState('');

  // Responsive column navigation on tablet & mobile ('folders' | 'conversations' | 'reader')
  const [mobileView, setMobileView] = useState('conversations');

  // Unified composer modal state
  const [composerConfig, setComposerConfig] = useState({
    isOpen: false,
    mode: 'compose', // 'compose' | 'reply' | 'reply-all' | 'forward' | 'draft'
    originalMessage: null,
    initialDraft: null,
  });

  // Initial Load: Fetch Accounts
  useEffect(() => {
    loadAccounts();
  }, []);

  const loadAccounts = async () => {
    setIsLoadingAccounts(true);
    try {
      const data = await communicationsService.getAccounts();
      setLoadError('');
      if (Array.isArray(data) && data.length > 0) {
        setAccounts(data);
        setActiveAccount(data[0]);
        setIsUsingDevFixtures(false);
        setNoMailbox(false);
      } else if (demo) {
        setAccounts([DEV_FIXTURE_ACCOUNT]);
        setActiveAccount(DEV_FIXTURE_ACCOUNT);
        setIsUsingDevFixtures(true);
      } else {
        setAccounts([]);
        setActiveAccount(null);
        setNoMailbox(true);
      }
    } catch (err) {
      console.warn('Loading mailboxes failed:', err);
      if (demo) {
        setAccounts([DEV_FIXTURE_ACCOUNT]);
        setActiveAccount(DEV_FIXTURE_ACCOUNT);
        setIsUsingDevFixtures(true);
      } else {
        setLoadError('Could not load your mailboxes. Please try again.');
      }
    } finally {
      setIsLoadingAccounts(false);
    }
  };

  // When Active Account changes, load its folders
  useEffect(() => {
    if (!activeAccount) return;
    loadFolders(activeAccount.id);
  }, [activeAccount]);

  // A label in the left bar lists that label's threads; any other entry is a mailbox folder.
  const threadQuery = (folderId) => (String(folderId).startsWith('label:') ? { labelId: String(folderId).slice(6) } : { folderId });
  const labelFolders = (list) => list.map((l) => ({ id: `label:${l.id}`, account_id: activeAccount?.id, display_name: l.name,
    folder_type: `LABEL:${l.id}`, color: l.color, is_label: true, total_item_count: l.thread_count }));
  const loadRealLabels = async (accountId) => {
    try {
      const own = await communicationsService.getLabels(accountId);
      setLabels(own);
      return own;
    } catch {
      setLabels([]);
      return [];
    }
  };
  // After a change on the server: fresh label counts and the folder shown again, since the thread may have left it.
  const refreshReal = async (threadId) => {
    const own = await loadRealLabels(activeAccount.id);
    setFolders((prev) => [...prev.filter((f) => !f.is_label), ...labelFolders(own)]);
    const list = await communicationsService.getThreads(activeAccount.id, threadQuery(activeFolder?.id)).catch(() => null);
    if (!Array.isArray(list)) return;
    if (threadId && !list.some((t) => t.id === threadId)) {
      const i = threads.findIndex((t) => t.id === threadId);
      const next = list[Math.min(Math.max(i, 0), list.length - 1)] || null;
      setSelectedThread(next);
      if (!next) setThreadDetail(null);
    }
    setThreads(list);
  };

  const loadFolders = async (accountId) => {
    try {
      if (accountId === DEV_FIXTURE_ACCOUNT.id) {
        const f = demoFolders();
        setFolders(f);
        setActiveFolder(f[0]);
        return;
      }
      const data = await communicationsService.getFolders(accountId);
      if (Array.isArray(data) && data.length > 0) {
        const own = await loadRealLabels(accountId);
        setFolders([...data, ...labelFolders(own)]);
        setActiveFolder(data[0]);
      } else {
        setFolders([]);
        setActiveFolder(null);
      }
    } catch (err) {
      setFolders([]);
      setActiveFolder(null);
      setLoadError('Could not load folders for this mailbox. Please try again.');
    }
  };

  // When Active Folder or Account changes, load threads (wait until activeFolder is set)
  useEffect(() => {
    if (!activeAccount || !activeFolder) return;
    loadThreads(activeAccount.id, activeFolder.id);
  }, [activeAccount, activeFolder]);

  const loadThreads = async (accountId, folderId, { silent = false } = {}) => {
    if (silent) {
      try {
        const data = await communicationsService.getThreads(accountId, threadQuery(folderId));
        if (Array.isArray(data)) setThreads(data);
      } catch { /* the next check tries again */ }
      return;
    }
    setIsLoadingThreads(true);
    try {
      if (accountId === DEV_FIXTURE_ACCOUNT.id) {
        const type = demoFolders().find((f) => f.id === folderId)?.folder_type || 'INBOX';
        const list = demoThreads(type);
        setThreads(list);
        const target = urlThreadId ? (list.find(t => String(t.id) === String(urlThreadId)) || list[0]) : list[0];
        setSelectedThread(target || null);
        if (!target) setThreadDetail(null);
        return;
      }
      const data = await communicationsService.getThreads(accountId, threadQuery(folderId));
      if (Array.isArray(data) && data.length > 0) {
        setThreads(data);
        const target = urlThreadId ? (data.find(t => String(t.id) === String(urlThreadId)) || data[0]) : data[0];
        setSelectedThread(target);
      } else {
        // An empty folder is shown empty, not filled with sample emails.
        setThreads([]);
        setSelectedThread(null);
      }
    } catch (err) {
      setThreads([]);
      setSelectedThread(null);
      setLoadError('Could not load emails. Please try again.');
    } finally {
      setIsLoadingThreads(false);
    }
  };

  // New mail arrives through the server's mailbox sync; check the list every minute.
  useEffect(() => {
    if (!activeAccount || !activeFolder || isUsingDevFixtures) return undefined;
    const id = setInterval(() => loadThreads(activeAccount.id, activeFolder.id, { silent: true }), 60000);
    return () => clearInterval(id);
  }, [activeAccount, activeFolder, isUsingDevFixtures]);

  const [checking, setChecking] = useState(false);
  // The server queues a check; re-read the mailbox afterwards for its real sync time and error.
  const [syncInfo, setSyncInfo] = useState(null);
  const handleCheckNow = async () => {
    if (!activeAccount) return;
    setChecking(true);
    try {
      if (!isUsingDevFixtures) {
        await communicationsService.triggerSync(activeAccount.id);
        await new Promise((r) => setTimeout(r, 4000));
        const fresh = await communicationsService.getAccount(activeAccount.id);
        if (fresh) setSyncInfo({ id: activeAccount.id, last_synced_at: fresh.last_synced_at, last_sync_error: fresh.last_sync_error });
      }
      if (activeFolder) await loadThreads(activeAccount.id, activeFolder.id, { silent: true });
    } catch (err) {
      setLoadError(err?.message || 'Could not check for new mail. Please try again.');
    } finally {
      setChecking(false);
    }
  };

  const sync = syncInfo?.id === activeAccount?.id ? syncInfo : activeAccount;

  const detailAbortRef = useRef(null);

  // When Selected Thread changes, load thread detail (messages & attachments)
  useEffect(() => {
    if (!selectedThread || !activeAccount) {
      setThreadDetail(null);
      return;
    }

    // Cancel any previous in-flight thread detail request
    if (detailAbortRef.current) {
      detailAbortRef.current.abort();
    }
    const controller = new AbortController();
    detailAbortRef.current = controller;

    loadThreadDetail(activeAccount.id, selectedThread.id, controller.signal);

    return () => {
      controller.abort();
    };
  }, [selectedThread, activeAccount]);

  const loadThreadDetail = async (accountId, threadId, signal) => {
    setIsLoadingDetail(true);
    try {
      const numId = Number(threadId);
      if (accountId === DEV_FIXTURE_ACCOUNT.id && DEV_FIXTURE_THREAD_DETAILS_MAP[numId]) {
        const d = DEV_FIXTURE_THREAD_DETAILS_MAP[numId];
        setThreadDetail({ ...d, thread: { ...d.thread, ...demoThread(numId) } });
        return;
      }
      const data = await communicationsService.getThreadDetail(accountId, threadId, signal);
      if (data && data.thread) {
        setThreadDetail(data);
        const unread = (data.messages || []).filter((m) => m.is_read === false);
        if (unread.length) {
          Promise.all(unread.map((m) => communicationsService.markMessageRead(accountId, m.id, true)))
            .then(() => setThreads((prev) => prev.map((t) => (t.id === data.thread.id ? { ...t, unread_count: 0 } : t))))
            .catch(() => { /* stays unread; the next open tries again */ });
        }
      } else {
        setThreadDetail({
          thread: selectedThread || { id: numId, subject: '(No subject)' },
          messages: [{
            id: numId * 10,
            thread_id: numId,
            sender_name: selectedThread?.sender_name || '',
            sender_email: selectedThread?.sender_email || '',
            subject: selectedThread?.subject || '(No subject)',
            body_text: selectedThread?.snippet || 'No message preview available.',
            body_html: `<p>${selectedThread?.snippet || 'No message preview available.'}</p>`,
            received_at: selectedThread?.last_message_at || new Date().toISOString(),
            is_read: true,
          }],
          lead_associations: selectedThread?.lead_id ? [{ id: 1, thread_id: numId, lead_id: selectedThread.lead_id, lead_name: selectedThread.lead_name }] : [],
          customer_associations: selectedThread?.customer_id ? [{ id: 1, thread_id: numId, customer_id: selectedThread.customer_id, customer_name: selectedThread.customer_name }] : [],
          rfq_associations: [],
        });
      }
    } catch (err) {
      if (err.name !== 'CanceledError' && err.name !== 'AbortError') {
        // Never show a sample email in place of a real one that failed to load.
        setThreadDetail(null);
        setLoadError('Could not open this email. Please try again.');
      }
    } finally {
      setIsLoadingDetail(false);
    }
  };

  // Mobile selection helpers
  const handleSelectFolder = (folder) => {
    setActiveFolder(folder);
    setMobileView('conversations');
  };

  const handleSelectThread = (thread) => {
    setSelectedThread(thread);
    setMobileView('reader');
    // The open email is in the address, so Back from an RFQ or lead returns to it.
    if (thread?.id) setSearchParams((p) => { const n = new URLSearchParams(p); n.set('threadId', String(thread.id)); return n; }, { replace: true });
    // Opening an email reads it, as in Gmail.
    if (thread?.unread_count > 0 && activeAccount?.id === DEV_FIXTURE_ACCOUNT.id) {
      updateDemoThread(thread.id, { unread_count: 0 });
      setThreads((prev) => prev.map((t) => (t.id === thread.id ? { ...t, unread_count: 0 } : t)));
      setFolders(demoFolders());
    }
  };

  // Handlers for CRM Linking
  const handleAssociateLead = async (threadId, leadId, leadName) => {
    if (!isUsingDevFixtures) {
      await communicationsService.associateLead(threadId, leadId);
    }
    setThreadDetail((prev) => {
      if (!prev) return prev;
      return {
        ...prev,
        lead_associations: [
          ...(prev.lead_associations || []),
          {
            id: Date.now(),
            thread_id: threadId,
            lead_id: Number(leadId),
            lead_name: leadName,
            association_type: 'MANUAL_LINK',
            created_at: new Date().toISOString(),
          },
        ],
      };
    });
  };

  const handleAssociateCustomer = async (threadId, customerId) => {
    if (!isUsingDevFixtures) {
      await communicationsService.associateCustomer(threadId, customerId);
    }
    setThreadDetail((prev) => {
      if (!prev) return prev;
      return {
        ...prev,
        customer_associations: [
          ...(prev.customer_associations || []),
          {
            id: Date.now(),
            thread_id: threadId,
            customer_id: Number(customerId),
            association_type: 'MANUAL_LINK',
            created_at: new Date().toISOString(),
          },
        ],
      };
    });
  };

  const handleAssociateRFQ = async (threadId, rfqId) => {
    if (!isUsingDevFixtures) {
      await communicationsService.associateRFQ(threadId, rfqId);
    }
    setThreadDetail((prev) => {
      if (!prev) return prev;
      return {
        ...prev,
        rfq_associations: [
          ...(prev.rfq_associations || []),
          {
            id: Date.now(),
            thread_id: threadId,
            rfq_id: Number(rfqId),
            association_type: 'MANUAL_LINK',
            created_at: new Date().toISOString(),
          },
        ],
      };
    });
  };

  const handleRemoveAssociation = async (arg1, arg2, arg3) => {
    let threadId = threadDetail?.thread?.id;
    let assocType = arg1;
    let entityId = arg2;
    if (typeof arg1 === 'number' || (typeof arg1 === 'string' && !['LEAD', 'CUSTOMER', 'RFQ'].includes(arg1))) {
      threadId = Number(arg1);
      assocType = arg2;
      entityId = arg3;
    }
    if (!threadId) return;
    if (!isUsingDevFixtures) {
      try {
        if (assocType === 'LEAD') await communicationsService.removeLeadAssociation(threadId, entityId);
        if (assocType === 'CUSTOMER') await communicationsService.removeCustomerAssociation(threadId, entityId);
        if (assocType === 'RFQ') await communicationsService.removeRFQAssociation(threadId, entityId);
      } catch (err) {
        console.warn('Failed to remove CRM association:', err);
      }
    }
    setThreadDetail((prev) => {
      if (!prev) return prev;
      return {
        ...prev,
        lead_associations: assocType === 'LEAD' ? (prev.lead_associations || []).filter(a => a.lead_id !== entityId && a.id !== entityId) : prev.lead_associations,
        customer_associations: assocType === 'CUSTOMER' ? (prev.customer_associations || []).filter(a => a.customer_id !== entityId && a.id !== entityId) : prev.customer_associations,
        rfq_associations: assocType === 'RFQ' ? (prev.rfq_associations || []).filter(a => a.rfq_id !== entityId && a.id !== entityId) : prev.rfq_associations,
      };
    });
  };

  const isDemoMailbox = activeAccount?.id === DEV_FIXTURE_ACCOUNT.id;

  // Change one conversation in the list and the reader at once.
  const patchThread = (threadId, change) => {
    setThreads((prev) => prev.map((t) => (t.id === threadId ? { ...t, ...change } : t)));
    setThreadDetail((prev) => (prev?.thread?.id === threadId ? { ...prev, thread: { ...prev.thread, ...change } } : prev));
  };

  // Demo: save the change, then show the folder again (the thread may have left it) with fresh counts.
  const demoChange = (threadId, change, toast_) => {
    updateDemoThread(threadId, change);
    const f = demoFolders();
    setFolders(f);
    const type = activeFolder?.folder_type || 'INBOX';
    const list = demoThreads(type);
    const stays = list.some((t) => t.id === threadId);
    if (!stays) {
      const i = threads.findIndex((t) => t.id === threadId);
      const next = list[Math.min(Math.max(i, 0), list.length - 1)] || null;
      setSelectedThread(next);
      if (!next) setThreadDetail(null);
    } else {
      patchThread(threadId, demoThread(threadId));
    }
    setThreads(list);
    if (toast_) toast.success(toast_);
  };

  const handleArchiveThread = async (threadId, isArchived) => {
    if (isDemoMailbox) return demoChange(threadId, { folder: isArchived ? 'ARCHIVE' : 'INBOX' }, isArchived ? 'Archived' : 'Moved to Inbox');
    try {
      await communicationsService.archiveThread(activeAccount.id, threadId, isArchived);
      patchThread(threadId, { is_archived: isArchived });
      toast.success(isArchived ? 'Archived' : 'Moved to Inbox');
      refreshReal(threadId);
    } catch (err) {
      toast.error(err?.message || 'Could not archive this conversation.');
    }
  };

  const handleTrashThread = async (threadId, toTrash) => {
    const msg = toTrash ? 'Moved to Trash' : 'Moved to Inbox';
    if (isDemoMailbox) return demoChange(threadId, { folder: toTrash ? 'TRASH' : 'INBOX' }, msg);
    try {
      await communicationsService.trashThread(activeAccount.id, threadId, toTrash);
      patchThread(threadId, { is_trashed: toTrash });
      toast.success(msg);
      refreshReal(threadId);
    } catch (err) {
      toast.error(err?.message || 'Could not move this conversation.');
    }
  };

  // Real mailbox: save the thread's new label set, then refresh counts.
  const saveRealLabels = async (threadId, next, toastMsg) => {
    const before = threads.find((t) => t.id === threadId)?.labels || threadDetail?.thread?.labels || [];
    patchThread(threadId, { labels: next });
    try {
      await communicationsService.setThreadLabels(activeAccount.id, threadId, next);
      if (toastMsg) toast.success(toastMsg);
      refreshReal(threadId);
    } catch (err) {
      patchThread(threadId, { labels: before });
      toast.error(err?.message || 'Could not change labels.');
    }
  };
  const currentLabels = (threadId) =>
    (threadDetail?.thread?.id === threadId ? threadDetail.thread.labels : threads.find((t) => t.id === threadId)?.labels) || [];

  const handleStarThread = async (threadId, isStarred) => {
    if (isDemoMailbox) return demoChange(threadId, { is_starred: isStarred });
    patchThread(threadId, { is_starred: isStarred });
    try {
      await communicationsService.starThread(activeAccount.id, threadId, isStarred);
    } catch (err) {
      patchThread(threadId, { is_starred: !isStarred });
      toast.error(err?.message || 'Could not star this conversation.');
    }
  };

  const handleMarkRead = async (threadId, markRead) => {
    const unread = markRead ? 0 : 1;
    if (isDemoMailbox) return demoChange(threadId, { unread_count: unread });
    patchThread(threadId, { unread_count: unread });
    const msgs = threadDetail?.thread?.id === threadId ? threadDetail.messages || [] : [];
    try {
      // Reading marks every message; unread marks only the newest, as mail apps do.
      await Promise.all((markRead ? msgs : msgs.slice(-1)).map((m) => communicationsService.markMessageRead(activeAccount.id, m.id, markRead)));
    } catch (err) {
      toast.error(err?.message || 'Could not change read state.');
    }
  };

  // A new label is made, added to this email, and listed in the left bar.
  const handleCreateLabel = async (threadId, name) => {
    if (!isDemoMailbox) {
      try {
        const label = await communicationsService.createLabel(activeAccount.id, name);
        const cur = currentLabels(threadId);
        if (!cur.includes(label.id)) await saveRealLabels(threadId, [...cur, label.id], `Label "${label.name}" added`);
        else refreshReal(threadId);
      } catch (err) {
        toast.error(err?.message || 'Could not create this label.');
      }
      return;
    }
    const label = createDemoLabel(name);
    if (!label) return;
    setLabels(demoLabels());
    const cur = demoThread(threadId)?.labels || [];
    if (!cur.includes(label.id)) demoChange(threadId, { labels: [...cur, label.id] }, `Label "${label.name}" added`);
  };

  const handleToggleLabel = (threadId, labelId) => {
    if (!isDemoMailbox) {
      const cur = currentLabels(threadId);
      return saveRealLabels(threadId, cur.includes(labelId) ? cur.filter((l) => l !== labelId) : [...cur, labelId]);
    }
    const cur = demoThread(threadId)?.labels || [];
    demoChange(threadId, { labels: cur.includes(labelId) ? cur.filter((l) => l !== labelId) : [...cur, labelId] });
  };

  // Composer Handlers
  const handleOpenCompose = () => {
    setComposerConfig({
      isOpen: true,
      mode: 'compose',
      originalMessage: null,
      initialDraft: null,
    });
  };

  const handleReply = (message, options = {}) => {
    setComposerConfig({
      isOpen: true,
      mode: 'reply',
      originalMessage: message,
      initialDraft: replyDraft(options),
    });
  };

  const handleReplyAll = (message, options = {}) => {
    setComposerConfig({
      isOpen: true,
      mode: 'reply-all',
      originalMessage: message,
      initialDraft: replyDraft(options),
    });
  };

  const handleForward = (message) => {
    setComposerConfig({
      isOpen: true,
      mode: 'forward',
      originalMessage: message,
      initialDraft: null,
    });
  };

  const handleDownloadAttachment = async (attachment) => {
    if (!attachment) return;
    try {
      if (attachment.download_url) {
        window.open(attachment.download_url, '_blank');
        return;
      }
      const accountId = attachment.account_id || activeAccount?.id;
      const blob = attachment.sample_doc
        ? buildLogisticsDocumentPdfBlob(attachment.sample_doc)
        : await communicationsService.downloadAttachment(accountId, attachment.id);
      const url = window.URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = attachment.file_name || 'attachment';
      document.body.appendChild(a);
      a.click();
      a.remove();
      setTimeout(() => window.URL.revokeObjectURL(url), 10000);
    } catch (err) {
      console.error('Failed to download attachment:', err);
      toast.error(err?.message ? `Could not download ${attachment.file_name || 'the file'}: ${err.message}` : `Could not download ${attachment.file_name || 'the file'}.`);
    }
  };

  return (
    <div className="email-workspace-container" data-testid="email-workspace-page">
      {/* Dev Fixture Notice Banner */}
      {isUsingDevFixtures && (
        <div className="dev-fixtures-notice">
          <Info size={14} />
          <span>
            <strong>Sample emails:</strong> this demo shows example emails.
            Connect your Outlook or Gmail inbox in <a href="/dashboard/communications/accounts">Connected Accounts</a> to see your own.
          </span>
        </div>
      )}

      {loadError && (
        <div className="dev-fixtures-notice" role="alert" data-testid="email-load-error">
          <Info size={14} />
          <span>{loadError}</span>
          <button type="button" className="email-retry-btn" onClick={loadAccounts}>Try again</button>
        </div>
      )}

      {noMailbox && !isLoadingAccounts ? (
        <div className="email-no-mailbox" data-testid="email-no-mailbox">
          <Info size={28} />
          <h2>No mailbox connected yet</h2>
          <p>Connect your Outlook or Gmail inbox to read and send emails here, linked to your leads, RFQs and shipments.</p>
          <a className="email-connect-btn" href="/dashboard/communications/accounts">Connect a mailbox</a>
        </div>
      ) : (
      <>
      <div className="mail-bar" data-testid="mail-bar">
        <span className="mail-bar-box">
          <Mail size={15} aria-hidden="true" />
          <strong>{activeAccount?.display_name || 'Mailbox'}</strong>
          <span className="mail-bar-addr">{activeAccount?.email_address}</span>
        </span>
        <span className={`mail-bar-sync ${sync?.last_sync_error ? 'has-error' : ''}`} role="status">
          {sync?.last_sync_error
            ? <><AlertCircle size={13} aria-hidden="true" /> Sync problem: {sync.last_sync_error}</>
            : <><CheckCircle2 size={13} aria-hidden="true" /> {sync?.last_synced_at ? `Synced ${timeAgo(sync.last_synced_at)}` : 'Waiting for first sync'} · new mail comes in automatically</>}
        </span>
        <button type="button" className="mail-bar-btn" onClick={handleCheckNow} disabled={checking || !activeAccount}>
          <RefreshCw size={14} className={checking ? 'spin-icon' : ''} aria-hidden="true" /> {checking ? 'Checking…' : 'Check now'}
        </button>
      </div>
      <div className={`email-workspace-columns view-mode-${mobileView}`}>
        {/* Left Column: Accounts & Folders */}
        <div className="column-wrapper col-folders">
          <FolderNavColumn
            accounts={accounts}
            activeAccount={activeAccount}
            onSelectAccount={setActiveAccount}
            folders={folders}
            activeFolder={activeFolder}
            onSelectFolder={handleSelectFolder}
            onOpenCompose={handleOpenCompose}
          />
        </div>

        {/* Middle Column: Conversation List */}
        <div className="column-wrapper col-conversations">
          <ConversationListColumn
            threads={threads}
            selectedThread={selectedThread}
            onSelectThread={handleSelectThread}
            folderName={activeFolder?.display_name || 'Inbox'}
            isLoading={isLoadingThreads}
            onRefresh={() => loadThreads(activeAccount?.id, activeFolder?.id)}
            labels={labels}
            onBackToFolders={() => setMobileView('folders')}
          />
        </div>

        {/* Right Column: Message Reader & CRM Context */}
        <div className="column-wrapper col-reader">
          <MessageReaderColumn
            threadDetail={threadDetail}
            isLoading={isLoadingDetail}
            onAssociateLead={handleAssociateLead}
            onAssociateCustomer={handleAssociateCustomer}
            onAssociateRFQ={handleAssociateRFQ}
            onRemoveAssociation={handleRemoveAssociation}
            onArchiveThread={handleArchiveThread}
            onStarThread={handleStarThread}
            onMarkRead={handleMarkRead}
            onTrashThread={handleTrashThread}
            labels={labels}
            onToggleLabel={handleToggleLabel}
            onCreateLabel={handleCreateLabel}
            onReply={handleReply}
            onReplyAll={handleReplyAll}
            onForward={handleForward}
            onDownloadAttachment={handleDownloadAttachment}
            onBackToList={() => setMobileView('conversations')}
            mailboxEmail={activeAccount?.email_address}
          />
        </div>
      </div>
      </>
      )}

      {/* Full Outbound Email & Draft Composer Modal */}
      {composerConfig.isOpen && (
        <EmailComposerModal
          isOpen={composerConfig.isOpen}
          mode={composerConfig.mode}
          originalMessage={composerConfig.originalMessage}
          initialDraft={composerConfig.initialDraft}
          onClose={() => setComposerConfig((prev) => ({ ...prev, isOpen: false }))}
          accounts={accounts}
          activeAccount={activeAccount || accounts[0] || null}
          defaultAccountId={activeAccount?.id || accounts[0]?.id}
          onSent={() => {
            setComposerConfig((prev) => ({ ...prev, isOpen: false }));
            if (activeAccount && activeFolder) {
              loadThreads(activeAccount.id, activeFolder.id);
            }
          }}
        />
      )}
    </div>
  );
}
