// Plain-language status rules for quotations, shared by the Quotations page
// and demo mode so both behave like the backend.

export const STATUS_LABELS = {
  DRAFT: 'Draft',
  READY_FOR_REVIEW: 'Waiting for approval',
  PENDING_APPROVAL: 'Waiting for approval',
  APPROVED: 'Approved',
  CHANGES_REQUESTED: 'Changes requested',
  SENT: 'Sent',
  VIEWED: 'Viewed by customer',
  ACCEPTED: 'Accepted',
  DECLINED: 'Declined',
  REJECTED: 'Declined',
  EXPIRED: 'Expired',
  CANCELLED: 'Cancelled',
};

export function statusLabel(status) {
  if (!status) return '—';
  const key = String(status).toUpperCase();
  if (STATUS_LABELS[key]) return STATUS_LABELS[key];
  const words = key.toLowerCase().replace(/_/g, ' ');
  return words.charAt(0).toUpperCase() + words.slice(1);
}

// Tabs in workflow order. `status` is what the list API is asked for.
export const QUOTATION_TABS = [
  { label: 'All', status: 'ALL', countKey: 'total_quotations' },
  { label: 'Draft', status: 'DRAFT', countKey: 'draft_count' },
  { label: 'Waiting for approval', status: 'READY_FOR_REVIEW', countKey: 'ready_for_review_count' },
  { label: 'Changes requested', status: 'CHANGES_REQUESTED', countKey: 'changes_requested_count' },
  { label: 'Approved', status: 'APPROVED', countKey: 'approved_count' },
  { label: 'Sent', status: 'SENT', countKey: 'sent_count' },
  { label: 'Viewed', status: 'VIEWED', countKey: 'viewed_count' },
  { label: 'Accepted', status: 'ACCEPTED', countKey: 'accepted_count' },
  { label: 'Declined', status: 'DECLINED', countKey: 'declined_count' },
  { label: 'Expired', status: 'EXPIRED', countKey: 'expired_count' },
  { label: 'Cancelled', status: 'CANCELLED', countKey: 'cancelled_count' },
];

/** Does a quote belong to the tab for `status`? DECLINED also covers the old REJECTED. */
export function matchesQuotationStatus(quote, status) {
  if (!status || status === 'ALL') return true;
  const s = String(quote?.status || '').toUpperCase();
  const want = String(status).toUpperCase();
  if (want === 'DECLINED' || want === 'REJECTED') return s === 'DECLINED' || s === 'REJECTED';
  if (want === 'READY_FOR_REVIEW') return s === 'READY_FOR_REVIEW' || s === 'PENDING_APPROVAL';
  return s === want;
}

/** A quote stays valid for the whole of its last day. */
export function isPastValidity(validUntil, now = new Date()) {
  if (!validUntil) return false;
  const d = String(validUntil).slice(0, 10);
  const today = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}-${String(now.getDate()).padStart(2, '0')}`;
  return d < today;
}

/** Quotes with the customer whose validity ended become Expired, as on the server. */
export function shouldAutoExpire(quote, now = new Date()) {
  const s = String(quote?.status || '').toUpperCase();
  return (s === 'SENT' || s === 'VIEWED') && isPastValidity(quote?.valid_until, now);
}

/** Summary counts for every tab, from a full list of quotes. */
export function quotationSummary(quotes = []) {
  const count = (status) => quotes.filter((q) => matchesQuotationStatus(q, status)).length;
  return {
    total_quotations: quotes.length,
    draft_count: count('DRAFT'),
    ready_for_review_count: count('READY_FOR_REVIEW'),
    approved_count: count('APPROVED'),
    changes_requested_count: count('CHANGES_REQUESTED'),
    sent_count: count('SENT'),
    viewed_count: count('VIEWED'),
    accepted_count: count('ACCEPTED'),
    declined_count: count('DECLINED'),
    rejected_count: quotes.filter((q) => String(q.status).toUpperCase() === 'REJECTED').length,
    expired_count: count('EXPIRED'),
    cancelled_count: count('CANCELLED'),
  };
}

/**
 * The buttons for a quote's next step. `needsReason` actions ask for a short
 * reason before they run.
 */
export function nextActions(status) {
  switch (String(status || '').toUpperCase()) {
    case 'DRAFT':
    case 'CHANGES_REQUESTED':
      return [
        { id: 'submit', label: 'Submit for approval', primary: true },
        { id: 'cancel', label: 'Cancel quote', needsReason: true, danger: true },
      ];
    case 'READY_FOR_REVIEW':
    case 'PENDING_APPROVAL':
      return [
        { id: 'approve', label: 'Approve', primary: true },
        { id: 'changes', label: 'Ask for changes', needsReason: true },
        { id: 'cancel', label: 'Cancel quote', needsReason: true, danger: true },
      ];
    case 'APPROVED':
      return [
        { id: 'send', label: 'Mark as sent to customer', primary: true },
        { id: 'cancel', label: 'Cancel quote', needsReason: true, danger: true },
      ];
    case 'SENT':
    case 'VIEWED':
      return [
        { id: 'accept', label: 'Customer accepted', primary: true },
        { id: 'decline', label: 'Customer declined', needsReason: true },
        { id: 'cancel', label: 'Cancel quote', needsReason: true, danger: true },
      ];
    default:
      return [];
  }
}

/** One line telling the user where the quote stands and what comes next. */
export function nextStepHint(status) {
  switch (String(status || '').toUpperCase()) {
    case 'DRAFT':
      return 'Add the charges, then submit it for approval.';
    case 'CHANGES_REQUESTED':
      return 'Make the requested changes, then submit it for approval again.';
    case 'READY_FOR_REVIEW':
    case 'PENDING_APPROVAL':
      return 'A manager needs to approve this quote before it goes to the customer.';
    case 'APPROVED':
      return 'Approved. Send the PDF to the customer, then mark it as sent.';
    case 'SENT':
    case 'VIEWED':
      return 'With the customer. Record their answer when you hear back.';
    case 'ACCEPTED':
      return 'The customer accepted. Turn it into a booking to start the shipment.';
    case 'DECLINED':
    case 'REJECTED':
      return 'The customer declined this quote.';
    case 'EXPIRED':
      return 'The validity date passed before the customer replied.';
    case 'CANCELLED':
      return 'This quote was cancelled.';
    default:
      return '';
  }
}

const PAYMENT_TERMS = {
  PREPAID: 'Prepaid',
  COLLECT: 'Collect',
  NET_15: 'Net 15',
  NET_30: 'Net 30',
  NET_60: 'Net 60',
  DUE_ON_RECEIPT: 'Due on receipt',
  CUSTOM: 'Custom terms',
};

export function formatPaymentTerms(terms) {
  if (!terms) return '';
  const key = String(terms).toUpperCase().replace(/^NET(\d+)$/, 'NET_$1');
  return PAYMENT_TERMS[key] || terms;
}

/** The backend's own message when it has one, else a plain fallback. */
export function quotationErrorMessage(err, fallback = 'That did not work. Please try again.') {
  const fromBody = err?.details?.error?.message || err?.response?.data?.error?.message;
  if (typeof fromBody === 'string' && fromBody.trim()) return fromBody;
  if (typeof err?.details?.error === 'string' && err.details.error.trim()) return err.details.error;
  const msg = err?.message;
  if (typeof msg === 'string' && msg.trim() && !/^An (unexpected )?error occurred/i.test(msg)) return msg;
  return fallback;
}
