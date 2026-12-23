import { describe, it, expect } from 'vitest';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { TI_SECTIONS, allItems, liveItems, findItemByPath, liveCounts } from '../../../pages/public/trade-intelligence/catalog';

// Vitest runs from the frontend folder.
const appSource = readFileSync(resolve(globalThis.process.cwd(), 'src/App.jsx'), 'utf8');

function routeElementFor(path) {
  const match = appSource.match(new RegExp(`<Route path="${path.replace(/[/-]/g, (c) => `\\${c}`)}" element=\\{<([A-Za-z]+)`));
  return match ? match[1] : null;
}

describe('Trade Intelligence catalog', () => {
  it('has unique ids and paths', () => {
    const items = allItems();
    expect(new Set(items.map((i) => i.path)).size).toBe(items.length);
    expect(new Set(items.map((i) => `${i.section.id}/${i.id}`)).size).toBe(items.length);
  });

  it('routes every catalog page in App.jsx', () => {
    for (const item of allItems()) {
      expect(routeElementFor(item.path), `${item.path} has no route`).not.toBeNull();
    }
  });

  it('matches catalog status to the routed component', () => {
    for (const item of allItems()) {
      const element = routeElementFor(item.path);
      if (item.status === 'live') {
        expect(element, `${item.path} is marked live but routes to Coming Soon`).not.toBe('ComingSoonPage');
      } else {
        expect(element, `${item.path} is marked soon but routes to a real page`).toBe('ComingSoonPage');
      }
    }
  });

  it('only features live pages as popular', () => {
    for (const section of TI_SECTIONS) {
      for (const item of section.items) {
        if (item.popular) expect(item.status).toBe('live');
      }
    }
  });

  it('counts live pages per section', () => {
    expect(liveCounts().guides).toBe(liveItems().filter((i) => i.section.id === 'guides').length);
  });

  it('finds items by path, ignoring a trailing slash', () => {
    expect(findItemByPath('/reference/airports/')?.title).toBe('Airport Directory');
    expect(findItemByPath('/not-a-page')).toBeNull();
  });
});
