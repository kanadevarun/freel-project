/**
 * referentialFixtures.js
 *
 * Deterministic Mock Fixtures & Route Handlers for MSC Referential Master Data Playwright Tests.
 * Strictly guarantees ZERO live requests reach MSC production APIM gateways.
 */

export const MOCK_EQUIPMENT_ACTIVITIES = [
  {
    id: 1,
    carrier_code: 'MSC',
    activity_code: 'ACT_001',
    description: 'Loaded on ocean vessel for transit',
    glossary: 'Loading container into cellular bay onboard mother vessel',
    event_type: 'EQUIPMENT',
    event_classifier: 'ACT',
    transport_mode: 'VESSEL',
    facility_type: 'POTE',
    equipment_status: 'LADEN',
    shipment_status: null,
    edi_mappings: [
      { ediStandard: 'EDIFACT', equipmentStatusCode: '36' },
      { ediStandard: 'X12', equipmentStatusCode: 'AE' },
    ],
  },
  {
    id: 2,
    carrier_code: 'MSC',
    activity_code: 'ACT_002',
    description: 'Discharged from ocean vessel',
    glossary: 'Discharging container from ocean vessel unto terminal quay',
    event_type: 'EQUIPMENT',
    event_classifier: 'ACT',
    transport_mode: 'VESSEL',
    facility_type: 'POTE',
    equipment_status: 'LADEN',
    shipment_status: null,
    edi_mappings: [
      { ediStandard: 'EDIFACT', equipmentStatusCode: '20' },
      { ediStandard: 'X12', equipmentStatusCode: 'UV' },
    ],
  },
  {
    id: 3,
    carrier_code: 'MSC',
    activity_code: 'ACT_003',
    description: 'Gate-in laden container at terminal facility',
    glossary: 'Receipt of full export container past terminal in-gate',
    event_type: 'EQUIPMENT',
    event_classifier: 'ACT',
    transport_mode: 'TRUCK',
    facility_type: 'POTE',
    equipment_status: 'LADEN',
    shipment_status: null,
    edi_mappings: [
      { ediStandard: 'EDIFACT', equipmentStatusCode: '34' },
      { ediStandard: 'X12', equipmentStatusCode: 'I' },
    ],
  },
  {
    id: 4,
    carrier_code: 'MSC',
    activity_code: 'ACT_004',
    description: 'Empty container dispatched to shipper depot',
    glossary: 'Release of empty equipment for pre-carriage packing',
    event_type: 'EQUIPMENT',
    event_classifier: 'ACT',
    transport_mode: 'TRUCK',
    facility_type: 'DEPO',
    equipment_status: 'EMPTY',
    shipment_status: null,
    edi_mappings: [
      { ediStandard: 'EDIFACT', equipmentStatusCode: '9' },
      { ediStandard: 'X12', equipmentStatusCode: 'EE' },
    ],
  },
];

export const MOCK_FLEET_VESSELS = [
  {
    id: 1,
    carrier_code: 'MSC',
    vessel_imo_number: '9839438',
    vessel_name: 'MSC ARINA',
    vessel_flag: 'PA',
    vessel_call_sign: '3FDA9',
    status: 'ACTIVE',
  },
  {
    id: 2,
    carrier_code: 'MSC',
    vessel_imo_number: '9839440',
    vessel_name: 'MSC GULSUN',
    vessel_flag: 'PA',
    vessel_call_sign: '3EFA8',
    status: 'ACTIVE',
  },
  {
    id: 3,
    carrier_code: 'MSC',
    vessel_imo_number: '9703291',
    vessel_name: 'MSC OSCAR',
    vessel_flag: 'PA',
    vessel_call_sign: '3FFA2',
    status: 'ACTIVE',
  },
];

export const MOCK_UN_LOCATIONS = [
  {
    id: 1,
    carrier_code: 'MSC',
    un_location_code: 'USNYC',
    country_code: 'US',
    location_code: 'NYC',
    location_name: 'Port of New York',
    status: 'ACTIVE',
  },
  {
    id: 2,
    carrier_code: 'MSC',
    un_location_code: 'NLRTM',
    country_code: 'NL',
    location_code: 'RTM',
    location_name: 'Rotterdam Port Gateway',
    status: 'ACTIVE',
  },
  {
    id: 3,
    carrier_code: 'MSC',
    un_location_code: 'SGSIN',
    country_code: 'SG',
    location_code: 'SIN',
    location_name: 'Port of Singapore',
    status: 'ACTIVE',
  },
  {
    id: 4,
    carrier_code: 'MSC',
    un_location_code: 'INNSA',
    country_code: 'IN',
    location_code: 'NSA',
    location_name: 'Nhava Sheva / Jawaharlal Nehru Port',
    status: 'ACTIVE',
  },
];

