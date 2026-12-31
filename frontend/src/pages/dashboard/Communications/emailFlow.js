// Helpers for the email step panel: offers, quote text, lead names.

// Same default as the RFQ Quotes tab: 20% on top of the airline's price.
export const MARGIN = 1.2;
export const money = (n, cur = 'USD') => new Intl.NumberFormat(undefined, { style: 'currency', currency: cur, maximumFractionDigits: 2 }).format(n);
export const hours = (o) => (o.departs && o.arrives ? (new Date(o.arrives) - new Date(o.departs)) / 3600000 : Infinity);

export function parseEntities(insight) {
  if (!insight?.extracted_entities) return {};
  try {
    return typeof insight.extracted_entities === 'string' ? JSON.parse(insight.extracted_entities) : insight.extracted_entities;
  } catch {
    return {};
  }
}

// "ops@apex-trade.com" -> "Apex Trade"; used when the email names no company.
export function companyFromEmail(email = '') {
  const domain = email.split('@')[1]?.split('.')[0] || '';
  return domain.split(/[-_]/).filter(Boolean).map((w) => w[0].toUpperCase() + w.slice(1)).join(' ');
}

// Tags the cheapest and the fastest offer, as cargo.one does.
export function tagOffers(offers = []) {
  if (!offers.length) return [];
  const cheapest = offers.reduce((a, b) => (b.total < a.total ? b : a));
  const fastest = offers.reduce((a, b) => (hours(b) < hours(a) ? b : a));
  return offers.map((o) => ({ ...o, tag: o === cheapest ? 'Cheapest' : (o === fastest && hours(o) !== Infinity ? 'Fastest' : '') }));
}

export function quoteReplyText({ name, route, weightKg, offers }) {
  const lines = offers.map((o) => `• ${o.airline}${o.via ? ` via ${o.via}` : ''}: ${money(o.total * MARGIN, o.currency)}`);
  return [
    `Dear ${name || 'Customer'},`,
    '',
    `Thank you for your request. Our air freight offers for ${route}${weightKg ? `, ${Number(weightKg).toLocaleString()} kg chargeable` : ''}:`,
    '',
    ...lines,
    '',
    'Prices are subject to space and validity. Please let us know which option you would like us to book.',
    '',
    'Best regards,',
  ].join('\n');
}


// What an air quote needs, and how to ask the customer for each missing one.
const NEEDED = [
  { key: 'origin', label: 'Origin', ask: 'Pickup city or origin airport' },
  { key: 'destination', label: 'Destination', ask: 'Destination city or airport' },
  { key: 'weight_kg', label: 'Weight', ask: 'Total gross weight (kg)' },
  { key: 'volume_cbm', label: 'Size', ask: 'Dimensions of each piece (L x W x H cm) or total volume (CBM)' },
  { key: 'pieces', label: 'Pieces', ask: 'Number of pieces and packing type (pallets, cartons)' },
  { key: 'commodity', label: 'Cargo', ask: 'What the cargo is' },
  { key: 'ready_date', label: 'Ready date', ask: 'Date the cargo is ready for pickup' },
  { key: 'incoterms', label: 'Incoterms', ask: 'Incoterms (for example FCA, CPT or DAP), so we know which costs to include' },
  { key: 'dangerous_goods', label: 'Dangerous goods?', ask: 'Whether the cargo is dangerous goods (if yes, the UN number and an MSDS)' },
];

// Joins the read details with what the customer's own messages say, and lists what is still missing.
export function quoteDetails(entities = {}, read = {}) {
  const e = entities;
  const d = {
    origin: e.origin || read.origin,
    destination: e.destination || read.destination,
    weight_kg: Number(e.weight_kg || e.gross_weight_kg) || read.weight_kg,
    volume_cbm: Number(e.volume_cbm) || read.volume_cbm,
    dimensions: e.dimensions || read.dimensions,
    pieces: e.pieces || read.pieces,
    commodity: e.cargo_description || e.commodity || read.commodity,
    ready_date: e.ready_date || e.target_date || read.ready_date,
    incoterms: e.incoterms || read.incoterms,
    dangerous_goods: typeof e.dangerous_goods === 'boolean' ? e.dangerous_goods : read.dangerous_goods,
  };
  const missing = NEEDED.filter(({ key }) => (key === 'dangerous_goods' ? typeof d[key] !== 'boolean' : !d[key]));
  return { details: d, missing };
}

export function askMissingText({ name, route, missing }) {
  return [
    `Dear ${name || 'Customer'},`,
    '',
    `Thank you for your request${route ? ` for ${route}` : ''}. To send you accurate air freight offers, please confirm:`,
    '',
    ...missing.map((m) => `• ${m.ask}`),
    '',
    'As soon as we have these, we will share our offers.',
    '',
    'Best regards,',
  ].join('\n');
}

// An airline's own status email: booking confirmed, received, departed, arrived, offloaded or delivered.
// Needs a master AWB (3-digit airline prefix + 8 digits); returns null for anything else.
const AIRLINE_EVENTS = [
  [/offload/i, 'Offloaded', 'Cargo moved to another flight. Tell the customer the new times.'],
  [/booking (is )?confirmed|booking confirmation/i, 'Booking confirmed', 'Send the AWB and the cargo cut-off time to the shipper.'],
  [/received at|cargo received|ready for carriage|acceptance (done|complete)/i, 'Cargo received', 'The airline has the cargo. No action needed unless the weight changed.'],
  [/departed|departure confirmed|airborne/i, 'Flight departed', 'Send the pre-alert to the destination agent.'],
  [/delivered|proof of delivery/i, 'Delivered', 'Close the shipment and raise the invoice.'],
  [/arrived|arrival/i, 'Arrived', 'Tell the consignee and arrange customs clearance.'],
];

export function airlineUpdate(subject = '', text = '') {
  const all = `${subject}\n${text}`;
  const awb = all.match(/\b(\d{3})[-\s]?(\d{8})\b/);
  if (!awb) return null;
  const event = AIRLINE_EVENTS.find(([re]) => re.test(subject)) || AIRLINE_EVENTS.find(([re]) => re.test(text));
  if (!event) return null;
  const flights = [...new Set([...all.matchAll(/\b([A-Z]{2}|[A-Z]\d|\d[A-Z]) ?(\d{2,4})\b/g)].map((m) => `${m[1]} ${m[2]}`))];
  const codes = [...all.matchAll(/\(([A-Z]{3})\)/g)].map((m) => m[1]);
  const pair = all.match(/\b([A-Z]{3})-([A-Z]{3})\b/);
  const route = codes.length >= 2 ? `${codes[0]} → ${codes[1]}` : pair ? `${pair[1]} → ${pair[2]}` : (codes[0] ? `at ${codes[0]}` : '');
  return { awb: `${awb[1]}-${awb[2]}`, event: event[1], next: event[2], flights, route };
}
