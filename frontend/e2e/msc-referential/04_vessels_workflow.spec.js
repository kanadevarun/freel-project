import { test, expect } from '@playwright/test';
import { captureScreenshot, loginAsSuperAdmin } from '../fixtures/testHelper.js';
import { setupReferentialMockRoutes } from './referentialFixtures.js';

test.describe('MSC Referential - 4. Vessel Explorer Workflow', () => {

  test('Vessels explorer loads fleet records and displays standard ship attributes', async ({ page }) => {
    await setupReferentialMockRoutes(page);
    await loginAsSuperAdmin(page);
    await page.goto('/dashboard/referential?tab=vessels');
    await page.waitForLoadState('domcontentloaded');

    const table = page.getByTestId('vessels-table');
    await expect(table).toBeVisible();
    await expect(table.locator('tbody tr')).toHaveCount(3);
    await expect(table).toContainText('MSC ARINA');
    await expect(table).toContainText('9839438');
    await expect(table).toContainText('3FDA9');
    await expect(table).toContainText('PA');

    await captureScreenshot(page, '98_vessels_explorer_list');
  });

  test('Searching by 7-digit IMO number filters vessel fleet and allows identifier copy', async ({ page, context }) => {
    await setupReferentialMockRoutes(page);
    await loginAsSuperAdmin(page);
    await page.goto('/dashboard/referential?tab=vessels');
    await page.waitForLoadState('domcontentloaded');

    // Grant clipboard permissions
    await context.grantPermissions(['clipboard-read', 'clipboard-write']);

    const searchInput = page.getByTestId('input-vessel-search');
    await searchInput.fill('9839438');
    await page.getByTestId('btn-submit-vessel-search').click();

    const table = page.getByTestId('vessels-table');
    await expect(table.locator('tbody tr')).toHaveCount(1);
    await expect(table).toContainText('MSC ARINA');
    await expect(table).toContainText('9839438');

    // Test Copy IMO button
    const copyBtn = page.getByTestId('btn-copy-imo-9839438');
    await expect(copyBtn).toBeVisible();
    await copyBtn.click();

    await captureScreenshot(page, '99_vessels_search_imo');
  });

  test('Enabling live carrier lookup toggle passes live parameter in search request', async ({ page }) => {
    let capturedLiveParam = null;
    await setupReferentialMockRoutes(page, {
      vesselsHandler: (route) => {
        const url = new URL(route.request().url());
        capturedLiveParam = url.searchParams.get('live');
        return route.fulfill({
          status: 200,
          contentType: 'application/json',
          body: JSON.stringify({
            success: true,
            data: {
              items: [
                {
                  id: 1,
                  carrier_code: 'MSC',
                  vessel_imo_number: '9839438',
                  vessel_name: 'MSC ARINA',
                  vessel_flag: 'PA',
                  vessel_call_sign: '3FDA9',
                  status: 'ACTIVE',
                },
              ],
              total: 1,
            },
          }),
        });
      },
    });

    await loginAsSuperAdmin(page);
    await page.goto('/dashboard/referential?tab=vessels');
    await page.waitForLoadState('domcontentloaded');

    // Enable Live MSC Lookup toggle
    const toggle = page.getByTestId('toggle-live-vessel-lookup');
    await expect(toggle).not.toBeChecked();
    await toggle.check();
    await expect(toggle).toBeChecked();

    // Trigger search
    await page.getByTestId('input-vessel-search').fill('ARINA');
    await page.getByTestId('btn-submit-vessel-search').click();

    expect(capturedLiveParam).toBe('true');
  });

  test('Clicking Inspect opens vessel detail drawer with IMO, Flag, and radio Call Sign', async ({ page }) => {
    await setupReferentialMockRoutes(page);
    await loginAsSuperAdmin(page);
    await page.goto('/dashboard/referential?tab=vessels');
    await page.waitForLoadState('domcontentloaded');

    const table = page.getByTestId('vessels-table');
    const inspectBtn = table.getByRole('button', { name: /Inspect/i }).first();
    await expect(inspectBtn).toBeVisible();
    await inspectBtn.click();

    const drawer = page.getByTestId('ref-detail-drawer');
    await expect(drawer).toBeVisible();
    await expect(drawer).toContainText('Vessel: MSC ARINA');
    await expect(drawer).toContainText('IMO Number');
    await expect(drawer).toContainText('9839438');
    await expect(drawer).toContainText('Call Sign');
    await expect(drawer).toContainText('3FDA9');
    await expect(drawer).toContainText('Flag Country');
    await expect(drawer).toContainText('PA');

    await captureScreenshot(page, '100_vessel_detail_drawer');

    // Close drawer
    await page.getByTestId('ref-drawer-close').click();
    await expect(drawer).not.toBeVisible();
  });

});
