import { test, expect } from '@playwright/test';
import { modeOf, signIn, watchCrashes, settle } from './helpers';

// shortcut: demo only. The live run needs a shipment booked from a customer quotation and a backend
// with the quotation billing (checked through the API on a fresh server); add it once 8080 runs it.
test('a shipment booked from a quotation is invoiced from it, and the invoice opens in Finance', async ({ page }, testInfo) => {
  test.skip(modeOf(testInfo) !== 'demo', 'demo data: shipment SH-2026-DEV-AIR-01 from QT-2026-DEV-AIR-01');
  await signIn(page, 'demo');
  const crashes = watchCrashes(page);
  await page.goto('/dashboard/shipments/190');
  await settle(page);
  await page.locator('#tab-finance').click();

  await page.getByRole('button', { name: 'Create invoice from quotation' }).click();
  const row = page.locator('tr', { hasText: 'Draft' }).filter({ hasText: 'USD 1,296.00' });
  await expect(row).toBeVisible(); // 816 + 400 + 30 + 50: the priced lines; to-be-confirmed and optional ones are left off
  await expect(page.getByRole('button', { name: 'Create invoice from quotation' })).toHaveCount(0);

  await row.getByRole('link', { name: 'Open in Invoices' }).click();
  await page.waitForURL(/\/dashboard\/invoices\?invoice_id=\d+/);
  await settle(page);
  await expect(page.getByText('X-ray screening').first()).toBeVisible();
  expect(crashes, 'page errors').toEqual([]);
});
