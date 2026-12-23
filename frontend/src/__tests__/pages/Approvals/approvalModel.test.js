import { describe, it, expect } from 'vitest';
import { approvalStats, decide, dueText, needsMyDecision, statusLabel } from '../../../pages/dashboard/Approvals/approvalModel';

const now = new Date('2026-12-23T12:00:00Z');
const me = { id: 1, name: 'Varun Kanade' };
const mine = { id: 1, status: 'Pending', category: 'COMMERCIAL', requested_by_id: 1, requested_by_name: 'Varun Kanade' };
const theirs = { id: 2, status: 'Pending', category: 'OPERATIONS', requested_by_id: 2, requested_by_name: 'Priya Sharma' };

describe('approval rules', () => {
  it('blocks approving your own commercial or finance request', () => {
    expect(decide(mine, 'approve', { me, now }).error).toMatch(/own request/);
    expect(decide({ ...mine, category: 'DOCUMENTS' }, 'approve', { me, now }).item.status).toBe('Approved');
    expect(decide(theirs, 'approve', { me, now }).item).toMatchObject({ status: 'Approved', approved_by: 'Varun Kanade' });
  });

  it('needs a reason to reject or send back, and never decides twice', () => {
    expect(decide(theirs, 'reject', { me, now }).error).toBe('Add a reason.');
    const rejected = decide(theirs, 'reject', { me, reason: 'Too expensive', now }).item;
    expect(rejected.status).toBe('Rejected');
    expect(decide(rejected, 'approve', { me, now }).error).toMatch(/already been decided/);
    expect(decide(rejected, 'cancel', { me, now }).error).toMatch(/already been decided/);
    const back = decide(theirs, 'return', { me, reason: 'Add the invoice', now }).item;
    expect(back.status).toBe('Returned for Changes');
    expect(decide(back, 'approve', { me, now }).item.status).toBe('Approved');
  });

  it('"Needs my decision" means open and filed by someone else', () => {
    expect(needsMyDecision(theirs, me)).toBe(true);
    expect(needsMyDecision(mine, me)).toBe(false);
    expect(needsMyDecision({ ...theirs, status: 'Approved' }, me)).toBe(false);
  });

  it('due text comes from the due date, never a fixed "7 days left"', () => {
    expect(dueText({ status: 'Pending' }, now)).toBe('No due date');
    expect(dueText({ status: 'Pending', due_date: '2026-12-25' }, now)).toBe('Due in 2 days');
    expect(dueText({ status: 'Pending', due_date: '2026-12-23' }, now)).toBe('Due today');
    expect(dueText({ status: 'Pending', due_date: '2026-12-20' }, now)).toBe('Overdue by 3 days');
    expect(dueText({ status: 'Approved', due_date: '2026-12-20' }, now)).toBe('');
    expect(statusLabel('Returned for Changes')).toBe('Sent back for changes');
  });

  it('cards count real requests and trends are empty when nothing happened', () => {
    const s = approvalStats([
      theirs,
      { ...theirs, id: 3, due_date: '2026-12-01' },
      { status: 'Approved', approved_at: '2026-12-22T10:00:00Z' },
      { status: 'Rejected', rejected_at: '2026-11-01T10:00:00Z' },
      { status: 'Returned for Changes' },
    ], now);
    expect(s).toMatchObject({ pending: 2, approved: 1, rejected: 1, returned: 1, overdue: 1 });
    expect(s.approved_trend).toBe('1 approved in the last 7 days');
    expect(s.rejected_trend).toBe('');
    expect(approvalStats([], now)).toMatchObject({ pending: 0, pending_trend: '', approved_trend: '' });
  });
});
