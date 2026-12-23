import { test, expect } from '@playwright/test';
import {
  setupOneContractRatesMockRoutes,
  loginAsSuperAdmin,
  captureScreenshot,
} from './oneContractRatesFixtures.js';

test.describe('ONE Contract Rates - 2. Rate Inquiry & Multi-Container Results', () => {

  test('submits sample rate inquiry and renders container size matrix with pricing', async ({ page }) => {
    await setupOneContractRatesMockRoutes(page);
    await loginAsSuperAdmin(page);

    await page.goto('/dashboard/contract-rates?carrier=one');
    await page.waitForLoadState('domcontentloaded');

    // 1. Click "Fill Verified Sample"
    const sampleBtn = page.getByTestId('one-btn-sample');
    await sampleBtn.click();

    // Verify inputs populated
    await expect(page.getByTestId('one-input-por')).toHaveValue('SGSIN');
    await expect(page.getByTestId('one-input-del')).toHaveValue('USLAX');
    await expect(page.getByTestId('one-select-receive-term')).toHaveValue('CY');
    await expect(page.getByTestId('one-select-delivery-term')).toHaveValue('CY');

    // 2. Submit Inquiry
    const submitBtn = page.getByTestId('one-btn-submit');
    await submitBtn.click();

    // 3. Verify Results Container Rendered
    const resultsContainer = page.getByTestId('one-contract-rate-results');
    await expect(resultsContainer).toBeVisible();

    // 4. Verify Rate Card Header & Corridor Banner
    await expect(page.getByTestId('one-contract-number')).toContainText('CON-ONE-2026-PAC');
    await expect(page.getByText('14 Days Transit')).toBeVisible();
    await expect(page.getByText('Transpacific Express direct corridor via PS3 loop')).toBeVisible();

    // 5. Verify Container Sizing Matrix
    const d2Item = page.getByTestId('one-matrix-item-D2');
    const d4Item = page.getByTestId('one-matrix-item-D4');
    const d5Item = page.getByTestId('one-matrix-item-D5');

    await expect(d2Item).toBeVisible();
    await expect(d4Item).toBeVisible();
    await expect(d5Item).toBeVisible();

    // Verify Base Ocean Freight Price for D2
    await expect(d2Item.getByText('1,850.00')).toBeVisible();
    await expect(d2Item.getByText('USD')).toBeVisible();

    // Verify Surcharge Count Badges
    await expect(d2Item.locator('.pill.inclusive')).toContainText('1 Inc');
    await expect(d2Item.locator('.pill.subject-to')).toContainText('3 Subj');

    // 6. Verify Demurrage & Detention Free Time Section
    const ddSection = page.getByTestId('one-freetime-summary');
    await expect(ddSection).toBeVisible();
    await expect(ddSection).toContainText('7 Free Days');
    await expect(ddSection).toContainText('(Contract)');
    await expect(ddSection).toContainText('10 Free Days');
    await expect(ddSection).toContainText('(Tariff)');

    // Capture screenshots
    await captureScreenshot(page, 'one_cr_02_successful_rate_results');
    await captureScreenshot(page, 'one_cr_04_demurrage_detention_section');
  });

  test('switching between container size tabs updates pricing and surcharge counts', async ({ page }) => {
    await setupOneContractRatesMockRoutes(page);
    await loginAsSuperAdmin(page);

    await page.goto('/dashboard/contract-rates?carrier=one');
    await page.waitForLoadState('domcontentloaded');

    await page.getByTestId('one-btn-sample').click();
    await page.getByTestId('one-btn-submit').click();
    await expect(page.getByTestId('one-contract-rate-results')).toBeVisible();

    // Click 40GP (D4) item
    const d4Item = page.getByTestId('one-matrix-item-D4');
    await d4Item.click();
    await expect(d4Item).toHaveClass(/active/);

    // Verify D4 Ocean Freight and Surcharges
    await expect(d4Item.getByText('2,400.00')).toBeVisible();
    await expect(d4Item.locator('.pill.inclusive')).toContainText('1 Inc');
    await expect(d4Item.locator('.pill.subject-to')).toContainText('2 Subj');
  });
});

