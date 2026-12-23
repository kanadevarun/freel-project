import { test, expect } from '@playwright/test';
import { captureScreenshot, loginAsSuperAdmin } from '../fixtures/testHelper.js';
import { setupJitMockRoutes } from './jitFixtures.js';

test.describe('MSC DCSA JIT - 1. Authentication & Navigation', () => {

  test('Unauthenticated direct access to /dashboard/jit-events redirects to login', async ({ page }) => {
    // Clear storage to guarantee unauthenticated state
    await page.goto('/login');
    await page.evaluate(() => {
      localStorage.clear();
      sessionStorage.clear();
    });

    await page.goto('/dashboard/jit-events');
    await page.waitForURL('**/login**', { timeout: 10000 });
    expect(page.url()).toContain('/login');
  });

  test('Super Admin authenticates and navigates to MSC JIT Port Calls via Sidebar', async ({ page }) => {
    await setupJitMockRoutes(page);
    await loginAsSuperAdmin(page);

    // Verify sidebar item for JIT Port Calls
    const sidebarLink = page.getByRole('link', { name: /JIT Port Calls/i });
    await expect(sidebarLink).toBeVisible();

    // Navigate to JIT Port Calls
    await sidebarLink.click();
    await page.waitForURL('**/dashboard/jit-events**', { timeout: 10000 });

    // Verify main header and brand tags
    await expect(page.getByRole('heading', { name: /MSC Just-in-Time \(JIT\) Port Calls/i, level: 1 })).toBeVisible();
    await expect(page.locator('.jph-carrier-badge')).toContainText('MSC MEDITERRANEAN SHIPPING COMPANY');
    await expect(page.locator('.jph-spec-tag')).toContainText('DCSA JUST-IN-TIME PORT CALL V1.0');
    await expect(page.locator('.jph-live-indicator')).toContainText('Live Adapter Connected');

    // Verify 4 primary tabs
    await expect(page.getByTestId('tab-events-explorer')).toBeVisible();
    await expect(page.getByTestId('tab-latest-port')).toBeVisible();
    await expect(page.getByTestId('tab-submit-timestamp')).toBeVisible();
    await expect(page.getByTestId('tab-submission-history')).toBeVisible();

    // Verify absence of exposed secrets in DOM
    const htmlContent = await page.content();
    expect(htmlContent).not.toContain('Ocp-Apim-Subscription-Key');
    expect(htmlContent).not.toContain('CARRIER_ENCRYPTION_KEY');
    expect(htmlContent).not.toContain('dGhpc19pc19hXzMyX2J5dGVfc2VjdXJlX2tleV9kZXYh');

    await captureScreenshot(page, '30_jit_navigation_landing');
  });

  test('Direct URL navigation and page reload maintain authenticated state', async ({ page }) => {
    await setupJitMockRoutes(page);
    await loginAsSuperAdmin(page);

    await page.goto('/dashboard/jit-events?tab=latest-port');
    await page.waitForLoadState('domcontentloaded');

    await expect(page.getByTestId('tab-latest-port')).toHaveClass(/active/);
    await expect(page.getByTestId('jit-latest-port-events')).toBeVisible();

    // Reload page
    await page.reload();
    await page.waitForLoadState('domcontentloaded');

    await expect(page.getByTestId('tab-latest-port')).toHaveClass(/active/);
    await expect(page.getByTestId('jit-latest-port-events')).toBeVisible();
  });

  test('Cross-navigation between Commercial, Operational, and JIT Port Calls works seamlessly', async ({ page }) => {
    await setupJitMockRoutes(page);
    await loginAsSuperAdmin(page);

    // 1. Start on JIT Port Calls page
    await page.goto('/dashboard/jit-events');
    await page.waitForLoadState('domcontentloaded');

    // 2. Click switcher link to Commercial Schedules
    const commLink = page.getByTestId('link-to-commercial-schedules');
    await expect(commLink).toBeVisible();
    await commLink.click();
    await page.waitForURL('**/dashboard/schedules', { timeout: 10000 });
    await expect(page.getByRole('heading', { name: /Commercial Schedules/i })).toBeVisible();

    // 3. From Commercial Schedules, click switcher link to JIT Port Calls
    const jitFromComm = page.getByTestId('link-to-jit-events');
    await expect(jitFromComm).toBeVisible();
    await jitFromComm.click();
    await page.waitForURL('**/dashboard/jit-events', { timeout: 10000 });
    await expect(page.getByRole('heading', { name: /MSC Just-in-Time \(JIT\) Port Calls/i })).toBeVisible();

    // 4. Click switcher link to Operational Schedules
    const opLink = page.getByTestId('link-to-operational-schedules');
    await expect(opLink).toBeVisible();
    await opLink.click();
    await page.waitForURL('**/dashboard/operational-schedules', { timeout: 10000 });
    await expect(page.getByRole('heading', { name: /MSC Operational Vessel Schedule/i })).toBeVisible();

    // 5. From Operational Schedules, click switcher link to JIT Port Calls
    const jitFromOp = page.getByTestId('link-to-jit-events');
    await expect(jitFromOp).toBeVisible();
    await jitFromOp.click();
    await page.waitForURL('**/dashboard/jit-events', { timeout: 10000 });
    await expect(page.getByRole('heading', { name: /MSC Just-in-Time \(JIT\) Port Calls/i })).toBeVisible();

    await captureScreenshot(page, '31_jit_cross_navigation');
  });
});

