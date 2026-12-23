/**
 * consumptionFixtures.js
 *
 * Deterministic Mock Fixtures & Route Handlers for SuperPortal Carrier API Consumption Playwright Tests.
 * Strictly guarantees ZERO live requests reach external carrier APIM gateways.
 */

export const MOCK_CONSUMPTION_OVERVIEW = {
  total_requests: 132,
  successful_requests: 94,
  failed_requests: 38,
  success_percentage: 71.21,
  error_percentage: 28.79,
  period: 'CURRENT_MONTH',
  carrier_count: 2,
  carriers: [
    {
      carrier_code: 'MSC',
      carrier_name: 'Mediterranean Shipping Company',
      carrier_scac: 'MSCU',
      reporting_source: 'PROVIDER_REPORTED',
      period: 'CURRENT_MONTH',
      total_requests: 100,
      successful_requests: 90,
      failed_requests: 10,
      success_percentage: 90.0,
      error_percentage: 10.0,
      client_id: 'msc-apim-prod-009',
      caller: 'LogisticsHQ Gateway (Org Tenant 1)',
      endpoints: [
        {
          api_name: 'Track & Trace API',
          endpoint_path: '/dpo/v1/track-and-trace',
          total_count: 60,
          success_count: 55,
          failed_count: 5,
          success_percentage: 91.67,
          error_percentage: 8.33,
        },
        {
          api_name: 'Commercial Schedules API',
          endpoint_path: '/dpo/v1/schedules',
          total_count: 40,
          success_count: 35,
          failed_count: 5,
          success_percentage: 87.5,
          error_percentage: 12.5,
        },
      ],
      last_updated: '2026-11-04T06:30:00Z',
    },
    {
      carrier_code: 'MAERSK',
      carrier_name: 'Maersk Line',
      carrier_scac: 'MAEU',
      reporting_source: 'OBSERVED_INTERNAL',
      period: 'CURRENT_MONTH',
      total_requests: 32,
      successful_requests: 4,
      failed_requests: 28,
      success_percentage: 12.5,
      error_percentage: 87.5,
      client_id: 'org-tenant-1',
      caller: 'LogisticsHQ Outbound Engine',
      endpoints: [
        {
          api_name: 'Track & Trace Events',
          endpoint_path: '/maersk/v1/events',
          total_count: 32,
          success_count: 4,
          failed_count: 28,
          success_percentage: 12.5,
          error_percentage: 87.5,
        },
      ],
      last_updated: '2026-11-04T06:15:00Z',
    },
  ],
  last_updated: '2026-11-04T06:35:00Z',
};

export const MOCK_API_BREAKDOWN_ITEMS = [
  {
    carrier_code: 'MSC',
    api_name: 'Track & Trace API',
    endpoint_path: '/dpo/v1/track-and-trace',
    environment: 'PRODUCTION',
    reporting_source: 'PROVIDER_REPORTED',
    request_count: 60,
    success_count: 55,
    failure_count: 5,
    success_percentage: 91.67,
    avg_latency_ms: 245,
    last_status_code: 200,
  },
  {
    carrier_code: 'MSC',
    api_name: 'Commercial Schedules API',
    endpoint_path: '/dpo/v1/schedules',
    environment: 'PRODUCTION',
    reporting_source: 'PROVIDER_REPORTED',
    request_count: 40,
    success_count: 35,
    failure_count: 5,
    success_percentage: 87.5,
    avg_latency_ms: 310,
    last_status_code: 200,
  },
  {
    carrier_code: 'MSC',
    api_name: 'Referential Master Data',
    endpoint_path: '/dpo/referential/v1/vessels',
    environment: 'PRODUCTION',
    reporting_source: 'PROVIDER_REPORTED',
    request_count: 25,
    success_count: 24,
    failure_count: 1,
    success_percentage: 96.0,
    avg_latency_ms: 180,
    last_status_code: 200,
  },
  {
    carrier_code: 'MAERSK',
    api_name: 'Track & Trace Events',
    endpoint_path: '/maersk/v1/events',
    environment: 'PRODUCTION',
    reporting_source: 'OBSERVED_INTERNAL',
    request_count: 32,
    success_count: 4,
    failure_count: 28,
    success_percentage: 12.5,
    avg_latency_ms: 520,
    last_status_code: 503,
  },
];

export const MOCK_SYNC_STATUS_LIST = [
  {
    id: 1,
    org_id: 1,
    carrier_code: 'MSC',
    reporting_source: 'PROVIDER_REPORTED',
    status: 'SUCCESS',
    last_synced_at: '2026-11-04T06:30:00Z',
    last_error: null,
  },
  {
    id: 2,
    org_id: 1,
    carrier_code: 'MAERSK',
    reporting_source: 'OBSERVED_INTERNAL',
    status: 'SUCCESS',
    last_synced_at: '2026-11-04T06:15:00Z',
    last_error: null,
  },
];

