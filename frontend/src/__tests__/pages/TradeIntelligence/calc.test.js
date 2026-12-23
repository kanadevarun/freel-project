import { describe, it, expect } from 'vitest';
import {
  num, toMetres, roundUpTo, cartonTotals, CONTAINERS, suggestContainer, cartonsPerContainer,
  volumetricWeight, chargeableWeight, revenueTons, freightCost, transitTimeline, indiaImportDuty,
} from '../../../pages/public/trade-intelligence/calculators/shared/calc';

const c20 = CONTAINERS.find((c) => c.id === '20GP');

describe('input helpers', () => {
  it('treats blank, negative and invalid input as 0', () => {
    expect(num('')).toBe(0);
    expect(num('-5')).toBe(0);
    expect(num('abc')).toBe(0);
    expect(num('1,250.5')).toBe(1250.5);
  });

  it('converts lengths to metres', () => {
    expect(toMetres(100, 'cm')).toBeCloseTo(1);
    expect(toMetres(12, 'in')).toBeCloseTo(0.3048);
  });

  it('rounds up to a step', () => {
    expect(roundUpTo(10.1, 0.5)).toBe(10.5);
    expect(roundUpTo(10.5, 0.5)).toBe(10.5);
    expect(roundUpTo(10.51, 0.5)).toBe(11);
  });
});

describe('CBM', () => {
  it('adds volume and weight across carton lines', () => {
    const r = cartonTotals([
      { length: 50, width: 40, height: 30, qty: 10, weight: 12 },
      { length: 100, width: 100, height: 100, qty: 1, weight: 50 },
    ]);
    expect(r.cbm).toBeCloseTo(0.6 + 1);
    expect(r.weightKg).toBe(170);
    expect(r.cartons).toBe(11);
    expect(r.cft).toBeCloseTo(1.6 * 35.3146667);
  });

  it('suggests the smallest container that fits', () => {
    expect(suggestContainer(20, 10000)?.id).toBe('20GP');
    expect(suggestContainer(40, 10000)?.id).toBe('40GP');
    expect(suggestContainer(62, 10000)?.id).toBe('40HC');
    expect(suggestContainer(80, 10000)).toBeNull();
    expect(suggestContainer(20, 27000)?.id).toBe('20GP');
    expect(suggestContainer(20, 30000)).toBeNull();
  });
});

describe('container load', () => {
  it('finds the best orientation on a grid', () => {
    const r = cartonsPerContainer(c20, { length: 0.6, width: 0.4, height: 0.4 });
    // 9 x 5 x 5 = 225 in the best orientation
    expect(r.byVolume).toBe(Math.max(
      Math.floor(5.898 / 0.6) * Math.floor(2.352 / 0.4) * Math.floor(2.393 / 0.4),
      Math.floor(5.898 / 0.4) * Math.floor(2.352 / 0.6) * Math.floor(2.393 / 0.4),
      Math.floor(5.898 / 0.4) * Math.floor(2.352 / 0.4) * Math.floor(2.393 / 0.6),
    ));
    expect(r.limitedBy).toBe('space');
  });

  it('keeps cartons upright when asked', () => {
    const free = cartonsPerContainer(c20, { length: 1.2, width: 1.0, height: 2.5 });
    const upright = cartonsPerContainer(c20, { length: 1.2, width: 1.0, height: 2.5 }, { upright: true });
    expect(upright.count).toBe(0); // 2.5 m tall never fits upright in 2.393 m
    expect(free.count).toBeGreaterThan(0);
  });

  it('caps the count by payload', () => {
    const r = cartonsPerContainer(c20, { length: 0.5, width: 0.5, height: 0.5, weightKg: 500 });
    expect(r.byWeight).toBe(Math.floor(28200 / 500));
    expect(r.count).toBe(r.byWeight);
    expect(r.limitedBy).toBe('weight');
  });
});

