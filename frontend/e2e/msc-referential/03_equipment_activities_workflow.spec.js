import { test, expect } from '@playwright/test';
import { captureScreenshot, loginAsSuperAdmin } from '../fixtures/testHelper.js';
import { setupReferentialMockRoutes } from './referentialFixtures.js';

test.describe('MSC Referential - 3. Equipment Activity Codes Workflow', () => {

  test('Activities explorer renders DCSA milestones and allows keyword searching', async ({ page }) => {
    await setupReferentialMockRoutes(page);
    await loginAsSuperAdmin(page);
    await page.goto('/dashboard/referential?tab=activities');
    await page.waitForLoadState('domcontentloaded');

    // 1. Verify table presence and records
    const table = page.getByTestId('activities-table');
    await expect(table).toBeVisible();
    await expect(table.locator('tbody tr')).toHaveCount(4);
    await expect(table).toContainText('Loaded on ocean vessel for transit');
    await expect(table).toContainText('Discharged from ocean vessel');

    await captureScreenshot(page, '95_equipment_activities_list');

    // 2. Search keyword "discharged"
    const searchInput = page.getByTestId('input-activity-search');
    await searchInput.fill('discharged');
    await searchInput.press('Enter');

    // Table should filter to 1 record
    await expect(table.locator('tbody tr')).toHaveCount(1);
    await expect(table).toContainText('Discharged from ocean vessel');
    await expect(table).not.toContainText('Loaded on ocean vessel');

    // 3. Reset filters
    const resetBtn = page.getByTestId('btn-reset-activity-filters');
    await expect(resetBtn).toBeVisible();
    await resetBtn.click();
    await expect(table.locator('tbody tr')).toHaveCount(4);
  });

  test('Expanding activity row reveals nested EDIFACT and ANSI X12 mapping details', async ({ page }) => {
    await setupReferentialMockRoutes(page);
    await loginAsSuperAdmin(page);
    await page.goto('/dashboard/referential?tab=activities');
    await page.waitForLoadState('domcontentloaded');

    // Click row toggle button for ACT_001
    const toggleBtn = page.getByTestId('toggle-expand-ACT_001');
    await expect(toggleBtn).toBeVisible();
    await toggleBtn.click();

    // Verify expanded row container
    const expandedPanel = page.getByTestId('edi-panel-ACT_001');
    await expect(expandedPanel).toBeVisible();
    await expect(expandedPanel).toContainText('Nested EDI Mappings for ACT_001');
    await expect(expandedPanel).toContainText('EDIFACT');
    await expect(expandedPanel).toContainText('36');
    await expect(expandedPanel).toContainText('X12');
    await expect(expandedPanel).toContainText('AE');

    await captureScreenshot(page, '96_equipment_activities_expanded_edi');
  });

  test('Clicking Inspect opens slide-out detail drawer with comprehensive DCSA attributes', async ({ page }) => {
    await setupReferentialMockRoutes(page);
    await loginAsSuperAdmin(page);
    await page.goto('/dashboard/referential?tab=activities');
    await page.waitForLoadState('domcontentloaded');

    const table = page.getByTestId('activities-table');
    const inspectBtn = page.getByTestId('btn-inspect-ACT_001');
    await expect(inspectBtn).toBeVisible();
    await inspectBtn.click();

    // Verify drawer opened
    const drawer = page.getByTestId('ref-detail-drawer');
    await expect(drawer).toBeVisible();
    await expect(drawer).toContainText('Activity: ACT_001');
    await expect(drawer).toContainText('DCSA Event Type');
    await expect(drawer).toContainText('EQUIPMENT');
    await expect(drawer).toContainText('Transport Mode');
    await expect(drawer).toContainText('VESSEL');
    await expect(drawer).toContainText('Facility Type');
    await expect(drawer).toContainText('POTE');
    await expect(drawer).toContainText('Equipment Status');
    await expect(drawer).toContainText('LADEN');

    await captureScreenshot(page, '97_equipment_activities_detail_drawer');

    // Close drawer
    const closeBtn = page.getByTestId('ref-drawer-close');
    await closeBtn.click();
    await expect(drawer).not.toBeVisible();
  });

});
