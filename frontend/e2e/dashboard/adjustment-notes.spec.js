import { test, expect } from '@playwright/test';
import { BACKEND_URL, modeOf, requireBackend, signIn, watchCrashes, settle, expectNoPageOverflow } from './helpers';

test.beforeEach(async ({ page, request }, testInfo) => {
  const mode = modeOf(testInfo);
  if (mode === 'live') await requireBackend(request);
  await signIn(page, mode);
});

const LIVE = { Authorization: 'Bearer test-token-org2' };
const money = (s) => Number(String(s).replace(/[^\d.]/g, '')) || 0;

test.describe('Debit notes', () => {
  test.skip(process.env.VITE_FEATURE_ADJUSTMENT_NOTES !== 'true', 'debit and credit notes are hidden for the air launch (they redirect to Invoices)');
  test('cards and the sender block show real details only', async ({ page }) => {
    const crashes = watchCrashes(page);
    await page.goto('/dashboard/debit-notes');
    await settle(page);
    const main = page.locator('main');
    await expect(main.getByText('TOTAL ISSUED', { exact: false }).first()).toBeVisible();
    await expect(main).not.toContainText(/NaN|undefined|\[object Object\]/);
    const row = page.locator('tbody tr').filter({ hasText: /DN-/ }).first();
    if (await row.count()) {
      await row.click();
      await expect(page.getByText(/ISSUED BY/i).first()).toBeVisible();
      await expect(page.locator('body')).not.toContainText(/27AABCF1234F1Z8|Freel Global Logistics Pvt\. Ltd\.|Global Account|Ancillary Surcharge/);
    }
    expect(crashes, 'page errors').toEqual([]);
  });

  test('the server refuses empty, cross-company and backwards notes', async ({ request }, testInfo) => {
    test.skip(modeOf(testInfo) !== 'live', 'server rules');
    const post = (headers, data) => request.post(`${BACKEND_URL}/api/v1/debit-notes`, { headers, data });
    const item = [{ description: 'Detention', quantity: 1, unit_price: 50 }];
    expect((await post(LIVE, { invoice_id: 101 })).status()).toBe(400);
    expect((await post({ Authorization: 'Bearer test-token' }, { invoice_id: 101, line_items: item })).status()).toBe(400);
    expect((await post(LIVE, { invoice_id: 101, line_items: item, issue_date: '2026-12-23', due_date: '2026-12-01' })).status()).toBe(400);
  });

  test('fits a phone screen', async ({ page }) => {
    await page.setViewportSize({ width: 375, height: 812 });
    await page.goto('/dashboard/debit-notes');
    await settle(page);
    await expectNoPageOverflow(page);
  });
});

test.describe('Credit notes', () => {
  test.skip(process.env.VITE_FEATURE_ADJUSTMENT_NOTES !== 'true', 'debit and credit notes are hidden for the air launch (they redirect to Invoices)');
  test('cards add up from the notes, with no fixed amounts', async ({ page }, testInfo) => {
    const crashes = watchCrashes(page);
    await page.goto('/dashboard/credit-notes');
    await settle(page);
    const card = async (title) => page.locator('.cn-kpi-card', { hasText: title }).locator('.cn-kpi-amount').innerText();
    const total = money(await card('Total Credit Notes'));
    const parts = money(await card('Issued & Settled')) + money(await card('Pending Drafts')) + money(await card('Voided Adjustments'));
    expect(Math.abs(total - parts)).toBeLessThan(0.01);
    if (modeOf(testInfo) === 'live') {
      await expect(page.getByTestId('credit-notes-unavailable')).toBeVisible();
      expect(total).toBe(0);
    } else {
      expect(await page.locator('tbody tr').filter({ hasText: /CN-/ }).count()).toBeGreaterThan(0);
    }
    expect(crashes, 'page errors').toEqual([]);
  });
});
