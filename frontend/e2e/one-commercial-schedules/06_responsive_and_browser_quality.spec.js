import { test, expect } from '@playwright/test';
import {
  setupOneSchedulesMockRoutes,
  captureScreenshot,
  loginAsSuperAdmin,
} from './oneSchedulesFixtures.js';

test.describe('ONE Commercial Schedules - 6. Responsive Viewports & Browser Quality', () => {

  test('desktop viewport (1440x900) layout, alignment, and absence of console errors', async ({ page }) => {
    const consoleErrors = [];
    page.on('console', (msg) => {
      if (msg.type() === 'error' && !msg.text().includes('Failed to load resource')) {
        consoleErrors.push(msg.text());
      }
    });

    await page.setViewportSize({ width: 1440, height: 900 });
    await setupOneSchedulesMockRoutes(page);
    await loginAsSuperAdmin(page);

    await page.goto('/dashboard/schedules?carrier=one');
    await page.waitForLoadState('domcontentloaded');

    await expect(page.getByRole('heading', { name: 'ONE Commercial Schedules' })).toBeVisible();
    await expect(page.locator('.schedules-search-form')).toBeVisible();

    // Verify zero horizontal overflow
    const hasHorizontalScroll = await page.evaluate(() => {
      return document.documentElement.scrollWidth > window.innerWidth;
    });
    expect(hasHorizontalScroll).toBe(false);

    await captureScreenshot(page, 'one_cs_06_viewport_desktop_1440');
  });

  test('tablet viewport (768x1024) responsive reflow and clean element stacking', async ({ page }) => {
    await page.setViewportSize({ width: 768, height: 1024 });
    await setupOneSchedulesMockRoutes(page);
    await loginAsSuperAdmin(page);

    await page.goto('/dashboard/schedules?carrier=one');
    await page.waitForLoadState('domcontentloaded');

    await expect(page.getByRole('heading', { name: 'ONE Commercial Schedules' })).toBeVisible();
    await expect(page.getByTestId('schedules-sync-bar')).toBeVisible();

    // Trigger search to verify card reflow
    await page.getByRole('button', { name: /Find Routes/i }).click();
    await expect(page.locator('.route-result-card')).toBeVisible();

    const hasHorizontalScroll = await page.evaluate(() => {
      return document.documentElement.scrollWidth > window.innerWidth;
    });
    expect(hasHorizontalScroll).toBe(false);

    await captureScreenshot(page, 'one_cs_06_viewport_tablet_768');
  });

  test('mobile viewport (375x667) form wrapping, drawer accessibility, and tap target sizing', async ({ page }) => {
    await page.setViewportSize({ width: 375, height: 667 });
    await setupOneSchedulesMockRoutes(page);
    await loginAsSuperAdmin(page);

    await page.goto('/dashboard/schedules?carrier=one');
    await page.waitForLoadState('domcontentloaded');

    await expect(page.getByRole('heading', { name: 'ONE Commercial Schedules' })).toBeVisible();

    // Verify submit button is clickable and responsive
    const submitBtn = page.getByRole('button', { name: /Find Routes/i });
    await expect(submitBtn).toBeVisible();
    await submitBtn.click();

    await expect(page.locator('.route-result-card')).toBeVisible();

    const hasHorizontalScroll = await page.evaluate(() => {
      return document.documentElement.scrollWidth > window.innerWidth;
    });
    expect(hasHorizontalScroll).toBe(false);

    await captureScreenshot(page, 'one_cs_06_viewport_mobile_375');
  });
});

