/**
 * quotationPdfGenerator.js
 * Authoritative Commercial Freight Quotation PDF Generator & Export Suite
 *
 * Implements the finalized Modern Corporate Freight Quotation format:
 * - Option A Modern Corporate header with onboarded Forwarder Logo & Company profile
 * - Prepared For & Multi-Modal Routing Corridor Bar
 * - 4-Column x 2-Row Shipment Overview Specification Matrix
 * - Itemized Quoted Charges table with financial subtotals and high-visibility total banner
 * - Inclusions, Exclusions & Commercial Notes (Green/Amber dual-column layout)
 * - Legal validity terms, Prepared By, and Customer Acceptance signature blocks
 */

import { DEMO_ORG } from '../../../../services/demoMockData';
import { isDemoSession } from '../../../../services/demoInterceptor';

/**
 * Escapes characters for PDF string literals in Type 1 fonts (ASCII/WinAnsiEncoding).
 */
function escapePdfText(str) {
  if (str === null || str === undefined) return '';
  const cleanStr = String(str)
    .replace(/[•●]/g, '\x7f')
    .replace(/[—–]/g, '-')
    .replace(/➔|→/g, '->')
    .replace(/[“”]/g, '"')
    .replace(/[‘’]/g, "'");

  return cleanStr
    .replace(/\\/g, '\\\\')
    .replace(/\(/g, '\\(')
    .replace(/\)/g, '\\)');
}

/**
 * Calculates approximate visual width of text in points for Helvetica Type-1 fonts.
 */
export function getTextWidth(str, fontSize, isBold = false) {
  if (!str) return 0;
  let units = 0;
  const s = String(str);
  for (let i = 0; i < s.length; i++) {
    const ch = s[i];
    if (ch >= '0' && ch <= '9') units += isBold ? 560 : 556;
    else if (ch === '.' || ch === ',' || ch === ':' || ch === ';' || ch === '!' || ch === "'") units += 278;
    else if (ch === ' ' || ch === '\t') units += 278;
    else if (ch === '-' || ch === '/') units += 333;
    else if (ch === '(' || ch === ')') units += 333;
    else if (ch >= 'A' && ch <= 'Z') units += isBold ? 720 : 680;
    else if (ch === 'm' || ch === 'w' || ch === 'M' || ch === 'W') units += 850;
    else if (ch === 'i' || ch === 'l' || ch === 't') units += 278;
    else units += isBold ? 550 : 500;
  }
  return (units / 1000) * fontSize;
}

/**
 * Splits text into multiple lines that each fit within a maximum point width.
 */
export function splitTextToLines(str, maxWidth, fontSize, isBold = false) {
  if (!str) return [];
  const words = String(str).trim().split(/\s+/);
  const lines = [];
  let current = '';

  for (let i = 0; i < words.length; i++) {
    const word = words[i];
    const test = current ? `${current} ${word}` : word;
    if (getTextWidth(test, fontSize, isBold) <= maxWidth) {
      current = test;
    } else {
      if (current) lines.push(current);
      current = word;
    }
  }
  if (current) lines.push(current);
  return lines;
}

/**
 * Truncates text with ellipsis if it exceeds the maximum width.
 */
export function fitTextToWidth(str, maxWidth, fontSize, isBold = false) {
  if (!str) return '';
  const s = String(str).trim();
  if (getTextWidth(s, fontSize, isBold) <= maxWidth) return s;
  let t = s;
  while (t.length > 0 && getTextWidth(t + '...', fontSize, isBold) > maxWidth) {
    t = t.slice(0, -1);
  }
  return t ? `${t}...` : s;
}

/**
 * Retrieves the Freight Forwarder / Organization profile from:
 * 1. Direct quotation fields (`q.forwarder_name`, `q.ff_logo`, etc.)
 * 2. Onboarded organization stored in localStorage (`freel_org`, `freel_ff_company`)
 * 3. Active authenticated user session (`freel_session_user`)
 * 4. System default fallback (`DEMO_ORG`)
 *
 * @param {Object} q Quotation data
 * @returns {Object} Forwarder profile
 */
