// Shared approval rules, used by the Approvals page and by demo mode, so both
// behave like the backend (internal/approvals).

export function statusKey(status) {
  return String(status || '').trim().toUpperCase().replace(/\s+/g, '_');
}

const OPEN = new Set(['PENDING', 'PENDING_APPROVAL', 'IN_REVIEW', 'OVERDUE']);

export function isOpen(item) {
  return OPEN.has(statusKey(item?.status));
}

export function isReturned(item) {
  const k = statusKey(item?.status);
  return k === 'RETURNED_FOR_CHANGES' || k === 'RETURNED';
}

const LABELS = {
  PENDING: 'Waiting for decision',
  PENDING_APPROVAL: 'Waiting for decision',
  IN_REVIEW: 'Waiting for decision',
  OVERDUE: 'Overdue',
  RETURNED_FOR_CHANGES: 'Sent back for changes',
  RETURNED: 'Sent back for changes',
  APPROVED: 'Approved',
  REJECTED: 'Rejected',
  CANCELLED: 'Cancelled',
  EXPIRED: 'Expired',
  EXECUTING: 'Approved, running',
  COMPLETED: 'Approved, done',
  FAILED: 'Approved, action failed',
  PARTIALLY_COMPLETED: 'Approved, partly done',
  DRAFT: 'Draft',
};

export function statusLabel(status) {
  const k = statusKey(status);
  return LABELS[k] || (k ? k.charAt(0) + k.slice(1).toLowerCase().replace(/_/g, ' ') : 'Waiting for decision');
}

function startOfDay(d) {
  const x = new Date(d);
  x.setHours(0, 0, 0, 0);
  return x;
}

/** Days until the due date (negative when overdue); null with no due date. */
export function daysUntilDue(item, now = new Date()) {
  if (!item?.due_date) return null;
  const due = new Date(item.due_date);
  if (Number.isNaN(due.getTime())) return null;
  return Math.round((startOfDay(due) - startOfDay(now)) / 86400000);
}

export function isOverdue(item, now = new Date()) {
  const k = statusKey(item?.status);
  if (k === 'OVERDUE') return true;
  const days = daysUntilDue(item, now);
  return isOpen(item) && days !== null && days < 0;
}

export function dueText(item, now = new Date()) {
  if (!isOpen(item) && !isReturned(item)) return '';
  const days = daysUntilDue(item, now);
  if (days === null) return 'No due date';
  if (days < 0) return `Overdue by ${-days} day${-days === 1 ? '' : 's'}`;
  if (days === 0) return 'Due today';
  return `Due in ${days} day${days === 1 ? '' : 's'}`;
}

function sameName(a, b) {
  return Boolean(a && b) && String(a).trim().toLowerCase() === String(b).trim().toLowerCase();
}

export function isRequester(item, me = {}) {
  if (!item) return false;
  if (me.id && item.requested_by_id && Number(item.requested_by_id) === Number(me.id)) return true;
  return sameName(item.requested_by_name, me.name);
}

/** A request only someone else may approve (backend separation-of-duties rule). */
export function needsSecondPerson(item) {
  const risk = statusKey(item?.risk_level);
  const cat = statusKey(item?.category);
  return risk === 'HIGH_RISK' || risk === 'CRITICAL' || cat === 'FINANCE' || cat === 'COMMERCIAL';
}

/** Open requests the signed-in person can decide (not their own). */
export function needsMyDecision(item, me) {
  return isOpen(item) && !isRequester(item, me);
}

/**
 * Applies a decision with the backend's rules. Returns { error } or
 * { item } with the updated request.
 */
export function decide(item, action, { me = {}, reason = '', notes = '', now = new Date() } = {}) {
  const k = statusKey(item?.status);
  const at = now.toISOString();
  const decided = !isOpen(item) && !isReturned(item);
  switch (action) {
    case 'approve':
      if (k === 'EXPIRED') return { error: 'This request has expired.' };
      if (decided) return { error: 'This request has already been decided.' };
      if (isRequester(item, me) && needsSecondPerson(item)) {
        return { error: "You can't approve your own request. Ask another approver." };
      }
      return { item: { ...item, status: 'Approved', approved_by: me.name || '', approved_at: at, comments: notes || item.comments } };
    case 'reject':
      if (!String(reason).trim()) return { error: 'Add a reason.' };
      if (k === 'EXPIRED') return { error: 'This request has expired.' };
      if (decided) return { error: 'This request has already been decided.' };
      return { item: { ...item, status: 'Rejected', rejected_by: me.name || '', rejected_at: at, rejection_reason: reason, comments: notes || item.comments } };
    case 'return':
      if (!String(reason).trim()) return { error: 'Add a reason.' };
      if (k === 'EXPIRED') return { error: 'This request has expired.' };
      if (decided) return { error: 'This request has already been decided.' };
      return { item: { ...item, status: 'Returned for Changes', returned_by: me.name || '', returned_at: at, returned_reason: reason } };
    case 'cancel':
      if (decided) return { error: 'This request has already been decided.' };
      return { item: { ...item, status: 'Cancelled', cancelled_by: me.name || '', cancelled_at: at, comments: notes || item.comments } };
    default:
      return { error: 'Unknown action.' };
  }
}

function within7Days(value, now) {
  if (!value) return false;
  const t = new Date(value).getTime();
  return !Number.isNaN(t) && t >= now.getTime() - 7 * 86400000 && t <= now.getTime();
}

function weekActivity(n, what) {
  return n > 0 ? `${n} ${what} in the last 7 days` : '';
}

/** Card numbers, counted the way the backend counts them. */
export function approvalStats(list = [], now = new Date()) {
  const s = { pending: 0, approved: 0, rejected: 0, returned: 0, overdue: 0 };
  let created7 = 0;
  let approved7 = 0;
  let rejected7 = 0;
  for (const item of list) {
    const k = statusKey(item.status);
    if (OPEN.has(k) && k !== 'OVERDUE') s.pending += 1;
    if (k === 'APPROVED' || k === 'COMPLETED') s.approved += 1;
    if (k === 'REJECTED') s.rejected += 1;
    if (k === 'RETURNED_FOR_CHANGES' || k === 'RETURNED') s.returned += 1;
    if (k === 'OVERDUE' || k === 'EXPIRED' || isOverdue(item, now)) s.overdue += 1;
    if (within7Days(item.created_at, now)) created7 += 1;
    if (within7Days(item.approved_at, now)) approved7 += 1;
    if (within7Days(item.rejected_at, now)) rejected7 += 1;
  }
  return {
    ...s,
    pending_trend: weekActivity(created7, 'new'),
    approved_trend: weekActivity(approved7, 'approved'),
    rejected_trend: weekActivity(rejected7, 'rejected'),
  };
}
