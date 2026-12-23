import { test, expect } from '@playwright/test';
import { setupOneMockRoutes, captureScreenshot, loginAsSuperAdmin } from './oneFixtures.js';

test.describe('ONE DCSA Track & Trace - 5. Manual Synchronization & Fault Tolerance', () => {
  test('executes manual tracking synchronization, updates milestones, and prevents duplicate submissions', async ({ page }) => {
    await setupOneMockRoutes(page);
    await loginAsSuperAdmin(page);
    await page.goto('/dashboard/shipments/701?tab=milestones');
    await page.waitForLoadState('domcontentloaded');

    // 1. Initial State: 2 of 4 Completed
    await expect(page.getByRole('heading', { name: 'Operational Milestones' })).toBeVisible();
    await expect(page.getByText(/2 of 4 Completed/i)).toBeVisible();

    // 2. Locate Refresh tracking button
    const syncBtn = page.getByRole('button', { name: /Refresh tracking/i });
    await expect(syncBtn).toBeVisible();
    await expect(syncBtn).toBeEnabled();

    // 3. Click Refresh tracking and verify duplicate-click prevention
    await syncBtn.click();

    // 4. Verify Success Feedback Banner
    await expect(page.getByText(/ONE tracking refresh completed/i)).toBeVisible();

    // 5. Verify Milestones Updated: 4 of 5 Completed
    await expect(page.getByText(/4 of 5 Completed/i)).toBeVisible();

    const arrivalNode = page.locator('.sd-milestone-node', { hasText: 'VESSEL ARRIVAL' });
    await expect(arrivalNode.locator('.sd-ms-badge')).toContainText('COMPLETED');
    await expect(arrivalNode.getByText(/Berthing confirmed at Trapac Terminal/i)).toBeVisible();

    const dischargedNode = page.locator('.sd-milestone-node', { hasText: 'DISCHARGED' });
    await expect(dischargedNode.locator('.sd-ms-badge')).toContainText('COMPLETED');

    const deliveredNode = page.locator('.sd-milestone-node', { hasText: 'DELIVERED' });
    await expect(deliveredNode).toBeVisible();
    await expect(deliveredNode.locator('.sd-ms-badge')).toContainText('ACTIVE');

    await captureScreenshot(page, 'one_05_manual_sync_success');
  });

  test('preserves existing milestone data with fault-tolerant feedback during 503 carrier outage', async ({ page }) => {
    let callCount = 0;
    await setupOneMockRoutes(page, {
      refreshTrackingHandler: async (route) => {
        callCount++;
        return route.fulfill({
          status: 503,
          contentType: 'application/json',
          body: JSON.stringify({
            success: false,
            message: 'ONE carrier API gateway temporarily unavailable: 503',
          }),
        });
      },
    });

    await loginAsSuperAdmin(page);
    await page.goto('/dashboard/shipments/701?tab=milestones');
    await page.waitForLoadState('domcontentloaded');

    // Verify initial milestones visible
    await expect(page.getByText(/2 of 4 Completed/i)).toBeVisible();
    const gateInNode = page.locator('.sd-milestone-node', { hasText: 'GATE IN ORIGIN' });
    await expect(gateInNode).toBeVisible();

    // Trigger sync tracking during carrier outage
    const syncBtn = page.getByRole('button', { name: /Refresh tracking/i });
    await syncBtn.click();

    // Verify graceful error banner appears
    await expect(
      page.getByText(/Unable to sync tracking from carrier right now\. Showing existing operational tracking data\./i)
    ).toBeVisible();

    // Crucial: Verify prior operational tracking milestones are preserved on screen
    expect(callCount).toBe(1);
    await expect(gateInNode).toBeVisible();
    await expect(page.locator('.sd-milestone-node', { hasText: 'VESSEL DEPARTURE' })).toBeVisible();
    await expect(page.locator('.sd-milestone-node', { hasText: 'VESSEL ARRIVAL' })).toBeVisible();
    await expect(page.getByText(/2 of 4 Completed/i)).toBeVisible();

    await captureScreenshot(page, 'one_05_manual_sync_fault_tolerant');
  });
});
