// Builds the Home page reply for demo mode from the demo's own records, in the
// same shape and with the same rules as the server (backend/internal/dashboard).
// It used to be a fixed object with invented figures (a 94.2% on-time rate,
// 19 won RFQs, $15,850 owed) and alerts about shipments that do not exist.
import { effectiveInvoiceStatus } from '../pages/dashboard/Finance/invoiceModel';

const DAY = 86400000;
const upper = (v) => String(v || '').toUpperCase();
const sameId = (a, b) => a != null && b != null && String(a) === String(b);
const ymd = (d) => (d ? new Date(d).toISOString().slice(0, 10) : '');
const dayMonthYear = (d) =>
  d ? new Date(d).toLocaleDateString('en-GB', { day: '2-digit', month: 'short', year: 'numeric', timeZone: 'UTC' }) : 'Not set';
const pct = (reached, total) => (total ? Math.round((reached / total) * 1000) / 10 : 0);
const money = (cur, amount) => `${cur || ''} ${Number(amount || 0).toFixed(2)}`.trim();

export function relativeTime(date, now = new Date()) {
  if (!date) return '';
  const diff = now - new Date(date);
  if (diff < 3600000) return 'Just now';
  if (diff < DAY) return `${Math.floor(diff / 3600000)}h ago`;
  if (diff < 30 * DAY) return `${Math.floor(diff / DAY)}d ago`;
  return `${Math.floor(diff / (30 * DAY))}mo ago`;
}

const CLOSED_RFQ = ['STAGE_WON', 'STAGE_LOST', 'WON', 'LOST', 'CANCELLED', 'CLOSED'];
const ACTIVE_QUOTE = ['DRAFT', 'READY_FOR_REVIEW', 'CHANGES_REQUESTED', 'APPROVED', 'SENT', 'VIEWED'];
const FINISHED_SHIPMENT = ['DELIVERED', 'CANCELLED', 'CLOSED'];

export function shipmentStatusWords(status) {
  const map = {
    BOOKING_PENDING: 'Booking pending',
    BOOKED: 'Booked',
    DEPARTED: 'Departed',
    ON_BOARD: 'Departed',
    IN_TRANSIT: 'In transit',
    ARRIVED: 'Arrived',
    DELIVERED: 'Delivered',
    CUSTOMS_HOLD: 'Held at customs',
    EXCEPTION: 'Needs attention',
    DELAYED: 'Delayed',
  };
  const s = upper(status);
  if (map[s]) return map[s];
  const w = s.toLowerCase().replaceAll('_', ' ');
  return w ? w[0].toUpperCase() + w.slice(1) : 'Not set';
}

function shipmentCounts(shipments) {
  const c = { in_transit: 0, delivered: 0, delayed: 0, customs_hold: 0, booked: 0, total: shipments.length };
  for (const s of shipments) {
    const st = upper(s.status);
    if (st.includes('TRANSIT') || st === 'DEPARTED' || st === 'ON_BOARD') c.in_transit++;
    else if (st.includes('DELIVER')) c.delivered++;
    else if (st.includes('DELAY')) c.delayed++;
    else if (st.includes('CUSTOM') || st.includes('HOLD') || st.includes('EXCEPTION')) c.customs_hold++;
    else if (st.includes('BOOK')) c.booked++;
  }
  return c;
}

