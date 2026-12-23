import { test, expect } from '@playwright/test';
import { captureScreenshot, loginAsSuperAdmin, loginAsOrg2User } from './fixtures/testHelper.js';

test.describe('5. Security, Network Inspection & Multi-Tenant Isolation Tests', () => {

  test('Security Test 1: Zero direct carrier calls, zero leaked secrets, zero console errors', async ({ page }) => {
    const consoleErrors = [];
    const outboundRequests = [];

    page.on('console', msg => {
      if (msg.type() === 'error' && !msg.text().includes('favicon')) {
        consoleErrors.push(msg.text());
      }
    });

    page.on('request', req => {
      outboundRequests.push({
        url: req.url(),
        headers: req.headers(),
      });
    });

    await loginAsSuperAdmin(page);
    await page.goto('/dashboard/schedules');
    await page.waitForLoadState('domcontentloaded');

    // Run route search
    await page.locator('#route-origin-input').fill('INNSA');
    await page.locator('#route-dest-input').fill('NLRTM');
    await page.getByRole('button', { name: /All Available Dates/i }).click();

    const responsePromise = page.waitForResponse(resp =>
      resp.url().includes('/commercial-schedules/routes') && resp.status() === 200
    );
    await page.getByRole('button', { name: /Find Routes/i }).click();
    await responsePromise;

    // 1. Verify NO direct requests to external MSC portal
    const directMscCalls = outboundRequests.filter(r => r.url.includes('portal.api.msc.com'));
    expect(directMscCalls.length).toBe(0);

    // 2. Verify NO carrier subscription key in browser outbound headers or URLs
    for (const req of outboundRequests) {
      expect(req.url).not.toContain('Ocp-Apim-Subscription-Key');
      expect(req.url).not.toContain('msc_playwright_key');
      expect(req.headers['ocp-apim-subscription-key']).toBeUndefined();
    }

    // 3. Verify zero unhandled browser console errors
    expect(consoleErrors.length).toBe(0);
  });

  test('Security Test 2: Tenant isolation prevents cross-tenant access in browser UI', async ({ page }) => {
    // Log in as Org 2 (which has no MSC Commercial Schedules integration active)
    await loginAsOrg2User(page);
    await page.goto('/dashboard/schedules');
    await page.waitForLoadState('domcontentloaded');

    await page.locator('#route-origin-input').fill('INNSA');
    await page.locator('#route-dest-input').fill('NLRTM');
    await page.getByRole('button', { name: /All Available Dates/i }).click();

    const responsePromise = page.waitForResponse(resp =>
      resp.url().includes('/commercial-schedules/routes')
    );

    await page.getByRole('button', { name: /Find Routes/i }).click();
    const response = await responsePromise;

    // Org 2 must receive 404 from backend: No active carrier integration found
    expect(response.status()).toBe(404);

    // Verify UI displays friendly error message and does not crash
    const alertBox = page.locator('.results-alert-box.error, [role="alert"]').first();
    await expect(alertBox).toBeVisible();
    await expect(alertBox).toContainText(/No active carrier integration found/i);

    await captureScreenshot(page, '13_error_state');
  });
});
