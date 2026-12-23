import { describe, it, expect, vi, beforeEach } from 'vitest';

vi.mock('../../services/api', () => ({ default: { post: vi.fn() } }));

import api from '../../services/api';
import { joinWaitlist, isValidEmail } from '../../services/waitlistService';

describe('waitlistService', () => {
  beforeEach(() => vi.mocked(api.post).mockReset());

  it('validates email addresses', () => {
    expect(isValidEmail('ops@forwarder.in')).toBe(true);
    expect(isValidEmail('not-an-email')).toBe(false);
    expect(isValidEmail('')).toBe(false);
  });

  it('rejects an invalid email without calling the API', async () => {
    await expect(joinWaitlist({ email: 'nope', pageTitle: 'Airport Directory' })).rejects.toMatchObject({ code: 'INVALID_EMAIL' });
    expect(api.post).not.toHaveBeenCalled();
  });

  it('stores the sign-up as a tagged demo request naming the page', async () => {
    vi.mocked(api.post).mockResolvedValue({ id: 42 });
    await joinWaitlist({ email: '  Ops@Forwarder.in ', pageTitle: 'Airport Directory', pagePath: '/reference/airports' });

    expect(api.post).toHaveBeenCalledTimes(1);
    const [path, payload] = vi.mocked(api.post).mock.calls[0];
    expect(path).toBe('/api/v1/demo-requests');
    expect(payload).toMatchObject({
      email: 'ops@forwarder.in',
      full_name: 'ops',
      services: 'WAITLIST',
    });
    expect(payload.company_name).toBeTruthy();
    expect(payload.message).toContain('Airport Directory');
    expect(payload.message).toContain('/reference/airports');
  });
});
