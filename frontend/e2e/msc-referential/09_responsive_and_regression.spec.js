import { test, expect } from '@playwright/test';
import { captureScreenshot, loginAsSuperAdmin } from '../fixtures/testHelper.js';
import { setupReferentialMockRoutes } from './referentialFixtures.js';

test.describe('MSC Referential - 9. Responsive Layout & Carrier Regression', () => {

  test('Responsive viewports maintain readable layout and navigation usability', async ({ page }) => {
    await setupReferentialMockRoutes(page);
    await loginAsSuperAdmin(page);

    // 1. Tablet Portrait (768 x 1024)
    await page.setViewportSize({ width: 768, height: 1024 });
    await page.goto('/dashboard/referential?tab=overview');
    await page.waitForLoadState('domcontentloaded');

    await expect(page.getByTestId('msc-referential-page')).toBeVisible();
    await expect(page.getByTestId('ref-overview-tab')).toBeVisible();
    await captureScreenshot(page, '113_referential_responsive_tablet');

    // 2. Mobile Touch (390 x 844)
    await page.setViewportSize({ width: 390, height: 844 });
    await page.goto('/dashboard/referential?tab=activities');
    await page.waitForLoadState('domcontentloaded');

    await expect(page.getByTestId('activities-table')).toBeVisible();
    await captureScreenshot(page, '114_referential_responsive_mobile');

    // Restore desktop viewport
    await page.setViewportSize({ width: 1440, height: 900 });
  });

  test('Regression: Commercial Schedules module loads and renders without regression', async ({ page }) => {
    await loginAsSuperAdmin(page);
    await page.goto('/dashboard/schedules');
    await page.waitForLoadState('domcontentloaded');

    await expect(page.getByRole('heading', { name: /MSC Commercial Schedules/i, level: 1 })).toBeVisible({ timeout: 10000 });
    await captureScreenshot(page, '115_regression_commercial_schedules');
  });

  test('Regression: Operational Vessel Schedules module renders without regression', async ({ page }) => {
    await loginAsSuperAdmin(page);
    await page.goto('/dashboard/operational-schedules');
    await page.waitForLoadState('domcontentloaded');

    await expect(page.getByRole('heading', { name: /MSC Operational Vessel Schedule/i, level: 1 })).toBeVisible({ timeout: 10000 });
    await captureScreenshot(page, '116_regression_operational_schedules');
  });

  test('Regression: Just-In-Time (JIT) Calls module renders without regression', async ({ page }) => {
    await loginAsSuperAdmin(page);
    await page.goto('/dashboard/jit-events');
    await page.waitForLoadState('domcontentloaded');

    await expect(page.getByRole('heading', { name: /MSC Just-in-Time/i, level: 1 })).toBeVisible({ timeout: 10000 });
    await captureScreenshot(page, '117_regression_jit_events');
  });

  test('Regression: Contract Rates Explorer renders without regression', async ({ page }) => {
    await loginAsSuperAdmin(page);
    await page.goto('/dashboard/contract-rates');
    await page.waitForLoadState('domcontentloaded');

    await expect(page.getByRole('heading', { name: /MSC Contract Rate Explorer/i, level: 1 })).toBeVisible({ timeout: 10000 });
    await captureScreenshot(page, '118_regression_contract_rates');
  });

});
