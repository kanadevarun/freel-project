import api from './api';

/**
 * mscReferentialService.js
 *
 * Dedicated frontend API client service for MSC Referential Master Data API (v1.0).
 * All requests route through LogisticsHQ's internal backend endpoints:
 *   - GET  /api/v1/carriers/msc/referential/equipment-activities
 *   - POST /api/v1/carriers/msc/referential/equipment-activities/sync
 *   - GET  /api/v1/carriers/msc/referential/vessels
 *   - GET  /api/v1/carriers/msc/referential/vessels/:vesselId
 *   - GET  /api/v1/carriers/msc/referential/unlocationcodes
 *   - GET  /api/v1/carriers/msc/referential/unlocationcodes/:unLocode
 *   - GET  /api/v1/carriers/msc/referential/hs-codes
 *   - GET  /api/v1/carriers/msc/referential/hs-codes/:hsCode
 *   - GET  /api/v1/carriers/msc/referential/sync-status
 *
 * Direct calls to external MSC carrier APIs from the browser are strictly forbidden.
 */

const BASE_URL = '/api/v1/carriers/msc/referential';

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
 * Service methods for interacting with MSC Referential internal backend.
 */
export const mscReferentialService = {
  /**
   * List Equipment Activity Codes with DCSA and EDI mappings.
   *
   * @param {Object} [params]
   * @param {string} [params.search] - Search keyword matching description or code
   * @param {string} [params.eventType] - DCSA Event Type filter (e.g. EQUIPMENT)
   * @param {string} [params.equipmentStatus] - DCSA Equipment Status filter (e.g. LADEN)
   * @param {number} [params.limit=50] - Number of items to retrieve
   * @param {number} [params.offset=0] - Offset for pagination
   * @returns {Promise<{items: Array, total: number, limit: number, offset: number}>}
   */
  async getEquipmentActivities(params = {}) {
    const qs = buildQueryString(params);
    const response = await api.get(`${BASE_URL}/equipment-activities${qs}`);
    const data = response?.data || response;
    return {
      items: Array.isArray(data?.items) ? data.items : Array.isArray(data) ? data : [],
      total: typeof data?.total === 'number' ? data.total : (data?.items?.length || 0),
      limit: data?.limit || params.limit || 50,
      offset: data?.offset || params.offset || 0,
    };
  },

  /**
   * Administratively trigger upstream synchronization of equipment activities.
   * Requires ADMIN or CARRIER_MANAGER role.
   *
   * @returns {Promise<{carrierCode: string, datasetType: string, status: string, recordCount: number, syncedAt: string, message: string}>}
   */
  async syncEquipmentActivities() {
    const response = await api.post(`${BASE_URL}/equipment-activities/sync`, {});
    return response?.data || response;
  },

  /**
   * Search vessels by name, IMO number, or call sign.
   *
   * @param {Object} [params]
   * @param {string} [params.search] - Search keyword across name, IMO, call sign
   * @param {string} [params.vesselName] - Specific vessel name
   * @param {string} [params.vesselImoNumber] - 7-digit IMO number
   * @param {string} [params.vesselCallSign] - Radio call sign
   * @param {string} [params.status] - Status filter
   * @param {boolean} [params.liveLookup=false] - If true, triggers upstream MSC query on miss
   * @param {number} [params.limit=50]
   * @param {number} [params.offset=0]
   * @returns {Promise<{items: Array, total: number, limit: number, offset: number}>}
   */
  async searchVessels(params = {}) {
    const query = { ...params };
    if (params.liveLookup) {
      query.live = 'true';
      delete query.liveLookup;
    }
    const qs = buildQueryString(query);
    const response = await api.get(`${BASE_URL}/vessels${qs}`);
    const data = response?.data || response;
    return {
      items: Array.isArray(data?.items) ? data.items : Array.isArray(data) ? data : [],
      total: typeof data?.total === 'number' ? data.total : (data?.items?.length || 0),
      limit: data?.limit || params.limit || 50,
      offset: data?.offset || params.offset || 0,
    };
  },

  /**
   * Get specific vessel details by IMO number or name.
   *
   * @param {string} vesselId - IMO number or vessel name
   * @returns {Promise<Object>}
   */
  async getVessel(vesselId) {
    if (!vesselId || !String(vesselId).trim()) {
      throw new Error('Vessel identifier is required');
    }
    const encodedId = encodeURIComponent(String(vesselId).trim());
    const response = await api.get(`${BASE_URL}/vessels/${encodedId}`);
    return response?.data || response;
  },

  /**
   * Search UN/LOCODEs with country code filtering.
   *
   * @param {Object} [params]
   * @param {string} [params.search] - Search keyword or port name
   * @param {string} [params.countryCode] - 2-letter ISO country code (e.g. US, CN)
   * @param {string} [params.status] - Status filter
   * @param {boolean} [params.liveLookup=false] - If true, triggers upstream MSC query on miss
   * @param {number} [params.limit=50]
   * @param {number} [params.offset=0]
   * @returns {Promise<{items: Array, total: number, limit: number, offset: number}>}
   */
  async searchUNLocations(params = {}) {
    const query = { ...params };
    if (params.liveLookup) {
      query.live = 'true';
      delete query.liveLookup;
    }
    const qs = buildQueryString(query);
    const response = await api.get(`${BASE_URL}/unlocationcodes${qs}`);
    const data = response?.data || response;
    return {
      items: Array.isArray(data?.items) ? data.items : Array.isArray(data) ? data : [],
      total: typeof data?.total === 'number' ? data.total : (data?.items?.length || 0),
      limit: data?.limit || params.limit || 50,
      offset: data?.offset || params.offset || 0,
    };
  },

  /**
   * Get specific UN/LOCODE details.
   *
   * @param {string} unLocode - 5-character UN/LOCODE (e.g. USNYC, NLRTM)
   * @returns {Promise<Object>}
   */
  async getUNLocation(unLocode) {
    if (!unLocode || !String(unLocode).trim()) {
      throw new Error('UN/LOCODE is required');
    }
    const encodedCode = encodeURIComponent(String(unLocode).trim().toUpperCase());
    const response = await api.get(`${BASE_URL}/unlocationcodes/${encodedCode}`);
    return response?.data || response;
  },

  /**
   * Search Harmonized System commodity tariff codes.
   *
   * @param {Object} [params]
   * @param {string} [params.search] - Keyword in goods description
   * @param {string} [params.prefix] - 2-6 digit HS code prefix
   * @param {string} [params.status] - Status filter
   * @param {boolean} [params.liveLookup=false] - If true, triggers upstream MSC query on miss
   * @param {number} [params.limit=50]
   * @param {number} [params.offset=0]
   * @returns {Promise<{items: Array, total: number, limit: number, offset: number}>}
   */
  async searchHSCodes(params = {}) {
    const query = { ...params };
    if (params.liveLookup) {
      query.live = 'true';
      delete query.liveLookup;
    }
    const qs = buildQueryString(query);
    const response = await api.get(`${BASE_URL}/hs-codes${qs}`);
    const data = response?.data || response;
    return {
      items: Array.isArray(data?.items) ? data.items : Array.isArray(data) ? data : [],
      total: typeof data?.total === 'number' ? data.total : (data?.items?.length || 0),
      limit: data?.limit || params.limit || 50,
      offset: data?.offset || params.offset || 0,
    };
  },

  /**
   * Get specific HS code details.
   *
   * @param {string} hsCode - 6-digit numeric HS code
   * @returns {Promise<Object>}
   */
  async getHSCode(hsCode) {
    if (!hsCode || !String(hsCode).trim()) {
      throw new Error('Harmonized System code is required');
    }
    const cleanCode = String(hsCode).trim().replace(/\./g, '');
    const response = await api.get(`${BASE_URL}/hs-codes/${encodeURIComponent(cleanCode)}`);
    return response?.data || response;
  },

  /**
   * Retrieve synchronization health and status for all MSC referential datasets.
   *
   * @returns {Promise<{carrier: string, sync: Array}>}
   */
  async getSyncStatus() {
    const response = await api.get(`${BASE_URL}/sync-status`);
    const data = response?.data || response;
    return {
      carrier: data?.carrier || 'MSC',
      sync: Array.isArray(data?.sync) ? data.sync : [],
    };
  },

  /**
   * Aggregates summary counts and sync statuses across all 4 datasets for overview cards.
   *
   * @returns {Promise<{activitiesCount: number, vesselsCount: number, unlocodesCount: number, hsCodesCount: number, syncStatus: Array}>}
   */
  async getOverviewStats() {
    try {
      const [actRes, vesRes, unRes, hsRes, syncRes] = await Promise.allSettled([
        this.getEquipmentActivities({ limit: 1 }),
        this.searchVessels({ limit: 1 }),
        this.searchUNLocations({ limit: 1 }),
        this.searchHSCodes({ limit: 1 }),
        this.getSyncStatus(),
      ]);

      return {
        activitiesCount: actRes.status === 'fulfilled' ? actRes.value.total : 0,
        vesselsCount: vesRes.status === 'fulfilled' ? vesRes.value.total : 0,
        unlocodesCount: unRes.status === 'fulfilled' ? unRes.value.total : 0,
        hsCodesCount: hsRes.status === 'fulfilled' ? hsRes.value.total : 0,
        syncStatus: syncRes.status === 'fulfilled' ? syncRes.value.sync : [],
      };
    } catch (err) {
      console.warn('Failed to load full referential overview stats:', err);
      return {
        activitiesCount: 0,
        vesselsCount: 0,
        unlocodesCount: 0,
        hsCodesCount: 0,
        syncStatus: [],
      };
    }
  },
};

export default mscReferentialService;

