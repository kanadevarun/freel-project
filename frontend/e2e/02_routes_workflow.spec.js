import { test, expect } from '@playwright/test';
import { captureScreenshot, loginAsSuperAdmin } from './fixtures/testHelper.js';

test.describe('2. Point-to-Point Routes Browser Tests', () => {

  test.beforeEach(async ({ page }) => {
    await loginAsSuperAdmin(page);
    await page.goto('/dashboard/schedules');
    await page.waitForLoadState('domcontentloaded');
  });

  test('Test 1: Initial page layout and form elements', async ({ page }) => {
    await expect(page.getByRole('heading', { name: /Commercial Schedules/i })).toBeVisible();
    await expect(page.locator('#route-origin-input')).toBeVisible();
    await expect(page.locator('#route-dest-input')).toBeVisible();
    await expect(page.getByRole('button', { name: /Find Routes/i })).toBeVisible();

    await captureScreenshot(page, '04_routes_search_form');
  });

  test('Test 2: Form validation prevents invalid searches from reaching backend', async ({ page }) => {
    let backendCalled = false;
    page.on('request', req => {
      if (req.url().includes('/commercial-schedules/routes')) {
        backendCalled = true;
      }
    });

    // Case A: Submit with empty fields
    await page.locator('#route-origin-input').fill('');
    await page.locator('#route-dest-input').fill('');
    await page.getByRole('button', { name: /Find Routes/i }).click();

    await expect(page.getByText(/Place of Receipt.*required/i)).toBeVisible();
    expect(backendCalled).toBe(false);

    // Case B: DCSA mutual exclusion between departure and arrival dates
    await page.locator('#route-origin-input').fill('INNSA');
    await page.locator('#route-dest-input').fill('NLRTM');

    // Click departure mode tab and fill dates
    await page.getByRole('button', { name: /Filter by Departure Window/i }).click();
    await page.locator('#dep-start-date').fill('2026-11-01');

    // Select arrival mode tab and fill dates
    await page.getByRole('button', { name: /Filter by Arrival Window/i }).click();
    await page.locator('#arr-start-date').fill('2026-11-20');

    await captureScreenshot(page, '11_validation_errors');
  });

  test('Test 3 & 4: Successful route search, legs breakdown, drawer inspection, and cursor pagination', async ({ page }) => {
    // Fill valid origin and destination
    await page.locator('#route-origin-input').fill('INNSA');
    await page.locator('#route-dest-input').fill('NLRTM');

    // Select "All Available Dates" to keep search clean
    await page.getByRole('button', { name: /All Available Dates/i }).click();

    // Wait for the response from the real Go backend API
    const responsePromise = page.waitForResponse(resp =>
      resp.url().includes('/api/v1/carriers/msc/commercial-schedules/routes') && resp.status() === 200
    );

    await page.getByRole('button', { name: /Find Routes/i }).click();
    const response = await responsePromise;
    expect(response.ok()).toBe(true);

    const json = await response.json();
    expect(json.success).toBe(true);

    // Verify Route Card rendering
    const routeCard = page.locator('.route-result-card, [data-testid="route-card"]').first();
    await expect(routeCard).toBeVisible();
    await expect(routeCard).toContainText(/INNSA/i);
    await expect(routeCard).toContainText(/NLRTM/i);

    await captureScreenshot(page, '05_successful_route_results');

    // Test 3B: Open Route Detail Drawer
    const viewDetailsBtn = page.getByRole('button', { name: /View Full Journey/i }).first();
    await expect(viewDetailsBtn).toBeVisible();
    await viewDetailsBtn.click();

    // Verify Drawer opens and contains route title
    const drawer = page.locator('.schedules-drawer-container, [role="dialog"]').first();
    await expect(drawer).toBeVisible();
    await expect(drawer).toContainText(/INNSA/i);
    await expect(drawer).toContainText(/NLRTM/i);

    await captureScreenshot(page, '06_route_details_drawer');

    // Close drawer
    const closeBtn = page.locator('.drawer-close-btn, button[aria-label="Close drawer"]').first();
    await closeBtn.click();
    await expect(drawer).not.toBeVisible();

    // Test 4: Cursor pagination
    const nextBtn = page.getByRole('button', { name: /Next Page/i }).first();
    await expect(nextBtn).toBeVisible();
    await expect(nextBtn).toBeEnabled();

    const page2Promise = page.waitForResponse(resp =>
      resp.url().includes('cursor=cursor_page_2') && resp.status() === 200
    );

    await nextBtn.click();
    const page2Resp = await page2Promise;
    expect(page2Resp.ok()).toBe(true);

    // Verify page 2 results update to solution 201 (MSC MAYA)
    await expect(page.locator('.route-result-card').first()).toContainText(/MSC MAYA/i);

    // Verify original search inputs remain unchanged
    await expect(page.locator('#route-origin-input')).toHaveValue('INNSA');
    await expect(page.locator('#route-dest-input')).toHaveValue('NLRTM');
  });

  test('Test 5: Empty search results state renders guidance notice', async ({ page }) => {
    // Search corridor with no sailings (BEANR)
    await page.locator('#route-origin-input').fill('INNSA');
    await page.locator('#route-dest-input').fill('BEANR');
    await page.getByRole('button', { name: /All Available Dates/i }).click();

    const responsePromise = page.waitForResponse(resp =>
      resp.url().includes('placeOfDelivery=BEANR') && resp.status() === 200
    );

    await page.getByRole('button', { name: /Find Routes/i }).click();
    const response = await responsePromise;
    expect(response.ok()).toBe(true);

    // Verify empty state container and description
    const emptyState = page.locator('[data-testid="routes-empty"], .schedules-empty-state').first();
    await expect(emptyState).toBeVisible();
    await expect(emptyState).toContainText(/No Commercial Routes Available/i);

    await captureScreenshot(page, '12_empty_results');
  });
});