describe('volumetric and chargeable weight', () => {
  it('uses the IATA 6000 divisor', () => {
    expect(volumetricWeight(1, 6000)).toBeCloseTo(166.667, 2);
  });

  it('charges the greater of actual and volumetric, rounded up', () => {
    const r = chargeableWeight({ cbm: 0.6, actualKg: 80, divisor: 6000, roundStep: 0.5 });
    expect(r.volumetricKg).toBeCloseTo(100);
    expect(r.chargeableKg).toBe(100);
    expect(r.basis).toBe('volume');
    const heavy = chargeableWeight({ cbm: 0.1, actualKg: 40.2, divisor: 6000, roundStep: 0.5 });
    expect(heavy.chargeableKg).toBe(40.5);
    expect(heavy.basis).toBe('weight');
  });

  it('computes LCL weight-or-measure with a 1 RT minimum', () => {
    expect(revenueTons(2.4, 1800)).toEqual({ wm: 2.4, basis: 'volume' });
    expect(revenueTons(1.2, 3000)).toEqual({ wm: 3, basis: 'weight' });
    expect(revenueTons(0.3, 100).wm).toBe(1);
  });
});

describe('freight cost', () => {
  it('adds per-unit and flat charges to the base', () => {
    const r = freightCost({
      quantity: 100,
      baseRate: 2.5,
      charges: [
        { label: 'Fuel', amount: 0.5, basis: 'unit' },
        { label: 'Docs', amount: 40, basis: 'flat' },
        { label: 'Empty', amount: '', basis: 'flat' },
      ],
    });
    expect(r.base).toBe(250);
    expect(r.lines).toHaveLength(2);
    expect(r.total).toBe(250 + 50 + 40);
  });

  it('applies the minimum charge', () => {
    const r = freightCost({ quantity: 10, baseRate: 2, minimumCharge: 75 });
    expect(r.base).toBe(75);
    expect(r.minimumApplied).toBe(true);
  });
});

describe('transit time', () => {
  it('adds stage ranges to a start date', () => {
    const start = new Date(2027, 0, 1);
    const r = transitTimeline(start, [
      { label: 'Origin', min: 2, max: 3 },
      { label: 'Sea', min: 20, max: 25 },
      { label: 'Customs', min: 1, max: 3 },
    ]);
    expect(r.minTotal).toBe(23);
    expect(r.maxTotal).toBe(31);
    expect(r.earliest.getDate()).toBe(24);
    expect(r.latest.getMonth()).toBe(1);
    expect(r.timeline[1].earliest.getDate()).toBe(23);
  });

  it('never lets max fall below min', () => {
    const r = transitTimeline(new Date(2027, 0, 1), [{ label: 'x', min: 5, max: 2 }]);
    expect(r.maxTotal).toBe(5);
  });
});

describe('India import duty', () => {
  it('stacks BCD, SWS and IGST on the assessable value', () => {
    const r = indiaImportDuty({ fob: 1000, freight: 100, insurance: 10, exchangeRate: 80, bcdPct: 10, swsPct: 10, igstPct: 18 });
    expect(r.assessable).toBeCloseTo(88800);
    expect(r.bcd).toBeCloseTo(8880);
    expect(r.sws).toBeCloseTo(888);
    expect(r.igst).toBeCloseTo((88800 + 8880 + 888) * 0.18);
    expect(r.total).toBeCloseTo(8880 + 888 + 17742.24);
  });

  it('uses customs defaults when freight and insurance are unknown', () => {
    const r = indiaImportDuty({ fob: 1000, exchangeRate: 1, freightUnknown: true, insuranceUnknown: true });
    expect(r.freight).toBeCloseTo(200);
    expect(r.insurance).toBeCloseTo(11.25);
    expect(r.assessable).toBeCloseTo(1211.25);
  });

  it('charges SWS on BCD only and cess on the IGST base', () => {
    const r = indiaImportDuty({ fob: 100, exchangeRate: 1, bcdPct: 10, aidcPct: 5, swsPct: 10, cessPct: 10 });
    expect(r.sws).toBeCloseTo(1);
    expect(r.cess).toBeCloseTo((100 + 10 + 5 + 1) * 0.1);
  });
});
