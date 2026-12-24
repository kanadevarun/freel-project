import { Buffer } from 'node:buffer';
import { test, expect } from '@playwright/test';
import { modeOf, requireBackend, signIn, watchCrashes, settle, BACKEND_URL } from './helpers';

test.beforeEach(async ({ page, request }, testInfo) => {
  const mode = modeOf(testInfo);
  if (mode === 'live') await requireBackend(request);
  await signIn(page, mode);
});

// Shipment documents used to save a made-up /uploads/... link without sending
// the file, and Download always printed a PDF made from the record's details.
test('a shipment document uploads the real file and downloads it unchanged', async ({ page, request }, testInfo) => {
  test.setTimeout(90000);
  const live = modeOf(testInfo) === 'live';
  const crashes = watchCrashes(page);
  let shipmentId = 101;
  if (live) {
    const res = await request.get(`${BACKEND_URL}/api/v1/shipments?limit=1`, { headers: { Authorization: 'Bearer test-token-org2' } });
    const body = await res.json();
    const d = body.data || body;
    shipmentId = (d.shipments || d.items || d)[0].id;
  }
  await page.goto(`/dashboard/shipments/${shipmentId}?tab=documents`);
  await settle(page);
  await page.locator('#tab-documents').click();
  await page.getByRole('button', { name: /Upload Document/ }).first().click();

  const name = `E2E shipment file ${Date.now()}`;
  const content = `Shipment test file ${name}`;
  await page.locator('#shipment-doc-file').setInputFiles({ name: 'arrival-note.txt', mimeType: 'text/plain', buffer: Buffer.from(content) });
  await page.getByPlaceholder(/Master Bill of Lading - MAEU12345/).fill(name);

  const upload = live ? page.waitForResponse((r) => r.url().includes('/api/v1/shipment-files') && r.request().method() === 'POST') : null;
  await page.locator('.sd-modal-form button[type="submit"]').click();
  if (live) expect((await upload).status()).toBe(201);
  const row = page.locator('tr', { hasText: name });
  await expect(row).toBeVisible();

  if (live) {
    const download = page.waitForResponse((r) => /\/api\/v1\/documents\/\d+\/download/.test(r.url()) && r.request().method() === 'GET');
    await row.locator('.sd-act-download').click();
    const res = await download;
    const again = await request.get(res.url(), { headers: { Authorization: 'Bearer test-token-org2' } });
    expect(await again.text()).toBe(content);
  }
  expect(crashes).toEqual([]);
});
