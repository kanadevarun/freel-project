import { describe, it, expect } from 'vitest';
import { buildReport, periodStart } from '../../../pages/dashboard/Reports/reportModel';

const now = new Date('2026-12-24T12:00:00');

describe('report numbers', () => {
  it('counts only shipments created in the period and never invents an on-time rate', () => {
    const shipments = [
      { id: 1, created_at: '2026-12-10', status: 'IN_TRANSIT' },
      { id: 2, created_at: '2026-10-01', status: 'EXCEPTION' },
    ];
    const r30 = buildReport('OPERATIONAL_VOLUME', 'LAST_30D', { shipments }, now);
    const r12 = buildReport('OPERATIONAL_VOLUME', 'LAST_12M', { shipments }, now);
    expect(r30.authoritative_metrics.total_shipments).toBe(1);
    expect(r12.authoritative_metrics.total_shipments).toBe(2);
    expect(r12.authoritative_metrics.with_problems).toBe(1);
    expect(r12.authoritative_metrics.on_time_delivery_rate).toBeNull();
  });

  it('revenue skips drafts and cancelled invoices, and aging adds up to what is owed', () => {
    const invoices = [
      { id: 1, invoice_date: '2026-12-01', due_date: '2026-11-30', total_amount: 100, paid_amount: 0, balance_due: 100, status: 'Issued', currency: 'USD' },
      { id: 2, invoice_date: '2026-12-01', due_date: '2027-01-30', total_amount: 50, paid_amount: 20, balance_due: 30, status: 'Issued', currency: 'USD', payments: [{ amount: 20, payment_date: '2026-12-05' }] },
      { id: 3, invoice_date: '2026-12-01', total_amount: 999, balance_due: 999, status: 'Draft', currency: 'USD' },
      { id: 4, invoice_date: '2026-12-01', total_amount: 999, balance_due: 999, status: 'Cancelled', currency: 'USD' },
    ];
    const m = buildReport('REVENUE_FINANCE', 'LAST_90D', { invoices }, now).authoritative_metrics;
    expect(m.total_invoiced_usd).toBe(150);
    expect(m.total_collected_usd).toBe(20);
    expect(m.outstanding_receivables_usd).toBe(130);
    const aging = Object.values(m.aging_buckets).reduce((a, b) => a + b, 0);
    expect(aging).toBe(130);
    expect(m.aging_buckets['0_30_days']).toBe(100);
  });

  it('conversion rates never pass 100%', () => {
    const rfqs = [{ id: 1, created_at: '2026-12-01' }];
    const quotations = [1, 2, 3].map((i) => ({ id: i, rfq_id: 1, created_at: '2026-12-02', status: i === 1 ? 'ACCEPTED' : 'DECLINED' }));
    const m = buildReport('COMMERCIAL_FUNNEL', 'LAST_90D', { rfqs, quotations, leads: [] }, now).authoritative_metrics;
    expect(m.rfq_conversion_rate).toBe('100.0%');
    expect(m.overall_win_rate).toBe('33.3%');
  });

  it('a contract past its expiry date counts as expired', () => {
    const contracts = [
      { id: 1, status: 'ACTIVE', expiry_date: '2026-12-01' },
      { id: 2, status: 'ACTIVE', expiry_date: '2027-01-10' },
    ];
    const m = buildReport('CONTRACT_COMPLIANCE', 'LAST_90D', { contracts }, now).authoritative_metrics;
    expect(m).toMatchObject({ active_contracts: 1, expired_contracts: 1, expiring_within_30d: 1 });
  });

  it('works out period starts', () => {
    expect(periodStart('YTD', now).getMonth()).toBe(0);
    expect(Math.round((now - periodStart('LAST_30D', now)) / 86400000)).toBe(30);
  });
});
