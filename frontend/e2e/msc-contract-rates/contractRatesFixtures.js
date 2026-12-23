/**
 * contractRatesFixtures.js
 *
 * Deterministic Mock Fixtures & Route Handlers for MSC Contract Rates Playwright Tests.
 * Strictly guarantees ZERO live requests reach MSC production APIM gateways.
 */

export const MOCK_SWAGGER_OFFER = {
  Reference: 'FYKWYM47X.00004',
  Version: 2,
  ExternalReference: 'Mock Data-Contract Rate Integration',
  RateCardType: 'SVC',
  TariffTier: null,
  ShipmentTerms: 'CY/CY',
  OriginShipmentMethod: 'FCL',
  DestinationShipmentMethod: 'FCL',
  OriginModeOfTransport: 'VESSEL',
  DestinationModeOfTransport: 'VESSEL',
  QuoteExpirationDate: '2026-12-31T23:59:59Z',
  ValidFrom: '2026-01-01T00:00:00Z',
  ValidTo: '2026-12-31T23:59:59Z',
  FrtAmount: 1850.0,
  FrtAmountWithInvoicedAllIn: 1850.0,
  TotalAmountPerBillOfLading: 70.0,
  TotalAmountPerEquipment: 1850.0,
  FrtCurrency: 'USD',
  MinWeight: 5000,
  MaxWeight: 28000,
  WeightUnit: 'KGM',
  RateHolders: [
    { MscCode: 'MSC12345', Code: 'MSC12345', Name: 'Apex Global Logistics Corp' },
  ],
  NacCodes: [
    {
      RateHolders: [{ MscCode: 'MSC12345', Name: 'Apex Global Logistics Corp' }],
      Baskets: [
        {
          NacCode: 'NAC-EUR-ASIA-01',
          NamedAccounts: [{ MscCode: 'MSC12345', Name: 'Apex Global Logistics Corp' }],
        },
      ],
    },
  ],
  PortsOfLoading: [{ UnCode: 'GBFXT' }],
  PortsOfDischarge: [{ UnCode: 'MYPKG' }],
  Origins: [{ UnCode: 'GBFXT', LocationName: 'Felixstowe' }],
  Destinations: [{ UnCode: 'MYPKG', LocationName: 'Port Klang' }],
  ContainerSpecifications: [
    { ContainerSizeTypeId: 1, IsNonOperatingReefer: false, SizeAndType: '40DV' },
    { ContainerSizeTypeId: 2, IsNonOperatingReefer: false, SizeAndType: '40HC' },
    { ContainerSizeTypeId: 3, IsNonOperatingReefer: true, SizeAndType: '40RF' },
  ],
  ContainerIsEmpty: false,
  ContainerIsShipperOwned: false,
  CargoIsDangerous: false,
  CommodityHarmonizedSystemCodes: [{ NomenclatureCode: '847130' }],
  DangerousCargoSubstances: [],
  DangerousCargoClass: [],
  AccessorialCharges: [
    {
      Code: 'CSF',
      LongDisplayName: 'Carrier Security Fee',
      Group: 'SECURITY',
      Applicability: 'AtOrigin',
      ApplicabilityToFreightAmount: 'SubjectTo',
      IsInvoicedAsAllIn: false,
      IsLocal: false,
      IsPaidWithFreight: true,
      IsWaived: false,
      IsVatos: false,
      VisibleOnManifest: true,
      HasRemainingConditions: false,
      Rates: [
        {
          Amount: 13.0,
          CalculationMethod: {
            Amount: 13.0,
            CalculationMethodDescription: 'Per Container Fixed Fee',
            ChargeLevel: 'Equipment',
            Currency: 'GBP',
            Type: 'FixedAmount',
          },
          ValidFrom: '2026-01-01',
          ValidTo: '2026-12-31',
        },
      ],
    },
    {
      Code: 'DRT',
      LongDisplayName: 'Destination Terminal Handling Charge',
      Group: 'TERMINAL',
      Applicability: 'AtDestination',
      ApplicabilityToFreightAmount: 'SubjectTo',
      IsInvoicedAsAllIn: false,
      IsLocal: true,
      IsPaidWithFreight: false,
      IsWaived: false,
      IsVatos: false,
      VisibleOnManifest: true,
      HasRemainingConditions: true,
      RemainingConditions: {
        WeightUnit: 'KGM',
        MinWeight: 0,
        MaxWeight: 30000,
        ElectronicBillOfLading: true,
      },
      Rates: [
        {
          Amount: 165.0,
          CalculationMethod: {
            Amount: 165.0,
            CalculationMethodDescription: 'Per Container Terminal Handling',
            ChargeLevel: 'Equipment',
            Currency: 'USD',
            Type: 'FixedAmount',
          },
          ValidFrom: '2026-01-01',
          ValidTo: '2026-06-30',
        },
        {
          Amount: 175.0,
          CalculationMethod: {
            Amount: 175.0,
            CalculationMethodDescription: 'Per Container Terminal Handling (H2 Tier)',
            ChargeLevel: 'Equipment',
            Currency: 'USD',
            Type: 'FixedAmount',
          },
          ValidFrom: '2026-07-01',
          ValidTo: '2026-12-31',
        },
      ],
    },
    {
      Code: 'DOC',
      LongDisplayName: 'Documentation Fee',
      Group: 'DOCUMENTATION',
      Applicability: 'AsFreight',
      ApplicabilityToFreightAmount: 'SubjectTo',
      IsInvoicedAsAllIn: false,
      IsLocal: false,
      IsPaidWithFreight: true,
      IsWaived: false,
      IsVatos: false,
      VisibleOnManifest: false,
      HasRemainingConditions: false,
      Rates: [
        {
          Amount: 55.0,
          CalculationMethod: {
            Amount: 55.0,
            CalculationMethodDescription: 'Per Bill of Lading',
            ChargeLevel: 'BillOfLading',
            Currency: 'GBP',
            Type: 'FixedAmount',
          },
          ValidFrom: '2026-01-01',
          ValidTo: '2026-12-31',
        },
      ],
    },
    {
      Code: 'BRC',
      LongDisplayName: 'Bunker Recovery Charge',
      Group: 'BUNKER',
      Applicability: 'AsFreight',
      ApplicabilityToFreightAmount: 'InclusiveOf',
      IsInvoicedAsAllIn: true,
      IsLocal: false,
      IsPaidWithFreight: true,
      IsWaived: false,
      IsVatos: true,
      VisibleOnManifest: true,
      HasRemainingConditions: false,
      Rates: [
        {
          Amount: 220.0,
          CalculationMethod: {
            Amount: 220.0,
            CalculationMethodDescription: 'Quarterly Bunker Adjustment Factor',
            ChargeLevel: 'Equipment',
            Currency: 'USD',
            Type: 'FixedAmount',
          },
          ValidFrom: '2026-01-01',
          ValidTo: '2026-12-31',
        },
      ],
    },
  ],
};

