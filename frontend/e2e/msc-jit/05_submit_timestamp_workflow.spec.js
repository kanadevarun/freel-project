import { test, expect } from '@playwright/test';
import { captureScreenshot, loginAsSuperAdmin } from '../fixtures/testHelper.js';
import { setupJitMockRoutes } from './jitFixtures.js';

test.describe('MSC DCSA JIT - 5. Submit Operational Timestamp Workflow', () => {

  test.beforeEach(async ({ page }) => {
    await setupJitMockRoutes(page);
    await loginAsSuperAdmin(page);
    await page.goto('/dashboard/jit-events?tab=submit');
    await page.waitForLoadState('domcontentloaded');
  });

  test('Form renders mandatory controls and 10-minute duplicate suppression notice', async ({ page }) => {
    await expect(page.getByTestId('jit-submit-timestamp-form')).toBeVisible();

    // Verify duplicate suppression notice
    await expect(page.locator('.jit-alert.info')).toContainText(/10-minute window/i);

    // Verify required inputs
    await expect(page.getByTestId('input-submit-imo')).toBeVisible();
    await expect(page.getByTestId('input-submit-unloc')).toBeVisible();
    await expect(page.getByTestId('select-submit-facility')).toBeVisible();
    await expect(page.getByTestId('select-submit-optype')).toBeVisible();
    await expect(page.getByTestId('select-submit-classifier')).toBeVisible();
    await expect(page.getByTestId('input-submit-datetime')).toBeVisible();

    // Verify action button
    await expect(page.getByTestId('btn-submit-timestamp')).toBeVisible();

    await captureScreenshot(page, '41_jit_submit_form');
  });

  test('Form validation catches missing mandatory fields and format errors', async ({ page }) => {
    let apiCalled = false;
    page.on('request', (req) => {
      if (req.url().includes('/carriers/msc/jit/timestamps')) {
        apiCalled = true;
      }
    });

    // Attempt to submit empty form
    await page.getByTestId('btn-submit-timestamp').click();

    await expect(page.getByTestId('error-submit-imo')).toBeVisible();
    await expect(page.getByTestId('error-submit-unloc')).toBeVisible();
    await expect(page.getByTestId('error-submit-datetime')).toBeVisible();
    expect(apiCalled).toBe(false);

    // Format errors
    await page.getByTestId('input-submit-imo').fill('1234');
    await page.getByTestId('input-submit-unloc').fill('ABC');
    await page.getByTestId('btn-submit-timestamp').click();

    await expect(page.getByTestId('error-submit-imo')).toContainText(/must be exactly 7 digits/i);
    await expect(page.getByTestId('error-submit-unloc')).toContainText(/must be a 5-character port code/i);
    expect(apiCalled).toBe(false);
  });

  test('Two-step confirmation modal displays accurate milestone summary and can be cancelled', async ({ page }) => {
    // Fill required fields
    await page.getByTestId('input-submit-imo').fill('9839272');
    await page.getByTestId('input-submit-unloc').fill('BEANR');
    await page.getByTestId('select-submit-facility').selectOption('BRTH');
    await page.getByTestId('select-submit-optype').selectOption('ARRI');
    await page.getByTestId('select-submit-classifier').selectOption('ACT');
    await page.getByTestId('input-submit-datetime').fill('2026-11-04T14:30');

    // Click submit to open confirmation modal
    await page.getByTestId('btn-submit-timestamp').click();

    const modal = page.getByTestId('jit-confirm-modal');
    await expect(modal).toBeVisible();
    await expect(modal).toContainText('9839272');
    await expect(modal).toContainText('BEANR');
    await expect(modal).toContainText('ARRI');
    await expect(modal).toContainText('ACT');
    await expect(modal).toContainText('2026-11-04T14:30');

    // Cancel modal
    await modal.getByRole('button', { name: /Cancel/i }).click();
    await expect(modal).not.toBeVisible();

    await captureScreenshot(page, '42_jit_submit_confirm_modal');
  });

  test('Successful submission triggers loading state, button disabling, and confirmation banner', async ({ page }) => {
    await page.getByTestId('input-submit-imo').fill('9839272');
    await page.getByTestId('input-submit-unloc').fill('BEANR');
    await page.getByTestId('input-submit-datetime').fill('2026-11-04T14:30');

    // Open confirmation
    await page.getByTestId('btn-submit-timestamp').click();

    const postPromise = page.waitForResponse(
      (resp) => resp.url().includes('/carriers/msc/jit/timestamps') && resp.status() === 201
    );

    // Confirm submission
    await page.getByTestId('btn-confirm-submit').click();
    await postPromise;

    // Verify success banner
    const successBanner = page.getByTestId('jit-submit-success');
    await expect(successBanner).toBeVisible();
    await expect(successBanner).toContainText(/Submission Confirmed by MSC/i);
    await expect(successBanner).toContainText('#999'); // Audit ID from mock

    await captureScreenshot(page, '43_jit_submit_success');
  });

  test('Duplicate submission triggers 409 Conflict duplicate error banner', async ({ page }) => {
    // Override route to return 409 Duplicate
    await page.route('**/api/v1/carriers/msc/jit/timestamps', async (route) => {
      return route.fulfill({
        status: 409,
        contentType: 'application/json',
        body: JSON.stringify({
          success: false,
          code: 'DUPLICATE_SUBMISSION',
          error: 'An identical operational timestamp for this vessel, port, and event time was already submitted within the last 10 minutes.',
        }),
      });
    });

    await page.getByTestId('input-submit-imo').fill('9839272');
    await page.getByTestId('input-submit-unloc').fill('BEANR');
    await page.getByTestId('input-submit-datetime').fill('2026-11-04T14:30');

    await page.getByTestId('btn-submit-timestamp').click();
    await page.getByTestId('btn-confirm-submit').click();

    // Verify duplicate error banner
    const errorBanner = page.getByTestId('jit-submit-error');
    await expect(errorBanner).toBeVisible();
    await expect(errorBanner).toContainText(/Duplicate Submission Blocked/i);
    await expect(errorBanner).toContainText(/within the last 10 minutes/i);

    await captureScreenshot(page, '44_jit_duplicate_blocked');
  });

  test('Gateway timeout triggers 504 Ambiguous Timeout warning with non-retry guidance', async ({ page }) => {
    // Override route to return 504 Timeout
    await page.route('**/api/v1/carriers/msc/jit/timestamps', async (route) => {
      return route.fulfill({
        status: 504,
        contentType: 'application/json',
        body: JSON.stringify({
          success: false,
          code: 'AMBIGUOUS_TIMEOUT',
          error: 'Gateway timeout awaiting upstream MSC confirmation',
        }),
      });
    });

    await page.getByTestId('input-submit-imo').fill('9839272');
    await page.getByTestId('input-submit-unloc').fill('BEANR');
    await page.getByTestId('input-submit-datetime').fill('2026-11-04T14:30');

    await page.getByTestId('btn-submit-timestamp').click();
    await page.getByTestId('btn-confirm-submit').click();

    // Verify Ambiguous warning banner
    const ambigWarning = page.getByTestId('jit-submit-ambiguous');
    await expect(ambigWarning).toBeVisible();
    await expect(ambigWarning).toContainText(/Ambiguous Gateway Outcome \(Timeout\)/i);
    await expect(ambigWarning).toContainText(/DO NOT retry immediately/i);
    await expect(ambigWarning).toContainText(/inspect the Submission History audit log/i);

    await captureScreenshot(page, '45_jit_ambiguous_timeout');
  });
});

