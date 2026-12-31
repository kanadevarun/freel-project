import { test, expect } from '@playwright/test';
import { modeOf, requireBackend, signIn, watchCrashes, settle } from './helpers';

/** Every page in the sidebar opens without crashing or showing an error screen. */
const PAGES = [
  '/dashboard', '/dashboard/leads', '/dashboard/rfqs', '/dashboard/shipments', '/dashboard/bookings',
  '/dashboard/tracking', '/dashboard/quotations', '/dashboard/rate-management',
  '/dashboard/contracts', '/dashboard/customers', '/dashboard/communications/email',
  '/dashboard/communications/accounts', '/dashboard/communications/analytics',
  '/dashboard/approvals', '/dashboard/notifications', '/dashboard/invoices', '/dashboard/reports', '/dashboard/settings',
  '/dashboard/settings/company-profile', '/dashboard/settings/workspace', '/dashboard/settings/subscription',
  '/dashboard/settings/users', '/dashboard/settings/roles', '/dashboard/settings/email-settings',
  '/dashboard/settings/audit-logs',
];

// One detail page of each kind, from the demo's sample data (the live org may not have these ids).
const DEMO_DETAIL_PAGES = [
  '/dashboard/rfqs/190', '/dashboard/shipments/190', '/dashboard/bookings/101', '/dashboard/customers/101',
  '/dashboard/tracking/190',
];

test.beforeEach(async ({ page, request }, testInfo) => {
  const mode = modeOf(testInfo);
  if (mode === 'live') await requireBackend(request);
  await signIn(page, mode);
});

for (const path of PAGES) {
  test(`opens ${path}`, async ({ page }) => {
    const crashes = watchCrashes(page);
    await page.goto(path);
    await settle(page);
    await expect(page).toHaveURL(new RegExp(`${path}(\\?|$|/)`));
    await expect(page.getByText(/something went wrong|permission required|page not found/i)).toHaveCount(0);
    expect(crashes, 'page errors').toEqual([]);
  });
}

for (const path of DEMO_DETAIL_PAGES) {
  test(`opens ${path}`, async ({ page }, testInfo) => {
    test.skip(modeOf(testInfo) !== 'demo', 'sample ids exist only in the demo data');
    const crashes = watchCrashes(page);
    await page.goto(path);
    await settle(page);
    await expect(page.getByText(/something went wrong|permission required|page not found/i)).toHaveCount(0);
    expect(crashes, 'page errors').toEqual([]);
  });
}

// Hidden for the air-first release: the old addresses lead to the page that replaced them.
for (const [path, target] of [
  ['/dashboard/documents', /\/dashboard\/shipments/],
  ['/dashboard/debit-notes', /\/dashboard\/invoices/],
  ['/dashboard/credit-notes', /\/dashboard\/invoices/],
]) {
  test(`${path} is hidden and redirects`, async ({ page }) => {
    const crashes = watchCrashes(page);
    await page.goto(path);
    await expect(page).toHaveURL(target);
    expect(crashes, 'page errors').toEqual([]);
  });
}

// Ocean screens are switched off for the air-first release: they send people back to the dashboard.
for (const path of ['/dashboard/schedules', '/dashboard/settings/carrier-integrations']) {
  test(`${path} is hidden in the air-first release`, async ({ page }) => {
    const crashes = watchCrashes(page);
    await page.goto(path);
    await expect(page).toHaveURL(/\/dashboard\/?$/);
    expect(crashes, 'page errors').toEqual([]);
  });
}
