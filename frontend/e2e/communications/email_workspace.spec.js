import { test, expect } from '@playwright/test';
import { loginAsSuperAdmin, captureScreenshot } from '../fixtures/testHelper';

test.describe('Standalone Email & Communications Workspace E2E Verification', () => {
  test.beforeEach(async ({ page }) => {
    await loginAsSuperAdmin(page);
  });

  test('01. Inbox and 3-column workspace layout', async ({ page }) => {
    await page.goto('/dashboard/communications/email');
    await page.waitForLoadState('networkidle');

    // Verify 3 columns exist
    await expect(page.locator('.comm-folder-column')).toBeVisible();
    await expect(page.locator('.comm-thread-column')).toBeVisible();
    await expect(page.locator('.comm-reader-column')).toBeVisible();

    // Verify folders
    await expect(page.locator('.comm-folder-item', { hasText: 'Inbox' })).toBeVisible();

    // Capture Inbox screenshot
    await captureScreenshot(page, '01_inbox');
  });

  test('02. Conversation reader with messages and CRM context', async ({ page }) => {
    await page.goto('/dashboard/communications/email');
    await page.waitForLoadState('networkidle');

    // Wait for conversations and reader to load
    await expect(page.locator('.crm-association-strip')).toBeVisible();
    await expect(page.locator('.reader-subject')).toBeVisible();

    // Verify participant metadata and actions
    await expect(page.locator('.reader-actions')).toBeVisible();

    // Capture Conversation Reader screenshot
    await captureScreenshot(page, '02_conversation_reader');
  });

  test('03. Email composer modal', async ({ page }) => {
    await page.goto('/dashboard/communications/email');
    await page.waitForLoadState('networkidle');

    // Click New Message
    await page.click('.btn-compose');
    await expect(page.locator('.modal-compose')).toBeVisible();
    await expect(page.locator('#compose-modal-title')).toBeVisible();

    // Capture Compose Window screenshot
    await captureScreenshot(page, '03_compose_window');

    // Discard via footer button or header close
    await page.click('.modal-compose .close-btn');
    await expect(page.locator('.modal-compose')).not.toBeVisible();
  });

  test('04. Connected Accounts management page', async ({ page }) => {
    await page.goto('/dashboard/communications/accounts');
    await page.waitForLoadState('networkidle');

    // Verify header and connect button
    await expect(page.locator('h1', { hasText: /connected accounts/i })).toBeVisible();
    await expect(page.locator('button', { hasText: /connect outlook/i }).first()).toBeVisible();

    // Capture Connected Accounts screenshot
    await captureScreenshot(page, '04_connected_accounts');
  });

  test('05. Lead Activity Timeline with CrmEmailTimeline', async ({ page }) => {
    await page.goto('/dashboard/leads');
    await page.waitForLoadState('networkidle');

    // Open first lead if available
    const leadRow = page.locator('.leads-table tbody tr').first();
    if (await leadRow.isVisible()) {
      await leadRow.click();
      await page.waitForTimeout(500);

      // Click emails tab
      const emailsTab = page.locator('button.conversation-tab-btn', { hasText: /email/i });
      if (await emailsTab.isVisible()) {
        await emailsTab.click();
        await page.waitForTimeout(500);
      }
    }

    // Capture Lead Email Timeline screenshot
    await captureScreenshot(page, '05_lead_email_timeline');
  });

  test('06. Mobile responsive workspace view', async ({ page }) => {
    // Set mobile viewport (iPhone 13 / 14 dimension)
    await page.setViewportSize({ width: 375, height: 812 });

    await page.goto('/dashboard/communications/email');
    await page.waitForLoadState('networkidle');

    // Verify mobile workspace rendering
    await expect(page.locator('.email-workspace-container')).toBeVisible();

    // Capture Mobile Workspace screenshot
    await captureScreenshot(page, '06_mobile_workspace');
  });
});

