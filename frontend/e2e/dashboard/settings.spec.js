import { test, expect } from '@playwright/test';
import { modeOf, requireBackend, signIn, watchCrashes, settle, expectNoPageOverflow, BACKEND_URL } from './helpers';

test.beforeEach(async ({ page, request }, testInfo) => {
  const mode = modeOf(testInfo);
  if (mode === 'live') await requireBackend(request);
  await signIn(page, mode);
});

const PAGES = ['company-profile', 'workspace', 'users', 'roles', 'audit-logs', 'external-integrations', 'carrier-integrations', 'email-settings', 'subscription'];

test.describe('Settings', () => {
  test('every settings page opens without crashing', async ({ page }) => {
    const crashes = watchCrashes(page);
    for (const p of PAGES) {
      await page.goto(`/dashboard/settings/${p}`);
      await settle(page);
      // The Subscription page crashed in demo mode ("usage?.find is not a function").
      await expect(page.locator('main'), p).not.toContainText(/Something went wrong|NaN|\[object Object\]/);
    }
    expect(crashes).toEqual([]);
  });

  test('roles have permissions and show plain names', async ({ page }) => {
    await page.goto('/dashboard/settings/roles');
    await settle(page);
    const main = page.locator('main');
    await expect(main).toContainText('Super Admin');
    await expect(main.locator('.role-card-name', { hasText: 'SUPER_ADMIN' })).toHaveCount(0);
    // Every role used to show "0 permissions" with the dev data.
    await expect(main).toContainText(/[1-9]\d* permissions/);
  });

  test('audit log entries name the person, not "User"', async ({ page }) => {
    await page.goto('/dashboard/settings/audit-logs');
    await settle(page);
    const names = await page.locator('.actor-name').allInnerTexts();
    expect(names.length).toBeGreaterThan(0);
    for (const n of names) expect(n).not.toMatch(/^(User|Unknown User)$/);
  });

  test('carriers are listed once each', async ({ page }) => {
    await page.goto('/dashboard/settings/carrier-integrations');
    await settle(page);
    const rows = await page.locator('main tbody tr').allInnerTexts();
    const names = rows.map((r) => r.split('\n').find((l) => /[a-z]/.test(l) && l.length > 3)).filter(Boolean);
    expect(names.length).toBeGreaterThan(0);
    expect(new Set(names).size, `duplicates in ${names.join(', ')}`).toBe(names.length);
  });

  test('subscription usage shows real counts, not a fake limit of 0', async ({ page, request }, testInfo) => {
    await page.goto('/dashboard/settings/subscription');
    await settle(page);
    const main = page.locator('main');
    await expect(main).not.toContainText(/\d+ \/ 0\b/);
    if (modeOf(testInfo) === 'live') {
      const res = await request.get(`${BACKEND_URL}/api/v1/subscription`, { headers: { Authorization: 'Bearer test-token-org2' } });
      const body = await res.json();
      const team = (body.data || body).usage.find((u) => u.metric_name === 'team_members');
      expect(team.current_usage).toBeGreaterThan(0);
      await expect(main).toContainText(`${team.current_usage} used`);
    }
  });

  test('fits a phone screen', async ({ page }) => {
    await page.setViewportSize({ width: 390, height: 844 });
    for (const p of ['users', 'roles', 'subscription']) {
      await page.goto(`/dashboard/settings/${p}`);
      await settle(page);
      await expectNoPageOverflow(page);
    }
  });
});
