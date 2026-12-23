import { describe, it, expect } from 'vitest';
import { applyInvoiceQuery, effectiveInvoiceStatus, invoiceDueLabel, invoiceKpis } from '../../../pages/dashboard/Finance/invoiceModel';

const now = new Date('2026-12-23T12:00:00');
const inv = (o) => ({ id: o.id || 1, currency: 'USD', total_amount: 100, paid_amount: 0, balance_due: 100, due_date: '2027-01-10', status: 'Issued', ...o });

describe('invoice status', () => {
  it('follows the money and the due date, like the backend', () => {
    expect(effectiveInvoiceStatus(inv({ status: 'Paid', due_date: '2026-11-30' }), now)).toBe('Overdue');
    expect(effectiveInvoiceStatus(inv({ paid_amount: 100, balance_due: 0 }), now)).toBe('Paid');
    expect(effectiveInvoiceStatus(inv({ paid_amount: 40, balance_due: 60 }), now)).toBe('Partially Paid');
    expect(effectiveInvoiceStatus(inv({ status: 'Draft', due_date: '2026-11-30' }), now)).toBe('Draft');
    expect(effectiveInvoiceStatus(inv({ status: 'Cancelled' }), now)).toBe('Cancelled');
  });

  it('describes the due date instead of a stored "30 days left"', () => {
    expect(invoiceDueLabel(inv({ due_date: '2026-11-30', days_left: '30 days left' }), now)).toBe('Overdue by 23 days');
    expect(invoiceDueLabel(inv({ due_date: '2026-12-24' }), now)).toBe('Due in 1 day');
    expect(invoiceDueLabel(inv({ status: 'Pending Approval' }), now)).toBe('Not issued yet');
  });

  it('cards add up from real amounts with no invented trends', () => {
    const list = [
      inv({ id: 1, due_date: '2026-11-30' }),
      inv({ id: 2, paid_amount: 40, balance_due: 60 }),
      inv({ id: 3, paid_amount: 100, balance_due: 0 }),
      inv({ id: 4, status: 'Cancelled' }),
    ];
    const k = invoiceKpis(list, [{ invoice_id: 3, amount: 100, payment_date: '2026-12-05' }, { invoice_id: 2, amount: 40, payment_date: '2026-11-02' }], now);
    expect(k.total_invoices).toMatchObject({ count: 3, display_amount: 'USD 300.00', trend: '' });
    expect(k.outstanding).toMatchObject({ count: 2, display_amount: 'USD 160.00' });
    expect(k.overdue).toMatchObject({ count: 1, display_amount: 'USD 100.00' });
    expect(k.paid_this_month).toMatchObject({ count: 1, display_amount: 'USD 100.00' });
  });

  it('filters by the shown status and pages', () => {
    const list = [inv({ id: 1, status: 'Paid', due_date: '2026-11-30' }), inv({ id: 2 }), inv({ id: 3 })];
    expect(applyInvoiceQuery(list, { status: 'Overdue' }, now).invoices.map((i) => i.id)).toEqual([1]);
    expect(applyInvoiceQuery(list, { status: 'Paid' }, now).total).toBe(0);
    expect(applyInvoiceQuery(list, { page: 2, pageSize: 2 }, now)).toMatchObject({ total: 3, invoices: [{ id: 3 }] });
  });
});
