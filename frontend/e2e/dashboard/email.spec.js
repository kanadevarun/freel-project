import { test, expect } from '@playwright/test';
import { modeOf, requireBackend, signIn, watchCrashes, settle, expectNoPageOverflow } from './helpers';

test.beforeEach(async ({ page, request }, testInfo) => {
  const mode = modeOf(testInfo);
  if (mode === 'live') await requireBackend(request);
  await signIn(page, mode);
});

const SAMPLE = /Air freight quote: 2 pallets Mumbai to Dubai|Rate request: pharma samples|AWB 176-12345675/;

test.describe('Email workspace', () => {
  test('demo shows the sample inbox; a real company without a mailbox is asked to connect one', async ({ page }, testInfo) => {
    const crashes = watchCrashes(page);
    await page.goto('/dashboard/communications/email');
    await settle(page);
    const main = page.locator('main');
    if (modeOf(testInfo) === 'demo') {
      await expect(main).toContainText('Sample emails:');
      await expect(main).toContainText(SAMPLE);
    } else {
      // The dev company has no mailbox; it used to see invented MSC/ONE/Maersk emails.
      await expect(page.getByTestId('email-no-mailbox')).toBeVisible();
      await expect(main).not.toContainText(SAMPLE);
      await page.getByRole('link', { name: 'Connect a mailbox' }).click();
      await expect(page).toHaveURL(/communications\/accounts/);
    }
    await expect(main).not.toContainText('Visual Development Preview');
    expect(crashes).toEqual([]);
  });

  test('connected accounts uses plain wording and no fake mailbox for real companies', async ({ page }, testInfo) => {
    await page.goto('/dashboard/communications/accounts');
    await settle(page);
    const main = page.locator('main');
    await expect(main).toContainText('Your mailbox stays private and secure');
    await expect(main).not.toContainText(/PKCE|AES-256|CLIENT_ID|Entra ID|Pending Server Setup/);
    const sample = page.getByRole('button', { name: /Use sample mailbox/i });
    if (modeOf(testInfo) === 'demo') await expect(sample.first()).toBeVisible();
    else await expect(sample).toHaveCount(0);
  });

  test('settings email page does not add a fake mailbox for real companies', async ({ page }, testInfo) => {
    test.skip(modeOf(testInfo) !== 'live', 'demo mode keeps the sample mailbox');
    await page.goto('/dashboard/settings/email-settings');
    await expect(page.locator('main')).toContainText('Connected Mailboxes');
    await settle(page);
    const main = page.locator('main');
    await expect(main).not.toContainText(/Pending Server Setup|simulated demo mailbox/);
    await expect(page.getByRole('button', { name: /Use sample mailbox/i })).toHaveCount(0);
  });

  test('fits a phone screen', async ({ page }) => {
    await page.setViewportSize({ width: 390, height: 844 });
    await page.goto('/dashboard/communications/email');
    await settle(page);
    await expectNoPageOverflow(page);
  });
});
