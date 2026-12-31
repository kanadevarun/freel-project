// Reads an air rate sheet saved from Excel as CSV (or pasted, tab-separated) into
// rate cards for POST /api/v1/air-rate-cards/import. The server checks each row.

export const TEMPLATE_HEADERS = [
  'airline_code', 'airline_name', 'origin', 'destination', 'currency', 'min_charge',
  'normal', '45', '100', '300', '500', '1000', 'fuel_per_kg', 'security_per_kg', 'valid_from', 'valid_to', 'notes',
];

// One example row, so people see the format; delete it before importing real rates.
export const TEMPLATE_CSV = `${TEMPLATE_HEADERS.join(',')}
EK,Emirates SkyCargo,BOM,DXB,USD,75,3.10,2.40,1.95,1.70,1.60,1.50,0.85,0.15,2027-01-01,2027-01-31,Example row - replace with your rates
`;

// Header names people use in rate sheets, mapped to the API's fields.
const ALIASES = {
  airline_code: ['airline_code', 'carrier_code', 'airline code', 'code', 'iata'],
  airline_name: ['airline_name', 'airline', 'carrier', 'carrier_name'],
  origin_airport: ['origin', 'origin_airport', 'from', 'pol', 'aol'],
  destination_airport: ['destination', 'destination_airport', 'to', 'pod', 'aod'],
  currency: ['currency', 'curr', 'ccy'],
  min_charge: ['min_charge', 'min', 'minimum', 'm'],
  rate_normal: ['normal', 'rate_normal', 'n', '-45', '<45'],
  rate_45: ['45', '+45', 'rate_45'],
  rate_100: ['100', '+100', 'rate_100'],
  rate_300: ['300', '+300', 'rate_300'],
  rate_500: ['500', '+500', 'rate_500'],
  rate_1000: ['1000', '+1000', 'rate_1000'],
  fuel_per_kg: ['fuel_per_kg', 'fuel', 'fsc', 'myc'],
  security_per_kg: ['security_per_kg', 'security', 'ssc', 'scc'],
  valid_from: ['valid_from', 'from_date', 'effective', 'valid from'],
  valid_to: ['valid_to', 'to_date', 'expiry', 'valid to', 'valid_until'],
  notes: ['notes', 'remarks', 'comment'],
};
const NUMBER_FIELDS = new Set(['min_charge', 'rate_normal', 'fuel_per_kg', 'security_per_kg']);
const BREAK_FIELDS = new Set(['rate_45', 'rate_100', 'rate_300', 'rate_500', 'rate_1000']);

// Splits CSV or TSV text into rows of cells, honouring "quoted, cells".
export function splitRows(text) {
  const delim = (text.split('\n')[0] || '').includes('\t') ? '\t' : ',';
  const rows = [];
  let row = [], cell = '', quoted = false;
  for (let i = 0; i < text.length; i += 1) {
    const ch = text[i];
    if (quoted) {
      if (ch === '"' && text[i + 1] === '"') { cell += '"'; i += 1; } else if (ch === '"') quoted = false; else cell += ch;
    } else if (ch === '"') quoted = true;
    else if (ch === delim) { row.push(cell.trim()); cell = ''; }
    else if (ch === '\n' || ch === '\r') {
      if (ch === '\r' && text[i + 1] === '\n') i += 1;
      row.push(cell.trim()); cell = '';
      if (row.some((c) => c !== '')) rows.push(row);
      row = [];
    } else cell += ch;
  }
  row.push(cell.trim());
  if (row.some((c) => c !== '')) rows.push(row);
  return rows;
}

const num = (v) => {
  const n = parseFloat(String(v).replace(/[^0-9.-]/g, ''));
  return Number.isFinite(n) ? n : null;
};

// Returns { cards, missing }: missing lists required columns the sheet lacks.
export function parseRateSheet(text) {
  const [header = [], ...rows] = splitRows(text.replace(/^\uFEFF/, ''));
  const index = {};
  const names = header.map((h) => h.toLowerCase().trim());
  Object.entries(ALIASES).forEach(([field, aliases]) => {
    const i = names.findIndex((h) => aliases.includes(h));
    if (i >= 0) index[field] = i;
  });
  const missing = ['airline_code', 'airline_name', 'origin_airport', 'destination_airport', 'rate_normal', 'valid_from', 'valid_to']
    .filter((f) => index[f] === undefined);
  if (missing.length) return { cards: [], missing };
  const cards = rows.map((cells) => {
    const card = {};
    Object.entries(index).forEach(([field, i]) => {
      const v = cells[i] ?? '';
      if (NUMBER_FIELDS.has(field)) card[field] = num(v) ?? 0;
      else if (BREAK_FIELDS.has(field)) card[field] = num(v); // empty break means no rate at that weight
      else card[field] = v;
    });
    if (!card.notes) delete card.notes;
    return card;
  });
  return { cards, missing };
}

// Same rule as the backend (internal/air/ratecard.go): the cheapest weight break,
// charging a heavier break at its threshold when that is cheaper; never below the
// minimum charge; fuel and security per chargeable kg on top. Demo mode uses it.
export function priceRateCard(card, kg) {
  const breaks = [['N', 0, card.rate_normal], ['45', 45, card.rate_45], ['100', 100, card.rate_100], ['300', 300, card.rate_300], ['500', 500, card.rate_500], ['1000', 1000, card.rate_1000]];
  let best = { break: 'N', rate: 0, freight: Infinity };
  breaks.forEach(([name, at, rate]) => {
    if (!(rate > 0)) return;
    const freight = Math.max(kg, at) * rate;
    if (freight < best.freight) best = { break: name, rate, freight };
  });
  const r2 = (v) => Math.round(v * 100) / 100;
  const freight = r2(Math.max(Number.isFinite(best.freight) ? best.freight : 0, card.min_charge || 0));
  const surcharges = r2(kg * ((card.fuel_per_kg || 0) + (card.security_per_kg || 0)));
  return { weight_break: best.break, rate_per_kg: best.rate, freight, surcharges, total: r2(freight + surcharges) };
}
