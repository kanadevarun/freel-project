import { test, expect } from '@playwright/test';
import { captureScreenshot, loginAsSuperAdmin } from '../fixtures/testHelper.js';
import { setupJitMockRoutes, MOCK_JIT_EVENTS_PAGE_1 } from './jitFixtures.js';

test.describe('MSC DCSA JIT - 3. Latest Port Events', () => {

  test.beforeEach(async ({ page }) => {
    await setupJitMockRoutes(page);
    await loginAsSuperAdmin(page);
    await page.goto('/dashboard/jit-events?tab=latest-port');
    await page.waitForLoadState('domcontentloaded');
  });

  test('Latest Port Events tab renders search card, quick-hub pills, and maritime notice', async ({ page }) => {
    await expect(page.getByTestId('jit-latest-port-events')).toBeVisible();
    await expect(page.getByTestId('jit-port-search-card')).toBeVisible();
    await expect(page.getByTestId('input-latest-port-code')).toBeVisible();
    await expect(page.getByTestId('btn-search-port-events')).toBeVisible();

    // Verify Quick Hub pills
    await expect(page.getByTestId('quick-hub-BEANR')).toBeVisible();
    await expect(page.getByTestId('quick-hub-NLRTM')).toBeVisible();
    await expect(page.getByTestId('quick-hub-DEHAM')).toBeVisible();

    // Verify Operational Disclaimer Notice
    await expect(page.locator('.jit-alert.info')).toBeVisible();
    await expect(page.locator('.jit-alert.info')).toContainText(/not real-time AIS\/GPS vessel positioning/i);

    await captureScreenshot(page, '37_jit_latest_port_form');
  });

  test('Validates required UN/LOCODE and prevents submission on empty input', async ({ page }) => {
    let apiCalled = false;
    page.on('request', (req) => {
      if (req.url().includes('/carriers/msc/jit/ports/')) {
        apiCalled = true;
      }
    });

    await page.getByTestId('btn-search-port-events').click();

    const err = page.getByTestId('error-latest-port');
    await expect(err).toBeVisible();
    await expect(err).toContainText(/UN\/LOCODE is required/i);
    expect(apiCalled).toBe(false);

    // Invalid format
    await page.getByTestId('input-latest-port-code').fill('123');
    await page.getByTestId('btn-search-port-events').click();
    await expect(err).toContainText(/Must be a valid 5-character UN\/LOCODE/i);
    expect(apiCalled).toBe(false);
  });

  test('Quick Hub button populates UN/LOCODE and triggers valid query', async ({ page }) => {
    // Click Antwerp quick hub pill
    await page.getByTestId('quick-hub-BEANR').click();
    await expect(page.getByTestId('input-latest-port-code')).toHaveValue('BEANR');

    const responsePromise = page.waitForResponse(
      (resp) => resp.url().includes('/ports/BEANR/latest') && resp.status() === 200
    );
    await page.getByTestId('btn-search-port-events').click();
    await responsePromise;

    // Verify results
    await expect(page.getByTestId('jit-port-results-card')).toBeVisible();
    await expect(page.getByTestId('jit-port-events-table')).toBeVisible();

    // Check header info
    await expect(page.getByTestId('jit-port-results-card')).toContainText('BEANR — Antwerp (Belgium)');

    // Check table rows
    const row = page.getByTestId('port-event-row-evt-jit-001');
    await expect(row).toBeVisible();
    await expect(row).toContainText('ARRI');
    await expect(row).toContainText('ACT');
    await expect(row).toContainText('MSC ISABELLA');
    await expect(row).toContainText('+01:00');

    await captureScreenshot(page, '38_jit_port_events_results');
  });

  test('Empty port milestones response renders dedicated empty state', async ({ page }) => {
    await page.route('**/api/v1/carriers/msc/jit/ports/**', async (route) => {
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

    await page.getByTestId('input-latest-port-code').fill('ZZZZZ');
    await page.getByTestId('btn-search-port-events').click();

    await expect(page.getByTestId('jit-port-empty-state')).toBeVisible();
    await expect(page.getByTestId('jit-port-empty-state')).toContainText(/No Recent Events for Port ZZZZZ/i);

    await captureScreenshot(page, '39_jit_port_empty_state');
  });

  test('Upstream error on port query displays safe error alert', async ({ page }) => {
    await page.route('**/api/v1/carriers/msc/jit/ports/**', async (route) => {
      return route.fulfill({
        status: 502,
        contentType: 'application/json',
        body: JSON.stringify({
          success: false,
          error: 'Bad Gateway connecting to MSC JIT cluster',
        }),
      });
    });

    await page.getByTestId('input-latest-port-code').fill('NLRTM');
    await page.getByTestId('btn-search-port-events').click();

    const errAlert = page.getByTestId('jit-port-error');
    await expect(errAlert).toBeVisible();
    await expect(errAlert).toContainText(/Query Error/i);
  });
});

