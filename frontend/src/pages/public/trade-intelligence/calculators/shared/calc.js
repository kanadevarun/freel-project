/**
 * calc.js — Pure calculation logic for the Trade Intelligence calculators.
 *
 * No React here, so every formula is unit-tested on its own
 * (src/__tests__/pages/TradeIntelligence/calc.test.js).
 */

// ── Units ────────────────────────────────────────────────────────────
export const LENGTH_UNITS = { cm: 0.01, m: 1, mm: 0.001, in: 0.0254, ft: 0.3048 };
export const WEIGHT_UNITS = { kg: 1, lb: 0.45359237 };
export const CBM_TO_CFT = 35.3146667;

/** A non-negative finite number, or 0 for blank/invalid input. */
export function num(value) {
  const n = typeof value === 'number' ? value : parseFloat(String(value ?? '').replace(/,/g, ''));
  return Number.isFinite(n) && n > 0 ? n : 0;
}

export function toMetres(value, unit = 'cm') {
  return num(value) * (LENGTH_UNITS[unit] ?? LENGTH_UNITS.cm);
}

export function toKg(value, unit = 'kg') {
  return num(value) * (WEIGHT_UNITS[unit] ?? 1);
}

/** Round up to the next step (e.g. 0.5 kg for air cargo). */
export function roundUpTo(value, step) {
  if (!step) return value;
  return Math.ceil(value / step - 1e-9) * step;
}

// ── CBM ──────────────────────────────────────────────────────────────
/**
 * Volume and weight of a list of carton lines.
 * Each line: { length, width, height, qty, weight } with dimensions in
 * `lengthUnit` and weight per carton in `weightUnit`.
 */
export function cartonTotals(lines, { lengthUnit = 'cm', weightUnit = 'kg' } = {}) {
  let cbm = 0;
  let weightKg = 0;
  let cartons = 0;
  const perLine = lines.map((line) => {
    const qty = Math.floor(num(line.qty));
    const unitCbm = toMetres(line.length, lengthUnit) * toMetres(line.width, lengthUnit) * toMetres(line.height, lengthUnit);
    const lineCbm = unitCbm * qty;
    const lineKg = toKg(line.weight, weightUnit) * qty;
    cbm += lineCbm;
    weightKg += lineKg;
    cartons += qty;
    return { unitCbm, cbm: lineCbm, weightKg: lineKg, qty };
  });
  return { cbm, cft: cbm * CBM_TO_CFT, weightKg, cartons, perLine };
}

// ── Containers ───────────────────────────────────────────────────────
// Typical internal dimensions (metres) and maximum payload of standard dry
// containers. Exact figures vary by manufacturer and container age; road
// weight limits in the origin and destination country can be lower.
export const CONTAINERS = [
  { id: '20GP', name: "20' Standard", length: 5.898, width: 2.352, height: 2.393, payloadKg: 28200, loadableCbm: 28 },
  { id: '40GP', name: "40' Standard", length: 12.032, width: 2.352, height: 2.393, payloadKg: 26700, loadableCbm: 58 },
  { id: '40HC', name: "40' High Cube", length: 12.032, width: 2.352, height: 2.698, payloadKg: 26500, loadableCbm: 68 },
];

export function containerVolume(c) {
  return c.length * c.width * c.height;
}

/** Smallest single container whose practical loadable volume and payload fit the cargo, or null. */
export function suggestContainer(cbm, weightKg) {
  return CONTAINERS.find((c) => cbm <= c.loadableCbm && weightKg <= c.payloadKg) || null;
}

/**
 * How many identical cartons fit in a container when stacked in one
 * orientation on a simple grid. `upright` limits rotation to turning the
 * carton on its base (keeps "this way up" cartons upright).
 */
export function cartonsPerContainer(container, carton, { upright = false } = {}) {
  const l = carton.length;
  const w = carton.width;
  const h = carton.height;
  if (!(l > 0 && w > 0 && h > 0)) return { count: 0, byVolume: 0, byWeight: Infinity, layout: null, limitedBy: null };

  const orientations = upright
    ? [[l, w, h], [w, l, h]]
    : [[l, w, h], [w, l, h], [l, h, w], [h, l, w], [w, h, l], [h, w, l]];

  let best = { count: 0, layout: null };
  for (const [a, b, c] of orientations) {
    const along = Math.floor(container.length / a + 1e-9);
    const across = Math.floor(container.width / b + 1e-9);
    const high = Math.floor(container.height / c + 1e-9);
    const count = along * across * high;
    if (count > best.count) best = { count, layout: { along, across, high, dims: [a, b, c] } };
  }

  const byWeight = carton.weightKg > 0 ? Math.floor(container.payloadKg / carton.weightKg) : Infinity;
  const count = Math.min(best.count, byWeight);
  return {
    count,
    byVolume: best.count,
    byWeight,
    layout: best.layout,
    limitedBy: count === 0 ? null : byWeight < best.count ? 'weight' : 'space',
  };
}

// ── Volumetric / chargeable weight ───────────────────────────────────
export const VOLUMETRIC_DIVISORS = [
  { id: 'air', label: 'Air cargo (IATA)', divisor: 6000, roundStep: 0.5 },
  { id: 'express', label: 'Express / courier', divisor: 5000, roundStep: 0.5 },
];

/** Volumetric weight in kg from volume in CBM and a cm³/kg divisor. */
export function volumetricWeight(cbm, divisor) {
  if (!divisor) return 0;
  return (cbm * 1_000_000) / divisor;
}