export const MOCK_SAVED_OFFERS_LIST = {
  items: [
    {
      id: 1,
      org_id: 1,
      carrier_code: 'msc',
      carrier_scac: 'MSCU',
      offer_reference: 'FYKWYM47X.00004',
      version: 2,
      rate_holder_code: 'MSC12345',
      rate_holder_name: 'Apex Global Logistics Corp',
      origin_port: 'GBFXT',
      destination_port: 'MYPKG',
      origin_name: 'Felixstowe',
      destination_name: 'Port Klang',
      equipment_type: '40HC',
      shipment_terms: 'CY/CY',
      freight_amount: 1850.0,
      freight_currency: 'USD',
      valid_from: '2026-01-01T00:00:00Z',
      valid_to: '2026-12-31T23:59:59Z',
      created_at: '2026-11-04T00:15:00Z',
      updated_at: '2026-11-04T00:15:00Z',
    },
    {
      id: 2,
      org_id: 1,
      carrier_code: 'msc',
      carrier_scac: 'MSCU',
      offer_reference: 'MSC-AMENDMENT-001',
      version: 1,
      rate_holder_code: 'HOLDER-01',
      rate_holder_name: 'Global Freight Forwarders',
      origin_port: 'BEANR',
      destination_port: 'USNYC',
      origin_name: 'Antwerp',
      destination_name: 'New York',
      equipment_type: '20DV',
      shipment_terms: 'CY/CY',
      freight_amount: 1450.0,
      freight_currency: 'USD',
      valid_from: '2026-02-01T00:00:00Z',
      valid_to: '2026-08-31T23:59:59Z',
      created_at: '2026-11-03T18:20:00Z',
      updated_at: '2026-11-03T18:20:00Z',
    },
  ],
  total: 2,
  limit: 10,
  offset: 0,
};

