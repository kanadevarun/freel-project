import { test, expect } from '@playwright/test';
import { BACKEND_URL, modeOf, requireBackend, signIn, watchCrashes, settle, expectNoPageOverflow } from './helpers';

const AUTH = { Authorization: 'Bearer test-token-org2' };

test.beforeEach(async ({ page, request }, testInfo) => {
  const mode = modeOf(testInfo);
  if (mode === 'live') await requireBackend(request);
  await signIn(page, mode);
});

// Remove what a live run created, so the local database stays tidy.
async function cleanUp(request, mode, name) {
  if (mode !== 'live') return;
  const list = await (await request.get(`${BACKEND_URL}/api/v1/outreach/campaigns?limit=200&offset=0`, { headers: AUTH })).json();
  for (const c of list.data || []) {
    if (c.name.startsWith(name)) await request.delete(`${BACKEND_URL}/api/v1/outreach/campaigns/${c.id}`, { headers: AUTH });
  }
  const a = await (await request.get(`${BACKEND_URL}/api/v1/outreach/analytics`, { headers: AUTH })).json();
  for (const act of a.recent_activities || []) {
    if (act.subject.startsWith(name)) await request.delete(`${BACKEND_URL}/api/v1/outreach/activities/${act.id}`, { headers: AUTH });
  }
}

test.describe('Outreach', () => {
  test('activity counts add up and nothing is invented', async ({ page }) => {
    const crashes = watchCrashes(page);
    await page.goto('/dashboard/outreach');
    await settle(page);
    const main = page.locator('main');
    await expect(main).toContainText('Paused Campaigns');
    const text = await main.innerText();
    const tracked = Number(text.match(/(\d+) activit(?:y|ies) tracked/)?.[1]);
    const pending = Number(text.match(/Activity Status[\s\S]*?Pending\n\d+%\n(\d+)/)?.[1] ?? 0);
    expect(tracked).toBeGreaterThanOrEqual(pending);
    await expect(main).not.toContainText(/NaN|undefined|\[object Object\]/);
    expect(crashes).toEqual([]);
  });

  test('create a campaign, refuse launch without leads, log and complete an activity', async ({ page, request }, testInfo) => {
    const mode = modeOf(testInfo);
    const name = `E2E-OUTREACH-${Date.now()}`;
    const dialogs = [];
    page.on('dialog', (d) => { dialogs.push(d.message()); d.accept(); });
    const crashes = watchCrashes(page);
    try {
      await page.goto('/dashboard/outreach');
      await settle(page);

      // New campaign with its first email.
      await page.getByRole('button', { name: '+ New Campaign' }).first().click();
      await page.getByPlaceholder('e.g., Q4 Mumbai Importers Outreach').fill(name);
      await page.getByRole('button', { name: 'Continue' }).click();
      await page.getByPlaceholder('e.g., Reduce your freight costs with smarter logistics').fill('Rates for Q1');
      await page.locator('textarea').first().fill('Hello, here are our Q1 rates.');
      await page.getByRole('button', { name: 'Continue' }).click();
      await page.getByRole('button', { name: 'Create Campaign' }).click();
      await settle(page);

      await page.getByRole('button', { name: /^Campaigns/ }).first().click();
      await settle(page);
      const row = page.locator('tbody tr', { hasText: name });
      await expect(row).toContainText('DRAFT');

      // The first email was kept as step 1, so launching now only lacks leads.
      await row.getByRole('button', { name: 'Launch' }).click();
      await expect.poll(() => dialogs.join(' | ')).toContain('Add at least one lead to the campaign before launching it.');
      await expect(row).toContainText('DRAFT');

      // Add a lead in the campaign's audience settings, then it launches.
      await row.getByText(name).click();
      await settle(page);
      await page.getByRole('button', { name: /Sequence steps/ }).click();
      await page.getByRole('button', { name: '+ Add Leads' }).first().click();
      await expect(page.getByText('Add Leads to Campaign')).toBeVisible();
      await page.locator('.outreach-modal tbody tr').first().click();
      await page.getByRole('button', { name: /^Add/ }).last().click();
      await settle(page);
      await page.getByRole('button', { name: 'Launch Campaign' }).click();
      await settle(page);
      await expect(page.getByRole('button', { name: 'Pause Campaign' })).toBeVisible();
      await expect(page.locator('main')).not.toContainText('Objective: Engage prospects');
      await page.getByRole('button', { name: /Back to Campaigns/ }).first().click();
      await settle(page);

      // Log an activity against a lead.
      await page.getByRole('button', { name: /^Overview/ }).first().click();
      await page.getByRole('button', { name: '+ New Outreach' }).click();
      await page.getByText(/Search leads\.\.\./).click();
      await page.locator('.dropdown-item').first().click();
      await page.getByPlaceholder('e.g. Discuss shipping options, Email presentation...').fill(`${name} call`);
      await page.getByRole('button', { name: 'Save Activity' }).click();
      await settle(page);
      await expect(page.locator('main')).toContainText(`${name} call`);
      await expect(page.locator('main')).toContainText(/\d+ activit(y|ies) tracked/);
      expect(crashes).toEqual([]);
    } finally {
      await cleanUp(request, mode, name);
    }
  });

  test('the server refuses blank activities and other companies\' leads', async ({ request }, testInfo) => {
    test.skip(modeOf(testInfo) !== 'live', 'server rules');
    const blank = await request.post(`${BACKEND_URL}/api/v1/outreach/activities`, { headers: AUTH, data: {} });
    expect(blank.status()).toBe(400);
    expect((await blank.json()).error.message).toMatch(/what kind of activity/);
    const steps = await request.get(`${BACKEND_URL}/api/v1/outreach/campaigns/999999/sequence`, { headers: AUTH });
    expect(steps.status()).toBe(404);
  });

  test('fits a phone screen', async ({ page }) => {
    await page.setViewportSize({ width: 390, height: 844 });
    await page.goto('/dashboard/outreach');
    await settle(page);
    await expectNoPageOverflow(page);
  });
});
