import { describe, it, expect } from 'vitest';
import { parseRateSheet, priceRateCard, splitRows, TEMPLATE_CSV } from '../../../pages/dashboard/RateManagement/airRateSheet';

describe('air rate sheet import', () => {
  it('reads the template row into a rate card', () => {
    const { cards, missing } = parseRateSheet(TEMPLATE_CSV);
    expect(missing).toEqual([]);
    expect(cards).toHaveLength(1);
    expect(cards[0]).toMatchObject({
      airline_code: 'EK', origin_airport: 'BOM', destination_airport: 'DXB', min_charge: 75,
      rate_normal: 3.1, rate_45: 2.4, rate_1000: 1.5, fuel_per_kg: 0.85, valid_from: '2027-01-01',
    });
  });

  it('accepts common header names, tabs from Excel, and empty weight breaks', () => {
    const text = 'Carrier\tCode\tFrom\tTo\tN\t+45\t+100\tValid From\tValid To\nQatar Airways Cargo\tQR\tdel\tdoh\t2.9\t\t1.8\t2027-01-01\t2027-01-31\n';
    const { cards, missing } = parseRateSheet(text);
    expect(missing).toEqual([]);
    expect(cards[0]).toMatchObject({ airline_name: 'Qatar Airways Cargo', airline_code: 'QR', origin_airport: 'del', rate_normal: 2.9, rate_45: null, rate_100: 1.8 });
  });

  it('names the columns a sheet is missing', () => {
    expect(parseRateSheet('airline,origin\nEK,BOM').missing).toEqual(['airline_code', 'destination_airport', 'rate_normal', 'valid_from', 'valid_to']);
  });

  it('keeps commas inside quoted cells and skips blank lines', () => {
    expect(splitRows('a,b\r\n"x, y",z\r\n\r\n')).toEqual([['a', 'b'], ['x, y', 'z']]);
  });
});

describe('rate card price (same cases as the backend test)', () => {
  const card = { min_charge: 75, rate_normal: 3.1, rate_45: 2.4, rate_100: 1.95, rate_300: 1.7, fuel_per_kg: 0.85, security_per_kg: 0.15 };
  it.each([
    [10, 'N', 75], [40, '45', 108], [45, '45', 108], [90, '100', 195], [120, '100', 234], [400, '300', 680],
  ])('%s kg uses the %s break', (kg, brk, freight) => {
    const p = priceRateCard(card, kg);
    expect(p.weight_break).toBe(brk);
    expect(p.freight).toBe(freight);
    expect(p.total).toBe(freight + kg);
  });
});