export function getFreightForwarderProfile(q = {}) {
  const profile = {
    name: 'YOUR FREIGHT FORWARDING COMPANY',
    nameLine1: 'COMPANY NAME',
    nameLine2: 'NOT SET',
    address: 'Company address not set (Settings > Company Profile)',
    phone: '',
    email: '',
    website: '',
    logo: null,
    prepared_by: '',
  };

  try {
    // 1. Direct fields from quotation
    if (q.forwarder_name || q.ff_name) profile.name = (q.forwarder_name || q.ff_name).toUpperCase();
    if (q.forwarder_address) profile.address = q.forwarder_address;
    if (q.forwarder_phone) profile.phone = q.forwarder_phone;
    if (q.forwarder_email) profile.email = q.forwarder_email;
    if (q.forwarder_website) profile.website = q.forwarder_website;
    if (q.forwarder_logo || q.ff_logo || q.company_logo || q.logo) {
      profile.logo = q.forwarder_logo || q.ff_logo || q.company_logo || q.logo;
    }
    if (q.prepared_by) profile.prepared_by = q.prepared_by;

    // 2. Onboarded Organization from localStorage
    if (typeof localStorage !== 'undefined') {
      const storedOrg = localStorage.getItem('freel_org') ||
        localStorage.getItem('freel_ff_company') ||
        localStorage.getItem('company_profile');

      if (storedOrg) {
        const parsed = JSON.parse(storedOrg);
        const orgData = parsed.org || parsed;
        if (orgData.name || orgData.legal_name) {
          profile.name = (orgData.legal_name || orgData.name).toUpperCase();
        }
        if (orgData.address) {
          const parts = [orgData.address, orgData.city, orgData.state, orgData.country].filter(Boolean);
          profile.address = parts.join(', ');
        }
        if (orgData.phone_number || orgData.phone) profile.phone = orgData.phone_number || orgData.phone;
        if (orgData.primary_email || orgData.email) profile.email = orgData.primary_email || orgData.email;
        if (orgData.website) profile.website = orgData.website;
        if (orgData.logo_url || orgData.logo) profile.logo = orgData.logo_url || orgData.logo;
      }

      // 3. User session from localStorage
      const sessionRaw = localStorage.getItem('freel_session_user');
      if (sessionRaw) {
        const session = JSON.parse(sessionRaw);
        if (session?.user?.full_name) profile.prepared_by = session.user.full_name;
        if (session?.org) {
          if (!profile.logo && (session.org.logo_url || session.org.logo)) {
            profile.logo = session.org.logo_url || session.org.logo;
          }
          if (profile.name === 'YOUR FREIGHT FORWARDING COMPANY' && session.org.name) {
            profile.name = session.org.name.toUpperCase();
          }
        }
      }

      // 4. Standalone logo if uploaded independently during onboarding
      const standaloneLogo = localStorage.getItem('freel_ff_logo') || localStorage.getItem('company_logo');
      if (standaloneLogo) profile.logo = standaloneLogo;
    }

    // 5. Default fallback to DEMO_ORG if still generic
    if (profile.name === 'YOUR FREIGHT FORWARDING COMPANY' && isDemoSession() && DEMO_ORG?.name) {
      // Keep professional corporate presentation
      if (DEMO_ORG.address) {
        profile.address = [DEMO_ORG.address, DEMO_ORG.city, DEMO_ORG.state, DEMO_ORG.country].filter(Boolean).join(', ');
      }
      if (DEMO_ORG.phone_number) profile.phone = DEMO_ORG.phone_number;
      if (DEMO_ORG.primary_email) profile.email = DEMO_ORG.primary_email;
      if (DEMO_ORG.website) profile.website = DEMO_ORG.website;
      if (DEMO_ORG.logo_url && !profile.logo) profile.logo = DEMO_ORG.logo_url;
    }
  } catch (_) {
    // Fail-safe graceful defaults
  }

  // Format balanced 2-line name for top header typography
  const maxHeaderBrandW = 245;
  const nameLines = splitTextToLines(profile.name, maxHeaderBrandW, 14, true);
  if (nameLines.length > 1) {
    profile.nameLine1 = nameLines[0];
    profile.nameLine2 = fitTextToWidth(nameLines.slice(1).join(' '), maxHeaderBrandW, 14, true);
  } else {
    profile.nameLine1 = fitTextToWidth(nameLines[0] || profile.name, maxHeaderBrandW, 14, true);
    profile.nameLine2 = '';
  }

  return profile;
}

/**
 * Builds standard-compliant PDF 1.4 binary string for finalized freight quotation.
 * @param {Object} q Quotation data object
 * @returns {string} PDF 1.4 binary content
 */
