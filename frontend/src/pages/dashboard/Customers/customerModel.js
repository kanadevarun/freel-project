// Customer list rules, the same as the backend's (customers/dl.go), so demo mode
// filters, counts and pages customers exactly like the real server.

const up = (v) => String(v || '').toUpperCase();
const isAll = (v) => !v || up(v) === 'ALL';

export function matchesCustomer(c, { status, customer_type: type, country, search, include_archived: includeArchived } = {}) {
  if (!includeArchived && c.archived_at) return false;
  if (!isAll(status) && up(c.status) !== up(status)) return false;
  if (!isAll(type) && up(c.customer_type) !== up(type)) return false;
  if (!isAll(country) && (c.country || '') !== country) return false;
  const q = String(search || '').trim().toLowerCase();
  if (q) {
    const fields = [c.name, c.trading_name, c.customer_code, c.contact_email, c.contact_name, c.contact_phone, c.city, c.country];
    if (!fields.some((f) => String(f || '').toLowerCase().includes(q))) return false;
  }
  return true;
}

export function listCustomers(all, params = {}) {
  const filtered = all.filter((c) => matchesCustomer(c, params));
  const limit = Number(params.limit) > 0 ? Number(params.limit) : 10;
  const page = Number(params.page) > 0 ? Number(params.page) : 1;
  return {
    customers: filtered.slice((page - 1) * limit, page * limit),
    total: filtered.length,
    page,
    limit,
  };
}

// Same counts as GetKPIs: archived customers are left out; "need attention" is
// at risk, churned, or a health score under 60.
export function customerKpis(all, { withActiveContracts = 0, revenueYtd = 0 } = {}) {
  const live = all.filter((c) => !c.archived_at);
  return {
    total_customers: live.length,
    active_customers: live.filter((c) => up(c.status) === 'ACTIVE').length,
    with_active_contracts: withActiveContracts,
    total_revenue_ytd: revenueYtd,
    requiring_attention: live.filter((c) => ['AT_RISK', 'CHURNED'].includes(up(c.status)) || Number(c.health_score) < 60).length,
  };
}

// Same thresholds as HealthStatusFromScore in the backend.
export function healthStatusFromScore(score) {
  const s = Number(score);
  if (s >= 80) return 'HEALTHY';
  if (s >= 60) return 'WATCH';
  if (s >= 30) return 'AT_RISK';
  return 'CRITICAL';
}
