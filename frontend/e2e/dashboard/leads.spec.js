import { test, expect } from '@playwright/test';
import { modeOf, requireBackend, signIn, watchCrashes, settle, expectNoPageOverflow } from './helpers';

test.beforeEach(async ({ page, request }, testInfo) => {
  const mode = modeOf(testInfo);
  if (mode === 'live') await requireBackend(request);
  await signIn(page, mode);
});

const tabCount = async (tab) => Number(((await tab.innerText()).match(/(\d+)\s*$/) || [0, 0])[1]);
const rows = (page) => page.locator('.leads-table tbody tr:not(:has(td[colspan]))');

test.describe('Leads', () => {
  test('the list loads and every status tab shows exactly its leads', async ({ page }) => {
    const crashes = watchCrashes(page);
    await page.goto('/dashboard/leads');
    await settle(page);
    const tabs = page.locator('.leads-tab');
    const all = await tabCount(tabs.first());
    let sum = 0;
    for (let i = 1; i < (await tabs.count()); i += 1) {
      const tab = tabs.nth(i);
      const n = await tabCount(tab);
      sum += n;
      await tab.click();
      await settle(page);
      if (n === 0) await expect(rows(page)).toHaveCount(0);
      else if (n <= 10) await expect(rows(page)).toHaveCount(n);
    }
    expect(sum, 'status tabs add up to All Leads').toBe(all);
    await expect(page.locator('main')).not.toContainText(/NaN|undefined|\[object Object\]/);
    expect(crashes, 'page errors').toEqual([]);
  });

  test('a search with no match says so', async ({ page }) => {
    await page.goto('/dashboard/leads');
    await settle(page);
    await page.getByPlaceholder(/Search by company/).fill('zzz-no-such-lead');
    await expect(page.locator('main')).toContainText('No matching leads found');
  });

  test('a lead opens with its emails and without internal error text', async ({ page }) => {
    const crashes = watchCrashes(page);
    await page.goto('/dashboard/leads');
    await settle(page);
    test.skip((await rows(page).count()) === 0, 'no leads to open');
    await rows(page).first().click();
    await expect(page.getByRole('button', { name: /Email Conversation/ })).toBeVisible();
    await settle(page);
    await expect(page.locator('body')).not.toContainText(/dial tcp|sql:|Scan error|connection refused/);
    expect(crashes, 'page errors').toEqual([]);
  });

  test('fits a phone screen', async ({ page }) => {
    await page.setViewportSize({ width: 375, height: 812 });
    await page.goto('/dashboard/leads');
    await settle(page);
    await expectNoPageOverflow(page);
  });
});