export function buildQuotationPdf(q = {}) {
  const quoteNumber = q.quotation_number || `LFQ-2026-${String(q.id || '0142').padStart(4, '0')}`;
  const customerName = q.customer_name || (q.customer && q.customer.name) || 'ABC Imports Pvt. Ltd.';

  const formatDate = (d, fallback) => {
    if (!d) return fallback;
    try {
      const parsed = new Date(d);
      if (isNaN(parsed.getTime())) return d;
      return parsed.toLocaleDateString('en-US', { day: 'numeric', month: 'short', year: 'numeric' });
    } catch (_) {
      return fallback;
    }
  };

  const issueDate = formatDate(q.created_at || q.issue_date, '16 Oct 2026');
  const validUntil = formatDate(q.valid_until || q.expiration_date, '23 Oct 2026');

  const origin = q.origin || q.origin_port || 'Nhava Sheva, India';
  const destination = q.destination || q.destination_port || 'Jebel Ali, UAE';
  const equipment = q.equipment || q.container_type || "1 x 40' HC";
  const transitTime = q.transit_time
    ? (String(q.transit_time).toLowerCase().includes('day') ? q.transit_time : `Approx. ${q.transit_time} days`)
    : (q.transit_time_days ? `Approx. ${q.transit_time_days} days` : 'Approx. 12-16 days');
  const commodity = q.commodity || 'General cargo (sample)';
  const cargoWeight = q.cargo_weight
    ? (String(q.cargo_weight).toLowerCase().includes('kg') ? q.cargo_weight : `${Number(q.cargo_weight).toLocaleString()} kg (estimated)`)
    : (q.weight ? `${Number(q.weight).toLocaleString()} kg (estimated)` : '18,000 kg (estimated)');
  const serviceType = q.service_type || q.service || 'Port-to-port';
  const incoterm = q.incoterm || 'FOB (subject to confirmation)';

  const modeRaw = (q.transport_mode || q.mode || 'OCEAN_FCL').toUpperCase();
  const serviceTitle = modeRaw.includes('AIR') ? 'AIR FREIGHT' : modeRaw.includes('ROAD') ? 'ROAD FREIGHT' : 'SEA FREIGHT';
  const serviceSub = modeRaw.includes('FCL') ? 'FCL | Port-to-Port' : modeRaw.includes('LCL') ? 'LCL | Port-to-Port' : 'FCL | Port-to-Port';

  const currency = q.currency || 'USD';

  // Process Itemized Charges (4 rows matching corporate sample)
  let rawCharges = [];
  if (Array.isArray(q.charges) && q.charges.length > 0) {
    rawCharges = q.charges;
  } else if (Array.isArray(q.line_items) && q.line_items.length > 0) {
    rawCharges = q.line_items;
  } else if (q.pricing && Array.isArray(q.pricing.charges) && q.pricing.charges.length > 0) {
    rawCharges = q.pricing.charges;
  }

  const charges = [
    {
      desc: rawCharges[0]?.charge_name || rawCharges[0]?.description || 'Ocean freight',
      basis: rawCharges[0]?.basis || 'Per container',
      qty: String(rawCharges[0]?.qty || '1'),
      rate: Number(rawCharges[0]?.rate || rawCharges[0]?.amount || 1250).toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 }),
      amount: Number(rawCharges[0]?.amount || 1250).toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 }),
    },
    {
      desc: rawCharges[1]?.charge_name || rawCharges[1]?.description || 'Origin terminal handling',
      basis: rawCharges[1]?.basis || 'Per container',
      qty: String(rawCharges[1]?.qty || '1'),
      rate: Number(rawCharges[1]?.rate || rawCharges[1]?.amount || 180).toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 }),
      amount: Number(rawCharges[1]?.amount || 180).toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 }),
    },
    {
      desc: rawCharges[2]?.charge_name || rawCharges[2]?.description || 'Documentation fee',
      basis: rawCharges[2]?.basis || 'Per shipment',
      qty: String(rawCharges[2]?.qty || '1'),
      rate: Number(rawCharges[2]?.rate || rawCharges[2]?.amount || 45).toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 }),
      amount: Number(rawCharges[2]?.amount || 45).toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 }),
    },
    {
      desc: rawCharges[3]?.charge_name || rawCharges[3]?.description || 'Export documentation / filing',
      basis: rawCharges[3]?.basis || 'Per shipment',
      qty: String(rawCharges[3]?.qty || '1'),
      rate: Number(rawCharges[3]?.rate || rawCharges[3]?.amount || 35).toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 }),
      amount: Number(rawCharges[3]?.amount || 35).toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 }),
    },
  ];

  const subtotalVal = q.subtotal ? Number(q.subtotal) : 1510;
  const totalVal = q.total_amount ? Number(q.total_amount) : 1510;
  const subtotalStr = subtotalVal.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
  const totalStr = totalVal.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 });

  // Forwarder & Company Profile
  const ffProfile = getFreightForwarderProfile(q);

  const ops = [];

  // Initial graphic state
  ops.push('1 0 0 1 0 0 cm  BT /F1 12 Tf 14.4 TL ET');

  // Bottom Footer Rule & Page metadata
  ops.push('q');
  ops.push('.862745 .898039 .937255 RG');
  ops.push('.6 w');
  ops.push('n 51.02362 45.35433 m 544.252 45.35433 l S');
  ops.push('BT /F1 7.2 Tf 8.64 TL ET');
  ops.push('.388235 .458824 .545098 rg');
  ops.push('BT 1 0 0 1 51.02362 29.76378 Tm (ILLUSTRATIVE TEMPLATE | Rates and company details are fictional) Tj T* ET');
  ops.push('BT 1 0 0 1 521.4352 29.76378 Tm (Page 1) Tj T* ET');
  ops.push('Q');

  // 1. Header Block (Logo + Company Profile + Freight Quotation)
  ops.push('q');
  ops.push('1 0 0 1 48.18898 720.874 cm');
  ops.push('q');
  ops.push('0 0 0 rg');
  ops.push('BT /F1 10 Tf 12 TL ET');

  // Forwarder Logo Box
  ops.push('q');
  ops.push('1 0 0 1 0 9.318898 cm');
  ops.push('q');
  ops.push('.933333 .960784 .988235 rg');
  ops.push('n 0 62.3622 70.86614 -62.3622 re f*');
  ops.push('0 0 0 rg');
  ops.push('BT /F1 10 Tf 12 TL ET');

  // Logo Placeholder / Text (When empty or default)
  if (!ffProfile.logo || ffProfile.logo === 'default' || ffProfile.logo === 'placeholder') {
    ops.push('q');
    ops.push('1 0 0 1 6 19.1811 cm');
    ops.push('q');
    ops.push('BT 1 0 0 1 0 15 Tm 12 TL /F2 9 Tf .113725 .164706 .227451 rg (YOUR) Tj  T* (LOGO) Tj T* ET');
    ops.push('Q');
    ops.push('Q');
  }

  // Logo Border Box
  ops.push('q');
  ops.push('1 J 1 j');
  ops.push('.098039 .462745 .823529 RG');
  ops.push('.8 w');
  ops.push('n 0 62.3622 m 70.86614 62.3622 l S');
  ops.push('n 0 0 m 70.86614 0 l S');
  ops.push('n 0 0 m 0 62.3622 l S');
  ops.push('n 70.86614 0 m 70.86614 62.3622 l S');
  ops.push('Q');
  ops.push('Q');
  ops.push('Q');

  // Company Name & Address (next to logo)
  ops.push('q');
  ops.push('1 0 0 1 82.20472 34.5 cm');
  ops.push('q');
  ops.push('.078431 .203922 .356863 rg');
  if (ffProfile.nameLine2) {
    ops.push(`BT 1 0 0 1 0 21 Tm /F2 14 Tf 17 TL (${escapePdfText(ffProfile.nameLine1)}) Tj T* (${escapePdfText(ffProfile.nameLine2)}) Tj T* ET`);
  } else {
    ops.push(`BT 1 0 0 1 0 21 Tm /F2 14 Tf 17 TL (${escapePdfText(ffProfile.nameLine1)}) Tj T* ET`);
  }
  ops.push('Q');
  ops.push('Q');

  ops.push('q');
  ops.push('1 0 0 1 82.20472 21.5 cm');
  ops.push('q');
  ops.push('.388235 .458824 .545098 rg');
  ops.push(`BT 1 0 0 1 0 3 Tm /F1 8 Tf 11 TL (${escapePdfText(fitTextToWidth(ffProfile.address, 245, 8, false))}) Tj T* ET`);
  ops.push('Q');
  ops.push('Q');

  ops.push('q');
  ops.push('1 0 0 1 82.20472 10.5 cm');
  ops.push('q');
  ops.push('.388235 .458824 .545098 rg');
  ops.push(`BT 1 0 0 1 0 3 Tm /F1 8 Tf 11 TL (${escapePdfText(fitTextToWidth(`${ffProfile.phone} | ${ffProfile.email} | ${ffProfile.website}`, 245, 8, false))}) Tj T* ET`);
  ops.push('Q');
  ops.push('Q');

  // Top Right: FREIGHT QUOTATION Title & Metadata
  ops.push('q');
  ops.push('1 0 0 1 334.4882 40 cm');
  ops.push('q');
  ops.push('.078431 .203922 .356863 rg');
  ops.push('BT 1 0 0 1 0 21 Tm /F2 15 Tf 18 TL (FREIGHT) Tj T* (QUOTATION) Tj T* ET');
  ops.push('Q');
  ops.push('Q');

  ops.push('q');
  ops.push('1 0 0 1 334.4882 27 cm');
  ops.push('q');
  ops.push('.388235 .458824 .545098 rg');
  ops.push(`BT 1 0 0 1 0 3 Tm /F1 8 Tf 11 TL (QUOTE NO. ${escapePdfText(quoteNumber)}) Tj T* ET`);
  ops.push('Q');
  ops.push('Q');

  ops.push('q');
  ops.push('1 0 0 1 334.4882 5 cm');
  ops.push('q');
  ops.push('.388235 .458824 .545098 rg');
  ops.push(`BT 1 0 0 1 0 14 Tm /F1 8 Tf 11 TL (ISSUED ${escapePdfText(issueDate)} | VALID UNTIL ${escapePdfText(validUntil)}) Tj T* ET`);
  ops.push('Q');
  ops.push('Q');

  ops.push('q');
  ops.push('Q');
  ops.push('Q');
  ops.push('Q');

  // 2. Prepared For & Service Card
  ops.push('q');
  ops.push('1 0 0 1 57.02362 715.2047 cm');
  ops.push('Q');
  ops.push('q');
  ops.push('1 0 0 1 48.18898 671.3622 cm');
  ops.push('q');
  ops.push('.960784 .972549 .988235 rg');
  ops.push('n 0 43.84252 498.8976 -43.84252 re f*');
  ops.push('0 0 0 rg');
  ops.push('BT /F1 10 Tf 12 TL ET');
  ops.push('q');
  ops.push('1 0 0 1 11.33858 9.92126 cm');
  ops.push('q');
  ops.push(`BT 1 0 0 1 0 15.4 Tm 12 TL /F1 8.6 Tf .113725 .164706 .227451 rg (Prepared for ) Tj /F2 8.6 Tf (${escapePdfText(customerName)}) Tj /F1 8.6 Tf  T* .388235 .458824 .545098 rg (Attention: Logistics / Supply Chain Team) Tj T* ET`);
  ops.push('Q');
  ops.push('Q');
  ops.push('q');
  ops.push('1 0 0 1 325.9843 9.92126 cm');
  ops.push('q');
  ops.push(`BT 1 0 0 1 0 15.4 Tm 12 TL /F2 8.6 Tf .113725 .164706 .227451 rg (${escapePdfText(serviceTitle)}) Tj /F1 8.6 Tf  T* .388235 .458824 .545098 rg (${escapePdfText(serviceSub)}) Tj T* ET`);
  ops.push('Q');
  ops.push('Q');
  ops.push('q');
  ops.push('1 J 1 j');
  ops.push('.862745 .898039 .937255 RG');
  ops.push('.6 w');
  ops.push('n 0 43.84252 m 498.8976 43.84252 l S');
  ops.push('n 0 0 m 498.8976 0 l S');
  ops.push('n 0 0 m 0 43.84252 l S');
  ops.push('n 498.8976 0 m 498.8976 43.84252 l S');
  ops.push('.098039 .462745 .823529 RG');
  ops.push('1.5 w');
  ops.push('n 314.6457 0 m 314.6457 43.84252 l S');
  ops.push('Q');
  ops.push('Q');
  ops.push('Q');

  // 3. SHIPMENT OVERVIEW Section
  ops.push('q');
  ops.push('1 0 0 1 57.02362 664.2756 cm');
  ops.push('Q');
  ops.push('q');
  ops.push('1 0 0 1 57.02362 649.2756 cm');
  ops.push('q');
  ops.push('.078431 .203922 .356863 rg');
  ops.push('BT 1 0 0 1 0 2.7 Tm /F2 9.3 Tf 12 TL (SHIPMENT OVERVIEW) Tj T* ET');
  ops.push('Q');
  ops.push('Q');
  ops.push('q');
  ops.push('1 0 0 1 48.18898 553.9921 cm');
  ops.push('q');
  ops.push('1 1 1 rg');
  ops.push('n 0 90.28346 498.8976 -90.28346 re f*');
  ops.push('.933333 .960784 .988235 rg');
  ops.push('n 0 90.28346 498.8976 -18.07087 re f*');
  ops.push('.933333 .960784 .988235 rg');
  ops.push('n 0 51.14173 498.8976 -18.07087 re f*');
  ops.push('0 0 0 rg');
  ops.push('BT /F1 10 Tf 12 TL ET');

  // Row 1 Labels
  ops.push('q 1 0 0 1 8.503937 76.74803 cm q .388235 .458824 .545098 rg BT 1 0 0 1 0 1.7 Tm /F2 7.3 Tf 9 TL (ORIGIN) Tj T* ET Q Q');
  ops.push('q 1 0 0 1 133.2283 76.74803 cm q .388235 .458824 .545098 rg BT 1 0 0 1 0 1.7 Tm /F2 7.3 Tf 9 TL (DESTINATION) Tj T* ET Q Q');
  ops.push('q 1 0 0 1 257.9528 76.74803 cm q .388235 .458824 .545098 rg BT 1 0 0 1 0 1.7 Tm /F2 7.3 Tf 9 TL (EQUIPMENT) Tj T* ET Q Q');
  ops.push('q 1 0 0 1 382.6772 76.74803 cm q .388235 .458824 .545098 rg BT 1 0 0 1 0 1.7 Tm /F2 7.3 Tf 9 TL (TRANSIT TIME) Tj T* ET Q Q');

  // Row 1 Values
  ops.push(`q 1 0 0 1 8.503937 55.67717 cm q .113725 .164706 .227451 rg BT 1 0 0 1 0 3 Tm /F2 9 Tf 12 TL (${escapePdfText(origin)}) Tj T* ET Q Q`);
  ops.push(`q 1 0 0 1 133.2283 55.67717 cm q .113725 .164706 .227451 rg BT 1 0 0 1 0 3 Tm /F2 9 Tf 12 TL (${escapePdfText(destination)}) Tj T* ET Q Q`);
  ops.push(`q 1 0 0 1 257.9528 55.67717 cm q .113725 .164706 .227451 rg BT 1 0 0 1 0 3 Tm /F2 9 Tf 12 TL (${escapePdfText(equipment)}) Tj T* ET Q Q`);
  ops.push(`q 1 0 0 1 382.6772 55.67717 cm q .113725 .164706 .227451 rg BT 1 0 0 1 0 3 Tm /F2 9 Tf 12 TL (${escapePdfText(transitTime)}) Tj T* ET Q Q`);

  // Row 2 Labels
  ops.push('q 1 0 0 1 8.503937 37.6063 cm q .388235 .458824 .545098 rg BT 1 0 0 1 0 1.7 Tm /F2 7.3 Tf 9 TL (COMMODITY) Tj T* ET Q Q');
  ops.push('q 1 0 0 1 133.2283 37.6063 cm q .388235 .458824 .545098 rg BT 1 0 0 1 0 1.7 Tm /F2 7.3 Tf 9 TL (CARGO WEIGHT) Tj T* ET Q Q');
  ops.push('q 1 0 0 1 257.9528 37.6063 cm q .388235 .458824 .545098 rg BT 1 0 0 1 0 1.7 Tm /F2 7.3 Tf 9 TL (SERVICE) Tj T* ET Q Q');
  ops.push('q 1 0 0 1 382.6772 37.6063 cm q .388235 .458824 .545098 rg BT 1 0 0 1 0 1.7 Tm /F2 7.3 Tf 9 TL (INCOTERM) Tj T* ET Q Q');

  // Row 2 Values
  ops.push(`q 1 0 0 1 8.503937 16.53543 cm q .113725 .164706 .227451 rg BT 1 0 0 1 0 3 Tm /F2 9 Tf 12 TL (${escapePdfText(commodity)}) Tj T* ET Q Q`);
  ops.push(`q 1 0 0 1 133.2283 16.53543 cm q .113725 .164706 .227451 rg BT 1 0 0 1 0 3 Tm /F2 9 Tf 12 TL (${escapePdfText(cargoWeight)}) Tj T* ET Q Q`);
  ops.push(`q 1 0 0 1 257.9528 16.53543 cm q .113725 .164706 .227451 rg BT 1 0 0 1 0 3 Tm /F2 9 Tf 12 TL (${escapePdfText(serviceType)}) Tj T* ET Q Q`);
  ops.push(`q 1 0 0 1 382.6772 16.53543 cm q .113725 .164706 .227451 rg BT 1 0 0 1 0 3 Tm /F2 9 Tf 12 TL (${escapePdfText(incoterm)}) Tj T* ET Q Q`);

  // Shipment Overview Borders
  ops.push('q 1 J 1 j .862745 .898039 .937255 RG .6 w');
  ops.push('n 0 90.28346 m 498.8976 90.28346 l S');
  ops.push('n 0 0 m 498.8976 0 l S');
  ops.push('n 0 0 m 0 90.28346 l S');
  ops.push('n 498.8976 0 m 498.8976 90.28346 l S');
  ops.push('.35 w');
  ops.push('n 0 72.2126 m 498.8976 72.2126 l S');
  ops.push('n 0 51.14173 m 498.8976 51.14173 l S');
  ops.push('n 0 33.07087 m 498.8976 33.07087 l S');
  ops.push('n 124.7244 0 m 124.7244 90.28346 l S');
  ops.push('n 249.4488 0 m 249.4488 90.28346 l S');
  ops.push('n 374.1732 0 m 374.1732 90.28346 l S');
  ops.push('Q Q Q');

  // 4. QUOTED CHARGES Section
  ops.push('q 1 0 0 1 57.02362 546.9055 cm Q');
  ops.push('q 1 0 0 1 57.02362 531.9055 cm q .078431 .203922 .356863 rg BT 1 0 0 1 0 2.7 Tm /F2 9.3 Tf 12 TL (QUOTED CHARGES) Tj T* ET Q Q');
  ops.push('q 1 0 0 1 48.18898 424.8819 cm q');
  ops.push('.078431 .203922 .356863 rg n 0 102.0236 498.8976 -19.20472 re f*');
  ops.push('1 1 1 rg n 0 82.8189 498.8976 -82.8189 re f*');
  ops.push('1 1 1 rg n 0 82.8189 498.8976 -20.70472 re f*');
  ops.push('.960784 .972549 .988235 rg n 0 62.11417 498.8976 -20.70472 re f*');
  ops.push('1 1 1 rg n 0 41.40945 498.8976 -20.70472 re f*');
  ops.push('.960784 .972549 .988235 rg n 0 20.70472 498.8976 -20.70472 re f*');
  ops.push('0 0 0 rg BT /F1 10 Tf 12 TL ET');

  // Table Header Labels
  ops.push('q 1 0 0 1 7.086614 87.92126 cm q 1 1 1 rg BT 1 0 0 1 0 1.4 Tm /F2 7.6 Tf 9 TL (CHARGE DESCRIPTION) Tj T* ET Q Q');
  ops.push('q 1 0 0 1 165.8268 87.92126 cm q 1 1 1 rg BT 1 0 0 1 0 1.4 Tm /F2 7.6 Tf 9 TL (BASIS) Tj T* ET Q Q');
  ops.push('q 1 0 0 1 267.874 87.92126 cm q 1 1 1 rg BT 1 0 0 1 0 1.4 Tm /F2 7.6 Tf 9 TL (QTY) Tj T* ET Q Q');
  ops.push(`q 1 0 0 1 316.063 87.92126 cm q 1 1 1 rg BT 1 0 0 1 0 1.4 Tm /F2 7.6 Tf 9 TL (RATE \\(${currency}\\)) Tj T* ET Q Q`);
  ops.push(`q 1 0 0 1 406.7717 87.92126 cm q 1 1 1 rg BT 1 0 0 1 0 1.4 Tm /F2 7.6 Tf 9 TL (AMOUNT \\(${currency}\\)) Tj T* ET Q Q`);

  // 4 Charge Rows
  const rowYOffsets = [67.21654, 46.51181, 25.80709, 5.102362];
  charges.forEach((c, idx) => {
    const ry = rowYOffsets[idx] || 5.102362;
    ops.push(`q 1 0 0 1 7.086614 ${ry} cm q .113725 .164706 .227451 rg BT 1 0 0 1 0 2.3 Tm /F1 8.2 Tf 10.5 TL (${escapePdfText(c.desc)}) Tj T* ET Q Q`);
    ops.push(`q 1 0 0 1 165.8268 ${ry} cm q .113725 .164706 .227451 rg BT 1 0 0 1 0 2.3 Tm /F1 8.2 Tf 10.5 TL (${escapePdfText(c.basis)}) Tj T* ET Q Q`);
    ops.push(`q 1 0 0 1 267.874 ${ry} cm q .113725 .164706 .227451 rg BT 1 0 0 1 0 2.3 Tm /F1 8.2 Tf 10.5 TL (${escapePdfText(c.qty)}) Tj T* ET Q Q`);
    ops.push(`q 1 0 0 1 316.063 ${ry} cm q .113725 .164706 .227451 rg BT 1 0 0 1 0 2.3 Tm /F1 8.2 Tf 10.5 TL (${escapePdfText(c.rate)}) Tj T* ET Q Q`);
    ops.push(`q 1 0 0 1 406.7717 ${ry} cm q .113725 .164706 .227451 rg BT 1 0 0 1 0 2.3 Tm /F2 8.2 Tf 10.5 TL (${escapePdfText(c.amount)}) Tj T* ET Q Q`);
  });

  // Charges Table Grid Lines
  ops.push('q 1 J 1 j .862745 .898039 .937255 RG .6 w');
  ops.push('n 0 102.0236 m 498.8976 102.0236 l S');
  ops.push('n 0 0 m 498.8976 0 l S');
  ops.push('n 0 0 m 0 102.0236 l S');
  ops.push('n 498.8976 0 m 498.8976 102.0236 l S');
  ops.push('.35 w');
  ops.push('n 0 62.11417 m 498.8976 62.11417 l S');
  ops.push('n 0 41.40945 m 498.8976 41.40945 l S');
  ops.push('n 0 20.70472 m 498.8976 20.70472 l S');
  ops.push('n 158.7402 0 m 158.7402 82.8189 l S');
  ops.push('n 260.7874 0 m 260.7874 82.8189 l S');
  ops.push('n 308.9764 0 m 308.9764 82.8189 l S');
  ops.push('n 399.685 0 m 399.685 82.8189 l S');
  ops.push('Q Q Q');

  // Subtotal and Taxes Block
  ops.push('q 1 0 0 1 57.02362 419.2126 cm Q');
  ops.push('q 1 0 0 1 48.18898 326.189 cm q 0 0 0 rg BT /F1 10 Tf 12 TL ET');
  ops.push('q 1 0 0 1 0 46.34646 cm q 0 0 0 rg BT /F1 10 Tf 12 TL ET');
  ops.push('q 1 0 0 1 8.503937 29.00787 cm q .113725 .164706 .227451 rg BT 1 0 0 1 0 3.4 Tm /F1 8.6 Tf 12 TL (Subtotal) Tj T* ET Q Q');
  ops.push(`q 1 0 0 1 342.9921 29.00787 cm q .113725 .164706 .227451 rg BT 1 0 0 1 0 3.4 Tm /F1 8.6 Tf 12 TL (${currency} ${escapePdfText(subtotalStr)}) Tj T* ET Q Q`);
  ops.push('q 1 0 0 1 8.503937 5.669291 cm q .113725 .164706 .227451 rg BT 1 0 0 1 0 3.4 Tm /F1 8.6 Tf 12 TL (Taxes / other charges) Tj T* ET Q Q');
  ops.push('q 1 0 0 1 342.9921 5.669291 cm q .113725 .164706 .227451 rg BT 1 0 0 1 0 3.4 Tm /F1 8.6 Tf 12 TL (Not included unless stated) Tj T* ET Q Q');
  ops.push('q 1 J 1 j .862745 .898039 .937255 RG .5 w n 0 46.67717 m 498.8976 46.67717 l S Q Q Q');

  // TOTAL QUOTED AMOUNT High Visibility Vibrant Blue Banner
  ops.push('q 1 0 0 1 0 4.251969 cm q .098039 .462745 .823529 rg n 0 37.84252 498.8976 -37.84252 re f* 0 0 0 rg BT /F1 10 Tf 12 TL ET');
  ops.push('q 1 0 0 1 11.33858 12.42126 cm q 1 1 1 rg BT 1 0 0 1 0 3 Tm /F2 10 Tf 13 TL (TOTAL QUOTED AMOUNT) Tj T* ET Q Q');
  ops.push(`q 1 0 0 1 300.4724 9.92126 cm q 1 1 1 rg BT 1 0 0 1 0 2 Tm /F2 16 Tf 18 TL 86.59061 0 Td (${currency} ${escapePdfText(totalStr)}) Tj T* -86.59061 0 Td ET Q Q`);
  ops.push('q Q Q Q q Q Q Q');

  // 5. INCLUSIONS, EXCLUSIONS & COMMERCIAL NOTES (From Option B)
  ops.push('q 1 0 0 1 51.35433 281 cm q BT 1 0 0 1 0 2 Tm 12 TL /F2 10 Tf .078431 .176471 .305882 rg (INCLUSIONS, EXCLUSIONS & COMMERCIAL NOTES) Tj T* ET Q Q');
  ops.push('q 1 0 0 1 51.02362 208 cm q');
  ops.push('.129412 .478431 .333333 rg n 0 70 243.7795 -17 re f*');
  ops.push('.713725 .415686 .082353 rg n 243.7795 70 249.4488 -17 re f*');
  ops.push('.960784 .972549 .984314 rg n 0 53 493.2283 -53 re f*');
  ops.push('0 0 0 rg BT /F1 10 Tf 12 TL ET');

  // Column Headers
  ops.push('q 1 0 0 1 7 57 cm q 1 1 1 rg BT 1 0 0 1 0 1.5 Tm /F2 7.5 Tf 9 TL (INCLUDED IN THIS OFFER) Tj T* ET Q Q');
  ops.push('q 1 0 0 1 250.7795 57 cm q 1 1 1 rg BT 1 0 0 1 0 1.5 Tm /F2 7.5 Tf 9 TL (EXCLUDED / SUBJECT TO ADDITIONAL COST) Tj T* ET Q Q');

  // Inclusions Bullets
  ops.push('q 1 0 0 1 7 22 cm q BT 1 0 0 1 0 19.5 Tm 9 TL /F1 7.5 Tf .14902 .203922 .270588 rg (\x7f Ocean freight as listed) Tj  T* (\x7f Origin terminal handling as listed) Tj  T* (\x7f Export documentation as listed) Tj T* ET Q Q');

  // Exclusions Bullets
  ops.push('q 1 0 0 1 250.7795 4 cm q BT 1 0 0 1 0 37.5 Tm 9 TL /F1 7.5 Tf .14902 .203922 .270588 rg (\x7f Destination terminal/port charges) Tj  T* (\x7f Customs clearance, duties and taxes) Tj  T* (\x7f Delivery / inland haulage unless listed) Tj  T* (\x7f Insurance, inspections, demurrage and detention) Tj  T* (\x7f Storage, exams, penalties and exceptional charges) Tj T* ET Q Q');

  // Inclusions/Exclusions Card Borders
  ops.push('q 1 J 1 j .835294 .878431 .917647 RG .5 w');
  ops.push('n 0 70 m 493.2283 70 l S');
  ops.push('n 0 0 m 493.2283 0 l S');
  ops.push('n 0 0 m 0 70 l S');
  ops.push('n 493.2283 0 m 493.2283 70 l S');
  ops.push('.35 w n 0 53 m 493.2283 53 l S n 243.7795 0 m 243.7795 70 l S Q Q Q');

  // Validity and conditions
  ops.push('q 1 0 0 1 51.35433 202.3307 cm Q');
  ops.push('q 1 0 0 1 51.35433 158.3307 cm q BT 1 0 0 1 0 30.5 Tm 9.5 TL /F2 7.5 Tf .4 .466667 .537255 rg (Validity and conditions:) Tj /F1 7.5 Tf ( Rates are illustrative and subject to space/equipment availability, final cargo details, carrier confirmation, surcharges and) Tj T* (changes imposed by carriers or authorities. Transit times are estimates, not guarantees. Any service or cost not expressly shown as included above) Tj T* (is excluded. Taxes, duties and destination charges are payable separately where applicable. Final booking is subject to written acceptance and) Tj T* (applicable service terms.) Tj T* ET Q Q');

  // Prepared by & Customer Acceptance Signature Box
  ops.push('q 1 0 0 1 51.35433 152.6614 cm Q');
  ops.push('q 1 0 0 1 51.02362 118.6614 cm q 0 0 0 rg BT /F1 10 Tf 12 TL ET');
  ops.push(`q 1 0 0 1 7 21 cm q BT 1 0 0 1 0 1.5 Tm 9 TL /F2 7.5 Tf .14902 .203922 .270588 rg (Prepared by:) Tj /F1 7.5 Tf ( [${escapePdfText(ffProfile.prepared_by)}]) Tj T* ET Q Q`);
  ops.push('q 1 0 0 1 250.7795 21 cm q BT 1 0 0 1 0 1.5 Tm 9 TL /F2 7.5 Tf .14902 .203922 .270588 rg (Customer acceptance:) Tj /F1 7.5 Tf ( __________________________) Tj T* ET Q Q');
  ops.push(`q 1 0 0 1 7 4 cm q BT 1 0 0 1 0 1.5 Tm 9 TL /F2 7.5 Tf .14902 .203922 .270588 rg (Email:) Tj /F1 7.5 Tf ( [${escapePdfText(ffProfile.email)}]) Tj T* ET Q Q`);
  ops.push('q 1 0 0 1 250.7795 4 cm q BT 1 0 0 1 0 1.5 Tm 9 TL /F2 7.5 Tf .14902 .203922 .270588 rg (Name / Date:) Tj /F1 7.5 Tf ( _________________________________) Tj T* ET Q Q');

  ops.push('q 1 J 1 j .835294 .878431 .917647 RG .5 w');
  ops.push('n 0 34 m 493.2283 34 l S');
  ops.push('n 0 0 m 493.2283 0 l S');
  ops.push('n 0 0 m 0 34 l S');
  ops.push('n 493.2283 0 m 493.2283 34 l S');
  ops.push('.35 w n 0 17 m 493.2283 17 l S n 243.7795 0 m 243.7795 34 l S Q Q Q');
  ops.push('q 1 0 0 1 51.35433 115.8268 cm Q');

  const streamContent = ops.join('\n');
  const streamBytes = new TextEncoder().encode(streamContent);
  const streamLength = streamBytes.length;

  const objects = [];
  objects[1] = '<< /Type /Catalog /Pages 2 0 R >>';
  objects[2] = '<< /Type /Pages /Kids [3 0 R] /Count 1 >>';
  objects[3] = '<< /Type /Page /Parent 2 0 R /MediaBox [ 0 0 595.2756 841.8898 ] /Contents 4 0 R /Resources << /Font << /F1 5 0 R /F2 6 0 R >> >> >>';
  objects[4] = `<< /Length ${streamLength} >>\nstream\n${streamContent}\nendstream`;
  objects[5] = '<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica /Encoding /WinAnsiEncoding >>';
  objects[6] = '<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica-Bold /Encoding /WinAnsiEncoding >>';

  let body = '%PDF-1.4\n%\xE2\xE3\xCF\xD3\n';
  const offsets = [];

  for (let i = 1; i <= 6; i++) {
    offsets[i] = new TextEncoder().encode(body).length;
    body += `${i} 0 obj\n${objects[i]}\nendobj\n`;
  }

  const startxref = new TextEncoder().encode(body).length;
  body += 'xref\n0 7\n0000000000 65535 f \n';
  for (let i = 1; i <= 6; i++) {
    const offStr = String(offsets[i]).padStart(10, '0');
    body += `${offStr} 00000 n \n`;
  }
  body += `trailer\n<< /Size 7 /Root 1 0 R >>\nstartxref\n${startxref}\n%%EOF\n`;
  return body;
}

