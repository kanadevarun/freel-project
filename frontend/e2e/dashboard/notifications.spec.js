import { test, expect } from '@playwright/test';
import { modeOf, requireBackend, signIn, watchCrashes, settle, expectNoPageOverflow } from './helpers';

test.beforeEach(async ({ page, request }, testInfo) => {
  const mode = modeOf(testInfo);
  if (mode === 'live') await requireBackend(request);
  await signIn(page, mode);
});

const stat = async (page, label) => {
  const text = await page.locator('main').innerText();
  return Number(text.match(new RegExp(`${label}\\n(\\d+)`, 'i'))?.[1]);
};

test.describe('Notifications', () => {
  test('lists real alerts with matching counts and plain wording', async ({ page }) => {
    const crashes = watchCrashes(page);
    await page.goto('/dashboard/notifications');
    await settle(page);
    const total = await stat(page, 'TOTAL NOTIFICATIONS');
    expect(total, 'the page used to show 0 with the real server').toBeGreaterThan(0);
    await expect(page.locator('.notif-card')).toHaveCount(Math.min(total, 15)); // 15 per page
    const main = page.locator('main');
    await expect(main).not.toContainText(/Deterministic|SLA Sweep|human-in-the-loop|Sidecar/);
    await expect(main).not.toContainText(/NaN|undefined|\[object Object\]/);
    expect(crashes).toEqual([]);
  });

  test('mark read changes the unread count, and back', async ({ page }) => {
    await page.goto('/dashboard/notifications');
    await settle(page);
    const before = await stat(page, 'UNREAD ITEMS');
    const card = page.locator('.notif-card.unread').first();
    const title = await card.locator('h4, .notif-card-title').first().innerText();
    await card.getByRole('button', { name: 'Mark Read' }).click();
    await settle(page);
    await expect.poll(() => stat(page, 'UNREAD ITEMS')).toBe(before - 1);
    await page.locator('.notif-card', { hasText: title }).getByRole('button', { name: 'Mark Unread' }).click();
    await settle(page);
    await expect.poll(() => stat(page, 'UNREAD ITEMS')).toBe(before);
  });

  test('the delivery filter narrows the list', async ({ page }) => {
    await page.goto('/dashboard/notifications');
    await settle(page);
    const escalated = await stat(page, 'ESCALATED ITEMS');
    await page.locator('select').filter({ hasText: 'All Delivery States' }).selectOption('ESCALATED');
    await expect.poll(() => page.locator('.notif-card').count()).toBeGreaterThan(0);
    const cards = await page.locator('.notif-card').allInnerTexts();
    expect(cards.length).toBeLessThanOrEqual(escalated);
    for (const c of cards) expect(c).toMatch(/escalated/i);
  });

  test('a dismissed alert stays dismissed after a reload (demo)', async ({ page }, testInfo) => {
    test.skip(modeOf(testInfo) !== 'demo', 'dismissing changes real data');
    await page.goto('/dashboard/notifications');
    await settle(page);
    const before = await stat(page, 'TOTAL NOTIFICATIONS');
    await page.locator('.notif-card').first().getByRole('button', { name: 'Dismiss' }).click();
    await settle(page);
    await expect.poll(() => stat(page, 'TOTAL NOTIFICATIONS')).toBe(before - 1);
    await page.reload();
    await settle(page);
    await expect.poll(() => stat(page, 'TOTAL NOTIFICATIONS')).toBe(before - 1);
  });

  test('fits a phone screen', async ({ page }) => {
    await page.setViewportSize({ width: 390, height: 844 });
    await page.goto('/dashboard/notifications');
    await settle(page);
    await expectNoPageOverflow(page);
  });
});
