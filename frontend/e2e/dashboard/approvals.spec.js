import { test, expect } from '@playwright/test';
import { BACKEND_URL, modeOf, requireBackend, signIn, watchCrashes, settle, expectNoPageOverflow } from './helpers';

test.beforeEach(async ({ page, request }, testInfo) => {
  const mode = modeOf(testInfo);
  if (mode === 'live') await requireBackend(request);
  await signIn(page, mode);
});

const LIVE = { Authorization: 'Bearer test-token-org2' };
const card = async (page, label) => {
  const m = (await page.locator('main').innerText()).match(new RegExp(`(\\d+)\\s*${label}`));
  return m ? Number(m[1]) : NaN;
};

async function open(page) {
  await page.goto('/dashboard/approvals');
  await settle(page);
}

async function fileRequest(page, title, category) {
  await page.getByRole('button', { name: 'New Approval Request' }).click();
  const form = page.locator('.approval-modal-container');
  await form.getByPlaceholder(/Rate Exception Sign-off/).fill(title);
  await form.locator('select').first().selectOption(category);
  await form.getByPlaceholder(/Shipment: SHP/).fill('E2E-REF-1');
  await form.getByRole('button', { name: /Submit Approval Request/ }).click();
  await expect(form).toHaveCount(0);
  return page.locator('tbody tr').filter({ hasText: title });
}

test.describe('Approvals', () => {
  test('cards show real numbers, no invented trends', async ({ page }) => {
    const crashes = watchCrashes(page);
    await open(page);
    const main = page.locator('main');
    await expect(main).not.toContainText(/from last 7 days/);
    await expect(main).not.toContainText(/NaN|undefined|\[object Object\]|Arjun Singh|Operations Desk/);
    for (const label of ['Pending Approvals', 'Approved', 'Rejected', 'Overdue']) {
      expect(await card(page, label)).toBeGreaterThanOrEqual(0);
    }
    expect(crashes, 'page errors').toEqual([]);
  });

  test('your own commercial request cannot be approved; rejecting it works', async ({ page }) => {
    await open(page);
    const title = `E2E commercial check ${Date.now()}`;
    const row = await fileRequest(page, title, 'COMMERCIAL');
    await expect(row).toContainText('Waiting for decision');
    const approvedBefore = await card(page, 'Approved');

    await row.getByTitle('Approve Request').click();
    await expect(page.getByTestId('approval-action-error')).toContainText("can't approve your own request");
    await expect(row).toContainText('Waiting for decision');
    expect(await card(page, 'Approved')).toBe(approvedBefore);

    const rejectedBefore = await card(page, 'Rejected');
    await row.getByTitle('Reject Request').click();
    const form = page.locator('.approval-modal-container');
    await form.locator('textarea').fill('Rejected by the browser test');
    await form.getByRole('button', { name: 'Confirm Rejection' }).click();
    await expect(form).toHaveCount(0);
    await expect(row).toContainText('Rejected');
    expect(await card(page, 'Rejected')).toBe(rejectedBefore + 1);
  });

  test('the server checks links and records the real requester', async ({ request }, testInfo) => {
    test.skip(modeOf(testInfo) !== 'live', 'server check');
    const cross = await request.post(`${BACKEND_URL}/api/v1/approvals`, {
      headers: LIVE,
      data: { title: 'E2E cross-company', category: 'OPERATIONS', shipment_id: 1 },
    });
    expect(cross.status()).toBe(400);
    expect((await cross.json()).message).not.toMatch(/sql|select|error \d/i);

    const spoof = await request.post(`${BACKEND_URL}/api/v1/approvals`, {
      headers: LIVE,
      data: { title: 'E2E requester check', category: 'DOCUMENTS', requested_by_name: 'Someone Else', requested_by_id: 999 },
    });
    const made = (await spoof.json()).data;
    expect(made.requested_by_name).not.toBe('Someone Else');
    expect(made.requested_by_id).not.toBe(999);
    await request.post(`${BACKEND_URL}/api/v1/approvals/${made.id}/cancel`, { headers: LIVE, data: {} });

    const other = await request.get(`${BACKEND_URL}/api/v1/approvals/${made.id}`, { headers: { Authorization: 'Bearer test-token' } });
    expect(other.status()).toBe(404);
  });

  test('fits a phone screen', async ({ page }) => {
    await page.setViewportSize({ width: 375, height: 812 });
    await open(page);
    await expectNoPageOverflow(page);
  });
});
