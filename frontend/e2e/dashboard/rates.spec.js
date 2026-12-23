import { test, expect } from '@playwright/test';
import { modeOf, requireBackend, signIn, watchCrashes, settle, expectNoPageOverflow } from './helpers';

test.beforeEach(async ({ page, request }, testInfo) => {
  const mode = modeOf(testInfo);
  if (mode === 'live') await requireBackend(request);
  await signIn(page, mode);
});

const kpi = (page, label) => page.locator('.rm-kpi-card', { hasText: label }).locator('.rm-kpi-number');
const num = async (loc) => Number((await loc.innerText()).replace(/\D/g, '') || 0);

test.describe('Rate Management', () => {
  test('counts add up and the table lists every rate', async ({ page }) => {
    const crashes = watchCrashes(page);
    await page.goto('/dashboard/rate-management');
    await settle(page);
    const total = await num(kpi(page, 'Total rates'));
    const valid = await num(kpi(page, 'Valid today'));
    const soon = await num(kpi(page, 'Expiring soon'));
    const expired = await num(kpi(page, 'Expired rates'));
    expect(valid).toBeGreaterThanOrEqual(soon);
    expect(valid + expired).toBeLessThanOrEqual(total);
    if (total > 0 && total <= 10) await expect(page.locator('table tbody tr')).toHaveCount(total);
    await expect(page.locator('main')).not.toContainText(/NaN|undefined/);
    expect(crashes, "page errors").toEqual([]);
  });

  test('a search with no match says so, and clearing it brings the rates back', async ({ page }) => {
    await page.goto('/dashboard/rate-management');
    await settle(page);
    const before = await page.locator('table tbody tr').count();
    const box = page.getByPlaceholder('Search rates, lanes, carriers...');
    await box.fill('zzz-no-such-rate');
    await box.press('Enter');
    await expect(page.locator('.rm-no-match')).toContainText('No rates match');
    await page.getByRole('button', { name: 'Clear search and filters' }).click();
    await expect(page.locator('table tbody tr')).toHaveCount(before);
  });

  test('fits a phone screen', async ({ page }) => {
    await page.setViewportSize({ width: 375, height: 812 });
    await page.goto('/dashboard/rate-management');
    await settle(page);
    await expectNoPageOverflow(page);
  });
});
