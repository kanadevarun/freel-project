// Plain-language helpers for the Shipments list. Kept free of React so they
// can be unit tested and reused by the export.

const DAY_MS = 24 * 60 * 60 * 1000;

export const STATUS_LABELS = {
  BOOKING_PENDING: 'Booking pending',
  BOOKED: 'Booked',
  DEPARTED: 'Departed',
  IN_TRANSIT: 'In transit',
  ARRIVED: 'Arrived',
  DELIVERED: 'Delivered',
  EXCEPTION: 'On hold',
  CANCELLED: 'Cancelled',
};

const PROGRESS = {
  BOOKING_PENDING: 10, BOOKED: 30, DEPARTED: 50, IN_TRANSIT: 70, ARRIVED: 90, DELIVERED: 100, EXCEPTION: 70,
};

const DONE = new Set(['ARRIVED', 'DELIVERED', 'CANCELLED']);

export function statusLabel(status) {
  if (!status) return '—';
  return STATUS_LABELS[status] || String(status).replace(/_/g, ' ').toLowerCase().replace(/^\w/, (c) => c.toUpperCase());
}

export function progressFor(shipment) {
  if (typeof shipment?.progress_percentage === 'number') return shipment.progress_percentage;
  return PROGRESS[shipment?.status] ?? 0;
}

function toTime(value) {
  if (!value) return null;
  const t = new Date(value).getTime();
  return Number.isNaN(t) ? null : t;
}

// Days a shipment is past its planned arrival, or 0 when it isn't late.
export function daysLate(shipment, now = Date.now()) {
  if (!shipment || DONE.has(shipment.status)) return 0;
  const eta = toTime(shipment.eta);
  if (eta === null || eta >= now) return 0;
  return Math.floor((now - eta) / DAY_MS);
}

// One short state per shipment: what a forwarder needs to know at a glance.
// key matches the existing .track-* pill colours.
export function trackingState(shipment, now = Date.now()) {
  if (shipment?.status === 'DELIVERED') return { key: 'completed', label: 'Delivered' };
  if ((shipment?.active_exceptions_count ?? 0) > 0 || shipment?.status === 'EXCEPTION') {
    return { key: 'exception', label: 'Needs attention' };
  }
  if (daysLate(shipment, now) > 0) return { key: 'delayed', label: 'Late' };
  return { key: 'on_track', label: 'On track' };
}

export function problemSummary(shipment) {
  const open = shipment?.active_exceptions_count ?? 0;
  if (open <= 0) return 'None';
  const high = shipment?.high_exceptions_count ?? 0;
  if (high > 0) return `${high} high priority`;
  return `${open} open`;
}

export function containerCount(shipment) {
  const list = shipment?.container_numbers;
  return Array.isArray(list) ? list.filter(Boolean).length : 0;
}

export function formatDate(value) {
  const t = toTime(value);
  if (t === null) return '—';
  return new Date(t).toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric' });
}

export function formatDateTime(value) {
  const t = toTime(value);
  if (t === null) return '—';
  const d = new Date(t);
  return `${d.toLocaleDateString('en-US', { month: 'short', day: 'numeric' })}, ${d.toLocaleTimeString('en-US', { hour: 'numeric', minute: '2-digit', hour12: true })}`;
}

// Query parameters for GET /shipments from the page's filter state.
export function buildListQuery({ page, limit, status, search, carrier, updatedWithinDays, view }) {
  const params = { page, limit };
  if (status && status !== 'ALL') params.status = status;
  if (search && search.trim()) params.search = search.trim();
  if (carrier && carrier !== 'ALL') params.carrier = carrier;
  if (updatedWithinDays) params.updated_within_days = updatedWithinDays;
  if (view && view !== 'ALL') params.view = view;
  return params;
}

function csvCell(value) {
  const text = value === null || value === undefined ? '' : String(value);
  // Neutralise spreadsheet formulas, then quote.
  const safe = /^[=+\-@\t\r]/.test(text) ? `'${text}` : text;
  return `"${safe.replace(/"/g, '""')}"`;
}

export function shipmentsToCsv(shipments, now = Date.now()) {
  const header = ['Shipment', 'Booking', 'Customer', 'Carrier', 'Vessel', 'Voyage', 'Origin', 'Destination',
    'ETD', 'ETA', 'Status', 'Tracking', 'Days late', 'Open problems', 'MBL', 'HBL', 'Containers', 'Last updated'];
  const rows = shipments.map((s) => [
    `SH-${s.id}`, s.booking_number, s.customer_name, s.carrier_name || s.carrier_scac, s.vessel_name, s.voyage_number,
    s.origin_port, s.destination_port, formatDate(s.etd), formatDate(s.eta), statusLabel(s.status),
    trackingState(s, now).label, daysLate(s, now) || '', s.active_exceptions_count ?? 0, s.mbl_number, s.hbl_number,
    Array.isArray(s.container_numbers) ? s.container_numbers.join(' ') : '', formatDateTime(s.updated_at),
  ]);
  return [header, ...rows].map((r) => r.map(csvCell).join(',')).join('\r\n');
}

// ─── Same list rules as the backend (internal/shipments/dl.go) ───────────────
// Used by demo mode, so the cards, filters and search behave exactly like the
// real server.

const SEARCH_FIELDS = [
  'shipment_number', 'booking_number', 'rfq_number', 'customer_name', 'vessel_name', 'voyage_number',
  'origin_port', 'destination_port', 'mbl_number', 'hbl_number', 'bl_number',
];

export function hasOpenProblem(shipment) {
  return (shipment?.active_exceptions_count ?? 0) > 0 || Boolean(shipment?.has_exception);
}

export function matchesShipmentQuery(shipment, params = {}, now = Date.now()) {
  const statuses = String(params.status || '')
    .split(',')
    .map((s) => s.trim().toUpperCase())
    .filter((s) => s && s !== 'ALL');
  if (statuses.length && !statuses.includes(String(shipment.status || '').toUpperCase())) return false;

  if (params.carrier && params.carrier !== 'ALL' && shipment.carrier_scac !== params.carrier) return false;

  const days = Number(params.updated_within_days || 0);
  if (days > 0) {
    const updated = toTime(shipment.updated_at);
    if (updated === null || updated < now - days * DAY_MS) return false;
  }

  if (params.view === 'needs_attention' && !hasOpenProblem(shipment)) return false;
  if (params.view === 'ready_to_close' && shipment.closure_status !== 'READY_FOR_CLOSURE') return false;

  const q = String(params.search || '').trim().toLowerCase();
  if (q) {
    const containers = Array.isArray(shipment.container_numbers) ? shipment.container_numbers.join(' ') : shipment.container_numbers;
    const haystack = [...SEARCH_FIELDS.map((f) => shipment[f]), containers]
      .filter(Boolean)
      .join(' ')
      .toLowerCase();
    if (!haystack.includes(q)) return false;
  }
  return true;
}

// Card counts across the whole workspace, as the backend counts them.
export function shipmentKpis(list = []) {
  const n = (fn) => list.filter(fn).length;
  return {
    total_shipments: list.length,
    total: list.length,
    booking_pending: n((s) => s.status === 'BOOKING_PENDING'),
    booked: n((s) => s.status === 'BOOKED'),
    in_transit: n((s) => s.status === 'DEPARTED' || s.status === 'IN_TRANSIT'),
    arrived: n((s) => s.status === 'ARRIVED'),
    delivered: n((s) => s.status === 'DELIVERED'),
    exceptions: n(hasOpenProblem),
    ready_for_closure: n((s) => s.closure_status === 'READY_FOR_CLOSURE'),
  };
}
