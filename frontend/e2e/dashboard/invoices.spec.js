import { test, expect } from '@playwright/test';
import { BACKEND_URL, modeOf, requireBackend, signIn, watchCrashes, settle, expectNoPageOverflow } from './helpers';

test.beforeEach(async ({ page, request }, testInfo) => {
  const mode = modeOf(testInfo);
  if (mode === 'live') await requireBackend(request);
  await signIn(page, mode);
});

const LIVE = { Authorization: 'Bearer test-token-org2' };
const rows = (page) => page.locator('tbody tr').filter({ hasText: /INV-/ });

async function open(page) {
  await page.goto('/dashboard/invoices');
  await settle(page);
}

test.describe('Invoices', () => {
  test('cards have no invented trends and the page has no placeholders', async ({ page }) => {
    const crashes = watchCrashes(page);
    await open(page);
    const main = page.locator('main');
    await expect(main.getByText('TOTAL INVOICES', { exact: false }).first()).toBeVisible();
    await expect(main).not.toContainText(/18\.6%|12\.4%|24\.8%|8\.2%|vs last 7 days/);
    await expect(main).not.toContainText(/NaN|undefined|\[object Object\]|By Billing Desk/);
    await expect(main).not.toContainText(/30 days left/);
    expect(crashes, 'page errors').toEqual([]);
  });

  test('every status tab shows only invoices in that state', async ({ page }) => {
    await open(page);
    for (const tab of ['Overdue', 'Paid', 'Issued', 'Pending Approval']) {
      await page.locator('main button', { hasText: new RegExp(`^${tab}$`) }).first().click();
      await settle(page);
      const n = await rows(page).count();
      for (let i = 0; i < n; i += 1) {
        await expect(rows(page).nth(i)).toContainText(tab);
      }
    }
  });

  test('an invoice is never marked paid without a payment', async ({ page }, testInfo) => {
    await open(page);
    // Overdue / Issued rows must still owe money; Paid rows must owe nothing.
    const all = await rows(page).allInnerTexts();
    for (const text of all) {
      const amounts = [...text.matchAll(/\$([\d,]+\.\d{2})/g)].map((m) => Number(m[1].replace(/,/g, '')));
      const balance = amounts[amounts.length - 1];
      if (/\bPaid\b/.test(text) && !/Partially Paid/.test(text)) expect(balance, text).toBe(0);
      if (/Overdue by/.test(text)) expect(balance, text).toBeGreaterThan(0);
    }
    if (modeOf(testInfo) !== 'live') return;
    const list = await (await page.request.get(`${BACKEND_URL}/api/v1/invoices?page_size=50`, { headers: LIVE })).json();
    const owing = list.data.invoices.find((i) => i.balance_due > 0 && i.status !== 'Cancelled');
    test.skip(!owing, 'no invoice with money owed');
    const res = await page.request.put(`${BACKEND_URL}/api/v1/invoices/${owing.id}/status`, { headers: LIVE, data: { status: 'Paid' } });
    expect(res.status()).toBe(400);
    const tooMuch = await page.request.post(`${BACKEND_URL}/api/v1/invoices/${owing.id}/payments`, {
      headers: LIVE, data: { amount: owing.balance_due + 1000, payment_method: 'Bank Transfer' },
    });
    expect(tooMuch.status()).toBe(400);
  });

  test('fits a phone screen', async ({ page }) => {
    await page.setViewportSize({ width: 375, height: 812 });
    await open(page);
    await expectNoPageOverflow(page);
  });
});
