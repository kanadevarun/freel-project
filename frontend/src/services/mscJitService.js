import api from './api';

/**
 * mscJitService.js
 *
 * Frontend API client service for MSC DCSA Just-in-Time (JIT) Port Call API (v1.0).
 * All requests route through LogisticsHQ's internal backend endpoints:
 *   - GET  /api/v1/carriers/msc/jit/events
 *   - GET  /api/v1/carriers/msc/jit/ports/:unLocationCode/latest
 *   - POST /api/v1/carriers/msc/jit/timestamps
 *   - GET  /api/v1/carriers/msc/jit/submissions
 *   - GET  /api/v1/carriers/msc/jit/submissions/:id
 *
 * CRITICAL CONTRACT REQUIREMENT:
 * When a cursor is provided, it must be the ONLY query parameter sent to the backend.
 * Never combine cursor with vesselImoNumber, unLocationCode, dates, or limit.
 */

const BASE_URL = '/api/v1/carriers/msc/jit';

/**
 * Build query string strictly adhering to MSC cursor isolation rules:
 * - When cursor is supplied, cursor is the SOLE parameter.
 * - Otherwise, serialize allowed search filters.
 */
export function buildJitQueryString(params = {}) {
  const searchParams = new URLSearchParams();

  // Strict cursor-only contract
  if (params.cursor && String(params.cursor).trim() !== '') {
    searchParams.set('cursor', String(params.cursor).trim());
    return `?${searchParams.toString()}`;
  }

  // Initial search filters
  const allowedKeys = [
    'transportCallId',
    'vesselImoNumber',
    'carrierExportVoyageNumber',
    'carrierServiceCode',
    'unLocationCode',
    'operationsEventTypeCode',
    'eventCreatedDateTime',
    'eventClassifierCode',
    'limit',
  ];

  allowedKeys.forEach((key) => {
    const val = params[key];
    if (val !== undefined && val !== null && String(val).trim() !== '') {
      searchParams.set(key, String(val).trim());
    }
  });

  const qs = searchParams.toString();
  return qs ? `?${qs}` : '';
}

/**
 * Standard DCSA code mappings for display in UI
 */
export const OPERATIONS_EVENT_TYPES = {
  ARRI: { code: 'ARRI', label: 'Arrival', description: 'Vessel arrived at milestone position' },
  DEPA: { code: 'DEPA', label: 'Departure', description: 'Vessel departed from milestone position' },
  STRT: { code: 'STRT', label: 'Start Operations', description: 'Cargo or marine operations commenced' },
  CMPL: { code: 'CMPL', label: 'Complete Operations', description: 'Cargo or marine operations finished' },
};

export const EVENT_CLASSIFIERS = {
  ACT: { code: 'ACT', label: 'Actual', badgeClass: 'badge-actual', description: 'Event has occurred' },
  EST: { code: 'EST', label: 'Estimated', badgeClass: 'badge-estimated', description: 'Predicted milestone based on current speed/conditions' },
  PLN: { code: 'PLN', label: 'Planned', badgeClass: 'badge-planned', description: 'Scheduled per liner service voyage plan' },
  REQ: { code: 'REQ', label: 'Requested', badgeClass: 'badge-requested', description: 'Target milestone requested by port/terminal' },
};

export const FACILITY_TYPES = {
  BRTH: { code: 'BRTH', label: 'Berth', description: 'Marine quay / berth' },
  PBTH: { code: 'PBTH', label: 'Pilot Boarding Place', description: 'Harbor pilot boarding station' },
  ANCH: { code: 'ANCH', label: 'Anchorage', description: 'Designated port anchorage grounds' },
  PILV: { code: 'PILV', label: 'Pilot Vessel', description: 'Pilot vessel rendezvous' },
};

export const PORT_CALL_PHASES = {
  INBD: 'Inbound Phase',
  ALNG: 'Alongside Phase',
  SHFT: 'Shifting Phase',
  OUBD: 'Outbound Phase',
};

export const PORT_CALL_SERVICES = {
  PILO: 'Pilotage',
  TOWG: 'Towage (Tugs)',
  MOOR: 'Mooring Lines',
  LASH: 'Container Lashing',
  BUNK: 'Bunkering (Fuel)',
  WSTE: 'Waste Disposal',
  SLOP: 'Slops Collection',
  WATE: 'Potable Fresh Water',
};

export const DELAY_REASONS = {
  WEA: 'Adverse Weather / Swell',
  CON: 'Port / Berth Congestion',
  TEC: 'Technical / Engine Issues',
  LAB: 'Labor Shortage / Strike',
  ACC: 'Maritime Accident',
  NAV: 'Navigational Restriction / Channel Draught',
  OTH: 'Other Operational Delay',
};

/**
 * Normalizes JIT events result from LogisticsHQ / MSC
 */
