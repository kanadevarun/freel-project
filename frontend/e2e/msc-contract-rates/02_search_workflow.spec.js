import { test, expect } from '@playwright/test';
import { captureScreenshot, loginAsSuperAdmin } from '../fixtures/testHelper.js';
import { setupContractRatesMockRoutes } from './contractRatesFixtures.js';

test.describe('MSC Contract Rates - 2. Search Workflow & Form Validation', () => {

  test.beforeEach(async ({ page }) => {
    await setupContractRatesMockRoutes(page);
    await loginAsSuperAdmin(page);
    await page.goto('/dashboard/contract-rates');
    await page.waitForLoadState('domcontentloaded');
  });

  test('Search form renders all mandatory fields and default option toggles', async ({ page }) => {
    await expect(page.getByTestId('msc-contract-rates-search-form')).toBeVisible();

    // Verify 3 mandatory inputs
    await expect(page.getByTestId('input-offer-reference')).toBeVisible();
    await expect(page.getByTestId('input-rate-holder-code')).toBeVisible();
    await expect(page.getByTestId('input-reason')).toBeVisible();

    // Verify default value of Reason is 'RateInquiry'
    await expect(page.getByTestId('input-reason')).toHaveValue('RateInquiry');

    // Verify checkboxes
    await expect(page.getByTestId('checkbox-persist')).toBeChecked();
    await expect(page.getByTestId('checkbox-bypass-cache')).not.toBeChecked();

    // Verify Action buttons
    await expect(page.getByTestId('btn-submit-search')).toBeVisible();
    await expect(page.getByTestId('btn-clear-search')).toBeVisible();
    await expect(page.getByTestId('btn-fill-example')).toBeVisible();

    // Verify initial placeholder is shown
    await expect(page.getByTestId('cr-initial-placeholder')).toBeVisible();

    await captureScreenshot(page, '62_contract_rates_search_form');
  });

  test('Client-side validation rejects empty fields and prevents outbound API calls', async ({ page }) => {
    let apiCallMade = false;
    await page.route('**/api/v1/carriers/msc/contract-rates/search', async (route) => {
      apiCallMade = true;
      return route.fulfill({ status: 200, body: '{}' });
    });

    // Clear Reason input
    await page.getByTestId('input-reason').fill('');

    // Click Search with empty inputs
    await page.getByTestId('btn-submit-search').click();

    // Assert validation error messages appear
    await expect(page.getByTestId('error-offer-reference')).toContainText('Offer Reference is required.');
    await expect(page.getByTestId('error-rate-holder-code')).toContainText('Rate Holder Code is required.');
    await expect(page.getByTestId('error-reason')).toContainText('Reason is required.');

    // Assert ZERO network calls were made
    expect(apiCallMade).toBe(false);

    // Initial placeholder remains
    await expect(page.getByTestId('cr-initial-placeholder')).toBeVisible();

    await captureScreenshot(page, '63_contract_rates_validation_errors');
  });

  test('Fill Verified Sample button automatically populates valid Swagger test parameters', async ({ page }) => {
    const fillBtn = page.getByTestId('btn-fill-example');
    await fillBtn.click();

    await expect(page.getByTestId('input-offer-reference')).toHaveValue('FYKWYM47X.00004');
    await expect(page.getByTestId('input-rate-holder-code')).toHaveValue('MSC12345');
    await expect(page.getByTestId('input-reason')).toHaveValue('RateInquiry');

    // Errors should be cleared if any were present
    await expect(page.getByTestId('error-offer-reference')).not.toBeVisible();
  });

  test('Valid search submission transmits correct payload and displays agreement results', async ({ page }) => {
    let capturedPayload = null;
    await setupContractRatesMockRoutes(page, {
      searchHandler: async (route) => {
        capturedPayload = JSON.parse(route.request().postData());
        return route.fulfill({
          status: 200,
          contentType: 'application/json',
          body: JSON.stringify({
            success: true,
            data: {
              result: {
                offer: {
                  Reference: 'FYKWYM47X.00004',
                  Version: 2,
                  RateCardType: 'SVC',
                  ShipmentTerms: 'CY/CY',
                  FrtAmount: 1850.0,
                  FrtCurrency: 'USD',
                  PortsOfLoading: [{ UnCode: 'GBFXT' }],
                  PortsOfDischarge: [{ UnCode: 'MYPKG' }],
                  RateHolders: [{ MscCode: 'MSC12345', Name: 'Apex Global Logistics Corp' }],
                  AccessorialCharges: [],
                },
                offers: [],
                is_array: false,
                offers_count: 1,
              },
              savedRecord: {
                id: 42,
                offer_reference: 'FYKWYM47X.00004',
                version: 2,
              },
            },
          }),
        });
      },
    });

    // Populate and submit form
    await page.getByTestId('btn-fill-example').click();
    await page.getByTestId('btn-submit-search').click();

    // Verify search payload sent to internal API
    expect(capturedPayload).not.toBeNull();
    expect(capturedPayload.offer_reference || capturedPayload.offerReference).toBe('FYKWYM47X.00004');
    expect(capturedPayload.rate_holder_code || capturedPayload.rateHolderCode).toBe('MSC12345');
    expect(capturedPayload.reason).toBe('RateInquiry');
    expect(capturedPayload.persist).toBe(true);

    // Verify persistence banner
    await expect(page.getByTestId('cr-saved-notification')).toContainText('Agreement FYKWYM47X.00004 (v2) persisted');

    // Verify results container rendered
    await expect(page.getByTestId('contract-rate-results')).toBeVisible();

    // Verify form inputs remain intact
    await expect(page.getByTestId('input-offer-reference')).toHaveValue('FYKWYM47X.00004');
    await expect(page.getByTestId('input-rate-holder-code')).toHaveValue('MSC12345');
  });

  test('Clear button resets all form inputs and validation errors', async ({ page }) => {
    await page.getByTestId('btn-fill-example').click();
    await expect(page.getByTestId('input-offer-reference')).toHaveValue('FYKWYM47X.00004');

    await page.getByTestId('btn-clear-search').click();

    await expect(page.getByTestId('input-offer-reference')).toHaveValue('');
    await expect(page.getByTestId('input-rate-holder-code')).toHaveValue('');
    await expect(page.getByTestId('input-reason')).toHaveValue('RateInquiry');
  });

  test('Submitting form via Enter key initiates search inquiry', async ({ page }) => {
    let searchCalled = false;
    await setupContractRatesMockRoutes(page, {
      searchHandler: async (route) => {
        searchCalled = true;
        return route.fulfill({
          status: 200,
          contentType: 'application/json',
          body: JSON.stringify({
            success: true,
            data: {
              result: {
                offer: {
                  Reference: 'FYKWYM47X.00004',
                  Version: 2,
                  FrtAmount: 1850.0,
                  FrtCurrency: 'USD',
                  AccessorialCharges: [],
                },
              },
            },
          }),
        });
      },
    });

    await page.getByTestId('btn-fill-example').click();
    await page.getByTestId('input-offer-reference').press('Enter');

    await page.waitForTimeout(500);
    expect(searchCalled).toBe(true);
  });
});

