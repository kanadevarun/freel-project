// Rate rules shared by the Rate Management page and demo mode.
// They mirror the backend (internal/rates/validity_engine.go and dl.go ListRates/GetRatesSummary),
// so demo mode shows the same statuses, counts and filter results as a real account.

const DAY = 86400000;
const dayOf = (value) => {
  if (!value) return null;
  const s = String(value).slice(0, 10);
  const t = Date.parse(`${s}T00:00:00Z`);
  return Number.isNaN(t) ? null : t;
};
const todayOf = (now) => dayOf(new Date(now).toISOString());

/** Status worked out from the dates, same as CalculateRateValidity. Returns { status, days }. */
export function rateStatus(rate, now = Date.now()) {
  const today = todayOf(now);
  const eff = dayOf(rate?.effective_date);
  const exp = dayOf(rate?.expiry_date);
  const days = exp == null ? null : Math.round((exp - today) / DAY);
  if (rate?.status === 'ARCHIVED') return { status: 'ARCHIVED', days };
  if (exp == null || eff == null) return { status: rate?.status || 'DRAFT', days };
  if (exp < today) return { status: 'EXPIRED', days };
  if (eff > today) return { status: 'DRAFT', days };
  if (days <= 30) return { status: 'EXPIRING_SOON', days };
  return { status: 'ACTIVE', days };
}

const MODE_NAMES = { OCEAN_FCL: 'Ocean FCL', OCEAN_LCL: 'Ocean LCL', AIR: 'Air Freight', RAIL: 'Rail', ROAD: 'Road' };
const SERVICE_NAMES = { CY_CY: 'FCL', CFS_CFS: 'LCL' };

/** Demo sample rates use older field names and codes; give them the backend's. */
export function normalizeRate(r) {
  return {
    ...r,
    transport_mode: MODE_NAMES[r.transport_mode] || r.transport_mode,
    service_type: SERVICE_NAMES[r.service_type] || r.service_type,
    rate_reference: r.rate_reference || r.rate_code,
    carrier_code: r.carrier_code || r.carrier_scac,
    origin_port: r.origin_port || r.origin,
    destination_port: r.destination_port || r.destination,
    effective_date: r.effective_date || r.valid_from,
    expiry_date: r.expiry_date || r.valid_to,
    version_number: r.version_number || 1,
  };
}

const has = (v) => v != null && v !== '' && v !== 'ALL';
const like = (field, q) => String(field || '').toLowerCase().includes(String(q).toLowerCase());

/** Same conditions as the backend's ListRates. */
export function matchesRate(rate, params = {}, now = Date.now()) {
  const { status } = rateStatus(rate, now);
  const wanted = params.status;
  if (!has(wanted)) {
    if (status === 'ARCHIVED') return false;
  } else if (wanted === 'VALID') {
    if (status !== 'ACTIVE' && status !== 'EXPIRING_SOON') return false;
  } else if (status !== wanted) {
    return false;
  }
  if (has(params.rate_type) && rate.rate_type !== params.rate_type) return false;
  if (has(params.transport_mode) && rate.transport_mode !== params.transport_mode) return false;
  if (has(params.service_type) && rate.service_type !== params.service_type) return false;
  if (has(params.equipment_type) && rate.equipment_type !== params.equipment_type) return false;
  if (has(params.carrier_name) && rate.carrier_name !== params.carrier_name) return false;
  if (has(params.origin) && !like(rate.origin_port, params.origin) && !like(rate.origin_code, params.origin)) return false;
  if (has(params.destination) && !like(rate.destination_port, params.destination) && !like(rate.destination_code, params.destination)) return false;
  if (has(params.valid_date)) {
    const d = dayOf(params.valid_date);
    if (!(dayOf(rate.effective_date) <= d && dayOf(rate.expiry_date) >= d)) return false;
  }
  if (has(params.search)) {
    const fields = [rate.rate_reference, rate.carrier_name, rate.carrier_code, rate.origin_port, rate.origin_code,
      rate.destination_port, rate.destination_code, rate.carrier_reference, rate.contract_reference];
    if (!fields.some((f) => like(f, params.search))) return false;
  }
  return true;
}

/** Same counts as the backend's rates summary (archived rates are not counted). */
export function rateSummary(list = [], now = Date.now()) {
  const live = list.filter((r) => rateStatus(r, now).status !== 'ARCHIVED');
  const count = (st) => live.filter((r) => rateStatus(r, now).status === st).length;
  const total = live.length;
  const active = count('ACTIVE');
  const expiringSoon = count('EXPIRING_SOON');
  const expired = count('EXPIRED');
  const pct = (n) => (total ? (n / total) * 100 : 0);
  const lanes = new Set(live.map((r) => `${r.origin_port}->${r.destination_port}`));
  const carriers = {};
  live.forEach((r) => {
    const c = (carriers[r.carrier_name] ||= { carrier_name: r.carrier_name, carrier_code: r.carrier_code, lanes: new Set(), rate_count: 0 });
    c.rate_count += 1;
    c.lanes.add(`${r.origin_port}->${r.destination_port}`);
  });
  const top = Object.values(carriers)
    .sort((a, b) => b.rate_count - a.rate_count)
    .slice(0, 5)
    .map(({ lanes: l, ...c }) => ({ ...c, lane_count: l.size, share_pct: pct(c.rate_count) }));
  return {
    total_rates: total,
    active_rates: active,
    expiring_soon_rates: expiringSoon,
    expired_rates: expired,
    lanes_covered: lanes.size,
    active_pct: pct(active),
    expiring_soon_pct: pct(expiringSoon),
    expired_pct: pct(expired),
    top_carriers: top,
    recent_updates: [...live]
      .sort((a, b) => String(b.updated_at || '').localeCompare(String(a.updated_at || '')))
      .slice(0, 5)
      .map((r) => ({ ...r, dest_port: r.destination_port, status: rateStatus(r, now).status })),
  };
}
