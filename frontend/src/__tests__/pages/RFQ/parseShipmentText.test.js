import { describe, it, expect } from 'vitest';
import { parseShipmentText } from '../../../pages/dashboard/RFQ/utils/parseShipmentText';

describe('parseShipmentText', () => {
  it('reads an air quote request with codes in brackets', () => {
    const r = parseShipmentText(`Hi team,
Please quote air freight for 2 pallets from Mumbai (BOM) to Dubai (DXB).
Gross weight 310 kg, volume 2.4 CBM. Terms FCA. Cargo ready Monday.
Thanks,
Priya Shah
Apex Global Logistics Corp`);
    expect(r.data).toMatchObject({ origin: 'BOM', destination: 'DXB', weight_kg: 310, volume_cbm: 2.4, pieces: 2, incoterms: 'FCA', transport_mode: 'AIR' });
    expect(r.missing_fields).toEqual([]);
    expect(r.confidence_score).toBe(100);
  });

  it('turns city names into airport codes', () => {
    const r = parseShipmentText('Need a rate from New Delhi to Frankfurt for 1,250 kgs, commodity: pharma samples');
    expect(r.data).toMatchObject({ origin: 'DEL', destination: 'FRA', weight_kg: 1250, commodity: 'pharma samples' });
    expect(r.missing_fields).toEqual(['incoterms']);
  });

  it('reads a bare code route and tonnes', () => {
    const r = parseShipmentText('BOM-SIN 1.5 tonnes 6 cbm DAP');
    expect(r.data).toMatchObject({ origin: 'BOM', destination: 'SIN', weight_kg: 1500, volume_cbm: 6, incoterms: 'DAP' });
  });

  it('keeps an unknown place as written', () => {
    const r = parseShipmentText('Ship from Ahmedabad to Kuwait City, 400 kg');
    expect(r.data.weight_kg).toBe(400);
    expect(r.data.origin).toBeTruthy();
    expect(r.data.destination).toBeTruthy();
  });

  it('marks a sea request as sea', () => {
    expect(parseShipmentText('1x40HC container FOB from Nhava Sheva to Rotterdam').data).toMatchObject({ transport_mode: 'SEA', incoterms: 'FOB' });
  });

  it('does not read units or terms as airports', () => {
    const r = parseShipmentText('Total 2.4 CBM, FOB, AWB to follow');
    expect(r.data.origin).toBeUndefined();
    expect(r.data.destination).toBeUndefined();
  });

  it('returns nothing found for unrelated text', () => {
    const r = parseShipmentText('Happy new year to you and your family!');
    expect(r.confidence_score).toBe(0);
    expect(r.missing_fields).toEqual(['origin', 'destination', 'weight', 'incoterms']);
  });
});

describe('parseShipmentText: pallet sizes, ready date, dangerous goods', () => {
  it('works out volume from per-piece sizes', () => {
    const r = parseShipmentText('2 pallets, each pallet is 120 x 100 x 100 cm. Ready on Monday.');
    expect(r.data).toMatchObject({ volume_cbm: 2.4, pieces: 2, ready_date: 'Monday', dimensions: '120 x 100 x 100 cm' });
  });
  it('keeps a stated volume over sizes', () => {
    expect(parseShipmentText('3 cartons 50x40x30 cm, total 0.5 cbm').data.volume_cbm).toBe(0.5);
  });
  it('reads dangerous goods both ways', () => {
    expect(parseShipmentText('Lithium batteries UN3480').data.dangerous_goods).toBe(true);
    expect(parseShipmentText('Non-DG general cargo').data.dangerous_goods).toBe(false);
    expect(parseShipmentText('Auto parts').data.dangerous_goods).toBeUndefined();
  });
});