export function chargeableWeight({ cbm, actualKg, divisor, roundStep = 0 }) {
  const volumetricKg = volumetricWeight(cbm, divisor);
  const raw = Math.max(volumetricKg, actualKg);
  return {
    volumetricKg,
    actualKg,
    chargeableKg: raw > 0 ? roundUpTo(raw, roundStep) : 0,
    basis: raw === 0 ? null : volumetricKg > actualKg ? 'volume' : 'weight',
  };
}

/** Sea LCL "weight or measure": 1 CBM is charged like 1,000 kg, minimum 1 revenue ton. */
export function revenueTons(cbm, weightKg, { minimum = 1 } = {}) {
  const tonnes = weightKg / 1000;
  const wm = Math.max(cbm, tonnes);
  return { wm: wm > 0 ? Math.max(wm, minimum) : 0, basis: wm === 0 ? null : cbm >= tonnes ? 'volume' : 'weight' };
}

// ── Freight cost ─────────────────────────────────────────────────────
/**
 * Build up a freight cost from a base rate and extra charges.
 * charges: [{ label, amount, basis: 'unit' | 'flat' }]
 */
export function freightCost({ quantity, baseRate, minimumCharge = 0, charges = [] }) {
  const qty = num(quantity);
  const baseRaw = qty * num(baseRate);
  const base = qty > 0 ? Math.max(baseRaw, num(minimumCharge)) : 0;
  const lines = charges
    .filter((c) => num(c.amount) > 0)
    .map((c) => ({ label: c.label || 'Other charge', basis: c.basis, total: c.basis === 'unit' ? num(c.amount) * qty : num(c.amount) }));
  const extras = lines.reduce((sum, l) => sum + l.total, 0);
  return { base, minimumApplied: qty > 0 && baseRaw < num(minimumCharge), lines, total: base + extras };
}

// ── Transit time ─────────────────────────────────────────────────────
export function addDays(date, days) {
  const d = new Date(date.getTime());
  d.setDate(d.getDate() + days);
  return d;
}

/**
 * Door-to-door timeline from stages of { label, min, max } days.
 * Returns each stage's earliest/latest end date and the overall arrival window.
 */
export function transitTimeline(startDate, stages) {
  let minTotal = 0;
  let maxTotal = 0;
  const timeline = stages.map((s) => {
    const min = Math.max(0, Math.round(num(s.min)));
    const max = Math.max(min, Math.round(num(s.max)));
    minTotal += min;
    maxTotal += max;
    return { ...s, min, max, earliest: addDays(startDate, minTotal), latest: addDays(startDate, maxTotal) };
  });
  return { timeline, minTotal, maxTotal, earliest: addDays(startDate, minTotal), latest: addDays(startDate, maxTotal) };
}

// ── Indian import duty ───────────────────────────────────────────────
// Customs Valuation Rules: when actual freight or insurance is not known,
// customs adds 20% of FOB for freight and 1.125% of FOB for insurance.
export const DEFAULT_FREIGHT_PCT = 20;
export const DEFAULT_INSURANCE_PCT = 1.125;

/**
 * Estimate Indian import duty.
 * - Assessable value (AV) = (FOB + freight + insurance) × exchange rate
 * - BCD and AIDC on AV; Social Welfare Surcharge (SWS) on BCD
 * - IGST and compensation cess on AV + BCD + AIDC + SWS
 */
export function indiaImportDuty({
  fob, freight, insurance, exchangeRate = 1,
  freightUnknown = false, insuranceUnknown = false,
  bcdPct = 0, aidcPct = 0, swsPct = 10, igstPct = 0, cessPct = 0,
}) {
  const fobV = num(fob);
  const freightV = freightUnknown ? fobV * (DEFAULT_FREIGHT_PCT / 100) : num(freight);
  const insuranceV = insuranceUnknown ? fobV * (DEFAULT_INSURANCE_PCT / 100) : num(insurance);
  const fx = num(exchangeRate) || 1;
  const assessable = (fobV + freightV + insuranceV) * fx;

  const bcd = assessable * (num(bcdPct) / 100);
  const aidc = assessable * (num(aidcPct) / 100);
  const sws = bcd * (num(swsPct) / 100);
  const igstBase = assessable + bcd + aidc + sws;
  const igst = igstBase * (num(igstPct) / 100);
  const cess = igstBase * (num(cessPct) / 100);
  const total = bcd + aidc + sws + igst + cess;

  return {
    freight: freightV * fx,
    insurance: insuranceV * fx,
    assessable,
    bcd, aidc, sws, igstBase, igst, cess,
    total,
    customsDuty: bcd + aidc + sws,
    effectivePct: assessable > 0 ? (total / assessable) * 100 : 0,
    landedCost: assessable + total,
  };
}

// ── Formatting ───────────────────────────────────────────────────────
export function fmt(value, digits = 2) {
  if (!Number.isFinite(value)) return '—';
  return value.toLocaleString('en-IN', { minimumFractionDigits: 0, maximumFractionDigits: digits });
}

export function fmtMoney(value, currency = 'INR') {
  if (!Number.isFinite(value)) return '—';
  try {
    return value.toLocaleString('en-IN', { style: 'currency', currency, maximumFractionDigits: 2 });
  } catch {
    return `${currency} ${fmt(value)}`;
  }
}

export function fmtDate(date) {
  return date.toLocaleDateString('en-IN', { weekday: 'short', day: 'numeric', month: 'short', year: 'numeric' });
}
