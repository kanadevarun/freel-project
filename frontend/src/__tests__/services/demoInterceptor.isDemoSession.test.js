import { describe, it, expect, afterEach, vi } from 'vitest';
import { isDemoSession } from '../../services/demoInterceptor';

const originalLocation = window.location;

function setHostname(hostname) {
  Object.defineProperty(window, 'location', {
    configurable: true,
    value: { ...originalLocation, hostname },
  });
}

afterEach(() => {
  Object.defineProperty(window, 'location', { configurable: true, value: originalLocation });
  vi.unstubAllEnvs();
});

describe('isDemoSession', () => {
  it('is off for a logged-out visitor on a real host', () => {
    setHostname('app.logisticshq.in');
    expect(isDemoSession()).toBe(false);
  });

  it('is off for a real JWT session on production', () => {
    setHostname('app.logisticshq.in');
    localStorage.setItem('freel_access_token', 'eyJhbGciOiJSUzI1NiJ9.real.jwt');
    localStorage.setItem('freel_session_user', JSON.stringify({ email: 'demo.review@customer.com' }));
    expect(isDemoSession()).toBe(false);
  });

  it('is on for the mock demo login token', () => {
    setHostname('app.logisticshq.in');
    localStorage.setItem('freel_access_token', 'test-token');
    expect(isDemoSession()).toBe(true);
  });

  it('is off for local dev bypass tokens that hit the real backend', () => {
    setHostname('localhost');
    localStorage.setItem('freel_access_token', 'test-token-org2');
    expect(isDemoSession()).toBe(false);
  });

  it('is on for preview hosts with no backend', () => {
    setHostname('freel-project-abc.vercel.app');
    expect(isDemoSession()).toBe(true);
  });

  it('does not treat look-alike hosts as preview hosts', () => {
    setHostname('vercel.app.attacker.com');
    expect(isDemoSession()).toBe(false);
  });

  it('honours VITE_DEMO_MODE overrides', () => {
    setHostname('app.logisticshq.in');
    vi.stubEnv('VITE_DEMO_MODE', 'true');
    expect(isDemoSession()).toBe(true);

    vi.stubEnv('VITE_DEMO_MODE', 'false');
    setHostname('freel-project-abc.vercel.app');
    localStorage.setItem('freel_access_token', 'test-token');
    expect(isDemoSession()).toBe(false);
  });
});
