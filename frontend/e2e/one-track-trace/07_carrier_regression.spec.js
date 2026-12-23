import { test, expect } from '@playwright/test';
import { setupOneMockRoutes, captureScreenshot, loginAsSuperAdmin, MOCK_ALL_PROVIDERS } from './oneFixtures.js';

test.describe('ONE DCSA Track & Trace - 8. Existing Carrier Regression & Non-Interference', () => {
  const existingConnectedCarriers = [
    {
      id: 101,
      org_id: 1,
      carrier_provider_id: 1,
      carrier_scac: 'MSCU',
      carrier_name: 'Mediterranean Shipping Company (MSC)',
      carrier_code: 'MSC',
      environment: 'PRODUCTION',
      connection_status: 'CONNECTED',
      connection_method: 'API',
      health_state: 'HEALTHY',
      is_active: true,
      capabilities: ['TRACKING', 'SCHEDULES'],
      supported_capabilities: ['TRACKING', 'SCHEDULES', 'RATES'],
      credentials_mask: {
        api_key: '••••••••1122',
        subscription_key: '••••••••3344',
      },
      has_credentials: true,
    },
    {
      id: 201,
      org_id: 1,
      carrier_provider_id: 2,
      carrier_scac: 'MAEU',
      carrier_name: 'A.P. Moller - Maersk',
      carrier_code: 'MAERSK',
      environment: 'PRODUCTION',
      connection_status: 'CONNECTED',
      connection_method: 'API',
      health_state: 'HEALTHY',
      is_active: true,
      capabilities: ['TRACKING'],
      supported_capabilities: ['TRACKING'],
      credentials_mask: {
        client_id: 'maersk-client-prod',
        consumer_key: '••••••••5566',
      },
      has_credentials: true,
    },
    {
      id: 501,
      org_id: 1,
      carrier_provider_id: 5,
      carrier_scac: 'ONEY',
      carrier_name: 'Ocean Network Express (ONE)',
      carrier_code: 'ONE',
      environment: 'PRODUCTION',
      connection_status: 'CONNECTED',
      connection_method: 'API',
      health_state: 'HEALTHY',
      is_active: true,
      capabilities: ['TRACKING'],
      supported_capabilities: ['TRACKING'],
      credentials_mask: {
        api_key: '••••••••8899',
        client_id: 'one-client-id-prod',
        client_secret: '••••••••3344',
      },
      has_credentials: true,
    },
  ];

  test('co-exists seamlessly with existing connected carriers (MSC, Maersk) without collision', async ({ page }) => {
    await setupOneMockRoutes(page, {
      initialIntegrations: existingConnectedCarriers,
    });
    await loginAsSuperAdmin(page);
    await page.goto('/dashboard/settings/carrier-integrations');
    await page.waitForLoadState('domcontentloaded');

    // 1. Verify all 3 carriers exist concurrently in the integration table
    await expect(page.locator('tr', { hasText: 'Mediterranean Shipping Company (MSC)' })).toBeVisible();
    await expect(page.locator('tr', { hasText: 'A.P. Moller - Maersk' })).toBeVisible();
    await expect(page.locator('tr', { hasText: 'Ocean Network Express (ONE)' })).toBeVisible();

    // 2. Verify SCAC pills match respective carriers
    const mscRow = page.locator('tr', { hasText: 'Mediterranean Shipping Company' });
    await expect(mscRow.locator('.ci-carrier-type')).toContainText('MSCU');

    const maerskRow = page.locator('tr', { hasText: 'Maersk' });
    await expect(maerskRow.locator('.ci-carrier-type')).toContainText('MAEU');

    const oneRow = page.locator('tr', { hasText: 'Ocean Network Express (ONE)' });
    await expect(oneRow.locator('.ci-carrier-type')).toContainText('ONEY');

    await captureScreenshot(page, 'one_08_multi_carrier_coexistence');
  });

  test('dynamically adjusts credential schema when switching between MSC, Hapag-Lloyd and ONE', async ({ page }) => {
    await setupOneMockRoutes(page);
    await loginAsSuperAdmin(page);
    await page.goto('/dashboard/settings/carrier-integrations');
    await page.waitForLoadState('domcontentloaded');

    // Open Connect Modal
    await page.getByRole('button', { name: 'Connect Carrier' }).click();
    await page.locator('.carrier-select-trigger').click();

    // 1. Select MSC
    const mscOption = page.locator('.carrier-option-card', { hasText: 'MSC' });
    await mscOption.click();

    // Verify MSC fields
    await expect(page.getByText('Subscription Key *')).toBeVisible();
    await expect(page.getByText('OAuth Client ID *')).toBeVisible();

    // 2. Switch to Hapag-Lloyd
    await page.locator('.carrier-select-trigger').click();
    const hlOption = page.locator('.carrier-option-card', { hasText: 'Hapag-Lloyd' });
    await hlOption.click();

    // Verify Hapag-Lloyd fields
    await expect(page.getByText('API Key *')).toBeVisible();
    await expect(page.getByText('Client Secret *')).toBeVisible();

    // 3. Switch to ONE
    await page.locator('.carrier-select-trigger').click();
    const oneOption = page.locator('.carrier-option-card', { hasText: 'Ocean Network Express (ONE)' });
    await oneOption.click();

    // Verify ONE fields: API Key, Client ID, Client Secret
    await expect(page.getByText('ONE API Key (apikey) *')).toBeVisible();
    await expect(page.getByText('OAuth Client ID *')).toBeVisible();
    await expect(page.getByText('OAuth Client Secret *')).toBeVisible();

    await captureScreenshot(page, 'one_08_dynamic_schema_switching');
  });
});
