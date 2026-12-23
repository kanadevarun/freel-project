import { test, expect } from '@playwright/test';
import { captureScreenshot, loginAsSuperAdmin } from '../fixtures/testHelper.js';
import { setupContractRatesMockRoutes } from './contractRatesFixtures.js';

test.describe('MSC Contract Rates - 4. Equipment, Freight & Accessorial Charges', () => {

  test.beforeEach(async ({ page }) => {
    await setupContractRatesMockRoutes(page);
    await loginAsSuperAdmin(page);
    await page.goto('/dashboard/contract-rates');
    await page.waitForLoadState('domcontentloaded');

    // Execute standard search
    await page.getByTestId('btn-fill-example').click();
    await page.getByTestId('btn-submit-search').click();
    await page.waitForSelector('[data-testid="contract-rate-results"]');
  });

  test('Equipment and Cargo Section displays container profiles, reefer flags, and HS codes', async ({ page }) => {
    const equipSection = page.getByTestId('equipment-cargo-section');
    await expect(equipSection).toBeVisible();

    // Verify container specification badges
    await expect(equipSection).toContainText('40DV');
    await expect(equipSection).toContainText('40HC');
    await expect(equipSection).toContainText('40RF');
    await expect(equipSection).toContainText('Non-Operating Reefer');

    // Verify operational cargo flags
    await expect(equipSection).toContainText('Laden');
    await expect(equipSection).toContainText('Carrier Owned');
    await expect(equipSection).toContainText('GENERAL MERCHANDISE');

    // Verify HS Code
    await expect(equipSection).toContainText('847130');

    await captureScreenshot(page, '66_contract_rates_equipment_cargo');
  });

  test('Freight Amount Section renders ocean freight figures, per-unit amounts, and weight limits', async ({ page }) => {
    const freightSection = page.getByTestId('freight-amount-section');
    await expect(freightSection).toBeVisible();

    // Verify Base Ocean Freight Amount & Currency
    const oceanAmount = freightSection.getByTestId('amount-base-freight');
    await expect(oceanAmount).toContainText('USD 1,850.00');

    // Verify Equipment & B/L Amounts
    await expect(freightSection.getByTestId('amount-per-equipment')).toContainText('USD 1,850.00');
    await expect(freightSection.getByTestId('amount-per-bl')).toContainText('USD 70.00');

    // Verify Weight Bounds & Unit
    const weightBlock = freightSection.getByTestId('weight-boundaries-block');
    await expect(weightBlock).toContainText('5000');
    await expect(weightBlock).toContainText('28000');
    await expect(weightBlock).toContainText('KGM');

    await captureScreenshot(page, '67_contract_rates_freight_amounts');
  });

  test('Accessorial Charges Explorer renders all 4 itemized surcharges in collapsed view', async ({ page }) => {
    const chargesExplorer = page.getByTestId('accessorial-charges-explorer');
    await expect(chargesExplorer).toBeVisible();

    // Verify all 4 charge cards exist
    await expect(chargesExplorer.getByTestId('charge-card-CSF')).toBeVisible();
    await expect(chargesExplorer.getByTestId('charge-card-DRT')).toBeVisible();
    await expect(chargesExplorer.getByTestId('charge-card-DOC')).toBeVisible();
    await expect(chargesExplorer.getByTestId('charge-card-BRC')).toBeVisible();

    // Verify Charge Names
    await expect(chargesExplorer).toContainText('Carrier Security Fee');
    await expect(chargesExplorer).toContainText('Destination Terminal Handling Charge');
    await expect(chargesExplorer).toContainText('Documentation Fee');
    await expect(chargesExplorer).toContainText('Bunker Recovery Charge');

    await captureScreenshot(page, '68_contract_rates_accessorial_charges_collapsed');
  });

  test('Multi-Currency Integrity: Verifies distinct preservation of GBP and USD charge amounts', async ({ page }) => {
    const chargesExplorer = page.getByTestId('accessorial-charges-explorer');

    // Verify GBP charges
    const csfCard = chargesExplorer.getByTestId('charge-card-CSF');
    await expect(csfCard).toContainText('GBP 13.00');

    const docCard = chargesExplorer.getByTestId('charge-card-DOC');
    await expect(docCard).toContainText('GBP 55.00');

    // Verify USD charges
    const drtCard = chargesExplorer.getByTestId('charge-card-DRT');
    await expect(drtCard).toContainText('USD 165.00');

    const brcCard = chargesExplorer.getByTestId('charge-card-BRC');
    await expect(brcCard).toContainText('USD 220.00');
  });

  test('Expand All and Collapse All controls operate all accordion charge cards simultaneously', async ({ page }) => {
    const chargesExplorer = page.getByTestId('accessorial-charges-explorer');

    // Expand All
    await chargesExplorer.getByTestId('btn-expand-all').click();

    // Verify detail bodies are open
    await expect(chargesExplorer.getByTestId('charge-body-CSF')).toBeVisible();
    await expect(chargesExplorer.getByTestId('charge-body-DRT')).toBeVisible();
    await expect(chargesExplorer.getByTestId('charge-body-DOC')).toBeVisible();
    await expect(chargesExplorer.getByTestId('charge-body-BRC')).toBeVisible();

    await captureScreenshot(page, '69_contract_rates_accessorial_charges_expanded');

    // Collapse All
    await chargesExplorer.getByTestId('btn-collapse-all').click();
    await expect(chargesExplorer.getByTestId('charge-body-CSF')).not.toBeVisible();
    await expect(chargesExplorer.getByTestId('charge-body-DRT')).not.toBeVisible();
  });

  test('Filtering accessorial charges by code and applicability narrows the displayed list', async ({ page }) => {
    const chargesExplorer = page.getByTestId('accessorial-charges-explorer');

    // Type 'DRT' in the filter box
    const filterInput = chargesExplorer.getByTestId('input-charges-filter');
    await filterInput.fill('DRT');

    // DRT should remain visible; others should be hidden
    await expect(chargesExplorer.getByTestId('charge-card-DRT')).toBeVisible();
    await expect(chargesExplorer.getByTestId('charge-card-CSF')).not.toBeVisible();
    await expect(chargesExplorer.getByTestId('charge-card-DOC')).not.toBeVisible();
    await expect(chargesExplorer.getByTestId('charge-card-BRC')).not.toBeVisible();

    // Clear filter
    await filterInput.fill('');
    await expect(chargesExplorer.getByTestId('charge-card-CSF')).toBeVisible();
  });
});
