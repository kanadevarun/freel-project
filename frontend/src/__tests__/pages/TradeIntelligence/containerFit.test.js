import { describe, it, expect } from 'vitest';
import { suggestContainers } from '../../../pages/public/trade-intelligence/references/container-sizes/data';

const pick = (cbm, kg) => suggestContainers(cbm, kg).find((s) => s.count === 1)?.spec.id;

describe('suggestContainers', () => {
  it('returns nothing for an empty load', () => {
    expect(suggestContainers(0, 0)).toEqual([]);
  });
  it('picks the smallest box that fits volume and weight', () => {
    expect(pick(20, 8000)).toBe('20GP'); // 20 CBM < 28.2 usable in a 20'
    expect(pick(30, 8000)).toBe('40GP'); // too big for a 20', fits a 40'
    expect(pick(62, 8000)).toBe('40HC'); // past 57.5 usable in a 40', fits a high cube
  });
  it('lets weight decide for dense cargo', () => {
    // 10 CBM fits any box by volume; 27,000 kg is over a 40' standard's 26,700 kg payload
    expect(pick(10, 27000)).toBe('20GP');
  });
  it('counts how many boxes a large load needs', () => {
    const hc = suggestContainers(140, 10000).find((s) => s.spec.id === '40HC');
    expect(hc.count).toBe(3); // 140 / (76.4 × 0.85 = 64.9) → 3 boxes
    expect(hc.volumePct).toBeLessThanOrEqual(100);
  });
});