export const MOCK_OFFER_DETAILS_1 = {
  offer: MOCK_SAVED_OFFERS_LIST.items[0],
  charges: [
    {
      id: 101,
      contract_rate_id: 1,
      org_id: 1,
      charge_code: 'CSF',
      charge_name: 'Carrier Security Fee',
      charge_group: 'SECURITY',
      applicability: 'AtOrigin',
      applicability_to_freight: 'SubjectTo',
      is_invoiced_as_all_in: false,
      is_local: false,
      is_waived: false,
      currency: 'GBP',
      amount: 13.0,
      charge_level: 'Equipment',
      calculation_type: 'FixedAmount',
      created_at: '2026-11-04T00:15:00Z',
    },
    {
      id: 102,
      contract_rate_id: 1,
      org_id: 1,
      charge_code: 'DRT',
      charge_name: 'Destination Terminal Handling Charge',
      charge_group: 'TERMINAL',
      applicability: 'AtDestination',
      applicability_to_freight: 'SubjectTo',
      is_invoiced_as_all_in: false,
      is_local: true,
      is_waived: false,
      currency: 'USD',
      amount: 165.0,
      charge_level: 'Equipment',
      calculation_type: 'FixedAmount',
      created_at: '2026-11-04T00:15:00Z',
    },
    {
      id: 103,
      contract_rate_id: 1,
      org_id: 1,
      charge_code: 'DOC',
      charge_name: 'Documentation Fee',
      charge_group: 'DOCUMENTATION',
      applicability: 'AsFreight',
      applicability_to_freight: 'SubjectTo',
      is_invoiced_as_all_in: false,
      is_local: false,
      is_waived: false,
      currency: 'GBP',
      amount: 55.0,
      charge_level: 'BillOfLading',
      calculation_type: 'FixedAmount',
      created_at: '2026-11-04T00:15:00Z',
    },
    {
      id: 104,
      contract_rate_id: 1,
      org_id: 1,
      charge_code: 'BRC',
      charge_name: 'Bunker Recovery Charge',
      charge_group: 'BUNKER',
      applicability: 'AsFreight',
      applicability_to_freight: 'InclusiveOf',
      is_invoiced_as_all_in: true,
      is_local: false,
      is_waived: false,
      currency: 'USD',
      amount: 220.0,
      charge_level: 'Equipment',
      calculation_type: 'FixedAmount',
      created_at: '2026-11-04T00:15:00Z',
    },
  ],
};

export const MOCK_OFFER_VERSIONS_FYKWYM47X = [
  {
    id: 1,
    org_id: 1,
    carrier_code: 'msc',
    carrier_scac: 'MSCU',
    offer_reference: 'FYKWYM47X.00004',
    version: 1,
    rate_holder_code: 'MSC12345',
    freight_amount: 1750.0,
    freight_currency: 'USD',
    valid_from: '2026-01-01T00:00:00Z',
    valid_to: '2026-06-30T23:59:59Z',
    created_at: '2026-01-01T08:00:00Z',
  },
  {
    id: 3,
    org_id: 1,
    carrier_code: 'msc',
    carrier_scac: 'MSCU',
    offer_reference: 'FYKWYM47X.00004',
    version: 2,
    rate_holder_code: 'MSC12345',
    freight_amount: 1850.0,
    freight_currency: 'USD',
    valid_from: '2026-07-01T00:00:00Z',
    valid_to: '2026-12-31T23:59:59Z',
    created_at: '2026-11-04T00:15:00Z',
  },
];

/**
 * Setup default MSC Contract Rates route interception for a Playwright page.
 * Strictly guarantees ZERO live requests reach MSC production APIM gateways.
 */
export async function setupContractRatesMockRoutes(page, overrides = {}) {
  await page.route(/\/api\/v1\/carriers\/msc\/contract-rates/, async (route) => {
    const url = new URL(route.request().url());
    const path = url.pathname;
    const method = route.request().method();

    // 1. Search Contract Rates (POST /search)
    if (path.endsWith('/search') && method === 'POST') {
      if (overrides.searchHandler) {
        return overrides.searchHandler(route);
      }
      return route.fulfill({
        status: 200,
        contentType: 'application/json',
        body: JSON.stringify({
          success: true,
          message: 'Contract rates retrieved successfully',
          data: {
            result: {
              offer: MOCK_SWAGGER_OFFER,
              offers: [MOCK_SWAGGER_OFFER],
              is_array: true,
              offers_count: 1,
              retrieved_at: new Date().toISOString(),
            },
            savedRecord: {
              id: 1,
              offer_reference: 'FYKWYM47X.00004',
              version: 2,
            },
          },
        }),
      });
    }

    // 2. Offer Versions (GET /offers/:ref/versions)
    if (path.includes('/offers/') && path.endsWith('/versions') && method === 'GET') {
      if (overrides.versionsHandler) {
        return overrides.versionsHandler(route);
      }
      return route.fulfill({
        status: 200,
        contentType: 'application/json',
        body: JSON.stringify({
          success: true,
          data: MOCK_OFFER_VERSIONS_FYKWYM47X,
        }),
      });
    }

    // 3. Offer Details (GET /:offerId)
    const offerIdMatch = path.match(/\/contract-rates\/(\d+)$/);
    if (offerIdMatch && method === 'GET') {
      if (overrides.detailsHandler) {
        return overrides.detailsHandler(route, parseInt(offerIdMatch[1], 10));
      }
      return route.fulfill({
        status: 200,
        contentType: 'application/json',
        body: JSON.stringify({
          success: true,
          data: MOCK_OFFER_DETAILS_1,
        }),
      });
    }

    // 4. List Saved Offers (GET /)
    if ((path.endsWith('/contract-rates') || path.endsWith('/contract-rates/')) && method === 'GET') {
      if (overrides.listHandler) {
        return overrides.listHandler(route);
      }
      return route.fulfill({
        status: 200,
        contentType: 'application/json',
        body: JSON.stringify({
          success: true,
          data: MOCK_SAVED_OFFERS_LIST,
        }),
      });
    }

    return route.continue();
  });
}
