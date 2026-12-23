import { test, expect } from '@playwright/test';
import {
  setupOneSchedulesMockRoutes,
  captureScreenshot,
  loginAsSuperAdmin,
  loginAsOrg2User,
  MOCK_ONE_SYNC_METADATA,
} from './oneSchedulesFixtures.js';

test.describe('ONE Commercial Schedules - 5. Persistence, Synchronization & Concurrency', () => {

  test('displays accurate sync metadata, freshness status pill, and relational storage indicator', async ({ page }) => {
    await setupOneSchedulesMockRoutes(page);
    await loginAsSuperAdmin(page);

    await page.goto('/dashboard/schedules?carrier=one');
    await page.waitForLoadState('domcontentloaded');

    const syncBar = page.getByTestId('schedules-sync-bar');
    await expect(syncBar).toBeVisible();
    await expect(syncBar).toContainText('ONE (ONEY)');
    await expect(syncBar).toContainText('FRESH');
    await expect(syncBar).toContainText(/Verified \(Relational Persistence\)|Last Synced/i);

    await captureScreenshot(page, 'one_cs_05_fresh_sync_status');
  });

  test('on-demand Sync Now button triggers background sync and displays success notification', async ({ page }) => {
    let syncEndpointCalled = false;
    await setupOneSchedulesMockRoutes(page, {
      syncTriggerHandler: (route) => {
        syncEndpointCalled = true;
        return route.fulfill({
          status: 200,
          contentType: 'application/json',
          body: JSON.stringify({
            success: true,
            message: 'Commercial schedules synchronization completed',
            data: {
              ...MOCK_ONE_SYNC_METADATA,
              sync_status: 'FRESH',
              fetched_at: new Date().toISOString(),
            },
          }),
        });
      },
    });

    await loginAsSuperAdmin(page);
    await page.goto('/dashboard/schedules?carrier=one');
    await page.waitForLoadState('domcontentloaded');

    const syncBtn = page.getByTestId('sync-now-button');
    await expect(syncBtn).toBeVisible();
    await syncBtn.click();

    await expect(page.getByText(/Commercial schedules synchronized for ONE/i)).toBeVisible();
    expect(syncEndpointCalled).toBe(true);

    await captureScreenshot(page, 'one_cs_05_sync_success_toast');
  });

  test('preserves previously stored successful schedule data when upstream refresh fails (Fault Tolerance)', async ({ page }) => {
    // 1. Initial successful search loads routes
    await setupOneSchedulesMockRoutes(page);
    await loginAsSuperAdmin(page);

    await page.goto('/dashboard/schedules?carrier=one');
    await page.waitForLoadState('domcontentloaded');

    await page.getByRole('button', { name: /Find Routes/i }).click();
    await expect(page.locator('.route-result-card')).toBeVisible();

    // 2. Upstream sync refresh returns 500 error
    await page.route('**/commercial-schedules/sync', (route) => {
      return route.fulfill({
        status: 502,
        contentType: 'application/json',
        body: JSON.stringify({
          success: false,
          message: 'Upstream ONE gateway timeout during schedule sync refresh',
          error_code: 'SYNC_FAILED',
        }),
      });
    });

    // 3. Click Sync Now
    const syncBtn = page.getByTestId('sync-now-button');
    await syncBtn.click();

    // 4. Verify toast error appears, BUT previously rendered routes remain intact
    await expect(page.getByText(/Upstream ONE gateway timeout/i)).toBeVisible();
    await expect(page.locator('.route-result-card')).toBeVisible();
    await expect(page.locator('.route-result-card')).toContainText('ONE APUS');

    await captureScreenshot(page, 'one_cs_05_fault_tolerance_preserved_data');
  });

  test('concurrency lockout: simultaneous sync triggers return 409 Conflict cleanly', async ({ page }) => {
    await setupOneSchedulesMockRoutes(page, {
      syncTriggerHandler: (route) => {
        return route.fulfill({
          status: 409,
          contentType: 'application/json',
          body: JSON.stringify({
            success: false,
            message: 'A synchronization operation for ONE commercial schedules is already in progress.',
            error_code: 'SYNC_IN_PROGRESS',
          }),
        });
      },
    });

    await loginAsSuperAdmin(page);
    await page.goto('/dashboard/schedules?carrier=one');
    await page.waitForLoadState('domcontentloaded');

    const syncBtn = page.getByTestId('sync-now-button');
    await syncBtn.click();

    await expect(
      page.getByText(/A synchronization operation for ONE commercial schedules is already in progress/i)
    ).toBeVisible();

    await captureScreenshot(page, 'one_cs_05_concurrency_lockout');
  });

  test('tenant isolation: Org 2 user is partitioned and restricted from Org 1 sync triggers', async ({ page }) => {
    let org2SyncRejected = false;
    await page.route('**/commercial-schedules/sync', (route) => {
      const authHeader = route.request().headers()['authorization'] || '';
      if (authHeader.includes('test-token-org2')) {
        org2SyncRejected = true;
        return route.fulfill({
          status: 403,
          contentType: 'application/json',
          body: JSON.stringify({
            success: false,
            message: 'Permission denied: user does not have permission settings:create',
            error_code: 'FORBIDDEN',
          }),
        });
      }
      return route.continue();
    });

    await loginAsOrg2User(page);
    await page.goto('/dashboard/schedules?carrier=one');
    await page.waitForLoadState('domcontentloaded');

    const syncBtn = page.getByTestId('sync-now-button');
    if (await syncBtn.isVisible()) {
      await syncBtn.click();
      await expect(page.getByText(/Permission denied/i)).toBeVisible();
      expect(org2SyncRejected).toBe(true);
    }

    await captureScreenshot(page, 'one_cs_05_tenant_isolation_org2');
  });
});

