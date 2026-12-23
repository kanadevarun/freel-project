// Plain rules for the Tracking page. Kept free of React so they can be unit
// tested. Health uses the same one-state-per-shipment rule as the Shipments
// list, so both pages always agree.

import { daysLate, statusLabel, trackingState } from '../Shipments/shipmentListModel';

const DAY_MS = 24 * 60 * 60 * 1000;

export const HEALTH_CARDS = [
  { key: 'ALL', label: 'All shipments', hint: 'Everything you are tracking' },
  { key: 'on_track', label: 'On track', hint: 'Moving as planned' },
  { key: 'delayed', label: 'Late', hint: 'Past the planned arrival' },
  { key: 'exception', label: 'Needs attention', hint: 'Has an open problem' },
  { key: 'completed', label: 'Delivered', hint: 'Handed over to the consignee' },
];

export const STATUS_OPTIONS = [
  { value: 'ALL', label: 'Any status' },
  ...['BOOKED', 'DEPARTED', 'IN_TRANSIT', 'ARRIVED', 'DELIVERED', 'EXCEPTION'].map((s) => ({ value: s, label: statusLabel(s) })),
];

function toTime(value) {
  if (!value) return null;
  const t = new Date(value).getTime();
  return Number.isNaN(t) ? null : t;
}

export const departureDate = (s) => s?.actual_departure || s?.actual_etd || s?.planned_etd || s?.etd || null;
export const arrivalDate = (s) => s?.actual_arrival || s?.planned_eta || s?.eta || null;

export function healthOf(shipment, now = Date.now()) {
  return trackingState(shipment, now);
}

export function trackingCounts(list = [], now = Date.now()) {
  const counts = { ALL: list.length, on_track: 0, delayed: 0, exception: 0, completed: 0 };
  list.forEach((s) => { counts[healthOf(s, now).key] += 1; });
  return counts;
}

export function matchesTracking(s, { search = '', status = 'ALL', health = 'ALL', carrier = 'ALL' } = {}, now = Date.now()) {
  if (status !== 'ALL' && s.status !== status) return false;
  if (health !== 'ALL' && healthOf(s, now).key !== health) return false;
  if (carrier !== 'ALL' && s.carrier_scac !== carrier) return false;
  const q = search.trim().toLowerCase();
  if (!q) return true;
  const containers = Array.isArray(s.container_numbers) ? s.container_numbers.join(' ') : s.container_numbers;
  return [s.shipment_number, `sh-${s.id}`, s.booking_number, s.customer_name, s.carrier_scac, s.carrier_name,
    s.vessel_name, s.voyage_number, s.origin_port, s.destination_port, s.mbl_number, s.hbl_number, containers]
    .filter(Boolean)
    .some((v) => String(v).toLowerCase().includes(q));
}

// Carrier choices from the shipments themselves, so every option can match.
export function carrierOptions(list = []) {
  const seen = new Map();
  list.forEach((s) => {
    if (s.carrier_scac && !seen.has(s.carrier_scac)) seen.set(s.carrier_scac, s.carrier_name || s.carrier_scac);
  });
  return [{ value: 'ALL', label: 'Any carrier' },
    ...[...seen].sort((a, b) => a[1].localeCompare(b[1])).map(([value, name]) => ({
      value, label: name === value ? value : `${name} (${value})`,
    }))];
}

export function departureNote(s, now = Date.now()) {
  if (s?.actual_departure || s?.actual_etd) return 'Departed';
  if (['DEPARTED', 'IN_TRANSIT', 'ARRIVED', 'DELIVERED'].includes(s?.status)) return 'Departed';
  const t = toTime(departureDate(s));
  if (t === null) return '';
  return t < now ? 'Planned (not confirmed)' : 'Planned';
}

export function arrivalNote(s, now = Date.now()) {
  if (s?.actual_arrival) return 'Arrived';
  if (toTime(arrivalDate(s)) === null) return '';
  if (s?.status === 'DELIVERED' || s?.status === 'ARRIVED') return 'Arrived';
  const late = daysLate({ ...s, eta: arrivalDate(s) }, now);
  if (late > 0) return late === 1 ? '1 day late' : `${late} days late`;
  return 'On time';
}

// Whole days from departure to arrival, or null when either date is missing.
export function transitDays(s) {
  const from = toTime(departureDate(s));
  const to = toTime(arrivalDate(s));
  if (from === null || to === null || to < from) return null;
  return Math.round((to - from) / DAY_MS);
}

// One sentence that matches the status, never contradicts it.
export function statusSentence(status) {
  return {
    BOOKING_PENDING: 'Waiting for the carrier to confirm the booking.',
    BOOKED: 'Booked with the carrier, not yet departed.',
    DEPARTED: 'Left the port of loading.',
    IN_TRANSIT: 'On the way to the port of discharge.',
    ARRIVED: 'Arrived at the port of discharge.',
    DELIVERED: 'Handed over to the consignee.',
    EXCEPTION: 'On hold: there is a problem to sort out.',
    CANCELLED: 'Cancelled.',
  }[status] || '';
}

// Where the tracking data comes from, in plain words.
export function sourceLabel(meta) {
  if (!meta) return null;
  if (meta.provider_type === 'DEMO' || (meta.is_live === false && /demo|simulat/i.test(meta.provider_name || ''))) {
    return { tone: 'sample', text: 'Sample data', detail: 'No live carrier tracking is connected yet. Positions and events are examples.' };
  }
  if (meta.is_live) return { tone: 'live', text: 'Live from carrier', detail: meta.provider_name || '' };
  return { tone: 'stored', text: 'Last saved update', detail: 'Shows the latest tracking we have stored.' };
}