export const MOCK_EMPTY_OVERVIEW = {
  total_requests: 0,
  successful_requests: 0,
  failed_requests: 0,
  success_percentage: 0,
  error_percentage: 0,
  period: 'TODAY',
  carrier_count: 0,
  carriers: [],
  last_updated: '2026-11-04T06:00:00Z',
};

/**
 * Configure Playwright route interception for API Consumption endpoints.
 *
 * @param {import('@playwright/test').Page} page
 * @param {Object} [overrides]
 */
export async function setupConsumptionMockRoutes(page, overrides = {}) {
  // Capture outbound requests for inspection
  const recordedRequests = [];

  await page.route('**/api/v1/carriers/**', async (route) => {
    const request = route.request();
    const url = new URL(request.url());
    const path = url.pathname;
    const method = request.method();

    recordedRequests.push({
      url: request.url(),
      pathname: path,
      method,
      headers: request.headers(),
      searchParams: Object.fromEntries(url.searchParams.entries()),
    });

    // 1. Overview: GET /api/v1/carriers/consumption/overview
    if (path.endsWith('/consumption/overview') && method === 'GET') {
      if (overrides.overviewHandler) {
        return overrides.overviewHandler(route, url);
      }
      return route.fulfill({
        status: 200,
        contentType: 'application/json',
        body: JSON.stringify({
          success: true,
          message: 'Carrier API consumption overview retrieved successfully',
          data: overrides.overviewData || MOCK_CONSUMPTION_OVERVIEW,
        }),
      });
    }

    // 2. API Breakdown: GET /api/v1/carriers/consumption/apis
    if (path.endsWith('/consumption/apis') && method === 'GET') {
      if (overrides.apiBreakdownHandler) {
        return overrides.apiBreakdownHandler(route, url);
      }
      return route.fulfill({
        status: 200,
        contentType: 'application/json',
        body: JSON.stringify({
          success: true,
          message: 'API consumption breakdown retrieved successfully',
          data: {
            period: url.searchParams.get('period') || 'CURRENT_MONTH',
            total_apis: (overrides.apiBreakdownItems || MOCK_API_BREAKDOWN_ITEMS).length,
            items: overrides.apiBreakdownItems || MOCK_API_BREAKDOWN_ITEMS,
          },
        }),
      });
    }

    // 3. Sync Status: GET /api/v1/carriers/consumption/sync-status or /{carrier}/consumption/sync-status
    if (path.includes('/consumption/sync-status') && method === 'GET') {
      if (overrides.syncStatusHandler) {
        return overrides.syncStatusHandler(route, url);
      }
      return route.fulfill({
        status: 200,
        contentType: 'application/json',
        body: JSON.stringify({
          success: true,
          message: 'Carrier consumption sync metadata retrieved successfully',
          data: overrides.syncStatusList || MOCK_SYNC_STATUS_LIST,
        }),
      });
    }

    // 4. Trigger Sync: POST /api/v1/carriers/:carrier/consumption/sync
    if (path.match(/\/carriers\/[^/]+\/consumption\/sync$/) && method === 'POST') {
      const parts = path.split('/');
      const carrier = parts[parts.length - 3] || 'MSC';
      if (overrides.triggerSyncHandler) {
        return overrides.triggerSyncHandler(route, carrier, url);
      }
      return route.fulfill({
        status: 200,
        contentType: 'application/json',
        body: JSON.stringify({
          success: true,
          message: `Carrier ${carrier} consumption synchronized successfully`,
          data: {
            status: 'SUCCESS',
            carrier_code: carrier.toUpperCase(),
            reporting_source: carrier.toUpperCase() === 'MSC' ? 'PROVIDER_REPORTED' : 'OBSERVED_INTERNAL',
            total_requests: 100,
            message: `Successfully synchronized ${carrier} API consumption data`,
            synced_at: new Date().toISOString(),
          },
        }),
      });
    }

    // 5. Carrier Single Detail: GET /api/v1/carriers/:carrier/consumption
    if (path.match(/\/carriers\/[^/]+\/consumption$/) && method === 'GET') {
      const parts = path.split('/');
      const carrier = (parts[parts.length - 2] || 'MSC').toUpperCase();
      if (overrides.carrierDetailHandler) {
        return overrides.carrierDetailHandler(route, carrier, url);
      }
      const match = (MOCK_CONSUMPTION_OVERVIEW.carriers || []).find(
        (c) => c.carrier_code.toUpperCase() === carrier
      ) || MOCK_CONSUMPTION_OVERVIEW.carriers[0];

      return route.fulfill({
        status: 200,
        contentType: 'application/json',
        body: JSON.stringify({
          success: true,
          message: `Carrier ${carrier} consumption retrieved successfully`,
          data: match,
        }),
      });
    }

    // Default fallback
    return route.continue();
  });

  // Suppress irrelevant dashboard mission control noise
  await page.route('**/api/v1/dashboard/mission-control**', (route) => {
    route.fulfill({
      status: 200,
      contentType: 'application/json',
      body: JSON.stringify({ success: true, data: { active_shipments: 12, pending_quotes: 4 } }),
    });
  });

  return { recordedRequests };
}

