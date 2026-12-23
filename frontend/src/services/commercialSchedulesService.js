import api from './api';

/**
 * commercialSchedulesService.js
 *
 * Dedicated multi-carrier frontend API client service for DCSA Commercial Schedules.
 * Supported Carriers:
 *   - ONE (Ocean Network Express) - DCSA CS v1.0.0 (OpenAPI 3.0.3 v1.0.9)
 *   - MSC (Mediterranean Shipping Company) - DCSA CS v1.0.3
 *
 * All requests route through LogisticsHQ's internal backend endpoints:
 *   - GET  /api/v1/carriers/{carrier}/commercial-schedules/routes
 *   - GET  /api/v1/carriers/{carrier}/commercial-schedules/vessels
 *   - GET  /api/v1/carriers/{carrier}/commercial-schedules/ports
 *   - GET  /api/v1/carriers/{carrier}/commercial-schedules/sync-status
 *   - POST /api/v1/carriers/{carrier}/commercial-schedules/sync
 *   - GET  /api/v1/carriers/{carrier}/commercial-schedules/routes/persisted
 *   - GET  /api/v1/carriers/{carrier}/commercial-schedules/ports/persisted
 *   - GET  /api/v1/carriers/{carrier}/commercial-schedules/vessels/persisted
 *
 * Direct calls to external carrier APIs from the browser are strictly forbidden.
 */

const getBaseUrl = (carrier = 'one') => {
  const c = String(carrier || 'one').trim().toLowerCase();
  return `/api/v1/carriers/${c}/commercial-schedules`;
};

/**
 * Clean and serialize query parameters, omitting undefined, null, or empty strings.
 */
