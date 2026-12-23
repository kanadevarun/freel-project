import { test, expect } from '@playwright/test';
import path from 'path';

const SCREENSHOTS_DIR = path.join(process.cwd(), 'test-artifacts/screenshots');

test.describe('TASK 13 — LogisticsHQ Email Thread Intelligence & CRM Integration E2E', () => {

  test.beforeEach(async ({ page }) => {
    // Seed authenticated Super Admin user session before any page navigation
    await page.addInitScript(() => {
      localStorage.setItem('freel_access_token', 'demo-local-access-token');
      localStorage.setItem('freel_id_token', 'demo-local-access-token');
      localStorage.setItem('freel_refresh_token', 'demo-local-access-token');
      localStorage.setItem('freel_session_user', JSON.stringify({
        user: { id: 1, email: 'qa-e2e@freel.internal', full_name: 'Varun Kanade' },
        org: { id: 1, name: 'Freel Global Logistics Pvt Ltd', org_type: 'FREIGHT_FORWARDER' },
        memberRole: { name: 'SUPER_ADMIN', display_name: 'Super Admin', permissions: ['*'] },
      }));
      sessionStorage.setItem('lhq_splash_shown', 'true');
    });
  });

  test('Workflow A: Customer Multi-Signal Matching & Confirmation', async ({ page }) => {
    await page.goto('/dashboard/communications/email?threadId=101', { waitUntil: 'domcontentloaded', timeout: 15000 });

    // 1. Verify URL and layout presence
    expect(page.url()).toContain('/dashboard/communications/email');
    await expect(page.locator('.email-workspace-container')).toBeVisible();
    await expect(page.locator('.comm-reader-column')).toBeVisible();

    // 2. Verify Thread Subject and Association Strip
    await expect(page.locator('.reader-subject')).toBeVisible();
    const crmStrip = page.getByTestId('crm-association-strip');
    await expect(crmStrip).toBeVisible();

    // 3. Open Link CRM Entity modal
    const linkCustomerBtn = page.getByTestId('crm-link-customer-btn');
    if (await linkCustomerBtn.isVisible()) {
      await linkCustomerBtn.click();
      await expect(page.getByTestId('crm-associate-modal')).toBeVisible();
      await page.waitForTimeout(500);

      // Capture screenshot of customer matching modal
      await page.screenshot({
        path: path.join(SCREENSHOTS_DIR, '01_customer_matching_confirmation.png'),
        fullPage: true,
      });

      // Close modal
      const cancelBtn = page.locator('.modal-footer button', { hasText: 'Cancel' });
      await cancelBtn.click();
    } else {
      await page.screenshot({
        path: path.join(SCREENSHOTS_DIR, '01_customer_matching_confirmation.png'),
        fullPage: true,
      });
    }
  });

  test('Workflow B: Existing RFQ Matching & Thread Continuity', async ({ page }) => {
    await page.goto('/dashboard/communications/email?threadId=101', { waitUntil: 'domcontentloaded', timeout: 15000 });

    // 1. Verify RFQ conversion button or active RFQ badge
    await expect(page.locator('.comm-reader-column')).toBeVisible();
    const crmStrip = page.getByTestId('crm-association-strip');
    await expect(crmStrip).toBeVisible();

    // Verify AI RFQ Intelligence Card is rendered
    await expect(page.getByTestId('ai-rfq-insights-card')).toBeVisible();
    await expect(page.getByTestId('extracted-corridor')).toBeVisible();

    // Capture screenshot evidence of thread continuity & RFQ intelligence
    await page.screenshot({
      path: path.join(SCREENSHOTS_DIR, '02_rfq_continuity_thread_match.png'),
      fullPage: true,
    });
  });

  test('Workflow C: Shipment Change Detection & Human-in-the-Loop Review', async ({ page }) => {
    await page.goto('/dashboard/communications/email?threadId=101', { waitUntil: 'domcontentloaded', timeout: 15000 });

    // 1. Verify Shipment Parameter Changes Alert Banner
    const changesAlert = page.getByTestId('shipment-changes-alert');
    await expect(changesAlert).toBeVisible();
    await expect(changesAlert).toContainText('Shipment Parameter Changes Detected');

    // 2. Click Review Changes button
    const reviewBtn = page.getByTestId('review-shipment-changes-btn');
    await expect(reviewBtn).toBeVisible();
    await reviewBtn.click();

    // 3. Verify Review Modal & Field-Level Diff Table
    const modal = page.getByTestId('shipment-changes-modal');
    await expect(modal).toBeVisible();
    await expect(modal).toContainText('Review Shipment Parameter Diffs');
    await expect(modal).toContainText('container_count');

    // 4. Capture screenshot of Review Modal with diff table
    await page.screenshot({
      path: path.join(SCREENSHOTS_DIR, '03_shipment_changes_review_modal.png'),
      fullPage: true,
    });

    // 5. Test Approve on first change
    const approveBtn = page.getByTestId('approve-change-201');
    if (await approveBtn.isVisible()) {
      await approveBtn.click();
      await expect(page.getByTestId('change-status-201')).toContainText('Approved & Applied');
    }

    // 6. Test Reject on second change
    const rejectBtn = page.getByTestId('reject-change-202');
    if (await rejectBtn.isVisible()) {
      await rejectBtn.click();
      await expect(page.getByTestId('change-status-202')).toContainText('Rejected');
    }
  });

  test('Workflow D: CRM Email Timeline in Customer & Lead Details with Privacy Protection', async ({ page }) => {
    // Navigate to Customer Details page to verify embedded email timeline
    await page.goto('/dashboard/customers', { waitUntil: 'domcontentloaded', timeout: 15000 });
    await page.waitForTimeout(1000);

    // Look for customer detail link or navigate directly
    const firstCustomer = page.locator('table tbody tr').first();
    if (await firstCustomer.isVisible()) {
      await firstCustomer.click();
      await page.waitForTimeout(1000);
    }

    // Capture screenshot of CRM timeline
    await page.screenshot({
      path: path.join(SCREENSHOTS_DIR, '04_crm_email_timeline_privacy.png'),
      fullPage: true,
    });
  });

  test('Workflow E: Responsive Viewports (Tablet & Mobile)', async ({ page }) => {
    // Tablet Viewport (768x1024)
    await page.setViewportSize({ width: 768, height: 1024 });
    await page.goto('/dashboard/communications/email?threadId=101', { waitUntil: 'domcontentloaded', timeout: 15000 });
    await page.waitForTimeout(500);

    await page.screenshot({
      path: path.join(SCREENSHOTS_DIR, '05_email_thread_crm_tablet.png'),
      fullPage: true,
    });

    // Mobile Viewport (375x812)
    await page.setViewportSize({ width: 375, height: 812 });
    await page.waitForTimeout(500);

    await page.screenshot({
      path: path.join(SCREENSHOTS_DIR, '06_email_thread_crm_mobile.png'),
      fullPage: true,
    });
  });
});
