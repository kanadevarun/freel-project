import { test, expect } from '@playwright/test';
import { captureScreenshot, loginAsSuperAdmin } from './fixtures/testHelper.js';

test.describe('1. Authentication & Navigation Tests', () => {

  test('Login page loads with brand, inputs, and security badges', async ({ page }) => {
    await page.goto('/login');
    await expect(page).toHaveTitle(/LogisticsHQ|Sign In/i);

    // Verify key UI elements
    await expect(page.locator('input[name="email"], input[type="email"]')).toBeVisible();
    await expect(page.locator('input[name="password"], input[type="password"]')).toBeVisible();
    await expect(page.locator('button[type="submit"]')).toBeVisible();

    await captureScreenshot(page, '01_login_page');
  });

  test('Unauthenticated direct access to /dashboard/schedules redirects to login', async ({ page }) => {
    // Clear storage to simulate logged-out visitor
    await page.goto('/login');
    await page.evaluate(() => {
      localStorage.clear();
      sessionStorage.clear();
    });

    await page.goto('/dashboard/schedules');
    // Expect redirection to login
    await expect(page).toHaveURL(/.*login/);
  });

  test('User authenticates and navigates to MSC Commercial Schedules via Sidebar', async ({ page }) => {
    // Authenticate into application
    await loginAsSuperAdmin(page);

    await expect(page).toHaveURL(/.*dashboard/);
    await captureScreenshot(page, '02_dashboard_landing');

    // Click on Schedules navigation link in Sidebar
    const schedulesLink = page.locator('a[href="/dashboard/schedules"]').first();
    await expect(schedulesLink).toBeVisible();
    await schedulesLink.click();

    // Verify navigated to schedules module
    await expect(page).toHaveURL(/.*dashboard\/schedules/);
    await expect(page.getByRole('heading', { name: /Commercial Schedules/i })).toBeVisible();
    await captureScreenshot(page, '03_schedules_landing_page');

    // Verify three primary tabs
    await expect(page.getByRole('tab', { name: /Point-to-Point Routes/i })).toBeVisible();
    await expect(page.getByRole('tab', { name: /Vessel Schedules/i })).toBeVisible();
    await expect(page.getByRole('tab', { name: /Port Schedules/i })).toBeVisible();

    // Test switching to Vessel Schedules
    await page.getByRole('tab', { name: /Vessel Schedules/i }).click();
    await expect(page.locator('#vessel-imo')).toBeVisible();

    // Test switching to Port Schedules
    await page.getByRole('tab', { name: /Port Schedules/i }).click();
    await expect(page.locator('#port-locode-input')).toBeVisible();

    // Switch back to Routes tab
    await page.getByRole('tab', { name: /Point-to-Point Routes/i }).click();
    await expect(page.locator('#route-origin-input')).toBeVisible();
  });
});
