import { test, expect } from '@playwright/test';
import { captureScreenshot, loginAsSuperAdmin, loginAsOrg2User } from '../fixtures/testHelper.js';
import { setupJitMockRoutes } from './jitFixtures.js';

test.describe('MSC DCSA JIT - 7. RBAC & Tenant Permission Enforcement', () => {

  test('Read-only tenant user (OPERATOR) can view events but Submit form is write-locked', async ({ page }) => {
    await setupJitMockRoutes(page);
    await loginAsOrg2User(page);

    // Direct access to JIT page
    await page.goto('/dashboard/jit-events');
    await page.waitForLoadState('domcontentloaded');

    // 1. Can view and access Events Explorer
    await expect(page.getByTestId('tab-events-explorer')).toBeVisible();
    await expect(page.getByTestId('jit-events-explorer')).toBeVisible();

    // 2. Can view and access Latest Port Events
    await page.getByTestId('tab-latest-port').click();
    await expect(page.getByTestId('jit-latest-port-events')).toBeVisible();

    // 3. Can view and access Submission History
    await page.getByTestId('tab-submission-history').click();
    await expect(page.getByTestId('jit-submissions-history')).toBeVisible();

    // 4. Click Submit Timestamp tab -> MUST BE WRITE-LOCKED
    await page.getByTestId('tab-submit-timestamp').click();

    // Verify write lock banner is present
    const writeLock = page.getByTestId('jit-write-locked');
    await expect(writeLock).toBeVisible();
    await expect(writeLock).toContainText(/Write Permission Required \(SETTINGS:CREATE\)/i);
    await expect(writeLock).toContainText(/does not have authorization to transmit operational write commands/i);

    // Verify submission form elements are not present
    await expect(page.getByTestId('input-submit-imo')).not.toBeVisible();
    await expect(page.getByTestId('btn-submit-timestamp')).not.toBeVisible();

    await captureScreenshot(page, '49_jit_rbac_write_locked');
  });

  test('Super Admin user has full SETTINGS:CREATE authorization and unlocked submission form', async ({ page }) => {
    await setupJitMockRoutes(page);
    await loginAsSuperAdmin(page);

    await page.goto('/dashboard/jit-events?tab=submit');
    await page.waitForLoadState('domcontentloaded');

    // Write lock must NOT be present
    await expect(page.getByTestId('jit-write-locked')).not.toBeVisible();

    // Form inputs must be visible and interactive
    await expect(page.getByTestId('jit-submit-timestamp-form')).toBeVisible();
    await expect(page.getByTestId('input-submit-imo')).toBeVisible();
    await expect(page.getByTestId('btn-submit-timestamp')).toBeVisible();

    await captureScreenshot(page, '50_jit_rbac_write_unlocked');
  });
});

