import path from 'path';

/**
 * oneSchedulesFixtures.js
 *
 * Deterministic Mock Fixtures & Route Handlers for Ocean Network Express (ONE)
 * DCSA Commercial Schedules v1.0.0 (OpenAPI 3.0.3 v1.0.9) Playwright Automation Suites.
 * Strictly guarantees ZERO live requests reach external carrier gateways during automated testing.
 */

export const SCREENSHOTS_DIR = path.resolve(process.cwd(), '../test-artifacts/screenshots');

export const MOCK_ONE_ROUTE_SOLUTIONS = {
  carrier_code: 'ONE',
  carrier_scac: 'ONEY',
  solutions: [
    {
      solution_id: 'ONE-SOL-001',
      total_transit_time_days: 14,
      number_of_legs: 1,
      place_of_receipt: {
        location: { un_location_code: 'DEFBG', location_name: 'Duisburg' },
        service_type: 'CY',
      },
      place_of_delivery: {
        location: { un_location_code: 'BEANR', location_name: 'Antwerp' },
        service_type: 'CY',
      },
      legs: [
        {
          transport_call: {
            vessel: { vessel_name: 'ONE APUS', vessel_imo_number: '9792682' },
            carrier_service_code: 'FE3',
            carrier_voyage_number: '2405E',
            un_location_code: 'DEFBG',
            facility_smdg_code: 'DGT',
            facility_name: 'Duisburg Gateway Terminal',
            departure: { event_date_time: '2026-11-12T08:00:00Z', event_classifier_code: 'EST' },
            arrival: { event_date_time: '2026-11-26T18:00:00Z', event_classifier_code: 'EST' },
          },
          cut_off_times: [
            { cut_off_type: 'VGM', cut_off_date_time: '2026-11-10T18:00:00Z' },
            { cut_off_type: 'DOCUMENTATION', cut_off_date_time: '2026-11-09T12:00:00Z' },
          ],
        },
      ],
    },
  ],
  total_solutions: 1,
  has_more: false,
  queried_at: '2026-11-06T12:00:00Z',
};

export const MOCK_ONE_VESSEL_SCHEDULES = {
  carrier_code: 'ONE',
  carrier_scac: 'ONEY',
  vessel_schedules: [
    {
      vessel: { vessel_name: 'ONE APUS', vessel_imo_number: '9792682' },
      carrier_service_code: 'FE3',
      universal_service_reference: 'SR-FE3-ONE',
      carrier_voyage_number: '2405E',
      universal_voyage_reference: 'VR-2405E-ONEY',
      port_calls: [
        {
          transport_call_sequence_number: 1,
          un_location_code: 'DEFBG',
          port_name: 'Duisburg',
          facility_name: 'Duisburg Gateway Terminal',
          terminal_code: 'DGT',
          departure: { event_date_time: '2026-11-12T08:00:00Z', event_classifier_code: 'ACT' },
        },
        {
          transport_call_sequence_number: 2,
          un_location_code: 'BEANR',
          port_name: 'Antwerp',
          facility_name: 'Antwerp Gateway',
          terminal_code: 'AG1',
          arrival: { event_date_time: '2026-11-26T18:00:00Z', event_classifier_code: 'EST' },
        },
      ],
    },
  ],
  total_schedules: 1,
  has_more: false,
};

export const MOCK_ONE_PORT_SCHEDULES = {
  carrier_code: 'ONE',
  carrier_scac: 'ONEY',
  un_location_code: 'NLRTM',
  schedule_date: '2026-11-20',
  terminal_calls: [
    {
      terminal_code: 'RWG',
      terminal_name: 'Rotterdam World Gateway',
      vessel: { vessel_name: 'ONE APUS', vessel_imo_number: '9792682', is_dummy_vessel: false },
      carrier_service_code: 'FE3',
      carrier_voyage_number: '2405E',
      event_type: 'ARRIVAL',
      event_classifier_code: 'EST',
      event_date_time: '2026-11-20T06:00:00Z',
      is_actual: false,
    },
    {
      terminal_code: 'ECT',
      terminal_name: 'ECT Delta Terminal',
      vessel: { vessel_name: 'FEEDER DUMMY', vessel_imo_number: '0000000', is_dummy_vessel: true },
      carrier_service_code: 'FDR1',
      carrier_voyage_number: 'FD002',
      event_type: 'DEPARTURE',
      event_classifier_code: 'ACT',
      event_date_time: '2026-11-20T18:00:00Z',
      is_actual: true,
    },
  ],
  total_events: 2,
  has_more: false,
};

