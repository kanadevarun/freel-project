import { test, expect } from '@playwright/test';
import { captureScreenshot, loginAsSuperAdmin } from '../fixtures/testHelper.js';

test.describe('MSC Operational Vessel Schedule - 5. Loading, Empty & Error States', () => {

  test.beforeEach(async ({ page }) => {
    await loginAsSuperAdmin(page);
    await page.goto('/dashboard/operational-schedules');
    await page.waitForLoadState('domcontentloaded');
  });

  test('Empty results state displays informative empty banner with guidance', async ({ page }) => {
    // Fill IMO 0000000 which triggers empty response from mock server
    await page.locator('#vesselIMONumber').fill('0000000');

    const responsePromise = page.waitForResponse(
      (resp) => resp.url().includes('/operational-vessel-schedules') && resp.status() === 200
    );

    await page.getByTestId('btn-search-operational').click();
    await responsePromise;

    const emptyState = page.getByTestId('operational-empty-state');
    await expect(emptyState).toBeVisible();
    await expect(emptyState.locator('.empty-title')).toContainText(/No Operational Vessel Schedules Found/i);
    await expect(emptyState.locator('.empty-desc')).toContainText(/MSC returned zero service schedules/i);

    await captureScreenshot(page, '27_operational_empty_results');
  });

  test('Upstream 500 gateway error displays safe error banner without leaking secrets', async ({ page }) => {
    // Fill IMO 9999999 which triggers 500 from mock server
    await page.locator('#vesselIMONumber').fill('9999999');

    const responsePromise = page.waitForResponse(
      (resp) => resp.url().includes('/operational-vessel-schedules') && resp.status() === 500
    );

    await page.getByTestId('btn-search-operational').click();
    await responsePromise;

    const errorBanner = page.getByTestId('search-error-banner');
    await expect(errorBanner).toBeVisible();
    await expect(errorBanner.locator('.error-title')).toContainText(/Operational Schedule Search Error/i);

    // Verify secrets or stack traces are not leaked
    const bannerText = await errorBanner.innerText();
    expect(bannerText).not.toContain('Ocp-Apim-Subscription-Key');
    expect(bannerText).not.toContain('password');
    expect(bannerText).not.toContain('goroutine');

    await captureScreenshot(page, '28_operational_error_state');
  });

  test('Network failure simulation renders graceful error feedback', async ({ page }) => {
    // Intercept and abort request
    await page.route('**/api/carriers/msc/operational-vessel-schedules*', async (route) => {
      await route.abort('failed');
    });

    await page.locator('#vesselIMONumber').fill('9321483');
    await page.getByTestId('btn-search-operational').click();

    const errorBanner = page.getByTestId('search-error-banner');
    await expect(errorBanner).toBeVisible();
    await expect(errorBanner.locator('.error-title')).toContainText(/Operational Schedule Search Error/i);

    await page.unrouteAll({ behavior: 'ignoreErrors' });
  });

  test('Invalid pagination cursor error is caught and allows starting a fresh search', async ({ page }) => {
    // Initial search
    await page.locator('#vesselIMONumber').fill('9321483');
    const initRespPromise = page.waitForResponse(
      (resp) => resp.url().includes('/operational-vessel-schedules') && resp.status() === 200
    );
    await page.getByTestId('btn-search-operational').click();
    await initRespPromise;

    // Intercept next cursor request with 400 Invalid Cursor
    await page.route('**/api/carriers/msc/operational-vessel-schedules?cursor=*', async (route) => {
      await route.fulfill({
        status: 400,
        contentType: 'application/json',
        body: JSON.stringify({
          success: false,
          message: 'Pagination cursor expired or invalid',
          error: { code: 'INVALID_CURSOR' },
        }),
      });
    });

    const pagination = page.getByTestId('cursor-pagination');
    await pagination.getByRole('button', { name: /Next Page/i }).click();

    // Verify error banner is shown
    const errorBanner = page.getByTestId('search-error-banner');
    await expect(errorBanner).toBeVisible();
    await expect(errorBanner).toContainText(/cursor expired or invalid/i);

    await page.unrouteAll({ behavior: 'ignoreErrors' });

    // User can reset and start fresh search
    await page.getByRole('button', { name: /Reset/i }).click();
    await expect(errorBanner).not.toBeVisible();
    await expect(page.locator('#vesselIMONumber')).toHaveValue('');
  });
});
