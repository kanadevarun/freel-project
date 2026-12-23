import { test, expect } from '@playwright/test';
import { captureScreenshot, loginAsSuperAdmin } from '../fixtures/testHelper.js';
import { setupJitMockRoutes } from './jitFixtures.js';

test.describe('MSC DCSA JIT - 4. Event Details Drawer & MSC Telemetry', () => {

  test.beforeEach(async ({ page }) => {
    await setupJitMockRoutes(page);
    await loginAsSuperAdmin(page);
    await page.goto('/dashboard/jit-events');
    await page.waitForLoadState('domcontentloaded');

    // Perform search to populate results
    await page.getByTestId('btn-search-events').click();
    await expect(page.getByTestId('jit-events-table')).toBeVisible();
  });

  test('Clicking Details opens slide-out drawer with complete 5-section telemetry', async ({ page }) => {
    // Click Details button on Row 1 (evt-jit-001)
    await page.getByTestId('btn-view-details-evt-jit-001').click();

    // Verify Drawer is visible
    const drawer = page.getByTestId('jit-detail-drawer');
    await expect(drawer).toBeVisible();

    // ── Section 1: Event Information ──
    await expect(drawer).toContainText('1. Milestone Event Information');
    await expect(drawer).toContainText('evt-jit-001');
    await expect(drawer).toContainText('ACT');
    await expect(drawer).toContainText('ARRI • Arrival');
    await expect(drawer).toContainText('Antwerp Euroterminal N.V.');
    await expect(drawer).toContainText('TERMINAL_OPERATOR');
    await expect(drawer).toContainText('+01:00'); // Preserved timezone
    await expect(drawer).toContainText('All fast alongside Quay 913 on schedule');

    // ── Section 2: Vessel Telemetry ──
    await expect(drawer).toContainText('2. Vessel Telemetry');
    await expect(drawer).toContainText('MSC ISABELLA');
    await expect(drawer).toContainText('9839272');
    await expect(drawer).toContainText('3FDA2');
    await expect(drawer).toContainText('PA');
    await expect(drawer).toContainText('14.8 MTR');
    await expect(drawer).toContainText('Lat: 51.2721° • Lon: 4.3218°');

    // ── Section 3: Transport Call Information ──
    await expect(drawer).toContainText('3. Transport Call Information');
    await expect(drawer).toContainText('tc-jit-991');
    await expect(drawer).toContainText('TCR-ANR-2026-11');
    await expect(drawer).toContainText('PVR-ANR-0081');
    await expect(drawer).toContainText('LION');
    await expect(drawer).toContainText('2411W');
    await expect(drawer).toContainText('2411E');

    // ── Section 4: Port and Marine Terminal ──
    await expect(drawer).toContainText('4. Port and Marine Terminal');
    await expect(drawer).toContainText('BEANR');
    await expect(drawer).toContainText('Antwerp PSA Noordzee Terminal');
    await expect(drawer).toContainText('PSA913');
    await expect(drawer).toContainText('Quay 913');

    // ── Section 5: MSC Proprietary Extensions ──
    const mscSection = drawer.getByTestId('msc-extensions-box');
    await expect(mscSection).toBeVisible();
    await expect(mscSection).toContainText('5. MSC-Specific Proprietary Extensions');
    await expect(mscSection).toContainText('881203'); // UC ID
    await expect(mscSection).toContainText('CONFIRMED');
    await expect(mscSection).toContainText('Verified Port Call');
    await expect(mscSection).toContainText('NLRTM'); // Previous port
    await expect(mscSection).toContainText('FRLEH'); // Next port
    await expect(mscSection).toContainText('1420'); // Discharge moves
    await expect(mscSection).toContainText('1850'); // Load moves
    await expect(mscSection).toContainText('+01:00'); // Pilot timezone

    await captureScreenshot(page, '40_jit_event_detail_drawer');
  });

  test('Drawer can be dismissed via Close button, Escape key, and Overlay backdrop click', async ({ page }) => {
    // 1. Open and close via button
    await page.getByTestId('btn-view-details-evt-jit-001').click();
    await expect(page.getByTestId('jit-detail-drawer')).toBeVisible();

    await page.getByTestId('btn-close-jit-drawer').click();
    await expect(page.getByTestId('jit-detail-drawer')).not.toBeVisible();

    // 2. Open and close via Escape key
    await page.getByTestId('btn-view-details-evt-jit-001').click();
    await expect(page.getByTestId('jit-detail-drawer')).toBeVisible();

    await page.keyboard.press('Escape');
    await expect(page.getByTestId('jit-detail-drawer')).not.toBeVisible();

    // 3. Open and close via backdrop click (click top-left corner of overlay)
    await page.getByTestId('btn-view-details-evt-jit-001').click();
    await expect(page.getByTestId('jit-detail-drawer')).toBeVisible();

    await page.getByTestId('jit-detail-drawer').click({ position: { x: 20, y: 20 } });
    await expect(page.getByTestId('jit-detail-drawer')).not.toBeVisible();
  });
});

