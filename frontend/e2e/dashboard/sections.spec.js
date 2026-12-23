import { test, expect } from '@playwright/test';
import { modeOf, requireBackend, signIn, watchCrashes, settle, countIn, expectNoPageOverflow } from './helpers';

/**
 * Finished sections with tabs or cards that filter a list.
 * Each one is checked the same way, in demo mode and against the real backend.
 */
const SECTIONS = [
  {
    name: 'RFQs',
    path: '/dashboard/rfqs',
    tab: '.rfq-tab-button',
    tabCount: '.rfq-tab-count',
    row: 'tr.rfq-row',
    search: 'input[placeholder^="Search RFQ"]',
    partition: true,
    open: async (page) => {
      await page.locator('tr.rfq-row').first().getByRole('button', { name: /^Open$/ }).click();
      await expect(page).toHaveURL(/\/dashboard\/rfqs\/[^/]+$/);
    },
  },
  {
    name: 'Bookings',
    path: '/dashboard/bookings',
    tab: '.status-tab',
    tabCount: '.status-tab-count',
    row: 'table tbody tr',
    search: 'input[placeholder^="Search booking"]',
    partition: false, // "Departing soon" is a subset of Confirmed
    open: async (page) => {
      await page.locator('.booking-num-link').first().click();
      await expect(page).toHaveURL(/\/dashboard\/bookings\/[^/]+$/);
    },
  },
  {
    name: 'Shipments',
    path: '/dashboard/shipments',
    tab: '.sl-kpi-card',
    tabCount: '.sl-kpi-value',
    row: 'tr.sl-row',
    search: 'input[placeholder^="Search shipment"]',
    partition: false, // Needs attention overlaps the journey cards
    open: async (page) => {
      await page.locator('tr.sl-row').first().click();
      await expect(page).toHaveURL(/\/dashboard\/shipments\/[^/]+$/);
    },
  },
  {
    name: 'Quotations',
    path: '/dashboard/quotations',
    tab: '.qt-tab',
    tabCount: '.qt-tab-count',
    row: 'tr.qt-row',
    search: 'input[placeholder^="Search by quote number"]',
    partition: true,
    open: async (page) => {
      await page.locator('tr.qt-row').first().getByRole('button', { name: /^Open$/ }).click();
      await expect(page.locator('.qt-detail-panel')).toBeVisible();
    },
  },
  {
    name: 'Tracking',
    path: '/dashboard/tracking',
    tab: '.trk-kpi-card',
    tabCount: '.trk-kpi-val',
    row: 'tr.trk-row',
    search: 'input[placeholder^="Search shipment, booking"]',
    partition: true, // On track + Late + Needs attention + Delivered = All
    open: async (page) => {
      await page.locator('tr.trk-row').first().click();
      await page.getByRole('button', { name: /full tracking|open tracking|view tracking/i }).first().click();
      await expect(page).toHaveURL(/\/dashboard\/tracking\/\d+$/);
      await expect(page.locator('main')).not.toContainText(/NaN|undefined|Satellite AIS/);
    },
  },
];

// Smallest page size used by these lists: a tab with this many or fewer items shows all of them.
const SMALLEST_PAGE = 8;

test.beforeEach(async ({ page, request }, testInfo) => {
  const mode = modeOf(testInfo);
  if (mode === 'live') await requireBackend(request);
  await signIn(page, mode);
});

for (const s of SECTIONS) {
  test.describe(s.name, () => {
    test('every tab shows exactly its own items', async ({ page }) => {
      const crashes = watchCrashes(page);
      await page.goto(s.path);
      await settle(page);

      const tabs = page.locator(s.tab);
      const tabTotal = await tabs.count();
      expect(tabTotal, 'number of tabs').toBeGreaterThan(1);
      const allCount = await countIn(tabs.nth(0).locator(s.tabCount));
      expect(allCount, 'the All tab shows a number').not.toBeNaN();

      let sumOfOthers = 0;
      for (let i = 0; i < tabTotal; i += 1) {
        const tab = tabs.nth(i);
        const label = (await tab.innerText()).split('\n')[0].trim();
        await tab.click();
        await settle(page);
        const n = await countIn(tab.locator(s.tabCount));
        if (i > 0) {
          sumOfOthers += n;
          expect(n, `"${label}" cannot hold more than All`).toBeLessThanOrEqual(allCount);
        }
        // Retrying checks: the list may refresh a moment after the click.
        if (n <= SMALLEST_PAGE) {
          await expect(page.locator(s.row), `"${label}" says ${n}`).toHaveCount(n);
        } else {
          await expect.poll(() => page.locator(s.row).count(), { message: `"${label}" says ${n}` })
            .toBeGreaterThan(0);
          expect(await page.locator(s.row).count()).toBeLessThanOrEqual(n);
        }
      }
      if (s.partition) expect(sumOfOthers, 'tab counts add up to All').toBe(allCount);
      expect(crashes, 'page errors').toEqual([]);
    });

    test('a search with no match shows nothing, clearing it brings the list back', async ({ page }) => {
      const crashes = watchCrashes(page);
      await page.goto(s.path);
      await settle(page);
      const before = await page.locator(s.row).count();
      test.skip(before === 0, 'no items to search');

      const box = page.locator(s.search);
      await box.fill('zz-no-such-item-zz');
      await settle(page);
      await expect(page.locator(s.row)).toHaveCount(0);
      await expect(page.getByText(/no .* match/i).first()).toBeVisible();

      await box.fill('');
      await settle(page);
      await expect(page.locator(s.row)).toHaveCount(before);
      expect(crashes, 'page errors').toEqual([]);
    });

    test('opening the first item works', async ({ page }) => {
      const crashes = watchCrashes(page);
      await page.goto(s.path);
      await settle(page);
      test.skip((await page.locator(s.row).count()) === 0, 'no items to open');
      await s.open(page);
      await settle(page);
      await expect(page.getByText(/not found|something went wrong/i)).toHaveCount(0);
      expect(crashes, 'page errors').toEqual([]);
    });

    test('fits a phone screen', async ({ page }) => {
      const crashes = watchCrashes(page);
      await page.setViewportSize({ width: 375, height: 812 });
      await page.goto(s.path);
      await settle(page);
      await expectNoPageOverflow(page);
      expect(crashes, 'page errors').toEqual([]);
    });
  });
}
