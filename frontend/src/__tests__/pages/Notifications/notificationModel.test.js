import { describe, it, expect } from 'vitest';
import { buildAlerts, mergeAlerts, sourceLink, plainLabel } from '../../../pages/dashboard/Notifications/notificationModel';
import { effectiveInvoiceStatus } from '../../../pages/dashboard/Finance/invoiceModel';
import { asEnvelope } from '../../../services/notificationCenterService';

const now = new Date('2026-12-24T12:00:00Z');
const inv = (o) => ({ id: 1, invoice_number: 'INV-1', customer_name: 'Apex', currency: 'USD', status: 'Issued', total_amount: 100, balance_due: 100, due_date: '2026-12-01', ...o });

describe('notification alerts (mirror the server)', () => {
  it('raises an overdue alert only for invoices that are really overdue', () => {
    const alerts = buildAlerts({ invoices: [
      inv({ id: 1 }),                                    // 23 days late
      inv({ id: 2, status: 'Pending Approval' }),        // not issued yet
      inv({ id: 3, balance_due: 0 }),                    // paid
      inv({ id: 4, due_date: '2026-12-30' }),            // not due yet
    ] }, effectiveInvoiceStatus, now);
    expect(alerts.map((a) => a.source_record_id)).toEqual(['1']);
    expect(alerts[0]).toMatchObject({ severity: 'CRITICAL', is_escalated: true, delivery_status: 'ESCALATED' });
    expect(alerts[0].message).toContain('USD 100.00 is 23 days past due');
  });

  it('pending approvals and shipments with problems raise alerts; decided ones do not', () => {
    const alerts = buildAlerts({
      approvals: [{ id: 9, status: 'Pending', priority: 'HIGH', title: 'Discount', created_at: '2026-12-24T10:00:00Z' }, { id: 10, status: 'Approved', title: 'x', created_at: '2026-12-01' }],
      shipments: [{ id: 5, status: 'DELAYED', shipment_number: 'SH-5' }, { id: 6, status: 'IN_TRANSIT' }],
    }, effectiveInvoiceStatus, now);
    expect(alerts.map((a) => a.title)).toEqual(['Approval Required: Discount', 'Shipment delayed: SH-5']);
    expect(alerts[0].severity).toBe('HIGH');
    expect(alerts[1].action_url).toBe('/dashboard/shipments/5');
  });

  it('keeps read and dismissed choices while an alert lasts, and drops cleared ones', () => {
    const first = mergeAlerts([], buildAlerts({ invoices: [inv({ id: 1 }), inv({ id: 2 })] }, effectiveInvoiceStatus, now)).alerts;
    first[0].is_read = true;
    first[1].is_dismissed = true;
    const next = mergeAlerts(first, buildAlerts({ invoices: [inv({ id: 1 }), inv({ id: 2 }), inv({ id: 3, balance_due: 0 })] }, effectiveInvoiceStatus, now), 10).alerts;
    expect(next.map((a) => [a.id, a.is_read, a.is_dismissed])).toEqual([[first[0].id, true, false], [first[1].id, false, true]]);
    const paid = mergeAlerts(next, buildAlerts({ invoices: [inv({ id: 1, balance_due: 0 })] }, effectiveInvoiceStatus, now), 10).alerts;
    expect(paid).toEqual([]);
  });

  it('opens a shipment instead of the list, and labels codes plainly', () => {
    expect(sourceLink('/dashboard/shipments?id=12&tab=tracking')).toBe('/dashboard/shipments/12');
    expect(sourceLink('/dashboard/invoices?id=3')).toBe('/dashboard/invoices?id=3');
    expect(plainLabel('RECOMMENDATIONS')).toBe('Recommendations');
    expect(plainLabel('IN_PROGRESS')).toBe('In progress');
  });

  it('hands every service reply to the page as { data }', () => {
    expect(asEnvelope([1, 2])).toEqual({ data: [1, 2] });
    expect(asEnvelope({ total: 3 })).toEqual({ data: { total: 3 } });
    expect(asEnvelope({ data: [1], total_count: 1 })).toEqual({ data: [1], total_count: 1 });
  });
});
