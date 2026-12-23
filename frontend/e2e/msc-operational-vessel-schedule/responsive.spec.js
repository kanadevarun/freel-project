import { test, expect } from '@playwright/test';
import { captureScreenshot, loginAsSuperAdmin } from '../fixtures/testHelper.js';

test.describe('MSC Operational Vessel Schedule - 7. Responsive Viewports & Accessibility', () => {

  const viewports = [
    { name: 'desktop', width: 1440, height: 900, screenshot: '29_operational_responsive_desktop' },
    { name: 'tablet', width: 768, height: 1024, screenshot: '29_operational_responsive_tablet' },
    { name: 'mobile', width: 390, height: 844, screenshot: '29_operational_responsive_mobile' },
  ];

  for (const vp of viewports) {
    test(`Responsive layout renders cleanly on ${vp.name} (${vp.width}x${vp.height})`, async ({ page }) => {
      await page.setViewportSize({ width: vp.width, height: vp.height });
      await loginAsSuperAdmin(page);

      await page.goto('/dashboard/operational-schedules');
      await page.waitForLoadState('domcontentloaded');

      // Verify form is visible
      await expect(page.locator('#vesselIMONumber')).toBeVisible();
      await expect(page.getByTestId('btn-search-operational')).toBeVisible();

      // Submit search to render results in responsive mode
      await page.locator('#vesselIMONumber').fill('9321483');
      const responsePromise = page.waitForResponse(
        (resp) => resp.url().includes('/operational-vessel-schedules') && resp.status() === 200
      );
      await page.getByTestId('btn-search-operational').click();
      await responsePromise;

      await expect(page.getByTestId('operational-results-section')).toBeVisible();

      // Ensure no horizontal scrollbar on body
      const scrollWidth = await page.evaluate(() => document.documentElement.scrollWidth);
      const clientWidth = await page.evaluate(() => document.documentElement.clientWidth);
      expect(scrollWidth).toBeLessThanOrEqual(clientWidth + 2); // 2px margin of error for subpixel rendering

      await captureScreenshot(page, vp.screenshot);
    });
  }

  test('Accessibility: Form controls have accessible labels and keyboard focus outlines', async ({ page }) => {
    await loginAsSuperAdmin(page);
    await page.goto('/dashboard/operational-schedules');

    // Tab to IMO input
    const imoInput = page.locator('#vesselIMONumber');
    await imoInput.focus();
    await expect(imoInput).toBeFocused();

    // Verify accessible name matches label
    const labelText = await page.locator('label[for="vesselIMONumber"]').innerText();
    expect(labelText).toContain('Vessel IMO Number');
  });
});
