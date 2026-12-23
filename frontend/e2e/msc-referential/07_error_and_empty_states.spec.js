import { test, expect } from '@playwright/test';
import { captureScreenshot, loginAsSuperAdmin } from '../fixtures/testHelper.js';
import { setupReferentialMockRoutes } from './referentialFixtures.js';

test.describe('MSC Referential - 7. Error & Empty States', () => {

  test('Query yielding zero results displays informative empty state banner', async ({ page }) => {
    await setupReferentialMockRoutes(page);
    await loginAsSuperAdmin(page);
    await page.goto('/dashboard/referential?tab=vessels');
    await page.waitForLoadState('domcontentloaded');

    // Search for non-existent vessel
    const searchInput = page.getByTestId('input-vessel-search');
    await searchInput.fill('NONEXISTENT_VESSEL_XYZ');
    await page.getByTestId('btn-submit-vessel-search').click();

    const table = page.getByTestId('vessels-table');
    await expect(table.locator('tbody tr')).toHaveCount(1);
    await expect(table).toContainText('No vessels found');

    await captureScreenshot(page, '107_referential_empty_results');
  });

  test('HTTP 400 Validation Error renders warning alert banner', async ({ page }) => {
    await setupReferentialMockRoutes(page, {
      vesselsHandler: (route) => {
        return route.fulfill({
          status: 400,
          contentType: 'application/json',
          body: JSON.stringify({
            success: false,
            message: 'vesselImoNumber length must be between 7 and 8 characters, got 4',
            error: {
              code: 'INVALID_REQUEST',
              message: 'vesselImoNumber length must be between 7 and 8 characters, got 4',
            },
          }),
        });
      },
    });

    await loginAsSuperAdmin(page);
    await page.goto('/dashboard/referential?tab=vessels');
    await page.waitForLoadState('domcontentloaded');

    const errorBanner = page.getByTestId('vessels-error-banner');
    await expect(errorBanner).toBeVisible();
    await expect(errorBanner).toContainText('vesselImoNumber length must be between 7 and 8 characters');

    await captureScreenshot(page, '108_referential_error_400');
  });

  test('HTTP 401 Carrier Authentication Error displays credential guidance banner', async ({ page }) => {
    await setupReferentialMockRoutes(page, {
      activitiesHandler: (route) => {
        return route.fulfill({
          status: 401,
          contentType: 'application/json',
          body: JSON.stringify({
            success: false,
            message: 'MSC Referential APIM subscription key is invalid or expired (HTTP 401)',
            error: {
              code: 'CARRIER_AUTH_FAILED',
              message: 'MSC Referential APIM subscription key is invalid or expired (HTTP 401)',
            },
          }),
        });
      },
    });

    await loginAsSuperAdmin(page);
    await page.goto('/dashboard/referential?tab=activities');
    await page.waitForLoadState('domcontentloaded');

    const errorBanner = page.getByTestId('activities-error-banner');
    await expect(errorBanner).toBeVisible();
    await expect(errorBanner).toContainText('MSC Referential APIM subscription key is invalid');

    await captureScreenshot(page, '109_referential_error_401');
  });

  test('HTTP 429 Rate Limit Exceeded displays quota warning alert', async ({ page }) => {
    await setupReferentialMockRoutes(page, {
      unLocodesHandler: (route) => {
        return route.fulfill({
          status: 429,
          contentType: 'application/json',
          body: JSON.stringify({
            success: false,
            message: 'MSC Referential API rate limit exceeded. Backing off before retry.',
            error: {
              code: 'RATE_LIMITED',
              message: 'MSC Referential API rate limit exceeded. Backing off before retry.',
            },
          }),
        });
      },
    });

    await loginAsSuperAdmin(page);
    await page.goto('/dashboard/referential?tab=unlocodes');
    await page.waitForLoadState('domcontentloaded');

    const errorBanner = page.getByTestId('unlocations-error-banner');
    await expect(errorBanner).toBeVisible();
    await expect(errorBanner).toContainText('MSC Referential API rate limit exceeded');

    await captureScreenshot(page, '110_referential_error_429');
  });

  test('HTTP 502 Upstream Carrier Gateway Timeout displays gateway failure banner', async ({ page }) => {
    await setupReferentialMockRoutes(page, {
      hsCodesHandler: (route) => {
        return route.fulfill({
          status: 502,
          contentType: 'application/json',
          body: JSON.stringify({
            success: false,
            message: 'MSC upstream referential gateway timed out after multiple retry attempts (504)',
            error: {
              code: 'GATEWAY_TIMEOUT',
              message: 'MSC upstream referential gateway timed out after multiple retry attempts (504)',
            },
          }),
        });
      },
    });

    await loginAsSuperAdmin(page);
    await page.goto('/dashboard/referential?tab=hscodes');
    await page.waitForLoadState('domcontentloaded');

    const errorBanner = page.getByTestId('hscodes-error-banner');
    await expect(errorBanner).toBeVisible();
    await expect(errorBanner).toContainText('MSC upstream referential gateway timed out');

    await captureScreenshot(page, '111_referential_error_502');
  });

});
