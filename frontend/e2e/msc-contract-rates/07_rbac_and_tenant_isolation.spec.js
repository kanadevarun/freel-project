import { test, expect } from '@playwright/test';
import { captureScreenshot, loginAsSuperAdmin, loginAsOrg2User } from '../fixtures/testHelper.js';
import { setupContractRatesMockRoutes } from './contractRatesFixtures.js';

test.describe('MSC Contract Rates - 7. RBAC Permissions & Tenant Isolation', () => {

  test('User lacking SETTINGS:READ permission is presented with Access Restricted banner', async ({ page }) => {
    // Log in as Org 2 Operator with only 'shipments:read' permission
    await loginAsOrg2User(page);

    await page.goto('/dashboard/contract-rates');
    await page.waitForLoadState('domcontentloaded');

    // Assert unauthorized view renders
    const unauthorizedCard = page.getByTestId('cr-unauthorized');
    await expect(unauthorizedCard).toBeVisible();
    await expect(unauthorizedCard).toContainText('Access Restricted');
    await expect(unauthorizedCard).toContainText('You do not have the required permissions (SETTINGS:READ)');

    // Assert main search form is NOT displayed
    await expect(page.getByTestId('msc-contract-rates-search-form')).not.toBeVisible();

    await captureScreenshot(page, '78_contract_rates_rbac_read_only');
  });

  test('Super Admin with unrestricted permissions accesses full interactive contract rates UI', async ({ page }) => {
    await setupContractRatesMockRoutes(page);
    await loginAsSuperAdmin(page);

    await page.goto('/dashboard/contract-rates');
    await page.waitForLoadState('domcontentloaded');

    // Access Restricted card should NOT be present
    await expect(page.getByTestId('cr-unauthorized')).not.toBeVisible();

    // Main page elements should be fully visible and interactive
    await expect(page.getByTestId('msc-contract-rates-page')).toBeVisible();
    await expect(page.getByTestId('msc-contract-rates-search-form')).toBeVisible();
  });

  test('Cross-tenant data protection: Org 2 cannot retrieve Org 1 contract offer by ID', async ({ page }) => {
    // Intercept with 404 simulating backend tenant isolation rejection
    await setupContractRatesMockRoutes(page, {
      detailsHandler: async (route, offerId) => {
        return route.fulfill({
          status: 404,
          contentType: 'application/json',
          body: JSON.stringify({
            success: false,
            message: 'Contract rate offer not found in authenticated organization context',
          }),
        });
      },
    });

    // Provide SETTINGS:READ for this specific tenant test so Org 2 can reach the page
    await page.goto('/login');
    await page.evaluate(() => {
      localStorage.setItem('freel_access_token', 'test-token-org2');
      localStorage.setItem('freel_id_token', 'test-token-org2');
      localStorage.setItem('freel_session_user', JSON.stringify({
        user: { id: 6, email: 'user2@freel.internal', full_name: 'Org2 Admin' },
        org: { id: 2, name: 'Secondary Logistics Org', org_type: 'FREIGHT_FORWARDER' },
        memberRole: { name: 'TENANT_ADMIN', display_name: 'Tenant Admin', permissions: ['SETTINGS:READ', 'SETTINGS:CREATE'] },
      }));
      sessionStorage.setItem('lhq_splash_shown', 'true');
    });

    await page.goto('/dashboard/contract-rates?tab=saved');
    await page.waitForLoadState('domcontentloaded');

    // Query offer 1 (owned by Org 1)
    await page.getByTestId('btn-inspect-offer-1').click();

    // Drawer should show error and NOT display Org 1's sensitive offer details
    const drawer = page.getByTestId('offer-detail-drawer');
    await expect(drawer).toBeVisible();
    await expect(drawer).toContainText('Contract rate offer not found');
  });
});

