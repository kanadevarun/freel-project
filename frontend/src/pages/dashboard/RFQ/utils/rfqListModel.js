// Helpers for the RFQ list: stage names, tab groups and the CSV export.

// Older data used short stage names ("WON", "QUOTE_SENT"); the app uses STAGE_* codes.
const LEGACY_STAGES = {
  DRAFT: 'STAGE_RFQ_CREATED',
  NEW: 'STAGE_RFQ_CREATED',
  RFQ_CREATED: 'STAGE_RFQ_CREATED',
  SUBMITTED: 'STAGE_RFQ_CREATED',
  PRICING_ASSIGNED: 'STAGE_PRICING_ASSIGNED',
  IN_REVIEW: 'STAGE_PRICING_ASSIGNED',
  QUOTE_GENERATED: 'STAGE_QUOTE_GENERATED',
  QUOTED: 'STAGE_QUOTE_GENERATED',
  QUOTE_SENT: 'STAGE_QUOTE_SENT',
  NEGOTIATION: 'STAGE_NEGOTIATION',
  WON: 'STAGE_WON',
  LOST: 'STAGE_LOST',
  CLOSED: 'STAGE_LOST',
  SHIPMENT_CREATED: 'STAGE_SHIPMENT_CREATED',
};

export function normalizeStage(stage) {
  const s = String(stage || '').trim().toUpperCase();
  if (!s) return 'STAGE_RFQ_CREATED';
  if (s.startsWith('STAGE_')) return s;
  return LEGACY_STAGES[s] || s;
}

// Tabs on the list page; ids match the server's ?stage= groups.
export const RFQ_TABS = [
  { id: 'ALL', label: 'All RFQs' },
  { id: 'new', label: 'New' },
  { id: 'quoting', label: 'Quoting' },
  { id: 'won', label: 'Won' },
  { id: 'lost', label: 'Lost' },
];

const STAGE_LABELS = {
  STAGE_RFQ_CREATED: 'New',
  STAGE_PRICING_ASSIGNED: 'Pricing',
  STAGE_QUOTE_GENERATED: 'Quote ready',
  STAGE_QUOTE_SENT: 'Quote sent',
  STAGE_NEGOTIATION: 'Negotiating',
  STAGE_WON: 'Won',
  STAGE_LOST: 'Lost',
  STAGE_SHIPMENT_CREATED: 'Shipment created',
};

export function stageLabel(stage) {
  const s = normalizeStage(stage);
  return STAGE_LABELS[s] || s.replace(/^STAGE_/, '').replace(/_/g, ' ').toLowerCase().replace(/^\w/, (c) => c.toUpperCase());
}

// Query for GET /api/v1/rfqs from the page's filter state.
export function buildRfqQuery({ page, pageSize, tab, search, incoterm }) {
  const params = { limit: pageSize, offset: Math.max(0, (page - 1) * pageSize) };
  if (tab && tab !== 'ALL') params.stage = tab;
  if (search && search.trim()) params.search = search.trim();
  if (incoterm && incoterm !== 'ALL') params.incoterm = incoterm;
  return params;
}

function csvCell(value) {
  const text = value === null || value === undefined ? '' : String(value);
  const safe = /^[=+\-@\t\r]/.test(text) ? `'${text}` : text;
  return `"${safe.replace(/"/g, '""')}"`;
}

const day = (v) => {
  if (!v) return '';
  const d = new Date(v);
  return Number.isNaN(d.getTime()) ? '' : d.toISOString().slice(0, 10);
};

export function rfqsToCsv(rfqs) {
  const header = ['RFQ', 'Customer', 'Customer email', 'Origin', 'Destination', 'Incoterm', 'Stage',
    'Cargo ready', 'Cargo lines', 'Weight (kg)', 'Volume (cbm)', 'Created', 'Updated'];
  const rows = rfqs.map((r) => [
    r.rfq_number, r.customer_name, r.customer_email, r.origin, r.destination, r.incoterms, stageLabel(r.stage),
    day(r.target_date), r.items_count ?? '', r.total_weight_kg ?? '', r.total_volume_cbm ?? '', day(r.created_at), day(r.updated_at),
  ]);
  return [header, ...rows].map((row) => row.map(csvCell).join(',')).join('\r\n');
}

// "INNSA" → { code: 'IN', name: 'India', flag: '🇮🇳' }. UN/LOCODEs start with the country code.
export function portCountry(code) {
  const raw = String(code || '').trim().toUpperCase();
  // Only a 5-letter UN/LOCODE (INNSA) starts with its country; an airport code (BOM) does not.
  if (!/^[A-Z]{2}[A-Z0-9]{3}$/.test(raw)) return null;
  const cc = raw.slice(0, 2);
  if (!/^[A-Z]{2}$/.test(cc)) return null;
  let name = cc;
  try {
    name = new Intl.DisplayNames(['en'], { type: 'region' }).of(cc) || cc;
  } catch {
    // Older browsers: keep the code.
  }
  if (name === cc) return null; // not a real country code
  const flag = String.fromCodePoint(...[...cc].map((c) => 0x1f1e6 + c.charCodeAt(0) - 65));
  return { code: cc, name, flag };
}

const INCOTERM_NAMES = {
  EXW: 'Ex Works', FCA: 'Free Carrier', FAS: 'Free Alongside Ship', FOB: 'Free On Board',
  CFR: 'Cost and Freight', CIF: 'Cost, Insurance and Freight', CPT: 'Carriage Paid To',
  CIP: 'Carriage and Insurance Paid To', DAP: 'Delivered at Place', DPU: 'Delivered at Place Unloaded',
  DDP: 'Delivered Duty Paid',
};

export function incotermName(code) {
  return INCOTERM_NAMES[String(code || '').trim().toUpperCase()] || '';
}

// Which list tab an RFQ belongs to (matches the server's stage groups).
export function stageGroupOf(stage) {
  const s = normalizeStage(stage);
  if (s === 'STAGE_RFQ_CREATED') return 'new';
  if (s === 'STAGE_WON' || s === 'STAGE_SHIPMENT_CREATED') return 'won';
  if (s === 'STAGE_LOST') return 'lost';
  return 'quoting';
}

export function countStages(rfqs) {
  const counts = { all: 0, new: 0, quoting: 0, won: 0, lost: 0 };
  (rfqs || []).forEach((r) => {
    counts.all += 1;
    counts[stageGroupOf(r.stage)] += 1;
  });
  return counts;
}

// Applies the list query (stage, search, incoterm, limit, offset) to RFQs held
// in the browser: demo data, or a server that returned everything unfiltered.
export function applyRfqQuery(all, params = {}) {
  const list = Array.isArray(all) ? all : [];
  const stage = String(params.stage || '').toLowerCase();
  const incoterm = String(params.incoterm || '').trim().toUpperCase();
  const search = String(params.search || '').trim().toLowerCase();
  const filtered = list.filter((r) => {
    if (stage && stage !== 'all' && stageGroupOf(r.stage) !== stage) return false;
    if (incoterm && incoterm !== 'ALL' && String(r.incoterms || '').toUpperCase() !== incoterm) return false;
    if (search) {
      const hay = [r.rfq_number, r.customer_name, r.customer_email, r.origin, r.destination, r.incoterms]
        .filter(Boolean).join(' ').toLowerCase();
      if (!hay.includes(search)) return false;
    }
    return true;
  });
  const limit = Math.max(1, Number(params.limit) || 50);
  const offset = Math.max(0, Number(params.offset) || 0);
  return {
    data: filtered.slice(offset, offset + limit),
    total_count: filtered.length,
    stage_counts: countStages(list),
  };
}
