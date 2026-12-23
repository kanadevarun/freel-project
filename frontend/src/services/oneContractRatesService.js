import api from './api';

/**
 * oneContractRatesService.js
 *
 * Dedicated frontend API client service for ONE Contract Rate API (OpenAPI v1.3.0).
 * All requests route through LogisticsHQ's internal backend endpoints:
 *   - POST /api/v1/carriers/one/contract-rates/search
 *   - GET  /api/v1/carriers/one/contract-rates
 *   - GET  /api/v1/carriers/one/contract-rates/:rateId
 *   - GET  /api/v1/carriers/one/contract-rates/inquiry/:inquiryId
 *
 * Direct browser calls to external ONE endpoints are strictly forbidden.
 */

const BASE_URL = '/api/v1/carriers/one/contract-rates';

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
 * Service methods for interacting with ONE Contract Rates internal backend.
 */
export const oneContractRatesService = {
  /**
   * Search for ONE contract rates via internal carrier adapter.
   *
   * @param {Object} query
   * @param {string} query.porCode - Mandatory UN/LOCODE for Place of Receipt (e.g. SGSIN)
   * @param {string} query.delCode - Mandatory UN/LOCODE for Place of Delivery (e.g. USLAX)
   * @param {string} query.receiveTerm - Mandatory receipt term ('CY' | 'DOOR')
   * @param {string} query.deliveryTerm - Mandatory delivery term ('CY' | 'DOOR')
   * @param {string} query.effectiveDate - Mandatory date formatted YYYY-MM-DD
   * @param {string} query.cargoType - Mandatory cargo type (e.g. 'GC', 'RF', 'DR')
   * @param {string[]|string} query.containerSize - Mandatory container size slice (e.g. ['D2', 'D4', 'D5'])
   * @param {string} [query.polCode] - Optional UN/LOCODE for Port of Loading
   * @param {string} [query.podCode] - Optional UN/LOCODE for Port of Discharge
   * @param {string} [query.expirationDate] - Optional expiration date YYYY-MM-DD
   * @param {string} [query.contractNumber] - Optional contract number
   * @param {string} [query.commodity] - Optional commodity name
   * @param {string} [query.commodityCode] - Optional commodity code
   * @param {string} [query.namedAccountCustomer] - Optional named account customer
   * @param {string|number} [query.amendment] - Optional amendment
   * @param {boolean} [query.persist=true] - Whether to persist retrieved rates to DB
   * @param {boolean} [query.bypassCache=false] - Whether to bypass memory cache
   * @returns {Promise<{result: Object, savedRecords: Array}>}
   */
  async searchRates({
    porCode,
    delCode,
    receiveTerm = 'CY',
    deliveryTerm = 'CY',
    effectiveDate,
    cargoType = 'GC',
    containerSize = ['D2', 'D4', 'D5'],
    polCode,
    podCode,
    expirationDate,
    contractNumber,
    commodity,
    commodityCode,
    namedAccountCustomer,
    amendment,
    persist = true,
    bypassCache = false,
  } = {}) {
    const trimmedPor = String(porCode || '').trim().toUpperCase();
    const trimmedDel = String(delCode || '').trim().toUpperCase();
    const trimmedRec = String(receiveTerm || 'CY').trim().toUpperCase();
    const trimmedDelivery = String(deliveryTerm || 'CY').trim().toUpperCase();
    const trimmedEff = String(effectiveDate || '').trim();
    const trimmedCargo = String(cargoType || 'GC').trim().toUpperCase();

    if (!trimmedPor) {
      throw new Error('Place of Receipt (porCode) is required.');
    }
    if (!trimmedDel) {
      throw new Error('Place of Delivery (delCode) is required.');
    }
    if (!trimmedEff) {
      throw new Error('Effective Date (effectiveDate) is required.');
    }

    const sizes = Array.isArray(containerSize)
      ? containerSize
      : typeof containerSize === 'string' && containerSize.trim()
        ? containerSize.split(',').map((s) => s.trim().toUpperCase()).filter(Boolean)
        : ['D2', 'D4', 'D5'];

    if (sizes.length === 0) {
      throw new Error('At least one container size (e.g. D2, D4, D5) must be selected.');
    }

    const payload = {
      porCode: trimmedPor,
      delCode: trimmedDel,
      receiveTerm: trimmedRec,
      deliveryTerm: trimmedDelivery,
      effectiveDate: trimmedEff,
      cargoType: trimmedCargo,
      containerSize: sizes,
      persist: Boolean(persist),
      bypassCache: Boolean(bypassCache),
    };

    if (polCode && String(polCode).trim()) payload.polCode = String(polCode).trim().toUpperCase();
    if (podCode && String(podCode).trim()) payload.podCode = String(podCode).trim().toUpperCase();
    if (expirationDate && String(expirationDate).trim()) payload.expirationDate = String(expirationDate).trim();
    if (contractNumber && String(contractNumber).trim()) payload.contractNumber = String(contractNumber).trim();
    if (commodity && String(commodity).trim()) payload.commodity = String(commodity).trim();
    if (commodityCode && String(commodityCode).trim()) payload.commodityCode = String(commodityCode).trim();
    if (namedAccountCustomer && String(namedAccountCustomer).trim()) payload.namedAccountCustomer = String(namedAccountCustomer).trim();
    if (amendment !== undefined && amendment !== null && String(amendment).trim() !== '') {
      payload.amendment = amendment;
    }

    return api.post(`${BASE_URL}/search`, payload);
  },

  /**
   * List saved ONE contract rate records with pagination and filters.
   *
   * @param {Object} filter
   * @param {string} [filter.contractNumber]
   * @param {string} [filter.placeOfReceipt]
   * @param {string} [filter.placeOfDelivery]
   * @param {string} [filter.inquiryId]
   * @param {boolean} [filter.activeOnly]
   * @param {number} [filter.limit=20]
   * @param {number} [filter.offset=0]
   * @returns {Promise<{items: Array, total: number, limit: number, offset: number}>}
   */
  async listSavedRates(filter = {}) {
    const qs = buildQueryString({
      contractNumber: filter.contractNumber,
      placeOfReceipt: filter.placeOfReceipt,
      placeOfDelivery: filter.placeOfDelivery,
      inquiryId: filter.inquiryId,
      activeOnly: filter.activeOnly ? 'true' : undefined,
      limit: filter.limit || 20,
      offset: filter.offset || 0,
    });
    return api.get(`${BASE_URL}${qs}`);
  },

  /**
   * Retrieve full details, surcharges, and arbitraries for a saved ONE contract rate record.
   *
   * @param {number|string} rateId
   * @returns {Promise<Object>}
   */
  async getRateById(rateId) {
    if (!rateId) {
      throw new Error('Rate ID is required.');
    }
    return api.get(`${BASE_URL}/${rateId}`);
  },

  /**
   * Retrieve all rate records associated with an inquiry batch ID.
   *
   * @param {string} inquiryId
   * @returns {Promise<Array>}
   */
  async getRatesByInquiry(inquiryId) {
    const trimmed = String(inquiryId || '').trim();
    if (!trimmed) {
      throw new Error('Inquiry ID is required.');
    }
    return api.get(`${BASE_URL}/inquiry/${encodeURIComponent(trimmed)}`);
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
  return `${currency} ${num.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
}

/**
 * Format ISO or YYYY-MM-DD date string for clean UI display.
 */
export function formatContractDate(dateStr) {
  if (!dateStr) return '—';
  try {
    const parts = String(dateStr).split('T')[0].split('-');
    if (parts.length === 3) {
      const year = parseInt(parts[0], 10);
      const month = parseInt(parts[1], 10) - 1;
      const day = parseInt(parts[2], 10);
      const d = new Date(Date.UTC(year, month, day));
      return d.toLocaleDateString('en-US', {
        year: 'numeric',
        month: 'short',
        day: 'numeric',
        timeZone: 'UTC',
      });
    }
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
 * Common container size definitions and labels for ONE rates.
 */
export const CONTAINER_SIZE_OPTIONS = [
  { value: 'D2', label: "20' Standard Dry (20GP / D2)", teus: 1 },
  { value: 'D4', label: "40' Standard Dry (40GP / D4)", teus: 2 },
  { value: 'D5', label: "40' High Cube Dry (40HC / D5)", teus: 2 },
  { value: 'R2', label: "20' Reefer (20RF / R2)", teus: 1 },
  { value: 'R5', label: "40' High Cube Reefer (40HR / R5)", teus: 2 },
  { value: 'O2', label: "20' Open Top (O2)", teus: 1 },
  { value: 'O4', label: "40' Open Top (O4)", teus: 2 },
  { value: 'F2', label: "20' Flat Rack (F2)", teus: 1 },
  { value: 'F4', label: "40' Flat Rack (F4)", teus: 2 },
];

/**
 * Terminal handling and delivery terms per ONE specification.
 */
export const RECEIVE_DELIVERY_TERMS = [
  { value: 'CY', label: 'CY — Container Yard (Port to Port)' },
  { value: 'DOOR', label: 'DOOR — Merchant Premise (Store Door)' },
];

/**
 * Cargo types per ONE specification.
 */
export const CARGO_TYPES = [
  { value: 'GC', label: 'GC — General Cargo' },
  { value: 'RF', label: 'RF — Refrigerated Cargo' },
  { value: 'DG', label: 'DG — Dangerous / Hazardous Goods' },
];

export default oneContractRatesService;

