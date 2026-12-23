/**
 * oneFixtures.js
 *
 * Deterministic Mock Fixtures & Route Handlers for Ocean Network Express (ONE)
 * DCSA Track & Trace v2.2 Playwright Automation Suites.
 * Strictly guarantees ZERO live requests reach ONE production gateways during automated testing.
 */

export const MOCK_ONE_PROVIDER = {
  id: 5,
  code: 'ONE',
  name: 'Ocean Network Express (ONE)',
  scac: 'ONEY',
  is_active: true,
  supported_capabilities: ['TRACKING'],
  credential_fields: [
    {
      key: 'api_key',
      label: 'ONE API Key (apikey)',
      type: 'password',
      required: true,
      placeholder: 'Enter ONE API Key',
      description: 'Application API Key obtained from ONE Developer Portal',
    },
    {
      key: 'client_id',
      label: 'OAuth Client ID',
      type: 'text',
      required: true,
      placeholder: 'Enter ONE OAuth Client ID',
      description: 'OAuth2 Client ID for Basic Authentication',
    },
    {
      key: 'client_secret',
      label: 'OAuth Client Secret',
      type: 'password',
      required: true,
      placeholder: 'Enter ONE OAuth Client Secret',
      description: 'OAuth2 Client Secret for Basic Authentication',
    },
    {
      key: 'account_id',
      label: 'Customer Code (Optional)',
      type: 'text',
      required: false,
      placeholder: 'e.g. ONE-CUST-4421',
      description: 'Optional customer code or commercial contract identifier',
    },
  ],
};

export const MOCK_ALL_PROVIDERS = [
  {
    id: 1,
    code: 'MAERSK',
    name: 'A.P. Moller – Maersk',
    scac: 'MAEU',
    is_active: true,
    supported_capabilities: ['TRACKING', 'RATES', 'BOOKING', 'DOCUMENTS'],
    credential_fields: [
      { key: 'api_key', label: 'Consumer Key / API Key', type: 'password', required: true },
      { key: 'api_secret', label: 'Consumer Secret', type: 'password', required: true },
    ],
  },
  {
    id: 2,
    code: 'MSC',
    name: 'Mediterranean Shipping Company (MSC)',
    scac: 'MSCU',
    is_active: true,
    supported_capabilities: ['TRACKING', 'RATES', 'CONTRACT_RATES', 'BOOKING', 'DOCUMENTS'],
    credential_fields: [
      { key: 'api_key', label: 'Subscription Key', type: 'password', required: true },
      { key: 'client_id', label: 'OAuth Client ID', type: 'text', required: true },
      { key: 'client_secret', label: 'OAuth Client Secret', type: 'password', required: true },
    ],
  },
  {
    id: 3,
    code: 'HAPAG_LLOYD',
    name: 'Hapag-Lloyd',
    scac: 'HLCU',
    is_active: true,
    supported_capabilities: ['TRACKING'],
    credential_fields: [
      { key: 'api_key', label: 'API Key', type: 'password', required: true },
      { key: 'client_secret', label: 'Client Secret', type: 'password', required: true },
    ],
  },
  MOCK_ONE_PROVIDER,
];

export const MOCK_ONE_CONNECTED_INTEGRATION = {
  id: 501,
  org_id: 1,
  carrier_provider_id: 5,
  carrier_scac: 'ONEY',
  carrier_name: 'Ocean Network Express (ONE)',
  carrier_code: 'ONE',
  environment: 'PRODUCTION',
  connection_status: 'CONNECTED',
  connection_method: 'API',
  health_state: 'HEALTHY',
  is_active: true,
  capabilities: ['TRACKING'],
  supported_capabilities: ['TRACKING'],
  credentials_mask: {
    api_key: '••••••••8899',
    client_id: 'one-client-id-prod',
    client_secret: '••••••••3344',
  },
  has_credentials: true,
  failed_attempts: 0,
  last_success_at: '2026-11-06T14:30:00Z',
  last_synced_at: '2026-11-06T14:30:00Z',
};

