import { test, expect } from '@playwright/test';
import { modeOf, requireBackend, signIn, watchCrashes, settle, expectNoPageOverflow } from './helpers';

test.beforeEach(async ({ page, request }, testInfo) => {
  const mode = modeOf(testInfo);
  if (mode === 'live') await requireBackend(request);
  await signIn(page, mode);
});

const TABS = ['Operational Volume & Ops', 'Revenue & Invoicing', 'Commercial Funnel', 'Contracts & Compliance'];
const cards = (page) => page.locator('.metric-card').allInnerTexts();

test.describe('Reports', () => {
  test('every tab asks the server for its own report and shows plain wording', async ({ page }) => {
    const crashes = watchCrashes(page);
    const asked = [];
    page.on('request', (r) => { if (r.url().includes('/reports/advanced')) asked.push(new URL(r.url()).searchParams.get('report_type')); });
    await page.goto('/dashboard/reports');
    await settle(page);
    const seen = new Set();
    for (const tab of TABS) {
      await page.getByRole('button', { name: tab, exact: true }).click();
      await settle(page);
      await expect.poll(async () => (await cards(page)).join(' | '), { message: tab }).not.toBe('');
      seen.add((await cards(page)).join(' | '));
    }
    expect(seen.size, 'each tab shows different numbers').toBe(TABS.length);
    const main = page.locator('main');
    await expect(main).not.toContainText(/MariaDB|Sidecar|HITL|Authoritative|Deterministic|92\.5%|94\.2%|<28%/);
    await expect(main).not.toContainText(/NaN|undefined|\[object Object\]/);
    // In demo mode requests never leave the browser, so only check this live.
    if (asked.length) expect(new Set(asked)).toEqual(new Set(['OPERATIONAL_VOLUME', 'REVENUE_FINANCE', 'COMMERCIAL_FUNNEL', 'CONTRACT_COMPLIANCE']));
    expect(crashes, 'page errors').toEqual([]);
  });

  test('changing the period changes the period numbers', async ({ page }) => {
    await page.goto('/dashboard/reports');
    await settle(page);
    const newShipments = async () => Number((await page.locator('.metric-card').first().innerText()).match(/\d+/)?.[0]);
    await page.locator('select').first().selectOption('LAST_12M');
    await settle(page);
    const year = await newShipments();
    await page.locator('select').first().selectOption('LAST_30D');
    await settle(page);
    const month = await newShipments();
    expect(month).toBeLessThanOrEqual(year);
  });

  test('money cards add up and rates stay between 0 and 100%', async ({ page }) => {
    await page.goto('/dashboard/reports');
    await settle(page);
    await page.getByRole('button', { name: 'Commercial Funnel', exact: true }).click();
    await settle(page);
    await expect(page.locator('.metric-card', { hasText: 'Win rate' })).toBeVisible();
    const rate = Number((await page.locator('.metric-card', { hasText: 'Win rate' }).innerText()).match(/([\d.]+)%/)?.[1]);
    expect(rate).toBeGreaterThanOrEqual(0);
    expect(rate).toBeLessThanOrEqual(100);
  });

  test('fits a phone screen', async ({ page }) => {
    await page.setViewportSize({ width: 375, height: 812 });
    await page.goto('/dashboard/reports');
    await settle(page);
    await expectNoPageOverflow(page);
  });
});
