import { test, expect } from '@playwright/test';
import {
  setupOneContractRatesMockRoutes,
  loginAsSuperAdmin,
  captureScreenshot,
} from './oneContractRatesFixtures.js';

test.describe('ONE Contract Rates - 5. Validation & Fault Tolerance', () => {

  test('validates mandatory fields and blocks request submission', async ({ page }) => {
    await setupOneContractRatesMockRoutes(page);
    await loginAsSuperAdmin(page);

    await page.goto('/dashboard/contract-rates?carrier=one');
    await page.waitForLoadState('domcontentloaded');

    // Click submit with empty form
    const submitBtn = page.getByTestId('one-btn-submit');
    await submitBtn.click();

    // Verify validation errors displayed
    await expect(page.getByTestId('error-porCode')).toBeVisible();
    await expect(page.getByTestId('error-delCode')).toBeVisible();

    // Capture screenshot of preflight validation error
    await captureScreenshot(page, 'one_cr_06_validation_error');
  });

  test('handles upstream 401 authentication failure with credentials guidance', async ({ page }) => {
    await setupOneContractRatesMockRoutes(page, {
      searchHandler: (route) => {
        return route.fulfill({
          status: 401,
          contentType: 'application/json',
          body: JSON.stringify({
            success: false,
            message: 'ONE API authentication failed. Please verify API Key, Client ID, and Secret.',
            error_code: 'CARRIER_AUTH_FAILED',
          }),
        });
      },
    });

    await loginAsSuperAdmin(page);
    await page.goto('/dashboard/contract-rates?carrier=one');
    await page.waitForLoadState('domcontentloaded');

    await page.getByTestId('one-btn-sample').click();
    await page.getByTestId('one-btn-submit').click();

    // Verify error banner
    const errorBanner = page.getByTestId('one-search-error');
    await expect(errorBanner).toBeVisible();
    await expect(errorBanner).toContainText('ONE API authentication failed');

    // Capture screenshot of provider error
    await captureScreenshot(page, 'one_cr_07_provider_error');
  });

  test('handles upstream 404 not found corridor alert', async ({ page }) => {
    await setupOneContractRatesMockRoutes(page, {
      searchHandler: (route) => {
        return route.fulfill({
          status: 404,
          contentType: 'application/json',
          body: JSON.stringify({
            success: false,
            message: 'No active ONE contract rates found matching corridor SGSIN ➔ USLAX.',
            error_code: 'CARRIER_NOT_FOUND',
          }),
        });
      },
    });

    await loginAsSuperAdmin(page);
    await page.goto('/dashboard/contract-rates?carrier=one');
    await page.waitForLoadState('domcontentloaded');

    await page.getByTestId('one-btn-sample').click();
    await page.getByTestId('one-btn-submit').click();

    const errorBanner = page.getByTestId('one-search-error');
    await expect(errorBanner).toBeVisible();
    await expect(errorBanner).toContainText('No active ONE contract rates found');
  });

  test('handles upstream 429 rate limit with retry functionality', async ({ page }) => {
    let callCount = 0;
    await setupOneContractRatesMockRoutes(page, {
      searchHandler: (route) => {
        callCount++;
        if (callCount === 1) {
          return route.fulfill({
            status: 429,
            contentType: 'application/json',
            body: JSON.stringify({
              success: false,
              message: 'ONE API rate inquiry limit exceeded. Please wait a moment before re-querying.',
              error_code: 'CARRIER_RATE_LIMITED',
            }),
          });
        }
        return route.fulfill({
          status: 200,
          contentType: 'application/json',
          body: JSON.stringify({
            success: true,
            data: {
              result: { contents: [] },
              savedRecords: [],
            },
          }),
        });
      },
    });

    await loginAsSuperAdmin(page);
    await page.goto('/dashboard/contract-rates?carrier=one');
    await page.waitForLoadState('domcontentloaded');

    await page.getByTestId('one-btn-sample').click();
    await page.getByTestId('one-btn-submit').click();

    await expect(page.getByTestId('one-search-error')).toContainText('limit exceeded');

    // Click retry
    const retryBtn = page.getByTestId('btn-retry-one-search');
    await expect(retryBtn).toBeVisible();
    await retryBtn.click();

    // Second call succeeds
    await expect(page.getByTestId('one-empty-results')).toBeVisible();
  });
});

