// Invoice payment state, the same rule as the backend (internal/invoices/status.go):
// Paid, Partially Paid and Overdue follow from the amounts and the due date.
// Draft, Pending Approval and Cancelled are kept as saved.

const WORKFLOW = new Set(['Draft', 'Pending Approval', 'Cancelled']);

const num = (v) => Number(v || 0);
const totalOf = (inv) => num(inv.total_amount ?? inv.amount);
const paidOf = (inv) => num(inv.paid_amount ?? inv.amountPaid);
const balanceOf = (inv) => {
  if (inv.balance_due !== undefined && inv.balance_due !== null) return num(inv.balance_due);
  if (inv.balance !== undefined && inv.balance !== null) return num(inv.balance);
  return Math.max(0, totalOf(inv) - paidOf(inv));
};

function startOfDay(d) {
  const x = new Date(d);
  x.setHours(0, 0, 0, 0);
  return x;
}

function daysUntil(due, now) {
  if (!due) return null;
  const t = new Date(due);
  if (Number.isNaN(t.getTime())) return null;
  return Math.round((startOfDay(t) - startOfDay(now)) / 86400000);
}

export function effectiveInvoiceStatus(inv, now = new Date()) {
  if (WORKFLOW.has(inv?.status)) return inv.status;
  const days = daysUntil(inv?.due_date, now);
  if (totalOf(inv) > 0 && balanceOf(inv) <= 0.005) return 'Paid';
  if (days !== null && days < 0) return 'Overdue';
  if (paidOf(inv) > 0) return 'Partially Paid';
  return 'Issued';
}

export function invoiceDueLabel(inv, now = new Date()) {
  const status = effectiveInvoiceStatus(inv, now);
  if (status === 'Paid' || status === 'Cancelled') return status;
  if (status === 'Draft' || status === 'Pending Approval') return 'Not issued yet';
  const days = daysUntil(inv?.due_date, now);
  if (days === null) return 'No due date';
  if (days < 0) return `Overdue by ${-days} day${-days === 1 ? '' : 's'}`;
  if (days === 0) return 'Due today';
  return `Due in ${days} day${days === 1 ? '' : 's'}`;
}

/** The invoice as the list should show it today. */
export function withEffectiveStatus(inv, now = new Date()) {
  return { ...inv, status: effectiveInvoiceStatus(inv, now), days_left: invoiceDueLabel(inv, now) };
}

function money(prefix, val) {
  const short = val >= 1e6 ? `${(val / 1e6).toFixed(2)}M` : val >= 1000 ? `${(val / 1000).toFixed(2)}K` : val.toFixed(2);
  return { amount: `${prefix}${val.toFixed(2)}`, display_amount: `${prefix}${short}` };
}

/** Card numbers, counted like the backend's GetKPIStats. */
export function invoiceKpis(list = [], payments = [], now = new Date()) {
  const live = list.filter((inv) => inv.status !== 'Cancelled');
  const currencies = [...new Set(live.map((inv) => String(inv.currency || '').toUpperCase()).filter(Boolean))];
  const prefix = currencies.length === 1 ? `${currencies[0]} ` : currencies.length > 1 ? 'Mixed currencies ' : 'USD ';
  const card = (sum, count) => ({ ...money(prefix, sum), count, label: `${count} invoice${count === 1 ? '' : 's'}`, trend: '' });

  const open = live.filter((inv) => ['Issued', 'Partially Paid', 'Overdue'].includes(effectiveInvoiceStatus(inv, now)));
  const overdue = live.filter((inv) => effectiveInvoiceStatus(inv, now) === 'Overdue');
  const monthStart = new Date(now.getFullYear(), now.getMonth(), 1);
  const liveIds = new Set(live.map((inv) => String(inv.id)));
  const thisMonth = payments.filter((p) => liveIds.has(String(p.invoice_id)) && new Date(p.payment_date) >= monthStart);

  return {
    total_invoices: card(live.reduce((a, inv) => a + totalOf(inv), 0), live.length),
    outstanding: card(open.reduce((a, inv) => a + balanceOf(inv), 0), open.length),
    paid_this_month: card(thisMonth.reduce((a, p) => a + num(p.amount), 0), new Set(thisMonth.map((p) => String(p.invoice_id))).size),
    overdue: card(overdue.reduce((a, inv) => a + balanceOf(inv), 0), overdue.length),
  };
}

/** Status, search and paging, as the backend list does them. */
export function applyInvoiceQuery(list = [], { status = '', search = '', page = 1, pageSize = 10 } = {}, now = new Date()) {
  const q = String(search || '').trim().toLowerCase();
  const rows = list
    .map((inv) => withEffectiveStatus(inv, now))
    .filter((inv) => !status || status === 'All' || inv.status === status)
    .filter((inv) => !q || [inv.invoice_number, inv.customer_name, inv.shipment_number, inv.route]
      .some((v) => String(v || '').toLowerCase().includes(q)));
  const size = Math.max(1, Number(pageSize) || 10);
  const p = Math.max(1, Number(page) || 1);
  return { invoices: rows.slice((p - 1) * size, p * size), total: rows.length };
}
