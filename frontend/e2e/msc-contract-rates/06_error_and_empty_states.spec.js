import { test, expect } from '@playwright/test';
import { captureScreenshot, loginAsSuperAdmin } from '../fixtures/testHelper.js';
import { setupContractRatesMockRoutes } from './contractRatesFixtures.js';

test.describe('MSC Contract Rates - 6. Error Handling & Empty States', () => {

  test.beforeEach(async ({ page }) => {
    await setupContractRatesMockRoutes(page);
    await loginAsSuperAdmin(page);
    await page.goto('/dashboard/contract-rates');
    await page.waitForLoadState('domcontentloaded');
  });

  test('Empty search response displays friendly No Matching Contract Rates notice', async ({ page }) => {
    await setupContractRatesMockRoutes(page, {
      searchHandler: async (route) => {
        return route.fulfill({
          status: 200,
          contentType: 'application/json',
          body: JSON.stringify({
            success: true,
            data: {
              result: {
                offer: null,
                offers: [],
                is_array: false,
                offers_count: 0,
              },
            },
          }),
        });
      },
    });

    await page.getByTestId('btn-fill-example').click();
    await page.getByTestId('btn-submit-search').click();

    const emptyBox = page.getByTestId('cr-empty-results');
    await expect(emptyBox).toBeVisible();
    await expect(emptyBox).toContainText('No Matching Contract Rates Found');

    await captureScreenshot(page, '72_contract_rates_empty_state');
  });

  test('HTTP 400 Bad Request error displays structured validation warning', async ({ page }) => {
    await setupContractRatesMockRoutes(page, {
      searchHandler: async (route) => {
        return route.fulfill({
          status: 400,
          contentType: 'application/json',
          body: JSON.stringify({
            success: false,
            message: 'Rate holder code not authorized for this contract card',
          }),
        });
      },
    });

    await page.getByTestId('btn-fill-example').click();
    await page.getByTestId('btn-submit-search').click();

    const errBanner = page.getByTestId('cr-search-error');
    await expect(errBanner).toBeVisible();
    await expect(errBanner).toContainText('Rate holder code not authorized');

    await captureScreenshot(page, '73_contract_rates_error_banner_400');
  });

  test('HTTP 401 Unauthorized displays API subscription credentials guidance', async ({ page }) => {
    await setupContractRatesMockRoutes(page, {
      searchHandler: async (route) => {
        return route.fulfill({
          status: 401,
          contentType: 'application/json',
          body: JSON.stringify({
            success: false,
            message: 'Access denied due to invalid subscription key',
          }),
        });
      },
    });

    await page.getByTestId('btn-fill-example').click();
    await page.getByTestId('btn-submit-search').click();

    const errBanner = page.getByTestId('cr-search-error');
    await expect(errBanner).toBeVisible();
    await expect(errBanner).toContainText('MSC APIM authentication failed');

    await captureScreenshot(page, '74_contract_rates_error_banner_401');
  });

  test('HTTP 404 Not Found displays user-friendly agreement missing alert', async ({ page }) => {
    await setupContractRatesMockRoutes(page, {
      searchHandler: async (route) => {
        return route.fulfill({
          status: 404,
          contentType: 'application/json',
          body: JSON.stringify({
            success: false,
            message: 'No active MSC contract offer found matching reference',
          }),
        });
      },
    });

    await page.getByTestId('btn-fill-example').click();
    await page.getByTestId('btn-submit-search').click();

    const errBanner = page.getByTestId('cr-search-error');
    await expect(errBanner).toBeVisible();
    await expect(errBanner).toContainText('No active MSC contract offer found matching reference');

    await captureScreenshot(page, '75_contract_rates_error_banner_404');
  });

  test('HTTP 429 Rate Limited displays inquiry limit backoff advisory', async ({ page }) => {
    await setupContractRatesMockRoutes(page, {
      searchHandler: async (route) => {
        return route.fulfill({
          status: 429,
          contentType: 'application/json',
          body: JSON.stringify({
            success: false,
            message: 'Rate limit exceeded',
          }),
        });
      },
    });

    await page.getByTestId('btn-fill-example').click();
    await page.getByTestId('btn-submit-search').click();

    const errBanner = page.getByTestId('cr-search-error');
    await expect(errBanner).toBeVisible();
    await expect(errBanner).toContainText('MSC rate inquiry limit exceeded');

    await captureScreenshot(page, '76_contract_rates_error_banner_429');
  });

  test('HTTP 500/504 Upstream Gateway Error displays retry banner without leaking stack traces', async ({ page }) => {
    await setupContractRatesMockRoutes(page, {
      searchHandler: async (route) => {
        return route.fulfill({
          status: 502,
          contentType: 'application/json',
          body: JSON.stringify({
            success: false,
            message: 'MSC upstream pricing engine is temporarily unavailable',
          }),
        });
      },
    });

    await page.getByTestId('btn-fill-example').click();
    await page.getByTestId('btn-submit-search').click();

    const errBanner = page.getByTestId('cr-search-error');
    await expect(errBanner).toBeVisible();
    await expect(errBanner).toContainText('MSC upstream pricing engine is temporarily unavailable');

    // Verify retry button is present
    await expect(page.getByTestId('btn-retry-search')).toBeVisible();

    // Verify no internal stack traces leaked in HTML
    const content = await page.content();
    expect(content).not.toContain('runtime/panic.go');
    expect(content).not.toContain('goroutine');

    await captureScreenshot(page, '77_contract_rates_error_banner_500');
  });
});

