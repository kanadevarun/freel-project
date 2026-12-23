import { test, expect } from '@playwright/test';
import { captureScreenshot, loginAsSuperAdmin } from '../fixtures/testHelper.js';
import { setupReferentialMockRoutes } from './referentialFixtures.js';

test.describe('MSC Referential - 5. UN Location Codes Workflow', () => {

  test('UN/LOCODE explorer loads global trade locations and preserves code formatting', async ({ page }) => {
    await setupReferentialMockRoutes(page);
    await loginAsSuperAdmin(page);
    await page.goto('/dashboard/referential?tab=unlocodes');
    await page.waitForLoadState('domcontentloaded');

    const table = page.getByTestId('unlocations-table');
    await expect(table).toBeVisible();
    await expect(table.locator('tbody tr')).toHaveCount(4);
    await expect(table).toContainText('USNYC');
    await expect(table).toContainText('Port of New York');
    await expect(table).toContainText('NLRTM');
    await expect(table).toContainText('Rotterdam Port Gateway');

    await captureScreenshot(page, '101_unlocodes_explorer_list');
  });

  test('Filtering by country code and 5-character port code narrows results accurately', async ({ page }) => {
    await setupReferentialMockRoutes(page);
    await loginAsSuperAdmin(page);
    await page.goto('/dashboard/referential?tab=unlocodes');
    await page.waitForLoadState('domcontentloaded');

    // 1. Enter country code "US"
    const countryInput = page.getByTestId('input-country-filter');
    await countryInput.fill('us'); // Should auto uppercase
    await expect(countryInput).toHaveValue('US');

    await page.getByTestId('btn-submit-unlocode-search').click();

    const table = page.getByTestId('unlocations-table');
    await expect(table.locator('tbody tr')).toHaveCount(1);
    await expect(table).toContainText('USNYC');
    await expect(table).toContainText('Port of New York');
    await expect(table).not.toContainText('NLRTM');

    await captureScreenshot(page, '102_unlocodes_search_country_filter');

    // 2. Reset search
    await page.getByTestId('btn-reset-unlocode-search').click();
    await expect(table.locator('tbody tr')).toHaveCount(4);
  });

  test('Clicking Inspect opens UN/LOCODE detail drawer with geographic trade hub attributes', async ({ page }) => {
    await setupReferentialMockRoutes(page);
    await loginAsSuperAdmin(page);
    await page.goto('/dashboard/referential?tab=unlocodes');
    await page.waitForLoadState('domcontentloaded');

    const table = page.getByTestId('unlocations-table');
    const inspectBtn = table.getByRole('button', { name: /Inspect/i }).first();
    await expect(inspectBtn).toBeVisible();
    await inspectBtn.click();

    const drawer = page.getByTestId('ref-detail-drawer');
    await expect(drawer).toBeVisible();
    await expect(drawer).toContainText('Location: USNYC');
    await expect(drawer).toContainText('UN/LOCODE');
    await expect(drawer).toContainText('USNYC');
    await expect(drawer).toContainText('Country Code');
    await expect(drawer).toContainText('US');
    await expect(drawer).toContainText('Location Name');
    await expect(drawer).toContainText('Port of New York');

    await captureScreenshot(page, '103_unlocode_detail_drawer');

    // Close drawer
    await page.getByTestId('ref-drawer-close').click();
    await expect(drawer).not.toBeVisible();
  });

});

