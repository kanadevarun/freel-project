import { AIRPORTS } from '../../../public/trade-intelligence/references/airport-directory/data';

// Reads a pasted rate request ("2 pallets BOM to DXB, 310 kg, 2.4 CBM, FOB") into RFQ form fields.
// Runs in the browser, so it works without the optional AI service and in demo mode.

const INCOTERMS = ['EXW', 'FCA', 'FAS', 'FOB', 'CFR', 'CIF', 'CPT', 'CIP', 'DAP', 'DPU', 'DDP'];
const CODES = new Set(AIRPORTS.map(a => a.iata));
const CITY_TO_CODE = new Map();
for (const a of AIRPORTS) {
  for (const n of [a.city, a.city.replace(/\s*\(.*\)/, '')]) {
    const k = n.toLowerCase().trim();
    if (k && !CITY_TO_CODE.has(k)) CITY_TO_CODE.set(k, a.iata);
  }
}
// Common other names for the same cities.
for (const [k, v] of [['bombay', 'BOM'], ['new delhi', 'DEL'], ['bangalore', 'BLR'], ['madras', 'MAA'], ['calcutta', 'CCU'], ['kolkata', 'CCU']]) {
  if (CODES.has(v) && !CITY_TO_CODE.has(k)) CITY_TO_CODE.set(k, v);
}

const num = s => parseFloat(String(s).replace(/,/g, ''));

// A place phrase becomes an airport code when one is written or the city is known; otherwise the words as written.
function toPlace(phrase) {
  if (!phrase) return '';
  const p = phrase.trim().replace(/[.,;:]+$/, '');
  const code = p.match(/\(([A-Z]{3})\)/) || p.match(/\b([A-Z]{3})\b/);
  if (code && CODES.has(code[1])) return code[1];
  const words = p.replace(/\(.*?\)/g, '').trim().toLowerCase();
  for (let n = Math.min(3, words.split(/\s+/).length); n > 0; n--) {
    const tail = words.split(/\s+/).slice(-n).join(' ');
    const head = words.split(/\s+/).slice(0, n).join(' ');
    if (CITY_TO_CODE.has(head)) return CITY_TO_CODE.get(head);
    if (CITY_TO_CODE.has(tail)) return CITY_TO_CODE.get(tail);
  }
  return code ? code[1] : p.replace(/\s*\(.*?\)\s*/g, ' ').trim();
}

export function parseShipmentText(text) {
  const t = String(text || '');
  const out = {};

  // Route: "from X to Y", else "XXX to YYY" / "XXX-YYY" / "XXX → YYY" with airport codes.
  const route = t.match(/\bfrom\s+(.+?)\s+(?:to|->|→)\s+(.+?)(?=[,.;\n]|\s+(?:via|by|on|for|with|gross|weight|approx|ready|incoterms?)\b|$)/i);
  if (route) {
    out.origin = toPlace(route[1]);
    out.destination = toPlace(route[2]);
  } else {
    const codes = t.match(/\b([A-Z]{3})\s*(?:to|-|–|->|→|\/)\s*([A-Z]{3})\b/);
    if (codes && CODES.has(codes[1]) && CODES.has(codes[2])) {
      out.origin = codes[1];
      out.destination = codes[2];
    }
  }

  const kg = t.match(/(\d[\d,]*(?:\.\d+)?)\s*(kgs?|kilos?|kilograms?)\b/i);
  const tonnes = t.match(/(\d[\d,]*(?:\.\d+)?)\s*(tonnes?|tons?|mt)\b/i);
  const lbs = t.match(/(\d[\d,]*(?:\.\d+)?)\s*(lbs?|pounds?)\b/i);
  if (kg) out.weight_kg = num(kg[1]);
  else if (tonnes) out.weight_kg = num(tonnes[1]) * 1000;
  else if (lbs) out.weight_kg = Math.round(num(lbs[1]) * 0.45359237 * 10) / 10;

  const cbm = t.match(/(\d[\d,]*(?:\.\d+)?)\s*(cbm|m3|m³|cubic\s*met(?:er|re)s?)\b/i);
  if (cbm) out.volume_cbm = num(cbm[1]);

  const pieces = t.match(/(\d+)\s*(pallets?|cartons?|boxes|box|pieces|pcs|packages|pkgs|crates|drums|cases)\b/i);
  if (pieces) out.pieces = parseInt(pieces[1], 10);

  // "120 x 100 x 100 cm" per piece: volume when none is stated.
  const dims = t.match(/(\d+(?:\.\d+)?)\s*[x×*]\s*(\d+(?:\.\d+)?)\s*[x×*]\s*(\d+(?:\.\d+)?)\s*(cm|mm|m|in(?:ch(?:es)?)?)\b/i);
  if (dims) {
    out.dimensions = dims[0].replace(/\s+/g, ' ');
    if (!out.volume_cbm) {
      const toM = { cm: 0.01, mm: 0.001, m: 1, in: 0.0254 }[dims[4].toLowerCase().slice(0, 2) === 'in' ? 'in' : dims[4].toLowerCase()];
      const each = dims[1] * dims[2] * dims[3] * toM ** 3;
      out.volume_cbm = Math.round(each * (out.pieces || 1) * 100) / 100;
    }
  }

  const ready = t.match(/\bready\s+(?:on|by|from|date\s*[:-]?)?\s*((?:mon|tue|wed|thu|fri|sat|sun)[a-z]*|today|tomorrow|next week|\d{1,2}[\s/.-][A-Za-z0-9]{2,9}(?:[\s/.-]\d{2,4})?)/i);
  if (ready) out.ready_date = ready[1];

  if (/\b(non[\s-]?(dg|hazardous|haz|dangerous)|general cargo|not dangerous)\b/i.test(t)) out.dangerous_goods = false;
  else if (/\b(dg cargo|dangerous goods|hazardous|un\s?\d{4}|class\s?[1-9]\b|lithium|batter(y|ies)|msds)\b/i.test(t)) out.dangerous_goods = true;

  const term = t.match(new RegExp(`\\b(${INCOTERMS.join('|')})\\b`));
  if (term) out.incoterms = term[1];

  const commodity = t.match(/\b(?:commodity|cargo|goods|contents?)\s*[:-]\s*([^\n.;]+)/i);
  if (commodity) out.commodity = commodity[1].trim();

  if (/\b(air\s*freight|by air|airfreight|awb|air cargo|flight)\b/i.test(t)) out.transport_mode = 'AIR';
  else if (/\b(sea\s*freight|by sea|ocean|fcl|lcl|container|vessel|20'|40'|teu)\b/i.test(t)) out.transport_mode = 'SEA';

  const missing = [];
  if (!out.origin) missing.push('origin');
  if (!out.destination) missing.push('destination');
  if (!out.weight_kg && !out.volume_cbm) missing.push('weight');
  if (!out.incoterms) missing.push('incoterms');
  return { data: out, missing_fields: missing, confidence_score: Math.round(((4 - missing.length) / 4) * 100) };
}
