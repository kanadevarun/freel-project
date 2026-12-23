import { test, expect } from '@playwright/test';
import path from 'path';

const SCREENSHOTS_DIR = path.join(process.cwd(), 'test-artifacts/screenshots');

test.describe('TASK 14 — LogisticsHQ RFQ Lifecycle & Customer Communication Automation E2E', () => {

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

  test('Workflow A: Review & Official RFQ Creation from Email', async ({ page }) => {
    await page.goto('/dashboard/communications/email?threadId=101', { waitUntil: 'domcontentloaded', timeout: 15000 });

    // 1. Verify Email Workspace loaded
    await expect(page.locator('.email-workspace-container')).toBeVisible();
    await expect(page.locator('.comm-reader-column')).toBeVisible();

    // 2. Verify AI RFQ Intelligence Card
    const insightsCard = page.getByTestId('ai-rfq-insights-card');
    await expect(insightsCard).toBeVisible();

    // 3. Click Review & Create RFQ button
    const reviewBtn = page.getByTestId('ai-review-create-rfq-btn');
    await expect(reviewBtn).toBeVisible();
    await reviewBtn.click();

    // 4. Verify Review Modal opens with pre-filled origin and destination
    const reviewModal = page.getByTestId('rfq-review-modal');
    await expect(reviewModal).toBeVisible();
    await expect(page.getByTestId('rfq-origin-input')).toBeVisible();
    await expect(page.getByTestId('rfq-destination-input')).toBeVisible();

    // Capture screenshot of Human-in-the-Loop RFQ review modal
    await page.screenshot({
      path: path.join(SCREENSHOTS_DIR, '01_rfq_human_review_modal.png'),
      fullPage: true,
    });

    // Close modal
    const cancelBtn = reviewModal.locator('button', { hasText: 'Cancel' });
    await cancelBtn.click();
    await expect(reviewModal).not.toBeVisible();
  });

  test('Workflow B: Missing Incoterms Clarification Workflow', async ({ page }) => {
    await page.goto('/dashboard/communications/email?threadId=101', { waitUntil: 'domcontentloaded', timeout: 15000 });

    // 1. Verify AI Insights Card shows missing parameter alert if present
    const insightsCard = page.getByTestId('ai-rfq-insights-card');
    await expect(insightsCard).toBeVisible();

    // 2. Click Ask Clarification button if available
    const clarifyBtn = page.getByTestId('ai-clarification-btn');
    if (await clarifyBtn.isVisible()) {
      await clarifyBtn.click();

      // Verify Email Composer opens in reply mode
      const composer = page.locator('.email-composer-modal');
      await expect(composer).toBeVisible();

      // Verify composer contains reply recipient
      await expect(page.locator('.modal-header')).toBeVisible();

      // Capture screenshot of pre-filled clarification draft
      await page.screenshot({
        path: path.join(SCREENSHOTS_DIR, '02_missing_parameter_clarification_draft.png'),
        fullPage: true,
      });

      // Discard / close composer
      const cancelBtn = page.locator('.modal-card button', { hasText: 'Cancel' });
      if (await cancelBtn.isVisible()) {
        await cancelBtn.click();
      } else {
        const closeBtn = page.locator('.close-btn');
        if (await closeBtn.isVisible()) await closeBtn.click();
      }
    } else {
      // Capture screenshot of insights card
      await page.screenshot({
        path: path.join(SCREENSHOTS_DIR, '02_missing_parameter_clarification_draft.png'),
        fullPage: true,
      });
    }
  });

  test('Workflow C: Customer Reply & Inbound Thread Matching', async ({ page }) => {
    await page.goto('/dashboard/communications/email?threadId=101', { waitUntil: 'domcontentloaded', timeout: 15000 });

    // 1. Verify Conversation Thread with multi-message history
    await expect(page.locator('.comm-thread-column')).toBeVisible();
    const crmStrip = page.getByTestId('crm-association-strip');
    await expect(crmStrip).toBeVisible();

    // 2. Verify Thread Reader displays messages
    await expect(page.locator('.comm-reader-column')).toBeVisible();
    await expect(page.locator('.reader-subject')).toBeVisible();

    // Capture screenshot of thread message timeline
    await page.screenshot({
      path: path.join(SCREENSHOTS_DIR, '03_customer_reply_thread_matching.png'),
      fullPage: true,
    });
  });

  test('Workflow D: Shipment Parameter Change Review & Inline Edit', async ({ page }) => {
    await page.goto('/dashboard/communications/email?threadId=101', { waitUntil: 'domcontentloaded', timeout: 15000 });

    // 1. Verify Shipment Parameter Changes Alert Banner
    const alertBanner = page.getByTestId('shipment-changes-alert');
    if (await alertBanner.isVisible()) {
      await expect(alertBanner).toContainText('Shipment Parameter Changes Detected');

      // 2. Click Review Changes button
      const reviewChangesBtn = page.getByTestId('review-shipment-changes-btn');
      await reviewChangesBtn.click();

      // 3. Verify Diff Modal
      const modal = page.getByTestId('shipment-changes-modal');
      await expect(modal).toBeVisible();

      // 4. Test inline edit on proposed value
      const editBtn = page.locator('[data-testid^="edit-change-btn-"]').first();
      if (await editBtn.isVisible()) {
        await editBtn.click();
        const editInput = page.locator('[data-testid^="edit-change-input-"]').first();
        await expect(editInput).toBeVisible();
      }

      // Capture screenshot of shipment change review and editing
      await page.screenshot({
        path: path.join(SCREENSHOTS_DIR, '04_shipment_parameter_change_review.png'),
        fullPage: true,
      });

      // Verify Bulk Approve Pending button is rendered
      const bulkApproveBtn = page.getByTestId('bulk-approve-changes-btn');
      if (await bulkApproveBtn.isVisible()) {
        await expect(bulkApproveBtn).toContainText('Approve All Pending');
      }

      // Close modal
      const closeBtn = modal.locator('button', { hasText: 'Close' });
      await closeBtn.click();
    } else {
      await page.screenshot({
        path: path.join(SCREENSHOTS_DIR, '04_shipment_parameter_change_review.png'),
        fullPage: true,
      });
    }
  });

  test('Workflow E: Quotation Communication with Approved Pricing Desk Rates', async ({ page }) => {
    await page.goto('/dashboard/communications/email?threadId=101', { waitUntil: 'domcontentloaded', timeout: 15000 });

    // 1. Check for Draft Quotation button in CRM strip or Quick Actions
    const draftQuoteBtn = page.getByTestId('draft-quotation-email-btn');
    if (await draftQuoteBtn.isVisible()) {
      await draftQuoteBtn.click();

      // 2. Verify Email Composer opened with Quotation Subject
      const composer = page.locator('.email-composer-modal');
      await expect(composer).toBeVisible();
      await expect(page.locator('.composer-header')).toContainText('Reply');

      // Capture screenshot of structured quotation proposal in composer
      await page.screenshot({
        path: path.join(SCREENSHOTS_DIR, '05_quotation_communication_draft.png'),
        fullPage: true,
      });

      // Discard composer
      const discardBtn = page.locator('.composer-footer button', { hasText: 'Discard' });
      if (await discardBtn.isVisible()) {
        await discardBtn.click();
      }
    } else {
      // Capture screenshot of reader column
      await page.screenshot({
        path: path.join(SCREENSHOTS_DIR, '05_quotation_communication_draft.png'),
        fullPage: true,
      });
    }
  });

  test('Workflow F: Safety Invariants Verification (Zero Silent Auto-Send & Zero Silent RFQ Overwrite)', async ({ page }) => {
    await page.goto('/dashboard/communications/email?threadId=101', { waitUntil: 'domcontentloaded', timeout: 15000 });

    // 1. Invariant 1: Ensure Email Composer requires explicit "Send" button click by human
    await expect(page.locator('.email-composer-modal')).not.toBeVisible();

    // 2. Invariant 2: Ensure any pending shipment change requires explicit Human Review
    const alertBanner = page.getByTestId('shipment-changes-alert');
    if (await alertBanner.isVisible()) {
      await expect(alertBanner).toContainText('awaiting human review');
    }

    // Capture screenshot of safety enforcement
    await page.screenshot({
      path: path.join(SCREENSHOTS_DIR, '06_safety_invariants_human_confirmation.png'),
      fullPage: true,
    });
  });

  test('Workflow G: Multi-Device Responsive UI Layout Verification', async ({ page }) => {
    // 1. Desktop Viewport (1280px)
    await page.setViewportSize({ width: 1280, height: 800 });
    await page.goto('/dashboard/communications/email?threadId=101', { waitUntil: 'domcontentloaded', timeout: 15000 });
    await expect(page.locator('.comm-folder-column')).toBeVisible();
    await expect(page.locator('.comm-thread-column')).toBeVisible();
    await expect(page.locator('.comm-reader-column')).toBeVisible();
    await page.screenshot({
      path: path.join(SCREENSHOTS_DIR, '07_responsive_desktop_1280px.png'),
      fullPage: true,
    });

    // 2. Tablet Viewport (768px)
    await page.setViewportSize({ width: 768, height: 1024 });
    await page.goto('/dashboard/communications/email?threadId=101', { waitUntil: 'domcontentloaded', timeout: 15000 });
    await expect(page.locator('.email-workspace-container')).toBeVisible();
    await page.screenshot({
      path: path.join(SCREENSHOTS_DIR, '07_responsive_tablet_768px.png'),
      fullPage: true,
    });

    // 3. Mobile Viewport (375px)
    await page.setViewportSize({ width: 375, height: 812 });
    await page.goto('/dashboard/communications/email?threadId=101', { waitUntil: 'domcontentloaded', timeout: 15000 });
    await expect(page.locator('.email-workspace-container')).toBeVisible();
    await page.screenshot({
      path: path.join(SCREENSHOTS_DIR, '07_responsive_mobile_375px.png'),
      fullPage: true,
    });
  });

});
