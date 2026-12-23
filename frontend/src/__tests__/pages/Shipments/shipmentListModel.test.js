import { describe, expect, it } from 'vitest';
import {
  buildListQuery, containerCount, daysLate, matchesShipmentQuery, problemSummary, shipmentKpis, shipmentsToCsv,
  statusLabel, trackingState,
} from '../../../pages/dashboard/Shipments/shipmentListModel';

const NOW = new Date('2026-12-23T12:00:00Z').getTime();

describe('shipmentListModel', () => {
  it('labels statuses in plain words', () => {
    expect(statusLabel('IN_TRANSIT')).toBe('In transit');
    expect(statusLabel('BOOKING_PENDING')).toBe('Booking pending');
    expect(statusLabel('SOMETHING_NEW')).toBe('Something new');
    expect(statusLabel(undefined)).toBe('—');
  });

  it('counts days late only for shipments still on the way', () => {
    expect(daysLate({ status: 'IN_TRANSIT', eta: '2026-12-20T12:00:00Z' }, NOW)).toBe(3);
    expect(daysLate({ status: 'IN_TRANSIT', eta: '2026-12-30T12:00:00Z' }, NOW)).toBe(0);
    expect(daysLate({ status: 'ARRIVED', eta: '2026-12-01T00:00:00Z' }, NOW)).toBe(0);
    expect(daysLate({ status: 'IN_TRANSIT' }, NOW)).toBe(0);
  });

  it('picks one tracking state per shipment, problems first', () => {
    expect(trackingState({ status: 'DELIVERED', active_exceptions_count: 2 }, NOW).label).toBe('Delivered');
    expect(trackingState({ status: 'IN_TRANSIT', active_exceptions_count: 1, eta: '2026-12-01' }, NOW))
      .toEqual({ key: 'exception', label: 'Needs attention' });
    expect(trackingState({ status: 'IN_TRANSIT', eta: '2026-12-01' }, NOW)).toEqual({ key: 'delayed', label: 'Late' });
    expect(trackingState({ status: 'BOOKED', eta: '2027-01-10' }, NOW)).toEqual({ key: 'on_track', label: 'On track' });
  });

  it('summarises open problems without inventing a severity', () => {
    expect(problemSummary({ active_exceptions_count: 0 })).toBe('None');
    expect(problemSummary({ active_exceptions_count: 3, high_exceptions_count: 1 })).toBe('1 high priority');
    expect(problemSummary({ active_exceptions_count: 2, high_exceptions_count: 0 })).toBe('2 open');
  });

  it('counts only real container numbers', () => {
    expect(containerCount({ container_numbers: null })).toBe(0);
    expect(containerCount({ container_numbers: ['MSCU1234567', ''] })).toBe(1);
  });

  it('sends only the filters that are set', () => {
    expect(buildListQuery({ page: 1, limit: 10, status: 'ALL', search: '  ', carrier: 'ALL', updatedWithinDays: 0, view: 'ALL' }))
      .toEqual({ page: 1, limit: 10 });
    expect(buildListQuery({ page: 2, limit: 25, status: 'DEPARTED,IN_TRANSIT', search: ' SH-4 ', carrier: 'MSCU', updatedWithinDays: 7, view: 'needs_attention' }))
      .toEqual({ page: 2, limit: 25, status: 'DEPARTED,IN_TRANSIT', search: 'SH-4', carrier: 'MSCU', updated_within_days: 7, view: 'needs_attention' });
  });

  it('exports a CSV that spreadsheets cannot run as formulas', () => {
    const csv = shipmentsToCsv([{
      id: 7, booking_number: 'BK-1', customer_name: '=HYPERLINK("x")', carrier_name: 'Maersk', status: 'IN_TRANSIT',
      eta: '2026-12-20T12:00:00Z', container_numbers: ['MSCU1', 'MSCU2'], active_exceptions_count: 0,
    }], NOW);
    const [header, row] = csv.split('\r\n');
    expect(header.startsWith('"Shipment","Booking","Customer"')).toBe(true);
    expect(row).toContain('"SH-7"');
    expect(row).toContain(`"'=HYPERLINK(""x"")"`);
    expect(row).toContain('"Late"');
    expect(row).toContain('"MSCU1 MSCU2"');
  });
});

describe('list rules shared with demo mode', () => {
  const now = new Date('2026-12-23T12:00:00Z').getTime();
  const list = [
    { shipment_number: 'SH-1', status: 'DEPARTED', carrier_scac: 'MSCU', updated_at: '2026-12-22T00:00:00Z' },
    { shipment_number: 'SH-2', status: 'IN_TRANSIT', carrier_scac: 'MAEU', active_exceptions_count: 1, container_numbers: ['MSKU1234567'] },
    { shipment_number: 'SH-3', status: 'DELIVERED', closure_status: 'READY_FOR_CLOSURE', updated_at: '2026-11-01T00:00:00Z' },
  ];
  const pick = (params) => list.filter((s) => matchesShipmentQuery(s, params, now)).map((s) => s.shipment_number);

  it('treats the In transit card as departed or in transit', () => {
    expect(pick({ status: 'DEPARTED,IN_TRANSIT' })).toEqual(['SH-1', 'SH-2']);
  });
  it('filters by card view, carrier, recent updates and search', () => {
    expect(pick({ view: 'needs_attention' })).toEqual(['SH-2']);
    expect(pick({ view: 'ready_to_close' })).toEqual(['SH-3']);
    expect(pick({ carrier: 'MSCU' })).toEqual(['SH-1']);
    expect(pick({ updated_within_days: 7 })).toEqual(['SH-1']);
    expect(pick({ search: 'msku1234' })).toEqual(['SH-2']);
  });
  it('counts the cards like the backend', () => {
    const k = shipmentKpis(list);
    expect(k).toMatchObject({ total_shipments: 3, in_transit: 2, delivered: 1, exceptions: 1, ready_for_closure: 1 });
  });
});
