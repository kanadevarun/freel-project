/**
 * Pure helpers for the Today home page: they turn the mission-control
 * response into plain-language to-dos, set-up steps and labels.
 */

const plural = (n, one, many) => `${n} ${n === 1 ? one : many}`;

export function formatMoney(amount, currency = 'USD') {
  const value = Number(amount) || 0;
  try {
    return new Intl.NumberFormat(undefined, {
      style: 'currency',
      currency,
      maximumFractionDigits: value >= 1000 ? 0 : 2,
    }).format(value);
  } catch {
    return `${currency} ${value.toLocaleString()}`;
  }
}

export function formatDate(value) {
  if (!value) return '';
  const d = new Date(value);
  if (Number.isNaN(d.getTime())) return String(value);
  return d.toLocaleDateString(undefined, { day: 'numeric', month: 'short', year: 'numeric' });
}

/** Colour family for a shipment status. */
export function statusTone(status) {
  const s = String(status || '').toUpperCase();
  if (/DELAY|HOLD|EXCEPTION|FAIL|CANCEL/.test(s)) return 'danger';
  if (/DELIVER|ARRIV|COMPLETE|CLOSED/.test(s)) return 'success';
  if (/TRANSIT|SAIL|DEPART|MOVING/.test(s)) return 'info';
  return 'neutral';
}

/**
 * What the user should look at now, most urgent first. Each item links to the
 * page where they can act. Only areas the user can open are included.
 */
export function buildAttentionItems(data, can) {
  const stats = data?.stats || {};
  const ship = data?.shipment_status || {};
  const currency = data?.organization?.default_currency || 'USD';
  const items = [];

  if (can('SHIPMENTS', 'READ')) {
    if (ship.with_problems > 0) {
      items.push({
        key: 'problems', tone: 'danger', to: '/dashboard/shipments',
        title: `${plural(ship.with_problems, 'shipment has', 'shipments have')} a problem`,
        detail: 'Delays, missing documents or other issues to sort out.', cta: 'Fix',
      });
    }
    if (ship.delayed > 0) {
      items.push({
        key: 'delayed', tone: 'danger', to: '/dashboard/shipments',
        title: `${plural(ship.delayed, 'shipment is', 'shipments are')} delayed`,
        detail: 'Let your customers know and check the new arrival date.', cta: 'Review',
      });
    }
    if (ship.customs_hold > 0) {
      items.push({
        key: 'customs', tone: 'danger', to: '/dashboard/shipments',
        title: `${plural(ship.customs_hold, 'shipment is', 'shipments are')} held at customs`,
        detail: 'Documents or duty may be needed to release the cargo.', cta: 'Review',
      });
    }
  }

  if (can('FINANCE', 'READ') && stats.overdue_invoices > 0) {
    items.push({
      key: 'overdue', tone: 'danger', to: '/dashboard/invoices',
      title: `${plural(stats.overdue_invoices, 'invoice is', 'invoices are')} overdue`,
      detail: `${formatMoney(stats.overdue_amount, currency)} to collect.`, cta: 'Follow up',
    });
  }

  if (can('DOCUMENTS', 'READ') && stats.pending_approvals > 0) {
    items.push({
      key: 'approvals', tone: 'warning', to: '/dashboard/approvals',
      title: `${plural(stats.pending_approvals, 'approval is', 'approvals are')} waiting for you`,
      detail: null, cta: 'Approve',
    });
  }

  if (can('RFQS', 'READ') && stats.open_rfqs > 0) {
    items.push({
      key: 'rfqs', tone: 'warning', to: '/dashboard/rfqs',
      title: `${plural(stats.open_rfqs, 'enquiry is', 'enquiries are')} waiting for a quote`,
      detail: 'Customers are waiting on your price.', cta: 'Quote',
    });
  }

  if (can('LEADS', 'READ') && stats.open_leads > 0) {
    items.push({
      key: 'leads', tone: 'info', to: '/dashboard/leads',
      title: `${plural(stats.open_leads, 'new lead', 'new leads')} to follow up`,
      detail: null, cta: 'Open',
    });
  }

  return items;
}

/** Set-up checklist for new companies; null once the account is in use. */
export function buildSetupSteps(data, can) {
  const stats = data?.stats || {};
  const mod = data?.module_status || {};
  if (!stats.is_new_user) return null;

  const has = (key) => Boolean(mod[key]?.has_data);
  const steps = [
    { label: 'Add your first customer', to: '/dashboard/customers', done: has('customers'), module: 'COMPANIES' },
    { label: 'Connect your email inbox', to: '/dashboard/communications/accounts', done: false, module: 'SETTINGS' },
    { label: 'Create an enquiry (RFQ)', to: '/dashboard/rfqs', done: has('rfqs'), module: 'RFQS' },
    { label: 'Send a quote', to: '/dashboard/quotations', done: has('quotations'), module: 'OPPORTUNITIES' },
    { label: 'Book your first shipment', to: '/dashboard/shipments', done: has('shipments'), module: 'SHIPMENTS' },
  ].filter((s) => can(s.module, 'READ'));

  if (steps.length === 0) return null;
  return { steps, done: steps.filter((s) => s.done).length };
}
