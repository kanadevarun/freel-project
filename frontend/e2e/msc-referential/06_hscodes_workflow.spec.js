import { test, expect } from '@playwright/test';
import { captureScreenshot, loginAsSuperAdmin } from '../fixtures/testHelper.js';
import { setupReferentialMockRoutes } from './referentialFixtures.js';

test.describe('MSC Referential - 6. Harmonized System (HS) Codes Workflow', () => {

  test('HS Codes explorer displays international commodity tariff classifications', async ({ page }) => {
    await setupReferentialMockRoutes(page);
    await loginAsSuperAdmin(page);
    await page.goto('/dashboard/referential?tab=hscodes');
    await page.waitForLoadState('domcontentloaded');

    const table = page.getByTestId('hscodes-table');
    await expect(table).toBeVisible();
    await expect(table.locator('tbody tr')).toHaveCount(4);
    await expect(table).toContainText('0901.21');
    await expect(table).toContainText('Coffee, roasted: Not decaffeinated');
    await expect(table).toContainText('8471.30');

    await captureScreenshot(page, '104_hscodes_explorer_list');
  });

  test('Searching by commodity code highlights Chapter and Heading breakdown levels', async ({ page }) => {
    await setupReferentialMockRoutes(page);
    await loginAsSuperAdmin(page);
    await page.goto('/dashboard/referential?tab=hscodes');
    await page.waitForLoadState('domcontentloaded');

    const searchInput = page.getByTestId('input-hscode-search');
    await searchInput.fill('090121');
    await page.getByTestId('btn-submit-hscode-search').click();

    const table = page.getByTestId('hscodes-table');
    await expect(table.locator('tbody tr')).toHaveCount(1);
    await expect(table).toContainText('0901.21');
    await expect(table).toContainText('Coffee, roasted');

    // Verify Chapter and Heading badges
    await expect(table.locator('.ref-badge').first()).toContainText('Ch. 09');
    await expect(table).toContainText('0901');

    await captureScreenshot(page, '105_hscodes_search_breakdown');
  });

  test('Clicking Inspect opens HS code detail drawer with classification hierarchy', async ({ page }) => {
    await setupReferentialMockRoutes(page);
    await loginAsSuperAdmin(page);
    await page.goto('/dashboard/referential?tab=hscodes');
    await page.waitForLoadState('domcontentloaded');

    const table = page.getByTestId('hscodes-table');
    const inspectBtn = table.getByRole('button', { name: /Inspect/i }).first();
    await expect(inspectBtn).toBeVisible();
    await inspectBtn.click();

    const drawer = page.getByTestId('ref-detail-drawer');
    await expect(drawer).toBeVisible();
    await expect(drawer).toContainText('HS Code: 090121');
    await expect(drawer).toContainText('Harmonized System Code');
    await expect(drawer).toContainText('090121');
    await expect(drawer).toContainText('Chapter (2 digits)');
    await expect(drawer).toContainText('Heading (4 digits)');

    await captureScreenshot(page, '106_hscode_detail_drawer');

    // Close drawer
    await page.getByTestId('ref-drawer-close').click();
    await expect(drawer).not.toBeVisible();
  });

});
