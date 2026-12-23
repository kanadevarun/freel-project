import { test, expect } from '@playwright/test';
import {
  setupOneContractRatesMockRoutes,
  loginAsSuperAdmin,
  captureScreenshot,
} from './oneContractRatesFixtures.js';

test.describe('ONE Contract Rates - 3. Detailed Surcharges Drawer & Currency Handling', () => {

  test('opens breakdown drawer and displays itemized surcharges with inclusive/subject-to flags', async ({ page }) => {
    await setupOneContractRatesMockRoutes(page);
    await loginAsSuperAdmin(page);

    await page.goto('/dashboard/contract-rates?carrier=one');
    await page.waitForLoadState('domcontentloaded');

    await page.getByTestId('one-btn-sample').click();
    await page.getByTestId('one-btn-submit').click();
    await expect(page.getByTestId('one-contract-rate-results')).toBeVisible();

    // 1. Open Detail Drawer
    const breakdownBtn = page.getByTestId('btn-view-rate-breakdown');
    await expect(breakdownBtn).toBeVisible();
    await breakdownBtn.click();

    // 2. Verify Drawer Visibility
    const drawer = page.getByTestId('one-rate-detail-drawer');
    await expect(drawer).toBeVisible();
    await expect(page.getByTestId('drawer-contract-title')).toContainText('CON-ONE-2026-PAC');

    // 3. Verify Base Ocean Freight Metric
    await expect(page.getByTestId('drawer-oft-amount')).toContainText('USD 1,850.00');

    // 4. Verify Arbitraries Haulage Section
    const arbSection = page.getByTestId('drawer-arbitraries-section');
    await expect(arbSection).toBeVisible();
    await expect(arbSection).toContainText('TRUCK');
    await expect(arbSection).toContainText('SGD 80.00');

    // 5. Verify Itemized Surcharges & Inclusive / Subject-To Flags
    const surchargesSection = page.getByTestId('drawer-surcharges-section');
    await expect(surchargesSection).toBeVisible();

    // BAF is Inclusive
    const bafRow = page.getByTestId('surcharge-row-BAF');
    await expect(bafRow).toBeVisible();
    await expect(page.getByTestId('badge-inclusive-BAF')).toContainText('INCLUDED');
    await expect(bafRow).toContainText('USD 250.00');
    await expect(bafRow).toContainText('BX');

    // THC is Subject To
    const thcRow = page.getByTestId('surcharge-row-THC');
    await expect(thcRow).toBeVisible();
    await expect(page.getByTestId('badge-subject-to-THC')).toContainText('SUBJECT TO');
    await expect(thcRow).toContainText('SGD 140.00');
    await expect(thcRow).toContainText('BX');

    // DOC is Subject To with BL rating unit
    const docRow = page.getByTestId('surcharge-row-DOC');
    await expect(docRow).toBeVisible();
    await expect(page.getByTestId('badge-subject-to-DOC')).toContainText('SUBJECT TO');
    await expect(docRow).toContainText('USD 50.00');
    await expect(docRow).toContainText('BL');

    // 6. Verify Currency Independence Notice
    await expect(page.getByText(/Accounting Standard:/i)).toBeVisible();
    await expect(page.getByText(/never summed across differing currencies/i)).toBeVisible();

    // Capture screenshot of detailed surcharge breakdown drawer
    await captureScreenshot(page, 'one_cr_03_detailed_surcharge_breakdown');

    // 7. Test Surcharge Filter Toggles
    const filterInclusive = page.getByTestId('filter-surcharges-inclusive');
    await filterInclusive.click();
    await expect(page.getByTestId('surcharge-row-BAF')).toBeVisible();
    await expect(page.locator('[data-testid="surcharge-row-THC"]')).toHaveCount(0);

    const filterSubjectTo = page.getByTestId('filter-surcharges-subject-to');
    await filterSubjectTo.click();
    await expect(page.locator('[data-testid="surcharge-row-BAF"]')).toHaveCount(0);
    await expect(page.getByTestId('surcharge-row-THC')).toBeVisible();
    await expect(page.getByTestId('surcharge-row-DOC')).toBeVisible();

    // Reset to All
    await page.getByTestId('filter-surcharges-all').click();
    await expect(page.getByTestId('surcharge-row-BAF')).toBeVisible();

    // 8. Close Drawer
    await page.getByTestId('btn-close-drawer').click();
    await expect(page.locator('[data-testid="one-rate-detail-drawer"]')).toHaveCount(0);
  });
});
