// Small helpers for the notification page, kept out of the page file.

// Older shipment alerts link to the list with ?id=, which the list ignores;
// open the shipment itself instead.
export function sourceLink(url = '') {
  const m = String(url).match(/^\/dashboard\/shipments\?id=(\d+)/);
  return m ? `/dashboard/shipments/${m[1]}` : url;
}

// "RECOMMENDATIONS" -> "Recommendations", "IN_PROGRESS" -> "In progress".
export function plainLabel(code = '') {
  const s = String(code || '').replace(/_/g, ' ').toLowerCase().trim();
  return s ? s.charAt(0).toUpperCase() + s.slice(1) : '';
}

const HOUR = 3600 * 1000;

/**
 * The alerts the server raises, worked out from records (used by demo mode):
 * - an invoice whose effective status is Overdue (critical and escalated at 14+ days),
 * - a pending approval (high when high priority or risk, critical after 48 hours),
 * - a shipment marked EXCEPTION or DELAYED.
 * Each alert has a stable `dedup_key`, so read/acknowledged state can be kept
 * while the alert lasts, and it disappears once its record is fine again.
 */
export function buildAlerts({ invoices = [], approvals = [], shipments = [] } = {}, effectiveInvoiceStatus, now = new Date()) {
  const out = [];
  for (const inv of invoices) {
    if (effectiveInvoiceStatus(inv, now) !== 'Overdue') continue;
    const days = Math.floor((now - new Date(inv.due_date)) / (24 * HOUR));
    const balance = Number(inv.balance_due ?? inv.total_amount ?? 0).toFixed(2);
    out.push({
      dedup_key: `INVOICES:INVOICE:${inv.id}:OVERDUE_INVOICE_RISK`,
      source_module: 'INVOICES', source_record_type: 'INVOICE', source_record_id: String(inv.id),
      notification_type: 'OVERDUE_INVOICE_RISK',
      title: `Overdue Invoice: ${inv.invoice_number} (${inv.customer_name || 'customer'})`,
      message: `Balance of ${[inv.currency, balance].filter(Boolean).join(' ')} is ${days} days past due. Collection review recommended.`,
      severity: days >= 14 ? 'CRITICAL' : 'HIGH', priority: 'HIGH',
      is_escalated: days >= 14, escalation_level: days >= 14 ? 1 : 0,
      action_url: `/dashboard/invoices?id=${inv.id}`,
      created_at: inv.due_date,
    });
  }
  for (const a of approvals) {
    if (String(a.status).toLowerCase() !== 'pending') continue;
    const hours = (now - new Date(a.created_at)) / HOUR;
    let severity = a.priority === 'HIGH' || ['HIGH', 'CRITICAL'].includes(a.risk_level) ? 'HIGH' : 'MEDIUM';
    if (hours >= 48) severity = 'CRITICAL';
    out.push({
      dedup_key: `APPROVALS:APPROVAL:${a.id}:PENDING_APPROVAL`,
      source_module: 'APPROVALS', source_record_type: 'APPROVAL', source_record_id: String(a.id),
      notification_type: 'PENDING_APPROVAL',
      title: `Approval Required: ${a.title}`,
      message: `A ${a.type || 'approval'} request submitted by ${a.requested_by_name || 'a teammate'} needs your review.`,
      severity, priority: a.priority || 'MEDIUM',
      is_escalated: hours >= 48, escalation_level: hours >= 48 ? 1 : 0,
      action_url: `/dashboard/approvals?id=${a.id}`,
      created_at: a.created_at,
    });
  }
  for (const s of shipments) {
    const status = String(s.status || '').toUpperCase();
    if (!['EXCEPTION', 'DELAYED'].includes(status)) continue;
    const ref = s.shipment_number || s.reference || `#${s.id}`;
    out.push({
      dedup_key: `SHIPMENTS:SHIPMENT:${s.id}:CRITICAL_SHIPMENT_EXCEPTION`,
      source_module: 'SHIPMENTS', source_record_type: 'SHIPMENT', source_record_id: String(s.id),
      notification_type: 'CRITICAL_SHIPMENT_EXCEPTION',
      title: status === 'DELAYED' ? `Shipment delayed: ${ref}` : `Shipment problem: ${ref}`,
      message: s.exception_reason || s.status_reason || (status === 'DELAYED' ? 'The shipment is running late.' : 'The shipment has an open problem.'),
      severity: status === 'EXCEPTION' ? 'CRITICAL' : 'HIGH', priority: 'HIGH',
      is_escalated: false, escalation_level: 0,
      action_url: `/dashboard/shipments/${s.id}`,
      created_at: s.updated_at || s.created_at,
    });
  }
  return out.map((n) => ({ ...n, action_required: true, status: 'ACTIVE', delivery_status: n.is_escalated ? 'ESCALATED' : 'DELIVERED' }));
}

/**
 * Keeps the person's read/acknowledged/snoozed/dismissed choices for alerts
 * that still apply, adds new ones, and drops alerts whose record is fine now.
 */
export function mergeAlerts(previous = [], fresh = [], nextId = 1) {
  const byKey = new Map(previous.filter((n) => n.dedup_key).map((n) => [n.dedup_key, n]));
  let id = nextId;
  const merged = fresh.map((n) => {
    const old = byKey.get(n.dedup_key);
    if (old) return { ...n, id: old.id, is_read: old.is_read, is_acknowledged: old.is_acknowledged, is_snoozed: old.is_snoozed, is_dismissed: old.is_dismissed, acknowledged_by: old.acknowledged_by, delivery_status: old.is_acknowledged ? 'ACKNOWLEDGED' : old.is_snoozed ? 'SNOOZED' : n.delivery_status };
    return { ...n, id: id++, is_read: false, is_acknowledged: false, is_snoozed: false, is_dismissed: false };
  });
  return { alerts: merged, nextId: id };
}