export const MOCK_HS_CODES = [
  {
    id: 1,
    carrier_code: 'MSC',
    hs_code: '090121',
    code_description: 'Coffee, roasted: Not decaffeinated',
    status: 'ACTIVE',
  },
  {
    id: 2,
    carrier_code: 'MSC',
    hs_code: '847130',
    code_description: 'Portable automatic data processing machines, weighing not more than 10 kg',
    status: 'ACTIVE',
  },
  {
    id: 3,
    carrier_code: 'MSC',
    hs_code: '851712',
    code_description: 'Telephones for cellular networks or for other wireless networks',
    status: 'ACTIVE',
  },
  {
    id: 4,
    carrier_code: 'MSC',
    hs_code: '030211',
    code_description: 'Trout (Salmo trutta, Oncorhynchus mykiss), fresh or chilled',
    status: 'ACTIVE',
  },
];

export const MOCK_SYNC_STATUS = [
  {
    dataset_type: 'EQUIPMENT_ACTIVITIES',
    status: 'SUCCESS',
    record_count: 4,
    last_synced_at: new Date(Date.now() - 3600000).toISOString(),
    last_error: null,
  },
  {
    dataset_type: 'VESSELS',
    status: 'SUCCESS',
    record_count: 3,
    last_synced_at: new Date(Date.now() - 7200000).toISOString(),
    last_error: null,
  },
  {
    dataset_type: 'UNLOCATION_CODES',
    status: 'SUCCESS',
    record_count: 4,
    last_synced_at: new Date(Date.now() - 10800000).toISOString(),
    last_error: null,
  },
  {
    dataset_type: 'HARMONIZED_SYSTEM_CODES',
    status: 'SUCCESS',
    record_count: 4,
    last_synced_at: new Date(Date.now() - 14400000).toISOString(),
    last_error: null,
  },
];

/**
 * Configure deterministic route mocking for MSC Referential endpoints in Playwright.
 */
