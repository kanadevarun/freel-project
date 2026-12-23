import { test, expect } from '@playwright/test';
import { captureScreenshot, loginAsSuperAdmin } from '../fixtures/testHelper.js';
import { setupJitMockRoutes, MOCK_SUBMISSIONS_HISTORY } from './jitFixtures.js';

test.describe('MSC DCSA JIT - 6. Submissions History & Audit Inspection', () => {

  test.beforeEach(async ({ page }) => {
    await setupJitMockRoutes(page);
    await loginAsSuperAdmin(page);
    await page.goto('/dashboard/jit-events?tab=history');
    await page.waitForLoadState('domcontentloaded');
  });

  test('Submissions table renders audit rows and all status chip variants', async ({ page }) => {
    await expect(page.getByTestId('jit-submissions-history')).toBeVisible();
    await expect(page.getByTestId('jit-submissions-table')).toBeVisible();

    // Row 1: SUBMITTED (201)
    const row1 = page.getByTestId('submission-row-101');
    await expect(row1).toBeVisible();
    await expect(row1).toContainText('#101');
    await expect(row1.getByTestId('status-chip-submitted')).toBeVisible();
    await expect(row1).toContainText('MSC ISABELLA');
    await expect(row1).toContainText('IMO 9839272');
    await expect(row1).toContainText('BEANR');
    await expect(row1).toContainText('HTTP 201');

    // Row 2: AMBIGUOUS_TIMEOUT (504)
    const row2 = page.getByTestId('submission-row-102');
    await expect(row2).toBeVisible();
    await expect(row2).toContainText('#102');
    await expect(row2.getByTestId('status-chip-ambiguous')).toBeVisible();
    await expect(row2).toContainText('HTTP 504');

    // Row 3: SUBMITTING
    const row3 = page.getByTestId('submission-row-103');
    await expect(row3).toBeVisible();
    await expect(row3).toContainText('#103');
    await expect(row3.getByTestId('status-chip-submitting')).toBeVisible();

    // Row 4: FAILED (400)
    const row4 = page.getByTestId('submission-row-104');
    await expect(row4).toBeVisible();
    await expect(row4).toContainText('#104');
    await expect(row4.getByTestId('status-chip-failed')).toBeVisible();
    await expect(row4).toContainText('HTTP 400');

    await captureScreenshot(page, '46_jit_submissions_history_table');
  });

  test('Clicking Details opens submission audit modal with complete hash & response payload', async ({ page }) => {
    await expect(page.getByTestId('jit-submissions-table')).toBeVisible();

    // Click Details on submission #101
    await page.getByTestId('btn-view-submission-101').click();

    const modal = page.getByTestId('submission-detail-modal');
    await expect(modal).toBeVisible();
    await expect(modal).toContainText('Submission Audit Detail #101');
    await expect(modal).toContainText('9839272 (MSC ISABELLA)');
    await expect(modal).toContainText('BEANR (BRTH)');
    await expect(modal).toContainText('ARRI');
    await expect(modal).toContainText('ACT');
    await expect(modal).toContainText('Provider HTTP Status:');
    await expect(modal).toContainText('201');

    // Dismiss modal
    await modal.getByRole('button', { name: /Close/i }).click();
    await expect(modal).not.toBeVisible();

    await captureScreenshot(page, '47_jit_submission_audit_detail_modal');
  });

  test('Empty history state renders clean empty banner when no submissions exist', async ({ page }) => {
    await page.route('**/api/v1/carriers/msc/jit/submissions**', async (route) => {
      return route.fulfill({
        status: 200,
        contentType: 'application/json',
        body: JSON.stringify({
          success: true,
          data: {
            items: [],
            total: 0,
            limit: 20,
            offset: 0,
          },
        }),
      });
    });

    // Reload history tab
    await page.goto('/dashboard/jit-events?tab=history');
    await page.waitForLoadState('domcontentloaded');

    await expect(page.getByTestId('jit-history-empty')).toBeVisible();
    await expect(page.getByTestId('jit-history-empty')).toContainText(/No Timestamps Submitted Yet/i);

    await captureScreenshot(page, '48_jit_submissions_history_empty');
  });
});

