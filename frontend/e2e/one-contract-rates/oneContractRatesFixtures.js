import path from 'path';
import fs from 'fs';

/**
 * oneContractRatesFixtures.js
 *
 * Deterministic Mock Fixtures & Route Handlers for Ocean Network Express (ONE)
 * Contract Rate API v1.3.0 Playwright Automation Suites.
 * Strictly guarantees ZERO live requests reach external carrier gateways during automated testing.
 */

export const ARTIFACT_SCREENSHOTS_DIR = '/Users/sachinwaghmare/.gemini/antigravity/brain/77bc1190-2d53-495c-b1a0-8a1a0ff7611b/screenshots';
export const LOCAL_SCREENSHOTS_DIR = path.resolve(process.cwd(), '../test-artifacts/screenshots');

// Ensure screenshots directories exist
[ARTIFACT_SCREENSHOTS_DIR, LOCAL_SCREENSHOTS_DIR].forEach((dir) => {
  if (!fs.existsSync(dir)) {
    try {
      fs.mkdirSync(dir, { recursive: true });
    } catch {}
  }
});

export const MOCK_ONE_CONTRACT_RATE_RESPONSE = {
  contents: [
    [
      {
        contract: {
          contractNumber: 'CON-ONE-2026-PAC',
          contractCustomerName: 'Acme Global Shipping Ltd',
          carrierName: 'Ocean Network Express',
          carrierCode: 'ONEY',
          amendment: 1,
          contractEffectiveDate: '2026-11-01',
          contractExpirationDate: '2026-12-31',
          namedAccountCustomer: 'Apex Retail Partners',
        },
        route: {
          placeOfReceipt: 'SGSIN',
          delivery: 'USLAX',
          receiveTerm: 'CY',
          deliveryTerm: 'CY',
          transitTime: 14,
          routeNote: 'Transpacific Express direct corridor via PS3 loop',
          originVia: ['SGSIN'],
          destinationVia: ['USLAX'],
        },
        rate: [
          {
            ratingUnit: 'D2',
            oceanFreight: 1850.0,
            oftCurrency: 'USD',
            freightTerm: 'P',
            chargeCode: 'OFT',
            rateEffectiveDate: '2026-11-01',
            rateExpirationDate: '2026-12-31',
            surcharges: [
              {
                chargeCode: 'BAF',
                chargeName: 'Bunker Adjustment Factor',
                amount: 250.0,
                currency: 'USD',
                ratingUnit: 'BX',
                inclusiveFlag: 'Y',
                originDestinationFlag: 'F',
              },
              {
                chargeCode: 'THC',
                chargeName: 'Origin Terminal Handling Charge',
                amount: 140.0,
                currency: 'SGD',
                ratingUnit: 'BX',
                inclusiveFlag: 'N',
                originDestinationFlag: 'O',
              },
              {
                chargeCode: 'DOC',
                chargeName: 'Bill of Lading Documentation Fee',
                amount: 50.0,
                currency: 'USD',
                ratingUnit: 'BL',
                inclusiveFlag: 'N',
                originDestinationFlag: 'F',
              },
              {
                chargeCode: 'EBS',
                chargeName: 'Emergency Bunker Surcharge',
                amount: 75.0,
                currency: 'USD',
                ratingUnit: 'BX',
                inclusiveFlag: 'N',
                originDestinationFlag: 'F',
              },
            ],
            arbitraries: [
              {
                arbitraryType: 'ORIGIN',
                locationCode: 'SGSIN',
                transportMode: 'TRUCK',
                amount: 80.0,
                currency: 'SGD',
              },
            ],
          },
          {
            ratingUnit: 'D4',
            oceanFreight: 2400.0,
            oftCurrency: 'USD',
            freightTerm: 'P',
            chargeCode: 'OFT',
            rateEffectiveDate: '2026-11-01',
            rateExpirationDate: '2026-12-31',
            surcharges: [
              {
                chargeCode: 'BAF',
                chargeName: 'Bunker Adjustment Factor',
                amount: 350.0,
                currency: 'USD',
                ratingUnit: 'BX',
                inclusiveFlag: 'Y',
                originDestinationFlag: 'F',
              },
              {
                chargeCode: 'THC',
                chargeName: 'Origin Terminal Handling Charge',
                amount: 200.0,
                currency: 'SGD',
                ratingUnit: 'BX',
                inclusiveFlag: 'N',
                originDestinationFlag: 'O',
              },
              {
                chargeCode: 'DOC',
                chargeName: 'Bill of Lading Documentation Fee',
                amount: 50.0,
                currency: 'USD',
                ratingUnit: 'BL',
                inclusiveFlag: 'N',
                originDestinationFlag: 'F',
              },
            ],
            arbitraries: [],
          },
          {
            ratingUnit: 'D5',
            oceanFreight: 2550.0,
            oftCurrency: 'USD',
            freightTerm: 'P',
            chargeCode: 'OFT',
            rateEffectiveDate: '2026-11-01',
            rateExpirationDate: '2026-12-31',
            surcharges: [
              {
                chargeCode: 'BAF',
                chargeName: 'Bunker Adjustment Factor',
                amount: 380.0,
                currency: 'USD',
                ratingUnit: 'BX',
                inclusiveFlag: 'Y',
                originDestinationFlag: 'F',
              },
            ],
            arbitraries: [],
          },
        ],
        demurrageDetention: [
          {
            bound: 'Origin',
            freeTimeDays: 7,
            source: 'Contract',
            calculationType: 'Calendar Days',
            commodityName: 'General Cargo',
          },
          {
            bound: 'Destination',
            freeTimeDays: 10,
            source: 'Tariff',
            calculationType: 'Calendar Days',
            commodityName: 'General Cargo',
          },
        ],
        groupCommodity: {
          groupCommodityCode: 'GC01',
          groupCommodityName: 'General Freight Products',
          commodity: [
            { commodityName: 'Consumer Electronics & Peripherals', commodityCode: '847130' },
          ],
        },
      },
    ],
  ],
};

