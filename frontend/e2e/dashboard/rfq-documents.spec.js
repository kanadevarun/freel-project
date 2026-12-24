import { Buffer } from 'node:buffer';
import { test, expect } from '@playwright/test';
import { modeOf, requireBackend, signIn, watchCrashes, settle, BACKEND_URL } from './helpers';

test.beforeEach(async ({ page, request }, testInfo) => {
  const mode = modeOf(testInfo);
  if (mode === 'live') await requireBackend(request);
  await signIn(page, mode);
});

// RFQ documents used to save a made-up /uploads/<name> link without sending
// the file, so Open could never work. The file is now uploaded first.
test('an RFQ document uploads the real file and opens it again', async ({ page, request }, testInfo) => {
  test.setTimeout(90000);
  const crashes = watchCrashes(page);
  let rfqId = 101;
  if (modeOf(testInfo) === 'live') {
    const res = await request.get(`${BACKEND_URL}/api/v1/rfqs?limit=1`, { headers: { Authorization: 'Bearer test-token-org2' } });
    const body = await res.json();
    const d = body.data || body;
    const list = d.rfqs || d.items || d;
    rfqId = list[0].id;
  }
  await page.goto(`/dashboard/rfqs/${rfqId}`);
  await settle(page);
  await page.getByRole('button', { name: /^Documents/ }).click();
  await page.getByTestId('add-document-btn').click();

  const name = `E2E upload ${Date.now()}`;
  const content = `LogisticsHQ test file ${name}`;
  await page.locator('input[type="file"]').setInputFiles({ name: 'packing-list.txt', mimeType: 'text/plain', buffer: Buffer.from(content) });
  const nameInput = page.locator('form input[type="text"]').first();
  await nameInput.fill(name);

  const live = modeOf(testInfo) === 'live';
  const upload = live ? page.waitForResponse((r) => r.url().includes('/api/v1/rfq-files') && r.request().method() === 'POST') : null;
  await page.getByTestId('submit-add-doc-btn').click();
  if (live) expect((await upload).status()).toBe(201);
  await expect(page.getByText(name).first()).toBeVisible();

  // Open it from the details drawer: the stored file comes back with the sign-in.
  const card = page.locator('div', { has: page.getByText(name, { exact: true }) }).filter({ has: page.getByRole('button', { name: /^View$/ }) }).last();
  await card.getByRole('button', { name: /^View$/ }).click();
  const download = live
    ? page.waitForResponse((r) => /\/api\/v1\/documents\/\d+\/download/.test(r.url()) && r.request().method() === 'GET')
    : null;
  const popup = page.waitForEvent('popup');
  await page.getByRole('button', { name: 'Open', exact: true }).click();
  if (live) {
    const res = await download;
    expect(res.status()).toBe(200);
    // The page has read the body already; fetch it again to compare the bytes.
    const again = await request.get(res.url(), { headers: { Authorization: 'Bearer test-token-org2' } });
    expect(await again.text()).toBe(content);
  }
  await popup;
  expect(crashes).toEqual([]);
});
