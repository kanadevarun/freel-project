import { test, expect } from '@playwright/test';
import { captureScreenshot, loginAsSuperAdmin } from '../fixtures/testHelper.js';

test.describe('MSC Operational Vessel Schedule - 2. Search Form & Validation', () => {

  test.beforeEach(async ({ page }) => {
    await loginAsSuperAdmin(page);
    await page.goto('/dashboard/operational-schedules');
    await page.waitForLoadState('domcontentloaded');
  });

  test('Search form renders all required inputs, hints, chips, and action buttons', async ({ page }) => {
    await expect(page.locator('#vesselIMONumber')).toBeVisible();
    await expect(page.locator('#vesselName')).toBeVisible();
    await expect(page.locator('#carrierServiceCode')).toBeVisible();
    await expect(page.locator('#universalServiceReference')).toBeVisible();
    await expect(page.locator('#startDate')).toBeVisible();
    await expect(page.locator('#endDate')).toBeVisible();
    await expect(page.locator('#limit')).toBeVisible();

    // Verify Quick-Pick chips
    await expect(page.getByRole('button', { name: /IMO 9321483/i })).toBeVisible();
    await expect(page.getByRole('button', { name: /Vessel: Great Lion/i })).toBeVisible();
    await expect(page.getByRole('button', { name: /MSC GULSUN/i })).toBeVisible();

    // Verify Action buttons
    await expect(page.getByRole('button', { name: /Reset/i })).toBeVisible();
    await expect(page.getByTestId('btn-search-operational')).toBeVisible();

    await captureScreenshot(page, '21_operational_search_form');
  });

  test('Form validation blocks submission without IMO or Vessel Name (zero backend calls)', async ({ page }) => {
    let backendCalled = false;
    page.on('request', (req) => {
      if (req.url().includes('/operational-vessel-schedules')) {
        backendCalled = true;
      }
    });

    // Ensure inputs are empty
    await page.locator('#vesselIMONumber').fill('');
    await page.locator('#vesselName').fill('');

    // Attempt to search
    await page.getByTestId('btn-search-operational').click();

    // Expect inline error banner
    const idError = page.getByTestId('identifying-error');
    await expect(idError).toBeVisible();
    await expect(idError).toContainText(/At least one of Vessel Name or 7-digit Vessel IMO Number must be provided/i);
    expect(backendCalled).toBe(false);

    await captureScreenshot(page, '22_operational_validation_errors');
  });

  test('Form validation catches invalid IMO, length limits, date order, and USR format', async ({ page }) => {
    let backendCalled = false;
    page.on('request', (req) => {
      if (req.url().includes('/operational-vessel-schedules')) {
        backendCalled = true;
      }
    });

    // 1. Invalid IMO (5 digits instead of 7)
    await page.locator('#vesselIMONumber').fill('12345');
    await page.getByTestId('btn-search-operational').click();
    await expect(page.getByTestId('error-vesselIMONumber')).toContainText(/must be exactly 7 digits/i);

    // 2. Invalid USR format
    await page.locator('#universalServiceReference').fill('INVALID_USR');
    await page.getByTestId('btn-search-operational').click();
    await expect(page.getByTestId('error-universalServiceReference')).toContainText(/Universal Service Reference must match/i);

    // 3. Start Date later than End Date
    await page.locator('#startDate').fill('2026-12-01');
    await page.locator('#endDate').fill('2026-11-01');
    await page.getByTestId('btn-search-operational').click();
    await expect(page.getByTestId('date-order-error')).toContainText(/Start Date cannot be later than End Date/i);

    // Verify zero requests escaped to backend
    expect(backendCalled).toBe(false);
  });

  test('Quick suggestion chips populate fields and Reset clears form and errors', async ({ page }) => {
    // Click Quick-Pick suggestion
    await page.getByRole('button', { name: /IMO 9321483/i }).click();
    await expect(page.locator('#vesselIMONumber')).toHaveValue('9321483');

    // Click Reset
    await page.getByRole('button', { name: /Reset/i }).click();
    await expect(page.locator('#vesselIMONumber')).toHaveValue('');
    await expect(page.getByTestId('identifying-error')).not.toBeVisible();
  });

  test('Valid search by Vessel IMO submits and sends correct parameters to internal API', async ({ page }) => {
    let requestedUrl = '';
    page.on('request', (req) => {
      if (req.url().includes('/operational-vessel-schedules')) {
        requestedUrl = req.url();
      }
    });

    await page.locator('#vesselIMONumber').fill('9321483');

    const responsePromise = page.waitForResponse(
      (resp) => resp.url().includes('/operational-vessel-schedules') && resp.status() === 200
    );

    await page.getByTestId('btn-search-operational').click();
    const response = await responsePromise;

    expect(response.ok()).toBe(true);
    expect(requestedUrl).toContain('vesselIMONumber=9321483');
    expect(requestedUrl).not.toContain('cursor=');
  });

  test('Valid search by Vessel Name submits successfully to internal API', async ({ page }) => {
    let requestedUrl = '';
    page.on('request', (req) => {
      if (req.url().includes('/operational-vessel-schedules')) {
        requestedUrl = req.url();
      }
    });

    await page.locator('#vesselName').fill('King of the Seas');

    const responsePromise = page.waitForResponse(
      (resp) => resp.url().includes('/operational-vessel-schedules') && resp.status() === 200
    );

    await page.getByTestId('btn-search-operational').click();
    const response = await responsePromise;

    expect(response.ok()).toBe(true);
    expect(requestedUrl).toContain('vesselName=King+of+the+Seas');
  });
});
