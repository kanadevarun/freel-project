import { test, expect } from '@playwright/test';
import { captureScreenshot, loginAsSuperAdmin } from './fixtures/testHelper.js';

test.describe('6. RFQ Prefill Workflow Browser Tests', () => {

  test('Route card handoff pre-populates RFQ builder safely without automatic submission', async ({ page }) => {
    await loginAsSuperAdmin(page);
    await page.goto('/dashboard/schedules');
    await page.waitForLoadState('domcontentloaded');

    // Search valid route
    await page.locator('#route-origin-input').fill('INNSA');
    await page.locator('#route-dest-input').fill('NLRTM');
    await page.getByRole('button', { name: /All Available Dates/i }).click();

    const responsePromise = page.waitForResponse(resp =>
      resp.url().includes('/commercial-schedules/routes') && resp.status() === 200
    );
    await page.getByRole('button', { name: /Find Routes/i }).click();
    await responsePromise;

    // Locate "Use This Route for RFQ" button
    const rfqBtn = page.getByRole('button', { name: /Use This Route for RFQ|Use Route for RFQ/i }).first();
    await expect(rfqBtn).toBeVisible();

    // Track network requests to ensure no automatic submission occurs
    let autoSubmitted = false;
    page.on('request', req => {
      if (req.method() === 'POST' && (req.url().includes('/api/v1/rfqs') || req.url().includes('/api/v1/bookings'))) {
        autoSubmitted = true;
      }
    });

    await rfqBtn.click();

    // Verify redirected to RFQ page
    await expect(page).toHaveURL(/.*dashboard\/rfqs.*/);
    expect(autoSubmitted).toBe(false);

    // Verify prefilled routing values
    const originInput = page.locator('#originPort, input[name="originPort"], input[placeholder*="Origin"]').first();
    const destInput = page.locator('#destinationPort, input[name="destinationPort"], input[placeholder*="Destination"]').first();

    await expect(originInput).toHaveValue(/INNSA/);
    await expect(destInput).toHaveValue(/NLRTM/);

    // Verify user can edit the fields freely
    await originInput.fill('INNSA-EDITED');
    await expect(originInput).toHaveValue('INNSA-EDITED');
  });
});
