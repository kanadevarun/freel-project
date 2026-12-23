import { test, expect } from '@playwright/test';
import { modeOf, requireBackend, signIn, watchCrashes, settle, expectNoPageOverflow } from './helpers';

test.beforeEach(async ({ page, request }, testInfo) => {
  const mode = modeOf(testInfo);
  if (mode === 'live') await requireBackend(request);
  await signIn(page, mode);
});

const card = (page, label) => page.locator('.cust-kpi-card').filter({ has: page.locator('.kpi-label', { hasText: new RegExp(`^${label}$`, 'i') }) }).locator('.kpi-value');
const num = async (loc) => Number((await loc.innerText()).replace(/\D/g, '') || 0);
const rows = (page) => page.locator('.cust-table tbody tr');

test.describe('Customers', () => {
  test('cards use real totals and the table lists every customer', async ({ page }) => {
    const crashes = watchCrashes(page);
    await page.goto('/dashboard/customers');
    await settle(page);
    const total = await num(card(page, 'Total customers'));
    const active = await num(card(page, 'Active'));
    expect(active).toBeLessThanOrEqual(total);
    if (total > 0 && total <= 10) await expect(rows(page)).toHaveCount(total);
    await expect(page.locator('main')).not.toContainText(/NaN|undefined|\[object Object\]|NET15 \/ NET30/);
    expect(crashes, 'page errors').toEqual([]);
  });

  test('a search with no match says so', async ({ page }) => {
    await page.goto('/dashboard/customers');
    await settle(page);
    await page.getByPlaceholder(/Search customers/).fill('zzz-no-such-customer');
    await expect(page.locator('main')).toContainText('No Customer Accounts Found');
  });

  test('a customer page shows only real data', async ({ page }) => {
    const crashes = watchCrashes(page);
    await page.goto('/dashboard/customers');
    await settle(page);
    test.skip((await rows(page).count()) === 0, 'no customers');
    await rows(page).first().getByRole('button', { name: /360/ }).click();
    await expect(page).toHaveURL(/\/dashboard\/customers\/\d+/);
    await settle(page);
    const main = page.locator('main');
    await expect(main).not.toContainText(/Enterprise Shipper Tier 1|Prompt Pay Index|MAERSK MC-KINNEY|Global Forwarding Division|\$2\.12M|100% Optimal/);
    await expect(main).not.toContainText(/NaN|undefined|\[object Object\]/);
    expect(crashes, 'page errors').toEqual([]);
  });

  test('fits a phone screen', async ({ page }) => {
    await page.setViewportSize({ width: 375, height: 812 });
    await page.goto('/dashboard/customers');
    await settle(page);
    await expectNoPageOverflow(page);
  });
});
