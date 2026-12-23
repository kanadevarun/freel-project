import { test, expect } from '@playwright/test';
import { captureScreenshot, loginAsSuperAdmin } from '../fixtures/testHelper.js';
import { setupContractRatesMockRoutes } from './contractRatesFixtures.js';

test.describe('MSC Contract Rates - 3. Contract Overview & Route Applicability', () => {

  test.beforeEach(async ({ page }) => {
    await setupContractRatesMockRoutes(page);
    await loginAsSuperAdmin(page);
    await page.goto('/dashboard/contract-rates');
    await page.waitForLoadState('domcontentloaded');

    // Perform verified search
    await page.getByTestId('btn-fill-example').click();
    await page.getByTestId('btn-submit-search').click();
    await page.waitForSelector('[data-testid="contract-rate-results"]');
  });

  test('Contract Overview Card displays complete agreement metadata and validity intervals', async ({ page }) => {
    const overviewCard = page.getByTestId('contract-overview-card');
    await expect(overviewCard).toBeVisible();

    // Verify Reference and Version
    await expect(overviewCard.getByTestId('badge-offer-reference')).toContainText('FYKWYM47X.00004');
    await expect(overviewCard.getByTestId('badge-offer-version')).toContainText('v2');

    // Verify Rate Card Type and External Reference
    await expect(overviewCard).toContainText('SVC');
    await expect(overviewCard).toContainText('Mock Data-Contract Rate Integration');

    // Verify Validity Dates
    await expect(overviewCard.getByTestId('meta-validity-range')).toContainText('Jan 1, 2026');
    await expect(overviewCard.getByTestId('meta-validity-range')).toContainText('Dec 31, 2026');

    // Verify Quote Expiration Date
    await expect(overviewCard.getByTestId('meta-quote-expiration')).toContainText('Dec 31, 2026');

    await captureScreenshot(page, '64_contract_rates_overview_card');
  });

  test('Rate Holders and NAC Codes baskets render authorized account names and codes', async ({ page }) => {
    const overviewCard = page.getByTestId('contract-overview-card');

    // Verify Rate Holders list
    const rateHoldersSection = overviewCard.getByTestId('rate-holders-list');
    await expect(rateHoldersSection).toBeVisible();
    await expect(rateHoldersSection).toContainText('Apex Global Logistics Corp');
    await expect(rateHoldersSection).toContainText('MSC12345');

    // Verify NAC Basket
    const nacSection = overviewCard.getByTestId('nac-codes-list');
    await expect(nacSection).toBeVisible();
    await expect(nacSection).toContainText('NAC-EUR-ASIA-01');
    await expect(nacSection).toContainText('Apex Global Logistics Corp');
  });

  test('Route Applicability Section displays ports, shipment terms, and transport modes', async ({ page }) => {
    const routeSection = page.getByTestId('route-applicability-section');
    await expect(routeSection).toBeVisible();

    // Verify Shipment Terms and Modes of Transport
    await expect(routeSection.locator('.cr-badge-terms')).toContainText('CY/CY');
    await expect(routeSection.locator('.cr-origin-lane .cr-lane-sub')).toContainText('VESSEL');
    await expect(routeSection.locator('.cr-dest-lane .cr-lane-sub')).toContainText('VESSEL');

    // Verify Ports of Loading (Origin)
    const polCol = routeSection.getByTestId('origin-lane-column');
    await expect(polCol).toContainText('GBFXT');
    await expect(polCol).toContainText('Felixstowe');

    // Verify Ports of Discharge (Destination)
    const podCol = routeSection.getByTestId('dest-lane-column');
    await expect(podCol).toContainText('MYPKG');
    await expect(podCol).toContainText('Port Klang');

    await captureScreenshot(page, '65_contract_rates_route_applicability');
  });

  test('Origin and Destination trade lanes maintain strict separation and never swap data', async ({ page }) => {
    const routeSection = page.getByTestId('route-applicability-section');

    const polText = await routeSection.getByTestId('origin-lane-column').innerText();
    const podText = await routeSection.getByTestId('dest-lane-column').innerText();

    // Origin must contain Felixstowe and NOT Port Klang
    expect(polText).toContain('Felixstowe');
    expect(polText).not.toContain('Port Klang');

    // Destination must contain Port Klang and NOT Felixstowe
    expect(podText).toContain('Port Klang');
    expect(podText).not.toContain('Felixstowe');
  });
});
