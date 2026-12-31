import { test, expect } from '@playwright/test';
import { modeOf, signIn, watchCrashes, settle } from './helpers';

// The step panel beside each email, on the demo's sample inbox (a real company has no sample mail).
test.describe('Email step panel', () => {
  test.beforeEach(async ({ page }, testInfo) => {
    test.skip(modeOf(testInfo) !== 'demo', 'the sample inbox exists only in demo mode');
    await signIn(page, 'demo');
  });

  test('a priced quote request drafts a reply to the customer with your prices', async ({ page }) => {
    const crashes = watchCrashes(page);
    await page.goto('/dashboard/communications/email');
    await settle(page);
    await page.getByRole('button', { name: /Priya Shah.*Air freight quote/ }).click();

    const panel = page.getByTestId('email-flow-panel');
    await expect(panel.getByTestId('flow-step-request')).toContainText('Quote request found');
    await expect(panel.getByTestId('flow-step-rfq')).toContainText('RFQ #190');
    const prices = panel.getByTestId('flow-step-prices');
    await expect(prices.locator('.flow-offer')).toHaveCount(3);
    await expect(prices.locator('.flow-offer.is-best')).toContainText('Emirates SkyCargo');
    await expect(prices.locator('.flow-offer.is-best')).toContainText(/\$1,296\.00/); // $1,080 airline price + 20%; 'US$' or '$' by locale

    await panel.getByTestId('flow-draft-quote').click();
    const composer = page.getByTestId('email-composer-modal');
    await expect(composer.getByLabel(/^To$/i)).toHaveValue(/priya\.shah@/);
    await expect(composer.getByLabel(/^Subject$/i)).toHaveValue(/^Re: Air freight quote/);
    const body = await composer.locator('textarea').first().inputValue();
    expect(body).toMatch(/\$1,296\.00/);
    expect(body).not.toMatch(/\$1,080\.00/); // the airline's price never goes to the customer
    await composer.getByRole('button', { name: 'Discard' }).click();
    expect(crashes, 'page errors').toEqual([]);
  });

  test('a new request can become a lead from the email', async ({ page }) => {
    await page.goto('/dashboard/communications/email');
    await settle(page);
    await page.getByRole('button', { name: /Rahul Verma.*Rate request/ }).click();
    const customer = page.getByTestId('flow-step-customer');
    await customer.getByTestId('flow-create-lead').click();
    await expect(customer).toContainText('Nova Pharma');
    await expect(customer.getByTestId('flow-create-lead')).toHaveCount(0);
  });

  test('replying goes to the customer, not to our own sent message', async ({ page }) => {
    await page.goto('/dashboard/communications/email');
    await settle(page);
    await page.getByRole('button', { name: /Priya Shah.*Air freight quote/ }).click();
    await page.getByRole('button', { name: /^Reply$/ }).click();
    await expect(page.getByTestId('email-composer-modal').getByLabel(/^To$/i)).toHaveValue(/priya\.shah@/);
  });

  test('missing quote details are flagged and can be asked for in one click', async ({ page }) => {
    await page.goto('/dashboard/communications/email');
    await settle(page);
    await page.getByRole('button', { name: /Priya Shah.*Air freight quote/ }).click();
    const box = page.getByTestId('flow-missing');
    await expect(box).toContainText('Incoterms');
    await expect(box).toContainText('Dangerous goods?');
    await expect(page.getByTestId('flow-step-request')).toContainText('2.4 CBM');
    await page.getByTestId('flow-ask-missing').click();
    const dialog = page.getByRole('dialog');
    await expect(dialog.locator('input').first()).toHaveValue(/priya\.shah@/);
    const body = await dialog.locator('textarea, [contenteditable=true]').first().evaluate((el) => el.value || el.innerText);
    expect(body).toContain('• Incoterms');
    expect(body).toContain('dangerous goods');
    await dialog.getByRole('button', { name: 'Discard' }).click();
  });
});
