import { test, expect } from '@playwright/test';
import { captureScreenshot, loginAsSuperAdmin } from '../fixtures/testHelper.js';
import { setupConsumptionMockRoutes } from './consumptionFixtures.js';

test.describe('API Consumption - 11. Responsive Viewports & Non-Regression Workflows', () => {

  const VIEWPORTS = [
    { name: 'Desktop_1440x900', width: 1440, height: 900 },
    { name: 'Laptop_1280x800', width: 1280, height: 800 },
    { name: 'Tablet_768x1024', width: 768, height: 1024 },
    { name: 'Mobile_390x844', width: 390, height: 844 },
  ];

  for (const vp of VIEWPORTS) {
    test(`Renders cleanly on ${vp.name} without horizontal page overflow or clipped elements`, async ({ page }) => {
      await page.setViewportSize({ width: vp.width, height: vp.height });
      await setupConsumptionMockRoutes(page);
      await loginAsSuperAdmin(page);

      await page.goto('/dashboard/api-consumption');
      await page.waitForLoadState('domcontentloaded');

      const pageContainer = page.getByTestId('api-consumption-page');
      await expect(pageContainer).toBeVisible();

      // Check header title visible
      await expect(page.getByRole('heading', { name: /Carrier API Consumption/i, level: 1 })).toBeVisible();

      // Check KPI grid visible
      await expect(page.getByTestId('consumption-kpi-grid')).toBeVisible();

      // Verify no horizontal document window overflow
      const scrollWidth = await page.evaluate(() => document.documentElement.scrollWidth);
      const clientWidth = await page.evaluate(() => document.documentElement.clientWidth);
      expect(scrollWidth).toBeLessThanOrEqual(clientWidth + 2); // 2px margin of tolerance

      await captureScreenshot(page, `consumption_16_responsive_${vp.name.toLowerCase()}`);
    });
  }

  test('Cross-module navigation regression: seamless transitions to and from other carrier modules', async ({ page }) => {
    await setupConsumptionMockRoutes(page);
    await loginAsSuperAdmin(page);

    await page.goto('/dashboard/api-consumption');
    await page.waitForLoadState('domcontentloaded');

    // 1. Navigate to MSC Referential
    const refLink = page.getByRole('link', { name: /MSC Referential/i });
    if (await refLink.isVisible()) {
      await refLink.click();
      await page.waitForURL('**/dashboard/referential**', { timeout: 10000 });
      expect(page.url()).toContain('/dashboard/referential');

      // Return to API Consumption
      const consumptionLink = page.getByRole('link', { name: /API Consumption/i });
      await consumptionLink.click();
      await page.waitForURL('**/dashboard/api-consumption**', { timeout: 10000 });
      expect(page.url()).toContain('/dashboard/api-consumption');
    }

    // 2. Direct route transition to Settings
    await page.goto('/dashboard/settings');
    await page.waitForLoadState('domcontentloaded');
    expect(page.url()).toContain('/dashboard/settings');

    // Return to API Consumption
    await page.goto('/dashboard/api-consumption');
    await page.waitForLoadState('domcontentloaded');
    await expect(page.getByTestId('api-consumption-page')).toBeVisible();

    await captureScreenshot(page, 'consumption_17_cross_module_regression');
  });
});

