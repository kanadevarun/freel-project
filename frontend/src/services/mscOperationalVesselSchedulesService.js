import api from './api';

/**
 * mscOperationalVesselSchedulesService.js
 *
 * Frontend API client service for MSC DCSA Operational Vessel Schedules (v1.0 / v3.0).
 * All requests route through LogisticsHQ's internal backend endpoints:
 *   - GET /api/carriers/msc/operational-vessel-schedules
 *
 * CRITICAL CONTRACT REQUIREMENT:
 * When a cursor is provided, it must be the ONLY query parameter sent to the backend.
 * Never combine cursor with vesselName, vesselIMONumber, dates, service codes, or limit.
 */

const BASE_URL = '/api/carriers/msc/operational-vessel-schedules';

/**
 * Build query string strictly adhering to MSC cursor isolation rules:
 * - When cursor is supplied, cursor is the SOLE parameter.
 * - Otherwise, serialize allowed search filters.
 */
function buildQueryString(params = {}) {
  const searchParams = new URLSearchParams();

  // Strict cursor-only contract
  if (params.cursor && String(params.cursor).trim() !== '') {
    searchParams.set('cursor', String(params.cursor).trim());
    return `?${searchParams.toString()}`;
  }

  // Initial search filters
  const allowedKeys = [
    'vesselIMONumber',
    'vesselName',
    'carrierServiceCode',
    'universalServiceReference',
    'startDate',
    'endDate',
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
 * Normalizes hierarchical response from LogisticsHQ / MSC
 */
function normalizeOperationalResult(res) {
  if (!res) {
    return {
      carrier_scac: 'MSCU',
      schedules: [],
      total_schedules: 0,
      next_page_cursor: '',
      has_more: false,
      queried_at: new Date().toISOString(),
    };
  }

  const rawSchedules = Array.isArray(res.schedules) ? res.schedules : [];
  const normalizedSchedules = rawSchedules.map((svc) => {
    const rawVessels = Array.isArray(svc.vesselSchedules) ? svc.vesselSchedules : [];
    const normalizedVessels = rawVessels.map((vessel) => {
      const rawCalls = Array.isArray(vessel.transportCalls) ? vessel.transportCalls : [];
      const normalizedCalls = rawCalls.map((call) => {
        const rawTimestamps = Array.isArray(call.timestamps) ? call.timestamps : [];
        const rawStatusCodes = Array.isArray(call.statusCodes) ? call.statusCodes : [];

        const loc = call.location || {};
        const normalizedLocation = {
          locationName: loc.locationName || '',
          locationType: loc.locationType || 'PORT',
          UNLocationCode: loc.UNLocationCode || loc.unLocationCode || '',
          facilitySMDGLocationCode: loc.facilitySMDGLocationCode || loc.facilitySMDGCode || '',
        };

        const normalizedTimestamps = rawTimestamps.map((ts) => ({
          eventTypeCode: ts.eventTypeCode || '',
          eventClassifierCode: ts.eventClassifierCode || '',
          eventDateTime: ts.eventDateTime || '',
          delayReasonCodes: Array.isArray(ts.delayReasonCodes) ? ts.delayReasonCodes : [],
          changeRemark: ts.changeRemark || '',
        }));

        return {
          portVisitReference: call.portVisitReference || '',
          transportCallReference: call.transportCallReference || '',
          carrierImportVoyageNumber: call.carrierImportVoyageNumber || '',
          carrierExportVoyageNumber: call.carrierExportVoyageNumber || '',
          universalImportVoyageReference: call.universalImportVoyageReference || '',
          universalExportVoyageReference: call.universalExportVoyageReference || '',
          location: normalizedLocation,
          statusCodes: rawStatusCodes,
          timestamps: normalizedTimestamps,
        };
      });

      return {
        vesselOperatorSMDGLinerCode: vessel.vesselOperatorSMDGLinerCode || 'MSCU',
        vesselIMONumber: vessel.vesselIMONumber || '',
        mmsiNumber: vessel.mmsiNumber || '',
        vesselName: vessel.vesselName || '',
        vesselCallSign: vessel.vesselCallSign || '',
        isDummyVessel: Boolean(vessel.isDummyVessel),
        transportCalls: normalizedCalls,
      };
    });

    return {
      carrierServiceName: svc.carrierServiceName || '',
      carrierServiceCode: svc.carrierServiceCode || '',
      universalServiceReference: svc.universalServiceReference || '',
      vesselSchedules: normalizedVessels,
    };
  });

  return {
    carrier_scac: res.carrier_scac || res.carrierSCAC || 'MSCU',
    schedules: normalizedSchedules,
    total_schedules: res.total_schedules || normalizedSchedules.length,
    next_page_cursor: res.next_page_cursor || res.NextPageCursor || '',
    has_more: Boolean(res.has_more || res.HasMore || res.next_page_cursor),
    queried_at: res.queried_at || new Date().toISOString(),
  };
}

export const mscOperationalVesselSchedulesService = {
  /**
   * Search MSC Operational Vessel Schedules
   * @param {Object} params - Query filters (vesselIMONumber, vesselName, etc.) or { cursor }
   * @returns {Promise<Object>} Normalized Operational Schedules Result
   */
  async searchOperationalSchedules(params = {}) {
    const qs = buildQueryString(params);
    const res = await api.get(`${BASE_URL}${qs}`);
    const data = res?.data !== undefined && res?.data !== null ? res.data : res;
    return normalizeOperationalResult(data);
  },

  /**
   * Helper to format RFC3339 timestamps for human reading while preserving timezone
   */
  formatTimestampWithTimezone(dateStr) {
    if (!dateStr) return { formatted: 'N/A', original: '', timezone: '' };
    try {
      const d = new Date(dateStr);
      if (isNaN(d.getTime())) return { formatted: dateStr, original: dateStr, timezone: '' };

      // Extract offset from original string (e.g. +02:00 or Z)
      let tzMatch = dateStr.match(/([+-]\d{2}:\d{2}|Z)$/);
      const tzString = tzMatch ? tzMatch[1] : 'UTC';

      const formatted = d.toLocaleDateString('en-GB', {
        day: '2-digit',
        month: 'short',
        year: 'numeric',
        hour: '2-digit',
        minute: '2-digit',
      });

      return {
        formatted,
        original: dateStr,
        timezone: tzString === 'Z' ? 'UTC (Z)' : `UTC${tzString}`,
      };
    } catch {
      return { formatted: dateStr, original: dateStr, timezone: '' };
    }
  },
};

export default mscOperationalVesselSchedulesService;
