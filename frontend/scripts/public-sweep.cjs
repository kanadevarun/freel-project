#!/usr/bin/env node
// Checks every public page of the running site at desktop (1440) and phone (375) width.
// Usage: npm run dev   (in another terminal), then: node scripts/public-sweep.cjs [baseUrl]
// Pages come from public/sitemap.xml plus the Coming Soon routes in src/App.jsx.
// Reports: sideways scroll, broken images, page errors, emoji in page text,
// requests to outside hosts (Google Fonts allowed), and internal links that 404.
const fs = require('fs');
const path = require('path');
const { chromium } = require('playwright');

const BASE = process.argv[2] || 'http://localhost:5173';
const root = path.join(__dirname, '..');
const sitemap = fs.readFileSync(path.join(root, 'public/sitemap.xml'), 'utf8');
const fromSitemap = [...sitemap.matchAll(/<loc>https?:\/\/[^/<]+([^<]*)<\/loc>/g)].map((m) => m[1] || '/');
const app = fs.readFileSync(path.join(root, 'src/App.jsx'), 'utf8');
const comingSoon = [...app.matchAll(/path="([^"]+)" element={<ComingSoonPage/g)].map((m) => m[1]);
const pages = [...new Set([...fromSitemap, ...comingSoon])].sort();
const ALLOWED_HOSTS = new Set(['localhost', '127.0.0.1', 'fonts.googleapis.com', 'fonts.gstatic.com']);
const EMOJI = /[\u{1F300}-\u{1FAFF}]/gu;

async function checkPage(ctx, url) {
  const p = await ctx.newPage();
  const errors = [];
  const outside = new Set();
  p.on('pageerror', (e) => errors.push(e.message.slice(0, 100)));
  p.on('request', (r) => {
    const u = new URL(r.url());
    if (u.protocol.startsWith('http') && !ALLOWED_HOSTS.has(u.hostname)) outside.add(u.hostname);
  });
  try {
    await p.goto(url, { waitUntil: 'networkidle', timeout: 30000 });
    // Scroll so scroll-in content and lazy images load.
    await p.evaluate(async () => {
      for (let y = 0; y < document.body.scrollHeight; y += 700) { window.scrollTo(0, y); await new Promise((r) => setTimeout(r, 50)); }
      window.scrollTo(0, 0);
    });
    await p.waitForTimeout(400);
    const r = await p.evaluate((re) => {
      const main = document.querySelector('main') || document.body;
      return {
        sideways: document.documentElement.scrollWidth - window.innerWidth,
        brokenImages: [...document.querySelectorAll('img')].filter((i) => i.complete && i.naturalWidth === 0).map((i) => i.getAttribute('src')),
        emoji: (main.innerText.match(new RegExp(re, 'gu')) || []).join(''),
        is404: /page not found|^404/i.test(document.querySelector('h1')?.innerText || ''),
        links: [...document.querySelectorAll('a[href^="/"]')].map((a) => a.getAttribute('href').split(/[#?]/)[0]).filter(Boolean),
      };
    }, EMOJI.source);
    return { ...r, errors, outside: [...outside] };
  } finally {
    await p.close();
  }
}

(async () => {
  const browser = await chromium.launch();
  const problems = [];
  const links = new Set();
  for (const [width, isMobile] of [[1440, false], [375, true]]) {
    const ctx = await browser.newContext({ viewport: { width, height: 860 }, isMobile });
    await ctx.addInitScript(() => sessionStorage.setItem('lhq_splash_shown', '1'));
    for (const page of pages) {
      try {
        const r = await checkPage(ctx, BASE + page);
        r.links.forEach((l) => links.add(l));
        const issues = [];
        if (r.sideways > 1) issues.push(`scrolls sideways ${r.sideways}px`);
        if (r.brokenImages.length) issues.push(`broken images ${r.brokenImages.join(', ')}`);
        if (r.errors.length) issues.push(`errors: ${r.errors.join(' / ')}`);
        if (r.emoji) issues.push(`emoji ${r.emoji}`);
        if (r.is404) issues.push('shows 404');
        if (r.outside.length) issues.push(`outside requests ${r.outside.join(', ')}`);
        if (issues.length) problems.push(`${width} ${page}: ${issues.join('; ')}`);
      } catch (e) {
        problems.push(`${width} ${page}: did not load (${e.message.slice(0, 80)})`);
      }
    }
    await ctx.close();
  }
  const ctx = await browser.newContext({ viewport: { width: 1440, height: 860 } });
  await ctx.addInitScript(() => sessionStorage.setItem('lhq_splash_shown', '1'));
  const dead = [];
  for (const l of [...links].filter((l) => !l.startsWith('/dashboard') && !pages.includes(l)).sort()) {
    const p = await ctx.newPage();
    await p.goto(BASE + l, { waitUntil: 'networkidle', timeout: 30000 }).catch(() => {});
    if (/page not found|^404/i.test(await p.evaluate(() => document.querySelector('h1')?.innerText || ''))) dead.push(l);
    await p.close();
  }
  await browser.close();
  console.log(`Checked ${pages.length} pages at 2 widths and ${links.size} internal links.`);
  if (dead.length) console.log(`Links to missing pages: ${dead.join(', ')}`);
  problems.forEach((p) => console.log(`- ${p}`));
  if (!problems.length && !dead.length) console.log('No problems found.');
  process.exit(problems.length || dead.length ? 1 : 0);
})();
