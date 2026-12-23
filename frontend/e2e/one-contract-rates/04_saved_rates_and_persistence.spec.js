import { test, expect } from '@playwright/test';
import {
  setupOneContractRatesMockRoutes,
  loginAsSuperAdmin,
  captureScreenshot,
} from './oneContractRatesFixtures.js';

test.describe('ONE Contract Rates - 4. Saved Rates & Database Persistence Audit', () => {

  test('lists persisted ONE contract rate records with filtering and drawer inspection', async ({ page }) => {
    await setupOneContractRatesMockRoutes(page);
    await loginAsSuperAdmin(page);

    await page.goto('/dashboard/contract-rates?carrier=one');
    await page.waitForLoadState('domcontentloaded');

    // 1. Switch to Saved Offers & Audit Tab
    const savedTab = page.getByTestId('tab-saved-offers');
    await expect(savedTab).toBeVisible();
    await savedTab.click();

    // 2. Verify Saved Rates Section & Table Rendered
    const savedSection = page.getByTestId('one-saved-rates-section');
    await expect(savedSection).toBeVisible();

    const ratesTable = page.getByTestId('one-saved-rates-table');
    await expect(ratesTable).toBeVisible();

    // 3. Verify Persisted Contract Record Content
    const row = page.getByTestId('saved-row-101');
    await expect(row).toBeVisible();
    await expect(row).toContainText('CON-ONE-2026-PAC');
    await expect(row).toContainText('SGSIN');
    await expect(row).toContainText('USLAX');
    await expect(row).toContainText('D2: USD 1,850.00');

    // Capture screenshot of saved rates audit table
    await captureScreenshot(page, 'one_cr_05_saved_rates_audit');

    // 4. Test Filtering Form Inputs
    const contractFilter = page.getByTestId('filter-contract-number');
    await contractFilter.fill('CON-ONE');
    await page.getByTestId('btn-apply-saved-filters').click();
    await expect(page.getByTestId('saved-row-101')).toBeVisible();

    // 5. Open Detail Drawer from Saved Row
    const inspectBtn = page.getByTestId('btn-inspect-101');
    await expect(inspectBtn).toBeVisible();
    await inspectBtn.click();

    // Verify Drawer Opened with Persisted Surcharges
    const drawer = page.getByTestId('one-rate-detail-drawer');
    await expect(drawer).toBeVisible();
    await expect(page.getByTestId('drawer-contract-title')).toContainText('CON-ONE-2026-PAC');
    await expect(page.getByTestId('drawer-oft-amount')).toContainText('USD 1,850.00');

    // Close Drawer
    await page.getByTestId('btn-drawer-cancel').click();
    await expect(page.locator('[data-testid="one-rate-detail-drawer"]')).toHaveCount(0);
  });
});
