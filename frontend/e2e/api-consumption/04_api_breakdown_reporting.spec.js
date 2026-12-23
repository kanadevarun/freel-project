import { test, expect } from '@playwright/test';
import { captureScreenshot, loginAsSuperAdmin } from '../fixtures/testHelper.js';
import { setupConsumptionMockRoutes } from './consumptionFixtures.js';

test.describe('API Consumption - 4. API-Level Breakdown & Real-Time Filtering', () => {

  test('Renders API-level breakdown table with endpoint paths, latency, and status codes', async ({ page }) => {
    await setupConsumptionMockRoutes(page);
    await loginAsSuperAdmin(page);

    await page.goto('/dashboard/api-consumption');
    await page.waitForLoadState('domcontentloaded');

    const breakdownCard = page.getByTestId('api-breakdown-card');
    await expect(breakdownCard).toBeVisible();

    // Verify row items rendered
    const row0 = page.getByTestId('api-row-0');
    await expect(row0).toBeVisible();
    await expect(row0).toContainText('MSC');
    await expect(row0).toContainText('Track & Trace API');
    await expect(row0).toContainText('/dpo/v1/track-and-trace');
    await expect(row0).toContainText('PRODUCTION');
    await expect(row0).toContainText('60'); // Requests
    await expect(row0).toContainText('55'); // Success
    await expect(row0).toContainText('5');  // Failure
    await expect(row0).toContainText('91.7%');
    await expect(row0).toContainText('245 ms');

    await captureScreenshot(page, 'consumption_06_api_breakdown_table');
  });

  test('Real-time keyword search filters API breakdown table rows', async ({ page }) => {
    await setupConsumptionMockRoutes(page);
    await loginAsSuperAdmin(page);

    await page.goto('/dashboard/api-consumption');
    await page.waitForLoadState('domcontentloaded');

    const breakdownCard = page.getByTestId('api-breakdown-card');
    await expect(breakdownCard).toBeVisible();

    const searchInput = page.getByTestId('api-search-input');
    await expect(searchInput).toBeVisible();

    // 1. Search for "Referential"
    await searchInput.fill('Referential');
    await expect(breakdownCard.getByRole('cell', { name: 'Referential Master Data' })).toBeVisible();
    await expect(breakdownCard.getByRole('cell', { name: 'Track & Trace API' })).not.toBeVisible();
    await expect(breakdownCard.getByRole('cell', { name: 'Commercial Schedules API' })).not.toBeVisible();

    // 2. Search for non-existent endpoint
    await searchInput.fill('NonExistentService123');
    const emptyState = page.getByTestId('api-breakdown-empty');
    await expect(emptyState).toBeVisible();
    await expect(emptyState).toContainText('No API metrics match your filters');

    // 3. Clear search query
    await searchInput.clear();
    await expect(breakdownCard.getByRole('cell', { name: 'Track & Trace API' })).toBeVisible();
    await expect(breakdownCard.getByRole('cell', { name: 'Referential Master Data' })).toBeVisible();
  });

  test('Section navigation tab switches directly to dedicated API Breakdown view', async ({ page }) => {
    await setupConsumptionMockRoutes(page);
    await loginAsSuperAdmin(page);

    await page.goto('/dashboard/api-consumption');
    await page.waitForLoadState('domcontentloaded');

    const apiTabBtn = page.getByTestId('section-tab-apis');
    await expect(apiTabBtn).toBeVisible();
    await apiTabBtn.click();

    // Verify active tab highlight and URL param
    await expect(apiTabBtn).toHaveClass(/active/);
    await page.waitForURL('**tab=apis**', { timeout: 10000 });

    // Table is present and standalone
    await expect(page.getByTestId('api-breakdown-card')).toBeVisible();
    await expect(page.getByTestId('carrier-consumption-table')).not.toBeVisible();
  });
});
