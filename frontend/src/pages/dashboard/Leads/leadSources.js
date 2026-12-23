// One list of lead sources for the add/edit forms, the lead page and the list filter.
// Values are saved as-is, so existing leads keep matching.
export const LEAD_SOURCES = [
  { value: 'Website', label: 'Website' },
  { value: 'EMAIL', label: 'Email enquiry' },
  { value: 'Referral', label: 'Referral' },
  { value: 'LinkedIn', label: 'LinkedIn' },
  { value: 'Trade Show', label: 'Trade show' },
  { value: 'Cold Outreach', label: 'Cold outreach' },
  { value: 'ImportYeti', label: 'ImportYeti' },
  { value: 'Other', label: 'Other' },
];

const KNOWN = Object.fromEntries(LEAD_SOURCES.map((s) => [s.value, s.label]));

// Older and imported leads use codes such as INBOUND_EMAIL or PARTNER_REFERRAL.
export function sourceLabel(value) {
  if (!value) return '';
  if (KNOWN[value]) return KNOWN[value];
  const words = String(value).replace(/[_-]+/g, ' ').trim().toLowerCase();
  return words.charAt(0).toUpperCase() + words.slice(1);
}

// Options for a select: the standard list plus any other values already in use,
// so a lead's saved source is never shown as empty or lost on save.
export function sourceOptions(...extraValues) {
  const seen = new Set(LEAD_SOURCES.map((s) => s.value));
  const extra = [];
  for (const v of extraValues.flat()) {
    if (v && !seen.has(v)) {
      seen.add(v);
      extra.push({ value: v, label: sourceLabel(v) });
    }
  }
  return [...LEAD_SOURCES, ...extra];
}
