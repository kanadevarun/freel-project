import { describe, it, expect } from 'vitest';
import { readFileSync, existsSync } from 'node:fs';
import { resolve } from 'node:path';
import {
  CARRIER_CAPABILITIES, CARRIER_CONNECTIONS, MODULES, PRODUCT_PAGES, TEAMS, TOOL_PAGES, moduleById,
} from '../../../pages/public/product/modules';
import { PAGE_CONTENT, USE_CASES, WORKS_WITH } from '../../../pages/public/product/content';
import { metaForPath, sitemapPages } from '../../../seo/routeMeta';

const root = globalThis.process.cwd();
const appSource = readFileSync(resolve(root, 'src/App.jsx'), 'utf8');
const iconSource = readFileSync(resolve(root, 'src/pages/public/product/ProductIcon.jsx'), 'utf8');
const iconBlock = iconSource.slice(iconSource.indexOf('const ICONS = {'), iconSource.indexOf('};', iconSource.indexOf('const ICONS = {')));

// Unproven marketing figures the site must not show (see the launch plan).
const INVENTED = /\b\d[\d,.]*\s?(\+|%)|24\/7|\b\d+x\b/;

describe('product pages (Services and Solutions)', () => {
  it('has unique ids and paths', () => {
    const ids = PRODUCT_PAGES.map((p) => p.id);
    const paths = PRODUCT_PAGES.map((p) => p.path);
    expect(new Set(ids).size).toBe(ids.length);
    expect(new Set(paths).size).toBe(paths.length);
  });

  it('routes every page in App.jsx', () => {
    expect(appSource).toContain('{MODULES.map(');
    expect(appSource).toContain('{[CARRIER_CONNECTIONS, ...TOOL_PAGES, ...TEAMS].map(');
    MODULES.forEach((m) => expect(m.path.startsWith('/services/')).toBe(true));
    [CARRIER_CONNECTIONS, ...TOOL_PAGES, ...TEAMS].forEach((m) => expect(m.path.startsWith('/solutions/')).toBe(true));
  });

  it('gives every page its own indexable title and a sitemap entry', () => {
    const sitemap = sitemapPages().map((p) => p.path);
    PRODUCT_PAGES.forEach((p) => {
      const meta = metaForPath(p.path);
      expect(meta.indexable, p.path).toBe(true);
      expect(meta.title).toContain(p.metaTitle);
      expect(sitemap).toContain(p.path);
    });
  });

  it('uses only icons that ProductIcon knows', () => {
    const names = PRODUCT_PAGES.flatMap((p) => [p.icon, ...p.features.map((f) => f.icon)]);
    names.forEach((n) => expect(iconBlock, n).toMatch(new RegExp(`\\b${n}\\b`)));
  });

  it('links related cards only to pages that exist', () => {
    PRODUCT_PAGES.forEach((p) => (p.related || []).forEach((id) => expect(moduleById(id), `${p.id} -> ${id}`).toBeTruthy()));
  });

  it('uses screenshots that are in the repo', () => {
    PRODUCT_PAGES.forEach((p) => {
      [p.image, p.secondImage].filter(Boolean).forEach((img) => expect(existsSync(resolve(root, 'public', `.${img}`)), img).toBe(true));
    });
  });

  it('makes no unproven numeric claims', () => {
    PRODUCT_PAGES.forEach((p) => {
      const text = [p.subtitle, p.lead, p.accent, ...p.facts.map((f) => f.value), ...p.features.map((f) => f.text)].join(' ');
      expect(text, p.id).not.toMatch(INVENTED);
    });
  });

  it('claims only the carriers that are really connected', () => {
    expect(CARRIER_CAPABILITIES.rows.map((r) => r.carrier.split(' ')[0])).toEqual(['MSC', 'Maersk', 'ONE', 'Hapag-Lloyd']);
    const all = JSON.stringify(PRODUCT_PAGES);
    ['CMA CGM', 'COSCO', 'Evergreen'].forEach((c) => expect(all).not.toContain(c));
  });

  it('has a page for every team in the Solutions menu', () => {
    expect(TEAMS.map((t) => t.id)).toEqual(['for-sales', 'for-pricing', 'for-operations', 'for-finance', 'for-owners']);
  });

  it('gives every page its long-form content: before/after, three spotlights and a photo banner', () => {
    PRODUCT_PAGES.forEach((p) => {
      const c = PAGE_CONTENT[p.id];
      expect(c, p.id).toBeTruthy();
      expect(c.featuresTitle, p.id).toBeTruthy();
      expect(c.shift.length, p.id).toBe(4);
      expect(c.spotlights.length, p.id).toBe(3);
      c.spotlights.forEach((s) => expect(s.bullets.length, `${p.id}: ${s.title}`).toBeGreaterThan(0));
      expect(c.scene.title, p.id).toBeTruthy();
    });
    expect(Object.keys(PAGE_CONTENT).sort()).toEqual(PRODUCT_PAGES.map((p) => p.id).sort());
  });

  it('uses photos and screenshots that are in the repo', () => {
    Object.entries(PAGE_CONTENT).forEach(([id, c]) => {
      [c.scene.image, ...c.spotlights.map((s) => s.image)].forEach((img) => {
        expect(existsSync(resolve(root, 'public', `.${img}`)), `${id}: ${img}`).toBe(true);
      });
    });
    PRODUCT_PAGES.forEach((p) => expect(existsSync(resolve(root, 'public', `./images/product/scenes/${p.id}.webp`)), p.id).toBe(true));
  });

  it('keeps the long-form content free of invented figures and unconnected carriers', () => {
    const text = JSON.stringify(PAGE_CONTENT) + WORKS_WITH.join(' ');
    expect(text).not.toMatch(INVENTED);
    ['CMA CGM', 'COSCO', 'Evergreen', 'GST'].forEach((w) => expect(text).not.toContain(w));
    expect(text).not.toContain('Everything your team needs');
  });
});

describe('product page use cases', () => {
  it('every product page has three complete use cases', () => {
    for (const page of PRODUCT_PAGES) {
      const cases = USE_CASES[page.id];
      expect(cases, page.id).toHaveLength(3);
      for (const c of cases) {
        expect(c.who && c.title && c.moment && c.outcome, `${page.id}: ${c.title}`).toBeTruthy();
        expect(c.steps.length, `${page.id}: ${c.title}`).toBeGreaterThanOrEqual(2);
      }
    }
  });

  it('use cases make no numeric claims and name only connected carriers', () => {
    const text = JSON.stringify(USE_CASES);
    expect(text).not.toMatch(/\d+\s*%|\d+\s*x faster|\d[\d,]*\+/i);
    expect(text).not.toMatch(/CMA CGM|COSCO|Evergreen|GST/i);
  });
});
