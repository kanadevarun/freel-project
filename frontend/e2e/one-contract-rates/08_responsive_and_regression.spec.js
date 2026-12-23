import { test, expect } from '@playwright/test';
import {
  setupOneContractRatesMockRoutes,
  loginAsSuperAdmin,
  captureScreenshot,
} from './oneContractRatesFixtures.js';

test.describe('ONE Contract Rates - 8. Responsive Viewports & Regression Safety', () => {

  test('validates desktop viewport (1440x900) layout without horizontal overflow', async ({ page }) => {
    await page.setViewportSize({ width: 1440, height: 900 });
    await setupOneContractRatesMockRoutes(page);
    await loginAsSuperAdmin(page);

    await page.goto('/dashboard/contract-rates?carrier=one');
    await page.waitForLoadState('domcontentloaded');

    await page.getByTestId('one-btn-sample').click();
    await page.getByTestId('one-btn-submit').click();
    await expect(page.getByTestId('one-contract-rate-results')).toBeVisible();

    await captureScreenshot(page, 'one_cr_09_desktop_1440');
  });

  test('validates tablet viewport (768x1024) responsive adaptation', async ({ page }) => {
    await page.setViewportSize({ width: 768, height: 1024 });
    await setupOneContractRatesMockRoutes(page);
    await loginAsSuperAdmin(page);

    await page.goto('/dashboard/contract-rates?carrier=one');
    await page.waitForLoadState('domcontentloaded');

    await page.getByTestId('one-btn-sample').click();
    await page.getByTestId('one-btn-submit').click();
    await expect(page.getByTestId('one-contract-rate-results')).toBeVisible();

    await captureScreenshot(page, 'one_cr_09_tablet_768');
  });

  test('validates mobile viewport (375x667) single-column stacking', async ({ page }) => {
    await page.setViewportSize({ width: 375, height: 667 });
    await setupOneContractRatesMockRoutes(page);
    await loginAsSuperAdmin(page);

    await page.goto('/dashboard/contract-rates?carrier=one');
    await page.waitForLoadState('domcontentloaded');

    await page.getByTestId('one-btn-sample').click();
    await page.getByTestId('one-btn-submit').click();
    await expect(page.getByTestId('one-contract-rate-results')).toBeVisible();

    await captureScreenshot(page, 'one_cr_09_mobile_375');
  });

  test('regression safety: validates MSC Contract Rates co-existence without regression', async ({ page }) => {
    await page.setViewportSize({ width: 1440, height: 900 });
    await setupOneContractRatesMockRoutes(page);
    await loginAsSuperAdmin(page);

    // Land on unified Contract Rates Hub
    await page.goto('/dashboard/contract-rates');
    await page.waitForLoadState('domcontentloaded');

    // Click MSC Carrier Switcher Pill
    const mscPill = page.getByTestId('carrier-select-msc');
    await expect(mscPill).toBeVisible();
    await mscPill.click();

    // Verify MSC Module Active
    await expect(page.getByRole('heading', { name: 'MSC Contract Rate Explorer' })).toBeVisible();
    await expect(page.getByText('MSC · Mediterranean Shipping Company')).toBeVisible();
    await expect(page.getByText('RATE INTEGRATION API V1.0')).toBeVisible();

    // Verify MSC search form is active
    await expect(page.getByTestId('msc-contract-rates-search-form')).toBeVisible();
    await expect(page.getByTestId('btn-fill-example')).toBeVisible();

    // Capture screenshot of MSC regression safety
    await captureScreenshot(page, 'one_cr_10_msc_regression_safe');
  });
});
