// One set of rules for document review status, shared by the cards, the status
// filter and the badges. A document nobody has reviewed is never "verified".
const GROUPS = {
  VERIFIED: 'VERIFIED',
  APPROVED: 'VERIFIED',
  ISSUED: 'VERIFIED',
  REQUIRES_ATTENTION: 'ATTENTION',
  EXCEPTION: 'ATTENTION',
  REJECTED: 'ATTENTION',
};

const LABELS = {
  PENDING_VERIFICATION: 'Waiting for review',
  PENDING: 'Waiting for review',
  DRAFT: 'Draft',
  ISSUED: 'Issued',
  VERIFIED: 'Verified',
  APPROVED: 'Approved',
  REQUIRES_ATTENTION: 'Needs attention',
  EXCEPTION: 'Needs attention',
  REJECTED: 'Rejected',
};

/** 'VERIFIED' | 'PENDING' | 'ATTENTION' */
export function statusGroup(doc) {
  if (doc?.discrepancy_count > 0) return 'ATTENTION';
  return GROUPS[String(doc?.status || '').toUpperCase()] || 'PENDING';
}

export function statusLabel(status) {
  const s = String(status || '').toUpperCase();
  return LABELS[s] || (s ? s.replace(/_/g, ' ').toLowerCase().replace(/^\w/, (c) => c.toUpperCase()) : 'Waiting for review');
}

export function countByStatus(docs) {
  const out = { total: docs.length, pending: 0, verified: 0, attention: 0 };
  for (const d of docs) {
    const g = statusGroup(d);
    if (g === 'VERIFIED') out.verified += 1;
    else if (g === 'ATTENTION') out.attention += 1;
    else out.pending += 1;
  }
  return out;
}
