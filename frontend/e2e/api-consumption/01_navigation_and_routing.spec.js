import { test, expect } from '@playwright/test';
import { captureScreenshot, loginAsSuperAdmin } from '../fixtures/testHelper.js';
import { setupConsumptionMockRoutes } from './consumptionFixtures.js';

test.describe('API Consumption - 1. Navigation & Routing', () => {

  test('SuperPortal admin authenticates and navigates to API Consumption via Sidebar', async ({ page }) => {
    await setupConsumptionMockRoutes(page);
    await loginAsSuperAdmin(page);

    // Verify sidebar item for API Consumption exists under ADMIN section
    const sidebarLink = page.getByRole('link', { name: /API Consumption/i });
    await expect(sidebarLink).toBeVisible();

    // Click API Consumption
    await sidebarLink.click();
    await page.waitForURL('**/dashboard/api-consumption**', { timeout: 10000 });

    // Verify header and compliance badges
    await expect(page.getByRole('heading', { name: /Carrier API Consumption/i, level: 1 })).toBeVisible();
    await expect(page.locator('.header-tag.blue')).toContainText('SuperPortal Administration');
    await expect(page.locator('.header-tag.green')).toContainText('Carrier Independent');
    await expect(page.locator('.header-tag.purple')).toContainText('Telemetry & Quotas');

    // Verify active sidebar link is highlighted
    await expect(sidebarLink).toHaveClass(/active/);

    // Verify absence of sensitive secrets in DOM
    const htmlContent = await page.content();
    expect(htmlContent).not.toContain('Ocp-Apim-Subscription-Key');
    expect(htmlContent).not.toContain('CARRIER_ENCRYPTION_KEY');
    expect(htmlContent).not.toContain('ocp-apim-test-key');

    await captureScreenshot(page, 'consumption_01_sidebar_navigation');
  });

  test('Direct URL navigation to /dashboard/api-consumption loads dashboard directly', async ({ page }) => {
    await setupConsumptionMockRoutes(page);
    await loginAsSuperAdmin(page);

    await page.goto('/dashboard/api-consumption');
    await page.waitForLoadState('domcontentloaded');

    await expect(page.getByTestId('api-consumption-page')).toBeVisible();
    await expect(page.getByTestId('consumption-filter-bar')).toBeVisible();
    await expect(page.getByTestId('consumption-kpi-grid')).toBeVisible();
  });

  test('Legacy and convenience aliases redirect cleanly to /dashboard/api-consumption', async ({ page }) => {
    await setupConsumptionMockRoutes(page);
    await loginAsSuperAdmin(page);

    const aliases = [
      '/dashboard/carrier-consumption',
      '/carrier-consumption',
      '/dashboard/settings/api-consumption',
    ];

    for (const alias of aliases) {
      await page.goto(alias);
      await page.waitForURL('**/dashboard/api-consumption**', { timeout: 10000 });
      expect(page.url()).toContain('/dashboard/api-consumption');
      await expect(page.getByTestId('api-consumption-page')).toBeVisible();
    }
  });

  test('Browser refresh and back/forward history preserves dashboard state', async ({ page }) => {
    await setupConsumptionMockRoutes(page);
    await loginAsSuperAdmin(page);

    await page.goto('/dashboard/api-consumption?period=YESTERDAY&tab=carriers');
    await page.waitForLoadState('domcontentloaded');

    // Verify YESTERDAY tab active
    const yesterdayTab = page.getByTestId('period-tab-yesterday');
    await expect(yesterdayTab).toHaveClass(/active/);

    // Verify Carriers section active
    const carriersSectionTab = page.getByTestId('section-tab-carriers');
    await expect(carriersSectionTab).toHaveClass(/active/);

    // Reload page
    await page.reload();
    await page.waitForLoadState('domcontentloaded');

    // Confirm state preserved after reload
    await expect(page.getByTestId('period-tab-yesterday')).toHaveClass(/active/);
    await expect(page.getByTestId('section-tab-carriers')).toHaveClass(/active/);

    // Navigate to dashboard home and back
    await page.goto('/dashboard');
    await page.waitForLoadState('domcontentloaded');
    await page.goBack();
    await page.waitForURL('**/dashboard/api-consumption**', { timeout: 10000 });
    await expect(page.getByTestId('api-consumption-page')).toBeVisible();

    await captureScreenshot(page, 'consumption_02_browser_navigation');
  });
});