/**
 * Creates a standard Blob containing the PDF binary.
 * @param {Object} q Quotation data object
 * @returns {Blob}
 */
export function buildQuotationPdfBlob(q) {
  const pdfString = buildQuotationPdf(q);
  // Convert binary string to Uint8Array for exact binary preservation
  const bytes = new TextEncoder().encode(pdfString);
  return new Blob([bytes], { type: 'application/pdf' });
}

/**
 * Authoritative PDF action handler:
 * - 'view': Opens the PDF in a new browser tab with Chrome's native PDF reader.
 * - 'download': Triggers an instant download of the PDF document.
 * @param {Object} q Quotation data
 * @param {'view'|'download'} mode
 */
export function generateQuotationPDF(q, mode = 'view') {
  if (!q) return;

  const quoteNumber = q.quotation_number || `LFQ-2026-${String(q.id || '0142').padStart(4, '0')}`;
  const fileName = `Quotation_${quoteNumber}.pdf`;
  const blob = buildQuotationPdfBlob(q);
  const url = window.URL.createObjectURL(blob);

  if (mode === 'download') {
    const link = document.createElement('a');
    link.href = url;
    link.download = fileName;
    document.body.appendChild(link);
    link.click();
    setTimeout(() => {
      link.remove();
      window.URL.revokeObjectURL(url);
    }, 2000);
  } else {
    // Mode is 'view'
    const newTab = window.open(url, '_blank');
    if (!newTab) {
      // Popup blocked fallback: download file
      const link = document.createElement('a');
      link.href = url;
      link.download = fileName;
      document.body.appendChild(link);
      link.click();
      setTimeout(() => {
        link.remove();
        window.URL.revokeObjectURL(url);
      }, 2000);
    }
  }
}
