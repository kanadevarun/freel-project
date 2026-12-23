import { test, expect } from '@playwright/test';
import { setupOneMockRoutes, captureScreenshot, loginAsSuperAdmin, loginAsOrg2User } from './oneFixtures.js';

test.describe('ONE DCSA Track & Trace - 6 & 7. Multi-Container Equipment Manifest & Tenant Isolation', () => {

  // ──────────────────────────────────────────────────────────
  // Scenario 6: Multi-Container Shipments
  // ──────────────────────────────────────────────────────────
  test('renders multi-container shipment with aggregated equipment manifest and unified milestones', async ({ page }) => {
    await setupOneMockRoutes(page);
    await loginAsSuperAdmin(page);
    await page.goto('/dashboard/shipments/702');
    await page.waitForLoadState('domcontentloaded');

    // 1. Verify Shipment Identity
    await expect(page.locator('h1.sd-hero-title')).toContainText('SH-702');

    // 2. Verify Multi-Container Count Chip (2 Containers)
    await expect(page.locator('.sd-hero-meta-chips')).toContainText('2 Containers');

    // 3. Verify Container Equipment Manifest Tags in Overview Tab
    await expect(page.getByText('CONTAINERS ASSIGNED (2)')).toBeVisible();
    await expect(page.getByText('ONEY1002001')).toBeVisible();
    await expect(page.getByText('ONEY1002002')).toBeVisible();

    // 4. Verify Unified Milestones Tab (No duplicated milestone codes)
    await page.goto('/dashboard/shipments/702?tab=milestones');
    await page.waitForLoadState('domcontentloaded');

    const gateInNodes = page.locator('.sd-milestone-node', { hasText: 'GATE IN ORIGIN' });
    await expect(gateInNodes).toHaveCount(1);

    const departureNodes = page.locator('.sd-milestone-node', { hasText: 'VESSEL DEPARTURE' });
    await expect(departureNodes).toHaveCount(1);

    await captureScreenshot(page, 'one_06_multi_container_manifest');
  });

  // ──────────────────────────────────────────────────────────
  // Scenario 7: Multi-Tenant Boundary Isolation
  // ──────────────────────────────────────────────────────────
  test('rejects cross-tenant access when Org 1 attempts to access Org 2 shipment SH-999', async ({ page }) => {
    await setupOneMockRoutes(page);
    await loginAsSuperAdmin(page); // Authenticated as Org 1

    // Attempt to access shipment 999 (which belongs to Org 2)
    await page.goto('/dashboard/shipments/999');
    await page.waitForLoadState('domcontentloaded');

    // Verify error boundary displays access denied / not found
    await expect(page.getByText(/Access denied or resource not found|Shipment not found/i)).toBeVisible();

    // Verify zero operational shipment or carrier data is leaked
    await expect(page.locator('h1.sd-hero-title')).not.toBeVisible();
    await expect(page.getByText('ONE APUS')).not.toBeVisible();

    await captureScreenshot(page, 'one_07_tenant_isolation_boundary');
  });

  test('enforces carrier credential isolation between Org 1 and Org 2', async ({ page }) => {
    await setupOneMockRoutes(page);
    await loginAsOrg2User(page); // Authenticated as Org 2

    await page.goto('/dashboard/settings/carrier-integrations');
    await page.waitForLoadState('domcontentloaded');

    // In Org 2, Org 1's integration credentials must not be accessible or exposed
    const pageContent = await page.textContent('body');
    expect(pageContent).not.toContain('one_live_api_key_8899');
    expect(pageContent).not.toContain('one_oauth_secret_3344');
  });
});

