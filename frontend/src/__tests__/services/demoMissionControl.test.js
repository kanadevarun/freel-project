import { describe, it, expect } from 'vitest';
import { buildDemoMissionControl, shipmentStatusWords } from '../../services/demoMissionControl';

const now = new Date('2026-12-24T12:00:00Z');
const stores = {
  leads: [{ id: 1, status: 'NEW' }, { id: 2, status: 'CONVERTED' }],
  rfqs: [
    { id: 10, stage: 'STAGE_WON', lead_id: 2, rfq_number: 'R-10' },
    { id: 11, stage: 'STAGE_RFQ_CREATED', rfq_number: 'R-11' },
  ],
  quotations: [
    { id: 20, rfq_id: 10, status: 'ACCEPTED', valid_until: '2027-01-30', total_amount: 100, currency: 'EUR', quotation_number: 'Q-20', created_at: '2026-12-20T00:00:00Z' },
    { id: 21, rfq_id: 10, status: 'SENT', valid_until: '2026-12-01', total_amount: 50, currency: 'USD', quotation_number: 'Q-21', created_at: '2026-12-21T00:00:00Z' },
  ],
  bookings: [{ id: 30, quote_id: 20, status: 'CONFIRMED' }],
  shipments: [
    { id: 40, booking_id: 30, status: 'EXCEPTION', shipment_number: 'SH-40', eta: '2026-12-30T00:00:00Z' },
    { id: 41, status: 'DELIVERED', shipment_number: 'SH-41' },
    { id: 42, status: 'ARRIVED', shipment_number: 'SH-42' },
  ],
  invoices: [
    { id: 50, invoice_number: 'I-50', status: 'Paid', total_amount: 300, paid_amount: 0, balance_due: 300, due_date: '2026-12-01', currency: 'USD' },
    { id: 51, invoice_number: 'I-51', status: 'Pending Approval', total_amount: 200, paid_amount: 0, balance_due: 200, due_date: '2026-12-01', currency: 'USD' },
    { id: 52, invoice_number: 'I-52', status: 'Issued', total_amount: 80, paid_amount: 0, balance_due: 80, due_date: '2027-01-10', currency: 'USD' },
  ],
  approvals: [{ id: 60, status: 'Pending', title: 'Discount' }, { id: 61, status: 'Approved' }],
  org: { id: 1, name: 'Demo', default_currency: 'INR' },
};

describe('buildDemoMissionControl', () => {
  const r = buildDemoMissionControl(stores, now);

  it('counts invoices with the Invoices page rule', () => {
    // "Paid" with nothing paid and past due is overdue; awaiting approval is not owed yet.
    expect(r.stats.outstanding_invoices).toBe(2);
    expect(r.stats.outstanding_amount).toBe(380);
    expect(r.stats.overdue_invoices).toBe(1);
    expect(r.stats.overdue_amount).toBe(300);
    expect(r.invoice_summary.recent_invoices.find((i) => i.id === 50).status).toBe('Overdue');
  });

  it('counts open RFQs, active quotes and shipments correctly', () => {
    expect(r.stats.open_rfqs).toBe(1);
    expect(r.stats.active_quotations).toBe(0); // the SENT quote has expired
    expect(r.stats.active_shipments).toBe(2);
    expect(r.active_shipments.map((s) => s.id)).toEqual([40, 42]);
    expect(r.shipment_status).toMatchObject({ in_transit: 0, delivered: 1, customs_hold: 1, total: 3 });
  });

  it('works out conversion from real links, never over 100%', () => {
    expect(r.pipeline.leads_to_rfqs_conv).toBe(50);
    expect(r.pipeline.rfqs_to_quotes_conv).toBe(50);
    expect(r.pipeline.quotes_to_bookings_conv).toBe(50);
    expect(r.pipeline.bookings_to_shipments_conv).toBe(100);
  });

  it('raises only alerts the records support', () => {
    const ids = r.attention_items.map((a) => a.module);
    expect(ids).toEqual(['shipments', 'approvals', 'invoices', 'rfqs', 'leads']);
    expect(r.attention_items.find((a) => a.module === 'invoices').explanation).toBe('1 invoice(s) past their due date, USD 300.00 still owed.');
  });

  it('uses the company currency and real amounts in activity', () => {
    expect(r.organization.default_currency).toBe('INR');
    expect(r.recent_activity.find((a) => a.id === 'quote_20').subtitle).toContain('EUR 100.00');
    expect(r.active_shipments[1].eta).toBe('Not set');
  });

  it('describes shipment statuses in words', () => {
    expect(shipmentStatusWords('CUSTOMS_HOLD')).toBe('Held at customs');
    expect(shipmentStatusWords('SOMETHING_NEW')).toBe('Something new');
  });
});