export const MOCK_ONE_SHIPMENT_SINGLE = {
  id: 701,
  org_id: 1,
  booking_id: 301,
  booking_number: 'ONEY1002003',
  carrier_scac: 'ONEY',
  carrier_name: 'Ocean Network Express (ONE)',
  origin_port: 'SGSIN',
  destination_port: 'USLAX',
  vessel_name: 'ONE APUS',
  voyage_number: '2408W',
  status: 'IN_TRANSIT',
  planned_etd: '2026-10-01T08:00:00Z',
  actual_departure: '2026-10-01T12:30:00Z',
  planned_eta: '2026-11-20T18:00:00Z',
  actual_arrival: null,
  container_numbers: 'ONEY1002001',
};

export const MOCK_ONE_SHIPMENT_MULTI = {
  id: 702,
  org_id: 1,
  booking_id: 302,
  booking_number: 'ONEY9988776',
  carrier_scac: 'ONEY',
  carrier_name: 'Ocean Network Express (ONE)',
  origin_port: 'SGSIN',
  destination_port: 'USLAX',
  vessel_name: 'ONE APUS',
  voyage_number: '2408W',
  status: 'IN_TRANSIT',
  planned_etd: '2026-10-01T08:00:00Z',
  actual_departure: '2026-10-01T12:30:00Z',
  planned_eta: '2026-11-20T18:00:00Z',
  actual_arrival: null,
  container_numbers: 'ONEY1002001,ONEY1002002',
};

export const MOCK_ONE_MILESTONES_INITIAL = [
  {
    id: 71,
    milestone_code: 'GATE_IN_ORIGIN',
    name: 'Origin Terminal Gate In',
    status: 'COMPLETED',
    planned_date: '2026-09-30T10:00:00Z',
    actual_date: '2026-09-30T11:15:00Z',
    location: 'SGSIN',
    description: 'Container gated in at Singapore PSA Terminal (Bay 04).',
  },
  {
    id: 72,
    milestone_code: 'VESSEL_DEPARTURE',
    name: 'Vessel Departed Origin Port',
    status: 'COMPLETED',
    planned_date: '2026-10-01T08:00:00Z',
    actual_date: '2026-10-01T12:30:00Z',
    location: 'SGSIN',
    description: 'ONE APUS departed Singapore port. Voyage 2408W.',
  },
  {
    id: 73,
    milestone_code: 'VESSEL_ARRIVAL',
    name: 'Vessel Arrival Destination Port',
    status: 'PENDING',
    planned_date: '2026-11-20T18:00:00Z',
    actual_date: null,
    location: 'USLAX',
    description: 'Estimated berthing at Trapac Terminal, Port of Los Angeles.',
  },
  {
    id: 74,
    milestone_code: 'DISCHARGED',
    name: 'Container Discharged',
    status: 'PENDING',
    planned_date: '2026-11-22T06:00:00Z',
    actual_date: null,
    location: 'USLAX',
    description: 'Terminal discharge from vessel to staging yard.',
  },
];

export const MOCK_ONE_MILESTONES_UPDATED = [
  MOCK_ONE_MILESTONES_INITIAL[0],
  MOCK_ONE_MILESTONES_INITIAL[1],
  {
    id: 73,
    milestone_code: 'VESSEL_ARRIVAL',
    name: 'Vessel Arrival Destination Port',
    status: 'COMPLETED',
    planned_date: '2026-11-20T18:00:00Z',
    actual_date: '2026-11-06T14:15:00Z',
    location: 'USLAX',
    description: 'Berthing confirmed at Trapac Terminal, Port of Los Angeles.',
  },
  {
    id: 74,
    milestone_code: 'DISCHARGED',
    name: 'Container Discharged',
    status: 'COMPLETED',
    planned_date: '2026-11-22T06:00:00Z',
    actual_date: '2026-11-06T15:00:00Z',
    location: 'USLAX',
    description: 'Container discharged from vessel onto Trapac handling yard.',
  },
  {
    id: 75,
    milestone_code: 'DELIVERED',
    name: 'Carrier Final Delivery',
    status: 'PENDING',
    planned_date: '2026-11-24T12:00:00Z',
    actual_date: null,
    location: 'USLAX',
    description: 'Consignee final haulage delivery.',
  },
];