export const MOCK_ONE_SYNC_METADATA = {
  carrier_code: 'ONE',
  carrier_scac: 'ONEY',
  sync_status: 'FRESH',
  fetched_at: '2026-11-06T12:00:00Z',
  data_source: 'MySQL Relational Persistence',
};

/**
 * Setup route interception for ONE Commercial Schedules
 */
export async function setupOneSchedulesMockRoutes(page, overrides = {}) {
  let routesData = overrides.routesData !== undefined ? overrides.routesData : MOCK_ONE_ROUTE_SOLUTIONS;
  let vesselsData = overrides.vesselsData !== undefined ? overrides.vesselsData : MOCK_ONE_VESSEL_SCHEDULES;
  let portsData = overrides.portsData !== undefined ? overrides.portsData : MOCK_ONE_PORT_SCHEDULES;
  let syncStatus = overrides.syncStatus !== undefined ? overrides.syncStatus : MOCK_ONE_SYNC_METADATA;

  await page.route('**/api/v1/**', async (route) => {
    const url = new URL(route.request().url());
    const path = url.pathname;
    const method = route.request().method();

    // Mission control / dashboard mocks to avoid noise
    if (path.includes('/dashboard/mission-control')) {
      return route.fulfill({
        status: 200,
        contentType: 'application/json',
        body: JSON.stringify({ success: true, data: { active_shipments: 5, pending_rfqs: 2 } }),
      });
    }

    // Carrier Providers mock
    if (path.endsWith('/carrier-providers')) {
      return route.fulfill({
        status: 200,
        contentType: 'application/json',
        body: JSON.stringify({
          success: true,
          data: [
            { id: 1, code: 'MSC', name: 'Mediterranean Shipping Company (MSC)', scac: 'MSCU', is_active: true },
            { id: 2, code: 'ONE', name: 'Ocean Network Express (ONE)', scac: 'ONEY', is_active: true },
          ],
        }),
      });
    }

    // Carrier Integrations mock
    if (path.endsWith('/carrier-integrations')) {
      return route.fulfill({
        status: 200,
        contentType: 'application/json',
        body: JSON.stringify({
          success: true,
          data: [
            {
              id: 101,
              carrier_scac: 'MSCU',
              carrier_name: 'Mediterranean Shipping Company (MSC)',
              carrier_code: 'MSC',
              connection_status: 'CONNECTED',
              health_state: 'HEALTHY',
              is_active: true,
            },
            {
              id: 501,
              carrier_scac: 'ONEY',
              carrier_name: 'Ocean Network Express (ONE)',
              carrier_code: 'ONE',
              connection_status: 'CONNECTED',
              health_state: 'HEALTHY',
              is_active: true,
            },
          ],
        }),
      });
    }

    // Shipment 701 mock
    if (path.includes('/shipments/701')) {
      if (path.endsWith('/milestones')) {
        return route.fulfill({
          status: 200,
          contentType: 'application/json',
          body: JSON.stringify({
            success: true,
            data: [
              { id: 1, milestone_code: 'GATE_IN', status: 'COMPLETED', location: 'SGSIN' },
              { id: 2, milestone_code: 'DEPARTURE', status: 'COMPLETED', location: 'SGSIN' },
            ],
          }),
        });
      }
      if (path.endsWith('/containers')) {
        return route.fulfill({
          status: 200,
          contentType: 'application/json',
          body: JSON.stringify({
            success: true,
            data: [{ id: 1, container_number: 'ONEY1002001', container_type: '40HC' }],
          }),
        });
      }
      return route.fulfill({
        status: 200,
        contentType: 'application/json',
        body: JSON.stringify({
          success: true,
          data: {
            id: 701,
            booking_number: 'ONEY1002003',
            carrier_scac: 'ONEY',
            carrier_name: 'Ocean Network Express (ONE)',
            origin_port: 'SGSIN',
            destination_port: 'USLAX',
            vessel_name: 'ONE APUS',
            voyage_number: '2408W',
            status: 'IN_TRANSIT',
          },
        }),
      });
    }

    // 1. ONE Commercial Schedules: Point-to-Point Routes
    if (path.includes('/commercial-schedules/routes') && !path.includes('/persisted')) {
      if (overrides.routesHandler) {
        return overrides.routesHandler(route);
      }
      if (url.searchParams.get('placeOfReceipt') === 'DEFL2') {
        return route.fulfill({
          status: 504,
          contentType: 'application/json',
          body: JSON.stringify({
            success: false,
            message: 'ONE DCSA Commercial Schedules upstream gateway timeout (HTTP 504)',
            error_code: 'GATEWAY_TIMEOUT',
          }),
        });
      }
      return route.fulfill({
        status: 200,
        contentType: 'application/json',
        body: JSON.stringify({
          success: true,
          data: routesData,
        }),
      });
    }

    // 2. ONE Commercial Schedules: Vessel Schedules
    if (path.includes('/commercial-schedules/vessels') && !path.includes('/persisted')) {
      if (overrides.vesselsHandler) {
        return overrides.vesselsHandler(route);
      }
      if (url.searchParams.get('vesselIMONumber') === '0000000') {
        return route.fulfill({
          status: 502,
          contentType: 'application/json',
          body: JSON.stringify({
            success: false,
            message: 'ONE DCSA upstream error: Bad Gateway',
            error_code: 'BAD_GATEWAY',
          }),
        });
      }
      return route.fulfill({
        status: 200,
        contentType: 'application/json',
        body: JSON.stringify({
          success: true,
          data: vesselsData,
        }),
      });
    }

    // 3. ONE Commercial Schedules: Port Schedules
    if (path.includes('/commercial-schedules/ports') && !path.includes('/persisted')) {
      if (overrides.portsHandler) {
        return overrides.portsHandler(route);
      }
      return route.fulfill({
        status: 200,
        contentType: 'application/json',
        body: JSON.stringify({
          success: true,
          data: portsData,
        }),
      });
    }

    // 4. Commercial Schedules: Sync Status
    if (path.includes('/commercial-schedules/sync-status')) {
      if (overrides.syncStatusHandler) {
        return overrides.syncStatusHandler(route);
      }
      return route.fulfill({
        status: 200,
        contentType: 'application/json',
        body: JSON.stringify({
          success: true,
          data: syncStatus,
        }),
      });
    }

    // 5. Commercial Schedules: On-demand Sync Trigger
    if (path.includes('/commercial-schedules/sync') && method === 'POST') {
      if (overrides.syncTriggerHandler) {
        return overrides.syncTriggerHandler(route);
      }
      return route.fulfill({
        status: 200,
        contentType: 'application/json',
        body: JSON.stringify({
          success: true,
          message: 'Commercial schedules synchronization completed',
          data: {
            ...syncStatus,
            sync_status: 'FRESH',
            fetched_at: new Date().toISOString(),
          },
        }),
      });
    }

    // Default passthrough for other routes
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
      user: { id: 1, email: 'qa-e2e@freel.internal', full_name: 'Varun Kanade' },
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
 * Save screenshot to test-artifacts/screenshots
 */
export async function captureScreenshot(page, filename) {
  const fullPath = path.join(SCREENSHOTS_DIR, `${filename}.png`);
  await page.screenshot({ path: fullPath, fullPage: false });
}

