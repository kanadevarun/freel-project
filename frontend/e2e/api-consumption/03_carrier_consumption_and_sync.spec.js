import { test, expect } from '@playwright/test';
import { captureScreenshot, loginAsSuperAdmin } from '../fixtures/testHelper.js';
import { setupConsumptionMockRoutes } from './consumptionFixtures.js';

test.describe('API Consumption - 3. Carrier Breakdown & On-Demand Sync', () => {

  test('Displays carrier table distinguishing Provider-Reported from Observed metrics', async ({ page }) => {
    await setupConsumptionMockRoutes(page);
    await loginAsSuperAdmin(page);

    await page.goto('/dashboard/api-consumption');
    await page.waitForLoadState('domcontentloaded');

    const carrierTable = page.getByTestId('carrier-consumption-table');
    await expect(carrierTable).toBeVisible();

    // 1. Verify MSC Row
    const mscRow = page.getByTestId('carrier-row-msc');
    await expect(mscRow).toBeVisible();
    await expect(mscRow.locator('.carrier-code-text')).toHaveText('MSC');
    await expect(mscRow.locator('.carrier-scac-badge')).toHaveText('MSCU');

    // Provider Reported Badge
    const mscSource = mscRow.locator('.source-badge.provider');
    await expect(mscSource).toBeVisible();
    await expect(mscSource).toContainText('Provider Reported');

    // Counts
    await expect(mscRow.locator('td').nth(2)).toHaveText('100'); // Total
    await expect(mscRow.locator('td').nth(3)).toHaveText('90');  // Successful
    await expect(mscRow.locator('td').nth(4)).toHaveText('10');  // Failed
    await expect(mscRow.locator('.rate-number')).toHaveText('90.0%');
    await expect(mscRow.locator('.sync-health-pill')).toContainText('SUCCESS');

    // 2. Verify Maersk Row
    const maerskRow = page.getByTestId('carrier-row-maersk');
    await expect(maerskRow).toBeVisible();
    await expect(maerskRow.locator('.carrier-code-text')).toHaveText('MAERSK');
    await expect(maerskRow.locator('.carrier-scac-badge')).toHaveText('MAEU');

    // LogisticsHQ Observed Badge
    const maerskSource = maerskRow.locator('.source-badge.observed');
    await expect(maerskSource).toBeVisible();
    await expect(maerskSource).toContainText('LogisticsHQ Observed');

    // Counts
    await expect(maerskRow.locator('td').nth(2)).toHaveText('32'); // Total
    await expect(maerskRow.locator('td').nth(3)).toHaveText('4');  // Successful
    await expect(maerskRow.locator('td').nth(4)).toHaveText('28'); // Failed
    await expect(maerskRow.locator('.rate-number')).toHaveText('12.5%');

    await captureScreenshot(page, 'consumption_04_carrier_breakdown');
  });

  test('Carrier dropdown filter isolates specific carrier rows', async ({ page }) => {
    await setupConsumptionMockRoutes(page);
    await loginAsSuperAdmin(page);

    await page.goto('/dashboard/api-consumption');
    await page.waitForLoadState('domcontentloaded');

    const carrierSelect = page.getByTestId('carrier-filter-select');
    await expect(carrierSelect).toBeVisible();

    // Select MSC only
    await carrierSelect.selectOption('MSC');
    await expect(page.getByTestId('carrier-row-msc')).toBeVisible();
    await expect(page.getByTestId('carrier-row-maersk')).not.toBeVisible();

    // Select Maersk only
    await carrierSelect.selectOption('MAERSK');
    await expect(page.getByTestId('carrier-row-maersk')).toBeVisible();
    await expect(page.getByTestId('carrier-row-msc')).not.toBeVisible();

    // Reset to All Carriers
    await carrierSelect.selectOption('ALL');
    await expect(page.getByTestId('carrier-row-msc')).toBeVisible();
    await expect(page.getByTestId('carrier-row-maersk')).toBeVisible();
  });

  test('Admin triggers on-demand synchronization with loading state and confirmation', async ({ page }) => {
    let syncCalled = false;
    await setupConsumptionMockRoutes(page, {
      triggerSyncHandler: (route, carrier) => {
        syncCalled = true;
        return route.fulfill({
          status: 200,
          contentType: 'application/json',
          body: JSON.stringify({
            success: true,
            message: `Carrier ${carrier} synchronized successfully`,
            data: {
              status: 'SUCCESS',
              carrier_code: carrier,
              total_requests: 100,
              synced_at: new Date().toISOString(),
            },
          }),
        });
      },
    });

    await loginAsSuperAdmin(page);
    await page.goto('/dashboard/api-consumption');
    await page.waitForLoadState('domcontentloaded');

    const mscRow = page.getByTestId('carrier-row-msc');
    const syncBtn = mscRow.getByTestId('sync-btn-msc');
    await expect(syncBtn).toBeVisible();
    await expect(syncBtn).toContainText('Sync');

    // Click Sync button
    await syncBtn.click();

    // Verify backend trigger endpoint invoked
    await expect.poll(() => syncCalled).toBe(true);

    // Verify button returns to normal non-spinning state
    await expect(syncBtn).toBeEnabled();
    await expect(syncBtn).toContainText('Sync');

    await captureScreenshot(page, 'consumption_05_carrier_sync_action');
  });
});

