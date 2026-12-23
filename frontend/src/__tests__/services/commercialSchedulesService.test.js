import { describe, it, expect, vi, beforeEach } from 'vitest';
import api from '../../services/api';
import commercialSchedulesService, {
  buildQueryString,
  normalizeRouteSolution,
  normalizeVesselSchedules,
  normalizePortSchedules,
} from '../../services/commercialSchedulesService';

vi.mock('../../services/api', () => ({
  default: {
    get: vi.fn(),
    post: vi.fn(),
  },
}));

describe('commercialSchedulesService Unit Tests', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  describe('buildQueryString', () => {
    it('serializes non-empty parameters and omits null/undefined/empty', () => {
      const params = {
        carrier: 'one',
        limit: 10,
        empty: '',
        absent: undefined,
        blank: null,
      };
      const qs = buildQueryString(params);
      expect(qs).toBe('?carrier=one&limit=10');
    });

    it('returns empty string when no valid parameters provided', () => {
      expect(buildQueryString({})).toBe('');
      expect(buildQueryString({ a: undefined, b: null })).toBe('');
    });
  });

  describe('normalizeRouteSolution', () => {
    it('normalizes DCSA route solutions and computes transit duration if missing', () => {
      const raw = {
        placeOfReceipt: {
          location: { UNLocationCode: 'DEFBG', locationName: 'Duisburg' },
          dateTime: '2026-11-01T08:00:00Z',
        },
        placeOfDelivery: {
          location: { UNLocationCode: 'BEANR', locationName: 'Antwerp' },
          dateTime: '2026-11-15T08:00:00Z',
        },
        legs: [
          {
            transport: {
              vessel: { vesselName: 'ONE APUS', vesselIMONumber: '9792682' },
              carrierServiceCode: 'FE3',
              carrierVoyageNumber: '2405E',
            },
            departure: {
              location: { UNLocationCode: 'DEFBG', locationName: 'Duisburg' },
              dateTime: '2026-11-01T08:00:00Z',
            },
            arrival: {
              location: { UNLocationCode: 'BEANR', locationName: 'Antwerp' },
              dateTime: '2026-11-15T08:00:00Z',
            },
          },
        ],
      };

      const normalized = normalizeRouteSolution(raw);
      expect(normalized.place_of_receipt.location.un_location_code).toBe('DEFBG');
      expect(normalized.place_of_delivery.location.un_location_code).toBe('BEANR');
      expect(normalized.total_transit_time_days).toBe(14);
      expect(normalized.legs[0].transport_call.vessel.vessel_name).toBe('ONE APUS');
      expect(normalized.legs[0].transport_call.vessel.vessel_imo_number).toBe('9792682');
    });
  });

  describe('normalizeVesselSchedules', () => {
    it('flattens nested DCSA vesselSchedules and transportCalls', () => {
      const raw = {
        schedules: [
          {
            carrierServiceCode: 'FE3',
            vesselSchedules: [
              {
                vessel: { vesselName: 'ONE APUS', vesselIMONumber: '9792682' },
                carrierVoyageNumber: '2405E',
                transportCalls: [
                  {
                    location: { UNLocationCode: 'DEFBG', locationName: 'Duisburg' },
                    facilitySMDGCode: 'DGT',
                    timestamps: [
                      { eventTypeCode: 'DEPA', eventClassifierCode: 'ACT', eventDateTime: '2026-11-12T08:00:00Z' },
                    ],
                  },
                  {
                    location: { UNLocationCode: 'BEANR', locationName: 'Antwerp' },
                    facilitySMDGCode: 'AG1',
                    timestamps: [
                      { eventTypeCode: 'ARRI', eventClassifierCode: 'EST', eventDateTime: '2026-11-26T18:00:00Z' },
                    ],
                  },
                ],
              },
            ],
          },
        ],
      };

      const normalized = normalizeVesselSchedules(raw);
      expect(normalized.vessel_schedules.length).toBe(1);
      const vs = normalized.vessel_schedules[0];
      expect(vs.vessel.vessel_name).toBe('ONE APUS');
      expect(vs.port_calls.length).toBe(2);
      expect(vs.port_calls[0].un_location_code).toBe('DEFBG');
      expect(vs.port_calls[0].is_actual).toBe(true);
      expect(vs.port_calls[1].un_location_code).toBe('BEANR');
      expect(vs.port_calls[1].is_actual).toBe(false);
    });
  });

  describe('API Endpoints Routing', () => {
    it('searchRoutes calls /api/v1/carriers/one/commercial-schedules/routes', async () => {
      api.get.mockResolvedValueOnce({ data: { solutions: [] } });

      const res = await commercialSchedulesService.searchRoutes('one', { placeOfReceipt: 'DEFBG', placeOfDelivery: 'BEANR' });
      expect(api.get).toHaveBeenCalledWith('/api/v1/carriers/one/commercial-schedules/routes?placeOfReceipt=DEFBG&placeOfDelivery=BEANR');
      expect(res.solutions).toEqual([]);
    });

    it('searchVessels calls /api/v1/carriers/one/commercial-schedules/vessels', async () => {
      api.get.mockResolvedValueOnce({ data: { schedules: [] } });

      await commercialSchedulesService.searchVessels('one', { vesselIMONumber: '9792682' });
      expect(api.get).toHaveBeenCalledWith('/api/v1/carriers/one/commercial-schedules/vessels?vesselIMONumber=9792682');
    });

    it('searchPorts calls /api/v1/carriers/one/commercial-schedules/ports', async () => {
      api.get.mockResolvedValueOnce({ data: { schedules: [] } });

      await commercialSchedulesService.searchPorts('one', { UNLocationCode: 'NLRTM', date: '2026-11-20' });
      expect(api.get).toHaveBeenCalledWith('/api/v1/carriers/one/commercial-schedules/ports?UNLocationCode=NLRTM&date=2026-11-20');
    });

    it('getSyncStatus calls /api/v1/carriers/one/commercial-schedules/sync-status', async () => {
      api.get.mockResolvedValueOnce({ data: { data: { sync_status: 'FRESH' } } });

      const status = await commercialSchedulesService.getSyncStatus('one', 'POINT_TO_POINT_ROUTES');
      expect(api.get).toHaveBeenCalledWith('/api/v1/carriers/one/commercial-schedules/sync-status?scheduleType=POINT_TO_POINT_ROUTES');
      expect(status.sync_status).toBe('FRESH');
    });

    it('triggerSync calls POST /api/v1/carriers/one/commercial-schedules/sync', async () => {
      api.post.mockResolvedValueOnce({ data: { data: { sync_status: 'SYNCING' } } });

      const payload = { scheduleType: 'POINT_TO_POINT_ROUTES', options: { force: true } };
      const res = await commercialSchedulesService.triggerSync('one', payload);
      expect(api.post).toHaveBeenCalledWith('/api/v1/carriers/one/commercial-schedules/sync', payload);
      expect(res.sync_status).toBe('SYNCING');
    });

    it('getPersistedRoutes calls /api/v1/carriers/one/commercial-schedules/routes/persisted', async () => {
      api.get.mockResolvedValueOnce({ data: { items: [], total: 0 } });

      await commercialSchedulesService.getPersistedRoutes('one', { limit: 10, offset: 0 });
      expect(api.get).toHaveBeenCalledWith('/api/v1/carriers/one/commercial-schedules/routes/persisted?limit=10&offset=0');
    });
  });
});
