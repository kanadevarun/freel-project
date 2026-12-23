import { test, expect } from '@playwright/test';
import { captureScreenshot, loginAsSuperAdmin } from '../fixtures/testHelper.js';

test.describe('MSC Operational Vessel Schedule - 3. Results Hierarchy & Details', () => {

  test.beforeEach(async ({ page }) => {
    await loginAsSuperAdmin(page);
    await page.goto('/dashboard/operational-schedules');
    await page.waitForLoadState('domcontentloaded');

    // Perform valid search
    await page.locator('#vesselIMONumber').fill('9321483');
    const responsePromise = page.waitForResponse(
      (resp) => resp.url().includes('/operational-vessel-schedules') && resp.status() === 200
    );
    await page.getByTestId('btn-search-operational').click();
    await responsePromise;
    await expect(page.getByTestId('operational-results-section')).toBeVisible();
  });

  test('Renders Service Schedule header, Service Code, and Universal Service Reference', async ({ page }) => {
    const serviceCard = page.getByTestId('service-schedule-0');
    await expect(serviceCard).toBeVisible();

    await expect(serviceCard.locator('.service-name')).toContainText('Great Lion Service');
    await expect(serviceCard.locator('.badge-svc-code')).toContainText('FE1');
    await expect(serviceCard.locator('.badge-usr')).toContainText('USR: SR12345A');
    await expect(serviceCard.locator('.badge-vessel-count')).toContainText('1 Vessel');

    await captureScreenshot(page, '23_operational_search_results');
  });

  test('Renders Vessel Schedule with IMO, MMSI, Call Sign, Liner code, and Dummy status', async ({ page }) => {
    const vesselCard = page.getByTestId('vessel-schedule-0');
    await expect(vesselCard).toBeVisible();

    await expect(vesselCard.locator('.vessel-name')).toContainText('King of the Seas');
    await expect(vesselCard).toContainText('IMO: 9321483');
    await expect(vesselCard).toContainText('MMSI: 278111222');
    await expect(vesselCard).toContainText('Call Sign: NCVV');
    await expect(vesselCard).toContainText('Liner: MSCU');
    await expect(vesselCard.locator('.calls-count')).toContainText('2 Port Calls');

    await captureScreenshot(page, '24_operational_expanded_vessel_details');
  });

  test('Renders Transport Calls with UNLocation, Facility SMDG, Omitted status, and Timezones', async ({ page }) => {
    // 1. Port Call 1: Amsterdam (UNLocation + OMIT status + Timestamps with delay)
    const call1 = page.getByTestId('transport-call-0');
    await expect(call1).toBeVisible();
    await expect(call1.locator('.port-locode')).toContainText('NLAMS');
    await expect(call1.locator('.port-name')).toContainText('Port of Amsterdam');
    await expect(call1.getByTestId('status-omitted')).toContainText('OMITTED PORT CALL');
    await expect(call1).toContainText('Import Voyage: 2103N');
    await expect(call1).toContainText('Export Voyage: 2103S');
    await expect(call1).toContainText('Visit Ref: NLAMS1234589');

    // Verify timestamp with preserved timezone
    const ts0 = call1.getByTestId('timestamp-item-0');
    await expect(ts0).toBeVisible();
    await expect(ts0.locator('.badge-event-type')).toContainText('ARRIVAL (ARRI)');
    await expect(ts0.locator('.badge-classifier')).toContainText('CONFIRMED ACTUAL (ACT)');
    await expect(ts0.locator('.tz-label')).toContainText('+00:00');
    await expect(ts0.getByTestId('delay-reason-badge')).toContainText('Delay Reason: WEA');
    await expect(ts0.getByTestId('change-remark-text')).toContainText('Bad weather');

    // 2. Port Call 2: Rotterdam (Facility SMDG Location RWG + PLN Berth timestamp)
    const call2 = page.getByTestId('transport-call-1');
    await expect(call2).toBeVisible();
    await expect(call2.locator('.port-locode')).toContainText('NLRTM');
    await expect(call2.locator('.port-name')).toContainText('Rotterdam World Gateway');
    await expect(call2.locator('.terminal-badge')).toContainText('Terminal: RWG');

    const tsBerth = call2.getByTestId('timestamp-item-0');
    await expect(tsBerth).toBeVisible();
    await expect(tsBerth.locator('.badge-event-type')).toContainText('BERTH');
    await expect(tsBerth.locator('.badge-classifier')).toContainText('PLANNED (PLN)');
    await expect(tsBerth.locator('.tz-label')).toContainText('+01:00');

    await captureScreenshot(page, '25_operational_expanded_calls_timestamps');
  });

  test('Accordion expand and collapse controls toggle visibility of child sections', async ({ page }) => {
    const vesselHeader = page.getByTestId('vessel-schedule-0').locator('.vessel-card-header');
    const callsContainer = page.getByTestId('vessel-schedule-0').locator('.calls-container');

    // Initially expanded
    await expect(callsContainer).toBeVisible();

    // Click header to collapse
    await vesselHeader.click();
    await expect(callsContainer).not.toBeVisible();

    // Click header to re-expand
    await vesselHeader.click();
    await expect(callsContainer).toBeVisible();
  });
});
