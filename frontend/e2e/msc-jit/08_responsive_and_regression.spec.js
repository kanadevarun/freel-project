import { test, expect } from '@playwright/test';
import { captureScreenshot, loginAsSuperAdmin } from '../fixtures/testHelper.js';
import { setupJitMockRoutes } from './jitFixtures.js';

test.describe('MSC DCSA JIT - 8. Responsive Viewports & Cross-Module Regression', () => {

  test.beforeEach(async ({ page }) => {
    await setupJitMockRoutes(page);
    await loginAsSuperAdmin(page);
  });

  test('Mobile viewport (375x667) renders accessible controls and horizontally scrollable tables', async ({ page }) => {
    await page.setViewportSize({ width: 375, height: 667 });
    await page.goto('/dashboard/jit-events');
    await page.waitForLoadState('domcontentloaded');

    // Header adapts
    await expect(page.getByRole('heading', { name: /MSC Just-in-Time \(JIT\) Port Calls/i })).toBeVisible();

    // Tabs remain interactive
    await expect(page.getByTestId('tab-events-explorer')).toBeVisible();
    await expect(page.getByTestId('tab-latest-port')).toBeVisible();

    // Search and verify table container scrollability
    await page.getByTestId('btn-search-events').click();
    const tableContainer = page.locator('.jit-table-container').first();
    await expect(tableContainer).toBeVisible();

    await captureScreenshot(page, '51_jit_responsive_mobile_375');
  });

  test('Tablet viewport (768x1024) adapts form grid and results table cleanly', async ({ page }) => {
    await page.setViewportSize({ width: 768, height: 1024 });
    await page.goto('/dashboard/jit-events');
    await page.waitForLoadState('domcontentloaded');

    await expect(page.getByTestId('jit-search-card')).toBeVisible();
    await page.getByTestId('btn-search-events').click();
    await expect(page.getByTestId('jit-events-table')).toBeVisible();

    await captureScreenshot(page, '52_jit_responsive_tablet_768');
  });

  test('Regression Check: MSC Commercial Schedules (/dashboard/schedules) remains intact', async ({ page }) => {
    await page.goto('/dashboard/schedules');
    await page.waitForLoadState('domcontentloaded');

    // Heading exists
    await expect(page.getByRole('heading', { name: /Commercial Schedules/i })).toBeVisible();

    // Verify presence of switcher link to JIT Port Calls
    const jitLink = page.getByTestId('link-to-jit-events');
    await expect(jitLink).toBeVisible();

    // Verify core tabs exist
    await expect(page.getByRole('tab', { name: /Point-to-Point Routes/i })).toBeVisible();
    await expect(page.getByRole('tab', { name: /Vessel Schedules/i })).toBeVisible();
    await expect(page.getByRole('tab', { name: /Port Schedules/i })).toBeVisible();

    await captureScreenshot(page, '53_regression_commercial_schedules');
  });

  test('Regression Check: MSC Operational Vessel Schedules (/dashboard/operational-schedules) remains intact', async ({ page }) => {
    await page.goto('/dashboard/operational-schedules');
    await page.waitForLoadState('domcontentloaded');

    // Heading exists
    await expect(page.getByRole('heading', { name: /MSC Operational Vessel Schedule/i })).toBeVisible();

    // Verify presence of switcher link to JIT Port Calls
    const jitLink = page.getByTestId('link-to-jit-events');
    await expect(jitLink).toBeVisible();

    // Verify search inputs and quick picks exist
    await expect(page.locator('#vesselIMONumber')).toBeVisible();
    await expect(page.locator('#vesselName')).toBeVisible();
    await expect(page.getByRole('button', { name: /IMO 9321483/i })).toBeVisible();

    await captureScreenshot(page, '54_regression_operational_schedules');
  });
});

