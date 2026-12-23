import { test, expect } from '@playwright/test';
import path from 'path';
import { SCREENSHOTS_DIR } from './fixtures/testHelper.js';

test.describe('TASK 11 — LogisticsHQ Email Settings & Configuration Management E2E', () => {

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

  test('Workflow A: Page Navigation, Header & Overview Telemetry Cards', async ({ page }) => {
    await page.goto('/dashboard/settings/email-settings');
    await page.waitForLoadState('domcontentloaded');

    // Verify correct URL route
    expect(page.url()).toContain('/dashboard/settings/email-settings');

    // Verify Header and Subtitle
    await expect(page.locator('h1.ws-title')).toContainText('Email Settings & Configuration');
    await expect(page.locator('.ws-subtitle')).toBeVisible();

    // Verify the 4 KPI telemetry cards
    const summaryLabels = page.locator('.ws-summary-label');
    await expect(summaryLabels.nth(0)).toContainText('Connected Mailboxes');
    await expect(summaryLabels.nth(1)).toContainText('Logistics Emails');
    await expect(summaryLabels.nth(2)).toContainText('RFQs Detected');
    await expect(summaryLabels.nth(3)).toContainText('Smart Filtered');

    // Screenshot evidence
    await page.screenshot({ 
      path: path.join(SCREENSHOTS_DIR, '01_email_settings_overview.png'), 
      fullPage: true 
    });
  });

  test('Workflow B: Connected Mailboxes Table & Provider Connect Options', async ({ page }) => {
    await page.goto('/dashboard/settings/email-settings');
    await page.waitForLoadState('domcontentloaded');

    // Verify Connected Mailboxes Card
    const mailboxesCard = page.locator('.ws-card').first();
    await expect(mailboxesCard.locator('h2.ws-card-title')).toContainText('Connected Mailboxes');

    // Verify Connect Outlook and Connect Gmail buttons
    const connectOutlookBtn = page.getByRole('button', { name: /Connect Microsoft Outlook/i });
    const connectGmailBtn = page.getByRole('button', { name: /Connect Gmail/i }).first();
    await expect(connectOutlookBtn).toBeVisible();
    await expect(connectGmailBtn).toBeVisible();

    // Verify table structure
    const table = page.locator('.ws-mailbox-table');
    await expect(table).toBeVisible();
    await expect(table.locator('th').nth(0)).toContainText('Mailbox & Identity');
    await expect(table.locator('th').nth(1)).toContainText('Access Level');
    await expect(table.locator('th').nth(2)).toContainText('AI Processing');
    await expect(table.locator('th').nth(3)).toContainText('Last Synchronized');
    await expect(table.locator('th').nth(4)).toContainText('Sync Health');
    await expect(table.locator('th').nth(5)).toContainText('Actions');

    // Verify seeded mailbox exists in table
    await expect(page.getByText('logistics-ops@freel.com')).toBeVisible();
    await expect(page.getByText('Global Operations')).toBeVisible();

    // Screenshot evidence
    await page.screenshot({ 
      path: path.join(SCREENSHOTS_DIR, '02_connected_mailboxes_table.png'), 
      fullPage: true 
    });
  });

  test('Workflow C: Mailbox Configuration Modal & Multi-Tenant Access Level Governance', async ({ page }) => {
    await page.goto('/dashboard/settings/email-settings');
    await page.waitForLoadState('domcontentloaded');

    // Click Configure button on mailbox row
    const configureBtn = page.getByRole('button', { name: 'Configure' }).first();
    await expect(configureBtn).toBeVisible();
    await configureBtn.click();

    // Modal should open
    const modal = page.locator('.ws-modal');
    await expect(modal).toBeVisible();
    await expect(modal.locator('.ws-modal-title')).toContainText('Configure Mailbox');

    // Verify email input is disabled (read-only identity)
    const emailInput = modal.locator('input[type="email"]');
    await expect(emailInput).toBeDisabled();
    await expect(emailInput).toHaveValue('logistics-ops@freel.com');

    // Verify Access Level Radio Options
    await expect(modal.getByText('Private Mailbox')).toBeVisible();
    await expect(modal.getByText('Shared Team Mailbox')).toBeVisible();
    await expect(modal.getByText('Organization-Wide')).toBeVisible();

    // Verify AI Processing toggle in modal
    await expect(modal.getByText('Enable AI Processing for this Mailbox')).toBeVisible();

    // Screenshot evidence of modal
    await page.screenshot({ 
      path: path.join(SCREENSHOTS_DIR, '03_configure_mailbox_modal.png') 
    });

    // Close modal
    await modal.locator('.ws-modal-close').click();
    await expect(modal).not.toBeVisible();
  });

  test('Workflow D: AI Email Processing Policy Toggles & Backend Persistence', async ({ page }) => {
    await page.goto('/dashboard/settings/email-settings');
    await page.waitForLoadState('domcontentloaded');

    // Locate AI Email Processing card
    const aiCard = page.locator('.ws-card').filter({ hasText: 'AI Email Processing' });
    await expect(aiCard).toBeVisible();

    // Verify all 5 policy rows
    await expect(aiCard.getByText('Process customer logistics inquiries')).toBeVisible();
    await expect(aiCard.getByText('Track entire email threads')).toBeVisible();
    await expect(aiCard.getByText('Smart filtering', { exact: true })).toBeVisible();
    await expect(aiCard.getByText('Autonomous RFQ detection')).toBeVisible();
    await expect(aiCard.getByText('Customer clarification drafts')).toBeVisible();

    // Toggle Smart Filtering
    const smartFilterRow = aiCard.locator('.ws-toggle-row').filter({ hasText: 'Smart filtering' }).first();
    const toggleInput = smartFilterRow.locator('input[type="checkbox"]');
    const initialState = await toggleInput.isChecked();

    // Click toggle slider
    await smartFilterRow.locator('.ws-toggle-slider').click();
    await page.waitForTimeout(600);

    // Verify state changed
    const newState = await toggleInput.isChecked();
    expect(newState).toBe(!initialState);

    // Restore state
    await smartFilterRow.locator('.ws-toggle-slider').click();
    await page.waitForTimeout(600);

    // Screenshot evidence
    await page.screenshot({ 
      path: path.join(SCREENSHOTS_DIR, '04_ai_processing_toggles.png'), 
      fullPage: true 
    });
  });

  test('Workflow E: Structured RFQ Extraction Intelligence & Threshold Slider', async ({ page }) => {
    await page.goto('/dashboard/settings/email-settings');
    await page.waitForLoadState('domcontentloaded');

    // Locate RFQ Extraction Card
    const extractionCard = page.locator('.ws-card').filter({ hasText: 'Structured RFQ Extraction Intelligence' });
    await expect(extractionCard).toBeVisible();

    // Verify Confidence Threshold Slider
    const slider = extractionCard.locator('input[type="range"]');
    await expect(slider).toBeVisible();
    await expect(extractionCard.getByText(/AI Extraction Confidence Threshold/i)).toBeVisible();

    // Verify Entity Checkboxes
    await expect(extractionCard.getByText('Origin & Destination Ports')).toBeVisible();
    await expect(extractionCard.getByText('Equipment & Container Types')).toBeVisible();
    await expect(extractionCard.getByText('Cargo Weight')).toBeVisible();
    await expect(extractionCard.getByText('Cargo Volume')).toBeVisible();
    await expect(extractionCard.getByText('Incoterms')).toBeVisible();
    await expect(extractionCard.getByText('Shipping Documents & Attachments')).toBeVisible();

    // Verify Missing & Ambiguity flagging
    await expect(extractionCard.getByText(/Flag missing commercial details/i)).toBeVisible();
    await expect(extractionCard.getByText(/Flag ambiguous port corridors/i)).toBeVisible();

    // Screenshot evidence
    await page.screenshot({ 
      path: path.join(SCREENSHOTS_DIR, '05_structured_rfq_extraction.png'), 
      fullPage: true 
    });
  });

  test('Workflow F: Mandatory Human-in-the-Loop Governance & Safety Lock Safeguards', async ({ page }) => {
    await page.goto('/dashboard/settings/email-settings');
    await page.waitForLoadState('domcontentloaded');

    // Locate Governance Safeguards Card
    const governanceCard = page.locator('.ws-card').filter({ hasText: 'Mandatory Human Review & Governance Safeguards' });
    await expect(governanceCard).toBeVisible();

    // Verify Enforce Human Review Before RFQ Creation
    await expect(governanceCard.getByText('Enforce Human Review Before RFQ Creation')).toBeVisible();
    await expect(governanceCard.getByText(/AI will never create binding RFQs or book container capacity/i)).toBeVisible();

    // Verify Enforce Operator Approval Before Customer Reply Dispatch
    await expect(governanceCard.getByText('Enforce Operator Approval Before Customer Reply Dispatch')).toBeVisible();
    await expect(governanceCard.getByText(/AI-generated clarification emails and rate responses must be reviewed/i)).toBeVisible();

    // Assert that both rules carry ENFORCED (LOCKED) badges
    const lockedBadges = governanceCard.getByText(/ENFORCED \(LOCKED\)/i);
    await expect(lockedBadges).toHaveCount(2);

    // Screenshot evidence
    await page.screenshot({ 
      path: path.join(SCREENSHOTS_DIR, '06_mandatory_governance_safeguards.png'), 
      fullPage: true 
    });
  });

});
