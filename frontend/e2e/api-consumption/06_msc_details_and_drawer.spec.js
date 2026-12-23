import { test, expect } from '@playwright/test';
import { captureScreenshot, loginAsSuperAdmin } from '../fixtures/testHelper.js';
import { setupConsumptionMockRoutes } from './consumptionFixtures.js';

test.describe('API Consumption - 6. MSC Carrier Details & Slide-Out Drawer', () => {

  test('Opens MSC inspection drawer and renders provider KPIs and endpoint breakdown', async ({ page }) => {
    await setupConsumptionMockRoutes(page);
    await loginAsSuperAdmin(page);

    await page.goto('/dashboard/api-consumption');
    await page.waitForLoadState('domcontentloaded');

    // Click Inspect on MSC row
    const mscRow = page.getByTestId('carrier-row-msc');
    const inspectBtn = mscRow.getByTestId('inspect-btn-msc');
    await expect(inspectBtn).toBeVisible();
    await inspectBtn.click();

    // Verify slide-out drawer opens
    const drawer = page.getByTestId('carrier-detail-drawer');
    await expect(drawer).toBeVisible();

    // Header & identity
    await expect(drawer.locator('.drawer-title')).toHaveText('MSC Carrier Details');
    await expect(drawer.locator('.drawer-scac-tag')).toHaveText('MSCU');

    // Provider Source Banner
    await expect(drawer.locator('.drawer-source-banner')).toContainText('Authoritative Provider Telemetry');

    // KPI Metrics in Drawer
    await expect(drawer.locator('.drawer-kpi-grid')).toContainText('100'); // Total
    await expect(drawer.locator('.drawer-kpi-grid')).toContainText('90');  // Success
    await expect(drawer.locator('.drawer-kpi-grid')).toContainText('10');  // Failures
    await expect(drawer.locator('.drawer-kpi-grid')).toContainText('90.00%'); // Rate

    // Endpoint Cards
    const endpoint0 = page.getByTestId('drawer-api-card-0');
    await expect(endpoint0).toBeVisible();
    await expect(endpoint0).toContainText('Track & Trace API');
    await expect(endpoint0).toContainText('91.7%');
    await expect(endpoint0).toContainText('Total: 60');
    await expect(endpoint0).toContainText('Success: 55');
    await expect(endpoint0).toContainText('Failed: 5');

    await captureScreenshot(page, 'consumption_10_msc_detail_drawer');
  });

  test('Masks sensitive identifiers by default and allows toggle with admin authorization', async ({ page }) => {
    await setupConsumptionMockRoutes(page);
    await loginAsSuperAdmin(page);

    await page.goto('/dashboard/api-consumption');
    await page.waitForLoadState('domcontentloaded');

    await page.getByTestId('inspect-btn-msc').click();
    const drawer = page.getByTestId('carrier-detail-drawer');
    await expect(drawer).toBeVisible();

    // Check masked state by default
    const clientAttr = drawer.locator('.attribute-row').filter({ hasText: 'Client ID' });
    await expect(clientAttr.locator('.attr-value')).toHaveText('••••••••••••••••••••••••');

    const callerAttr = drawer.locator('.attribute-row').filter({ hasText: 'Caller Identity' });
    await expect(callerAttr.locator('.attr-value')).toHaveText('••••••••••••••••••••••••');

    // Click Reveal toggle
    const toggleBtn = page.getByTestId('toggle-sensitive-btn');
    await expect(toggleBtn).toBeVisible();
    await expect(toggleBtn).toContainText('Reveal');
    await toggleBtn.click();

    // Verify revealed
    await expect(clientAttr.locator('.attr-value')).toHaveText('msc-apim-prod-009');
    await expect(callerAttr.locator('.attr-value')).toContainText('LogisticsHQ Gateway');

    // Click Hide toggle
    await expect(toggleBtn).toContainText('Hide');
    await toggleBtn.click();

    // Re-masked
    await expect(clientAttr.locator('.attr-value')).toHaveText('••••••••••••••••••••••••');
  });

  test('Closes drawer cleanly via close button and backdrop click without residual DOM state', async ({ page }) => {
    await setupConsumptionMockRoutes(page);
    await loginAsSuperAdmin(page);

    await page.goto('/dashboard/api-consumption');
    await page.waitForLoadState('domcontentloaded');

    // Open drawer
    await page.getByTestId('inspect-btn-msc').click();
    await expect(page.getByTestId('carrier-detail-drawer')).toBeVisible();

    // Close via X button
    await page.getByTestId('drawer-close-btn').click();
    await expect(page.getByTestId('carrier-detail-drawer')).not.toBeVisible();

    // Re-open and close via backdrop click
    await page.getByTestId('inspect-btn-msc').click();
    await expect(page.getByTestId('carrier-detail-drawer')).toBeVisible();

    // Click backdrop
    await page.getByTestId('carrier-drawer-backdrop').click({ position: { x: 10, y: 10 } });
    await expect(page.getByTestId('carrier-detail-drawer')).not.toBeVisible();
  });
});

