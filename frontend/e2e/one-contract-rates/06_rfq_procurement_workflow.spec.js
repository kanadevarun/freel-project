import { test, expect } from '@playwright/test';
import {
  setupOneContractRatesMockRoutes,
  loginAsSuperAdmin,
  captureScreenshot,
} from './oneContractRatesFixtures.js';

test.describe('ONE Contract Rates - 6. Freight Procurement & RFQ Workflow Integration', () => {

  test('copies rate terms and navigates to RFQ builder with prefill parameters', async ({ page }) => {
    await setupOneContractRatesMockRoutes(page);
    await loginAsSuperAdmin(page);

    await page.goto('/dashboard/contract-rates?carrier=one');
    await page.waitForLoadState('domcontentloaded');

    await page.getByTestId('one-btn-sample').click();
    await page.getByTestId('one-btn-submit').click();
    await expect(page.getByTestId('one-contract-rate-results')).toBeVisible();

    // 1. Click "Use Rate in RFQ"
    const rfqBtn = page.getByTestId('btn-use-rate-rfq');
    await expect(rfqBtn).toBeVisible();
    await rfqBtn.click();

    // 2. Verify URL Navigation to RFQs with Prefill Query Parameters
    await expect(page).toHaveURL(/.*dashboard\/rfqs\?prefillRate=true/);
    await expect(page).toHaveURL(/.*carrier=ONEY/);
    await expect(page).toHaveURL(/.*origin=SGSIN/);
    await expect(page).toHaveURL(/.*destination=USLAX/);
    await expect(page).toHaveURL(/.*contract_number=CON-ONE-2026-PAC/);
    await expect(page).toHaveURL(/.*container_size=D2/);

    // 3. Verify RFQ workspace/page loaded
    await page.waitForLoadState('domcontentloaded');

    // Capture screenshot of RFQ procurement handoff
    await captureScreenshot(page, 'one_cr_08_rfq_procurement_handoff');
  });
});

