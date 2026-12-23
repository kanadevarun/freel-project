import { test, expect } from '@playwright/test';
import { captureScreenshot, loginAsSuperAdmin } from '../fixtures/testHelper.js';
import { setupOneMockRoutes } from './oneFixtures.js';

test.describe('ONE DCSA Track & Trace - 2. Credential Validation & Secret Masking', () => {

  test('Validates required fields, prevents empty submission, and ensures secret masking at rest', async ({ page }) => {
    const consoleLogs = [];
    page.on('console', msg => consoleLogs.push(msg.text()));

    await setupOneMockRoutes(page);
    await loginAsSuperAdmin(page);

    await page.goto('/dashboard/settings/carrier-integrations');
    await page.waitForLoadState('domcontentloaded');

    // 1. Open Connect Modal
    await page.getByRole('button', { name: /\+ Connect Carrier/i }).first().click();
    await expect(page.getByText('Connect Carrier Integration')).toBeVisible();

    // 2. Select ONE from dropdown
    await page.locator('.carrier-select-trigger').click();
    await page.locator('.carrier-option-card', { hasText: 'Ocean Network Express (ONE)' }).click();

    // 3. Test Form Validation: Try submitting empty form
    const saveBtn = page.getByRole('button', { name: /Save & Connect/i });
    await saveBtn.click();

    // Modal must still be open because required HTML5 validation blocks submission
    await expect(page.getByText('Connect Carrier Integration')).toBeVisible();

    // 4. Test missing client_secret
    await page.locator('input[placeholder="Enter ONE API Key"]').fill('one_live_api_key_8899');
    await page.locator('input[placeholder="Enter ONE OAuth Client ID"]').fill('one_client_id_456');
    await saveBtn.click();
    await expect(page.getByText('Connect Carrier Integration')).toBeVisible();

    // 5. Fill all required fields with synthetic values
    const testSecret = 'one_oauth_secret_3344';
    await page.locator('input[placeholder="Enter ONE OAuth Client Secret"]').fill(testSecret);
    await page.locator('input[placeholder="e.g. ONE-CUST-4421"]').fill('ONE-CUST-9900');

    // 6. Submit valid credentials
    await saveBtn.click();

    // 7. Verify modal closes and success toast appears
    await expect(page.getByText('Connect Carrier Integration')).not.toBeVisible();
    await expect(page.getByText(/Successfully connected Ocean Network Express \(ONE\)!/i)).toBeVisible();

    // 8. Verify ONE is now listed in Connected Carriers table
    const oneRow = page.locator('tr', { hasText: 'Ocean Network Express (ONE)' });
    await expect(oneRow).toBeVisible();
    await expect(oneRow).toContainText('SCAC: ONEY');
    await expect(oneRow).toContainText('✓ TRACKING');
    await expect(oneRow).toContainText('Masked credentials (3)');

    // 9. Verify secret is NEVER leaked in DOM
    const pageHtml = await page.content();
    expect(pageHtml).not.toContain(testSecret);

    // 10. Verify secret is NEVER logged to console
    const leakedLog = consoleLogs.find(log => log.includes(testSecret));
    expect(leakedLog).toBeUndefined();

    // 11. Test Edit Configuration and Credential Rotation
    const moreActionsBtn = oneRow.locator('button[title="More actions"]');
    await moreActionsBtn.dispatchEvent('click');
    await page.getByText('Edit Configuration').click();

    await expect(page.getByText('Edit Carrier Integration')).toBeVisible();
    await expect(page.getByText(/Credentials safely encrypted with AES-256-GCM/i)).toBeVisible();
    await expect(page.getByText('••••••••8899')).toBeVisible();
    await expect(page.getByText('••••••••3344')).toBeVisible();

    // Toggle rotate credentials
    const rotateCheckbox = page.locator('label:has-text("Rotate / Enter New Credentials") input[type="checkbox"]');
    await rotateCheckbox.check();

    // Dynamic inputs appear for rotation
    await expect(page.locator('input[placeholder="Enter ONE API Key"]')).toBeVisible();
    await expect(page.locator('input[placeholder="Enter ONE OAuth Client Secret"]')).toBeVisible();

    await captureScreenshot(page, 'one_02_credentials_masked');
  });
});
