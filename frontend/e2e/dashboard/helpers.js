import { expect } from '@playwright/test';

export const BACKEND_URL = process.env.BACKEND_URL || 'http://localhost:8080';

/** Which mode this project runs in: 'demo' or 'live'. */
export function modeOf(testInfo) {
  return testInfo.project.metadata?.mode || 'demo';
}

/** Fail fast, with a plain message, when the live project runs without a backend. */
export async function requireBackend(request) {
  let ok = false;
  try {
    const res = await request.get(`${BACKEND_URL}/health`, { timeout: 5000 });
    ok = res.ok();
  } catch {
    ok = false;
  }
  if (!ok) throw new Error(`The live tests need the Go backend at ${BACKEND_URL}. Start it first.`);
}

/**
 * Sign in the way a person would.
 * demo: the "1-Click Review Access" button on the login page.
 * live: the local dev token for org 2 (only accepted when APP_ENV is development/test).
 */
export async function signIn(page, mode) {
  if (mode === 'demo') {
    await page.goto('/login', { waitUntil: 'domcontentloaded' });
    await page.evaluate(() => {
      localStorage.clear();
      sessionStorage.setItem('lhq_splash_shown', 'true');
    });
    await page.goto('/login', { waitUntil: 'domcontentloaded' });
    await page.getByRole('button', { name: /1-Click Review Access/i }).click();
    await page.waitForURL(/\/dashboard/);
    return;
  }
  await page.goto('/login', { waitUntil: 'domcontentloaded' });
  await page.evaluate(() => {
    localStorage.clear();
    localStorage.setItem('freel_access_token', 'test-token-org2');
    localStorage.setItem('freel_id_token', 'test-token-org2');
    localStorage.setItem('freel_session_user', JSON.stringify({
      user: { id: 1, email: 'qa-e2e@freel.internal', full_name: 'QA Admin', first_name: 'QA', last_name: 'Admin' },
      org: { id: 2, name: 'QA Org' },
      memberRole: { name: 'SUPER_ADMIN', display_name: 'Super Admin', permissions: ['*'] },
    }));
    sessionStorage.setItem('lhq_splash_shown', 'true');
  });
}

/** Collect uncaught page errors so a test can assert the page never crashed. */
export function watchCrashes(page) {
  const errors = [];
  page.on('pageerror', (err) => errors.push(err.message));
  return errors;
}

/** Wait until loading skeletons are gone and the network is quiet. */
export async function settle(page) {
  await page.waitForLoadState('networkidle').catch(() => {});
  await expect(page.locator('[class*="skeleton"]')).toHaveCount(0, { timeout: 15000 });
}

/** Read the number shown in a tab or card. */
export async function countIn(locator) {
  const text = (await locator.innerText()).replace(/,/g, '');
  const m = text.match(/(\d+)/);
  return m ? Number(m[1]) : NaN;
}

/** The page itself must not scroll sideways (tables may scroll inside their own box). */
export async function expectNoPageOverflow(page) {
  const overflow = await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
  expect(overflow, 'page scrolls sideways').toBeLessThanOrEqual(1);
}
