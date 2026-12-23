import { test, expect } from '@playwright/test';
import { captureScreenshot, loginAsSuperAdmin } from '../fixtures/testHelper.js';

test.describe('MSC Operational Vessel Schedule - 4. Critical Cursor Pagination', () => {

  test.beforeEach(async ({ page }) => {
    await loginAsSuperAdmin(page);
    await page.goto('/dashboard/operational-schedules');
    await page.waitForLoadState('domcontentloaded');

    // Initial search
    await page.locator('#vesselIMONumber').fill('9321483');
    const responsePromise = page.waitForResponse(
      (resp) => resp.url().includes('/operational-vessel-schedules') && resp.status() === 200
    );
    await page.getByTestId('btn-search-operational').click();
    await responsePromise;
    await expect(page.getByTestId('cursor-pagination')).toBeVisible();
  });

  test('Initial search displays Page 1 with Next button enabled and Previous button disabled', async ({ page }) => {
    const pagination = page.getByTestId('cursor-pagination');
    await expect(pagination).toBeVisible();

    // Verify Page 1 indicator
    await expect(pagination.locator('.page-badge')).toContainText('Page 1');
    await expect(pagination.locator('.has-more-indicator')).toContainText('More results available');

    // Next enabled, Prev disabled
    const nextBtn = pagination.getByRole('button', { name: /Next Page/i });
    const prevBtn = pagination.getByRole('button', { name: /Previous Page/i });
    await expect(nextBtn).toBeEnabled();
    await expect(prevBtn).toBeDisabled();

    // Current results are Great Lion Service (Page 1)
    await expect(page.locator('.service-name')).toContainText('Great Lion Service');

    await captureScreenshot(page, '26_operational_cursor_pagination');
  });

  test('Next click forwards strictly cursor-only parameter and renders Page 2', async ({ page }) => {
    let paginationRequestUrl = '';
    page.on('request', (req) => {
      if (req.url().includes('/operational-vessel-schedules') && req.url().includes('cursor=')) {
        paginationRequestUrl = req.url();
      }
    });

    const nextResponsePromise = page.waitForResponse(
      (resp) => resp.url().includes('/operational-vessel-schedules') && resp.url().includes('cursor=') && resp.status() === 200
    );

    const pagination = page.getByTestId('cursor-pagination');
    await pagination.getByRole('button', { name: /Next Page/i }).click();

    await nextResponsePromise;

    // MANDATORY DCSA SPEC VERIFICATION:
    // When paginating with cursor, only cursor is forwarded. Original search filters MUST NOT be present.
    expect(paginationRequestUrl).toContain('cursor=ovs_cursor_page_2');
    expect(paginationRequestUrl).not.toContain('vesselIMONumber=');
    expect(paginationRequestUrl).not.toContain('vesselName=');
    expect(paginationRequestUrl).not.toContain('limit=');

    // Page 2 results verified
    await expect(pagination.locator('.page-badge')).toContainText('Page 2');
    await expect(page.locator('.service-name')).toContainText('Lion Service Loop 2');
    await expect(page.locator('.port-locode')).toContainText('DEHAM');

    // Next is now disabled because has_more is false on page 2
    const nextBtn = pagination.getByRole('button', { name: /Next Page/i });
    const prevBtn = pagination.getByRole('button', { name: /Previous Page/i });
    await expect(nextBtn).toBeDisabled();
    await expect(prevBtn).toBeEnabled();

    // Click Previous to verify return to Page 1
    await prevBtn.click();
    await expect(pagination.locator('.page-badge')).toContainText('Page 1');
    await expect(page.locator('.service-name')).toContainText('Great Lion Service');
  });

  test('New search resets pagination state and does not resend previous cursor', async ({ page }) => {
    const pagination = page.getByTestId('cursor-pagination');

    // Move to Page 2
    await pagination.getByRole('button', { name: /Next Page/i }).click();
    await expect(pagination.locator('.page-badge')).toContainText('Page 2');

    // Change search to Vessel Name and submit
    let newSearchUrl = '';
    page.on('request', (req) => {
      if (req.url().includes('/operational-vessel-schedules')) {
        newSearchUrl = req.url();
      }
    });

    await page.locator('#vesselIMONumber').fill('');
    await page.locator('#vesselName').fill('King of the Seas');

    const newSearchResponsePromise = page.waitForResponse(
      (resp) => resp.url().includes('/operational-vessel-schedules') && resp.status() === 200
    );

    await page.getByTestId('btn-search-operational').click();
    await newSearchResponsePromise;

    // Verify pagination reset to Page 1 and no cursor in URL
    await expect(pagination.locator('.page-badge')).toContainText('Page 1');
    expect(newSearchUrl).not.toContain('cursor=');
    expect(newSearchUrl).toContain('vesselName=King+of+the+Seas');
  });

  test('Duplicate click protection: button is disabled while paginating request is in-flight', async ({ page }) => {
    const pagination = page.getByTestId('cursor-pagination');
    const nextBtn = pagination.getByRole('button', { name: /Next Page/i });

    let unblockRoute;
    const gatePromise = new Promise((resolve) => {
      unblockRoute = resolve;
    });

    await page.route('**/api/carriers/msc/operational-vessel-schedules?cursor=*', async (route) => {
      await gatePromise;
      await route.continue();
    });

    await nextBtn.click();
    // While request is in-flight, button must be disabled
    await expect(nextBtn).toBeDisabled();

    // Release gate and finish request
    unblockRoute();
    await expect(pagination.locator('.page-badge')).toContainText('Page 2');
    await page.unrouteAll({ behavior: 'ignoreErrors' });
  });
});