export async function setupReferentialMockRoutes(page, overrides = {}) {
  await page.route(/\/api\/v1\/carriers\/[mM][sS][cC]\/referential/, async (route) => {
    const url = new URL(route.request().url());
    const path = url.pathname;
    const method = route.request().method();

    // 1. Sync Status (GET /sync-status)
    if (path.endsWith('/sync-status') && method === 'GET') {
      if (overrides.syncStatusHandler) {
        return overrides.syncStatusHandler(route);
      }
      return route.fulfill({
        status: 200,
        contentType: 'application/json',
        body: JSON.stringify({
          success: true,
          data: MOCK_SYNC_STATUS,
        }),
      });
    }

    // 2. Equipment Activities Sync Trigger (POST /equipment-activities/sync)
    if (path.endsWith('/equipment-activities/sync') && method === 'POST') {
      if (overrides.syncActivitiesHandler) {
        return overrides.syncActivitiesHandler(route);
      }
      return route.fulfill({
        status: 200,
        contentType: 'application/json',
        body: JSON.stringify({
          success: true,
          data: {
            carrierCode: 'MSC',
            recordCount: MOCK_EQUIPMENT_ACTIVITIES.length,
            status: 'SUCCESS',
            message: `Successfully synchronized ${MOCK_EQUIPMENT_ACTIVITIES.length} equipment activity codes with MSC registry.`,
            syncedAt: new Date().toISOString(),
          },
        }),
      });
    }

    // 3. Equipment Activities List (GET /equipment-activities)
    if (path.endsWith('/equipment-activities') && method === 'GET') {
      if (overrides.activitiesHandler) {
        return overrides.activitiesHandler(route);
      }
      const search = url.searchParams.get('search') || url.searchParams.get('q') || '';
      const eventType = url.searchParams.get('eventType') || '';
      const equipmentStatus = url.searchParams.get('equipmentStatus') || '';

      let items = [...MOCK_EQUIPMENT_ACTIVITIES];
      if (search) {
        const s = search.toLowerCase();
        items = items.filter(
          (a) =>
            a.activity_code.toLowerCase().includes(s) ||
            a.description.toLowerCase().includes(s)
        );
      }
      if (eventType) {
        items = items.filter((a) => a.event_type === eventType);
      }
      if (equipmentStatus) {
        items = items.filter((a) => a.equipment_status === equipmentStatus);
      }

      return route.fulfill({
        status: 200,
        contentType: 'application/json',
        body: JSON.stringify({
          success: true,
          data: {
            items,
            total: items.length,
          },
        }),
      });
    }

    // 4. Fleet Vessels Single (GET /vessels/:id)
    if (path.match(/\/vessels\/[^/?#]+$/) && method === 'GET') {
      const vesselId = path.split('/vessels/')[1];
      if (overrides.vesselDetailHandler) {
        return overrides.vesselDetailHandler(route, vesselId);
      }
      const match = MOCK_FLEET_VESSELS.find(
        (v) =>
          v.vessel_imo_number === vesselId ||
          v.vessel_name.toLowerCase() === vesselId.toLowerCase()
      ) || MOCK_FLEET_VESSELS[0];

      return route.fulfill({
        status: 200,
        contentType: 'application/json',
        body: JSON.stringify({
          success: true,
          data: match,
        }),
      });
    }

    // 5. Fleet Vessels List (GET /vessels)
    if (path.endsWith('/vessels') && method === 'GET') {
      if (overrides.vesselsHandler) {
        return overrides.vesselsHandler(route);
      }
      const search = url.searchParams.get('search') || url.searchParams.get('q') || '';

      let items = [...MOCK_FLEET_VESSELS];
      if (search) {
        const s = search.toLowerCase();
        items = items.filter(
          (v) =>
            v.vessel_name.toLowerCase().includes(s) ||
            v.vessel_imo_number.toLowerCase().includes(s) ||
            v.vessel_call_sign.toLowerCase().includes(s)
        );
      }

      return route.fulfill({
        status: 200,
        contentType: 'application/json',
        body: JSON.stringify({
          success: true,
          data: {
            items,
            total: items.length,
          },
        }),
      });
    }

    // 6. UN Location Single (GET /unlocationcodes/:code)
    if (path.match(/\/unlocationcodes\/[^/?#]+$/) && method === 'GET') {
      const unLocode = path.split('/unlocationcodes/')[1];
      if (overrides.unLocodeDetailHandler) {
        return overrides.unLocodeDetailHandler(route, unLocode);
      }
      const match = MOCK_UN_LOCATIONS.find(
        (u) => u.un_location_code.toUpperCase() === unLocode.toUpperCase()
      ) || MOCK_UN_LOCATIONS[0];

      return route.fulfill({
        status: 200,
        contentType: 'application/json',
        body: JSON.stringify({
          success: true,
          data: match,
        }),
      });
    }

    // 7. UN Location List (GET /unlocationcodes)
    if (path.endsWith('/unlocationcodes') && method === 'GET') {
      if (overrides.unLocodesHandler) {
        return overrides.unLocodesHandler(route);
      }
      const search = url.searchParams.get('search') || url.searchParams.get('q') || '';
      const countryCode = url.searchParams.get('countryCode') || '';

      let items = [...MOCK_UN_LOCATIONS];
      if (search) {
        const s = search.toLowerCase();
        items = items.filter(
          (u) =>
            u.un_location_code.toLowerCase().includes(s) ||
            u.location_name.toLowerCase().includes(s)
        );
      }
      if (countryCode) {
        items = items.filter((u) => u.country_code.toUpperCase() === countryCode.toUpperCase());
      }

      return route.fulfill({
        status: 200,
        contentType: 'application/json',
        body: JSON.stringify({
          success: true,
          data: {
            items,
            total: items.length,
          },
        }),
      });
    }

    // 8. Harmonized System Single (GET /hs-codes/:code)
    if (path.match(/\/hs-codes\/[^/?#]+$/) && method === 'GET') {
      const code = path.split('/hs-codes/')[1];
      if (overrides.hsCodeDetailHandler) {
        return overrides.hsCodeDetailHandler(route, code);
      }
      const match = MOCK_HS_CODES.find((h) => h.hs_code === code) || MOCK_HS_CODES[0];

      return route.fulfill({
        status: 200,
        contentType: 'application/json',
        body: JSON.stringify({
          success: true,
          data: match,
        }),
      });
    }

    // 9. Harmonized System List (GET /hs-codes)
    if (path.endsWith('/hs-codes') && method === 'GET') {
      if (overrides.hsCodesHandler) {
        return overrides.hsCodesHandler(route);
      }
      const search = url.searchParams.get('search') || url.searchParams.get('q') || '';
      const prefix = url.searchParams.get('prefix') || '';

      let items = [...MOCK_HS_CODES];
      if (search) {
        const s = search.toLowerCase();
        items = items.filter(
          (h) =>
            h.hs_code.toLowerCase().includes(s) ||
            h.code_description.toLowerCase().includes(s)
        );
      }
      if (prefix) {
        items = items.filter((h) => h.hs_code.startsWith(prefix));
      }

      return route.fulfill({
        status: 200,
        contentType: 'application/json',
        body: JSON.stringify({
          success: true,
          data: {
            items,
            total: items.length,
          },
        }),
      });
    }

    return route.continue();
  });
}

