import { describe, it, expect } from 'vitest';
import { existsSync } from 'node:fs';
import { resolve } from 'node:path';
import {
  BL_TYPES, CONTAINER_TYPES, FCL_LCL, QUOTE_GROUPS, SEA_FAQS, SEA_MISTAKES, SEA_STAGES,
} from '../../../pages/public/trade-intelligence/guides/sea-freight/data';
import {
  CHECKLIST, CUSTOMS_FAQS, EXPORT_STAGES, HOLDS, IMPORT_STAGES, PARTIES,
} from '../../../pages/public/trade-intelligence/guides/customs-clearance/data';
import { allItems, isLive } from '../../../pages/public/trade-intelligence/catalog';

const PUBLIC = resolve(__dirname, '../../../../public');
const STAGE_FIELDS = ['key', 'short', 'title', 'image', 'who', 'body', 'docs', 'time', 'risks'];

function checkStages(stages) {
  const keys = new Set();
  for (const s of stages) {
    for (const f of STAGE_FIELDS) expect(s[f], `${s.key}.${f}`).toBeTruthy();
    expect(s.docs.length).toBeGreaterThan(0);
    expect(s.risks.length).toBeGreaterThan(0);
    expect(existsSync(resolve(PUBLIC, `.${s.image}`)), s.image).toBe(true);
    keys.add(s.key);
  }
  expect(keys.size).toBe(stages.length);
}

describe('Sea Freight guide data', () => {
  it('has eight complete stages with images on disk', () => {
    expect(SEA_STAGES).toHaveLength(8);
    checkStages(SEA_STAGES);
  });

  it('quote items are tagged with a valid mode', () => {
    expect(QUOTE_GROUPS.map((g) => g.title)).toEqual(['Origin', 'Ocean', 'Destination']);
    for (const g of QUOTE_GROUPS) {
      for (const item of g.items) expect(['both', 'fcl', 'lcl']).toContain(item.mode);
    }
  });

  it('has the comparison, containers, B/L types, mistakes and FAQs', () => {
    expect(FCL_LCL.length).toBeGreaterThanOrEqual(5);
    expect(CONTAINER_TYPES).toHaveLength(6);
    expect(BL_TYPES).toHaveLength(3);
    expect(SEA_MISTAKES).toHaveLength(6);
    expect(SEA_FAQS.every((f) => f.q && f.a)).toBe(true);
  });
});

describe('Customs Clearance guide data', () => {
  it('has complete import and export stages with images on disk', () => {
    expect(IMPORT_STAGES).toHaveLength(5);
    expect(EXPORT_STAGES).toHaveLength(6);
    checkStages(IMPORT_STAGES);
    checkStages(EXPORT_STAGES);
  });

  it('has checklists for both directions with unique ids', () => {
    for (const mode of ['import', 'export']) {
      const ids = CHECKLIST[mode].map((i) => i.id);
      expect(ids.length).toBeGreaterThan(4);
      expect(new Set(ids).size).toBe(ids.length);
    }
  });

  it('has parties, holds with fixes and FAQs', () => {
    expect(PARTIES).toHaveLength(6);
    expect(HOLDS).toHaveLength(6);
    expect(HOLDS.every((h) => h.fix)).toBe(true);
    expect(CUSTOMS_FAQS.every((f) => f.q && f.a)).toBe(true);
  });
});

describe('Guides in the catalog', () => {
  it('lists every guide as live', () => {
    const guides = allItems().filter((i) => i.path.startsWith('/knowledge/'));
    expect(guides.length).toBe(6);
    expect(guides.every(isLive)).toBe(true);
  });
});
