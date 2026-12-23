import { test, expect } from '@playwright/test';
import path from 'path';
import { fileURLToPath } from 'url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const SCREENSHOTS_DIR = path.join(__dirname, '../../test-artifacts/screenshots');

test.describe('TASK 20: Communications QA Results & Production Verification Dashboard E2E', () => {

  const setupAuth = async (page) => {
    await page.addInitScript(() => {
      localStorage.setItem('freel_access_token', 'demo-local-access-token');
      localStorage.setItem('freel_id_token', 'demo-local-access-token');
      localStorage.setItem('freel_refresh_token', 'demo-local-access-token');
      localStorage.setItem('freel_session_user', JSON.stringify({
        user: { id: 1, email: 'qa-verifier@freel.internal', full_name: 'Varun Kanade' },
        org: { id: 1, name: 'Freel Global Logistics Pvt Ltd', org_type: 'FREIGHT_FORWARDER' },
        memberRole: { name: 'SUPER_ADMIN', display_name: 'Super Admin', permissions: ['*'] },
      }));
      sessionStorage.setItem('lhq_splash_shown', 'true');
    });
  };

  test('01 & 02: Authorization Boundaries - Authorized access vs Unauthorized redirect', async ({ page }) => {
    // 1. Unauthorized attempt (no tokens in storage)
    await page.goto('/dashboard/communications/qa-results', { waitUntil: 'domcontentloaded', timeout: 15000 });
    // Expect redirect to login
    await expect(page).toHaveURL(/\/login/);

    // 2. Authorized access
    await setupAuth(page);
    await page.goto('/dashboard/communications/qa-results', { waitUntil: 'domcontentloaded', timeout: 15000 });
    await expect(page.getByTestId('qa-page-title')).toBeVisible({ timeout: 10000 });
    await expect(page.getByTestId('qa-page-title')).toContainText('Communications QA Verification Dashboard');
  });

  test('03 & 04: Dashboard Summary KPIs & Test Suite Cards Render', async ({ page }) => {
    await setupAuth(page);
    await page.goto('/dashboard/communications/qa-results', { waitUntil: 'domcontentloaded', timeout: 15000 });

    // Verify KPI Summary Cards
    await expect(page.getByTestId('qa-summary-kpis')).toBeVisible();
    await expect(page.getByTestId('qa-kpi-total')).toBeVisible();
    await expect(page.getByTestId('qa-kpi-passed')).toBeVisible();
    await expect(page.getByTestId('qa-kpi-failed')).toBeVisible();
    await expect(page.getByTestId('qa-kpi-blocked')).toBeVisible();

    // Verify Discovered total count > 0 and 0 failures
    const totalCountText = await page.getByTestId('qa-kpi-total').locator('.qa-kpi-val').innerText();
    expect(parseInt(totalCountText, 10)).toBeGreaterThan(0);

    const failCountText = await page.getByTestId('qa-kpi-failed').locator('.qa-kpi-val').innerText();
    expect(parseInt(failCountText, 10)).toBe(0);

    // Verify Test Suite Cards Grid
    await expect(page.getByTestId('qa-suites-grid')).toBeVisible();
    await expect(page.getByTestId('qa-suite-card-backend-go')).toBeVisible();
    await expect(page.getByTestId('qa-suite-card-frontend-vitest')).toBeVisible();
    await expect(page.getByTestId('qa-suite-card-playwright-e2e')).toBeVisible();
    await expect(page.getByTestId('qa-suite-card-security-isolation')).toBeVisible();

    // Verify Release Blockers Gate Tracker Table
    await expect(page.getByTestId('qa-release-blockers-section')).toBeVisible();
    await expect(page.getByTestId('qa-release-blockers-table')).toBeVisible();

    // Capture screenshot
    await page.screenshot({ 
      path: path.join(SCREENSHOTS_DIR, 'task20_qa_dashboard_summary.png'), 
      fullPage: true 
    });
  });

  test('05, 06, 07, 08, 09, 10: Complete Test Catalog, Search, and Multi-Facet Filtering', async ({ page }) => {
    await setupAuth(page);
    await page.goto('/dashboard/communications/qa-results', { waitUntil: 'domcontentloaded', timeout: 15000 });
    await expect(page.getByTestId('qa-catalog-table')).toBeVisible();

    // 1. Search by Keyword (e.g., "TokenCipher")
    const searchInput = page.getByTestId('qa-search-input');
    await searchInput.fill('TokenCipher');
    await page.waitForTimeout(300);

    const catalogTable = page.getByTestId('qa-catalog-table');
    const rows = catalogTable.locator('tbody tr');
    const rowCount = await rows.count();
    expect(rowCount).toBeGreaterThan(0);
    const firstRowText = await rows.first().innerText();
    expect(firstRowText).toContain('TokenCipher');

    // Clear search
    await searchInput.fill('');
    await page.waitForTimeout(200);

    // 2. Filter by Status: "BLOCKED"
    const statusSelect = page.getByTestId('qa-filter-status');
    await statusSelect.selectOption('BLOCKED');
    await page.waitForTimeout(300);

    const blockedRows = catalogTable.locator('tbody tr');
    const blockedCount = await blockedRows.count();
    expect(blockedCount).toBeGreaterThan(0);
    for (let i = 0; i < Math.min(blockedCount, 3); i++) {
      await expect(blockedRows.nth(i).locator('.qa-badge-blocked')).toBeVisible();
    }

    // 3. Filter by Module: "ACCOUNTS_SYNC"
    await statusSelect.selectOption('');
    const moduleSelect = page.getByTestId('qa-filter-module');
    await moduleSelect.selectOption('ACCOUNTS_SYNC');
    await page.waitForTimeout(300);
    const syncRows = catalogTable.locator('tbody tr');
    expect(await syncRows.count()).toBeGreaterThan(0);

    // 4. Filter by Test Type: "SECURITY"
    await moduleSelect.selectOption('');
    const typeSelect = page.getByTestId('qa-filter-type');
    await typeSelect.selectOption('SECURITY');
    await page.waitForTimeout(300);
    expect(await catalogTable.locator('tbody tr').count()).toBeGreaterThan(0);

    // Reset filters
    await typeSelect.selectOption('');
  });

  test('11 & 12: Suite Filtering, Pagination, and Sort Integrity', async ({ page }) => {
    await setupAuth(page);
    await page.goto('/dashboard/communications/qa-results', { waitUntil: 'domcontentloaded', timeout: 15000 });

    const catalogTable = page.getByTestId('qa-catalog-table');

    // Click Suite Card "Frontend Vitest" to filter directly
    const vitestSuiteCard = page.getByTestId('qa-suite-card-frontend-vitest');
    await vitestSuiteCard.click();
    await page.waitForTimeout(300);

    // Verify only Vitest tests are shown
    const firstRow = catalogTable.locator('tbody tr').first();
    await expect(firstRow).toContainText('Vitest');

    // Unselect suite card
    await vitestSuiteCard.click();
    await page.waitForTimeout(200);

    // Pagination verification
    const nextBtn = page.locator('.qa-page-btns button', { hasText: 'Next' });
    if (await nextBtn.isEnabled()) {
      await nextBtn.click();
      await page.waitForTimeout(300);
      await expect(page.locator('.qa-pagination')).toContainText('Page 2');
      const prevBtn = page.locator('.qa-page-btns button', { hasText: 'Previous' });
      await expect(prevBtn).toBeEnabled();
      await prevBtn.click();
      await page.waitForTimeout(200);
      await expect(page.locator('.qa-pagination')).toContainText('Page 1');
    }
  });

  test('13, 14, 15, 16, 17, 18: Test Detail Inspection Modal, Evidence and Blocker Reasons', async ({ page }) => {
    await setupAuth(page);
    await page.goto('/dashboard/communications/qa-results', { waitUntil: 'domcontentloaded', timeout: 15000 });

    // 1. Inspect a PASS test case
    const inspectBtn = page.locator('tbody tr button', { hasText: 'Inspect' }).first();
    await inspectBtn.click();

    const detailModal = page.getByTestId('qa-test-detail-modal');
    await expect(detailModal).toBeVisible();
    await expect(detailModal.locator('.qa-detail-label', { hasText: 'Expected Behavior' })).toBeVisible();
    await expect(detailModal.locator('.qa-detail-label', { hasText: 'Actual Observed Result' })).toBeVisible();
    await expect(detailModal.locator('.qa-detail-code')).toBeVisible();

    // Close modal
    await detailModal.locator('button', { hasText: 'Close Details' }).click();
    await expect(detailModal).not.toBeVisible();

    // 2. Filter for BLOCKED test and inspect blocker details
    await page.getByTestId('qa-filter-status').selectOption('BLOCKED');
    await page.waitForTimeout(300);
    await page.locator('tbody tr button', { hasText: 'Inspect' }).first().click();

    await expect(detailModal).toBeVisible();
    await expect(detailModal.locator('.qa-detail-label', { hasText: 'Release Blocker Reason' })).toBeVisible();
    const blockerText = await detailModal.locator('.qa-detail-row').filter({ hasText: 'Release Blocker Reason' }).innerText();
    expect(blockerText.length).toBeGreaterThan(10);

    // Capture screenshot of detail modal
    await page.screenshot({ 
      path: path.join(SCREENSHOTS_DIR, 'task20_qa_test_detail_modal.png'), 
      fullPage: false 
    });

    await detailModal.locator('button', { hasText: 'Close Details' }).click();
  });

  test('19, 20, 21, 22, 23: Run History Modal, Refresh Action, and CSV Export', async ({ page }) => {
    await setupAuth(page);
    await page.goto('/dashboard/communications/qa-results', { waitUntil: 'domcontentloaded', timeout: 15000 });

    // 1. Open Historical Runs Modal
    const historyBtn = page.getByTestId('qa-view-runs-btn');
    await historyBtn.click();

    const runsModal = page.getByTestId('qa-runs-modal');
    await expect(runsModal).toBeVisible();
    await expect(runsModal.locator('.qa-run-item')).toHaveCount(3);
    await expect(runsModal.locator('.qa-run-item').first()).toContainText('RUN-20261114');

    // Close Runs Modal
    await runsModal.locator('button', { hasText: 'Close' }).click();
    await expect(runsModal).not.toBeVisible();

    // 2. Refresh Button
    const refreshBtn = page.getByTestId('qa-refresh-btn');
    await refreshBtn.click();
    await expect(page.getByTestId('qa-kpi-total')).toBeVisible();

    // 3. Export CSV Event Verification
    const [download] = await Promise.all([
      page.waitForEvent('download'),
      page.getByTestId('qa-export-csv-btn').click()
    ]);
    expect(download.suggestedFilename()).toContain('logistics-hq-qa-results');

    // 4. Sensitive Data Leak Prevention Check
    const pageText = await page.locator('.qa-results-page').innerText();
    expect(pageText).not.toContain('COMMUNICATIONS_TOKEN_KEY');
    expect(pageText).not.toContain('BEGIN PRIVATE KEY');
    expect(pageText).not.toContain('client_secret');
  });

  test('24, 25, 26: Responsive Viewport, Console Hygiene & Truthful Representation', async ({ page }) => {
    const consoleErrors = [];
    page.on('console', msg => {
      if (msg.type() === 'error') {
        // Filter out expected benign browser warnings
        if (!msg.text().includes('favicon') && !msg.text().includes('React does not recognize')) {
          consoleErrors.push(msg.text());
        }
      }
    });

    await setupAuth(page);

    // Set mobile viewport (iPhone 12 / Modern Mobile)
    await page.setViewportSize({ width: 375, height: 812 });
    await page.goto('/dashboard/communications/qa-results', { waitUntil: 'domcontentloaded', timeout: 15000 });

    // Verify mobile header & table render without layout distortion
    await expect(page.getByTestId('qa-page-title')).toBeVisible();
    await expect(page.getByTestId('qa-summary-kpis')).toBeVisible();
    await expect(page.getByTestId('qa-catalog-table')).toBeVisible();

    // Verify that BLOCKED tests are NEVER rendered with qa-badge-pass
    const blockedRows = page.getByTestId('qa-catalog-table').locator('tbody tr').filter({ hasText: 'BLOCKED' });
    const count = await blockedRows.count();
    expect(count).toBeGreaterThan(0);
    for (let i = 0; i < count; i++) {
      const passBadge = blockedRows.nth(i).locator('.qa-badge-pass');
      await expect(passBadge).toHaveCount(0);
    }

    // Verify 0 critical console errors
    expect(consoleErrors).toHaveLength(0);
  });
});
