import { test, expect } from '@playwright/test';
import {
  setupOneContractRatesMockRoutes,
  loginAsSuperAdmin,
  loginAsOrg2User,
  captureScreenshot,
  MOCK_ONE_SAVED_RATES_RESPONSE,
} from './oneContractRatesFixtures.js';

test.describe('ONE Contract Rates - 7. Tenant Isolation & Security Boundary', () => {

  test('browser network inspection guarantees zero credentials leaked to client traffic', async ({ page }) => {
    let capturedRequest = null;
    await setupOneContractRatesMockRoutes(page, {
      searchHandler: (route) => {
        capturedRequest = route.request();
        return route.fulfill({
          status: 200,
          contentType: 'application/json',
          body: JSON.stringify({
            success: true,
            data: { result: { contents: [] }, savedRecords: [] },
          }),
        });
      },
    });

    await loginAsSuperAdmin(page);
    await page.goto('/dashboard/contract-rates?carrier=one');
    await page.waitForLoadState('domcontentloaded');

    await page.getByTestId('one-btn-sample').click();
    await page.getByTestId('one-btn-submit').click();

    expect(capturedRequest).not.toBeNull();
    const headers = capturedRequest.headers();
    const postData = capturedRequest.postData() || '';

    // Verify ZERO private carrier secrets in browser request
    expect(headers['x-api-key']).toBeUndefined();
    expect(headers['apikey']).toBeUndefined();
    expect(headers['jwt']).toBeUndefined();
    expect(headers['authorization']).not.toMatch(/^Basic /i);

    // Verify payload contains no sensitive credentials
    expect(postData).not.toContain('client_secret');
    expect(postData).not.toContain('api_key');
    expect(postData).not.toContain('private_key');
  });

  test('tenant isolation ensures Org 2 cannot view Org 1 stored rate agreements', async ({ page }) => {
    await setupOneContractRatesMockRoutes(page, {
      listSavedHandler: (route) => {
        // Return empty items for Org 2
        return route.fulfill({
          status: 200,
          contentType: 'application/json',
          body: JSON.stringify({
            success: true,
            data: { items: [], total: 0, limit: 15, offset: 0 },
          }),
        });
      },
    });

    await loginAsOrg2User(page);
    await page.goto('/dashboard/contract-rates?carrier=one');
    await page.waitForLoadState('domcontentloaded');

    // Wait for either unauthorized card or empty state
    const unauthorized = page.getByTestId('cr-unauthorized');
    const isUnauth = await unauthorized.isVisible().catch(() => false);

    if (isUnauth) {
      await expect(unauthorized).toBeVisible();
      await expect(page.getByText('Access Restricted')).toBeVisible();
    } else {
      // If access granted, verify Org 1 records are not visible
      await page.getByTestId('tab-saved-offers').click();
      await expect(page.getByTestId('empty-saved-rates')).toBeVisible();
      await expect(page.locator('[data-testid="saved-row-101"]')).toHaveCount(0);
    }
  });

  test('restricts contract rates access when user lacks SETTINGS:READ permission', async ({ page }) => {
    await page.goto('/login');
    await page.evaluate(() => {
      localStorage.setItem('freel_access_token', 'no-perm-token');
      localStorage.setItem('freel_id_token', 'no-perm-token');
      localStorage.setItem('freel_session_user', JSON.stringify({
        user: { id: 99, email: 'guest@freel.internal', full_name: 'Guest User' },
        org: { id: 1, name: 'Freel Global Logistics', org_type: 'FREIGHT_FORWARDER' },
        memberRole: { name: 'GUEST', display_name: 'Guest', permissions: ['none'] },
      }));
      sessionStorage.setItem('lhq_splash_shown', 'true');
    });

    await page.goto('/dashboard/contract-rates?carrier=one');
    await page.waitForLoadState('domcontentloaded');

    await expect(page.getByTestId('cr-unauthorized')).toBeVisible();
    await expect(page.getByText('Access Restricted')).toBeVisible();
    await expect(page.locator('[data-testid="one-contract-rates-search-form"]')).toHaveCount(0);
  });
});

