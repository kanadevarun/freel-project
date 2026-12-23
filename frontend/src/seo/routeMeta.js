/**
 * routeMeta.js — Browser titles, descriptions and indexing rules for public pages.
 *
 * Pure data (no React), so scripts/generate-sitemap.mjs can import it too.
 * Trade Intelligence pages come from trade-intelligence/catalog.js: live pages
 * are indexed and listed in the sitemap, Coming Soon pages are not.
 */
import { allItems, isLive, TI_HUB_PATH } from '../pages/public/trade-intelligence/catalog.js';

export const SITE_URL = 'https://www.logisticshq.in';
export const SITE_NAME = 'LogisticsHQ';
export const DEFAULT_TITLE = 'LogisticsHQ | The Operating System for Modern Logistics';
export const DEFAULT_DESCRIPTION =
  'LogisticsHQ — The Operating System for Modern Logistics. Compare freight rates across Road, Air & Sea. Track shipments in real-time.';

// Built marketing pages. Title is shown as "<title> | LogisticsHQ" unless fullTitle is set.
const STATIC_PAGES = [
  { path: '/', fullTitle: DEFAULT_TITLE, description: DEFAULT_DESCRIPTION, priority: 1.0 },
  { path: '/services', title: 'Freight Services', description: 'Air, sea and road freight plus customs brokerage, managed from one logistics operating system.' },
  { path: '/services/air-freight', title: 'Air Freight Services', description: 'Book and manage global air cargo through the IATA network with live tracking and transparent rates.' },
  { path: '/services/sea-freight', title: 'Sea Freight Services', description: 'FCL and LCL ocean freight through major shipping lines, with booking, documents and tracking in one place.' },
  { path: '/services/road-transport', title: 'Road Transport Services', description: 'FTL and LTL road freight across India with GPS tracking and digital proof of delivery.' },
  { path: '/services/customs', title: 'Customs Brokerage', description: 'End-to-end customs clearance for imports and exports, with HSN classification and document checks.' },
  { path: '/solutions', title: 'Logistics Solutions', description: 'RFQ management, rate comparison, shipment tracking and compliance tools for freight teams.' },
  { path: '/solutions/rfq', title: 'RFQ Management', description: 'Send freight RFQs to carriers and vendors, collect quotes and compare them in one workspace.' },
  { path: '/solutions/rate-comparison', title: 'Freight Rate Comparison', description: 'Compare air, sea and road freight rates across vendors side by side before you book.' },
  { path: '/solutions/tracking', title: 'Shipment Tracking', description: 'Real-time visibility for air, ocean and road shipments, with milestone alerts in one dashboard.' },
  { path: '/solutions/compliance', title: 'Compliance & KYC', description: 'HSN classification, MSDS and shipping document checks to keep every shipment compliant.' },
  { path: '/platform', title: 'Platform Overview', description: 'One workspace for quotes, bookings, shipments, documents and invoices across every mode.' },
  { path: '/about', title: 'About Us', description: 'The team building LogisticsHQ, the operating system for modern freight forwarding.' },
  { path: '/contact', title: 'Contact Us', description: 'Talk to the LogisticsHQ team about freight, the platform or partnerships.' },
  { path: '/demo', title: 'Request a Demo', description: 'See how LogisticsHQ runs quotes, bookings and tracking for freight forwarders. Book a guided demo.' },
  { path: '/blog', title: 'Blog', description: 'Engineering, design and industry writing from the LogisticsHQ team.' },
  { path: '/blog/engineering', title: 'Engineering Blog', description: 'Technical deep-dives on the architecture and APIs behind LogisticsHQ.' },
  { path: '/blog/design', title: 'Design Blog', description: 'UX patterns and product design for logistics software.' },
  { path: '/blog/industry', title: 'Industry Insights Blog', description: 'Logistics trends, trade data and freight market analysis.' },
  {
    path: TI_HUB_PATH,
    title: 'Trade Intelligence: Freight Guides, Calculators & References',
    description: 'Free visual guides, calculators and reference data for importers, exporters and freight forwarders.',
    priority: 0.9,
  },
];

// Pages that should never appear in search results.
const NOINDEX_PREFIXES = [
  '/dashboard', '/sportal', '/login', '/signup', '/verify-email', '/forgot-password',
  '/reset-password', '/invite', '/onboarding', '/settings',
];

// "Incoterms 2020" → "Incoterms 2020 Guide"; "Volumetric Weight" → "Volumetric Weight Calculator";
// titles that already name the tool ("CBM Calculator", "Container Load Planner") stay as they are.
function liveTitle(item) {
  if (/(guide|calculator|planner|estimator|directory|codes?)$/i.test(item.title)) return item.title;
  return `${item.title} ${item.section.singular}`;
}

function tradeIntelPages() {
  return allItems().map((item) => ({
    path: item.path,
    title: isLive(item) ? liveTitle(item) : `${item.title} (Coming Soon)`,
    description: item.desc,
    indexable: isLive(item),
    priority: isLive(item) ? 0.8 : undefined,
  }));
}

export function publicPages() {
  return [...STATIC_PAGES.map((p) => ({ indexable: true, ...p })), ...tradeIntelPages()];
}

function normalise(pathname) {
  return (pathname || '/').replace(/\/+$/, '') || '/';
}

/** Resolve meta for a pathname. Unknown public paths fall back to the site defaults. */
export function metaForPath(pathname) {
  const path = normalise(pathname);
  const page = publicPages().find((p) => p.path === path);
  const blocked = NOINDEX_PREFIXES.some((prefix) => path === prefix || path.startsWith(`${prefix}/`));

  if (page) {
    return {
      title: page.fullTitle || `${page.title} | ${SITE_NAME}`,
      description: page.description || DEFAULT_DESCRIPTION,
      canonical: `${SITE_URL}${page.path === '/' ? '/' : page.path}`,
      indexable: page.indexable !== false && !blocked,
    };
  }
  return {
    title: blocked ? SITE_NAME : DEFAULT_TITLE,
    description: DEFAULT_DESCRIPTION,
    canonical: null,
    indexable: false,
  };
}

/** Pages to list in sitemap.xml. */
export function sitemapPages() {
  return publicPages().filter((p) => p.indexable);
}
