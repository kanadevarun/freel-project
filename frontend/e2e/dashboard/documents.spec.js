import { Buffer } from 'node:buffer';
import { test, expect } from '@playwright/test';
import { BACKEND_URL, modeOf, requireBackend, signIn, watchCrashes, settle, expectNoPageOverflow } from './helpers';

test.beforeEach(async ({ page, request }, testInfo) => {
  const mode = modeOf(testInfo);
  if (mode === 'live') await requireBackend(request);
  await signIn(page, mode);
});

const LIVE = { Authorization: 'Bearer test-token-org2' };
const card = async (page, label) => {
  const m = (await page.locator('main').innerText()).match(new RegExp(`(\\d+)\\s*${label}`, 'i'));
  return m ? Number(m[1]) : NaN;
};
const rows = (page) => page.locator('table tbody tr').filter({ hasNot: page.locator('td[colspan]') });

async function open(page) {
  await page.goto('/dashboard/documents');
  await settle(page);
}

async function upload(page, name, body) {
  await page.getByRole('button', { name: /^Upload Document$/ }).click();
  await page.locator('.doc-upload-modal-container input[type=file]').setInputFiles({ name, mimeType: 'application/pdf', buffer: Buffer.from(body) });
  await page.getByRole('button', { name: 'Save Document' }).click();
  await expect(page.locator('.doc-upload-modal-container')).toHaveCount(0);
  await expect(rows(page).filter({ hasText: name })).toHaveCount(1, { timeout: 10_000 });
}

async function removeLive(request, name) {
  const res = await request.get(`${BACKEND_URL}/api/v1/documents`, { headers: LIVE });
  for (const d of (await res.json()).data || []) {
    if (d.original_file_name === name || d.file_name === name) await request.delete(`${BACKEND_URL}/api/v1/documents/${d.id}`, { headers: LIVE });
  }
}

test.describe('Documents', () => {
  test.skip(process.env.VITE_FEATURE_DOCUMENTS_LIBRARY !== 'true', 'the Documents page is hidden for the air launch (it redirects to Shipments)');
  test('cards add up', async ({ page }) => {
    const crashes = watchCrashes(page);
    await open(page);
    const total = await card(page, 'Total Documents');
    const parts = (await card(page, 'Pending Verification')) + (await card(page, 'Verified & Approved')) + (await card(page, 'Requires Attention'));
    expect(parts).toBe(total);
    await expect(page.locator('main')).not.toContainText(/NaN|undefined|\[object Object\]/);
    expect(crashes, 'page errors').toEqual([]);
  });

  test('an upload waits for review, can be verified, and opens the real file', async ({ page, request }, testInfo) => {
    const name = `e2e-doc-${Date.now()}.pdf`;
    const body = `%PDF-1.4 ${name}\n`;
    await open(page);
    await upload(page, name, body);
    const row = rows(page).filter({ hasText: name });
    await expect(row).toContainText('Waiting for review');

    await row.locator('button[title="View Details"]').click();
    await expect(page.getByTestId('doc-review-status')).toHaveText(/Waiting for review/);
    const verifiedBefore = await card(page, 'Verified & Approved');
    await page.getByRole('button', { name: 'Mark verified' }).click();
    await expect(page.getByTestId('doc-review-status')).toHaveText(/Verified/);
    expect(await card(page, 'Verified & Approved')).toBe(verifiedBefore + 1);

    if (modeOf(testInfo) === 'live') {
      const opened = page.waitForEvent('popup').catch(() => null);
      await page.evaluate(() => { window.__opened = []; window.open = (u) => { window.__opened.push(u); return {}; }; });
      await page.getByRole('button', { name: /View file/ }).click();
      await expect.poll(() => page.evaluate(() => window.__opened.length)).toBe(1);
      const text = await page.evaluate(async () => (await fetch(window.__opened[0])).text());
      expect(text).toBe(body);
      void opened;
      await removeLive(request, name);
    }
  });

  test('Issue HBL refuses an empty form', async ({ page }) => {
    await open(page);
    await page.getByRole('button', { name: /Issue HBL/ }).click();
    const modal = page.locator('.doc-upload-modal-container').last();
    await expect(modal).not.toContainText(/ABC Exports|Global Imports GmbH|Antoine de Saint/);
    await modal.getByRole('button', { name: /Issue House Bill/ }).click();
    await expect(modal).toContainText(/required/i);
  });

  test('stored files need a sign-in from the owning company', async ({ request }, testInfo) => {
    test.skip(modeOf(testInfo) !== 'live', 'server check');
    expect((await request.get(`${BACKEND_URL}/uploads/`)).status()).toBe(404);
    const up = await request.post(`${BACKEND_URL}/api/v1/documents/upload`, {
      headers: LIVE,
      multipart: { file: { name: 'e2e-private.pdf', mimeType: 'application/pdf', buffer: Buffer.from('%PDF private') }, doc_type: 'OTHER' },
    });
    const doc = (await up.json()).data;
    const path = `${BACKEND_URL}/uploads/${doc.s3_key}`;
    expect((await request.get(path)).status()).toBe(401);
    expect((await request.get(path, { headers: { Authorization: 'Bearer test-token' } })).status()).toBe(404);
    expect((await request.get(path, { headers: LIVE })).status()).toBe(200);
    const crossLink = await request.post(`${BACKEND_URL}/api/v1/documents/upload`, {
      headers: LIVE,
      multipart: { file: { name: 'x.pdf', mimeType: 'application/pdf', buffer: Buffer.from('%PDF x') }, doc_type: 'OTHER', shipment_id: '1' },
    });
    expect(crossLink.status()).toBe(400);
    await request.delete(`${BACKEND_URL}/api/v1/documents/${doc.id}`, { headers: LIVE });
  });

  test('fits a phone screen', async ({ page }) => {
    await page.setViewportSize({ width: 375, height: 812 });
    await open(page);
    await expectNoPageOverflow(page);
  });
});