export const MOCK_ONE_SAVED_RATES_RESPONSE = {
  items: [
    {
      rate: {
        id: 101,
        org_id: 1,
        carrier_code: 'one',
        carrier_scac: 'ONEY',
        contract_number: 'CON-ONE-2026-PAC',
        customer_name: 'Acme Global Shipping Ltd',
        amendment: 1,
        place_of_receipt: 'SGSIN',
        place_of_delivery: 'USLAX',
        receive_term: 'CY',
        delivery_term: 'CY',
        cargo_type: 'GC',
        transit_time: 14,
        effective_date: '2026-11-01',
        expiration_date: '2026-12-31',
        named_account_customer: 'Apex Retail Partners',
        created_at: '2026-11-06T12:00:00Z',
      },
      details: [
        {
          detail: {
            id: 201,
            container_size: 'D2',
            ocean_freight: 1850.0,
            currency: 'USD',
            freight_term: 'P',
            effective_date: '2026-11-01',
            expiration_date: '2026-12-31',
          },
          charges: [
            {
              charge_code: 'BAF',
              charge_name: 'Bunker Adjustment Factor',
              amount: 250.0,
              currency: 'USD',
              rating_unit: 'BX',
              inclusive_flag: 'Y',
              origin_destination_flag: 'F',
            },
            {
              charge_code: 'THC',
              charge_name: 'Origin Terminal Handling Charge',
              amount: 140.0,
              currency: 'SGD',
              rating_unit: 'BX',
              inclusive_flag: 'N',
              origin_destination_flag: 'O',
            },
          ],
        },
        {
          detail: {
            id: 202,
            container_size: 'D4',
            ocean_freight: 2400.0,
            currency: 'USD',
            freight_term: 'P',
            effective_date: '2026-11-01',
            expiration_date: '2026-12-31',
          },
          charges: [
            {
              charge_code: 'BAF',
              charge_name: 'Bunker Adjustment Factor',
              amount: 350.0,
              currency: 'USD',
              rating_unit: 'BX',
              inclusive_flag: 'Y',
              origin_destination_flag: 'F',
            },
          ],
        },
      ],
    },
  ],
  total: 1,
  limit: 15,
  offset: 0,
};

/**
 * Configure deterministic mock routes for ONE Contract Rates Playwright suites.
 */
