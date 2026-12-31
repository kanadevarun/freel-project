import { isAir } from '../../../utils/air';

const round2 = (n) => Math.round(n * 100) / 100;

// Carrier charge type -> quotation charge category and a plain name.
const CHARGE_MAP = {
  FREIGHT: ['FREIGHT', 'Freight'],
  ORIGIN_CHARGE: ['ORIGIN', 'Origin handling'],
  DESTINATION_CHARGE: ['DESTINATION', 'Destination handling'],
  FUEL_SURCHARGE: ['SURCHARGE', 'Fuel surcharge'],
  SECURITY_SURCHARGE: ['SURCHARGE', 'Security surcharge'],
  DOCUMENTATION: ['DOCUMENTATION', 'Documentation'],
  CUSTOMS: ['CUSTOMS', 'Customs clearance'],
  INSURANCE: ['INSURANCE', 'Cargo insurance'],
  HANDLING: ['ORIGIN', 'Handling'],
  OTHER: ['OTHER', 'Other charge'],
};

/**
 * Turns the carrier quote picked on an RFQ into a draft customer quotation:
 * the RFQ gives customer and route, the carrier quote gives cost and sell price.
 * Each line keeps its buy cost; sell prices share the quote's markup, and the
 * last line takes the rounding so the lines add up to the agreed sell price.
 */
export function quotationFromCarrierQuote(rfq = {}, quote = {}) {
  const buy = Math.max(0, Number(quote.buy_price) || 0);
  const sell = Math.max(0, Number(quote.sell_price) || 0);
  const currency = quote.currency || rfq.currency || 'USD';
  const air = isAir(rfq.transport_mode);
  const carrier = quote.carrier_name || 'carrier';
  const mainName = `${air ? 'Air freight' : 'Freight'} (${carrier})`;

  const items = (quote.charges || [])
    .map((c) => ({ ...c, amount: Number(c.amount) || 0 }))
    .filter((c) => c.amount > 0);
  const itemized = items.reduce((a, c) => a + c.amount, 0);
  const named = (c) => {
    const [category, fallback] = CHARGE_MAP[String(c.type || '').toUpperCase()] || CHARGE_MAP.OTHER;
    return { category, name: String(c.description || '').trim() || fallback };
  };

  let lines;
  if (buy > 0 && items.length && itemized <= buy + 0.005) {
    // Itemized charges are part of the buy total; the rest is the freight itself.
    const base = round2(buy - itemized);
    lines = [
      ...(base > 0 ? [{ name: mainName, category: 'FREIGHT', cost: base }] : []),
      ...items.map((c) => ({ ...named(c), cost: c.amount })),
    ];
  } else {
    // No breakdown, or one that does not fit the buy total: one all-in line.
    const notes = items.length ? `Includes ${items.map((c) => named(c).name).join(', ')}` : '';
    lines = [{ name: mainName, category: 'FREIGHT', cost: buy, notes }];
  }

  const ratio = buy > 0 ? sell / buy : 0;
  let soFar = 0;
  const charges = lines.map((l, i) => {
    const price = i === lines.length - 1 ? round2(sell - soFar) : round2(l.cost * ratio);
    soFar = round2(soFar + price);
    return {
      charge_code: l.category.slice(0, 3),
      charge_name: l.name,
      charge_category: l.category,
      calculation_basis: 'FLAT',
      quantity: 1,
      unit_price: price,
      cost_amount: round2(l.cost),
      total_sell: price,
      currency,
      is_optional: false,
      notes: l.notes || '',
    };
  });

  const body = {
    rfq_id: rfq.id,
    rfq_number: rfq.rfq_number,
    customer_id: rfq.customer_id,
    customer_name: rfq.customer_name,
    origin: rfq.origin,
    origin_code: rfq.origin_code,
    destination: rfq.destination,
    destination_code: rfq.destination_code,
    service_type: rfq.service_type,
    transport_mode: rfq.transport_mode,
    carrier_name: quote.carrier_name,
    currency,
    valid_until: quote.valid_until ? String(quote.valid_until).slice(0, 10) : undefined,
    internal_notes: [`From ${carrier} quote${quote.quote_reference ? ` ${quote.quote_reference}` : ''} on ${rfq.rfq_number || 'the RFQ'}.`,
      quote.transit_time_days ? `Transit ${quote.transit_time_days} days.` : ''].filter(Boolean).join(' '),
  };

  return { body, charges };
}
