import { test, expect } from '@playwright/test';
import { setupOneMockRoutes, captureScreenshot, loginAsSuperAdmin } from './oneFixtures.js';

test.describe('ONE DCSA Track & Trace - 9. Responsive Viewports & Layout Integrity', () => {

  test('renders seamlessly on Desktop (1440x900)', async ({ page }) => {
    await page.setViewportSize({ width: 1440, height: 900 });
    await setupOneMockRoutes(page);
    await loginAsSuperAdmin(page);

    // 1. Settings page
    await page.goto('/dashboard/settings/carrier-integrations');
    await page.waitForLoadState('domcontentloaded');
    await expect(page.getByRole('heading', { name: /Carrier Integrations/i, level: 1 })).toBeVisible();
    await expect(page.locator('tr', { hasText: 'Ocean Network Express (ONE)' })).toBeVisible();

    // 2. Shipment detail page
    await page.goto('/dashboard/shipments/701?tab=milestones');
    await page.waitForLoadState('domcontentloaded');
    await expect(page.locator('h1.sd-hero-title')).toContainText('SH-701');
    await expect(page.getByRole('heading', { name: 'Operational Milestones' })).toBeVisible();

    await captureScreenshot(page, 'one_09_desktop_1440x900');
  });

  test('renders seamlessly on Tablet (768x1024)', async ({ page }) => {
    await page.setViewportSize({ width: 768, height: 1024 });
    await setupOneMockRoutes(page);
    await loginAsSuperAdmin(page);

    // 1. Settings page
    await page.goto('/dashboard/settings/carrier-integrations');
    await page.waitForLoadState('domcontentloaded');
    await expect(page.getByRole('heading', { name: /Carrier Integrations/i, level: 1 })).toBeVisible();
    await expect(page.locator('tr', { hasText: 'Ocean Network Express (ONE)' })).toBeVisible();

    // 2. Shipment detail page
    await page.goto('/dashboard/shipments/701?tab=milestones');
    await page.waitForLoadState('domcontentloaded');
    await expect(page.locator('h1.sd-hero-title')).toContainText('SH-701');
    await expect(page.getByRole('heading', { name: 'Operational Milestones' })).toBeVisible();

    await captureScreenshot(page, 'one_09_tablet_768x1024');
  });

  test('renders seamlessly on Mobile (375x667)', async ({ page }) => {
    await page.setViewportSize({ width: 375, height: 667 });
    await setupOneMockRoutes(page);
    await loginAsSuperAdmin(page);

    // 1. Settings page
    await page.goto('/dashboard/settings/carrier-integrations');
    await page.waitForLoadState('domcontentloaded');
    await expect(page.getByRole('heading', { name: /Carrier Integrations/i, level: 1 })).toBeVisible();
    await expect(page.locator('tr', { hasText: 'Ocean Network Express (ONE)' })).toBeVisible();

    // 2. Shipment detail page
    await page.goto('/dashboard/shipments/701?tab=milestones');
    await page.waitForLoadState('domcontentloaded');
    await expect(page.locator('h1.sd-hero-title')).toContainText('SH-701');
    await expect(page.getByRole('heading', { name: 'Operational Milestones' })).toBeVisible();

    await captureScreenshot(page, 'one_09_mobile_375x667');
  });
});
