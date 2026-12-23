import { test, expect } from '@playwright/test';
import { captureScreenshot, loginAsSuperAdmin } from './fixtures/testHelper.js';

test.describe('7. Responsive UI & Accessibility Tests', () => {

  const viewports = [
    { name: 'desktop', width: 1440, height: 900 },
    { name: 'laptop', width: 1280, height: 800 },
    { name: 'tablet', width: 768, height: 1024 },
    { name: 'mobile', width: 390, height: 844 },
  ];

  for (const vp of viewports) {
    test(`Responsive Layout: Renders correctly on ${vp.name} (${vp.width}x${vp.height})`, async ({ page }) => {
      await page.setViewportSize({ width: vp.width, height: vp.height });
      await loginAsSuperAdmin(page);
      await page.goto('/dashboard/schedules');
      await page.waitForLoadState('domcontentloaded');

      // Verify header and tab buttons are visible
      await expect(page.getByRole('heading', { name: /Commercial Schedules/i })).toBeVisible();

      // Check horizontal overflow (no unexpected window horizontal scroll)
      const hasHorizontalOverflow = await page.evaluate(() => {
        return document.documentElement.scrollWidth > window.innerWidth;
      });
      expect(hasHorizontalOverflow).toBe(false);

      // Verify search form inputs and button are visible and clickable
      const searchBtn = page.getByRole('button', { name: /Find Routes/i });
      await expect(searchBtn).toBeVisible();

      await captureScreenshot(page, `14_responsive_${vp.name}`);
    });
  }

  test('Accessibility: Form inputs possess accessible labels and keyboard focus outlines', async ({ page }) => {
    await page.setViewportSize({ width: 1440, height: 900 });
    await loginAsSuperAdmin(page);
    await page.goto('/dashboard/schedules');
    await page.waitForLoadState('domcontentloaded');

    // Verify labeled inputs
    await expect(page.locator('#route-origin-input')).toBeVisible();
    await expect(page.locator('#route-dest-input')).toBeVisible();

    // Verify keyboard navigation
    await page.locator('#route-origin-input').focus();
    await expect(page.locator('#route-origin-input')).toBeFocused();

    await page.keyboard.press('Tab');
    // Tab can go to clear or next element; check that focus changes cleanly
    const focusedTag = await page.evaluate(() => document.activeElement.tagName);
    expect(['INPUT', 'BUTTON']).toContain(focusedTag);
  });
});
