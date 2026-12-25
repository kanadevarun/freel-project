import { describe, it, expect } from 'vitest';
import { rateStatus, matchesRate, rateSummary, normalizeRate } from '../../../pages/dashboard/RateManagement/rateModel';

const NOW = Date.parse('2026-12-23T09:00:00Z');
const rates = [
  { id: 1, carrier_name: 'MSC', carrier_code: 'MSCU', origin_port: 'INNSA', destination_port: 'DEHAM', transport_mode: 'Ocean FCL', rate_type: 'SPOT', equipment_type: '40GP', effective_date: '2026-12-01', expiry_date: '2027-01-10', status: 'ACTIVE' },
  { id: 2, carrier_name: 'Maersk Line', carrier_code: 'MAEU', origin_port: 'INNSA', destination_port: 'NLRTM', transport_mode: 'Ocean FCL', rate_type: 'CONTRACT', equipment_type: '20GP', effective_date: '2026-11-01', expiry_date: '2027-03-31', status: 'DRAFT' },
  { id: 3, carrier_name: 'Maersk Line', carrier_code: 'MAEU', origin_port: 'INMUN', destination_port: 'USLAX', transport_mode: 'Ocean FCL', rate_type: 'SPOT', equipment_type: '40HC', effective_date: '2026-09-01', expiry_date: '2026-11-30', status: 'ACTIVE' },
  { id: 4, carrier_name: 'Emirates', carrier_code: 'EK', origin_port: 'BOM', destination_port: 'DXB', transport_mode: 'Air Freight', rate_type: 'SPOT', effective_date: '2027-02-01', expiry_date: '2027-06-30', status: 'ACTIVE' },
  { id: 5, carrier_name: 'Old', carrier_code: 'OLD', origin_port: 'A', destination_port: 'B', effective_date: '2026-01-01', expiry_date: '2027-12-31', status: 'ARCHIVED' },
];

describe('rate status from dates (same as the backend)', () => {
  it('works out the status from today, not the saved status', () => {
    expect(rates.map((r) => rateStatus(r, NOW).status)).toEqual(['EXPIRING_SOON', 'ACTIVE', 'EXPIRED', 'DRAFT', 'ARCHIVED']);
    expect(rateStatus(rates[0], NOW).days).toBe(18);
  });
});

describe('rate filters (same as the backend list)', () => {
  const pick = (p) => rates.filter((r) => matchesRate(r, p, NOW)).map((r) => r.id);
  it('hides archived rates unless asked', () => {
    expect(pick({})).toEqual([1, 2, 3, 4]);
    expect(pick({ status: 'ARCHIVED' })).toEqual([5]);
  });
  it('filters by status, carrier, mode, lane, type, equipment, date and search', () => {
    expect(pick({ status: 'EXPIRED' })).toEqual([3]);
    expect(pick({ status: 'EXPIRING_SOON' })).toEqual([1]);
    expect(pick({ status: 'VALID' })).toEqual([1, 2]); // the "Valid today" card
    expect(pick({ carrier_name: 'Maersk Line' })).toEqual([2, 3]);
    expect(pick({ transport_mode: 'Air Freight' })).toEqual([4]);
    expect(pick({ origin: 'innsa' })).toEqual([1, 2]);
    expect(pick({ rate_type: 'CONTRACT' })).toEqual([2]);
    expect(pick({ equipment_type: '40HC' })).toEqual([3]);
    expect(pick({ valid_date: '2026-10-15' })).toEqual([3]);
    expect(pick({ search: 'MAEU' })).toEqual([2, 3]);
    expect(pick({ search: 'nothing' })).toEqual([]);
  });
});

describe('rate summary', () => {
  it('counts each rate once and leaves archived out', () => {
    const s = rateSummary(rates, NOW);
    expect(s.total_rates).toBe(4);
    expect([s.active_rates, s.expiring_soon_rates, s.expired_rates]).toEqual([1, 1, 1]);
    expect(s.lanes_covered).toBe(4);
    expect(s.top_carriers[0]).toMatchObject({ carrier_name: 'Maersk Line', rate_count: 2, lane_count: 2 });
  });
  it('maps old demo field names to the backend ones', () => {
    const r = normalizeRate({ rate_code: 'R1', carrier_scac: 'MAEU', origin: 'X', destination: 'Y', valid_from: '2026-01-01', valid_to: '2026-12-31', transport_mode: 'OCEAN_FCL' });
    expect(r).toMatchObject({ rate_reference: 'R1', carrier_code: 'MAEU', origin_port: 'X', destination_port: 'Y', effective_date: '2026-01-01', expiry_date: '2026-12-31', transport_mode: 'Ocean FCL' });
  });
});
