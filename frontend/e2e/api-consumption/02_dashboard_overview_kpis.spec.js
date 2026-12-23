import { test, expect } from '@playwright/test';
import { captureScreenshot, loginAsSuperAdmin } from '../fixtures/testHelper.js';
import { setupConsumptionMockRoutes, MOCK_CONSUMPTION_OVERVIEW } from './consumptionFixtures.js';

test.describe('API Consumption - 2. Dashboard Overview & KPI Metrics', () => {

  test('Renders all 4 KPI cards with accurate values and strict percentage calculations', async ({ page }) => {
    await setupConsumptionMockRoutes(page);
    await loginAsSuperAdmin(page);

    await page.goto('/dashboard/api-consumption');
    await page.waitForLoadState('domcontentloaded');

    // 1. Total Requests Card
    const totalCard = page.getByTestId('kpi-total-requests');
    await expect(totalCard).toBeVisible();
    await expect(totalCard.locator('.kpi-label')).toHaveText('TOTAL API REQUESTS');
    await expect(totalCard.locator('.kpi-value')).toHaveText('132');
    await expect(totalCard.locator('.kpi-tag')).toContainText('2 Carriers Monitored');
    await expect(totalCard.locator('.kpi-period-label')).toHaveText('CURRENT MONTH');

    // 2. Successful Requests Card
    const successCard = page.getByTestId('kpi-successful-requests');
    await expect(successCard).toBeVisible();
    await expect(successCard.locator('.kpi-label')).toHaveText('SUCCESSFUL REQUESTS');
    await expect(successCard.locator('.kpi-value')).toHaveText('94');
    await expect(successCard.locator('.kpi-subtext')).toContainText('71.21% of total');

    // 3. Failed Requests Card
    const failedCard = page.getByTestId('kpi-failed-requests');
    await expect(failedCard).toBeVisible();
    await expect(failedCard.locator('.kpi-label')).toHaveText('FAILED REQUESTS');
    await expect(failedCard.locator('.kpi-value')).toHaveText('38');
    await expect(failedCard.locator('.kpi-subtext')).toContainText('28.79% failure rate');

    // 4. Success Rate Card
    const rateCard = page.getByTestId('kpi-success-rate');
    await expect(rateCard).toBeVisible();
    await expect(rateCard.locator('.kpi-label')).toHaveText('SUCCESS RATE');
    // STRICT MATHEMATICAL ACCURACY: (94 / 132) * 100 = 71.21%
    await expect(rateCard.locator('.kpi-value')).toHaveText('71.21%');
    await expect(rateCard.locator('.kpi-status-badge')).toContainText('Critical'); // < 80% is Critical

    // Verify progress bar width corresponds to 71.21%
    const fill = rateCard.locator('.kpi-progress-bar-fill');
    await expect(fill).toBeVisible();
    const styleAttr = await fill.getAttribute('style');
    expect(styleAttr).toContain('71.21%');

    // Verify consolidated source indicator
    await expect(rateCard.locator('.kpi-source-pill')).toHaveText('Consolidated');

    await captureScreenshot(page, 'consumption_03_kpi_cards');
  });

  test('Freshness indicator displays timestamp and Refresh button triggers data reload', async ({ page }) => {
    let overviewCalls = 0;
    await setupConsumptionMockRoutes(page, {
      overviewHandler: (route) => {
        overviewCalls++;
        return route.fulfill({
          status: 200,
          contentType: 'application/json',
          body: JSON.stringify({
            success: true,
            message: 'Overview loaded',
            data: MOCK_CONSUMPTION_OVERVIEW,
          }),
        });
      },
    });

    await loginAsSuperAdmin(page);
    await page.goto('/dashboard/api-consumption');
    await page.waitForLoadState('domcontentloaded');

    // Verify freshness text is rendered
    const freshness = page.locator('.freshness-indicator');
    await expect(freshness).toBeVisible();
    await expect(freshness).toContainText(/Last updated:/i);

    const initialCalls = overviewCalls;
    expect(initialCalls).toBeGreaterThanOrEqual(1);

    // Click Refresh button
    const refreshBtn = page.getByTestId('refresh-btn');
    await expect(refreshBtn).toBeVisible();
    await refreshBtn.click();

    // Verify backend call counter increments
    await expect.poll(() => overviewCalls).toBeGreaterThan(initialCalls);
  });
});

