import { test, expect } from '@playwright/test';
import { captureScreenshot, loginAsSuperAdmin } from './fixtures/testHelper.js';

test.describe('4. Port Schedules Browser Tests', () => {

  test.beforeEach(async ({ page }) => {
    await loginAsSuperAdmin(page);
    await page.goto('/dashboard/schedules');
    await page.waitForLoadState('domcontentloaded');

    // Switch to Port Schedules tab
    await page.getByRole('tab', { name: /Port Schedules/i }).click();
  });

  test('Test 1: Initial page layout and input fields', async ({ page }) => {
    await expect(page.locator('#port-locode-input')).toBeVisible();
    await expect(page.locator('#port-date-input')).toBeVisible();
    await expect(page.getByRole('button', { name: /Search Port Calls/i })).toBeVisible();

    await captureScreenshot(page, '09_port_search_form');
  });

  test('Test 2: Validation requires UNLocationCode and date', async ({ page }) => {
    let backendCalled = false;
    page.on('request', req => {
      if (req.url().includes('/commercial-schedules/ports')) {
        backendCalled = true;
      }
    });

    // Clear inputs and submit
    await page.locator('#port-locode-input').fill('');
    await page.locator('#port-date-input').fill('');
    await page.getByRole('button', { name: /Search Port Calls/i }).click();

    const alertBox = page.locator('.form-alert-error, .schedules-alert-box, [role="alert"]').first();
    await expect(alertBox).toBeVisible();
    await expect(alertBox).toContainText(/required/i);
    expect(backendCalled).toBe(false);
  });

  test('Test 3: Successful port search renders vessel arrivals/departures and dummy feeder badges', async ({ page }) => {
    await page.locator('#port-locode-input').fill('NLRTM');
    await page.locator('#port-date-input').fill('2026-11-15');

    const responsePromise = page.waitForResponse(resp =>
      resp.url().includes('/commercial-schedules/ports') && resp.status() === 200
    );

    await page.getByRole('button', { name: /Search Port Calls/i }).click();
    const response = await responsePromise;
    expect(response.ok()).toBe(true);

    const json = await response.json();
    expect(json.success).toBe(true);

    // Verify Port results container
    const resultsContainer = page.locator('.port-schedule-results, [data-testid="port-results"]').first();
    await expect(resultsContainer).toBeVisible();
    await expect(resultsContainer).toContainText(/NLRTM/i);

    // Movement 1: MSC MAYA
    await expect(resultsContainer).toContainText(/MSC MAYA/i);
    await expect(resultsContainer).toContainText(/LION/i);
    await expect(resultsContainer).toContainText(/ECT/i);

    // Movement 2: FEEDER DUMMY 01 with Dummy Vessel tag
    await expect(resultsContainer).toContainText(/FEEDER DUMMY 01/i);
    await expect(resultsContainer).toContainText(/RWG/i);
    await expect(resultsContainer.getByText(/Dummy Vessel|Barge|DUMMY/i).first()).toBeVisible();

    await captureScreenshot(page, '10_port_schedule_results');
  });
});
