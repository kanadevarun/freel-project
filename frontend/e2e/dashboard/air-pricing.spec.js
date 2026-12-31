import { test, expect } from '@playwright/test';
import { BACKEND_URL, modeOf, requireBackend, signIn, watchCrashes, settle } from './helpers';

// The core air workflow: a rate card prices an air RFQ, and the chosen airline becomes a carrier quote.
const AUTH = { Authorization: 'Bearer test-token-org2' };
const AIRLINE = 'TEST DATA E2E Air';
const MARKER = 'TEST DATA e2e air pricing';
const api = (p) => `${BACKEND_URL}/api/v1${p}`;
const unwrap = async (res) => { const j = await res.json(); return j?.data ?? j; };
const day = (d) => new Date(Date.now() + d * 86400000).toISOString().slice(0, 10);

/** Live: a rate card on a lane nothing else uses, and one reusable TEST DATA RFQ (RFQs cannot be deleted). */
async function liveSetup(request) {
  const card = await unwrap(await request.post(api('/air-rate-cards'), {
    headers: AUTH,
    data: {
      airline_code: 'ZZ', airline_name: AIRLINE, origin_airport: 'AMD', destination_airport: 'KWI', currency: 'USD',
      min_charge: 75, rate_normal: 3, rate_100: 2, rate_300: 1.5, fuel_per_kg: 0.6, security_per_kg: 0.15,
      valid_from: day(-1), valid_to: day(30),
    },
  }));
  expect(card?.id, 'rate card created').toBeTruthy();
  const list = await unwrap(await request.get(api('/rfqs?limit=100&search=AMD'), { headers: AUTH }));
  const rows = Array.isArray(list) ? list : list?.rfqs || list?.items || [];
  let rfq = rows.find((r) => r.origin === 'AMD' && r.destination === 'KWI' && (r.transport_mode || '').toUpperCase() === 'AIR');
  if (!rfq) {
    rfq = await unwrap(await request.post(api('/rfqs'), {
      headers: AUTH,
      data: { customer_id: 101, origin: 'AMD', destination: 'KWI', incoterms: 'FCA', transport_mode: 'AIR',
        items: [{ description: MARKER, quantity: 2, weight_kg: 310, volume_cbm: 2.4 }] },
    }));
  }
  expect(rfq?.id, 'test RFQ').toBeTruthy();
  return { rfqId: rfq.id, cardId: card.id, airline: AIRLINE, total: '$900.00' }; // 400 kg x (1.50 + 0.75)
}

async function liveCleanup(request, ctx) {
  if (!ctx) return;
  if (ctx.quotationId) await request.post(api(`/quotations/${ctx.quotationId}/cancel`), { headers: AUTH, data: { reason: 'TEST DATA e2e cleanup' } });
  const quotes = await unwrap(await request.get(api(`/rfqs/${ctx.rfqId}/quotes`), { headers: AUTH }));
  const qs = Array.isArray(quotes) ? quotes : quotes?.quotes || quotes?.items || [];
  for (const q of qs.filter((x) => x.carrier_name === AIRLINE)) {
    await request.delete(api(`/rfqs/${ctx.rfqId}/quotes/${q.id}`), { headers: AUTH });
  }
  await request.delete(api(`/air-rate-cards/${ctx.cardId}`), { headers: AUTH });
}

test.describe('Air pricing', () => {
  let ctx;
  test.afterEach(async ({ request }, testInfo) => {
    if (modeOf(testInfo) === 'live') await liveCleanup(request, ctx);
  });

  test('a rate card prices the air RFQ and the chosen airline becomes a carrier quote', async ({ page, request }, testInfo) => {
    const mode = modeOf(testInfo);
    if (mode === 'live') {
      await requireBackend(request);
      ctx = await liveSetup(request);
    } else {
      ctx = { rfqId: 190, airline: 'Emirates SkyCargo', total: '$1,080.00' }; // demo RFQ-2026-DEV-AIR-01, 400 kg
    }
    await signIn(page, mode);
    const crashes = watchCrashes(page);
    await page.goto(`/dashboard/rfqs/${ctx.rfqId}?tab=quotes`);
    await settle(page);

    const offer = page.locator('.aop-list li', { hasText: ctx.airline }).first();
    await expect(offer).toContainText('Your rate card');
    await expect(offer).toContainText(ctx.total);

    await offer.getByRole('radio').check();
    await page.getByRole('button', { name: /Add as carrier quote/i }).click();
    await expect(page.getByText(`${ctx.airline} added as a carrier quote`)).toBeVisible();
    await expect(page.getByTestId('rfq-quotes-table')).toContainText(ctx.airline);
    expect(crashes, 'page errors').toEqual([]);
  });

  test('the approved airline quote becomes a draft customer quotation', async ({ page, request }, testInfo) => {
    const mode = modeOf(testInfo);
    if (mode === 'live') {
      await requireBackend(request);
      ctx = await liveSetup(request);
    } else {
      ctx = { rfqId: 190, airline: 'Emirates SkyCargo', total: '$1,080.00' };
    }
    await signIn(page, mode);
    const crashes = watchCrashes(page);
    await page.goto(`/dashboard/rfqs/${ctx.rfqId}?tab=quotes`);
    await settle(page);

    const offer = page.locator('.aop-list li', { hasText: ctx.airline }).first();
    await offer.getByRole('radio').check();
    await page.getByRole('button', { name: /Add as carrier quote/i }).click();
    await expect(page.getByText(`${ctx.airline} added as a carrier quote`)).toBeVisible();

    // Earlier runs leave withdrawn copies behind (deleting a quote withdraws it): take the new one.
    const row = page.getByTestId('rfq-quotes-table').locator('tr', { hasText: ctx.airline }).filter({ hasText: /Received/i }).first();
    await row.locator('[data-testid^="view-quote-btn-"]').click();
    await page.getByRole('button', { name: /Approve This Carrier Quote/i }).click();
    await page.getByTestId('create-customer-quotation-btn').click();

    await page.waitForURL(/\/dashboard\/quotations\?open=\d+/);
    ctx.quotationId = Number(new URL(page.url()).searchParams.get('open'));
    await settle(page);
    const panel = page.locator('.qt-detail-panel');
    await expect(panel).toContainText('Draft');
    await panel.getByRole('tab', { name: 'Charges' }).or(panel.getByRole('button', { name: 'Charges' })).first().click();
    await expect(panel).toContainText(`Air freight (${ctx.airline})`);
    expect(crashes, 'page errors').toEqual([]);
  });

  test('another company cannot price with these rate cards', async ({ request }, testInfo) => {
    test.skip(modeOf(testInfo) !== 'live', 'needs the real backend');
    await requireBackend(request);
    ctx = await liveSetup(request);
    const res = await request.get(api(`/rfqs/${ctx.rfqId}/air-offers`), { headers: { Authorization: 'Bearer test-token' } });
    expect(res.status(), 'company 1 reading company 2 RFQ offers').toBeGreaterThanOrEqual(400);
  });
});
