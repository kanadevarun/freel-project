import { describe, it, expect } from 'vitest';
import { AIRPORTS } from '../../../pages/public/trade-intelligence/references/airport-directory/data';
import { PORTS } from '../../../pages/public/trade-intelligence/references/port-directory/data';
import { CONTAINER_SPECS, CONTAINER_FAMILIES, feetInches, formatVolume } from '../../../pages/public/trade-intelligence/references/container-sizes/data';
import { COMMON_ITEMS, HAZARD_CLASSES, mainClass } from '../../../pages/public/trade-intelligence/references/dangerous-goods/data';
import { REGIONS } from '../../../pages/public/trade-intelligence/references/shared/regions';
import { matchesQuery, normalise } from '../../../pages/public/trade-intelligence/references/shared/search';
import { CONTAINERS } from '../../../pages/public/trade-intelligence/calculators/shared/calc';

const regionIds = new Set(REGIONS.map((r) => r.id));
const unique = (list) => new Set(list).size === list.length;

const ISO2 = {
  India: 'IN', 'Sri Lanka': 'LK', Bangladesh: 'BD', Pakistan: 'PK', 'United Arab Emirates': 'AE', Oman: 'OM', 'Saudi Arabia': 'SA', Qatar: 'QA',
  Türkiye: 'TR', China: 'CN', 'China (Hong Kong SAR)': 'HK', 'South Korea': 'KR', Taiwan: 'TW', Japan: 'JP', Singapore: 'SG', Malaysia: 'MY',
  Thailand: 'TH', Vietnam: 'VN', Indonesia: 'ID', Netherlands: 'NL', Belgium: 'BE', Germany: 'DE', 'United Kingdom': 'GB', France: 'FR',
  Spain: 'ES', Italy: 'IT', Greece: 'GR', Malta: 'MT', Poland: 'PL', Egypt: 'EG', Morocco: 'MA', Djibouti: 'DJ', Kenya: 'KE', Tanzania: 'TZ',
  'South Africa': 'ZA', Nigeria: 'NG', 'United States': 'US', Canada: 'CA', Mexico: 'MX', Panama: 'PA', Colombia: 'CO', Peru: 'PE',
  Brazil: 'BR', Argentina: 'AR', Chile: 'CL', Australia: 'AU', 'New Zealand': 'NZ',
};

describe('airport directory data', () => {
  it('has well-formed, unique IATA and ICAO codes', () => {
    expect(AIRPORTS.length).toBeGreaterThan(50);
    AIRPORTS.forEach((a) => {
      expect(a.iata).toMatch(/^[A-Z]{3}$/);
      expect(a.icao).toMatch(/^[A-Z]{4}$/);
      expect(regionIds.has(a.region)).toBe(true);
    });
    expect(unique(AIRPORTS.map((a) => a.iata))).toBe(true);
    expect(unique(AIRPORTS.map((a) => a.icao))).toBe(true);
  });

  it('uses V or O ICAO prefixes for Indian airports', () => {
    AIRPORTS.filter((a) => a.region === 'india').forEach((a) => expect(a.icao[0]).toBe('V'));
  });
});

describe('port directory data', () => {
  it('has unique five-character UN/LOCODEs whose country part matches the country', () => {
    expect(PORTS.length).toBeGreaterThan(50);
    PORTS.forEach((p) => {
      expect(p.locode).toMatch(/^[A-Z]{2}[A-Z2-9]{3}$/);
      expect(ISO2[p.country]).toBeDefined();
      expect(p.locode.slice(0, 2)).toBe(ISO2[p.country]);
      expect(regionIds.has(p.region)).toBe(true);
    });
    expect(unique(PORTS.map((p) => p.locode))).toBe(true);
  });
});

describe('container size data', () => {
  it('keeps tare + payload equal to max gross weight', () => {
    CONTAINER_SPECS.forEach((c) => expect(c.tareKg + c.payloadKg).toBe(c.maxGrossKg));
  });

  it('keeps capacity within 1% of inside length × width × height', () => {
    CONTAINER_SPECS.filter((c) => c.capacityCbm != null).forEach((c) => {
      const v = c.internal.l * c.internal.w * c.internal.h;
      expect(Math.abs(v - c.capacityCbm) / c.capacityCbm).toBeLessThan(0.01);
    });
  });

  it('matches the calculators for the three dry containers', () => {
    CONTAINERS.forEach((calc) => {
      const ref = CONTAINER_SPECS.find((c) => c.id === calc.id);
      expect(ref).toBeDefined();
      expect(ref.internal).toEqual({ l: calc.length, w: calc.width, h: calc.height });
      expect(ref.payloadKg).toBe(calc.payloadKg);
    });
  });

  it('uses known families and formats units', () => {
    const families = new Set(CONTAINER_FAMILIES.map((f) => f.id));
    CONTAINER_SPECS.forEach((c) => expect(families.has(c.family)).toBe(true));
    expect(feetInches(5.898)).toBe('19\' 4"');
    expect(feetInches(2.698)).toBe('8\' 10"');
    expect(formatVolume(null, 'metric')).toBe('Open sides');
  });
});

