import { describe, it, expect } from 'vitest';
import { metaForPath, sitemapPages, SITE_URL } from '../../seo/routeMeta';

describe('routeMeta', () => {
  it('gives live Trade Intelligence pages their own indexable title', () => {
    const meta = metaForPath('/knowledge/incoterms');
    expect(meta.title).toBe('Incoterms 2020 Guide | LogisticsHQ');
    expect(meta.indexable).toBe(true);
    expect(meta.canonical).toBe(`${SITE_URL}/knowledge/incoterms`);
  });

  it('keeps Coming Soon pages out of search results', () => {
    const meta = metaForPath('/reference/airports');
    expect(meta.title).toContain('Coming Soon');
    expect(meta.indexable).toBe(false);
  });

  it('never indexes app or auth pages', () => {
    expect(metaForPath('/dashboard/leads').indexable).toBe(false);
    expect(metaForPath('/login').indexable).toBe(false);
    expect(metaForPath('/dashboard').title).toBe('LogisticsHQ');
  });

  it('falls back to site defaults for unknown paths', () => {
    const meta = metaForPath('/some/unknown/page');
    expect(meta.indexable).toBe(false);
    expect(meta.canonical).toBeNull();
  });

  it('lists only indexable pages in the sitemap', () => {
    const paths = sitemapPages().map((p) => p.path);
    expect(paths).toContain('/');
    expect(paths).toContain('/trade-intelligence');
    expect(paths).toContain('/knowledge/incoterms');
    expect(paths).not.toContain('/reference/airports');
    expect(paths.some((p) => p.startsWith('/dashboard'))).toBe(false);
  });
});