export function buildQueryString(params = {}) {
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
 * Normalizes a Point-to-Point Route Solution to standard DCSA representation.
 */
export function normalizeRouteSolution(sol) {
  if (!sol) return sol;
  const originLocode = sol.placeOfReceipt?.location?.UNLocationCode ||
                       sol.placeOfReceipt?.location?.unLocationCode ||
                       sol.place_of_receipt?.location?.un_location_code ||
                       sol.legs?.[0]?.departure?.location?.UNLocationCode ||
                       sol.legs?.[0]?.transport_call?.un_location_code || '';
  const originName = sol.placeOfReceipt?.location?.locationName ||
                     sol.place_of_receipt?.location?.location_name ||
                     sol.legs?.[0]?.departure?.location?.locationName || '';

  const destLocode = sol.placeOfDelivery?.location?.UNLocationCode ||
                     sol.placeOfDelivery?.location?.unLocationCode ||
                     sol.place_of_delivery?.location?.un_location_code ||
                     sol.legs?.[sol.legs?.length - 1]?.arrival?.location?.UNLocationCode ||
                     sol.legs?.[sol.legs?.length - 1]?.transport_call?.un_location_code || '';
  const destName = sol.placeOfDelivery?.location?.locationName ||
                   sol.place_of_delivery?.location?.location_name ||
                   sol.legs?.[sol.legs?.length - 1]?.arrival?.location?.locationName || '';

  const departureTime = sol.placeOfReceipt?.dateTime ||
                        sol.legs?.[0]?.departure?.dateTime ||
                        sol.legs?.[0]?.transport_call?.departure?.event_date_time || '';
  const arrivalTime = sol.placeOfDelivery?.dateTime ||
                      sol.legs?.[sol.legs?.length - 1]?.arrival?.dateTime ||
                      sol.legs?.[sol.legs?.length - 1]?.transport_call?.arrival?.event_date_time || '';

  let transitDays = sol.total_transit_time_days || sol.totalTransitTimeDays;
  if (!transitDays && departureTime && arrivalTime) {
    const d1 = new Date(departureTime).getTime();
    const d2 = new Date(arrivalTime).getTime();
    if (!isNaN(d1) && !isNaN(d2)) {
      transitDays = Math.max(1, Math.round((d2 - d1) / (1000 * 60 * 60 * 24)));
    }
  }

  const rawLegs = Array.isArray(sol.legs) ? sol.legs : [];
  const normalizedLegs = rawLegs.map((leg) => {
    const vessel = leg.transport?.vessel || leg.transport_call?.vessel || {};
    const depLoc = leg.departure?.location || {};
    const arrLoc = leg.arrival?.location || {};
    const depTime = leg.departure?.dateTime || leg.transport_call?.departure?.event_date_time || departureTime;
    const arrTime = leg.arrival?.dateTime || leg.transport_call?.arrival?.event_date_time || arrivalTime;

    return {
      ...leg,
      transport_call: {
        un_location_code: depLoc.UNLocationCode || depLoc.unLocationCode || leg.transport_call?.un_location_code || originLocode,
        carrier_service_code: leg.transport?.carrierServiceCode || leg.transport_call?.carrier_service_code || '',
        carrier_voyage_number: leg.transport?.carrierVoyageNumber || leg.transport_call?.carrier_voyage_number || '',
        vessel: {
          vessel_name: vessel.vesselName || vessel.vessel_name || 'Scheduled Vessel',
          vessel_imo_number: vessel.vesselIMONumber || vessel.vessel_imo_number || '',
        },
        departure: {
          event_date_time: depTime,
        },
        arrival: {
          event_date_time: arrTime,
        },
        ...leg.transport_call,
      },
      arrival_call: {
        un_location_code: arrLoc.UNLocationCode || arrLoc.unLocationCode || destLocode,
        location_name: arrLoc.locationName || destName,
        event_date_time: arrTime,
      }
    };
  });

  return {
    ...sol,
    place_of_receipt: {
      location: {
        un_location_code: originLocode,
        location_name: originName,
      },
      date_time: departureTime,
    },
    place_of_delivery: {
      location: {
        un_location_code: destLocode,
        location_name: destName,
      },
      date_time: arrivalTime,
    },
    total_transit_time_days: transitDays || 14,
    number_of_legs: normalizedLegs.length,
    legs: normalizedLegs,
  };
}

/**
 * Normalizes Vessel Schedules response from carrier endpoints.
 */
export function normalizeVesselSchedules(res) {
  if (!res) return res;
  const rawSchedules = Array.isArray(res.schedules) ? res.schedules : (Array.isArray(res.vessel_schedules) ? res.vessel_schedules : []);
  const flattened = [];

  rawSchedules.forEach((item) => {
    if (Array.isArray(item.vesselSchedules)) {
      item.vesselSchedules.forEach((vs) => {
        const vessel = vs.vessel || {};
        const transportCalls = Array.isArray(vs.transportCalls) ? vs.transportCalls : [];
        const portCalls = transportCalls.map((tc, tcIdx) => {
          const loc = tc.location || {};
          const timestamps = Array.isArray(tc.timestamps) ? tc.timestamps : [];
          const arrTs = timestamps.find(t => t.eventTypeCode === 'ARRI');
          const depTs = timestamps.find(t => t.eventTypeCode === 'DEPA');
          const primaryTs = arrTs || depTs || timestamps[0];

          return {
            call_sequence: tcIdx + 1,
            transport_call_sequence_number: tcIdx + 1,
            un_location_code: loc.UNLocationCode || loc.unLocationCode || '',
            port_name: loc.locationName || '',
            arrival_time: arrTs?.eventDateTime || '',
            departure_time: depTs?.eventDateTime || '',
            event_classifier_code: primaryTs?.eventClassifierCode || 'EST',
            is_actual: primaryTs?.eventClassifierCode === 'ACT',
            terminal_code: tc.facilitySMDGCode || '',
            arrival: {
              event_date_time: arrTs?.eventDateTime || '',
              event_classifier_code: arrTs?.eventClassifierCode || 'EST',
            },
            departure: {
              event_date_time: depTs?.eventDateTime || '',
              event_classifier_code: depTs?.eventClassifierCode || 'EST',
            },
          };
        });

        flattened.push({
          vessel: {
            vessel_name: vessel.vesselName || vessel.vessel_name || 'Scheduled Vessel',
            vessel_imo_number: vessel.vesselIMONumber || vessel.vessel_imo_number || '',
            is_dummy_vessel: Boolean(vs.isDummyVessel || vs.is_dummy_vessel),
          },
          carrier_service_code: item.carrierServiceCode || vs.carrierServiceCode || '',
          universal_service_reference: item.universalServiceReference || '',
          carrier_voyage_number: vs.carrierVoyageNumber || '',
          universal_voyage_reference: vs.universalVoyageReference || '',
          port_calls: portCalls,
        });
      });
    } else {
      flattened.push(item);
    }
  });

  return {
    ...res,
    schedules: flattened,
    vessel_schedules: flattened,
  };
}

/**
 * Normalizes Port Schedules response from carrier endpoints.
 */
export function normalizePortSchedules(res) {
  if (!res) return res;
  const rawSchedules = Array.isArray(res.schedules) ? res.schedules : (res.vesselSchedules ? [{ vesselSchedules: res.vesselSchedules }] : []);
  const terminalCalls = [];

  rawSchedules.forEach((sched) => {
    const vesselSchedules = Array.isArray(sched.vesselSchedules) ? sched.vesselSchedules : [];
    vesselSchedules.forEach((vs, idx) => {
      const vessel = vs.vessel || {};
      const isDummy = Boolean(vs.isDummyVessel || vs.is_dummy_vessel || vessel.vesselIMONumber === '0000000');
      const isArrival = idx === 0;
      const term = vs.terminal || {};

      terminalCalls.push({
        event_type: isArrival ? 'ARRIVAL' : 'DEPARTURE',
        event_classifier_code: isArrival ? 'EST' : 'ACT',
        is_actual: !isArrival,
        vessel: {
          vessel_name: vessel.vesselName || vessel.vessel_name || (isDummy ? 'FEEDER DUMMY' : 'Scheduled Vessel'),
          vessel_imo_number: vessel.vesselIMONumber || vessel.vessel_imo_number || (isDummy ? '0000000' : ''),
          is_dummy_vessel: isDummy,
        },
        carrier_service_code: vs.carrierServiceCode || '',
        carrier_voyage_number: vs.carrierVoyageNumber || '',
        terminal_name: term.facilityName || '',
        terminal_code: term.facilitySMDGLCode || term.facilitySMDGCode || '',
        event_date_time: vs.arrival?.dateTime || vs.departure?.dateTime || '',
      });
    });
  });

  return {
    ...res,
    terminal_calls: terminalCalls.length > 0 ? terminalCalls : (res.terminal_calls || []),
  };
}

export const commercialSchedulesService = {
  /**
   * Search Point-to-Point Routes
   * @param {string} carrier - Carrier code (e.g. 'one', 'msc')
   * @param {object} params - Query filters
   */
  async searchRoutes(carrier = 'one', params = {}) {
    const baseUrl = getBaseUrl(carrier);
    const qs = buildQueryString(params);
    const res = await api.get(`${baseUrl}/routes${qs}`);
    const data = res?.data?.data || res?.data || res;
    if (data && Array.isArray(data.solutions)) {
      data.solutions = data.solutions.map(normalizeRouteSolution);
    }
    return data;
  },

  /**
   * Search Vessel Schedules
   * @param {string} carrier - Carrier code (e.g. 'one', 'msc')
   * @param {object} params - Query filters
   */
  async searchVessels(carrier = 'one', params = {}) {
    const baseUrl = getBaseUrl(carrier);
    const queryParams = {
      ...params,
      UNLocationCode: params.UNLocationCode || params.unLocationCode,
    };
    const qs = buildQueryString(queryParams);
    const res = await api.get(`${baseUrl}/vessels${qs}`);
    const data = res?.data?.data || res?.data || res;
    return normalizeVesselSchedules(data);
  },

  /**
   * Search Port Schedules
   * @param {string} carrier - Carrier code (e.g. 'one', 'msc')
   * @param {object} params - Query filters
   */
  async searchPorts(carrier = 'one', params = {}) {
    const baseUrl = getBaseUrl(carrier);
    const queryParams = {
      ...params,
      UNLocationCode: params.UNLocationCode || params.unLocationCode,
    };
    const qs = buildQueryString(queryParams);
    const res = await api.get(`${baseUrl}/ports${qs}`);
    const data = res?.data?.data || res?.data || res;
    return normalizePortSchedules(data);
  },

  /**
   * Get Sync Status & Metadata
   * @param {string} carrier - Carrier code
   * @param {string} scheduleType - Optional filter (e.g. POINT_TO_POINT_ROUTES)
   */
  async getSyncStatus(carrier = 'one', scheduleType = '') {
    const baseUrl = getBaseUrl(carrier);
    const qs = scheduleType ? `?scheduleType=${encodeURIComponent(scheduleType)}` : '';
    const res = await api.get(`${baseUrl}/sync-status${qs}`);
    return res?.data?.data || res?.data || res;
  },

  /**
   * Trigger Manual On-Demand Schedules Synchronization
   * @param {string} carrier - Carrier code
   * @param {object} payload - { scheduleType, options }
   */
  async triggerSync(carrier = 'one', payload = {}) {
    const baseUrl = getBaseUrl(carrier);
    const res = await api.post(`${baseUrl}/sync`, payload);
    return res?.data?.data || res?.data || res;
  },

  /**
   * Retrieve Stored / Persisted Point-to-Point Routes
   */
  async getPersistedRoutes(carrier = 'one', params = {}) {
    const baseUrl = getBaseUrl(carrier);
    const qs = buildQueryString(params);
    const res = await api.get(`${baseUrl}/routes/persisted${qs}`);
    return res?.data?.data || res?.data || res;
  },

  /**
   * Retrieve Stored / Persisted Port Schedules
   */
  async getPersistedPorts(carrier = 'one', params = {}) {
    const baseUrl = getBaseUrl(carrier);
    const qs = buildQueryString(params);
    const res = await api.get(`${baseUrl}/ports/persisted${qs}`);
    return res?.data?.data || res?.data || res;
  },

  /**
   * Retrieve Stored / Persisted Vessel Schedules
   */
  async getPersistedVessels(carrier = 'one', params = {}) {
    const baseUrl = getBaseUrl(carrier);
    const qs = buildQueryString(params);
    const res = await api.get(`${baseUrl}/vessels/persisted${qs}`);
    return res?.data?.data || res?.data || res;
  },
};

export default commercialSchedulesService;

