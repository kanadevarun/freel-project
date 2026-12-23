import { test, expect } from '@playwright/test';
import { captureScreenshot, loginAsSuperAdmin } from '../fixtures/testHelper.js';

test.describe('MSC Operational Vessel Schedule - 1. Authentication & Navigation', () => {

  test('Unauthenticated direct access to /dashboard/operational-schedules redirects to login', async ({ page }) => {
    // Clear storage to guarantee unauthenticated state
    await page.goto('/login');
    await page.evaluate(() => {
      localStorage.clear();
      sessionStorage.clear();
    });

    await page.goto('/dashboard/operational-schedules');
    await page.waitForURL('**/login**', { timeout: 10000 });
    expect(page.url()).toContain('/login');
  });

  test('User authenticates and navigates to MSC Operational Vessel Schedules via Sidebar', async ({ page }) => {
    await loginAsSuperAdmin(page);

    // Verify sidebar item for Operational Schedules
    const sidebarLink = page.getByRole('link', { name: /Operational Schedules/i });
    await expect(sidebarLink).toBeVisible();

    // Navigate to Operational Schedules
    await sidebarLink.click();
    await page.waitForURL('**/dashboard/operational-schedules', { timeout: 10000 });

    // Verify main header and brand badge
    await expect(page.getByRole('heading', { name: /MSC Operational Vessel Schedule/i, level: 1 })).toBeVisible();
    await expect(page.locator('.osp-carrier-badge')).toContainText('MSC MEDITERRANEAN SHIPPING COMPANY');
    await expect(page.locator('.osp-spec-tag')).toContainText('DCSA OPERATIONAL VESSEL SCHEDULE');

    // Verify switch link to Commercial Schedules in header switcher
    const switchLink = page.locator('.osp-header-switcher a.switcher-btn');
    await expect(switchLink).toBeVisible();
    expect(await switchLink.getAttribute('href')).toBe('/dashboard/schedules');

    // Verify absence of exposed secrets
    const htmlContent = await page.content();
    expect(htmlContent).not.toContain('Ocp-Apim-Subscription-Key');
    expect(htmlContent).not.toContain('secret_msc_');

    await captureScreenshot(page, '20_operational_navigation_landing');
  });

  test('Cross-navigation between Commercial and Operational Schedules works seamlessly', async ({ page }) => {
    await loginAsSuperAdmin(page);
    await page.goto('/dashboard/schedules');
    await page.waitForLoadState('domcontentloaded');

    // Locate the banner/link pointing to Operational Vessel Schedules
    const opLink = page.locator('a[href="/dashboard/operational-schedules"]').first();
    await expect(opLink).toBeVisible();
    await opLink.click();

    await page.waitForURL('**/dashboard/operational-schedules', { timeout: 10000 });
    await expect(page.getByRole('heading', { name: /MSC Operational Vessel Schedule/i })).toBeVisible();
  });
});
