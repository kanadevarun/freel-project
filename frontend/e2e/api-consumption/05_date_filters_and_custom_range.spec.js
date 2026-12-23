import { test, expect } from '@playwright/test';
import { captureScreenshot, loginAsSuperAdmin } from '../fixtures/testHelper.js';
import { setupConsumptionMockRoutes } from './consumptionFixtures.js';

test.describe('API Consumption - 5. Date Filters & Custom Range Validation', () => {

  test('Predefined period tabs update URL and trigger backend requests with matching parameters', async ({ page }) => {
    const { recordedRequests } = await setupConsumptionMockRoutes(page);
    await loginAsSuperAdmin(page);

    await page.goto('/dashboard/api-consumption');
    await page.waitForLoadState('domcontentloaded');

    const periods = [
      { id: 'today', queryVal: 'TODAY' },
      { id: 'yesterday', queryVal: 'YESTERDAY' },
      { id: 'current_week', queryVal: 'CURRENT_WEEK' },
      { id: 'last_week', queryVal: 'LAST_WEEK' },
      { id: 'last_month', queryVal: 'LAST_MONTH' },
      { id: 'current_month', queryVal: 'CURRENT_MONTH' },
    ];

    for (const p of periods) {
      const tabBtn = page.getByTestId(`period-tab-${p.id}`);
      await expect(tabBtn).toBeVisible();
      await tabBtn.click();

      // Verify active state
      await expect(tabBtn).toHaveClass(/active/);

      // Verify backend was queried with period param
      await expect.poll(() => {
        return recordedRequests.some(
          (req) => req.pathname.endsWith('/consumption/overview') && req.searchParams.period === p.queryVal
        );
      }).toBe(true);
    }

    await captureScreenshot(page, 'consumption_07_period_tabs');
  });

  test('Custom date range applies valid date spans and passes start_date and end_date to backend', async ({ page }) => {
    const { recordedRequests } = await setupConsumptionMockRoutes(page);
    await loginAsSuperAdmin(page);

    await page.goto('/dashboard/api-consumption');
    await page.waitForLoadState('domcontentloaded');

    // Select Custom Range tab
    const customTab = page.getByTestId('period-tab-custom');
    await customTab.click();
    await expect(customTab).toHaveClass(/active/);

    // Verify date picker inputs appear
    const customPicker = page.getByTestId('custom-date-picker');
    await expect(customPicker).toBeVisible();

    const startInput = page.getByTestId('start-date-input');
    const endInput = page.getByTestId('end-date-input');
    const applyBtn = page.getByTestId('apply-custom-dates-btn');

    // Fill valid dates
    await startInput.fill('2026-11-01');
    await endInput.fill('2026-11-04');
    await applyBtn.click();

    // Verify backend received custom range query
    await expect.poll(() => {
      return recordedRequests.some(
        (req) =>
          req.pathname.endsWith('/consumption/overview') &&
          req.searchParams.period === 'CUSTOM' &&
          req.searchParams.start_date === '2026-11-01' &&
          req.searchParams.end_date === '2026-11-04'
      );
    }).toBe(true);

    await captureScreenshot(page, 'consumption_08_custom_date_applied');
  });

  test('Custom range rejects chronologically inverted dates with descriptive validation alert', async ({ page }) => {
    const { recordedRequests } = await setupConsumptionMockRoutes(page);
    await loginAsSuperAdmin(page);

    await page.goto('/dashboard/api-consumption');
    await page.waitForLoadState('domcontentloaded');

    await page.getByTestId('period-tab-custom').click();

    const startInput = page.getByTestId('start-date-input');
    const endInput = page.getByTestId('end-date-input');
    const applyBtn = page.getByTestId('apply-custom-dates-btn');

    // Inverted range: Start = 2026-11-10, End = 2026-11-01
    await startInput.fill('2026-11-10');
    await endInput.fill('2026-11-01');
    await applyBtn.click();

    // Verify validation alert
    const errorAlert = page.getByTestId('date-validation-error');
    await expect(errorAlert).toBeVisible();
    await expect(errorAlert).toContainText('Start date cannot be later than end date');

    // Verify backend was NOT queried with inverted range
    const hadInvertedQuery = recordedRequests.some(
      (req) => req.searchParams.start_date === '2026-11-10' && req.searchParams.end_date === '2026-11-01'
    );
    expect(hadInvertedQuery).toBe(false);

    await captureScreenshot(page, 'consumption_09_custom_date_validation_error');
  });

  test('Custom range allows same start and end date for single-day telemetry review', async ({ page }) => {
    const { recordedRequests } = await setupConsumptionMockRoutes(page);
    await loginAsSuperAdmin(page);

    await page.goto('/dashboard/api-consumption');
    await page.waitForLoadState('domcontentloaded');

    await page.getByTestId('period-tab-custom').click();

    const startInput = page.getByTestId('start-date-input');
    const endInput = page.getByTestId('end-date-input');
    const applyBtn = page.getByTestId('apply-custom-dates-btn');

    // Same date: 2026-11-04 to 2026-11-04
    await startInput.fill('2026-11-04');
    await endInput.fill('2026-11-04');
    await applyBtn.click();

    // Ensure no validation error
    await expect(page.getByTestId('date-validation-error')).not.toBeVisible();

    // Verify backend received same-day custom query
    await expect.poll(() => {
      return recordedRequests.some(
        (req) =>
          req.pathname.endsWith('/consumption/overview') &&
          req.searchParams.period === 'CUSTOM' &&
          req.searchParams.start_date === '2026-11-04' &&
          req.searchParams.end_date === '2026-11-04'
      );
    }).toBe(true);
  });
});

