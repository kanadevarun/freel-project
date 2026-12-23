import { test, expect } from '@playwright/test';
import { loginAsSuperAdmin, loginAsOrg2User } from '../fixtures/testHelper.js';

test.describe('MSC Operational Vessel Schedule - 6. Security, Isolation & Network Hygiene', () => {

  test('Zero direct carrier calls, zero leaked subscription keys in requests or responses', async ({ page }) => {
    await loginAsSuperAdmin(page);

    const interceptedRequests = [];
    const leakedSecrets = [];

    page.on('request', (req) => {
      const url = req.url();
      interceptedRequests.push(url);

      // Check if browser attempted direct connection to external MSC APIM portal
      if (url.includes('portal.api.msc.com')) {
        leakedSecrets.push(`Direct MSC call detected: ${url}`);
      }

      // Check headers for exposed subscription key
      const headers = req.headers();
      if (headers['ocp-apim-subscription-key']) {
        leakedSecrets.push(`Exposed Ocp-Apim-Subscription-Key in request headers: ${url}`);
      }
    });

    page.on('response', async (res) => {
      try {
        const bodyText = await res.text();
        if (bodyText.includes('secret_msc_') || bodyText.includes('Ocp-Apim-Subscription-Key')) {
          leakedSecrets.push(`Secret string found in response payload from: ${res.url()}`);
        }
      } catch {
        // Ignore binary or stream responses
      }
    });

    await page.goto('/dashboard/operational-schedules');
    await page.locator('#vesselIMONumber').fill('9321483');

    const responsePromise = page.waitForResponse(
      (resp) => resp.url().includes('/operational-vessel-schedules') && resp.status() === 200
    );

    await page.getByTestId('btn-search-operational').click();
    await responsePromise;

    // Verify all requests were routed through internal API
    const internalCalls = interceptedRequests.filter((u) => u.includes('/operational-vessel-schedules'));
    expect(internalCalls.length).toBeGreaterThan(0);

    // Verify zero leaked secrets or direct external carrier calls
    expect(leakedSecrets).toEqual([]);
  });

  test('Tenant isolation: Org 2 without active MSC integration cannot access Org 1 schedules', async ({ page }) => {
    // Log in as restricted Org 2 user
    await loginAsOrg2User(page);

    await page.goto('/dashboard/operational-schedules');
    await page.waitForLoadState('domcontentloaded');

    await page.locator('#vesselIMONumber').fill('9321483');

    // Expect 404 from backend when Org 2 tries to search (since Org 2 has no active MSC integration)
    const responsePromise = page.waitForResponse(
      (resp) => resp.url().includes('/operational-vessel-schedules') && resp.status() === 404
    );

    await page.getByTestId('btn-search-operational').click();
    const response = await responsePromise;

    expect(response.status()).toBe(404);

    // Verify UI displays friendly integration error banner rather than crashing
    const errorBanner = page.getByTestId('search-error-banner');
    await expect(errorBanner).toBeVisible();
    await expect(errorBanner).toContainText(/No active carrier integration found/i);
  });
});
