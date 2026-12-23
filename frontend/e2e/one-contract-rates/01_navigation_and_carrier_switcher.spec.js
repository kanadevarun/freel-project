import { test, expect } from '@playwright/test';
import {
  setupOneContractRatesMockRoutes,
  loginAsSuperAdmin,
  captureScreenshot,
} from './oneContractRatesFixtures.js';

test.describe('ONE Contract Rates - 1. Navigation & Carrier Switcher', () => {

  test('unauthenticated direct access to /dashboard/contract-rates?carrier=one redirects to login', async ({ page }) => {
    await page.goto('/login');
    await page.evaluate(() => {
      localStorage.clear();
      sessionStorage.clear();
    });

    await page.goto('/dashboard/contract-rates?carrier=one');
    await expect(page).toHaveURL(/.*login/);
  });

  test('authenticated user lands on ONE Contract Rates with brand styling and spec tag', async ({ page }) => {
    await setupOneContractRatesMockRoutes(page);
    await loginAsSuperAdmin(page);

    await page.goto('/dashboard/contract-rates?carrier=one');
    await page.waitForLoadState('domcontentloaded');

    // 1. Verify Module Title and ONE Branding
    await expect(page.getByRole('heading', { name: 'ONE Contract Rate Explorer' })).toBeVisible();
    await expect(page.getByText('ONE · Ocean Network Express')).toBeVisible();
    await expect(page.getByText('CONTRACT RATE API V1.3.0')).toBeVisible();
    await expect(page.getByText('Live Adapter Connected')).toBeVisible();

    // 2. Verify Carrier Switcher Pill Active
    const onePill = page.getByTestId('carrier-select-one');
    await expect(onePill).toBeVisible();
    await expect(onePill).toHaveClass(/active/);

    // 3. Verify Form is Rendered
    await expect(page.getByTestId('one-contract-rates-search-form')).toBeVisible();
    await expect(page.getByTestId('one-btn-sample')).toBeVisible();

    // Capture screenshot of rate inquiry form
    await captureScreenshot(page, 'one_cr_01_rate_inquiry_form');
  });

  test('toggling carrier switcher dynamically updates between MSC and ONE', async ({ page }) => {
    await setupOneContractRatesMockRoutes(page);
    await loginAsSuperAdmin(page);

    await page.goto('/dashboard/contract-rates?carrier=msc');
    await page.waitForLoadState('domcontentloaded');

    // Starts in MSC mode
    await expect(page.getByRole('heading', { name: 'MSC Contract Rate Explorer' })).toBeVisible();
    await expect(page.getByText('MSC · Mediterranean Shipping Company')).toBeVisible();
    await expect(page.getByText('RATE INTEGRATION API V1.0')).toBeVisible();

    // Click ONE button
    const oneBtn = page.getByTestId('carrier-select-one');
    await expect(oneBtn).toBeVisible();
    await oneBtn.click();

    // Switches to ONE mode
    await expect(page.getByRole('heading', { name: 'ONE Contract Rate Explorer' })).toBeVisible();
    await expect(page.getByText('ONE · Ocean Network Express')).toBeVisible();
    await expect(page.getByText('CONTRACT RATE API V1.3.0')).toBeVisible();
    await expect(page.getByTestId('one-contract-rates-search-form')).toBeVisible();

    // Click back to MSC
    const mscBtn = page.getByTestId('carrier-select-msc');
    await mscBtn.click();
    await expect(page.getByRole('heading', { name: 'MSC Contract Rate Explorer' })).toBeVisible();
  });
});