export function buildDemoMissionControl(stores, now = new Date()) {
  const {
    customers = [], leads = [], rfqs = [], quotations = [], bookings = [], shipments = [],
    invoices = [], approvals = [], contracts = [], documents = [], outreach = [], org = {},
  } = stores;
  const currency = org.default_currency || 'USD';

  const invStatus = invoices.map((i) => ({ inv: i, status: effectiveInvoiceStatus(i, now) }));
  const owed = invStatus.filter((x) => ['Issued', 'Partially Paid', 'Overdue'].includes(x.status));
  const overdue = invStatus.filter((x) => x.status === 'Overdue');
  const sum = (list) => Math.round(list.reduce((a, x) => a + Number(x.inv.balance_due || 0), 0) * 100) / 100;
  const pending = approvals.filter((a) => upper(a.status) === 'PENDING');
  const activeShipments = shipments.filter((s) => !FINISHED_SHIPMENT.includes(upper(s.status)));
  const activeContracts = contracts.filter((c) => upper(c.status) === 'ACTIVE');

  const stats = {
    total_customers: customers.length,
    open_leads: leads.filter((l) => !['CONVERTED', 'LOST'].includes(upper(l.status))).length,
    total_leads: leads.length,
    open_rfqs: rfqs.filter((r) => !CLOSED_RFQ.includes(upper(r.stage))).length,
    total_rfqs: rfqs.length,
    active_quotations: quotations.filter(
      (q) => ACTIVE_QUOTE.includes(upper(q.status)) && (!q.valid_until || ymd(q.valid_until) >= ymd(now)),
    ).length,
    total_quotations: quotations.length,
    active_bookings: bookings.filter((b) => !['CANCELLED', 'COMPLETED'].includes(upper(b.status))).length,
    total_bookings: bookings.length,
    active_shipments: activeShipments.length,
    total_shipments: shipments.length,
    pending_approvals: pending.length,
    total_invoices: invoices.length,
    outstanding_invoices: owed.length,
    outstanding_amount: sum(owed),
    overdue_invoices: overdue.length,
    overdue_amount: sum(overdue),
    paid_this_month: 0,
    total_revenue: invoices.reduce((a, i) => a + Number(i.paid_amount || 0), 0),
    is_new_user: false,
    is_operational: true,
    account_maturity: 'MATURE',
  };

  // Share of one stage's records that reached the next, as on the server.
  const pipeline = {
    leads_count: leads.length,
    rfqs_count: rfqs.length,
    quotations_count: quotations.length,
    bookings_count: bookings.length,
    shipments_count: shipments.length,
    leads_to_rfqs_conv: pct(leads.filter((l) => l.rfq_id || rfqs.some((r) => sameId(r.lead_id, l.id))).length, leads.length),
    rfqs_to_quotes_conv: pct(rfqs.filter((r) => quotations.some((q) => sameId(q.rfq_id, r.id))).length, rfqs.length),
    quotes_to_bookings_conv: pct(
      quotations.filter(
        (q) => q.converted_booking_id || bookings.some((b) => sameId(b.quote_id, q.id) || sameId(b.source_quotation_id, q.id)),
      ).length,
      quotations.length,
    ),
    bookings_to_shipments_conv: pct(
      bookings.filter((b) => shipments.some((s) => sameId(s.booking_id, b.id) || sameId(s.source_booking_id, b.id))).length,
      bookings.length,
    ),
  };

  const shipmentItems = activeShipments.slice(0, 6).map((s) => ({
    id: s.id,
    shipment_no: s.shipment_number || s.shipment_no || `SH-${s.id}`,
    customer: s.customer_name || '',
    origin: s.origin_code || s.origin || '',
    destination: s.destination_code || s.destination || '',
    carrier: s.carrier_name || s.carrier || '',
    status: upper(s.status),
    status_display: shipmentStatusWords(s.status),
    mode: '',
    eta: s.eta ? dayMonthYear(s.eta) : 'Not set',
    eta_date: ymd(s.eta),
  }));

  const attention = [];
  const problemShipments = shipments.filter((s) => ['EXCEPTION', 'DELAYED', 'CUSTOMS_HOLD'].includes(upper(s.status)));
  if (problemShipments.length) {
    const s = problemShipments[0];
    attention.push({
      id: `crit_shipment_exception_${s.id}`, urgency: 'CRITICAL', priority: 'CRITICAL', category: 'Shipments', module: 'shipments',
      title: 'Shipment needs attention',
      explanation: `${problemShipments.length} shipment(s) delayed, held or with a problem, starting with ${s.shipment_number || s.id}.`,
      count: problemShipments.length, source_reference: s.shipment_number, source_entity_id: s.id,
      action_url: `/dashboard/shipments/${s.id}`, action_label: 'Open shipment', age_text: relativeTime(s.updated_at, now),
    });
  }
  if (pending.length) {
    attention.push({
      id: 'crit_pending_approvals', urgency: 'CRITICAL', priority: 'CRITICAL', category: 'Approvals', module: 'approvals',
      title: 'Approvals waiting', explanation: `${pending.length} request(s) waiting for a decision.`,
      count: pending.length, source_reference: pending[0].title, action_url: '/dashboard/approvals', action_label: 'Review approvals',
    });
  }
  if (overdue.length) {
    const curs = new Set(overdue.map((x) => x.inv.currency || currency));
    const owedText = curs.size > 1 ? 'in several currencies' : money([...curs][0], sum(overdue));
    attention.push({
      id: `crit_overdue_invoices_${overdue[0].inv.id}`, urgency: 'CRITICAL', priority: 'CRITICAL', category: 'Finance', module: 'invoices',
      title: 'Customer invoice is overdue',
      explanation: `${overdue.length} invoice(s) past their due date, ${owedText} still owed.`,
      count: overdue.length, source_reference: overdue[0].inv.invoice_number, source_entity_id: overdue[0].inv.id,
      action_url: '/dashboard/invoices?primary_tab=ALL&status=Overdue', action_label: 'Review Invoices', age_text: 'Overdue',
    });
  }
  const waitingRfqs = rfqs.filter((r) => !CLOSED_RFQ.includes(upper(r.stage)) && !quotations.some((q) => sameId(q.rfq_id, r.id)));
  if (waitingRfqs.length) {
    attention.push({
      id: 'imp_rfqs_waiting', urgency: 'IMPORTANT', priority: 'IMPORTANT', category: 'Sales', module: 'rfqs',
      title: 'RFQs waiting for a quote', explanation: `${waitingRfqs.length} RFQ(s) have no quotation yet.`,
      count: waitingRfqs.length, source_reference: waitingRfqs[0].rfq_number, source_entity_id: waitingRfqs[0].id,
      action_url: `/dashboard/rfqs/${waitingRfqs[0].id}`, action_label: 'Prepare quote',
    });
  }
  const soon = activeContracts.filter((c) => {
    const end = new Date(c.expiry_date || c.end_date);
    return !Number.isNaN(end.getTime()) && end >= now && end - now <= 30 * DAY;
  });
  if (soon.length) {
    attention.push({
      id: 'imp_contracts_expiring', urgency: 'IMPORTANT', priority: 'IMPORTANT', category: 'Contracts', module: 'contracts',
      title: 'Contracts ending soon', explanation: `${soon.length} contract(s) end within 30 days.`,
      count: soon.length, source_reference: soon[0].contract_number, action_url: '/dashboard/contracts', action_label: 'Review contracts',
    });
  }
  const newLeads = leads.filter((l) => upper(l.status) === 'NEW');
  if (newLeads.length) {
    attention.push({
      id: 'info_new_leads', urgency: 'INFORMATIONAL', priority: 'INFORMATIONAL', category: 'Sales', module: 'leads',
      title: 'New customer inquiries', explanation: `${newLeads.length} new lead(s) to qualify.`,
      count: newLeads.length, source_reference: newLeads[0].company_name || newLeads[0].name, action_url: '/dashboard/leads', action_label: 'View Leads',
    });
  }
  for (const a of attention) a.subtitle = a.explanation;

  const activity = [
    ...quotations.map((q) => ({
      t: q.created_at, id: `quote_${q.id}`, type: 'QUOTATION', title: `Quotation ${q.quotation_number} created`,
      subtitle: `For ${q.customer_name || 'No customer set'} • ${money(q.currency || currency, q.total_amount)}`, action_url: '/dashboard/quotations',
    })),
    ...invStatus.map(({ inv, status }) => ({
      t: inv.created_at || inv.issue_date, id: `inv_${inv.id}`, type: 'INVOICE', title: `Invoice ${inv.invoice_number} (${status})`,
      subtitle: `Customer: ${inv.customer_name || 'Not set'} • Amount: ${money(inv.currency || currency, inv.total_amount)}`,
      action_url: `/dashboard/invoices?id=${inv.id}`,
    })),
  ]
    .filter((a) => a.t)
    .sort((a, b) => new Date(b.t) - new Date(a.t))
    .slice(0, 8)
    .map(({ t, ...a }) => ({ ...a, timestamp: relativeTime(t, now) }));

  const reminders = activeContracts
    .map((c) => ({ c, end: c.expiry_date || c.end_date }))
    .filter(({ end }) => end && new Date(end) >= now)
    .sort((a, b) => new Date(a.end) - new Date(b.end))
    .slice(0, 3)
    .map(({ c, end }) => ({
      id: `contract_rem_${c.id}`, type: 'CONTRACT_EXPIRY', title: `Contract ${c.contract_number} expires`,
      subtitle: `Party: ${c.party_name || c.customer_name || 'Not set'} • ${c.title || ''}`.replace(/ • $/, ''),
      due_text: dayMonthYear(end), due_date: ymd(end), action_url: '/dashboard/contracts',
    }));

  const recentInvoices = [...invStatus]
    .sort((a, b) => new Date(b.inv.created_at || 0) - new Date(a.inv.created_at || 0))
    .slice(0, 4)
    .map(({ inv, status }) => ({
      id: inv.id, invoice_number: inv.invoice_number, customer_name: inv.customer_name, total_amount: Number(inv.total_amount || 0),
      balance_due: Number(inv.balance_due || 0), status, due_date: ymd(inv.due_date), created_at: inv.created_at,
      age_text: relativeTime(inv.created_at, now),
    }));

  const count = (total, active) => ({ total_count: total, active_count: active, has_data: total > 0 });
  return {
    stats,
    pipeline,
    shipment_status: shipmentCounts(shipments),
    invoice_summary: {
      outstanding_amount: stats.outstanding_amount,
      overdue_amount: stats.overdue_amount,
      paid_this_month_amount: 0,
      recent_invoices: recentInvoices,
    },
    approval_queue: [],
    pending_approvals: pending.slice(0, 5).map((a) => ({
      id: a.id, title: a.title, status: a.status, priority: a.priority, created_at: a.created_at, age_text: relativeTime(a.created_at, now),
    })),
    attention_items: attention,
    recent_shipments: shipmentItems,
    active_shipments: shipmentItems,
    recent_documents: documents.slice(0, 3).map((d) => ({
      id: d.id, document_name: d.file_name || d.document_name || d.name, document_type: d.document_type || 'PDF',
      reference: d.reference || '', uploaded_at: d.created_at,
    })),
    recent_activity: activity,
    upcoming_reminders: reminders,
    module_status: {
      customers: count(customers.length, customers.length),
      leads: count(leads.length, stats.open_leads),
      rfqs: count(rfqs.length, stats.open_rfqs),
      quotations: count(quotations.length, stats.active_quotations),
      bookings: count(bookings.length, stats.active_bookings),
      shipments: count(shipments.length, activeShipments.length),
      documents: count(documents.length, documents.length),
      approvals: count(approvals.length, pending.length),
      invoices: count(invoices.length, owed.length),
      outreach: count(outreach.length, outreach.filter((c) => upper(c.status) === 'ACTIVE').length),
      contracts: count(contracts.length, activeContracts.length),
    },
    organization: { id: org.id, name: org.name, default_currency: currency, default_timezone: org.default_timezone || 'UTC' },
    ai_status: {},
    date_range: { preset: 'LAST_7D', label: 'Last 7 days', has_data_in_period: true },
  };
}
