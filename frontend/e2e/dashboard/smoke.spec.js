import { test, expect } from '@playwright/test';
import { modeOf, requireBackend, signIn, watchCrashes, settle } from './helpers';

/** Every page in the sidebar opens without crashing or showing an error screen. */
const PAGES = [
  '/dashboard', '/dashboard/leads', '/dashboard/rfqs', '/dashboard/shipments', '/dashboard/bookings',
  '/dashboard/tracking', '/dashboard/schedules', '/dashboard/quotations', '/dashboard/rate-management',
  '/dashboard/contracts', '/dashboard/customers', '/dashboard/outreach', '/dashboard/communications/email',
  '/dashboard/communications/accounts', '/dashboard/communications/analytics', '/dashboard/documents',
  '/dashboard/approvals', '/dashboard/notifications', '/dashboard/invoices', '/dashboard/debit-notes',
  '/dashboard/credit-notes', '/dashboard/reports', '/dashboard/settings',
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
