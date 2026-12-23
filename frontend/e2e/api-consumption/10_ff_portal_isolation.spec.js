import { test, expect } from '@playwright/test';
import { captureScreenshot } from '../fixtures/testHelper.js';

test.describe('API Consumption - 10. FF Customer Portal Isolation', () => {

  test('Customer portal remains strictly isolated: no API consumption links or dashboards exposed', async ({ page }) => {
    // Login as Customer
    await page.goto('/login');
    await page.evaluate(() => {
      localStorage.setItem('freel_access_token', 'token-ff-customer-001');
      localStorage.setItem('freel_id_token', 'token-ff-customer-001');
      localStorage.setItem('freel_session_user', JSON.stringify({
        user: { id: 88, email: 'customer@clientfreight.com', full_name: 'Freight Customer' },
        org: { id: 25, name: 'Client Freight Forwarder Ltd', org_type: 'CUSTOMER' },
        memberRole: { name: 'CUSTOMER', display_name: 'Customer', permissions: ['shipments:read', 'bookings:create'] },
      }));
      sessionStorage.setItem('lhq_splash_shown', 'true');
    });

    await page.goto('/dashboard');
    await page.waitForLoadState('domcontentloaded');

    // 1. Verify navigation does not show API Consumption
    const consumptionLink = page.getByRole('link', { name: /API Consumption/i });
    await expect(consumptionLink).not.toBeVisible();

    const carrierConsumptionLink = page.getByRole('link', { name: /Carrier Consumption/i });
    await expect(carrierConsumptionLink).not.toBeVisible();

    // 2. Verify standard customer workflows load without impairment
    // Shipments
    await page.goto('/dashboard/shipments');
    await page.waitForLoadState('domcontentloaded');
    expect(page.url()).toContain('/dashboard/shipments');

    // Bookings
    await page.goto('/dashboard/bookings');
    await page.waitForLoadState('domcontentloaded');
    expect(page.url()).toContain('/dashboard/bookings');

    // RFQ
    await page.goto('/dashboard/rfq');
    await page.waitForLoadState('domcontentloaded');
    expect(page.url()).toContain('/dashboard/rfq');

    await captureScreenshot(page, 'consumption_15_ff_customer_portal_isolation');
  });
});

