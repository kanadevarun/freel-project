import api from './api';

/**
 * carrierConsumptionService.js
 *
 * Dedicated frontend API client service for Carrier API Consumption & Quota Telemetry.
 * Interfaces with LogisticsHQ's internal backend endpoints:
 *   - GET  /api/v1/carriers/consumption/overview       (Cross-carrier aggregated KPIs)
 *   - GET  /api/v1/carriers/:carrier/consumption       (Carrier-specific snapshot)
 *   - GET  /api/v1/carriers/consumption/apis          (Endpoint-level metrics breakdown)
 *   - GET  /api/v1/carriers/consumption/sync-status   (Background & on-demand sync metadata)
 *   - POST /api/v1/carriers/:carrier/consumption/sync (Trigger on-demand carrier sync)
 *
 * Direct calls to external carrier APIM portals from the browser are strictly forbidden.
 */

const BASE_URL = '/api/v1/carriers';

/**
 * Clean and serialize query parameters, omitting undefined, null, or empty strings.
 */
function buildQueryString(params = {}) {
  const searchParams = new URLSearchParams();
  Object.entries(params).forEach(([key, val]) => {
    if (val !== undefined && val !== null && String(val).trim() !== '') {
      searchParams.append(key, String(val).trim());
    }
  });
  const qs = searchParams.toString();
  return qs ? `?${qs}` : '';
}

/**
 * Validate custom date range parameters.
 * Returns null if valid, or an error string if invalid.
 */
export function validateDateRange(startDate, endDate) {
  if (!startDate || !endDate) {
    return 'Both start date and end date are required for custom ranges.';
  }
  const start = new Date(startDate);
  const end = new Date(endDate);
  if (isNaN(start.getTime()) || isNaN(end.getTime())) {
    return 'Invalid date format. Expected YYYY-MM-DD.';
  }
  if (start > end) {
    return 'Start date cannot be later than end date.';
  }
  return null;
}

export const carrierConsumptionService = {
  /**
   * Get consolidated consumption metrics and carrier summaries across all carriers.
   *
   * @param {Object} [params]
   * @param {string} [params.period='CURRENT_MONTH'] - TODAY | YESTERDAY | CURRENT_WEEK | LAST_WEEK | CURRENT_MONTH | LAST_MONTH | CUSTOM
   * @param {string} [params.start_date] - YYYY-MM-DD (required for CUSTOM)
   * @param {string} [params.end_date] - YYYY-MM-DD (required for CUSTOM)
   * @param {string} [params.source] - ALL | PROVIDER_REPORTED | OBSERVED_INTERNAL
   * @returns {Promise<Object>} Overview object with kpis and carrier list
   */
  async getOverview(params = {}) {
    const qs = buildQueryString(params);
    const response = await api.get(`${BASE_URL}/consumption/overview${qs}`);
    return response?.data || response;
  },

  /**
   * Get detailed consumption report and endpoint metrics for a specific carrier.
   *
   * @param {string} carrier - MSC | MAERSK | HAPAG | CMA_CGM
   * @param {Object} [params]
   * @param {string} [params.period='CURRENT_MONTH']
   * @param {string} [params.start_date]
   * @param {string} [params.end_date]
   * @param {string} [params.source]
   * @returns {Promise<Object>} NormalizedConsumptionReport
   */
  async getCarrierConsumption(carrier, params = {}) {
    if (!carrier) throw new Error('Carrier code is required');
    const qs = buildQueryString(params);
    const response = await api.get(`${BASE_URL}/${encodeURIComponent(carrier)}/consumption${qs}`);
    return response?.data || response;
  },

  /**
   * Get per-API endpoint breakdown across all carriers or for a single carrier.
   *
   * @param {Object} [params]
   * @param {string} [params.carrier] - Optional carrier filter
   * @param {string} [params.period]
   * @param {string} [params.start_date]
   * @param {string} [params.end_date]
   * @param {string} [params.api_name] - Substring search on API name
   * @param {string} [params.environment] - PRODUCTION | SANDBOX
   * @returns {Promise<{period: string, total_apis: number, items: Array}>}
   */
  async getAPIBreakdown(params = {}) {
    const qs = buildQueryString(params);
    const endpoint = params.carrier
      ? `${BASE_URL}/${encodeURIComponent(params.carrier)}/consumption/apis${qs}`
      : `${BASE_URL}/consumption/apis${qs}`;
    const response = await api.get(endpoint);
    const data = response?.data || response;
    return {
      period: data?.period || params.period || 'CURRENT_MONTH',
      total_apis: typeof data?.total_apis === 'number' ? data.total_apis : (data?.items?.length || 0),
      items: Array.isArray(data?.items) ? data.items : Array.isArray(data) ? data : [],
    };
  },

  /**
   * Get background and on-demand synchronization status and timestamps.
   *
   * @param {string} [carrier] - Optional carrier code
   * @returns {Promise<Array>} List of sync metadata records
   */
  async getSyncStatus(carrier) {
    const endpoint = carrier
      ? `${BASE_URL}/${encodeURIComponent(carrier)}/consumption/sync-status`
      : `${BASE_URL}/consumption/sync-status`;
    const response = await api.get(endpoint);
    const data = response?.data || response;
    return Array.isArray(data) ? data : (data?.sync || []);
  },

  /**
   * Trigger on-demand synchronization of carrier consumption metrics.
   *
   * @param {string} carrier - MSC | MAERSK | etc.
   * @param {Object} [data] - Optional period or date range overrides
   * @returns {Promise<Object>} Sync response details
   */
  async syncCarrier(carrier, data = {}) {
    if (!carrier) throw new Error('Carrier code is required');
    const response = await api.post(`${BASE_URL}/${encodeURIComponent(carrier)}/consumption/sync`, data);
    return response?.data || response;
  },
};

export default carrierConsumptionService;

