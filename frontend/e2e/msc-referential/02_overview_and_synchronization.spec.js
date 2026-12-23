import { test, expect } from '@playwright/test';
import { captureScreenshot, loginAsSuperAdmin, loginAsOrg2User } from '../fixtures/testHelper.js';
import { setupReferentialMockRoutes } from './referentialFixtures.js';

test.describe('MSC Referential - 2. Overview & Synchronization', () => {

  test('Overview tab displays all 4 dataset KPI metric cards with counts and statuses', async ({ page }) => {
    await setupReferentialMockRoutes(page);
    await loginAsSuperAdmin(page);
    await page.goto('/dashboard/referential?tab=overview');
    await page.waitForLoadState('domcontentloaded');

    // 1. Metric Cards
    const actCard = page.getByTestId('metric-card-activities');
    const vesCard = page.getByTestId('metric-card-vessels');
    const unCard = page.getByTestId('metric-card-unlocodes');
    const hsCard = page.getByTestId('metric-card-hscodes');

    await expect(actCard).toBeVisible();
    await expect(vesCard).toBeVisible();
    await expect(unCard).toBeVisible();
    await expect(hsCard).toBeVisible();

    // Verify Titles
    await expect(actCard).toContainText('Equipment Activity Codes');
    await expect(vesCard).toContainText('Fleet Vessels');
    await expect(unCard).toContainText('UN Location Codes');
    await expect(hsCard).toContainText('Harmonized System Codes');

    // Verify Counts
    await expect(actCard.locator('.ref-metric-value')).toContainText('4');
    await expect(vesCard.locator('.ref-metric-value')).toContainText('3');
    await expect(unCard.locator('.ref-metric-value')).toContainText('4');
    await expect(hsCard.locator('.ref-metric-value')).toContainText('4');

    // 2. Synchronization Summary Table
    const syncTable = page.getByTestId('ref-sync-table');
    await expect(syncTable).toBeVisible();
    await expect(syncTable).toContainText('Equipment Activities');
    await expect(syncTable).toContainText('Fleet Vessels');
    await expect(syncTable).toContainText('UN/LOCODE Ports');
    await expect(syncTable).toContainText('Harmonized System Codes');

    await captureScreenshot(page, '92_referential_overview_metrics');
  });

  test('Clicking KPI metric card navigates directly to corresponding dataset explorer', async ({ page }) => {
    await setupReferentialMockRoutes(page);
    await loginAsSuperAdmin(page);
    await page.goto('/dashboard/referential?tab=overview');
    await page.waitForLoadState('domcontentloaded');

    // Click Vessels metric card
    await page.getByTestId('metric-card-vessels').click();
    await expect(page.getByTestId('tab-vessels')).toHaveClass(/active/);
    await expect(page.getByTestId('vessels-explorer')).toBeVisible();

    // Return to overview and click HS Codes metric card
    await page.getByTestId('tab-overview').click();
    await page.getByTestId('metric-card-hscodes').click();
    await expect(page.getByTestId('tab-hscodes')).toHaveClass(/active/);
    await expect(page.getByTestId('hscodes-explorer')).toBeVisible();
  });

  test('Admin user executes catalog synchronization with loading feedback and success notification', async ({ page }) => {
    await setupReferentialMockRoutes(page);
    await loginAsSuperAdmin(page);
    await page.goto('/dashboard/referential?tab=overview');
    await page.waitForLoadState('domcontentloaded');

    const syncBtn = page.getByTestId('ref-btn-trigger-sync');
    await expect(syncBtn).toBeVisible();
    await expect(syncBtn).toBeEnabled();

    // Click Sync button
    await syncBtn.click();

    // Verify success alert banner
    const alertBanner = page.locator('.ref-alert-banner.success');
    await expect(alertBanner).toBeVisible({ timeout: 10000 });
    await expect(alertBanner).toContainText('Successfully synchronized');

    await captureScreenshot(page, '93_referential_sync_success');
  });

  test('Restricted viewer user cannot trigger synchronization from overview', async ({ page }) => {
    await setupReferentialMockRoutes(page);

    // Mock session as restricted Viewer with SETTINGS:READ only
    await page.goto('/login');
    await page.evaluate(() => {
      localStorage.setItem('freel_access_token', 'demo-local-access-token');
      localStorage.setItem('freel_id_token', 'demo-local-access-token');
      localStorage.setItem('freel_refresh_token', 'demo-local-access-token');
      localStorage.setItem('freel_session_user', JSON.stringify({
        user: { id: 2, email: 'viewer@freel.internal', full_name: 'Audit Viewer' },
        org: { id: 1, name: 'Freel Global Logistics Pvt Ltd', org_type: 'FREIGHT_FORWARDER' },
        memberRole: { name: 'VIEWER', display_name: 'Viewer', permissions: ['SETTINGS:READ'] },
      }));
      sessionStorage.setItem('lhq_splash_shown', 'true');
    });

    await page.goto('/dashboard/referential?tab=overview');
    await page.waitForLoadState('domcontentloaded');

    // Admin sync button must NOT be rendered for viewer
    await expect(page.getByTestId('ref-btn-trigger-sync')).not.toBeVisible();
    await expect(page.locator('.ref-sync-card')).toContainText('(Admin sync restricted)');

    await captureScreenshot(page, '94_referential_sync_restricted_viewer');
  });

});
