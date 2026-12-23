import { describe, it, expect } from 'vitest';
import { buildAttentionItems, buildSetupSteps, statusTone } from '../../../pages/dashboard/Home/todayHomeModel';

const canAll = () => true;
const canOnly = (perms) => (m, a) => perms.includes(`${m}:${a}`);

const sample = {
  organization: { default_currency: 'USD' },
  stats: { open_rfqs: 2, pending_approvals: 1, overdue_invoices: 3, overdue_amount: 4500, open_leads: 0 },
  shipment_status: { delayed: 1, customs_hold: 0, with_problems: 2 },
};

describe('buildAttentionItems', () => {
  it('lists urgent problems first, in plain words', () => {
    const items = buildAttentionItems(sample, canAll);
    expect(items.map((i) => i.key)).toEqual(['problems', 'delayed', 'overdue', 'approvals', 'rfqs']);
    expect(items[0].title).toBe('2 shipments have a problem');
    expect(items[1].title).toBe('1 shipment is delayed');
    expect(items.find((i) => i.key === 'rfqs').title).toBe('2 enquiries are waiting for a quote');
    expect(items.find((i) => i.key === 'overdue').detail).toContain('4,500');
  });

  it('skips areas the user cannot open', () => {
    const items = buildAttentionItems(sample, canOnly(['RFQS:READ']));
    expect(items.map((i) => i.key)).toEqual(['rfqs']);
  });

  it('is empty when nothing needs attention', () => {
    expect(buildAttentionItems({ stats: {}, shipment_status: {} }, canAll)).toEqual([]);
  });
});

describe('buildSetupSteps', () => {
  it('returns nothing once the account is in use', () => {
    expect(buildSetupSteps({ stats: { is_new_user: false } }, canAll)).toBeNull();
  });

  it('counts finished steps for a new company', () => {
    const res = buildSetupSteps({
      stats: { is_new_user: true },
      module_status: { customers: { has_data: true }, rfqs: { has_data: false } },
    }, canAll);
    expect(res.steps).toHaveLength(5);
    expect(res.done).toBe(1);
  });
});

describe('statusTone', () => {
  it('maps statuses to colours', () => {
    expect(statusTone('IN_TRANSIT')).toBe('info');
    expect(statusTone('DELAYED')).toBe('danger');
    expect(statusTone('DELIVERED')).toBe('success');
    expect(statusTone('BOOKED')).toBe('neutral');
  });
});
