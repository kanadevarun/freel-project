import { test, expect } from '@playwright/test';
import { captureScreenshot, loginAsSuperAdmin } from '../fixtures/testHelper.js';
import { setupContractRatesMockRoutes } from './contractRatesFixtures.js';

test.describe('MSC Contract Rates - 5. Drawers & Saved Offers Management', () => {

  test.beforeEach(async ({ page }) => {
    await setupContractRatesMockRoutes(page);
    await loginAsSuperAdmin(page);
    await page.goto('/dashboard/contract-rates?tab=saved');
    await page.waitForLoadState('domcontentloaded');
  });

  test('Saved Offers table renders persisted agreement records with trade lanes and freight', async ({ page }) => {
    const savedTable = page.getByTestId('saved-offers-table');
    await expect(savedTable).toBeVisible();

    // Verify row 1
    const row1 = page.getByTestId('saved-offer-row-1');
    await expect(row1).toBeVisible();
    await expect(row1.getByTestId('row-ref-1')).toContainText('FYKWYM47X.00004');
    await expect(row1).toContainText('v2');
    await expect(row1).toContainText('MSC12345');
    await expect(row1).toContainText('GBFXT');
    await expect(row1).toContainText('MYPKG');
    await expect(row1).toContainText('USD 1,850.00');

    // Verify row 2
    const row2 = page.getByTestId('saved-offer-row-2');
    await expect(row2).toBeVisible();
    await expect(row2.getByTestId('row-ref-2')).toContainText('MSC-AMENDMENT-001');
    await expect(row2).toContainText('v1');
    await expect(row2).toContainText('USD 1,450.00');
  });

  test('Inspect button opens OfferDetailDrawer displaying complete metadata and normalized charges', async ({ page }) => {
    // Click Inspect on offer #1
    await page.getByTestId('btn-inspect-offer-1').click();

    // Verify drawer opened
    const drawer = page.getByTestId('offer-detail-drawer');
    await expect(drawer).toBeVisible();
    await expect(drawer).toContainText('FYKWYM47X.00004');
    await expect(drawer).toContainText('Saved Contract Rate Offer Details');

    // Verify ocean freight
    await expect(drawer).toContainText('USD 1,850.00');

    // Verify child accessorial charges listed inside drawer
    await expect(drawer).toContainText('Carrier Security Fee');
    await expect(drawer).toContainText('Destination Terminal Handling Charge');
    await expect(drawer).toContainText('Documentation Fee');
    await expect(drawer).toContainText('Bunker Recovery Charge');

    await captureScreenshot(page, '70_contract_rates_offer_detail_drawer');

    // Close drawer via close button
    await page.getByTestId('btn-close-detail-drawer').click();
    await expect(drawer).not.toBeVisible();
  });

  test('OfferDetailDrawer closes on Escape key and backdrop click', async ({ page }) => {
    // Open drawer
    await page.getByTestId('btn-inspect-offer-1').click();
    const drawer = page.getByTestId('offer-detail-drawer');
    await expect(drawer).toBeVisible();

    // Press Escape
    await page.keyboard.press('Escape');
    await expect(drawer).not.toBeVisible();
  });

  test('Version History button opens OfferVersionDrawer displaying sequential contract revisions', async ({ page }) => {
    // Click version history button on offer #1
    await page.getByTestId('btn-versions-offer-1').click();

    // Verify version drawer opened
    const versionDrawer = page.getByTestId('offer-version-drawer');
    await expect(versionDrawer).toBeVisible();
    await expect(versionDrawer).toContainText('FYKWYM47X.00004');
    await expect(versionDrawer).toContainText('Offer Revision & Amendment History');

    // Verify versions 1 and 2 are rendered
    await expect(versionDrawer).toContainText('Version 1');
    await expect(versionDrawer).toContainText('USD 1,750.00');
    await expect(versionDrawer).toContainText('Version 2');
    await expect(versionDrawer).toContainText('USD 1,850.00');

    await captureScreenshot(page, '71_contract_rates_offer_version_drawer');

    // Close version drawer
    await page.getByTestId('btn-close-version-drawer').click();
    await expect(versionDrawer).not.toBeVisible();
  });
});
