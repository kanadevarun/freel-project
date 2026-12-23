import { test, expect } from '@playwright/test';
import { captureScreenshot, loginAsSuperAdmin } from '../fixtures/testHelper.js';
import { setupOneMockRoutes } from './oneFixtures.js';

test.describe('ONE DCSA Track & Trace - 3. Connection Testing & Error Diagnostics', () => {

  test('Executes pre-flight connection tests across success, auth failure, 403 forbidden, and 503 gateway outages', async ({ page }) => {
    let testDirectOverride = null;

    await setupOneMockRoutes(page, {
      testDirectHandler: async (route) => {
        if (testDirectOverride) {
          return testDirectOverride(route);
        }
        return route.fulfill({
          status: 200,
          contentType: 'application/json',
          body: JSON.stringify({
            success: true,
            message: 'ONE DCSA Track & Trace API connectivity verified successfully.',
            latency_ms: 135,
            tested_environment: 'PRODUCTION',
            tested_capabilities: ['TRACKING'],
          }),
        });
      },
    });

    await loginAsSuperAdmin(page);
    await page.goto('/dashboard/settings/carrier-integrations');
    await page.waitForLoadState('domcontentloaded');

    // ── Sub-Scenario A: Successful Pre-Flight Connection Test ──
    await page.getByRole('button', { name: /\+ Connect Carrier/i }).first().click();
    await page.locator('.carrier-select-trigger').click();
    await page.locator('.carrier-option-card', { hasText: 'Ocean Network Express (ONE)' }).click();

    await page.locator('input[placeholder="Enter ONE API Key"]').fill('one_live_api_key_8899');
    await page.locator('input[placeholder="Enter ONE OAuth Client ID"]').fill('one_client_id_456');
    await page.locator('input[placeholder="Enter ONE OAuth Client Secret"]').fill('one_oauth_secret_3344');

    const testBtn = page.getByRole('button', { name: /Pre-flight Test/i });
    await expect(testBtn).toBeVisible();
    await testBtn.click();

    // Verify verified state with ping latency
    await expect(page.getByText('Connection Verified')).toBeVisible();
    await expect(page.getByText('ONE DCSA Track & Trace API connectivity verified successfully.')).toBeVisible();
    await expect(page.getByText(/Ping latency: 135ms/i)).toBeVisible();

    await captureScreenshot(page, 'one_03_connection_verified');

    // ── Sub-Scenario B: 401 Authentication Failure ──
    testDirectOverride = async (route) => {
      return route.fulfill({
        status: 401,
        contentType: 'application/json',
        body: JSON.stringify({
          success: false,
          message: 'ONE authentication failed: invalid OAuth2 client credentials or API key.',
        }),
      });
    };

    await testBtn.click();

    await expect(page.getByText('Connection Failed')).toBeVisible();
    await expect(page.getByText('ONE authentication failed: invalid OAuth2 client credentials or API key.')).toBeVisible();

    // ── Sub-Scenario C: 403 Forbidden ──
    testDirectOverride = async (route) => {
      return route.fulfill({
        status: 403,
        contentType: 'application/json',
        body: JSON.stringify({
          success: false,
          message: 'ONE access forbidden: verify API key and subscription permissions.',
        }),
      });
    };

    await testBtn.click();

    await expect(page.getByText('Connection Failed')).toBeVisible();
    await expect(page.getByText('ONE access forbidden: verify API key and subscription permissions.')).toBeVisible();

    // ── Sub-Scenario D: 503 Carrier Gateway Outage ──
    testDirectOverride = async (route) => {
      return route.fulfill({
        status: 503,
        contentType: 'application/json',
        body: JSON.stringify({
          success: false,
          message: 'ONE carrier API unavailable: gateway returned 503 Service Unavailable',
        }),
      });
    };

    await testBtn.click();

    await expect(page.getByText('Connection Failed')).toBeVisible();
    await expect(page.getByText(/ONE carrier API unavailable: gateway returned 503/i)).toBeVisible();

    // Close modal
    await page.getByRole('button', { name: 'Cancel' }).click();

    // ── Sub-Scenario E: Table Row Direct Action Test ──
    const oneRow = page.locator('tr', { hasText: 'Ocean Network Express (ONE)' });
    await expect(oneRow).toBeVisible();

    const rowTestBtn = oneRow.locator('button', { hasText: 'Test' });
    await expect(rowTestBtn).toBeVisible();
    await rowTestBtn.click();

    await expect(page.getByText(/ONE DCSA Track & Trace connectivity verified/i)).toBeVisible();
    await expect(oneRow.locator('.ci-status-cell')).toContainText('Healthy');
  });
});

