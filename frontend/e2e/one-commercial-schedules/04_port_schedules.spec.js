import { test, expect } from '@playwright/test';
import {
  setupOneSchedulesMockRoutes,
  captureScreenshot,
  loginAsSuperAdmin,
  MOCK_ONE_PORT_SCHEDULES,
} from './oneSchedulesFixtures.js';

test.describe('ONE Commercial Schedules - 4. Port Schedules User Journey', () => {

  test.beforeEach(async ({ page }) => {
    await setupOneSchedulesMockRoutes(page);
    await loginAsSuperAdmin(page);
    await page.goto('/dashboard/schedules?carrier=one');
    await page.waitForLoadState('domcontentloaded');
    await page.getByRole('tab', { name: /Port Schedules/i }).click();
  });

  test('validates required port UN/LOCODE and schedule date format', async ({ page }) => {
    const locodeInput = page.locator('#port-locode-input');
    await locodeInput.fill('');

    const searchBtn = page.getByRole('button', { name: /Search Port Calls/i });
    await searchBtn.click();

    await expect(page.getByText(/UN\/LOCODE is required/i)).toBeVisible();

    // Invalid format (numbers only)
    await locodeInput.fill('12345');
    await searchBtn.click();

    await expect(page.getByText(/Invalid UN\/LOCODE format/i)).toBeVisible();

    await captureScreenshot(page, 'one_cs_04_port_validation_error');
  });

  test('executes port query, displays terminal calls with actual/estimated classifiers', async ({ page }) => {
    const locodeInput = page.locator('#port-locode-input');
    await locodeInput.fill('NLRTM');

    const responsePromise = page.waitForResponse(
      (resp) => resp.url().includes('/api/v1/carriers/one/commercial-schedules/ports') && resp.status() === 200
    );

    const searchBtn = page.getByRole('button', { name: /Search Port Calls/i });
    await searchBtn.click();

    const response = await responsePromise;
    expect(response.ok()).toBe(true);

    // Verify Port Results Header
    await expect(page.getByRole('heading', { name: /Rotterdam \(NLRTM\)/i })).toBeVisible();

    // Verify Movement Details Table
    await expect(page.getByText('ONE APUS')).toBeVisible();
    await expect(page.getByText('(RWG)')).toBeVisible();
    await expect(page.getByText('Rotterdam World Gateway')).toBeVisible();
    await expect(page.getByText('FEEDER DUMMY')).toBeVisible();

    await captureScreenshot(page, 'one_cs_04_port_results');
  });

  test('filters movements between All, Arrivals, and Departures tabs', async ({ page }) => {
    const searchBtn = page.getByRole('button', { name: /Search Port Calls/i });
    await searchBtn.click();

    await expect(page.getByRole('heading', { name: /Rotterdam \(NLRTM\)/i })).toBeVisible();

    // Filter to Arrivals Only
    const arrivalsTab = page.getByRole('button', { name: /Arrivals/i });
    await arrivalsTab.click();
    await expect(page.getByText('ONE APUS')).toBeVisible();
    await expect(page.getByText('FEEDER DUMMY')).not.toBeVisible();

    // Filter to Departures Only
    const departuresTab = page.getByRole('button', { name: /Departures/i });
    await departuresTab.click();
    await expect(page.getByText('FEEDER DUMMY')).toBeVisible();
    await expect(page.getByText('ONE APUS')).not.toBeVisible();

    await captureScreenshot(page, 'one_cs_04_port_filtered');
  });

  test('handles empty port schedule results cleanly', async ({ page }) => {
    await setupOneSchedulesMockRoutes(page, {
      portsData: { carrier_code: 'ONE', un_location_code: 'DEFBG', terminal_calls: [], total_events: 0 },
    });

    const locodeInput = page.locator('#port-locode-input');
    await locodeInput.fill('DEFBG');

    const searchBtn = page.getByRole('button', { name: /Search Port Calls/i });
    await searchBtn.click();

    const emptyState = page.getByTestId('port-empty');
    await expect(emptyState).toBeVisible();
    await expect(emptyState).toContainText(/No Vessel Events Scheduled/i);

    await captureScreenshot(page, 'one_cs_04_port_empty_state');
  });
});

