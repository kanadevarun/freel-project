import { describe, it, expect } from 'vitest';
import {
  healthOf, trackingCounts, matchesTracking, carrierOptions, departureNote, arrivalNote, transitDays, sourceLabel,
} from '../../../pages/dashboard/Tracking/trackingModel';

const NOW = Date.parse('2026-12-23T12:00:00Z');
const list = [
  { id: 1, shipment_number: 'SH-1', status: 'IN_TRANSIT', carrier_scac: 'MAEU', eta: '2027-01-10T00:00:00Z' },
  { id: 2, shipment_number: 'SH-2', status: 'IN_TRANSIT', carrier_scac: 'MSCU', eta: '2026-11-20T00:00:00Z' },
  { id: 3, shipment_number: 'SH-3', status: 'EXCEPTION', carrier_scac: 'MSCU', eta: '2027-01-10T00:00:00Z' },
  { id: 4, shipment_number: 'SH-4', status: 'DELIVERED', carrier_scac: 'ONEY', eta: '2026-10-01T00:00:00Z' },
];

describe('tracking list rules', () => {
  it('gives every shipment exactly one health, and counts add up', () => {
    expect(list.map((s) => healthOf(s, NOW).key)).toEqual(['on_track', 'delayed', 'exception', 'completed']);
    const c = trackingCounts(list, NOW);
    expect(c.ALL).toBe(4);
    expect(c.on_track + c.delayed + c.exception + c.completed).toBe(c.ALL);
  });

  it('filters by health, status, carrier and search', () => {
    const pick = (f) => list.filter((s) => matchesTracking(s, f, NOW)).map((s) => s.id);
    expect(pick({ health: 'delayed' })).toEqual([2]);
    expect(pick({ status: 'DELIVERED' })).toEqual([4]);
    expect(pick({ carrier: 'MSCU' })).toEqual([2, 3]);
    expect(pick({ search: 'sh-3' })).toEqual([3]);
    expect(pick({ search: 'nothing-matches' })).toEqual([]);
  });

  it('offers only carriers that are in the data', () => {
    expect(carrierOptions(list).map((o) => o.value ?? o)).toEqual(expect.arrayContaining(['MAEU', 'MSCU', 'ONEY']));
    expect(carrierOptions(list).filter((o) => (o.value ?? o) !== 'ALL')).toHaveLength(3);
  });
});

describe('tracking wording', () => {
  it('says whether a departure really happened', () => {
    expect(departureNote({ status: 'IN_TRANSIT', etd: '2026-10-01' }, NOW)).toBe('Departed');
    expect(departureNote({ status: 'BOOKED', etd: '2027-02-01' }, NOW)).toBe('Planned');
    expect(departureNote({ status: 'BOOKED', etd: '2026-10-01' }, NOW)).toBe('Planned (not confirmed)');
  });

  it('counts days late only when not arrived', () => {
    expect(arrivalNote({ status: 'IN_TRANSIT', eta: '2026-11-20T00:00:00Z' }, NOW)).toBe('33 days late');
    expect(arrivalNote({ status: 'IN_TRANSIT', eta: '2027-01-10T00:00:00Z' }, NOW)).toBe('On time');
    expect(arrivalNote({ status: 'ARRIVED', actual_arrival: '2026-11-20T00:00:00Z', eta: '2026-11-20T00:00:00Z' }, NOW)).toBe('Arrived');
  });

  it('works out transit days from real dates only', () => {
    expect(transitDays({ etd: '2026-10-01T00:00:00Z', eta: '2026-10-26T00:00:00Z' })).toBe(25);
    expect(transitDays({ etd: '2026-10-01T00:00:00Z' })).toBeNull();
  });

  it('labels where tracking data comes from', () => {
    expect(sourceLabel({ provider_type: 'DEMO' }).text).toBe('Sample data');
    expect(sourceLabel({ provider_type: 'CARRIER', is_live: true }).text).toBe('Live from carrier');
    expect(sourceLabel({ provider_type: 'DATABASE', is_live: false }).text).toBe('Last saved update');
    expect(sourceLabel(null)).toBeNull();
  });
});
