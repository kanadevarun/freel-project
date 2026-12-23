import { test, expect } from '@playwright/test';
import {
  setupOneSchedulesMockRoutes,
  captureScreenshot,
  loginAsSuperAdmin,
} from './oneSchedulesFixtures.js';

test.describe('ONE Commercial Schedules - 7. Carrier Regression & Multi-Carrier Non-Interference', () => {

  test('MSC Commercial Schedules remains 100% functional with dedicated branding and cursor pagination', async ({ page }) => {
    await setupOneSchedulesMockRoutes(page);
    await loginAsSuperAdmin(page);

    await page.goto('/dashboard/schedules?carrier=msc');
    await page.waitForLoadState('domcontentloaded');

    // 1. Verify MSC Header & Branding
    await expect(page.getByRole('heading', { name: 'MSC Commercial Schedules' })).toBeVisible();
    await expect(page.getByText('MSC MEDITERRANEAN SHIPPING COMPANY')).toBeVisible();
    await expect(page.getByText('DCSA COMMERCIAL SCHEDULES V1.0.3')).toBeVisible();

    // 2. Verify MSC Default Corridor (INNSA -> NLRTM)
    await expect(page.locator('#route-origin-input')).toHaveValue('INNSA');
    await expect(page.locator('#route-dest-input')).toHaveValue('NLRTM');

    // 3. Mock MSC Route response and submit search
    await page.route('**/carriers/msc/commercial-schedules/routes**', (route) => {
      return route.fulfill({
        status: 200,
        contentType: 'application/json',
        body: JSON.stringify({
          success: true,
          data: {
            carrier_code: 'MSC',
            carrier_scac: 'MSCU',
            solutions: [
              {
                solution_id: 'MSC-SOL-001',
                total_transit_time_days: 18,
                number_of_legs: 1,
                place_of_receipt: {
                  location: { un_location_code: 'INNSA', location_name: 'Nhava Sheva' },
                  service_type: 'CY',
                },
                place_of_delivery: {
                  location: { un_location_code: 'NLRTM', location_name: 'Rotterdam' },
                  service_type: 'CY',
                },
                legs: [
                  {
                    transport_call: {
                      vessel: { vessel_name: 'MSC GULSUN', vessel_imo_number: '9811000' },
                      carrier_service_code: 'IP1',
                      carrier_voyage_number: '2401W',
                      un_location_code: 'INNSA',
                      departure: { event_date_time: '2026-11-10T08:00:00Z', event_classifier_code: 'EST' },
                      arrival: { event_date_time: '2026-11-28T14:00:00Z', event_classifier_code: 'EST' },
                    },
                  },
                ],
              },
            ],
            total_solutions: 1,
            next_page_cursor: 'cursor_token_page_2',
            has_more: true,
          },
        }),
      });
    });

    await page.getByRole('button', { name: /Find Routes/i }).click();

    // 4. Verify MSC Card rendered
    const routeCard = page.locator('.route-result-card, [data-testid="route-card"]').first();
    await expect(routeCard).toBeVisible();
    await expect(routeCard.locator('.badge-carrier')).toContainText('MSC');
    await expect(routeCard).toContainText('MSC GULSUN');
    await expect(routeCard).toContainText('18 Days');

    // 5. Verify Cursor Pagination is rendered for MSC
    await expect(page.getByRole('button', { name: /Next Page/i })).toBeVisible();

    await captureScreenshot(page, 'one_cs_07_msc_regression_safe');
  });

  test('ONE DCSA Track & Trace shipment detail timeline remains unaffected', async ({ page }) => {
    await setupOneSchedulesMockRoutes(page);
    await loginAsSuperAdmin(page);

    await page.goto('/dashboard/shipments/701');
    await page.waitForLoadState('domcontentloaded');

    await expect(page.locator('.sd-chip-carrier')).toContainText('ONEY');
    await expect(page.getByText('ONE APUS').first()).toBeVisible();
    await expect(page.getByText('2408W').first()).toBeVisible();

    await captureScreenshot(page, 'one_cs_07_one_track_trace_regression_safe');
  });

  test('Carrier Integrations settings page lists ONE and MSC co-existing harmoniously', async ({ page }) => {
    await setupOneSchedulesMockRoutes(page);
    await loginAsSuperAdmin(page);

    await page.goto('/dashboard/settings/carrier-integrations');
    await page.waitForLoadState('domcontentloaded');

    await expect(page.locator('tr', { hasText: 'Mediterranean Shipping Company' })).toBeVisible();
    await expect(page.locator('tr', { hasText: 'Ocean Network Express' })).toBeVisible();

    await captureScreenshot(page, 'one_cs_07_carrier_integrations_coexistence');
  });
});

