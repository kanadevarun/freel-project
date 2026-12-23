import api from './api';

/**
 * mscContractRatesService.js
 *
 * Dedicated frontend API client service for MSC Rate Integration API (Contract Rates).
 * All requests route through LogisticsHQ's internal backend endpoints:
 *   - POST /api/v1/carriers/msc/contract-rates/search
 *   - GET  /api/v1/carriers/msc/contract-rates
 *   - GET  /api/v1/carriers/msc/contract-rates/:offerId
 *   - GET  /api/v1/carriers/msc/contract-rates/offers/:offerReference/versions
 *
 * Direct calls to external MSC carrier APIs from the browser are strictly forbidden.
 */

const BASE_URL = '/api/v1/carriers/msc/contract-rates';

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
 * Service methods for interacting with MSC Contract Rates internal backend.
 */
export const mscContractRatesService = {
  /**
   * Search for MSC contract rates via internal carrier adapter.
   *
   * @param {Object} query
   * @param {string} query.offer_reference - Mandatory MSC offer reference (e.g. FYKWYM47X.00004)
   * @param {string} query.rate_holder_code - Mandatory MSC rate holder code (e.g. MSC12345)
   * @param {string} query.reason - Mandatory search reason (e.g. RateInquiry, BookingQuote)
   * @param {boolean} [query.persist=true] - Whether to persist retrieved offer to DB
   * @param {boolean} [query.bypass_cache=false] - Whether to bypass memory cache
   * @returns {Promise<{result: Object, savedRecord: Object}>}
   */
  async searchRates({
    offer_reference,
    rate_holder_code,
    reason,
    persist = true,
    bypass_cache = false,
  } = {}) {
    const trimmedRef = String(offer_reference || '').trim();
    const trimmedHolder = String(rate_holder_code || '').trim();
    const trimmedReason = String(reason || '').trim();

    if (!trimmedRef) {
      throw new Error('Offer Reference is mandatory and cannot be empty.');
    }
    if (!trimmedHolder) {
      throw new Error('Rate Holder Code is mandatory and cannot be empty.');
    }
    if (!trimmedReason) {
      throw new Error('Reason is mandatory and cannot be empty.');
    }

    const payload = {
      offerReference: trimmedRef,
      offer_reference: trimmedRef,
      rateHolderCode: trimmedHolder,
      rate_holder_code: trimmedHolder,
      reason: trimmedReason,
      persist: Boolean(persist),
      bypassCache: Boolean(bypass_cache),
      bypass_cache: Boolean(bypass_cache),
    };

    return api.post(`${BASE_URL}/search`, payload);
  },

  /**
   * List persisted contract rate offers with pagination and filters.
   *
   * @param {Object} filter
   * @param {string} [filter.offerReference]
   * @param {string} [filter.rateHolderCode]
   * @param {string} [filter.search]
   * @param {number} [filter.limit=20]
   * @param {number} [filter.offset=0]
   * @returns {Promise<{items: Array, total: number, limit: number, offset: number}>}
   */
  async listSavedOffers(filter = {}) {
    const qs = buildQueryString({
      offerReference: filter.offerReference,
      rateHolderCode: filter.rateHolderCode,
      search: filter.search,
      limit: filter.limit || 20,
      offset: filter.offset || 0,
    });
    return api.get(`${BASE_URL}${qs}`);
  },

  /**
   * Retrieve full details and normalized charges for a saved contract rate offer.
   *
   * @param {number|string} offerId
   * @returns {Promise<{offer: Object, charges: Array}>}
   */
  async getOfferById(offerId) {
    if (!offerId) {
      throw new Error('Offer ID is required.');
    }
    return api.get(`${BASE_URL}/${offerId}`);
  },

  /**
   * List all historical versions of an offer reference.
   *
   * @param {string} offerReference
   * @returns {Promise<Array>}
   */
  async listOfferVersions(offerReference) {
    const trimmed = String(offerReference || '').trim();
    if (!trimmed) {
      throw new Error('Offer Reference is required.');
    }
    return api.get(`${BASE_URL}/offers/${encodeURIComponent(trimmed)}/versions`);
  },
};

/**
 * Format currency amount with precision preservation without mixed-currency rounding.
 */
export function formatCurrencyAmount(amount, currency = 'USD') {
  if (amount === undefined || amount === null || isNaN(Number(amount))) {
    return '—';
  }
  const num = Number(amount);
  return `${currency} ${num.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 4 })}`;
}

/**
 * Format ISO datetime string for clean UI display.
 */
export function formatContractDate(dateStr) {
  if (!dateStr) return '—';
  try {
    const d = new Date(dateStr);
    if (isNaN(d.getTime())) return dateStr;
    return d.toLocaleDateString('en-US', {
      year: 'numeric',
      month: 'short',
      day: 'numeric',
      timeZone: 'UTC',
    });
  } catch {
    return dateStr;
  }
}

/**
 * Display badges / descriptions for applicability
 */
export const APPLICABILITY_TYPES = {
  AsFreight: { label: 'As Freight', className: 'badge-freight' },
  AtOrigin: { label: 'At Origin', className: 'badge-origin' },
  AtDestination: { label: 'At Destination', className: 'badge-destination' },
};

export const FREIGHT_APPLICABILITY_TYPES = {
  InclusiveOf: { label: 'Inclusive', className: 'badge-inclusive' },
  SubjectTo: { label: 'Subject To', className: 'badge-subject-to' },
};

export default mscContractRatesService;