export const MOCK_ONE_TRACKING_SUMMARY = {
  journey_progress_pct: 60,
  tracking_state: 'IN_TRANSIT',
  planned_etd: '2026-10-01T08:00:00Z',
  actual_etd: '2026-10-01T12:30:00Z',
  planned_eta: '2026-11-20T18:00:00Z',
  actual_arrival: null,
};

/**
 * Setup standard ONE mock routes for Playwright tests
 */
export async function setupOneMockRoutes(page, overrides = {}) {
  let integrationsList = overrides.initialIntegrations
    ? [...overrides.initialIntegrations]
    : [MOCK_ONE_CONNECTED_INTEGRATION];
  let milestonesList = overrides.initialMilestones
    ? [...overrides.initialMilestones]
    : [...MOCK_ONE_MILESTONES_INITIAL];

  await page.route('**/api/v1/**', async (route) => {
    const url = new URL(route.request().url());
    const path = url.pathname;
    const method = route.request().method();

    // 1. Carrier Providers List (GET /api/v1/carrier-providers)
    if (path.endsWith('/carrier-providers') && method === 'GET') {
      return route.fulfill({
        status: 200,
        contentType: 'application/json',
        body: JSON.stringify({
          success: true,
          data: overrides.providers || MOCK_ALL_PROVIDERS,
        }),
      });
    }

    // 2. Carrier Integrations List (GET /api/v1/carrier-integrations)
    if (path.endsWith('/carrier-integrations') && method === 'GET') {
      return route.fulfill({
        status: 200,
        contentType: 'application/json',
        body: JSON.stringify({
          success: true,
          data: integrationsList,
        }),
      });
    }

    // 3. Pre-flight Test Direct Connection (POST /api/v1/carrier-integrations/test-direct)
    if (path.endsWith('/carrier-integrations/test-direct') && method === 'POST') {
      if (overrides.testDirectHandler) {
        return overrides.testDirectHandler(route);
      }
      const postData = JSON.parse(route.request().postData() || '{}');
      const creds = postData.credentials || {};

      if (!creds.api_key || !creds.client_id || !creds.client_secret) {
        return route.fulfill({
          status: 400,
          contentType: 'application/json',
          body: JSON.stringify({
            success: false,
            message: 'Missing required credentials: api_key, client_id, and client_secret are required for ONE.',
          }),
        });
      }

      return route.fulfill({
        status: 200,
        contentType: 'application/json',
        body: JSON.stringify({
          success: true,
          message: 'ONE DCSA Track & Trace API connectivity verified successfully.',
          latency_ms: 135,
          tested_environment: postData.environment || 'PRODUCTION',
          tested_capabilities: ['TRACKING'],
        }),
      });
    }

    // 4. Connect Carrier (POST /api/v1/carrier-integrations)
    if (path.endsWith('/carrier-integrations') && method === 'POST') {
      if (overrides.connectCarrierHandler) {
        return overrides.connectCarrierHandler(route);
      }
      const postData = JSON.parse(route.request().postData() || '{}');
      const newIntegration = {
        id: 501,
        org_id: 1,
        carrier_scac: postData.carrier_scac,
        carrier_name: 'Ocean Network Express (ONE)',
        carrier_code: 'ONE',
        environment: postData.environment || 'PRODUCTION',
        connection_status: 'CONNECTED',
        connection_method: 'API',
        health_state: 'HEALTHY',
        is_active: true,
        capabilities: postData.capabilities || ['TRACKING'],
        credentials_mask: {
          api_key: '••••••••' + (postData.credentials?.api_key?.slice(-4) || '8899'),
          client_id: postData.credentials?.client_id || 'one-client-id-prod',
          client_secret: '••••••••' + (postData.credentials?.client_secret?.slice(-4) || '3344'),
        },
        has_credentials: true,
        last_success_at: new Date().toISOString(),
      };
      integrationsList = [newIntegration];

      return route.fulfill({
        status: 201,
        contentType: 'application/json',
        body: JSON.stringify({
          success: true,
          message: 'Carrier connected successfully',
          data: newIntegration,
        }),
      });
    }

    // 5. Test Existing Connection (POST /api/v1/carrier-integrations/:id/test)
    if (path.match(/\/carrier-integrations\/\d+\/test$/) && method === 'POST') {
      if (overrides.testConnectionHandler) {
        return overrides.testConnectionHandler(route);
      }
      return route.fulfill({
        status: 200,
        contentType: 'application/json',
        body: JSON.stringify({
          success: true,
          message: 'ONE DCSA Track & Trace connectivity verified (118ms)',
          latency_ms: 118,
          tested_capabilities: ['TRACKING'],
        }),
      });
    }

    // 6. Manual Sync Integration (POST /api/v1/carrier-integrations/:id/sync)
    if (path.match(/\/carrier-integrations\/\d+\/sync$/) && method === 'POST') {
      if (overrides.syncCarrierHandler) {
        return overrides.syncCarrierHandler(route);
      }
      return route.fulfill({
        status: 200,
        contentType: 'application/json',
        body: JSON.stringify({
          success: true,
          records_processed: 3,
          message: 'ONE synchronization completed (3 records processed)',
        }),
      });
    }

    // 7. Get Shipment Detail (GET /api/v1/shipments/:id)
    if (path.match(/\/shipments\/\d+$/) && method === 'GET') {
      const parts = path.split('/shipments/');
      const shipmentId = parseInt(parts[1], 10);

      // Cross-tenant check
      if (shipmentId === 999) {
        return route.fulfill({
          status: 404,
          contentType: 'application/json',
          body: JSON.stringify({
            success: false,
            message: 'Shipment not found in tenant organization context',
          }),
        });
      }

      const shipmentObj = shipmentId === 702
        ? MOCK_ONE_SHIPMENT_MULTI
        : MOCK_ONE_SHIPMENT_SINGLE;

      return route.fulfill({
        status: 200,
        contentType: 'application/json',
        body: JSON.stringify({
          success: true,
          data: {
            shipment: shipmentObj,
            milestones: milestonesList,
            exceptions: [],
            documents: [],
            tracking_summary: MOCK_ONE_TRACKING_SUMMARY,
          },
        }),
      });
    }

    // 7b. Get Shipment Tracking Summary (GET /api/v1/shipments/:id/tracking)
    if (path.match(/\/shipments\/\d+\/tracking$/) && method === 'GET') {
      return route.fulfill({
        status: 200,
        contentType: 'application/json',
        body: JSON.stringify({
          success: true,
          data: MOCK_ONE_TRACKING_SUMMARY,
        }),
      });
    }

    // 8. Refresh Shipment Tracking (POST /api/v1/shipments/:id/tracking/refresh)
    if (path.match(/\/shipments\/\d+\/tracking\/refresh$/) && method === 'POST') {
      if (overrides.refreshTrackingHandler) {
        return overrides.refreshTrackingHandler(route);
      }
      milestonesList = [...MOCK_ONE_MILESTONES_UPDATED];

      return route.fulfill({
        status: 200,
        contentType: 'application/json',
        body: JSON.stringify({
          success: true,
          message: 'ONE tracking refresh completed (2 milestones updated, 1 new milestone created)',
          data: {
            success: true,
            message: 'ONE tracking refresh completed (2 milestones updated, 1 new milestone created)',
            used_fallback: false,
            new_events: 3,
            new_positions: 0,
          },
          used_fallback: false,
          new_events: 3,
          new_positions: 0,
        }),
      });
    }

    // Default route forward
    return route.continue();
  });
}

export { captureScreenshot, loginAsSuperAdmin, loginAsOrg2User } from '../fixtures/testHelper.js';

