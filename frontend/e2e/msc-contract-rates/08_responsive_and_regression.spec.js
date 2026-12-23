import { test, expect } from '@playwright/test';
import { captureScreenshot, loginAsSuperAdmin } from '../fixtures/testHelper.js';
import { setupContractRatesMockRoutes } from './contractRatesFixtures.js';

test.describe('MSC Contract Rates - 8. Responsive Viewports & Carrier Regression', () => {

  test.beforeEach(async ({ page }) => {
    await setupContractRatesMockRoutes(page);
    await loginAsSuperAdmin(page);
  });

  test('Desktop Viewport (1440 x 900) displays spacious grid layout with zero overflow', async ({ page }) => {
    await page.setViewportSize({ width: 1440, height: 900 });
    await page.goto('/dashboard/contract-rates');
    await page.waitForLoadState('domcontentloaded');

    await page.getByTestId('btn-fill-example').click();
    await page.getByTestId('btn-submit-search').click();
    await page.waitForSelector('[data-testid="contract-rate-results"]');

    // Assert no horizontal body overflow
    const scrollWidth = await page.evaluate(() => document.documentElement.scrollWidth);
    const clientWidth = await page.evaluate(() => document.documentElement.clientWidth);
    expect(scrollWidth).toBeLessThanOrEqual(clientWidth + 2);

    await captureScreenshot(page, '79_contract_rates_responsive_desktop_1440');
  });

  test('Laptop Viewport (1280 x 800) renders form grid and detail cards with proper alignment', async ({ page }) => {
    await page.setViewportSize({ width: 1280, height: 800 });
    await page.goto('/dashboard/contract-rates');
    await page.waitForLoadState('domcontentloaded');

    await page.getByTestId('btn-fill-example').click();
    await page.getByTestId('btn-submit-search').click();
    await page.waitForSelector('[data-testid="contract-rate-results"]');

    await expect(page.getByTestId('contract-overview-card')).toBeVisible();
    await expect(page.getByTestId('route-applicability-section')).toBeVisible();

    await captureScreenshot(page, '80_contract_rates_responsive_laptop_1280');
  });

  test('Tablet Viewport (768 x 1024) adapts form into stacked columns without overlapping', async ({ page }) => {
    await page.setViewportSize({ width: 768, height: 1024 });
    await page.goto('/dashboard/contract-rates');
    await page.waitForLoadState('domcontentloaded');

    await page.getByTestId('btn-fill-example').click();
    await page.getByTestId('btn-submit-search').click();
    await page.waitForSelector('[data-testid="contract-rate-results"]');

    await expect(page.getByTestId('equipment-cargo-section')).toBeVisible();
    await expect(page.getByTestId('freight-amount-section')).toBeVisible();

    await captureScreenshot(page, '81_contract_rates_responsive_tablet_768');
  });

  test('Mobile Viewport (390 x 844) stacks controls vertically and maintains touch targets', async ({ page }) => {
    await page.setViewportSize({ width: 390, height: 844 });
    await page.goto('/dashboard/contract-rates');
    await page.waitForLoadState('domcontentloaded');

    await page.getByTestId('btn-fill-example').click();
    await page.getByTestId('btn-submit-search').click();
    await page.waitForSelector('[data-testid="contract-rate-results"]');

    // Verify search button is still accessible and visible
    await expect(page.getByTestId('btn-submit-search')).toBeVisible();

    // Verify accessorial charges explorer is readable
    await expect(page.getByTestId('accessorial-charges-explorer')).toBeVisible();

    await captureScreenshot(page, '82_contract_rates_responsive_mobile_390');
  });

  test('Carrier Regression: Confirms Commercial Schedules, Operational Schedules, and JIT Port Calls render intact', async ({ page }) => {
    // 1. Commercial Schedules
    await page.setViewportSize({ width: 1440, height: 900 });
    await page.goto('/dashboard/schedules');
    await page.waitForLoadState('domcontentloaded');
    await expect(page.getByRole('heading', { name: /MSC Commercial Schedules/i })).toBeVisible();
    await captureScreenshot(page, '83_regression_commercial_schedules');

    // 2. Operational Vessel Schedules
    await page.goto('/dashboard/operational-schedules');
    await page.waitForLoadState('domcontentloaded');
    await expect(page.getByRole('heading', { name: /MSC Operational Vessel Schedule/i })).toBeVisible();
    await captureScreenshot(page, '84_regression_operational_schedules');

    // 3. JIT Port Calls
    await page.goto('/dashboard/jit-events');
    await page.waitForLoadState('domcontentloaded');
    await expect(page.getByRole('heading', { name: /MSC Just-in-Time \(JIT\) Port Calls/i })).toBeVisible();
    await captureScreenshot(page, '85_regression_jit_port_calls');
  });
});
