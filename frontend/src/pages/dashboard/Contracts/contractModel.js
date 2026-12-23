// Same rule as the backend (contracts/dl.go effectiveStatusSQL): a contract still
// saved as ACTIVE after its expiry date counts as EXPIRED.
const dayOf = (d) => String(d || '').slice(0, 10);

export function effectiveContractStatus(c, today = new Date().toISOString().slice(0, 10)) {
  if (!c) return '';
  if (c.archived_at || String(c.status).toUpperCase() === 'ARCHIVED') return 'ARCHIVED';
  const st = String(c.status || '').toUpperCase();
  if (st === 'ACTIVE' && c.expiry_date && dayOf(c.expiry_date) < today) return 'EXPIRED';
  return st;
}

function daysUntil(date, today) {
  return Math.round((new Date(`${dayOf(date)}T00:00:00Z`) - new Date(`${today}T00:00:00Z`)) / 86400000);
}

export function contractOverview(contracts, today = new Date().toISOString().slice(0, 10)) {
  const live = contracts.filter((c) => effectiveContractStatus(c, today) !== 'ARCHIVED');
  const status = (c) => effectiveContractStatus(c, today);
  const active = live.filter((c) => status(c) === 'ACTIVE');
  return {
    total_contracts: live.length,
    active_contracts: active.length,
    expired_contracts: live.filter((c) => status(c) === 'EXPIRED').length,
    draft_contracts: live.filter((c) => status(c) === 'DRAFT').length,
    expiring_soon: active.filter((c) => c.expiry_date && daysUntil(c.expiry_date, today) >= 0 && daysUntil(c.expiry_date, today) <= 30).length,
    total_value: active.reduce((n, c) => n + Number(c.contract_value || c.total_value || 0), 0),
  };
}
