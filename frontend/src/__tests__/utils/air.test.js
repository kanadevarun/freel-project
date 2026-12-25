import { describe, it, expect } from 'vitest';
import { normalizeAwb, chargeableWeightKg, isAir } from '../../utils/air';

describe('air rules', () => {
  it('checks the AWB check digit like the server', () => {
    expect(normalizeAwb('157 1234 5675')).toBe('157-12345675');
    expect(normalizeAwb('15712345675')).toBe('157-12345675');
    expect(normalizeAwb('157-12345674')).toBeNull();
    expect(normalizeAwb('157-1234567')).toBeNull();
    expect(normalizeAwb('15A-12345675')).toBeNull();
    expect(normalizeAwb('')).toBeNull();
  });
  it('charges the higher of actual and volumetric weight', () => {
    expect(chargeableWeightKg(100, 0.3)).toBe(100);
    expect(chargeableWeightKg(100, 1.2)).toBe(200);
    expect(chargeableWeightKg(10.2, 0)).toBe(10.5);
    expect(chargeableWeightKg(0, 0)).toBe(0);
  });
  it('reads mode text', () => {
    expect(isAir('AIR')).toBe(true);
    expect(isAir('Air Freight')).toBe(true);
    expect(isAir('SEA')).toBe(false);
    expect(isAir(undefined)).toBe(false);
  });
});
