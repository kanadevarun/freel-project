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

