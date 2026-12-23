import { test, expect } from '@playwright/test';
import { captureScreenshot, loginAsSuperAdmin } from '../fixtures/testHelper.js';
import { setupReferentialMockRoutes } from './referentialFixtures.js';

test.describe('MSC Referential - 1. Authentication & Navigation', () => {

  test('Unauthenticated direct access to /dashboard/referential redirects to login', async ({ page }) => {
    await page.goto('/login');
    await page.evaluate(() => {
      localStorage.clear();
      sessionStorage.clear();
    });

    await page.goto('/dashboard/referential');
    await page.waitForURL('**/login**', { timeout: 10000 });
    expect(page.url()).toContain('/login');
  });

  test('Super Admin authenticates and navigates to MSC Referential via Sidebar', async ({ page }) => {
    await setupReferentialMockRoutes(page);
    await loginAsSuperAdmin(page);

    // Verify sidebar item for MSC Referential
    const sidebarLink = page.getByRole('link', { name: /MSC Referential/i });
    await expect(sidebarLink).toBeVisible();

    // Navigate to Referential
    await sidebarLink.click();
    await page.waitForURL('**/dashboard/referential**', { timeout: 10000 });

    // Verify main header and brand tags
    await expect(page.getByRole('heading', { name: /MSC Referential Master Data Explorer/i, level: 1 })).toBeVisible();
    await expect(page.locator('.ref-carrier-badge')).toContainText('MSC MEDITERRANEAN SHIPPING COMPANY');
    await expect(page.locator('.ref-spec-tag')).toContainText('REFERENTIAL API V1.0');
    await expect(page.locator('.ref-live-indicator')).toContainText('Live Adapter Connected');

    // Verify primary navigation tabs
    await expect(page.getByTestId('tab-overview')).toBeVisible();
    await expect(page.getByTestId('tab-activities')).toBeVisible();
    await expect(page.getByTestId('tab-vessels')).toBeVisible();
    await expect(page.getByTestId('tab-unlocodes')).toBeVisible();
    await expect(page.getByTestId('tab-hscodes')).toBeVisible();

    // Verify absence of exposed secrets in DOM
    const htmlContent = await page.content();
    expect(htmlContent).not.toContain('Ocp-Apim-Subscription-Key');
    expect(htmlContent).not.toContain('CARRIER_ENCRYPTION_KEY');
    expect(htmlContent).not.toContain('ocp-apim-test-key');

    await captureScreenshot(page, '90_referential_navigation_landing');
  });

  test('Five-way carrier module switcher navigates seamlessly across all MSC suites', async ({ page }) => {
    await setupReferentialMockRoutes(page);
    await loginAsSuperAdmin(page);
    await page.goto('/dashboard/referential');
    await page.waitForLoadState('domcontentloaded');

    // 1. Click Commercial Schedules
    const commLink = page.getByTestId('link-to-commercial-schedules');
    await expect(commLink).toBeVisible();
    await commLink.click();
    await page.waitForURL('**/dashboard/schedules**', { timeout: 10000 });
    expect(page.url()).toContain('/dashboard/schedules');

    // 2. Click Operational Schedules
    const opLink = page.getByTestId('link-to-operational-schedules');
    await expect(opLink).toBeVisible();
    await opLink.click();
    await page.waitForURL('**/dashboard/operational-schedules**', { timeout: 10000 });
    expect(page.url()).toContain('/dashboard/operational-schedules');

    // 3. Click JIT Calls
    const jitLink = page.getByTestId('link-to-jit-events');
    await expect(jitLink).toBeVisible();
    await jitLink.click();
    await page.waitForURL('**/dashboard/jit-events**', { timeout: 10000 });
    expect(page.url()).toContain('/dashboard/jit-events');

    // 4. Click Contract Rates
    const crLink = page.getByTestId('link-to-contract-rates');
    await expect(crLink).toBeVisible();
    await crLink.click();
    await page.waitForURL('**/dashboard/contract-rates**', { timeout: 10000 });
    expect(page.url()).toContain('/dashboard/contract-rates');

    // 5. Return to MSC Referential
    const refLink = page.getByTestId('link-to-referential');
    await expect(refLink).toBeVisible();
    await refLink.click();
    await page.waitForURL('**/dashboard/referential**', { timeout: 10000 });
    expect(page.url()).toContain('/dashboard/referential');

    await captureScreenshot(page, '91_referential_cross_navigation');
  });

  test('Direct URL navigation with tab parameter and browser reload preserve tab state', async ({ page }) => {
    await setupReferentialMockRoutes(page);
    await loginAsSuperAdmin(page);

    // Navigate directly with tab=vessels
    await page.goto('/dashboard/referential?tab=vessels');
    await page.waitForLoadState('domcontentloaded');

    await expect(page.getByTestId('tab-vessels')).toHaveClass(/active/);
    await expect(page.getByTestId('vessels-explorer')).toBeVisible();

    // Reload page
    await page.reload();
    await page.waitForLoadState('domcontentloaded');

    await expect(page.getByTestId('tab-vessels')).toHaveClass(/active/);
    await expect(page.getByTestId('vessels-explorer')).toBeVisible();
  });

});