export function normalizeJitEventsResult(res) {
  if (!res) {
    return {
      header: {
        eventsCount: 0,
        currentPage: 0,
        nextPage: null,
        prevPage: null,
      },
      berthEvents: [],
      total_events: 0,
      queried_at: new Date().toISOString(),
    };
  }

  const rawHeader = res.header || {};
  const rawEvents = Array.isArray(res.berthEvents) ? res.berthEvents : [];

  const normalizedHeader = {
    apiVersion: rawHeader.apiVersion || '1.0',
    currentPage: rawHeader.currentPage !== undefined && rawHeader.currentPage !== null ? Number(rawHeader.currentPage) : 0,
    nextPage: rawHeader.nextPage !== undefined && rawHeader.nextPage !== null ? Number(rawHeader.nextPage) : null,
    prevPage: rawHeader.prevPage !== undefined && rawHeader.prevPage !== null ? Number(rawHeader.prevPage) : null,
    lastPage: rawHeader.lastPage !== undefined && rawHeader.lastPage !== null ? Number(rawHeader.lastPage) : null,
    firstPage: rawHeader.firstPage !== undefined && rawHeader.firstPage !== null ? Number(rawHeader.firstPage) : null,
    eventsCount: rawHeader.eventsCount !== undefined && rawHeader.eventsCount !== null ? Number(rawHeader.eventsCount) : rawEvents.length,
  };

  const normalizedEvents = rawEvents.map((event) => {
    const loc = event.eventLocation || {};
    const tc = event.transportCall || {};
    const vessel = tc.vessel || {};
    const msc = event.extensionsMsc || {};

    return {
      eventId: event.eventId || '',
      eventCreatedDateTime: event.eventCreatedDateTime || '',
      eventType: event.eventType || 'OPERATIONS',
      eventClassifierCode: event.eventClassifierCode || 'EST',
      eventDateTime: event.eventDateTime || '',
      operationsEventTypeCode: event.operationsEventTypeCode || '',
      publisher: event.publisher || null,
      publisherRole: event.publisherRole || '',
      eventLocation: {
        locationName: loc.locationName || '',
        locationType: loc.locationType || 'PORT',
        UNLocationCode: loc.UNLocationCode || loc.unLocationCode || '',
        facilitySMDGCode: loc.facilitySMDGCode || loc.facilitySMDGLocationCode || '',
        facilityTypeCode: loc.facilityTypeCode || '',
        berthLocation: loc.berthLocation || '',
      },
      portCallServiceTypeCode: event.portCallServiceTypeCode || '',
      portCallPhaseTypeCode: event.portCallPhaseTypeCode || '',
      facilityTypeCode: event.facilityTypeCode || '',
      delayReasonCode: event.delayReasonCode || '',
      remark: event.remark || '',
      transportCall: {
        transportCallID: tc.transportCallID || '',
        transportCallReference: tc.transportCallReference || '',
        portVisitReference: tc.portVisitReference || '',
        carrierServiceCode: tc.carrierServiceCode || '',
        carrierExportVoyageNumber: tc.carrierExportVoyageNumber || '',
        carrierImportVoyageNumber: tc.carrierImportVoyageNumber || '',
        transportCallSequenceNumber: tc.transportCallSequenceNumber || null,
        modeOfTransport: tc.modeOfTransport || 'VESSEL',
        vessel: {
          vesselIMONumber: vessel.vesselIMONumber || '',
          vesselName: vessel.vesselName || '',
          vesselFlag: vessel.vesselFlag || '',
          vesselCallSign: vessel.vesselCallSign || '',
        },
      },
      vesselPosition: event.vesselPosition || null,
      milesToDestinationPort: event.milesToDestinationPort !== undefined ? event.milesToDestinationPort : null,
      vesselDraft: event.vesselDraft !== undefined ? event.vesselDraft : null,
      vesselDraftUnit: event.vesselDraftUnit || 'MTR',
      extensionsMsc: {
        ucId: msc.ucId !== undefined ? msc.ucId : null,
        routing: msc.routing || null,
        move: msc.move || null,
        terminal: msc.terminal || null,
        operatedBy: msc.operatedBy || null,
        pilotOnBoardTimeStamp: msc.pilotOnBoardTimeStamp || null,
        service: msc.service || null,
        callStatus: msc.callStatus || null,
        vesselDraft: msc.vesselDraft || null,
        optionnalFields: msc.optionnalFields || null,
        isFakeCall: Boolean(msc.isFakeCall),
      },
    };
  });

  return {
    header: normalizedHeader,
    berthEvents: normalizedEvents,
    total_events: normalizedHeader.eventsCount,
    queried_at: res.retrieved_at || new Date().toISOString(),
  };
}

/**
 * Format timestamp while preserving original timezone offset.
 * Example: "2026-10-15T08:00:00+02:00" -> { formatted: "15 Oct 2026, 08:00", timezone: "UTC+02:00", original: "..." }
 */
