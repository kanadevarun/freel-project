import { test, expect } from '@playwright/test';
import { captureScreenshot, loginAsSuperAdmin } from '../fixtures/testHelper.js';
import { setupReferentialMockRoutes } from './referentialFixtures.js';

test.describe('MSC Referential - 8. RBAC & Network Security Verification', () => {

  test('User lacking SETTINGS:READ permission is blocked with Access Restricted screen', async ({ page }) => {
    await setupReferentialMockRoutes(page);

    // Login with restricted role that lacks SETTINGS:READ
    await page.goto('/login');
    await page.evaluate(() => {
      localStorage.setItem('freel_access_token', 'demo-local-access-token');
      localStorage.setItem('freel_id_token', 'demo-local-access-token');
      localStorage.setItem('freel_refresh_token', 'demo-local-access-token');
      localStorage.setItem('freel_session_user', JSON.stringify({
        user: { id: 3, email: 'unauthorized@freel.internal', full_name: 'No Settings Access' },
        org: { id: 1, name: 'Freel Global Logistics Pvt Ltd', org_type: 'FREIGHT_FORWARDER' },
        memberRole: { name: 'CUSTOM', display_name: 'Limited Role', permissions: ['shipments:read', 'rates:read'] },
      }));
      sessionStorage.setItem('lhq_splash_shown', 'true');
    });

    await page.goto('/dashboard/referential');
    await page.waitForLoadState('domcontentloaded');

    // Verify Access Restricted card
    const restrictedCard = page.getByTestId('ref-unauthorized');
    await expect(restrictedCard).toBeVisible();
    await expect(restrictedCard).toContainText('Access Restricted');
    await expect(restrictedCard).toContainText('You do not have the required permissions (SETTINGS:READ)');

    // Ensure referential tabs and table are NOT rendered
    await expect(page.getByTestId('tab-overview')).not.toBeVisible();
    await expect(page.getByTestId('activities-table')).not.toBeVisible();

    await captureScreenshot(page, '112_referential_rbac_access_restricted');
  });

  test('Network traffic inspection confirms zero direct MSC APIM calls and zero secret exposure', async ({ page }) => {
    const interceptedRequests = [];

    page.on('request', (request) => {
      interceptedRequests.push({
        url: request.url(),
        method: request.method(),
        headers: request.headers(),
      });
    });

    await setupReferentialMockRoutes(page);
    await loginAsSuperAdmin(page);

    await page.goto('/dashboard/referential?tab=overview');
    await page.waitForLoadState('domcontentloaded');

    // Navigate through explorers to trigger network requests
    await page.getByTestId('tab-activities').click();
    await page.waitForTimeout(300);

    await page.getByTestId('tab-vessels').click();
    await page.waitForTimeout(300);

    await page.getByTestId('tab-unlocodes').click();
    await page.waitForTimeout(300);

    await page.getByTestId('tab-hscodes').click();
    await page.waitForTimeout(300);

    // 1. Confirm zero egress to external portal.api.msc.com
    const externalMscCalls = interceptedRequests.filter((r) => r.url.includes('portal.api.msc.com'));
    expect(externalMscCalls).toHaveLength(0);

    // 2. Confirm all referential requests use internal LogisticsHQ API route
    const internalReferentialCalls = interceptedRequests.filter((r) => r.url.includes('/api/v1/carriers/msc/referential'));
    expect(internalReferentialCalls.length).toBeGreaterThanOrEqual(4);

    // 3. Confirm absence of subscription key and carrier encryption key in all headers and URLs
    for (const req of interceptedRequests) {
      expect(req.url).not.toContain('Ocp-Apim-Subscription-Key');
      expect(req.url).not.toContain('CARRIER_ENCRYPTION_KEY');
      expect(req.url).not.toContain('ocp-apim-test-key');

      for (const [key, val] of Object.entries(req.headers)) {
        expect(key.toLowerCase()).not.toBe('ocp-apim-subscription-key');
        expect(val).not.toContain('ocp-apim-test-key');
      }
    }
  });

});

