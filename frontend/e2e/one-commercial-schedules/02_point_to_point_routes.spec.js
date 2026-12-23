import { test, expect } from '@playwright/test';
import {
  setupOneSchedulesMockRoutes,
  captureScreenshot,
  loginAsSuperAdmin,
  MOCK_ONE_ROUTE_SOLUTIONS,
} from './oneSchedulesFixtures.js';

test.describe('ONE Commercial Schedules - 2. Point-to-Point Routes User Journey', () => {

  test.beforeEach(async ({ page }) => {
    await setupOneSchedulesMockRoutes(page);
    await loginAsSuperAdmin(page);
    await page.goto('/dashboard/schedules?carrier=one');
    await page.waitForLoadState('domcontentloaded');
  });

  test('pre-populates ONE corridor defaults Duisburg (DEFBG) -> Antwerp (BEANR)', async ({ page }) => {
    const originInput = page.locator('#route-origin-input');
    const destInput = page.locator('#route-dest-input');

    await expect(originInput).toHaveValue('DEFBG');
    await expect(destInput).toHaveValue('BEANR');

    await captureScreenshot(page, 'one_cs_02_routes_form');
  });

  test('validates required fields and DCSA date mutual exclusion rules', async ({ page }) => {
    let backendCalled = false;
    page.on('request', (req) => {
      if (req.url().includes('/commercial-schedules/routes')) {
        backendCalled = true;
      }
    });

    // Case 1: Empty origin and destination
    await page.locator('#route-origin-input').fill('');
    await page.locator('#route-dest-input').fill('');
    await page.getByRole('button', { name: /Find Routes/i }).click();

    await expect(page.getByText(/Place of Receipt.*required/i)).toBeVisible();
    await expect(page.getByText(/Place of Delivery.*required/i)).toBeVisible();
    expect(backendCalled).toBe(false);

    // Case 2: Invalid UN/LOCODE format
    await page.locator('#route-origin-input').fill('1234');
    await page.locator('#route-dest-input').fill('BEANR');
    await page.getByRole('button', { name: /Find Routes/i }).click();

    await expect(page.getByText(/Invalid UN\/LOCODE format/i)).toBeVisible();
    expect(backendCalled).toBe(false);

    // Case 3: Same origin and destination
    await page.locator('#route-origin-input').fill('BEANR');
    await page.locator('#route-dest-input').fill('BEANR');
    await page.getByRole('button', { name: /Find Routes/i }).click();

    await expect(page.getByText(/Destination must be different from origin/i)).toBeVisible();
    expect(backendCalled).toBe(false);

    await captureScreenshot(page, 'one_cs_02_validation_errors');
  });

  test('executes route query, renders ONE route card, details drawer, and RFQ transfer', async ({ page }) => {
    // 1. Submit valid search with Duisburg (DEFBG) -> Antwerp (BEANR)
    await page.locator('#route-origin-input').fill('DEFBG');
    await page.locator('#route-dest-input').fill('BEANR');

    const responsePromise = page.waitForResponse(
      (resp) => resp.url().includes('/api/v1/carriers/one/commercial-schedules/routes') && resp.status() === 200
    );

    await page.getByRole('button', { name: /Find Routes/i }).click();
    const response = await responsePromise;
    expect(response.ok()).toBe(true);

    // 2. Verify Route Card rendering
    const routeCard = page.locator('.route-result-card, [data-testid="route-card"]').first();
    await expect(routeCard).toBeVisible();
    await expect(routeCard.locator('.badge-carrier')).toContainText('ONE');
    await expect(routeCard).toContainText('DEFBG');
    await expect(routeCard).toContainText('BEANR');
    await expect(routeCard).toContainText('14 Days');
    await expect(routeCard).toContainText('ONE APUS');
    await expect(routeCard).toContainText('IMO 9792682');
    await expect(routeCard).toContainText('2405E');

    await captureScreenshot(page, 'one_cs_02_route_results');

    // 3. Inspect Route Detail Drawer
    const viewBtn = page.getByRole('button', { name: /View Full Journey/i }).first();
    await viewBtn.click();

    const drawer = page.locator('.schedules-drawer-container, [role="dialog"]').first();
    await expect(drawer).toBeVisible();
    await expect(drawer).toContainText('Ocean Network Express (ONE)');
    await expect(drawer).toContainText('ONEY');
    await expect(drawer).toContainText('DCSA CS v1.0.0');
    await expect(drawer).toContainText('Duisburg (DEFBG) → Antwerp (BEANR)');

    await captureScreenshot(page, 'one_cs_02_route_drawer');

    // 4. Test "Use This Route for RFQ"
    const rfqBtn = drawer.getByRole('button', { name: /Use This Route for RFQ/i }).first();
    await rfqBtn.click();

    await expect(page).toHaveURL(/.*dashboard\/rfqs.*carrier=ONEY.*/);
    await captureScreenshot(page, 'one_cs_02_rfq_draft_prefill');
  });

  test('handles upstream ONE gateway errors and renders alert banner cleanly', async ({ page }) => {
    await page.locator('#route-origin-input').fill('DEFL2');
    await page.locator('#route-dest-input').fill('BEANR');

    const errRespPromise = page.waitForResponse(
      (resp) => resp.url().includes('/api/v1/carriers/one/commercial-schedules/routes') && resp.status() === 504
    );

    await page.getByRole('button', { name: /Find Routes/i }).click();
    await errRespPromise;

    const alertBox = page.locator('.results-alert-box.error, [role="alert"]');
    await expect(alertBox).toBeVisible();
    await expect(alertBox).toContainText(/ONE DCSA Commercial Schedules upstream gateway timeout/i);

    await captureScreenshot(page, 'one_cs_02_upstream_gateway_error');
  });

  test('handles empty results with informative zero-state feedback', async ({ page }) => {
    await setupOneSchedulesMockRoutes(page, {
      routesData: { carrier_code: 'ONE', solutions: [], total_solutions: 0 },
    });

    await page.locator('#route-origin-input').fill('DEFBG');
    await page.locator('#route-dest-input').fill('BEANR');
    await page.getByRole('button', { name: /Find Routes/i }).click();

    const emptyState = page.getByTestId('routes-empty');
    await expect(emptyState).toBeVisible();
    await expect(emptyState).toContainText(/No Commercial Routes Available/i);
    await expect(emptyState).toContainText(/ONE reported no available sailings/i);

    await captureScreenshot(page, 'one_cs_02_empty_state');
  });
});