export function formatTimestampWithTimezone(dateStr) {
  if (!dateStr || typeof dateStr !== 'string') {
    return { formatted: '—', timezone: '', original: '' };
  }

  const clean = dateStr.trim();
  let timezoneStr = 'UTC (Z)';

  // Check offset pattern (+02:00, -05:00, Z)
  const offsetMatch = clean.match(/([+-]\d{2}:\d{2})$/);
  if (offsetMatch) {
    timezoneStr = `UTC${offsetMatch[1]}`;
  } else if (clean.endsWith('Z')) {
    timezoneStr = 'UTC (Z)';
  }

  try {
    const d = new Date(clean);
    if (isNaN(d.getTime())) {
      return { formatted: clean, timezone: '', original: clean };
    }

    // Format human readable: "15 Oct 2026, 08:00"
    const day = String(d.getUTCDate()).padStart(2, '0');
    const months = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
    const month = months[d.getUTCMonth()];
    const year = d.getUTCFullYear();
    const hours = String(d.getUTCHours()).padStart(2, '0');
    const mins = String(d.getUTCMinutes()).padStart(2, '0');

    // If offset exists, show original time part if readable
    const timeMatch = clean.match(/T(\d{2}:\d{2})/);
    const displayTime = timeMatch ? timeMatch[1] : `${hours}:${mins}`;

    return {
      formatted: `${day} ${month} ${year}, ${displayTime}`,
      timezone: timezoneStr,
      original: clean,
    };
  } catch {
    return { formatted: clean, timezone: '', original: clean };
  }
}

export const mscJitService = {
  /**
   * Search JIT Events
   * @param {Object} params - Query filters or { cursor }
   * @returns {Promise<Object>} Normalized JIT Events Result
   */
  async getEvents(params = {}) {
    const qs = buildJitQueryString(params);
    const res = await api.get(`${BASE_URL}/events${qs}`);
    const data = res?.data !== undefined && res?.data !== null ? res.data : res;
    return normalizeJitEventsResult(data);
  },

  /**
   * Get Latest JIT Events for a specific port
   * @param {string} unLocationCode - 5-char UN/LOCODE (e.g. BEANR)
   * @param {Object} params - Query params { cursor, limit }
   */
  async getLatestEventsByPort(unLocationCode, params = {}) {
    if (!unLocationCode || String(unLocationCode).trim() === '') {
      throw new Error('UN Location Code is required to fetch latest port events.');
    }
    const loc = String(unLocationCode).trim().toUpperCase();
    const searchParams = new URLSearchParams();
    if (params.cursor && String(params.cursor).trim() !== '') {
      searchParams.set('cursor', String(params.cursor).trim());
    } else if (params.limit) {
      searchParams.set('limit', String(params.limit).trim());
    }
    const qs = searchParams.toString() ? `?${searchParams.toString()}` : '';

    const res = await api.get(`${BASE_URL}/ports/${encodeURIComponent(loc)}/latest${qs}`);
    const data = res?.data !== undefined && res?.data !== null ? res.data : res;
    return normalizeJitEventsResult(data);
  },

  /**
   * Submit an operational timestamp to MSC JIT gateway
   * @param {Object} payload - SubmitJitTimestampRequest
   */
  async submitTimestamp(payload) {
    const res = await api.post(`${BASE_URL}/timestamps`, payload);
    const data = res?.data !== undefined && res?.data !== null ? res.data : res;
    return data;
  },

  /**
   * List historical timestamp submissions for the organization
   * @param {Object} params - { limit, offset }
   */
  async getSubmissions(params = {}) {
    const searchParams = new URLSearchParams();
    if (params.limit) searchParams.set('limit', String(params.limit));
    if (params.offset) searchParams.set('offset', String(params.offset));
    const qs = searchParams.toString() ? `?${searchParams.toString()}` : '';

    const res = await api.get(`${BASE_URL}/submissions${qs}`);
    const data = res?.data !== undefined && res?.data !== null ? res.data : res;
    return {
      items: Array.isArray(data?.items) ? data.items : (Array.isArray(data) ? data : []),
      total: data?.total !== undefined ? Number(data.total) : (Array.isArray(data) ? data.length : 0),
      limit: data?.limit || params.limit || 20,
      offset: data?.offset || params.offset || 0,
    };
  },

  /**
   * Get single timestamp submission by ID
   * @param {number|string} id - Submission ID
   */
  async getSubmissionById(id) {
    const res = await api.get(`${BASE_URL}/submissions/${encodeURIComponent(id)}`);
    return res?.data !== undefined && res?.data !== null ? res.data : res;
  },

  formatTimestampWithTimezone,
  OPERATIONS_EVENT_TYPES,
  EVENT_CLASSIFIERS,
  FACILITY_TYPES,
  PORT_CALL_PHASES,
  PORT_CALL_SERVICES,
  DELAY_REASONS,
};

export default mscJitService;

