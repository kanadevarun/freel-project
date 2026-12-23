/**
 * catalog.js — Single source of truth for the Trade Intelligence hub.
 *
 * The navbar mega menu, the /trade-intelligence hub page, the Coming Soon
 * pages, page titles and the sitemap all read from this list. When a page
 * ships, build it, route it in App.jsx and flip its status to 'live' here:
 * menus, counts and the sitemap update themselves.
 *
 * shortTitle, tag: optional short name and label for compact menu cards
 * status: 'live' — built and routed to a real page
 *         'soon' — routed to the Coming Soon page
 */

export const TI_HUB_PATH = '/trade-intelligence';

export const TI_SECTIONS = [
  {
    id: 'guides',
    title: 'Guides',
    singular: 'Guide',
    icon: '📚',
    blurb: 'Visual, step-by-step explainers of how international freight really works.',
    items: [
      {
        id: 'incoterms',
        title: 'Incoterms 2020',
        path: '/knowledge/incoterms',
        icon: '🌐',
        desc: 'Who pays, who ships and where risk transfers, with an interactive selector.',
        status: 'live',
        popular: true,
      },
      {
        id: 'air-freight',
        title: 'Air Freight',
        path: '/knowledge/air-freight',
        icon: '✈️',
        desc: 'How air cargo moves, what it costs and how chargeable weight works.',
        status: 'live',
        popular: true,
      },
      {
        id: 'import-export',
        title: 'Import–Export Basics',
        path: '/knowledge/import-export',
        icon: '📦',
        desc: 'The participants, documents and journey of a global shipment.',
        status: 'live',
        popular: true,
      },
      {
        id: 'documentation',
        title: 'Documentation',
        path: '/knowledge/documentation',
        icon: '📄',
        desc: 'Bills of lading, air waybills, invoices and when each is needed.',
        status: 'live',
      },
      {
        id: 'sea-freight',
        title: 'Sea Freight',
        path: '/knowledge/sea-freight',
        icon: '🚢',
        desc: 'FCL and LCL shipping explained, from booking to delivery.',
        status: 'soon',
      },
      {
        id: 'customs',
        title: 'Customs Clearance',
        path: '/knowledge/customs',
        icon: '🛡️',
        desc: 'Filing, duties and inspections at import and export.',
        status: 'soon',
      },
    ],
  },
  {
    id: 'calculators',
    title: 'Calculators',
    singular: 'Calculator',
    icon: '🧮',
    blurb: 'Quick, free tools for the numbers every shipment needs.',
    items: [
      { id: 'cbm', title: 'CBM Calculator', path: '/tools/cbm-calculator', icon: '📐', desc: 'Cargo volume in CBM and cubic feet from carton sizes.', status: 'live' },
      { id: 'volumetric', title: 'Volumetric Weight', path: '/tools/volumetric-weight', icon: '⚖️', desc: 'Chargeable weight for air, courier, road and sea LCL.', status: 'live' },
      { id: 'container-load', title: 'Container Load Planner', path: '/tools/container-load', icon: '🏗️', desc: 'How many cartons fit in a 20ft, 40ft or High Cube.', status: 'live' },
      { id: 'freight-cost', title: 'Freight Cost Estimator', path: '/tools/freight-cost', icon: '💲', desc: 'Build a full shipment cost from rates and surcharges.', status: 'live' },
      { id: 'transit-time', title: 'Transit Time Estimator', path: '/tools/transit-time', icon: '⏱️', desc: 'Door-to-door timeline with typical sea lane days from India.', status: 'live' },
      { id: 'duty', title: 'Duty Calculator', path: '/tools/duty-calculator', icon: '💰', desc: 'Estimate Indian import duty and IGST on a shipment.', status: 'live' },
    ],
  },
  {
    id: 'references',
    title: 'References',
    singular: 'Reference',
    icon: '🌍',
    blurb: 'Searchable codes and specs you look up again and again.',
    items: [
      { id: 'container-sizes', tag: '20ft • 40ft', title: 'Container Sizes', path: '/reference/container-sizes', icon: '📏', desc: 'Dimensions, payload and volume by container type.', status: 'live' },
      { id: 'ports', shortTitle: 'Ports', tag: 'UN/LOCODE', title: 'Port Directory', path: '/reference/ports', icon: '⚓', desc: 'UN/LOCODEs for Indian ports, ICDs and world gateways.', status: 'live' },
      { id: 'airports', shortTitle: 'Airports', tag: 'IATA codes', title: 'Airport Directory', path: '/reference/airports', icon: '🛫', desc: 'IATA and ICAO codes for major cargo airports.', status: 'live' },
      { id: 'hsn', badge: 'New', shortTitle: 'HSN Codes', tag: 'HS database', title: 'HSN / HS Codes', path: '/reference/hsn-codes', icon: '🔢', desc: 'HS chapters, popular headings and India’s 8-digit codes.', status: 'live' },
      { id: 'dangerous-goods', tag: 'Hazard classes', title: 'Dangerous Goods', path: '/reference/dangerous-goods', icon: '⚠️', desc: 'The nine hazard classes and how they ship.', status: 'live' },
      { id: 'trade-profiles', badge: 'New', shortTitle: 'Trade Profiles', tag: 'By country', title: 'Country Trade Profiles', path: '/reference/trade-profiles', icon: '🗺️', desc: 'Ports, transit, agreements and customs rules by country.', status: 'live' },
    ],
  },
  {
    id: 'insights',
    title: 'Insights',
    singular: 'Insight',
    icon: '📈',
    blurb: 'Analysis of freight markets, lanes and logistics trends.',
    items: [
      { id: 'trends', title: 'Logistics Trends', path: '/insights/trends', icon: '📊', desc: 'Shifts shaping freight and supply chains.', status: 'soon' },
      { id: 'reports', title: 'Industry Reports', path: '/insights/reports', icon: '📑', desc: 'In-depth reports on lanes and markets.', status: 'soon' },
      { id: 'market-updates', title: 'Market Updates', path: '/insights/market-updates', icon: '⚡', desc: 'Rate and capacity movements by trade lane.', status: 'soon' },
      { id: 'benchmarks', title: 'Benchmarks', path: '/insights/benchmarks', icon: '🎯', desc: 'How your freight costs and transit times compare.', status: 'soon' },
      { id: 'news', title: 'Trade News', path: '/insights/news', icon: '📰', desc: 'Policy, port and carrier news that affects shippers.', status: 'soon' },
      { id: 'cases', title: 'Case Studies', path: '/insights/cases', icon: '💼', desc: 'How teams solved real logistics problems.', status: 'soon' },
    ],
  },
];

export const isLive = (item) => item.status === 'live';

export function allItems() {
  return TI_SECTIONS.flatMap((section) => section.items.map((item) => ({ ...item, section })));
}

export function liveItems() {
  return allItems().filter(isLive);
}

export function popularItems() {
  return liveItems().filter((item) => item.popular);
}

export function findItemByPath(pathname) {
  const clean = (pathname || '').replace(/\/+$/, '') || '/';
  return allItems().find((item) => item.path === clean) || null;
}

export function sectionById(id) {
  return TI_SECTIONS.find((section) => section.id === id) || null;
}

/** Live-page counts per section, e.g. { guides: 4, calculators: 0, ... }. */
export function liveCounts() {
  return Object.fromEntries(TI_SECTIONS.map((s) => [s.id, s.items.filter(isLive).length]));
}

export function sectionAnchor(sectionId) {
  return `${TI_HUB_PATH}#${sectionId}`;
}
