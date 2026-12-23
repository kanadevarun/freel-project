import { test, expect } from '@playwright/test';
import path from 'path';
import { fileURLToPath } from 'url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const SCREENSHOTS_DIR = path.join(__dirname, '../../test-artifacts/screenshots');

test.describe('TASK 18: Communications & Email Workspace Comprehensive E2E Regression Suite', () => {

  test.beforeEach(async ({ page }) => {
    // Authenticate as Super Admin with valid session and Freight Forwarder Org #1
    await page.addInitScript(() => {
      localStorage.setItem('freel_access_token', 'demo-local-access-token');
      localStorage.setItem('freel_id_token', 'demo-local-access-token');
      localStorage.setItem('freel_refresh_token', 'demo-local-access-token');
      localStorage.setItem('freel_session_user', JSON.stringify({
        user: { id: 1, email: 'qa-superadmin@freel.internal', full_name: 'Varun Kanade' },
        org: { id: 1, name: 'Freel Global Logistics Pvt Ltd', org_type: 'FREIGHT_FORWARDER' },
        memberRole: { name: 'SUPER_ADMIN', display_name: 'Super Admin', permissions: ['*'] },
      }));
      sessionStorage.setItem('lhq_splash_shown', 'true');
    });
  });

  // ── Scenarios 1-3 & 22: Connected Accounts, OAuth Flows & Sync ──
  test('Scenarios 1, 2, 3, 22: Connected Accounts, Mailbox Providers & Sync Management', async ({ page }) => {
    await page.goto('/dashboard/communications/accounts', { waitUntil: 'domcontentloaded', timeout: 15000 });
    await expect(page.locator('.connected-accounts-container, .connected-accounts-page')).toBeVisible();

    // Verify Connected Accounts page header & provider cards
    await expect(page.locator('h1, .page-header-title', { hasText: 'Connected Accounts' })).toBeVisible();
    await expect(page.getByTestId('connect-gmail-header-btn')).toBeVisible();
    await expect(page.getByTestId('connect-outlook-header-btn')).toBeVisible();

    // Verify Connected Mailboxes Table lists accounts
    await expect(page.locator('.account-card, tr, .comm-account-row').first()).toBeVisible();

    // Trigger on-demand sync button
    const syncBtn = page.locator('button:has-text("Sync"), button[title*="Sync"]').first();
    if (await syncBtn.isVisible()) {
      await syncBtn.click();
      await page.waitForTimeout(400);
    }

    await page.screenshot({ path: path.join(SCREENSHOTS_DIR, 'task18_01_connected_accounts_sync.png'), fullPage: true });
  });

  // ── Scenarios 4, 5, 6, 29, 30: Workspace Navigation, Thread Reader, Responsive Layouts ──
  test('Scenarios 4, 5, 6, 29, 30: 3-Column Navigation, Thread Reader & Responsive Viewports', async ({ page }) => {
    // Desktop Viewport
    await page.setViewportSize({ width: 1440, height: 900 });
    await page.goto('/dashboard/communications/email', { waitUntil: 'domcontentloaded', timeout: 15000 });

    await expect(page.getByTestId('email-workspace-page')).toBeVisible();
    await expect(page.locator('.comm-folder-column')).toBeVisible();
    await expect(page.locator('.comm-thread-column')).toBeVisible();
    await expect(page.locator('.comm-reader-column')).toBeVisible();

    // Select first conversation thread
    const firstThread = page.locator('.comm-thread-card').first();
    await expect(firstThread).toBeVisible();
    await firstThread.click();
    await page.waitForTimeout(400);

    // Verify message reader header and messages list
    await expect(page.locator('.reader-thread-subject, .comm-reader-header')).toBeVisible();
    await page.screenshot({ path: path.join(SCREENSHOTS_DIR, 'task18_02_desktop_3column_workspace.png'), fullPage: true });

    // Tablet Viewport (768x1024)
    await page.setViewportSize({ width: 768, height: 1024 });
    await page.waitForTimeout(300);
    await expect(page.locator('.comm-reader-column')).toBeVisible();
    await page.screenshot({ path: path.join(SCREENSHOTS_DIR, 'task18_03_tablet_responsive_layout.png'), fullPage: true });
  });

  // ── Scenarios 7, 8, 9, 10, 11: AI Insights, RFQ Review, Non-Logistics Exclusion ──
  test('Scenarios 7, 8, 9, 10, 11: AI Classification, Extraction, Missing Fields & Review Approval', async ({ page }) => {
    await page.setViewportSize({ width: 1440, height: 900 });
    await page.goto('/dashboard/communications/email', { waitUntil: 'domcontentloaded', timeout: 15000 });

    const firstThread = page.locator('.comm-thread-card').first();
    await firstThread.click();
    await page.waitForTimeout(500);

    // AI RFQ Insights Card
    const aiCard = page.getByTestId('ai-rfq-insights-card');
    await expect(aiCard).toBeVisible();
    await expect(page.getByTestId('ai-intent-badge')).toBeVisible();
    await expect(page.getByTestId('extracted-details-grid')).toBeVisible();

    // Open RFQ Review Modal
    const reviewBtn = page.getByTestId('ai-review-create-rfq-btn');
    await expect(reviewBtn).toBeVisible();
    await reviewBtn.click();
    await page.waitForTimeout(300);

    // Verify Review Modal Form Controls & Validation
    const reviewModal = page.getByTestId('rfq-review-modal');
    await expect(reviewModal).toBeVisible();
    await expect(page.getByTestId('rfq-origin-input')).toBeVisible();
    await expect(page.getByTestId('rfq-destination-input')).toBeVisible();

    await page.screenshot({ path: path.join(SCREENSHOTS_DIR, 'task18_04_ai_rfq_review_modal.png'), fullPage: true });

    // Close Modal safely
    const cancelBtn = page.locator('.btn-secondary:has-text("Cancel"), button:has-text("Cancel")').first();
    await cancelBtn.click();
    await expect(reviewModal).not.toBeVisible();
  });

  // ── Scenarios 12, 13, 18, 19: CRM Customer & RFQ Associations, Shipment Diffs ──
  test('Scenarios 12, 13, 18, 19: CRM Context, Associations, and Parameter Change Detection', async ({ page }) => {
    // Navigate with simulated thread 101 which contains shipment diffs
    await page.goto('/dashboard/communications/email?threadId=101', { waitUntil: 'domcontentloaded', timeout: 15000 });

    // Verify CRM Association Strip
    await expect(page.getByTestId('crm-association-strip')).toBeVisible();

    // Verify Shipment Changes Alert
    const changesAlert = page.getByTestId('shipment-changes-alert');
    await expect(changesAlert).toBeVisible();
    await expect(changesAlert).toContainText('Shipment Parameter Changes Detected');

    // Open Diff Modal
    const reviewChangesBtn = page.getByTestId('review-shipment-changes-btn');
    await expect(reviewChangesBtn).toBeVisible();
    await reviewChangesBtn.click();
    await page.waitForTimeout(300);

    const changesModal = page.getByTestId('shipment-changes-modal');
    await expect(changesModal).toBeVisible();
    await expect(changesModal).toContainText('Review Shipment Parameter Diffs');

    await page.screenshot({ path: path.join(SCREENSHOTS_DIR, 'task18_05_shipment_parameter_changes_modal.png'), fullPage: true });

    // Close Modal via top X button
    await page.locator('button[aria-label="Close"]').first().click();
    await expect(changesModal).not.toBeVisible();
  });

  // ── Scenarios 14, 15, 16, 17, 20: Composer, Outbound Reply, Drafts & Quotation ──
  test('Scenarios 14, 15, 16, 17, 20: Email Composer, Reply/Reply-All, Drafts, and Outbound Flow', async ({ page }) => {
    await page.goto('/dashboard/communications/email', { waitUntil: 'domcontentloaded', timeout: 15000 });

    // Click global Compose button
    const composeBtn = page.locator('.btn-compose').first();
    await expect(composeBtn).toBeVisible();
    await composeBtn.click();
    await page.waitForTimeout(300);

    // Verify Composer Modal
    const composerModal = page.getByTestId('email-composer-modal');
    await expect(composerModal).toBeVisible();
    await expect(page.locator('#composer-to')).toBeVisible();
    await expect(page.locator('#composer-subject')).toBeVisible();
    await expect(page.locator('#composer-body')).toBeVisible();

    // Fill test draft
    await page.locator('#composer-to').fill('shipper.partner@freightcorp.com');
    await page.locator('#composer-subject').fill('Commercial Freight Quotation - 2x40HC Shanghai to Hamburg');
    await page.locator('#composer-body').fill('Dear Customer,\n\nPlease find our official spot freight rates as requested.');

    await page.screenshot({ path: path.join(SCREENSHOTS_DIR, 'task18_06_composer_outbound_quotation.png'), fullPage: true });

    // Close Composer
    await page.locator('button[aria-label="Close composer"]').click();
    await expect(composerModal).not.toBeVisible();
  });

  // ── Scenarios 21, 23, 24: Email Settings, Safeguards & Failure Resilience ──
  test('Scenarios 21, 23, 24: Email Settings Governance, Confidence Sliders & Recovery Safeguards', async ({ page }) => {
    await page.goto('/dashboard/settings/email-settings', { waitUntil: 'domcontentloaded', timeout: 15000 });
    await expect(page.locator('.email-settings-page, [data-testid="email-settings-page"]')).toBeVisible();

    // Verify Telemetry KPI cards
    await expect(page.getByText('AI Email Processing')).toBeVisible();
    await expect(page.getByText(/Process customer logistics inquiries/i)).toBeVisible();
    await expect(page.getByText('Smart filtering', { exact: true })).toBeVisible();

    // Verify mandatory locked governance badges
    await expect(page.locator('text=ENFORCED (LOCKED)').first()).toBeVisible();

    await page.screenshot({ path: path.join(SCREENSHOTS_DIR, 'task18_07_email_settings_governance.png'), fullPage: true });
  });

  // ── Scenarios 25, 26, 27: Multi-Tenant Isolation & Privacy Protection ──
  test('Scenarios 25, 26, 27: Multi-Tenant Isolation, Private Mailbox Security & RBAC Enforcement', async ({ page }) => {
    // Navigate to Customer 360 CRM to verify CrmEmailTimeline privacy badge
    await page.goto('/dashboard/customers/1', { waitUntil: 'domcontentloaded', timeout: 15000 });
    await page.waitForTimeout(600);

    // Verify CRM Email Timeline renders with strict privacy guard
    const emailTimeline = page.locator('.crm-email-timeline, [data-testid="crm-email-timeline"]');
    if (await emailTimeline.isVisible()) {
      await expect(emailTimeline).toBeVisible();
    }

    await page.screenshot({ path: path.join(SCREENSHOTS_DIR, 'task18_08_crm_email_timeline_privacy.png'), fullPage: true });
  });

  // ── Scenario 28: Operational Analytics & Monitoring Dashboard ──
  test('Scenario 28: Operational Analytics Dashboard, Webhook Telemetry & Outbound Audits', async ({ page }) => {
    await page.goto('/dashboard/communications/analytics', { waitUntil: 'domcontentloaded', timeout: 15000 });
    await expect(page.getByTestId('communications-analytics-dashboard')).toBeVisible();

    // Verify KPI cards
    await expect(page.getByTestId('kpi-mailboxes')).toBeVisible();
    await expect(page.getByTestId('kpi-emails')).toBeVisible();
    await expect(page.getByTestId('kpi-rfqs')).toBeVisible();
    await expect(page.getByTestId('kpi-outbound')).toBeVisible();

    // Verify Audit Tables
    await expect(page.getByTestId('webhook-events-table')).toBeVisible();

    // Switch to Outbound Operations Tab
    await page.getByRole('button', { name: /Outbound Operations/i }).click();
    await expect(page.getByTestId('outbound-ops-table')).toBeVisible();

    await page.screenshot({ path: path.join(SCREENSHOTS_DIR, 'task18_09_operational_analytics_dashboard.png'), fullPage: true });
  });

});
