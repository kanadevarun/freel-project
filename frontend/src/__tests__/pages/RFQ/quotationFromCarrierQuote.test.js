import { describe, it, expect } from 'vitest';
import { quotationFromCarrierQuote } from '../../../pages/dashboard/RFQ/quotationFromCarrierQuote';

const rfq = { id: 190, rfq_number: 'RFQ-2026-DEV-AIR-01', customer_id: 101, customer_name: 'Apex', origin: 'Mumbai', origin_code: 'BOM', destination: 'Dubai', destination_code: 'DXB', transport_mode: 'AIR' };
const sum = (cs, k) => Math.round(cs.reduce((a, c) => a + c[k], 0) * 100) / 100;

describe('quotationFromCarrierQuote', () => {
  it('splits the buy total into freight plus itemized charges, and the lines add up to the sell price', () => {
    const { body, charges } = quotationFromCarrierQuote(rfq, {
      carrier_name: 'Emirates SkyCargo', buy_price: 1000, sell_price: 1200, currency: 'USD',
      charges: [{ type: 'FUEL_SURCHARGE', amount: 300 }, { type: 'DOCUMENTATION', description: 'AWB fee', amount: 33.33 }],
    });
    expect(body).toMatchObject({ rfq_id: 190, customer_id: 101, origin_code: 'BOM', destination_code: 'DXB', currency: 'USD' });
    expect(charges.map((c) => c.charge_name)).toEqual(['Air freight (Emirates SkyCargo)', 'Fuel surcharge', 'AWB fee']);
    expect(sum(charges, 'cost_amount')).toBe(1000);
    expect(sum(charges, 'unit_price')).toBe(1200);
  });

  it('uses one all-in line when the itemized charges do not fit the buy total', () => {
    const { charges } = quotationFromCarrierQuote(rfq, {
      carrier_name: 'Emirates SkyCargo', buy_price: 100, sell_price: 150,
      charges: [{ type: 'CUSTOMS', description: 'More', amount: 100 }, { type: 'DOCUMENTATION', amount: 50 }],
    });
    expect(charges).toHaveLength(1);
    expect(charges[0]).toMatchObject({ cost_amount: 100, unit_price: 150, notes: 'Includes More, Documentation' });
  });

  it('still prices a quote with no buy cost', () => {
    const { charges } = quotationFromCarrierQuote(rfq, { carrier_name: 'Qatar Airways Cargo', buy_price: 0, sell_price: 500 });
    expect(charges).toEqual([expect.objectContaining({ cost_amount: 0, unit_price: 500 })]);
  });
});
