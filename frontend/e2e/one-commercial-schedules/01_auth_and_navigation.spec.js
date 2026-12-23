import { test, expect } from '@playwright/test';
import {
  setupOneSchedulesMockRoutes,
  captureScreenshot,
  loginAsSuperAdmin,
  loginAsOrg2User,
} from './oneSchedulesFixtures.js';

test.describe('ONE Commercial Schedules - 1. Authentication & Multi-Carrier Navigation', () => {

  test('unauthenticated direct access to /dashboard/schedules?carrier=one redirects to login', async ({ page }) => {
    await page.goto('/login');
    await page.evaluate(() => {
      localStorage.clear();
      sessionStorage.clear();
    });

    await page.goto('/dashboard/schedules?carrier=one');
    await expect(page).toHaveURL(/.*login/);
  });

  test('authenticated user lands on ONE Commercial Schedules with brand styling and spec tag', async ({ page }) => {
    await setupOneSchedulesMockRoutes(page);
    await loginAsSuperAdmin(page);

    await page.goto('/dashboard/schedules?carrier=one');
    await page.waitForLoadState('domcontentloaded');

    // 1. Verify Module Title and ONE Branding
    await expect(page.getByRole('heading', { name: 'ONE Commercial Schedules' })).toBeVisible();
    await expect(page.getByText('OCEAN NETWORK EXPRESS (ONE)')).toBeVisible();
    await expect(page.getByText('DCSA COMMERCIAL SCHEDULES V1.0.0')).toBeVisible();
    await expect(page.getByText('Live Adapter Connected')).toBeVisible();

    // 2. Verify Sync Telemetry Bar
    const syncBar = page.getByTestId('schedules-sync-bar');
    await expect(syncBar).toBeVisible();
    await expect(syncBar).toContainText('ONE (ONEY)');
    await expect(syncBar).toContainText('FRESH');
    await expect(page.getByTestId('sync-now-button')).toBeVisible();

    await captureScreenshot(page, 'one_cs_01_landing');
  });

  test('toggling carrier switcher dynamically updates headers, SCAC, and spec version', async ({ page }) => {
    await setupOneSchedulesMockRoutes(page);
    await loginAsSuperAdmin(page);

    await page.goto('/dashboard/schedules?carrier=msc');
    await page.waitForLoadState('domcontentloaded');

    // Starts in MSC mode
    await expect(page.getByRole('heading', { name: 'MSC Commercial Schedules' })).toBeVisible();
    await expect(page.getByText('MSC MEDITERRANEAN SHIPPING COMPANY')).toBeVisible();
    await expect(page.getByText('DCSA COMMERCIAL SCHEDULES V1.0.3')).toBeVisible();

    // Click ONE button
    const oneBtn = page.getByTestId('carrier-select-one');
    await expect(oneBtn).toBeVisible();
    await oneBtn.click();

    // Dynamically transforms to ONE mode
    await expect(page.getByRole('heading', { name: 'ONE Commercial Schedules' })).toBeVisible();
    await expect(page.getByText('OCEAN NETWORK EXPRESS (ONE)')).toBeVisible();
    await expect(page.getByText('DCSA COMMERCIAL SCHEDULES V1.0.0')).toBeVisible();
    await expect(page.getByTestId('schedules-sync-bar')).toContainText('ONE (ONEY)');

    await captureScreenshot(page, 'one_cs_01_carrier_switch');
  });

  test('switches seamlessly across Point-to-Point, Vessel, and Port schedule tabs under ONE', async ({ page }) => {
    await setupOneSchedulesMockRoutes(page);
    await loginAsSuperAdmin(page);

    await page.goto('/dashboard/schedules?carrier=one');
    await page.waitForLoadState('domcontentloaded');

    // Tab 1: Point-to-Point Routes (default)
    await expect(page.getByRole('tab', { name: /Point-to-Point Routes/i })).toBeVisible();
    await expect(page.locator('#route-origin-input')).toBeVisible();

    // Tab 2: Vessel Schedules
    const vesselTab = page.getByRole('tab', { name: /Vessel Schedules/i });
    await vesselTab.click();
    await expect(page.getByRole('heading', { name: 'Search ONE Vessel Schedules' })).toBeVisible();
    await expect(page.locator('#vessel-imo')).toBeVisible();

    // Tab 3: Port Schedules
    const portTab = page.getByRole('tab', { name: /Port Schedules/i });
    await portTab.click();
    await expect(page.getByRole('heading', { name: 'Search ONE Port Schedules & Vessel Calls' })).toBeVisible();
    await expect(page.locator('#port-locode-input')).toBeVisible();

    // Return to Routes Tab
    await page.getByRole('tab', { name: /Point-to-Point Routes/i }).click();
    await expect(page.locator('#route-origin-input')).toBeVisible();

    await captureScreenshot(page, 'one_cs_01_tab_navigation');
  });
});

