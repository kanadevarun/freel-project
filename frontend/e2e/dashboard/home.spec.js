import { test, expect } from '@playwright/test';
import { modeOf, requireBackend, signIn, watchCrashes, settle, expectNoPageOverflow, BACKEND_URL } from './helpers';

test.beforeEach(async ({ page, request }, testInfo) => {
  const mode = modeOf(testInfo);
  if (mode === 'live') await requireBackend(request);
  await signIn(page, mode);
});

async function openHome(page) {
  await page.goto('/dashboard');
  await settle(page);
  await expect(page.locator('.metric-label', { hasText: 'Outstanding Invoices' })).toBeVisible();
}

test.describe('Home', () => {
  test('opens without crashing and without jargon or made-up figures', async ({ page }) => {
    const crashes = watchCrashes(page);
    await openHome(page);
    const main = page.locator('main');
    await expect(main).toContainText('Operations overview');
    for (const bad of [/Mission Control/, /Awaiting Gate/, /Human-in-the-loop/, /Go Action System/, /Ocean Carrier/, /settlement maturity/, /NaN/, /\[object Object\]/]) {
      await expect(main).not.toContainText(bad);
    }
    expect(crashes).toEqual([]);
  });

  test('conversion rates are real percentages', async ({ page }) => {
    await openHome(page);
    const convs = await page.locator('.conv-num').allInnerTexts();
    expect(convs.length).toBe(4);
    for (const c of convs) {
      const n = Number(c.replace('%', ''));
      expect(n, c).toBeGreaterThanOrEqual(0);
      expect(n, c).toBeLessThanOrEqual(100);
    }
  });

  test('figures match the server', async ({ page, request }, testInfo) => {
    test.skip(modeOf(testInfo) !== 'live', 'compares with the real backend');
    const res = await request.get(`${BACKEND_URL}/api/v1/dashboard/mission-control`, { headers: { Authorization: 'Bearer test-token-org2' } });
    const body = await res.json();
    const d = body.data || body;
    await openHome(page);
    const card = page.locator('.metric-card, [role="button"]').filter({ has: page.locator('.metric-label', { hasText: 'Outstanding Invoices' }) }).first();
    await expect(card.locator('.metric-value')).toHaveText(String(d.stats.outstanding_invoices));
    await expect(page.locator('main')).toContainText(`${d.shipment_status.in_transit} in transit`);
    const rows = page.locator('.active-shipment-row');
    await expect(rows).toHaveCount(Math.min(4, d.active_shipments.length));
    for (const s of d.active_shipments.slice(0, 4)) {
      expect(['DELIVERED', 'CANCELLED', 'CLOSED']).not.toContain(s.status);
    }
  });

  test('a shipment row opens that shipment', async ({ page }) => {
    await openHome(page);
    const row = page.locator('.active-shipment-row').first();
    test.skip((await row.count()) === 0, 'no active shipments');
    await row.click();
    await expect(page).toHaveURL(/\/dashboard\/shipments\/\d+/);
  });

  test('fits a phone screen', async ({ page }) => {
    await page.setViewportSize({ width: 390, height: 844 });
    await openHome(page);
    await expectNoPageOverflow(page);
  });
});
