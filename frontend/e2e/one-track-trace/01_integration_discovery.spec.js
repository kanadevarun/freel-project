import { test, expect } from '@playwright/test';
import { captureScreenshot, loginAsSuperAdmin } from '../fixtures/testHelper.js';
import { setupOneMockRoutes } from './oneFixtures.js';

test.describe('ONE DCSA Track & Trace - 1. Integration Discovery & Capability Isolation', () => {

  test('Unauthenticated direct access to /dashboard/settings/carrier-integrations redirects to login', async ({ page }) => {
    await page.goto('/login');
    await page.evaluate(() => {
      localStorage.clear();
      sessionStorage.clear();
    });

    await page.goto('/dashboard/settings/carrier-integrations');
    await page.waitForURL('**/login**', { timeout: 10000 });
    expect(page.url()).toContain('/login');
  });

  test('User navigates to Carrier Integrations and discovers Ocean Network Express (ONE)', async ({ page }) => {
    await setupOneMockRoutes(page);
    await loginAsSuperAdmin(page);

    await page.goto('/dashboard/settings/carrier-integrations');
    await page.waitForLoadState('domcontentloaded');

    // Verify main header and KPI summaries
    await expect(page.getByRole('heading', { name: /Carrier Integrations/i, level: 1 })).toBeVisible();
    await expect(page.getByText('Connected Carriers').first()).toBeVisible();
    await expect(page.getByText('Active Connections')).toBeVisible();

    // Verify Connect Carrier button exists
    const connectBtn = page.getByRole('button', { name: /\+ Connect Carrier/i }).first();
    await expect(connectBtn).toBeVisible();
    await connectBtn.click();

    // Verify Connect Carrier Modal opens
    await expect(page.getByText('Connect Carrier Integration')).toBeVisible();

    // Open Carrier Select Dropdown
    const dropdownTrigger = page.locator('.carrier-select-trigger');
    await expect(dropdownTrigger).toBeVisible();
    await dropdownTrigger.click();

    // Verify ONE is available in the options
    const oneOption = page.locator('.carrier-option-card', { hasText: 'Ocean Network Express (ONE)' });
    await expect(oneOption).toBeVisible();
    await expect(oneOption.locator('.carrier-card-scac-pill')).toContainText('ONEY');
    await expect(oneOption.locator('.carrier-protocol-badge')).toContainText('DCSA REST API');

    // Select ONE
    await oneOption.click();

    // Verify SCAC code input is populated and read-only
    const scacInput = page.locator('input[placeholder="e.g. MAEU, MSCU, HLCU, ONEY"]');
    await expect(scacInput).toHaveValue('ONEY');
    await expect(scacInput).toHaveAttribute('readonly', '');

    // Verify all 4 dynamic credential fields are rendered
    await expect(page.getByText('ONE API Key (apikey) *')).toBeVisible();
    await expect(page.getByText('OAuth Client ID *')).toBeVisible();
    await expect(page.getByText('OAuth Client Secret *')).toBeVisible();
    await expect(page.getByText('Customer Code (Optional)')).toBeVisible();

    // Verify secret fields are masked with type="password"
    const apiKeyInput = page.locator('input[placeholder="Enter ONE API Key"]');
    const clientIdInput = page.locator('input[placeholder="Enter ONE OAuth Client ID"]');
    const clientSecretInput = page.locator('input[placeholder="Enter ONE OAuth Client Secret"]');

    await expect(apiKeyInput).toHaveAttribute('type', 'password');
    await expect(clientSecretInput).toHaveAttribute('type', 'password');
    await expect(clientIdInput).toHaveAttribute('type', 'text');

    // Verify capability gating: Only TRACKING is enabled
    const trackingCheckbox = page.locator('label:has-text("Tracking & Telemetry") input[type="checkbox"]');
    await expect(trackingCheckbox).toBeChecked();
    await expect(trackingCheckbox).toBeEnabled();

    // Verify unsupported capabilities are disabled and marked "Not supported by carrier"
    const ratesLabel = page.locator('label:has-text("Tariff & Spot Rates")');
    await expect(ratesLabel.locator('input[type="checkbox"]')).toBeDisabled();
    await expect(ratesLabel).toContainText('Not supported by carrier');

    const bookingLabel = page.locator('label:has-text("Space Booking")');
    await expect(bookingLabel.locator('input[type="checkbox"]')).toBeDisabled();
    await expect(bookingLabel).toContainText('Not supported by carrier');

    const docsLabel = page.locator('label:has-text("Transport Documents")');
    await expect(docsLabel.locator('input[type="checkbox"]')).toBeDisabled();
    await expect(docsLabel).toContainText('Not supported by carrier');

    await captureScreenshot(page, 'one_01_discovery_modal');
  });
});
