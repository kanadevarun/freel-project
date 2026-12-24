// The same report numbers the server works out (internal/reports/repository.go),
// computed from in-browser records. Used by demo mode.
import { effectiveInvoiceStatus } from '../Finance/invoiceModel';

const DAY = 86400000;

export function periodStart(range, now = new Date()) {
  const d = new Date(now);
  switch (range) {
    case 'LAST_30D': return new Date(d.getTime() - 30 * DAY);
    case 'YTD': return new Date(d.getFullYear(), 0, 1);
    case 'LAST_12M': return new Date(d.getFullYear() - 1, d.getMonth(), d.getDate());
    default: return new Date(d.getTime() - 90 * DAY);
  }
}

const inPeriod = (date, start, end) => {
  if (!date) return false;
  const t = new Date(date).getTime();
  return !Number.isNaN(t) && t >= start.getTime() && t <= end.getTime();
};
const month = (date) => String(date || '').slice(0, 7);
const pct = (part, whole) => `${(whole ? (part / whole) * 100 : 0).toFixed(1)}%`;
const upper = (v) => String(v || '').toUpperCase();

function monthly(records, dateOf, valueOf, unit) {
  const by = new Map();
  records.forEach((r) => {
    const m = month(dateOf(r));
    const cur = by.get(m) || { value: 0, volume: 0 };
    cur.value += valueOf(r);
    cur.volume += 1;
    by.set(m, cur);
  });
  return [...by.entries()].sort(([a], [b]) => a.localeCompare(b))
    .map(([period, v]) => ({ period, value: v.value, volume: v.volume, unit }));
}

const NOT_REVENUE = new Set(['Draft', 'Pending Approval', 'Cancelled']);
const WON = new Set(['ACCEPTED', 'BOOKED', 'WON']);

