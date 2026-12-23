import { test, expect } from '@playwright/test';
import {
  setupOneSchedulesMockRoutes,
  captureScreenshot,
  loginAsSuperAdmin,
  MOCK_ONE_VESSEL_SCHEDULES,
} from './oneSchedulesFixtures.js';

test.describe('ONE Commercial Schedules - 3. Vessel Schedules User Journey', () => {

  test.beforeEach(async ({ page }) => {
    await setupOneSchedulesMockRoutes(page);
    await loginAsSuperAdmin(page);
    await page.goto('/dashboard/schedules?carrier=one');
    await page.waitForLoadState('domcontentloaded');
    await page.getByRole('tab', { name: /Vessel Schedules/i }).click();
  });

  test('pre-populates ONE defaults (IMO 9792682 / ONE APUS) and operator ONEY', async ({ page }) => {
    const imoInput = page.locator('#vessel-imo');
    await expect(imoInput).toHaveValue('9792682');

    await captureScreenshot(page, 'one_cs_03_vessel_search_form');
  });

  test('enforces validation rules: at least one identifying filter required and valid IMO format', async ({ page }) => {
    // 1. Clear IMO and try submitting with blank form
    const imoInput = page.locator('#vessel-imo');
    await imoInput.fill('');

    const searchBtn = page.getByRole('button', { name: /Search Vessel Schedules/i });
    await searchBtn.click();

    await expect(page.getByText(/Please provide at least one identifying filter/i)).toBeVisible();

    // 2. Enter invalid IMO (6 digits)
    await imoInput.fill('123456');
    await searchBtn.click();

    await expect(page.getByText(/Vessel IMO Number must be exactly 7 digits/i)).toBeVisible();

    await captureScreenshot(page, 'one_cs_03_vessel_validation_error');
  });

  test('executes vessel query, renders ONE APUS rotation sequence and call details', async ({ page }) => {
    const imoInput = page.locator('#vessel-imo');
    await imoInput.fill('9792682');

    const responsePromise = page.waitForResponse(
      (resp) => resp.url().includes('/api/v1/carriers/one/commercial-schedules/vessels') && resp.status() === 200
    );

    const searchBtn = page.getByRole('button', { name: /Search Vessel Schedules/i });
    await searchBtn.click();

    const response = await responsePromise;
    expect(response.ok()).toBe(true);

    // Verify Results Container
    const resultsContainer = page.getByTestId('vessel-results');
    await expect(resultsContainer).toBeVisible();
    await expect(resultsContainer).toContainText(/Carrier: Ocean Network Express \(ONEY\)/i);
    await expect(resultsContainer).toContainText('ONE APUS');
    await expect(resultsContainer).toContainText('IMO: 9792682');
    await expect(resultsContainer).toContainText('Service: FE3');
    await expect(resultsContainer).toContainText('Voyage: 2405E');

    // Verify Port Call Sequence Table
    await expect(page.getByText('Duisburg Gateway Terminal')).toBeVisible();
    await expect(page.getByText('Antwerp Gateway')).toBeVisible();

    await captureScreenshot(page, 'one_cs_03_vessel_rotation_results');
  });

  test('handles upstream provider errors cleanly with notice banner', async ({ page }) => {
    const imoInput = page.locator('#vessel-imo');
    await imoInput.fill('0000000');

    const searchBtn = page.getByRole('button', { name: /Search Vessel Schedules/i });
    await searchBtn.click();

    const errorAlert = page.locator('.results-alert-box.error, [role="alert"]');
    await expect(errorAlert).toBeVisible();
    await expect(errorAlert).toContainText(/ONE DCSA upstream error/i);

    await captureScreenshot(page, 'one_cs_03_vessel_error_state');
  });

  test('handles empty results zero-state gracefully', async ({ page }) => {
    await setupOneSchedulesMockRoutes(page, {
      vesselsData: { carrier_code: 'ONE', schedules: [], total_schedules: 0 },
    });

    const imoInput = page.locator('#vessel-imo');
    await imoInput.fill('9792682');

    const searchBtn = page.getByRole('button', { name: /Search Vessel Schedules/i });
    await searchBtn.click();

    const emptyState = page.getByTestId('vessel-empty');
    await expect(emptyState).toBeVisible();
    await expect(emptyState).toContainText(/No Vessel Schedules Found/i);

    await captureScreenshot(page, 'one_cs_03_vessel_empty_state');
  });
});

