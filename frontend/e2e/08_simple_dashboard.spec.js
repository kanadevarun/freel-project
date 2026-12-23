import { test, expect } from '@playwright/test';

/**
 * Simple dashboard, end to end against the REAL backend.
 *
 * Needs the Go backend on :8080 (APP_ENV=development, which accepts the
 * dev-only `test-token`) and the frontend started with VITE_DEMO_MODE=false:
 *
 *   PLAYWRIGHT_BASE_URL=http://localhost:5174 npx playwright test e2e/08_simple_dashboard.spec.js
 */
const API = process.env.E2E_API_URL || 'http://localhost:8080';
const AUTH = { Authorization: 'Bearer test-token' };

const SUPER_ADMIN = {
  user: { id: 1, email: 'admin@example.test', name: 'Admin' },
  org: { id: 1, name: 'LogisticsHQ' },
  memberRole: { name: 'SUPER_ADMIN', display_name: 'Super Admin', permissions: ['*'] },
};

const SALES = {
  user: { id: 1, email: 'sales@example.test', name: 'Sam Sales' },
  org: { id: 1, name: 'LogisticsHQ' },
  memberRole: {
    name: 'SALES_EXECUTIVE',
    display_name: 'Sales Executive',
    permissions: ['LEADS:READ', 'LEADS:CREATE', 'COMPANIES:READ', 'RFQS:READ', 'RFQS:CREATE', 'SHIPMENTS:READ'],
  },
};

async function signIn(page, session) {
  await page.goto('/login');
  await page.evaluate((s) => {
    localStorage.setItem('freel_access_token', 'test-token');
    localStorage.setItem('freel_session_user', JSON.stringify(s));
  }, session);
}

/** Records every API call the page makes that fails on the server. */
function watchServerErrors(page) {
  const errors = [];
  page.on('response', (res) => {
    if (res.url().includes('/api/') && res.status() >= 500) errors.push(`${res.status()} ${res.url()}`);
  });
  return errors;
}

test.describe('Simple dashboard (real backend)', () => {
  test.beforeAll(async ({ request }) => {
    const health = await request.get(`${API}/health`).catch(() => null);
    test.skip(!health || !health.ok(), `backend not reachable at ${API}`);
  });

  test('Home shows the same numbers the backend reports', async ({ page, request }) => {
    const res = await request.get(`${API}/api/v1/dashboard/mission-control`, { headers: AUTH });
    expect(res.ok()).toBeTruthy();
    const { data } = await res.json();

    const serverErrors = watchServerErrors(page);
    await signIn(page, SUPER_ADMIN);
    await page.goto('/dashboard');

    await expect(page.getByText(/Good (morning|afternoon|evening), Admin/)).toBeVisible();
    await expect(page.getByRole('link', { name: /New enquiry/ })).toBeVisible();

    const enquiries = page.locator('.today-number', { hasText: 'Open enquiries' });
    await expect(enquiries.locator('.today-number-value')).toHaveText(String(data.stats.open_rfqs ?? 0));
    const moving = page.locator('.today-number', { hasText: 'Shipments on the move' });
    await expect(moving.locator('.today-number-value')).toHaveText(String(data.stats.active_shipments ?? 0));

    for (const s of (data.active_shipments || []).slice(0, 5)) {
      await expect(page.locator(`a[href="/dashboard/shipments/${s.id}"]`).first()).toBeVisible();
    }
    if (data.shipment_status?.with_problems > 0) {
      await expect(page.getByText(/has a problem|have a problem/)).toBeVisible();
    }
    expect(serverErrors).toEqual([]);
  });

  test('every area and tab opens without errors', async ({ page }) => {
    test.setTimeout(180000);
    const serverErrors = watchServerErrors(page);
    await signIn(page, SUPER_ADMIN);
    await page.goto('/dashboard');

    const areas = page.locator('.sidebar-area-link');
    await expect(areas).toHaveCount(8);
    const labels = await areas.allInnerTexts();

    for (let i = 0; i < labels.length; i += 1) {
      await areas.nth(i).click();
      await expect(areas.nth(i)).toHaveClass(/active/);
      const tabs = page.locator('.area-tabs a');
      const tabCount = await tabs.count();
      for (let t = 0; t < tabCount; t += 1) {
        await tabs.nth(t).click();
        await expect(tabs.nth(t)).toHaveClass(/active/);
        await expect(page.getByText(/Something went wrong|Unexpected Application Error/i)).toHaveCount(0);
      }
    }
    expect(serverErrors).toEqual([]);
  });

  test('a shipment detail page keeps the Shipments area selected', async ({ page, request }) => {
    const res = await request.get(`${API}/api/v1/shipments?limit=1`, { headers: AUTH });
    const shipment = (await res.json()).data?.shipments?.[0];
    test.skip(!shipment, 'no shipments in this database');

    await signIn(page, SUPER_ADMIN);
    await page.goto(`/dashboard/shipments/${shipment.id}`);
    await expect(page.locator('.sidebar-area-link.active')).toContainText('Shipments');
    await expect(page.getByRole('button', { name: /Go back/ }).first()).toBeVisible();
  });

  test('a sales user only sees the areas they can use', async ({ page }) => {
    await signIn(page, SALES);
    await page.goto('/dashboard');

    const labels = (await page.locator('.sidebar-area-link').allInnerTexts()).map((l) => l.split('\n')[0].trim());
    expect(labels).toEqual(expect.arrayContaining(['Home', 'Customers', 'Quotes', 'Shipments']));
    expect(labels).not.toContain('Billing');
    expect(labels).not.toContain('Settings');
    await expect(page.getByText('Waiting for payment')).toHaveCount(0);
    await expect(page.getByRole('link', { name: /New invoice/ })).toHaveCount(0);

    await page.goto('/dashboard/invoices');
    await expect(page.getByText(/Permission Required/i)).toBeVisible();
  });
});