export function buildReport(type, range, stores, now = new Date()) {
  const start = periodStart(range, now);
  const { shipments = [], invoices = [], quotations = [], rfqs = [], leads = [], contracts = [] } = stores;
  let metrics;
  let series;

  if (type === 'REVENUE_FINANCE') {
    const issued = invoices.filter((i) => !NOT_REVENUE.has(effectiveInvoiceStatus(i, now)));
    const dateOf = (i) => i.invoice_date || i.issue_date || i.created_at;
    const periodIssued = issued.filter((i) => inPeriod(dateOf(i), start, now));
    const currencies = [...new Set(issued.map((i) => upper(i.currency)).filter(Boolean))];
    const unit = currencies.length === 1 ? currencies[0] : currencies.length > 1 ? 'mixed currencies' : 'USD';
    const owed = (i) => Number(i.balance_due ?? i.balance ?? 0);
    const payments = invoices.flatMap((i) => i.payments || []).filter((p) => inPeriod(p.payment_date, start, now));
    const overdueDays = (i) => (i.due_date ? Math.floor((now - new Date(i.due_date)) / DAY) : -1);
    const bucket = (test) => issued.filter((i) => owed(i) > 0 && test(overdueDays(i))).reduce((a, i) => a + owed(i), 0);
    series = monthly(periodIssued, dateOf, (i) => Number(i.total_amount ?? i.amount ?? 0), unit);
    metrics = {
      currency: unit,
      total_invoiced_usd: periodIssued.reduce((a, i) => a + Number(i.total_amount ?? i.amount ?? 0), 0),
      total_collected_usd: payments.reduce((a, p) => a + Number(p.amount || 0), 0),
      outstanding_receivables_usd: issued.reduce((a, i) => a + owed(i), 0),
      total_invoices_issued: periodIssued.length,
      aging_buckets: {
        not_yet_due: bucket((d) => d <= 0),
        '0_30_days': bucket((d) => d >= 1 && d <= 30),
        '31_60_days': bucket((d) => d >= 31 && d <= 60),
        '61_90_days': bucket((d) => d >= 61 && d <= 90),
        '90_plus_days': bucket((d) => d > 90),
      },
    };
  } else if (type === 'COMMERCIAL_FUNNEL') {
    const pl = leads.filter((l) => inPeriod(l.created_at, start, now));
    const pr = rfqs.filter((r) => inPeriod(r.created_at, start, now));
    const pq = quotations.filter((q) => inPeriod(q.created_at, start, now));
    const won = pq.filter((q) => WON.has(upper(q.status)));
    const rfqLeadIds = new Set(rfqs.map((r) => String(r.lead_id)).filter((v) => v !== 'undefined' && v !== 'null'));
    const quotedRfqIds = new Set(quotations.map((q) => String(q.rfq_id)).filter((v) => v !== 'undefined' && v !== 'null'));
    const leadsWithRfq = pl.filter((l) => rfqLeadIds.has(String(l.id))).length;
    const rfqsWithQuote = pr.filter((r) => quotedRfqIds.has(String(r.id))).length;
    series = monthly(won, (q) => q.created_at, () => 1, 'won_quotes');
    metrics = {
      total_leads: pl.length,
      total_rfqs: pr.length,
      total_quotes: pq.length,
      total_won_quotes: won.length,
      leads_with_rfq: leadsWithRfq,
      rfqs_with_quote: rfqsWithQuote,
      lead_conversion_rate: pct(leadsWithRfq, pl.length),
      rfq_conversion_rate: pct(rfqsWithQuote, pr.length),
      overall_win_rate: pct(won.length, pq.length),
    };
  } else if (type === 'CONTRACT_COMPLIANCE') {
    const effective = (c) => (upper(c.status) === 'ACTIVE' && c.expiry_date && new Date(c.expiry_date) < new Date(now.toDateString()) ? 'EXPIRED' : upper(c.status));
    const live = contracts.filter((c) => !c.archived_at);
    const active = live.filter((c) => effective(c) === 'ACTIVE');
    const endsWithin = (days) => active.filter((c) => {
      if (!c.expiry_date) return false;
      const d = Math.floor((new Date(c.expiry_date) - new Date(now.toDateString())) / DAY);
      return d >= 0 && d <= days;
    }).length;
    series = monthly(contracts.filter((c) => inPeriod(c.created_at, start, now)), (c) => c.created_at, () => 1, 'contracts');
    metrics = {
      active_contracts: active.length,
      expiring_within_30d: endsWithin(30),
      expiring_within_60d: endsWithin(60),
      expiring_within_90d: endsWithin(90),
      expired_contracts: live.filter((c) => effective(c) === 'EXPIRED').length,
      compliance_reviews_completed: 0,
      high_risk_compliance_flags: 0,
    };
  } else {
    type = 'OPERATIONAL_VOLUME';
    const ps = shipments.filter((s) => inPeriod(s.created_at, start, now));
    const status = (s) => upper(s.status);
    const carriers = {};
    ps.forEach((s) => { const k = s.carrier_scac || 'UNKNOWN'; carriers[k] = (carriers[k] || 0) + 1; });
    series = monthly(ps, (s) => s.created_at, () => 1, 'shipments');
    metrics = {
      total_shipments: ps.length,
      in_transit: shipments.filter((s) => status(s) === 'IN_TRANSIT').length,
      delivered: shipments.filter((s) => status(s) === 'DELIVERED').length,
      with_problems: shipments.filter((s) => ['EXCEPTION', 'DELAYED'].includes(status(s))).length,
      on_time_delivery_rate: null,
      top_carriers: carriers,
    };
  }

  return {
    report_type: type,
    date_range: range,
    start_date: start.toISOString(),
    end_date: now.toISOString(),
    authoritative_metrics: metrics,
    historical_series: series,
    is_forecast_available: false,
    forecast_series: [],
    forecast_limitations: ['A forecast needs at least 3 months of records.'],
  };
}
