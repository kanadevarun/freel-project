import { test, expect } from '@playwright/test';
import { captureScreenshot, loginAsSuperAdmin } from '../fixtures/testHelper.js';
import { setupConsumptionMockRoutes, MOCK_EMPTY_OVERVIEW, MOCK_CONSUMPTION_OVERVIEW } from './consumptionFixtures.js';

test.describe('API Consumption - 7. Loading, Empty & Error Resilience States', () => {

  test('Renders clean empty states when no carrier telemetry exists for selected window', async ({ page }) => {
    await setupConsumptionMockRoutes(page, {
      overviewData: MOCK_EMPTY_OVERVIEW,
      apiBreakdownItems: [],
    });
    await loginAsSuperAdmin(page);

    await page.goto('/dashboard/api-consumption');
    await page.waitForLoadState('domcontentloaded');

    // KPI cards show 0
    const totalCard = page.getByTestId('kpi-total-requests');
    await expect(totalCard.locator('.kpi-value')).toHaveText('0');

    const rateCard = page.getByTestId('kpi-success-rate');
    await expect(rateCard.locator('.kpi-value')).toHaveText('0.00%');

    // Carrier Table shows empty state
    const tableEmpty = page.getByTestId('carrier-table-empty');
    await expect(tableEmpty).toBeVisible();
    await expect(tableEmpty).toContainText('No Carrier Consumption Data Available');

    // API breakdown shows empty state
    const apiEmpty = page.getByTestId('api-breakdown-empty');
    await expect(apiEmpty).toBeVisible();
    await expect(apiEmpty).toContainText('No API metrics match your filters');

    await captureScreenshot(page, 'consumption_11_empty_states');
  });

  test('Displays informative error alert with retry button when backend service fails', async ({ page }) => {
    let failFirstCall = true;

    await setupConsumptionMockRoutes(page, {
      overviewHandler: (route) => {
        if (failFirstCall) {
          return route.fulfill({
            status: 502,
            contentType: 'application/json',
            body: JSON.stringify({
              success: false,
              message: 'Carrier APIM gateway connection timeout (502)',
              error: { code: 'CARRIER_TIMEOUT' },
            }),
          });
        }
        return route.fulfill({
          status: 200,
          contentType: 'application/json',
          body: JSON.stringify({
            success: true,
            data: MOCK_CONSUMPTION_OVERVIEW,
          }),
        });
      },
    });

    await loginAsSuperAdmin(page);
    await page.goto('/dashboard/api-consumption');
    await page.waitForLoadState('domcontentloaded');

    // Verify error banner is visible
    const errorBanner = page.getByTestId('consumption-error-banner');
    await expect(errorBanner).toBeVisible();
    await expect(errorBanner).toContainText('Carrier APIM gateway connection timeout');

    // Click Retry button
    failFirstCall = false;
    const retryBtn = errorBanner.locator('.error-retry-btn');
    await expect(retryBtn).toBeVisible();
    await retryBtn.click();

    // Verify error banner disappears and dashboard loads successfully
    await expect(errorBanner).not.toBeVisible();
    await expect(page.getByTestId('kpi-total-requests')).toBeVisible();

    await captureScreenshot(page, 'consumption_12_error_banner_and_retry');
  });
});

