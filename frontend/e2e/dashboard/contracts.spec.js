import { test, expect } from '@playwright/test';
import { modeOf, requireBackend, signIn, watchCrashes, settle, expectNoPageOverflow } from './helpers';

test.beforeEach(async ({ page, request }, testInfo) => {
  const mode = modeOf(testInfo);
  if (mode === 'live') await requireBackend(request);
  await signIn(page, mode);
});

const rows = (page) => page.locator('table tbody tr').filter({ hasNot: page.locator('td[colspan]') });
const cardValue = async (page, label) => {
  const text = await page.locator('main').innerText();
  const m = text.match(new RegExp(`${label}\\s*(\\d+)`, 'i'));
  return m ? Number(m[1]) : NaN;
};
const statusSelect = (page) => page.locator('select').filter({ has: page.locator('option[value="EXPIRED"]') });
const modeSelect = (page) => page.locator('select').filter({ has: page.locator('option[value="AIR"]') });

async function open(page) {
  await page.goto('/dashboard/contracts');
  await settle(page);
}

test.describe('Contracts', () => {
  test('cards match the list', async ({ page }) => {
    const crashes = watchCrashes(page);
    await open(page);
    const total = await cardValue(page, 'Total contracts');
    const active = await cardValue(page, 'Active contracts');
    if (total <= 10) await expect(rows(page)).toHaveCount(total);
    await statusSelect(page).selectOption('ACTIVE');
    await settle(page);
    await expect(rows(page)).toHaveCount(active);
    await expect(page.locator('main')).not.toContainText(/NaN|undefined|\[object Object\]/);
    expect(crashes, 'page errors').toEqual([]);
  });

  test('a contract past its expiry date is listed as expired', async ({ page }) => {
    await open(page);
    await statusSelect(page).selectOption('ACTIVE');
    await settle(page);
    const today = new Date().toISOString().slice(0, 10);
    for (const text of await rows(page).allInnerTexts()) {
      const dates = text.match(/\d{4}-\d{2}-\d{2}/g) || [];
      if (dates.length >= 2) expect(dates[1] >= today, `active row expired: ${text}`).toBeTruthy();
    }
  });

  test('category tabs only show their own contracts', async ({ page }) => {
    await open(page);
    const all = await rows(page).count();
    let sum = 0;
    for (const [tab, word] of [['Customer Contracts', /CUSTOMER/], ['Carrier Agreements', /CARRIER/], ['Vendor Contracts', /VENDOR/]]) {
      await page.getByRole('button', { name: tab, exact: true }).click();
      await settle(page);
      // Wait for the list to reload for this tab before counting (counting the
      // previous tab's rows made this test fail now and then).
      await expect
        .poll(async () => (await rows(page).allInnerTexts()).every((t) => word.test(t.toUpperCase())), { timeout: 10000 })
        .toBe(true);
      const texts = await rows(page).allInnerTexts();
      for (const t of texts) expect(t.toUpperCase()).toMatch(word);
      sum += texts.length;
    }
    expect(sum).toBe(all);
  });

  test('transport mode filter works', async ({ page }) => {
    await open(page);
    await modeSelect(page).selectOption('AIR');
    await settle(page);
    for (const t of await rows(page).allInnerTexts()) expect(t.toUpperCase()).toContain('AIR');
  });

  test('a contract opens without invented documents', async ({ page }, testInfo) => {
    await open(page);
    test.skip((await rows(page).count()) === 0, 'no contracts');
    await rows(page).first().click();
    await page.getByRole('button', { name: /Documents & History/ }).click();
    await settle(page);
    if (modeOf(testInfo) === 'live') await expect(page.locator('body')).not.toContainText(/_Signed_Master_Agreement\.pdf|Commercial Lead/);
    await expect(page.locator('body')).not.toContainText(/NaN|\[object Object\]/);
  });

  test('fits a phone screen', async ({ page }) => {
    await page.setViewportSize({ width: 375, height: 812 });
    await open(page);
    await expectNoPageOverflow(page);
  });
});
