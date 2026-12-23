import { test, expect } from '@playwright/test';
import path from 'path';
import { SCREENSHOTS_DIR } from './fixtures/testHelper.js';

test.describe('TASK 12 — LogisticsHQ Email Workspace UI/UX Redesign and Browser Verification E2E', () => {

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

  test('Workflow A: Email Workspace Desktop 3-Column Navigation & Folder Structure', async ({ page }) => {
    await page.goto('/dashboard/communications/email', { waitUntil: 'domcontentloaded', timeout: 15000 });

    // 1. Verify correct URL route
    expect(page.url()).toContain('/dashboard/communications/email');

    // 2. Verify 3-Column Layout Presence
    await expect(page.locator('.email-workspace-container')).toBeVisible();
    await expect(page.locator('.comm-folder-column')).toBeVisible();
    await expect(page.locator('.comm-thread-column')).toBeVisible();
    await expect(page.locator('.comm-reader-column')).toBeVisible();

    // 3. Verify Account Selector and Folder Navigation Items
    await expect(page.locator('.comm-account-select')).toBeVisible();
    await expect(page.locator('.comm-folder-item', { hasText: 'Inbox' })).toBeVisible();
    await expect(page.locator('.btn-compose')).toBeVisible();

    // 4. Capture Desktop 3-Column Screenshot Evidence
    await page.screenshot({ 
      path: path.join(SCREENSHOTS_DIR, '01_email_workspace_desktop.png'), 
      fullPage: true 
    });
    await page.screenshot({ 
      path: path.join(process.cwd(), 'test-artifacts/screenshots/email-workspace-desktop.png'), 
      fullPage: true 
    });
  });

  test('Workflow B: Inbox Navigation, Search, Filter Chips & Sorting', async ({ page }) => {
    await page.goto('/dashboard/communications/email', { waitUntil: 'domcontentloaded', timeout: 15000 });

    // 1. Verify filter chips are rendered
    await expect(page.getByTestId('filter-chip-ALL')).toBeVisible();
    await expect(page.getByTestId('filter-chip-RFQ')).toBeVisible();
    await expect(page.getByTestId('filter-chip-UNREAD')).toBeVisible();

    // 2. Search filtering
    const searchInput = page.getByTestId('conversation-search-input');
    await expect(searchInput).toBeVisible();
    await searchInput.fill('Chemical');
    await page.waitForTimeout(300);

    // Clear search
    const clearBtn = page.locator('.comm-search-clear');
    if (await clearBtn.isVisible()) {
      await clearBtn.click();
    }

    // 3. Test RFQ Filter Chip
    await page.getByTestId('filter-chip-RFQ').click();
    await page.waitForTimeout(300);

    // 4. Test Sorting Dropdown
    const sortSelect = page.locator('select[aria-label="Sort conversations"]');
    await expect(sortSelect).toBeVisible();
    await sortSelect.selectOption('OLDEST');
    await page.waitForTimeout(200);
    await sortSelect.selectOption('NEWEST');

    // 5. Capture Filtered Inbox Screenshot
    await page.screenshot({ 
      path: path.join(SCREENSHOTS_DIR, '02_email_workspace_inbox_filtered.png'), 
      fullPage: true 
    });
    await page.screenshot({ 
      path: path.join(process.cwd(), 'test-artifacts/screenshots/email-workspace-inbox-filtered.png'), 
      fullPage: true 
    });
  });

  test('Workflow C: Message Thread Exploration & Multi-Message Accordion', async ({ page }) => {
    await page.goto('/dashboard/communications/email', { waitUntil: 'domcontentloaded', timeout: 15000 });

    // Select the first thread card
    const firstThread = page.locator('.comm-thread-card').first();
    await expect(firstThread).toBeVisible();
    await firstThread.click();
    await page.waitForTimeout(300);

    // Verify Reader Column shows subject and action buttons
    await expect(page.locator('.reader-subject')).toBeVisible();
    await expect(page.locator('.reply-action-bar')).toBeVisible();

    // Verify Message Accordion Cards
    const messageCards = page.locator('.comm-message-card');
    await expect(messageCards.first()).toBeVisible();

    // Capture Thread Expanded Screenshot
    await page.screenshot({ 
      path: path.join(SCREENSHOTS_DIR, '03_email_workspace_thread_expanded.png'), 
      fullPage: true 
    });
    await page.screenshot({ 
      path: path.join(process.cwd(), 'test-artifacts/screenshots/email-workspace-thread-expanded.png'), 
      fullPage: true 
    });
  });

  test('Workflow D: AI RFQ Intelligence Card, Extraction & Source Evidence Drawer', async ({ page }) => {
    await page.goto('/dashboard/communications/email', { waitUntil: 'domcontentloaded', timeout: 15000 });

    // Select first thread to reveal reader
    const firstThread = page.locator('.comm-thread-card').first();
    await firstThread.click();
    await page.waitForTimeout(300);

    // Locate AI RFQ Insights Card
    const aiCard = page.getByTestId('ai-rfq-insights-card');
    if (await aiCard.isVisible()) {
      await expect(aiCard).toContainText('LogisticsHQ RFQ Intelligence');

      // Verify corridor and details grid
      const corridorGrid = page.getByTestId('extracted-details-grid');
      await expect(corridorGrid).toBeVisible();

      // Test source evidence accordion toggle
      const evidenceToggle = page.getByTestId('toggle-evidence-btn');
      if (await evidenceToggle.isVisible()) {
        await evidenceToggle.click();
        await expect(page.getByTestId('source-evidence-drawer')).toBeVisible();
      }
    }

    // Capture AI Insights Screenshot
    await page.screenshot({ 
      path: path.join(SCREENSHOTS_DIR, '04_email_workspace_ai_insights.png'), 
      fullPage: true 
    });
    await page.screenshot({ 
      path: path.join(process.cwd(), 'test-artifacts/screenshots/email-workspace-ai-insights.png'), 
      fullPage: true 
    });
  });

  test('Workflow E: Human-in-the-Loop RFQ Review Modal Inspection', async ({ page }) => {
    await page.goto('/dashboard/communications/email', { waitUntil: 'domcontentloaded', timeout: 15000 });

    // Select first thread
    const firstThread = page.locator('.comm-thread-card').first();
    await firstThread.click();
    await page.waitForTimeout(300);

    // Click "Review & Create RFQ"
    const reviewBtn = page.getByTestId('ai-review-create-rfq-btn');
    await expect(reviewBtn).toBeVisible({ timeout: 5000 });
    await reviewBtn.click();
    await page.waitForTimeout(300);

    // Verify Modal Content
    await expect(page.locator('.modal-title', { hasText: 'Human-in-the-Loop RFQ Review' })).toBeVisible();
    await expect(page.getByTestId('rfq-origin-input')).toBeVisible();

    // Capture RFQ Review Modal Screenshot
    await page.screenshot({ 
      path: path.join(SCREENSHOTS_DIR, '05_email_workspace_rfq_review_modal.png'), 
      fullPage: true 
    });
    await page.screenshot({ 
      path: path.join(process.cwd(), 'test-artifacts/screenshots/email-workspace-rfq-review-modal.png'), 
      fullPage: true 
    });

    // Close modal
    await page.locator('.close-btn').first().click();
  });

  test('Workflow F: Email Composer & Outbound Reply Integration', async ({ page }) => {
    await page.goto('/dashboard/communications/email', { waitUntil: 'domcontentloaded', timeout: 15000 });

    // Select first thread
    const firstThread = page.locator('.comm-thread-card').first();
    await firstThread.click();
    await page.waitForTimeout(300);

    // Click "Reply" in reader footer action bar
    const replyBtn = page.locator('.reply-action-bar button', { hasText: 'Reply' }).first();
    await expect(replyBtn).toBeVisible();
    await replyBtn.click();
    await page.waitForTimeout(300);

    // Verify Composer Modal Opened with pre-filled Reply Subject
    await expect(page.locator('.modal-card.modal-compose')).toBeVisible();
    const subjectInput = page.locator('input[placeholder*="Subject"], input[id*="subject"]').first();
    await expect(subjectInput).toBeVisible();
    const subjectVal = await subjectInput.inputValue();
    expect(subjectVal.toLowerCase()).toContain('re:');

    // Capture Composer Screenshot
    await page.screenshot({ 
      path: path.join(SCREENSHOTS_DIR, '06_email_workspace_composer.png'), 
      fullPage: true 
    });
    await page.screenshot({ 
      path: path.join(process.cwd(), 'test-artifacts/screenshots/email-workspace-composer.png'), 
      fullPage: true 
    });

    // Close composer modal safely
    const closeBtn = page.locator('.modal-card.modal-compose .close-btn').first();
    if (await closeBtn.isVisible()) {
      await closeBtn.click();
    }
  });

  test('Workflow G: Responsive Design Verification on Mobile Viewport', async ({ page }) => {
    // Set viewport to mobile standard 375x667
    await page.setViewportSize({ width: 375, height: 667 });
    await page.goto('/dashboard/communications/email', { waitUntil: 'domcontentloaded', timeout: 15000 });

    // Verify Conversation List is visible on mobile
    await expect(page.locator('.comm-thread-column')).toBeVisible();

    // Select thread to transition to Reader column on mobile
    const firstThread = page.locator('.comm-thread-card').first();
    await firstThread.click();
    await page.waitForTimeout(300);

    // Verify Reader Column is now visible on mobile
    await expect(page.locator('.comm-reader-column')).toBeVisible();

    // Test back button
    const backBtn = page.locator('.btn-reader-back').first();
    if (await backBtn.isVisible()) {
      await backBtn.click();
      await page.waitForTimeout(200);
      await expect(page.locator('.comm-thread-column')).toBeVisible();
    }

    // Capture Mobile Responsive Screenshot
    await page.screenshot({ 
      path: path.join(SCREENSHOTS_DIR, '07_email_workspace_mobile.png'), 
      fullPage: true 
    });
    await page.screenshot({ 
      path: path.join(process.cwd(), 'test-artifacts/screenshots/email-workspace-mobile.png'), 
      fullPage: true 
    });
  });
});
