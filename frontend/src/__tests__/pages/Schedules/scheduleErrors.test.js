import { describe, it, expect } from 'vitest';
import { friendlyScheduleError } from '../../../pages/dashboard/Schedules/scheduleErrors';

describe('friendlyScheduleError', () => {
  it('sends unreadable saved logins to carrier connections', () => {
    const e = friendlyScheduleError({ message: 'failed to decrypt carrier credentials', status: 400 }, 'msc');
    expect(e.title).toBe('Your MSC connection needs to be set up again');
    expect(e.action.to).toBe('/dashboard/settings/carrier-integrations');
  });

  it('explains a carrier that is not connected', () => {
    const e = friendlyScheduleError({ message: 'carrier integration not found', status: 404 }, 'one');
    expect(e.title).toBe("ONE isn't connected yet");
    expect(e.action).toBeDefined();
  });

  it('treats rejected logins as a settings problem', () => {
    expect(friendlyScheduleError({ message: 'x', status: 401 }, 'msc').title).toBe("MSC didn't accept your login");
  });

  it('says when a refresh is already running', () => {
    expect(friendlyScheduleError({ status: 409, message: 'sync already in progress' }, 'one').title)
      .toBe('ONE schedules are already updating');
  });

  it('asks to wait when rate limited', () => {
    expect(friendlyScheduleError({ status: 429 }, 'msc').title).toBe('MSC is busy');
  });

  it('hides technical text for timeouts and server errors', () => {
    const e = friendlyScheduleError({ message: 'upstream gateway timeout (HTTP 504)' }, 'msc');
    expect(e.title).toBe("Couldn't reach MSC");
    expect(e.message).not.toMatch(/gateway/);
    expect(e.action).toBeUndefined();
  });

  it("passes on the carrier's reason for a bad search", () => {
    const e = friendlyScheduleError({ message: 'placeOfReceipt must be a valid UN/LOCODE', status: 400 }, 'msc');
    expect(e.title).toBe('Please check your search');
    expect(e.message).toContain('UN/LOCODE');
  });
});
