import React, { useState, useEffect, useRef } from 'react';
import {
  Mail, Send, X, Paperclip, AlertCircle, CheckCircle2,
  Save, Loader2, Trash2, ChevronDown
} from 'lucide-react';
import { parseEmailList, toEmailHtml } from './emailFormat';
import { communicationsService } from '../../../services/communicationsService';

const MAX_ATTACHMENT_SIZE_BYTES = 26214400; // 25 MB
const BLOCKED_EXTENSIONS = [
  '.exe', '.bat', '.cmd', '.sh', '.vbs', '.js', '.jse',
  '.scr', '.msi', '.dll', '.com', '.pif', '.hta', '.cpl', '.jar', '.ps1'
];

function generateIdempotencyKey() {
  if (typeof crypto !== 'undefined' && crypto.randomUUID) {
    return crypto.randomUUID();
  }
  return `idemp-${Date.now()}-${Math.random().toString(36).substring(2, 9)}`;
}

function formatRecipientList(pairs) {
  if (!pairs || !pairs.length) return '';
  return pairs
    .map((p) => (p.name ? `${p.name} <${p.email}>` : p.email))
    .join(', ');
}

export default function EmailComposerModal({
  isOpen,
  onClose,
  accounts = [],
  defaultAccountId = null,
  mode = 'compose', // 'compose' | 'reply' | 'reply-all' | 'forward' | 'draft'
  originalMessage = null,
  initialDraft = null,
  onSent = null,
  onDraftSaved = null,
}) {
  const [selectedAccountId, setSelectedAccountId] = useState(defaultAccountId || (accounts[0]?.id ?? null));
  const [toInput, setToInput] = useState('');
  const [ccInput, setCcInput] = useState('');
  const [bccInput, setBccInput] = useState('');
  const [showCc, setShowCc] = useState(false);
  const [showBcc, setShowBcc] = useState(false);
  const [subject, setSubject] = useState('');
  const [bodyText, setBodyText] = useState('');
  const [attachments, setAttachments] = useState([]);
  const [draftId, setDraftId] = useState(null);

  const [isSending, setIsSending] = useState(false);
  const [isSavingDraft, setIsSavingDraft] = useState(false);
  const [errorMessage, setErrorMessage] = useState(null);
  const [successNotice, setSuccessNotice] = useState(null);

  const fileInputRef = useRef(null);

  // Initialize or reset form state when modal opens or mode/message changes
  useEffect(() => {
    if (!isOpen) return;

    setErrorMessage(null);
    setSuccessNotice(null);
    setIsSending(false);
    setIsSavingDraft(false);

    if (defaultAccountId) {
      setSelectedAccountId(defaultAccountId);
    } else if (accounts.length > 0) {
      setSelectedAccountId(accounts[0].id);
    }

    if (mode === 'draft' && initialDraft) {
      setDraftId(initialDraft.id);
      setSelectedAccountId(initialDraft.account_id || defaultAccountId);
      setToInput(formatRecipientList(initialDraft.to_recipients || initialDraft.recipients));
      setCcInput(formatRecipientList(initialDraft.cc_recipients));
      setBccInput(formatRecipientList(initialDraft.bcc_recipients));
      if (initialDraft.cc_recipients?.length > 0) setShowCc(true);
      if (initialDraft.bcc_recipients?.length > 0) setShowBcc(true);
      setSubject(initialDraft.subject || '');
      setBodyText(initialDraft.body_text || (initialDraft.body_html ? initialDraft.body_html.replace(/<[^>]+>/g, '') : ''));
      setAttachments(initialDraft.attachments || []);
      return;
    }

    if ((mode === 'reply' || mode === 'reply-all') && originalMessage) {
      setDraftId(null);
      const replyPrefix = originalMessage.subject?.toLowerCase().startsWith('re:') ? '' : 'Re: ';
      setSubject(initialDraft?.subject || `${replyPrefix}${originalMessage.subject || ''}`);

      const toSender = originalMessage.sender_email
        ? [{ name: originalMessage.sender_name || '', email: originalMessage.sender_email }]
        : [];
      setToInput(initialDraft?.to_recipients ? formatRecipientList(initialDraft.to_recipients) : formatRecipientList(toSender));

      if (mode === 'reply-all') {
        const others = (originalMessage.recipients || []).filter(
          (r) => r.email && r.email.toLowerCase() !== originalMessage.sender_email?.toLowerCase()
        );
        const ccs = [...others, ...(originalMessage.cc_recipients || [])];
        if (ccs.length > 0) {
          setShowCc(true);
          setCcInput(formatRecipientList(ccs));
        }
      }

      const quoteHeader = `\n\n--- On ${new Date(originalMessage.received_at || Date.now()).toLocaleString()}, ${originalMessage.sender_name || originalMessage.sender_email} wrote: ---\n`;
      const prevBody = originalMessage.body_text || (originalMessage.body_html ? originalMessage.body_html.replace(/<[^>]+>/g, '') : '');
      const prefixText = initialDraft?.body_text ? `${initialDraft.body_text}\n` : '';
      setBodyText(`${prefixText}${quoteHeader}${prevBody}`);
      return;
    }

    if (mode === 'forward' && originalMessage) {
      setDraftId(null);
      const fwdPrefix = originalMessage.subject?.toLowerCase().startsWith('fwd:') ? '' : 'Fwd: ';
      setSubject(`${fwdPrefix}${originalMessage.subject || ''}`);
      setToInput('');
      setCcInput('');
      setBccInput('');

      const quoteHeader = `\n\n--- Forwarded message ---\nFrom: ${originalMessage.sender_name || ''} <${originalMessage.sender_email || ''}>\nDate: ${new Date(originalMessage.received_at || Date.now()).toLocaleString()}\nSubject: ${originalMessage.subject || ''}\n\n`;
      const prevBody = originalMessage.body_text || (originalMessage.body_html ? originalMessage.body_html.replace(/<[^>]+>/g, '') : '');
      setBodyText(`${quoteHeader}${prevBody}`);
      setAttachments(originalMessage.attachments || []);
      return;
    }

    // Default compose
    setDraftId(null);
    setToInput(initialDraft?.to_recipients ? formatRecipientList(initialDraft.to_recipients) : (initialDraft?.to || ''));
    setCcInput('');
    setBccInput('');
    setShowCc(false);
    setShowBcc(false);
    setSubject(initialDraft?.subject || '');
    setBodyText(initialDraft?.body_text || '');
    setAttachments(initialDraft?.attachments || []);
  }, [isOpen, mode, originalMessage, initialDraft, defaultAccountId, accounts]);

  if (!isOpen) return null;

  const handleFileChange = (e) => {
    const files = Array.from(e.target.files || []);
    if (files.length === 0) return;

    for (const file of files) {
      // Validate file extension
      const ext = '.' + (file.name.split('.').pop() || '').toLowerCase();
      if (BLOCKED_EXTENSIONS.includes(ext)) {
        setErrorMessage(`Attachment error: "${file.name}" has an executable/dangerous file type (${ext}) and is blocked for security.`);
        return;
      }

      // Validate size
      if (file.size > MAX_ATTACHMENT_SIZE_BYTES) {
        setErrorMessage(`Attachment error: "${file.name}" is ${(file.size / (1024 * 1024)).toFixed(1)} MB, exceeding the 25 MB limit.`);
        return;
      }

      const reader = new FileReader();
      reader.onload = () => {
        const base64Data = (reader.result || '').toString().split(',')[1] || '';
        const newAtt = {
          file_name: file.name,
          content_type: file.type || 'application/octet-stream',
          size_bytes: file.size,
          content_base64: base64Data,
        };
        setAttachments((prev) => [...prev, newAtt]);
        setErrorMessage(null);
      };
      reader.readAsDataURL(file);
    }

    // Reset input
    if (fileInputRef.current) {
      fileInputRef.current.value = '';
    }
  };

  const removeAttachment = (index) => {
    setAttachments((prev) => prev.filter((_, i) => i !== index));
  };

  const handleSaveDraft = async () => {
    if (!selectedAccountId) {
      setErrorMessage('Please select a mailbox to save this draft.');
      return;
    }

    setIsSavingDraft(true);
    setErrorMessage(null);
    try {
      const payload = {
        to_recipients: parseEmailList(toInput),
        cc_recipients: parseEmailList(ccInput),
        bcc_recipients: parseEmailList(bccInput),
        subject: subject.trim(),
        body_text: bodyText,
        body_html: toEmailHtml(bodyText),
      };

      let result;
      let sendDraftId = draftId;
      // A reply is created inside the customer's conversation first (Outlook createReply,
      // Gmail thread + In-Reply-To), then given the edited text and recipients, then sent.
      if (!sendDraftId && (mode === 'reply' || mode === 'reply-all') && originalMessage?.id) {
        const replyDraftMsg = await communicationsService.replyToMessage(
          selectedAccountId,
          originalMessage.id,
          { comment: bodyText, body_html: payload.body_html, to_recipients: payload.to_recipients, cc_recipients: payload.cc_recipients },
          mode === 'reply-all',
        );
        sendDraftId = replyDraftMsg?.id || null; // the demo has no mail server and returns none
      }
      if (sendDraftId) {
        result = await communicationsService.updateDraft(selectedAccountId, sendDraftId, payload);
        if (sendDraftId !== draftId) setDraftId(sendDraftId);
      } else {
        result = await communicationsService.createDraft(selectedAccountId, payload);
        if (result?.id) {
          setDraftId(result.id);
        }
      }

      setSuccessNotice('Draft saved successfully.');
      if (onDraftSaved) onDraftSaved(result || payload);
      setTimeout(() => setSuccessNotice(null), 3000);
    } catch (err) {
      setErrorMessage(err.message || 'Failed to save draft. Please try again.');
    } finally {
      setIsSavingDraft(false);
    }
  };

  const handleSendEmail = async (e) => {
    e.preventDefault();
    if (!selectedAccountId) {
      setErrorMessage('Please select an authorized mailbox to send from.');
      return;
    }

    const toRecipients = parseEmailList(toInput);
    if (toRecipients.length === 0) {
      setErrorMessage('Please specify at least one recipient in the "To" field.');
      return;
    }

    if (!subject.trim() && !bodyText.trim()) {
      setErrorMessage('Please enter a subject or body for your email.');
      return;
    }

    setIsSending(true);
    setErrorMessage(null);

    const idempotencyKey = generateIdempotencyKey();

    try {
      const payload = {
        to_recipients: toRecipients,
        cc_recipients: parseEmailList(ccInput),
        bcc_recipients: parseEmailList(bccInput),
        subject: subject.trim(),
        body_text: bodyText,
        body_html: toEmailHtml(bodyText),
        attachments: attachments.map((a) => ({
          file_name: a.file_name,
          content_type: a.content_type,
          size_bytes: a.size_bytes,
          content_base64: a.content_base64,
        })),
      };

      let result;
      let sendDraftId = draftId;
      // A reply is created inside the customer's conversation first (Outlook createReply,
      // Gmail thread + In-Reply-To), then given the edited text and recipients, then sent.
      if (!sendDraftId && (mode === 'reply' || mode === 'reply-all') && originalMessage?.id) {
        const replyDraftMsg = await communicationsService.replyToMessage(
          selectedAccountId,
          originalMessage.id,
          { comment: bodyText, body_html: payload.body_html, to_recipients: payload.to_recipients, cc_recipients: payload.cc_recipients },
          mode === 'reply-all',
        );
        sendDraftId = replyDraftMsg?.id || null; // the demo has no mail server and returns none
      }
      if (sendDraftId) {
        // Update draft with latest content then send
        await communicationsService.updateDraft(selectedAccountId, sendDraftId, payload);
        result = await communicationsService.sendDraft(selectedAccountId, sendDraftId, idempotencyKey);
      } else {
        result = await communicationsService.sendEmail(selectedAccountId, payload, idempotencyKey);
      }

      if (onSent) {
        onSent(result);
      }
      onClose();
    } catch (err) {
      console.error('Send email error:', err);
      setErrorMessage(err.message || 'Failed to send email. Please check recipient addresses and try again.');
    } finally {
      setIsSending(false);
    }
  };

  return (
    <div className="modal-backdrop email-composer-backdrop" onClick={onClose}>
      <div
        className="modal-card modal-compose email-composer-modal"
        data-testid="email-composer-modal"
        onClick={(e) => e.stopPropagation()}
        role="dialog"
        aria-modal="true"
        aria-labelledby="compose-modal-title"
      >
        {/* Header */}
        <div className="modal-header">
          <div className="flex items-center gap-2">
            <Mail size={16} className="text-primary" />
            <h3 id="compose-modal-title" className="modal-title">
              {mode === 'reply' && 'Reply to Message'}
              {mode === 'reply-all' && 'Reply All'}
              {mode === 'forward' && 'Forward Message'}
              {mode === 'draft' && 'Edit Draft'}
              {mode === 'compose' && 'New Freight Correspondence'}
            </h3>
          </div>
          <button
            type="button"
            className="close-btn"
            onClick={onClose}
            aria-label="Close composer"
          >
            ×
          </button>
        </div>

        {/* Feedback Messages */}
        {errorMessage && (
          <div className="compose-error-banner" role="alert">
            <AlertCircle size={14} className="flex-shrink-0" />
            <span>{errorMessage}</span>
          </div>
        )}
        {successNotice && (
          <div className="compose-success-banner" role="status">
            <CheckCircle2 size={14} className="flex-shrink-0" />
            <span>{successNotice}</span>
          </div>
        )}

        <form onSubmit={handleSendEmail} className="flex flex-col flex-1">
          <div className="modal-body">
            {/* From Mailbox */}
            <div className="compose-field">
              <label className="compose-label" htmlFor="composer-from-account">From</label>
              {accounts.length > 1 ? (
                <div className="relative flex-1">
                  <select
                    id="composer-from-account"
                    className="compose-input comm-account-select"
                    value={selectedAccountId || ''}
                    onChange={(e) => setSelectedAccountId(Number(e.target.value))}
                    disabled={isSending}
                  >
                    {accounts.map((acc) => (
                      <option key={acc.id} value={acc.id}>
                        {acc.display_name ? `${acc.display_name} (${acc.email_address})` : acc.email_address}
                      </option>
                    ))}
                  </select>
                </div>
              ) : (
                <div className="compose-from-display">
                  {accounts[0]?.email_address || 'Connected Outlook Mailbox'}
                </div>
              )}
            </div>

            {/* To Recipients */}
            <div className="compose-field">
              <label className="compose-label" htmlFor="composer-to">To</label>
              <input
                id="composer-to"
                type="text"
                className="compose-input"
                placeholder="carrier.booking@msc.com, dispatch@logistics.com"
                value={toInput}
                onChange={(e) => setToInput(e.target.value)}
                disabled={isSending}
              />
              <div className="compose-field-toggles">
                {!showCc && (
                  <button
                    type="button"
                    className="btn-toggle-field"
                    onClick={() => setShowCc(true)}
                  >
                    Cc
                  </button>
                )}
                {!showBcc && (
                  <button
                    type="button"
                    className="btn-toggle-field"
                    onClick={() => setShowBcc(true)}
                  >
                    Bcc
                  </button>
                )}
              </div>
            </div>

            {/* CC Recipients */}
            {showCc && (
              <div className="compose-field">
                <label className="compose-label" htmlFor="composer-cc">Cc</label>
                <input
                  id="composer-cc"
                  type="text"
                  className="compose-input"
                  placeholder="supervisor@freel.com"
                  value={ccInput}
                  onChange={(e) => setCcInput(e.target.value)}
                  disabled={isSending}
                />
              </div>
            )}

            {/* BCC Recipients */}
            {showBcc && (
              <div className="compose-field">
                <label className="compose-label" htmlFor="composer-bcc">Bcc</label>
                <input
                  id="composer-bcc"
                  type="text"
                  className="compose-input"
                  placeholder="archive@freel.com"
                  value={bccInput}
                  onChange={(e) => setBccInput(e.target.value)}
                  disabled={isSending}
                />
              </div>
            )}

            {/* Subject */}
            <div className="compose-field">
              <label className="compose-label" htmlFor="composer-subject">Subject</label>
              <input
                id="composer-subject"
                type="text"
                className="compose-input"
                placeholder="Booking Confirmation / Quotation / Cargo Dispatch..."
                value={subject}
                onChange={(e) => setSubject(e.target.value)}
                disabled={isSending}
              />
            </div>

            {/* Body */}
            <div className="compose-body-field">
              <textarea
                id="composer-body"
                className="compose-textarea"
                rows={10}
                placeholder="Type your freight correspondence here..."
                value={bodyText}
                onChange={(e) => setBodyText(e.target.value)}
                disabled={isSending}
              />
            </div>

            {/* Attachments List */}
            {attachments.length > 0 && (
              <div className="compose-attachments-list">
                <div className="text-xs font-semibold text-muted mb-1">
                  Attached Files ({attachments.length})
                </div>
                <div className="flex flex-wrap gap-2">
                  {attachments.map((att, index) => (
                    <div key={index} className="attachment-chip">
                      <Paperclip size={12} />
                      <span className="attachment-name" title={att.file_name}>
                        {att.file_name}
                      </span>
                      <span className="attachment-size">
                        ({(att.size_bytes / 1024).toFixed(0)} KB)
                      </span>
                      <button
                        type="button"
                        className="btn-remove-att"
                        onClick={() => removeAttachment(index)}
                        disabled={isSending}
                        title="Remove attachment"
                      >
                        <X size={12} />
                      </button>
                    </div>
                  ))}
                </div>
              </div>
            )}
          </div>

          {/* Footer Controls */}
          <div className="modal-footer justify-between">
            <div className="flex items-center gap-2">
              <input
                type="file"
                ref={fileInputRef}
                style={{ display: 'none' }}
                multiple
                onChange={handleFileChange}
                disabled={isSending}
              />
              <button
                type="button"
                className="btn btn-secondary btn-sm"
                onClick={() => fileInputRef.current?.click()}
                disabled={isSending}
              >
                <Paperclip size={13} />
                Attach Files
              </button>

              <button
                type="button"
                className="btn btn-secondary btn-sm"
                onClick={handleSaveDraft}
                disabled={isSending || isSavingDraft}
              >
                {isSavingDraft ? <Loader2 size={13} className="animate-spin" /> : <Save size={13} />}
                Save Draft
              </button>
            </div>

            <div className="flex gap-2">
              <button
                type="button"
                className="btn btn-secondary btn-sm"
                onClick={onClose}
                disabled={isSending}
              >
                Discard
              </button>
              <button
                type="submit"
                className="btn btn-primary btn-sm"
                disabled={isSending}
              >
                {isSending ? (
                  <>
                    <Loader2 size={13} className="animate-spin" />
                    Sending...
                  </>
                ) : (
                  <>
                    <Send size={13} />
                    Send Email
                  </>
                )}
              </button>
            </div>
          </div>
        </form>
      </div>
    </div>
  );
}
