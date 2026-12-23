import { test, expect } from '@playwright/test';
import { captureScreenshot, loginAsSuperAdmin } from '../fixtures/testHelper.js';
import { setupConsumptionMockRoutes } from './consumptionFixtures.js';

test.describe('API Consumption - 9. Authorization & Access Restrictions (RBAC)', () => {

  test('Unauthenticated user navigating to /dashboard/api-consumption is redirected to /login', async ({ page }) => {
    await page.goto('/login');
    await page.evaluate(() => {
      localStorage.clear();
      sessionStorage.clear();
    });

    await page.goto('/dashboard/api-consumption');
    await page.waitForURL('**/login**', { timeout: 10000 });
    expect(page.url()).toContain('/login');
  });

  test('Authenticated non-admin user (CUSTOMER / OPERATOR) is blocked with 403 Restricted screen', async ({ page }) => {
    await setupConsumptionMockRoutes(page);

    // Login with limited non-admin role
    await page.goto('/login');
    await page.evaluate(() => {
      localStorage.setItem('freel_access_token', 'token-customer-restricted');
      localStorage.setItem('freel_id_token', 'token-customer-restricted');
      localStorage.setItem('freel_session_user', JSON.stringify({
        user: { id: 7, email: 'customer@shipper.org', full_name: 'Customer User' },
        org: { id: 10, name: 'Apex Shipping Corp', org_type: 'CUSTOMER' },
        memberRole: { name: 'CUSTOMER', display_name: 'Customer', permissions: ['shipments:read', 'tracking:read'] },
      }));
      sessionStorage.setItem('lhq_splash_shown', 'true');
    });

    // 1. Verify API Consumption sidebar link is HIDDEN from customer
    await page.goto('/dashboard');
    await page.waitForLoadState('domcontentloaded');
    const sidebarLink = page.getByRole('link', { name: /API Consumption/i });
    await expect(sidebarLink).not.toBeVisible();

    // 2. Direct route access to /dashboard/api-consumption
    await page.goto('/dashboard/api-consumption');
    await page.waitForLoadState('domcontentloaded');

    // Verify 403 Access Restricted screen
    const unauthorizedCard = page.getByTestId('consumption-unauthorized');
    await expect(unauthorizedCard).toBeVisible();
    await expect(unauthorizedCard).toContainText('Administrative Access Restricted');
    await expect(unauthorizedCard).toContainText('Required Role: SUPER_ADMIN, ADMIN, or CARRIER_MANAGER');

    // Verify KPI cards and tables are NOT rendered
    await expect(page.getByTestId('kpi-total-requests')).not.toBeVisible();
    await expect(page.getByTestId('carrier-consumption-table')).not.toBeVisible();

    await captureScreenshot(page, 'consumption_14_rbac_access_restricted');
  });

  test('Network traffic inspection confirms zero carrier APIM secrets leaked', async ({ page }) => {
    const interceptedRequests = [];
    page.on('request', (request) => {
      interceptedRequests.push({
        url: request.url(),
        headers: request.headers(),
      });
    });

    await setupConsumptionMockRoutes(page);
    await loginAsSuperAdmin(page);

    await page.goto('/dashboard/api-consumption');
    await page.waitForLoadState('domcontentloaded');

    // Navigate across tabs to trigger all API calls
    await page.getByTestId('section-tab-apis').click();
    await page.waitForTimeout(300);

    // Assert zero external carrier APIM requests made directly from browser
    for (const req of interceptedRequests) {
      expect(req.url).not.toContain('api.msc.com');
      expect(req.url).not.toContain('api.maersk.com');
      // Assert zero secrets leaked in request headers
      for (const [headerName, headerVal] of Object.entries(req.headers)) {
        expect(headerName.toLowerCase()).not.toContain('ocp-apim-subscription-key');
        expect(String(headerVal)).not.toContain('ocp-apim-test-key');
      }
    }
  });
});

