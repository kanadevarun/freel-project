/**
 * routeMeta.js — Browser titles, descriptions and indexing rules for public pages.
 *
 * Pure data (no React), so scripts/generate-sitemap.mjs can import it too.
 * Trade Intelligence pages come from trade-intelligence/catalog.js: live pages
 * are indexed and listed in the sitemap, Coming Soon pages are not.
 */
import { allItems, isLive, TI_HUB_PATH } from '../pages/public/trade-intelligence/catalog.js';
import { PRODUCT_PAGES } from '../pages/public/product/modules.js';

export const SITE_URL = 'https://www.logisticshq.in';
export const SITE_NAME = 'LogisticsHQ';
export const DEFAULT_TITLE = 'LogisticsHQ | Software for Freight Forwarders';
export const DEFAULT_DESCRIPTION =
  'LogisticsHQ is software for freight forwarders: enquiries, RFQs, quotes, carrier bookings, shipments and invoices in one workspace.';

// Built marketing pages. Title is shown as "<title> | LogisticsHQ" unless fullTitle is set.
const STATIC_PAGES = [
  { path: '/', fullTitle: DEFAULT_TITLE, description: DEFAULT_DESCRIPTION, priority: 1.0 },
  { path: '/services', title: 'The Platform for Freight Forwarders', description: 'Sales and CRM, RFQs and quotes, carrier bookings, shipments, billing and team control: the modules of LogisticsHQ.' },
  { path: '/services/air-freight', title: 'Air Freight Software for Forwarders', description: 'Quote, manage and bill air freight jobs in LogisticsHQ, alongside your sea and road shipments.' },
  { path: '/services/sea-freight', title: 'Sea Freight Software for Forwarders', description: 'Run FCL and LCL jobs in LogisticsHQ, with MSC and Maersk bookings and tracking from MSC, Maersk, ONE and Hapag-Lloyd.' },
  { path: '/services/road-transport', title: 'Road Transport Software for Forwarders', description: 'Manage truck legs and domestic road moves in LogisticsHQ, on the same shipment as the rest of the job.' },
  { path: '/services/customs', title: 'Customs Work in LogisticsHQ', description: 'Keep customs documents, HSN codes and checks with each import and export job in LogisticsHQ.' },
  { path: '/solutions', title: 'Solutions for Every Desk in a Forwarding Company', description: 'LogisticsHQ for sales, pricing, operations, finance and management, plus carrier connections and focused tools.' },
  { path: '/solutions/rfq', title: 'RFQ Management', description: 'Manage every freight rate request from enquiry to won, and turn it into a quote in one workspace.' },
  { path: '/solutions/tracking', title: 'Shipment Tracking', description: 'Follow every shipment by milestone, with carrier tracking from MSC, Maersk, ONE and Hapag-Lloyd.' },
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

function productPages() {
  return PRODUCT_PAGES.map((m) => ({ path: m.path, title: m.metaTitle, description: m.metaDescription, priority: 0.9 }));
}

export function publicPages() {
  return [...STATIC_PAGES.map((p) => ({ indexable: true, ...p })), ...productPages().map((p) => ({ indexable: true, ...p })), ...tradeIntelPages()];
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