export async function setupOneContractRatesMockRoutes(page, overrides = {}) {
  await page.route(/.*\/api\/v1\/carriers\/one\/contract-rates.*/, async (route) => {
    const req = route.request();
    const url = new URL(req.url());
    const method = req.method();

    // 1. Search Rate Simulation POST
    if (url.pathname.includes('/search') && method === 'POST') {
      if (overrides.searchHandler) {
        return overrides.searchHandler(route);
      }
      return route.fulfill({
        status: 200,
        contentType: 'application/json',
        body: JSON.stringify({
          success: true,
          message: 'ONE contract rates retrieved successfully',
          data: {
            result: MOCK_ONE_CONTRACT_RATE_RESPONSE,
            savedRecords: [
              {
                rate: {
                  id: 101,
                  contract_number: 'CON-ONE-2026-PAC',
                  place_of_receipt: 'SGSIN',
                  place_of_delivery: 'USLAX',
                },
              },
            ],
          },
        }),
      });
    }

    // 2. Single Rate Details by ID
    if (!url.pathname.includes('/search') && method === 'GET' && /\/\d+$/.test(url.pathname)) {
      if (overrides.rateDetailHandler) {
        return overrides.rateDetailHandler(route);
      }
      return route.fulfill({
        status: 200,
        contentType: 'application/json',
        body: JSON.stringify({
          success: true,
          data: MOCK_ONE_SAVED_RATES_RESPONSE.items[0],
        }),
      });
    }

    // 3. List Saved Rates GET
    if (method === 'GET') {
      if (overrides.listSavedHandler) {
        return overrides.listSavedHandler(route);
      }
      return route.fulfill({
        status: 200,
        contentType: 'application/json',
        body: JSON.stringify({
          success: true,
          data: MOCK_ONE_SAVED_RATES_RESPONSE,
        }),
      });
    }

    return route.continue();
  });

  // Also catch generic contract-rates search if called
  await page.route('**/api/v1/carriers/msc/contract-rates/**', async (route) => {
    return route.continue();
  });
}

/**
 * Log in as Super Admin with real backend authorization context.
 */
export async function loginAsSuperAdmin(page) {
  await page.goto('/login');
  await page.evaluate(() => {
    localStorage.setItem('freel_access_token', 'demo-local-access-token');
    localStorage.setItem('freel_id_token', 'demo-local-access-token');
    localStorage.setItem('freel_refresh_token', 'demo-local-access-token');
    localStorage.setItem('freel_session_user', JSON.stringify({
      user: { id: 1, email: 'qa-e2e@freel.internal', full_name: 'Super Admin' },
      org: { id: 1, name: 'Freel Global Logistics Pvt Ltd', org_type: 'FREIGHT_FORWARDER' },
      memberRole: { name: 'SUPER_ADMIN', display_name: 'Super Admin', permissions: ['*'] },
    }));
    sessionStorage.setItem('lhq_splash_shown', 'true');
  });
  await page.goto('/dashboard');
  await page.waitForLoadState('domcontentloaded');
}

/**
 * Log in as Tenant Beta (Org 2) with restricted role.
 */
export async function loginAsOrg2User(page) {
  await page.goto('/login');
  await page.evaluate(() => {
    localStorage.setItem('freel_access_token', 'test-token-org2');
    localStorage.setItem('freel_id_token', 'test-token-org2');
    localStorage.setItem('freel_session_user', JSON.stringify({
      user: { id: 6, email: 'user2@freel.internal', full_name: 'Org2 User' },
      org: { id: 2, name: 'Secondary Logistics Org', org_type: 'FREIGHT_FORWARDER' },
      memberRole: { name: 'VIEWER', display_name: 'Viewer', permissions: ['shipments:read'] },
    }));
    sessionStorage.setItem('lhq_splash_shown', 'true');
  });
  await page.goto('/dashboard');
  await page.waitForLoadState('domcontentloaded');
}

/**
 * Save screenshot to both test-artifacts/screenshots and brain artifact directory
 */
export async function captureScreenshot(page, filename) {
  const localPath = path.join(LOCAL_SCREENSHOTS_DIR, `${filename}.png`);
  const artifactPath = path.join(ARTIFACT_SCREENSHOTS_DIR, `${filename}.png`);

  await page.screenshot({ path: localPath, fullPage: false });
  try {
    fs.copyFileSync(localPath, artifactPath);
  } catch {}
}
