import { test, expect } from '@playwright/test';
import { captureScreenshot, loginAsSuperAdmin } from '../fixtures/testHelper.js';
import { setupContractRatesMockRoutes } from './contractRatesFixtures.js';

test.describe('MSC Contract Rates - 1. Authentication & Navigation', () => {

  test('Unauthenticated direct access to /dashboard/contract-rates redirects to login', async ({ page }) => {
    await page.goto('/login');
    await page.evaluate(() => {
      localStorage.clear();
      sessionStorage.clear();
    });

    await page.goto('/dashboard/contract-rates');
    await page.waitForURL('**/login**', { timeout: 10000 });
    expect(page.url()).toContain('/login');
  });

  test('Super Admin authenticates and navigates to MSC Contract Rates via Sidebar', async ({ page }) => {
    await setupContractRatesMockRoutes(page);
    await loginAsSuperAdmin(page);

    // Verify sidebar item for Contract Rates under Commercial
    const sidebarLink = page.getByRole('link', { name: /Contract Rates/i });
    await expect(sidebarLink).toBeVisible();

    // Navigate to Contract Rates
    await sidebarLink.click();
    await page.waitForURL('**/dashboard/contract-rates**', { timeout: 10000 });

    // Verify main header and brand tags
    await expect(page.getByRole('heading', { name: /MSC Contract Rate Explorer/i, level: 1 })).toBeVisible();
    await expect(page.locator('.cr-carrier-badge')).toContainText('MSC MEDITERRANEAN SHIPPING COMPANY');
    await expect(page.locator('.cr-spec-tag')).toContainText('RATE INTEGRATION API V1.0');
    await expect(page.locator('.cr-live-indicator')).toContainText('Live Adapter Connected');

    // Verify primary tabs
    await expect(page.getByTestId('tab-rate-explorer')).toBeVisible();
    await expect(page.getByTestId('tab-saved-offers')).toBeVisible();

    // Verify absence of exposed secrets in DOM
    const htmlContent = await page.content();
    expect(htmlContent).not.toContain('Ocp-Apim-Subscription-Key');
    expect(htmlContent).not.toContain('CARRIER_ENCRYPTION_KEY');
    expect(htmlContent).not.toContain('msc_apim_secret_key');

    await captureScreenshot(page, '60_contract_rates_navigation_landing');
  });

  test('Four-way carrier module switcher navigates seamlessly across all MSC suites', async ({ page }) => {
    await setupContractRatesMockRoutes(page);
    await loginAsSuperAdmin(page);
    await page.goto('/dashboard/contract-rates');
    await page.waitForLoadState('domcontentloaded');

    // 1. Click Commercial Schedules
    const commLink = page.getByTestId('link-to-commercial-schedules');
    await expect(commLink).toBeVisible();
    await commLink.click();
    await page.waitForURL('**/dashboard/schedules**', { timeout: 10000 });
    expect(page.url()).toContain('/dashboard/schedules');

    // 2. Click Operational Schedules
    const opLink = page.getByRole('link', { name: /Operational/i }).first();
    await opLink.click();
    await page.waitForURL('**/dashboard/operational-schedules**', { timeout: 10000 });
    expect(page.url()).toContain('/dashboard/operational-schedules');

    // 3. Click JIT Calls
    const jitLink = page.getByRole('link', { name: /JIT/i }).first();
    await jitLink.click();
    await page.waitForURL('**/dashboard/jit-events**', { timeout: 10000 });
    expect(page.url()).toContain('/dashboard/jit-events');

    // 4. Return to Contract Rates
    const crLink = page.getByRole('link', { name: /Contract Rates/i }).first();
    await crLink.click();
    await page.waitForURL('**/dashboard/contract-rates**', { timeout: 10000 });
    expect(page.url()).toContain('/dashboard/contract-rates');

    await captureScreenshot(page, '61_contract_rates_cross_navigation');
  });

  test('Direct URL navigation and page reload maintain active tab state', async ({ page }) => {
    await setupContractRatesMockRoutes(page);
    await loginAsSuperAdmin(page);

    await page.goto('/dashboard/contract-rates?tab=saved');
    await page.waitForLoadState('domcontentloaded');

    await expect(page.getByTestId('tab-saved-offers')).toHaveClass(/active/);
    await expect(page.getByTestId('saved-offers-section')).toBeVisible();

    // Reload page and confirm tab remains active
    await page.reload();
    await page.waitForLoadState('domcontentloaded');
    await expect(page.getByTestId('tab-saved-offers')).toHaveClass(/active/);
  });
});

