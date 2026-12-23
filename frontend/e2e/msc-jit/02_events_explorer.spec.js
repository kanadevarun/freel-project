import { test, expect } from '@playwright/test';
import { captureScreenshot, loginAsSuperAdmin } from '../fixtures/testHelper.js';
import { setupJitMockRoutes, MOCK_JIT_EVENTS_PAGE_1, MOCK_JIT_EVENTS_PAGE_2 } from './jitFixtures.js';

test.describe('MSC DCSA JIT - 2. Events Explorer & Filters', () => {

  test.beforeEach(async ({ page }) => {
    await setupJitMockRoutes(page);
    await loginAsSuperAdmin(page);
    await page.goto('/dashboard/jit-events');
    await page.waitForLoadState('domcontentloaded');
  });

  test('Explorer form renders all filter controls, options, and actions', async ({ page }) => {
    await expect(page.getByTestId('jit-events-explorer')).toBeVisible();
    await expect(page.getByTestId('jit-search-card')).toBeVisible();

    await expect(page.getByTestId('input-vesselImoNumber')).toBeVisible();
    await expect(page.getByTestId('input-unLocationCode')).toBeVisible();
    await expect(page.getByTestId('input-carrierExportVoyageNumber')).toBeVisible();
    await expect(page.getByTestId('input-carrierServiceCode')).toBeVisible();
    await expect(page.getByTestId('select-operationsEventTypeCode')).toBeVisible();
    await expect(page.getByTestId('select-eventClassifierCode')).toBeVisible();
    await expect(page.getByTestId('input-transportCallId')).toBeVisible();
    await expect(page.getByTestId('select-limit')).toBeVisible();

    await expect(page.getByTestId('btn-clear-filters')).toBeVisible();
    await expect(page.getByTestId('btn-search-events')).toBeVisible();

    await captureScreenshot(page, '32_jit_explorer_form');
  });

  test('Client-side validation rejects invalid IMO and UN/LOCODE with zero API calls', async ({ page }) => {
    let apiCalled = false;
    page.on('request', (req) => {
      if (req.url().includes('/carriers/msc/jit/events')) {
        apiCalled = true;
      }
    });

    // Enter invalid 5-digit IMO
    await page.getByTestId('input-vesselImoNumber').fill('12345');
    // Enter invalid 3-char UN/LOCODE
    await page.getByTestId('input-unLocationCode').fill('ABC');

    await page.getByTestId('btn-search-events').click();

    // Verify field errors
    await expect(page.getByTestId('error-vesselImoNumber')).toBeVisible();
    await expect(page.getByTestId('error-vesselImoNumber')).toContainText(/must be exactly 7 digits/i);

    await expect(page.getByTestId('error-unLocationCode')).toBeVisible();
    await expect(page.getByTestId('error-unLocationCode')).toContainText(/must be a 5-character port code/i);

    // Verify zero requests sent
    expect(apiCalled).toBe(false);

    await captureScreenshot(page, '33_jit_explorer_validation_errors');
  });

  test('Valid filter search returns and renders verified milestone events table', async ({ page }) => {
    await page.getByTestId('input-vesselImoNumber').fill('9839272');
    await page.getByTestId('input-unLocationCode').fill('BEANR');
    await page.getByTestId('select-eventClassifierCode').selectOption('ACT');

    const responsePromise = page.waitForResponse(
      (resp) => resp.url().includes('/carriers/msc/jit/events') && resp.status() === 200
    );
    await page.getByTestId('btn-search-events').click();
    await responsePromise;

    // Verify table appears
    await expect(page.getByTestId('jit-results-card')).toBeVisible();
    await expect(page.getByTestId('jit-events-table')).toBeVisible();

    // Row 1: ACT Arrival
    const row1 = page.getByTestId('event-row-evt-jit-001');
    await expect(row1).toBeVisible();
    await expect(row1).toContainText('ACT');
    await expect(row1).toContainText('Arrival');
    await expect(row1).toContainText('MSC ISABELLA');
    await expect(row1).toContainText('IMO 9839272');
    await expect(row1).toContainText('BEANR');
    await expect(row1).toContainText('Voyage: 2411W');
    await expect(row1).toContainText('Service: LION');
    await expect(row1).toContainText('+01:00'); // Preserved timezone
    await expect(row1).toContainText('TERMINAL_OPERATOR');

    // Row 2: EST Start Operations
    const row2 = page.getByTestId('event-row-evt-jit-002');
    await expect(row2).toBeVisible();
    await expect(row2).toContainText('EST');
    await expect(row2).toContainText('Start Operations');

    // Row 3: PLN Departure
    const row3 = page.getByTestId('event-row-evt-jit-003');
    await expect(row3).toBeVisible();
    await expect(row3).toContainText('PLN');
    await expect(row3).toContainText('Departure');

    await captureScreenshot(page, '34_jit_events_search_results');
  });

  test('Cursor pagination navigates to Next page and returns to Previous page', async ({ page }) => {
    await page.getByTestId('btn-search-events').click();
    await expect(page.getByTestId('jit-events-table')).toBeVisible();

    // Verify on Page 1
    await expect(page.locator('.tab-badge')).toContainText('Page 1');
    await expect(page.getByTestId('event-row-evt-jit-001')).toBeVisible();

    // Click Next page
    const nextResponse = page.waitForResponse(
      (resp) => resp.url().includes('cursor=1') && resp.status() === 200
    );
    await page.getByTestId('btn-next-page').click();
    await nextResponse;

    // Verify Page 2 content
    await expect(page.locator('.tab-badge')).toContainText('Page 2');
    await expect(page.getByTestId('event-row-evt-jit-004')).toBeVisible();
    await expect(page.getByTestId('event-row-evt-jit-004')).toContainText('FRLEH');
    await expect(page.getByTestId('event-row-evt-jit-004')).toContainText('REQ');

    // Click Previous page
    const prevResponse = page.waitForResponse(
      (resp) => resp.url().includes('/carriers/msc/jit/events') && resp.status() === 200
    );
    await page.getByTestId('btn-prev-page').click();
    await prevResponse;

    // Verify back on Page 1
    await expect(page.locator('.tab-badge')).toContainText('Page 1');
    await expect(page.getByTestId('event-row-evt-jit-001')).toBeVisible();
  });

  test('Empty search response displays informative empty state banner', async ({ page }) => {
    // Override route to return empty events
    await page.route('**/api/v1/carriers/msc/jit/events**', async (route) => {
      return route.fulfill({
        status: 200,
        contentType: 'application/json',
        body: JSON.stringify({
          success: true,
          data: {
            header: { apiVersion: '1.0', currentPage: 0, eventsCount: 0 },
            berthEvents: [],
          },
        }),
      });
    });

    await page.getByTestId('input-vesselImoNumber').fill('9999999');
    await page.getByTestId('btn-search-events').click();

    await expect(page.getByTestId('jit-empty-state')).toBeVisible();
    await expect(page.getByTestId('jit-empty-state')).toContainText(/No Matching JIT Events Found/i);

    await captureScreenshot(page, '35_jit_empty_results');
  });

  test('Clear Filters resets form inputs and clears error indicators', async ({ page }) => {
    await page.getByTestId('input-vesselImoNumber').fill('12345');
    await page.getByTestId('input-unLocationCode').fill('ABC');
    await page.getByTestId('btn-search-events').click();

    await expect(page.getByTestId('error-vesselImoNumber')).toBeVisible();

    // Click Clear Filters
    await page.getByTestId('btn-clear-filters').click();

    await expect(page.getByTestId('input-vesselImoNumber')).toHaveValue('');
    await expect(page.getByTestId('input-unLocationCode')).toHaveValue('');
    await expect(page.getByTestId('error-vesselImoNumber')).not.toBeVisible();
    await expect(page.getByTestId('error-unLocationCode')).not.toBeVisible();
  });

  test('Upstream 500 gateway error displays safe error banner without leaking secrets', async ({ page }) => {
    await page.route('**/api/v1/carriers/msc/jit/events**', async (route) => {
      return route.fulfill({
        status: 500,
        contentType: 'application/json',
        body: JSON.stringify({
          success: false,
          error: 'MSC APIM upstream connection failure: timeout on cluster pod',
        }),
      });
    });

    await page.getByTestId('btn-search-events').click();

    const errorBanner = page.getByTestId('jit-search-error');
    await expect(errorBanner).toBeVisible();
    await expect(errorBanner).toContainText(/JIT Gateway Error/i);

    const bannerText = await errorBanner.innerText();
    expect(bannerText).not.toContain('Ocp-Apim-Subscription-Key');
    expect(bannerText).not.toContain('CARRIER_ENCRYPTION_KEY');
    expect(bannerText).not.toContain('goroutine');

    await captureScreenshot(page, '36_jit_upstream_error_banner');
  });
});

