#!/usr/bin/env node
/**
 * Writes public/sitemap.xml from src/seo/routeMeta.js (which reads the Trade
 * Intelligence catalog), so the sitemap lists exactly the pages that are live.
 * Runs automatically before `npm run build`.
 */
import { writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { dirname, resolve } from 'node:path';
import { SITE_URL, sitemapPages } from '../src/seo/routeMeta.js';

const here = dirname(fileURLToPath(import.meta.url));
const out = resolve(here, '../public/sitemap.xml');
const today = new Date().toISOString().slice(0, 10);

const escape = (s) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');

const urls = sitemapPages()
  .map((page) => {
    const loc = `${SITE_URL}${page.path === '/' ? '/' : page.path}`;
    const priority = (page.priority ?? 0.7).toFixed(1);
    return `  <url>\n    <loc>${escape(loc)}</loc>\n    <lastmod>${today}</lastmod>\n    <priority>${priority}</priority>\n  </url>`;
  })
  .join('\n');

const xml = `<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n${urls}\n</urlset>\n`;
writeFileSync(out, xml);
console.log(`sitemap.xml: ${sitemapPages().length} URLs written to public/sitemap.xml`);