describe('dangerous goods data', () => {
  it('lists the nine classes in order', () => {
    expect(HAZARD_CLASSES.map((h) => h.cls)).toEqual(['1', '2', '3', '4', '5', '6', '7', '8', '9']);
  });

  it('has unique UN numbers that point at a listed class', () => {
    const classes = new Set(HAZARD_CLASSES.map((h) => h.cls));
    COMMON_ITEMS.forEach((it) => {
      expect(it.un).toMatch(/^UN\d{4}$/);
      expect(classes.has(mainClass(it.cls))).toBe(true);
    });
    expect(unique(COMMON_ITEMS.map((it) => it.un))).toBe(true);
  });
});

describe('reference search', () => {
  it('ignores case and accents', () => {
    expect(normalise('  São Paulo ')).toBe('sao paulo');
    expect(matchesQuery('sao', ['São Paulo/Guarulhos'])).toBe(true);
    expect(matchesQuery('', ['anything'])).toBe(true);
    expect(matchesQuery('xyz', ['BOM', 'Mumbai'])).toBe(false);
  });

  it('matches singular and plural forms and every word of the query', () => {
    expect(matchesQuery('battery', ['Lithium-ion batteries'])).toBe(true);
    expect(matchesQuery('aerosol', ['Aerosols (spray cans)'])).toBe(true);
    expect(matchesQuery('glass', ['Glass bottles'])).toBe(true);
    expect(matchesQuery('jebel ali', ['AEJEA', 'Jebel Ali, Dubai'])).toBe(true);
    expect(matchesQuery('jebel rotterdam', ['Jebel Ali, Dubai'])).toBe(false);
    expect(matchesQuery('un1845', ['UN1845'])).toBe(true);
  });
});

import { HS_CHAPTERS, HS_SECTIONS, COMMON_PRODUCTS } from '../../../pages/public/trade-intelligence/references/hsn-codes/data';
import { COUNTRY_PROFILES } from '../../../pages/public/trade-intelligence/references/country-trade-profiles/data';
import { SEA_LANES } from '../../../pages/public/trade-intelligence/calculators/shared/seaLanes';

describe('HS code data', () => {
  it('has 97 chapters, each in exactly one of 21 contiguous sections', () => {
    expect(HS_CHAPTERS).toHaveLength(97);
    expect(HS_SECTIONS).toHaveLength(21);
    let next = 1;
    HS_SECTIONS.forEach((s) => {
      expect(s.from).toBe(next);
      expect(s.to).toBeGreaterThanOrEqual(s.from);
      next = s.to + 1;
    });
    expect(next).toBe(98);
    HS_CHAPTERS.forEach((c) => expect(c.code).toMatch(/^\d{2}$/));
  });

  it('lists popular products under real, unique 4-digit headings', () => {
    const chapters = new Set(HS_CHAPTERS.filter((c) => !c.reserved).map((c) => c.code));
    COMMON_PRODUCTS.forEach((p) => {
      expect(p.heading).toMatch(/^\d{4}$/);
      expect(chapters.has(p.chapter)).toBe(true);
    });
    expect(unique(COMMON_PRODUCTS.map((p) => p.heading))).toBe(true);
  });
});

describe('country trade profiles', () => {
  it('only reference ports, airports and lanes that exist in the directories', () => {
    const ports = new Set(PORTS.map((p) => p.locode));
    const airports = new Set(AIRPORTS.map((a) => a.iata));
    const lanes = new Set(SEA_LANES.map((l) => l.id));
    COUNTRY_PROFILES.forEach((c) => {
      c.seaports.forEach((code) => expect(ports.has(code), `${c.name} port ${code}`).toBe(true));
      c.airports.forEach((code) => expect(airports.has(code), `${c.name} airport ${code}`).toBe(true));
      c.lanes.forEach((id) => expect(lanes.has(id), `${c.name} lane ${id}`).toBe(true));
      expect(['in-force', 'partial', 'none', 'check']).toContain(c.agreement.status);
    });
    expect(unique(COUNTRY_PROFILES.map((c) => c.id))).toBe(true);
  });
});
