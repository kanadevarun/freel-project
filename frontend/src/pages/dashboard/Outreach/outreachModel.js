// Outreach rules shared by demo mode and tests. They mirror the backend
// (internal/outreach/bl.go) so demo mode behaves like the real server.

export const ACTIVITY_TYPES = ['EMAIL', 'CALL', 'FOLLOW_UP', 'MEETING', 'OTHER'];
export const ACTIVITY_STATUSES = ['PENDING', 'IN_PROGRESS', 'COMPLETED'];
export const PRIORITIES = ['LOW', 'MEDIUM', 'HIGH'];

const up = (v) => String(v ?? '').trim().toUpperCase();

/**
 * Checks and normalises an activity. Returns { error } or { activity }.
 * `knownLeadIds` is the set of the company's own lead ids.
 */
export function cleanActivity(payload = {}, knownLeadIds = new Set()) {
  const activity = {
    ...payload,
    activity_type: up(payload.activity_type),
    subject: String(payload.subject ?? '').trim(),
    status: up(payload.status) || 'PENDING',
    priority: up(payload.priority) || 'MEDIUM',
  };
  if (!ACTIVITY_TYPES.includes(activity.activity_type)) {
    return { error: 'Choose what kind of activity this is (email, call, follow-up, meeting or other).' };
  }
  if (!activity.subject) return { error: 'Add a subject for the activity.' };
  if (!ACTIVITY_STATUSES.includes(activity.status)) return { error: 'Status must be pending, in progress or completed.' };
  if (!PRIORITIES.includes(activity.priority)) return { error: 'Priority must be low, medium or high.' };
  if (activity.lead_id && !knownLeadIds.has(Number(activity.lead_id))) {
    return { error: 'That lead or customer was not found in your company.' };
  }
  return { activity };
}

/** Why a campaign can't launch, or null when it can. */
export function launchProblem(campaign, steps = [], audience = []) {
  if (!campaign) return 'Campaign not found.';
  if (campaign.status !== 'DRAFT' && campaign.status !== 'PAUSED') return 'Only draft or paused campaigns can be launched.';
  if (steps.length === 0) return 'Add at least one step to the campaign before launching it.';
  if (audience.length === 0) return 'Add at least one lead to the campaign before launching it.';
  return null;
}

/** Why a sequence step can't be saved, or null. */
export function stepProblem(step = {}) {
  if (!String(step.subject ?? '').trim() && !String(step.body ?? '').trim()) return 'Add a subject or message for this step.';
  if (Number(step.delay_days) < 0) return "Wait days can't be negative.";
  return null;
}

/** Overdue = past its scheduled time and not finished (same as the server). */
export function isOverdue(a, now = new Date()) {
  if (a.status === 'OVERDUE') return true;
  return (a.status === 'PENDING' || a.status === 'IN_PROGRESS') && a.scheduled_at && new Date(a.scheduled_at) < now;
}

/** The dashboard numbers, built the way the server builds them. */
export function outreachAnalytics({ campaigns = [], activities = [], audienceLeadIds = [] } = {}, now = new Date()) {
  const open = (a) => a.status === 'PENDING' || a.status === 'IN_PROGRESS';
  const today = now.toISOString().slice(0, 10);
  const byType = (t) => activities.filter((a) => a.activity_type === t).length;
  const notOverdue = (a) => !isOverdue(a, now);
  const sorted = [...activities].sort((a, b) => String(b.created_at).localeCompare(String(a.created_at)));
  return {
    active_outreach: activities.filter(open).length,
    due_today: activities.filter((a) => open(a) && String(a.scheduled_at || '').slice(0, 10) === today).length,
    overdue: activities.filter((a) => isOverdue(a, now)).length,
    completed: activities.filter((a) => a.status === 'COMPLETED').length,
    opportunities_created: 0,
    active_campaigns: campaigns.filter((c) => c.status === 'ACTIVE').length,
    active_prospects: new Set(audienceLeadIds).size,
    engaged_prospects: new Set(activities.filter((a) => a.lead_id).map((a) => Number(a.lead_id))).size,
    replies_count: 0,
    type_email: byType('EMAIL'),
    type_call: byType('CALL'),
    type_followup: byType('FOLLOW_UP'),
    type_meeting: byType('MEETING'),
    type_other: byType('OTHER'),
    status_pending: activities.filter((a) => a.status === 'PENDING' && notOverdue(a)).length,
    status_in_progress: activities.filter((a) => a.status === 'IN_PROGRESS' && notOverdue(a)).length,
    status_completed: activities.filter((a) => a.status === 'COMPLETED').length,
    status_overdue: activities.filter((a) => isOverdue(a, now)).length,
    upcoming_followups: activities
      .filter((a) => open(a) && notOverdue(a) && a.scheduled_at)
      .sort((a, b) => String(a.scheduled_at).localeCompare(String(b.scheduled_at)))
      .slice(0, 10),
    recent_activities: sorted.slice(0, 20),
    overdue_items: activities.filter((a) => isOverdue(a, now)),
  };
}
