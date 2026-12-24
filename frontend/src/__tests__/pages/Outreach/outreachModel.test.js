import { describe, it, expect } from 'vitest';
import { cleanActivity, launchProblem, stepProblem, outreachAnalytics, isOverdue } from '../../../pages/dashboard/Outreach/outreachModel';

describe('outreach rules (mirror the server)', () => {
  it('refuses a blank activity and fills in sensible defaults', () => {
    expect(cleanActivity({}).error).toMatch(/what kind of activity/);
    expect(cleanActivity({ activity_type: 'CALL', subject: '  ' }).error).toMatch(/subject/);
    const { activity } = cleanActivity({ activity_type: ' call ', subject: 'Intro' });
    expect(activity).toMatchObject({ activity_type: 'CALL', status: 'PENDING', priority: 'MEDIUM' });
  });

  it('refuses a lead from another company', () => {
    expect(cleanActivity({ activity_type: 'CALL', subject: 'x', lead_id: 9 }, new Set([1])).error).toMatch(/not found in your company/);
    expect(cleanActivity({ activity_type: 'CALL', subject: 'x', lead_id: 1 }, new Set([1])).error).toBeUndefined();
  });

  it('only launches a draft or paused campaign with steps and leads', () => {
    const draft = { status: 'DRAFT' };
    expect(launchProblem(draft, [], [])).toMatch(/at least one step/);
    expect(launchProblem(draft, [{}], [])).toMatch(/at least one lead/);
    expect(launchProblem(draft, [{}], [{}])).toBeNull();
    expect(launchProblem({ status: 'ACTIVE' }, [{}], [{}])).toMatch(/Only draft or paused/);
  });

  it('needs a subject or message on each step', () => {
    expect(stepProblem({})).toMatch(/subject or message/);
    expect(stepProblem({ subject: 'Hi', delay_days: -1 })).toMatch(/negative/);
    expect(stepProblem({ body: 'Hello' })).toBeNull();
  });

  it('counts each activity once: an overdue one is not also pending', () => {
    const now = new Date('2026-12-24T12:00:00Z');
    const acts = [
      { id: 1, status: 'PENDING', activity_type: 'CALL', scheduled_at: '2026-12-20T10:00:00Z', lead_id: 1 },
      { id: 2, status: 'PENDING', activity_type: 'EMAIL', scheduled_at: '2026-12-30T10:00:00Z', lead_id: 1 },
      { id: 3, status: 'COMPLETED', activity_type: 'MEETING', lead_id: 2 },
    ];
    expect(isOverdue(acts[0], now)).toBe(true);
    const a = outreachAnalytics({ campaigns: [{ status: 'ACTIVE' }, { status: 'PAUSED' }], activities: acts, audienceLeadIds: [1, 1, 2] }, now);
    expect(a).toMatchObject({ status_pending: 1, status_overdue: 1, status_completed: 1, active_campaigns: 1, active_prospects: 2, engaged_prospects: 2 });
    expect(a.status_pending + a.status_in_progress + a.status_overdue + a.status_completed).toBe(acts.length);
    expect(a.upcoming_followups.map((x) => x.id)).toEqual([2]);
  });
});
