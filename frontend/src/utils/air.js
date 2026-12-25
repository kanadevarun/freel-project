// Air freight rules, matching backend/internal/air (AWB check digit, chargeable
// weight) so forms can check input as it is typed.

export const MODE_SEA = 'SEA';
export const MODE_AIR = 'AIR';
export const isAir = (mode) => String(mode || '').toUpperCase().includes(MODE_AIR);

/** "157 1234 5675" → "157-12345675", or null if not a valid air waybill number. */
export function normalizeAwb(input) {
  const s = String(input || '');
  if (/[^0-9 -]/.test(s)) return null;
  const d = s.replace(/[ -]/g, '');
  if (d.length !== 11) return null;
  if (Number(d.slice(3, 10)) % 7 !== Number(d[10])) return null;
  return `${d.slice(0, 3)}-${d.slice(3)}`;
}

/** The higher of actual and volumetric weight (cm³ ÷ 6000), rounded up to the next half kilo. */
export function chargeableWeightKg(actualKg, volumeCbm) {
  const vol = (Number(volumeCbm) || 0) * 1_000_000 / 6000;
  const w = Math.max(Number(actualKg) || 0, vol, 0);
  return Math.ceil(w * 2) / 2;
}

// Airlines set up for air bookings; names match the carriers table (migration 153).
export const AIRLINES = [
  'Qatar Airways Cargo', 'Emirates SkyCargo', 'Cathay Cargo', 'Lufthansa Cargo', 'Air France Cargo',
  'KLM Cargo', 'Air India Cargo', 'IndiGo CarGo', 'Singapore Airlines Cargo', 'Turkish Cargo', 'Etihad Cargo',
];

// IATA special handling codes most forwarders use.
export const SPECIAL_HANDLING = [
  { code: 'DGR', label: 'Dangerous goods' },
  { code: 'PER', label: 'Perishable' },
  { code: 'PIL', label: 'Pharmaceuticals' },
  { code: 'AVI', label: 'Live animals' },
  { code: 'VAL', label: 'Valuables' },
  { code: 'HEA', label: 'Heavy cargo' },
];
