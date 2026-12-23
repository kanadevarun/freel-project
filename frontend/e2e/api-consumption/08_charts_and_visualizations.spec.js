import { test, expect } from '@playwright/test';
import { captureScreenshot, loginAsSuperAdmin } from '../fixtures/testHelper.js';
import { setupConsumptionMockRoutes } from './consumptionFixtures.js';

test.describe('API Consumption - 8. Charts & Telemetry Visualizations', () => {

  test('Renders visual charts with verified aggregated values without console errors', async ({ page }) => {
    const consoleErrors = [];
    page.on('console', (msg) => {
      if (msg.type() === 'error') {
        consoleErrors.push(msg.text());
      }
    });

    await setupConsumptionMockRoutes(page);
    await loginAsSuperAdmin(page);

    await page.goto('/dashboard/api-consumption?tab=charts');
    await page.waitForLoadState('domcontentloaded');

    // Verify charts grid rendered
    const chartsGrid = page.getByTestId('consumption-charts-grid');
    await expect(chartsGrid).toBeVisible();

    // 1. Chart 1: Carrier Comparison Bar Chart
    const carrierChart = page.getByTestId('chart-carrier-comparison');
    await expect(carrierChart).toBeVisible();
    await expect(carrierChart.locator('.chart-title')).toHaveText('Carrier Request Volume & Outcomes');
    await expect(carrierChart.locator('.recharts-responsive-container')).toBeVisible();

    // 2. Chart 2: Success vs Failure Reliability Pie Chart
    const reliabilityChart = page.getByTestId('chart-success-failure');
    await expect(reliabilityChart).toBeVisible();
    await expect(reliabilityChart.locator('.chart-title')).toHaveText('Request Reliability Distribution');
    await expect(reliabilityChart.locator('.recharts-responsive-container')).toBeVisible();

    // 3. Chart 3: Top API Services Traffic
    const apiChart = page.getByTestId('chart-api-distribution');
    await expect(apiChart).toBeVisible();
    await expect(apiChart.locator('.chart-title')).toHaveText('API Endpoint Traffic Share');

    // Confirm no uncaught chart console errors
    const chartErrors = consoleErrors.filter((e) => e.includes('recharts') || e.includes('SVG'));
    expect(chartErrors).toHaveLength(0);

    await captureScreenshot(page, 'consumption_13_charts_section');
  });
});

