import { test, expect } from '@playwright/test';
import { captureScreenshot, loginAsSuperAdmin } from './fixtures/testHelper.js';

test.describe('3. Vessel Schedules Browser Tests', () => {

  test.beforeEach(async ({ page }) => {
    await loginAsSuperAdmin(page);
    await page.goto('/dashboard/schedules');
    await page.waitForLoadState('domcontentloaded');

    // Switch to Vessel Schedules tab
    await page.getByRole('tab', { name: /Vessel Schedules/i }).click();
  });

  test('Test 1: Initial page layout and filter fields', async ({ page }) => {
    await expect(page.locator('#vessel-imo')).toBeVisible();
    await expect(page.locator('#vessel-name')).toBeVisible();
    await expect(page.locator('#service-code')).toBeVisible();
    await expect(page.locator('#voyage-number')).toBeVisible();
    await expect(page.locator('#vessel-start-date')).toBeVisible();
    await expect(page.locator('#vessel-end-date')).toBeVisible();
    await expect(page.getByRole('button', { name: /Search Vessel Schedules/i })).toBeVisible();

    await captureScreenshot(page, '07_vessel_search_form');
  });

  test('Test 2: Search validation requires at least one identifying filter', async ({ page }) => {
    let backendCalled = false;
    page.on('request', req => {
      if (req.url().includes('/commercial-schedules/vessels')) {
        backendCalled = true;
      }
    });

    // Clear all fields and click search
    await page.locator('#vessel-imo').fill('');
    await page.locator('#vessel-name').fill('');
    await page.locator('#service-code').fill('');
    await page.locator('#voyage-number').fill('');

    await page.getByRole('button', { name: /Search Vessel Schedules/i }).click();

    const alertBox = page.locator('.form-alert-error, .schedules-alert-box, [role="alert"]').first();
    await expect(alertBox).toBeVisible();
    await expect(alertBox).toContainText(/at least one identifying filter/i);
    expect(backendCalled).toBe(false);
  });

  test('Test 3: Successful vessel search renders full voyage schedule and port call sequence', async ({ page }) => {
    // Fill Vessel IMO
    await page.locator('#vessel-imo').fill('9811000');

    // Wait for backend API response
    const responsePromise = page.waitForResponse(resp =>
      resp.url().includes('/commercial-schedules/vessels') && resp.status() === 200
    );

    await page.getByRole('button', { name: /Search Vessel Schedules/i }).click();
    const response = await responsePromise;
    expect(response.ok()).toBe(true);

    const json = await response.json();
    expect(json.success).toBe(true);

    // Verify Vessel Results Card
    const vesselCard = page.locator('.vessel-schedule-card, [data-testid="vessel-results"]').first();
    await expect(vesselCard).toBeVisible();
    await expect(vesselCard).toContainText(/MSC GULSUN/i);
    await expect(vesselCard).toContainText(/9811000/);
    await expect(vesselCard).toContainText(/IP1/);

    // Verify all 3 transport calls in the voyage schedule rotation summary
    await expect(vesselCard).toContainText(/INNSA/i);
    await expect(vesselCard).toContainText(/EGSUZ/i);
    await expect(vesselCard).toContainText(/NLRTM/i);

    // Verify the expanded voyage call table and toggle button
    const toggleBtn = page.getByRole('button', { name: /Collapse Voyage Rotation|Inspect All Port Calls/i }).first();
    await expect(toggleBtn).toBeVisible();

    // Verify actual vs estimated badges in the expanded voyage table
    await expect(vesselCard.getByText(/ACTUAL|ACT/i).first()).toBeVisible();
    await expect(vesselCard.getByText(/ESTIMATED|EST/i).first()).toBeVisible();

    await captureScreenshot(page, '08_vessel_results');
  });
});
