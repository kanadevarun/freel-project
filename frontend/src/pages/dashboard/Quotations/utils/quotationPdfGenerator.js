/**
 * quotationPdfGenerator.js
 * Authoritative Commercial Freight Quotation PDF Generator & Export Suite
 *
 * Built from the quotation itself: included charges (fee, comment, rate, qty), the total,
 * charges not included (billed only if they apply), the quotation's own terms and notes,
 * and an acceptance box. Long quotations continue on further pages.
 */

import { DEMO_ORG } from '../../../../services/demoMockData';
import { isDemoSession } from '../../../../services/demoInterceptor';
import { makePage, assemblePdf, PAGE_W, PAGE_H, MARGIN, CONTENT_W, NAVY, BLUE, INK, MUTED, LINE, SOFT } from '../../Finance/utils/invoicePdfGenerator';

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

// What the customer is charged for: included lines go in the total, optional ones are listed
// as "not included" (billed only if they happen), as the server's pricing engine counts them.
export function quotationCharges(q = {}) {
  const raw = q.charge_items || q.pricing?.charge_items || q.charges || q.line_items || q.items || [];
  return raw.map((c) => {
    const qty = Number(c.quantity ?? c.qty ?? 1) || 1;
    const amount = Number(c.total_sell ?? c.sell_amount ?? c.amount ?? (Number(c.unit_price || 0) * qty)) || 0;
    const rate = Number(c.unit_price ?? c.rate ?? (qty ? amount / qty : amount)) || 0;
    return {
      name: c.charge_name || c.description || c.name || 'Charge',
      comment: c.notes || c.comment || '',
      basis: BASIS_LABEL[String(c.calculation_basis || c.basis || '').toUpperCase()] || c.basis || '',
      qty, rate, amount, optional: Boolean(c.is_optional),
    };
  });
}

const BASIS_LABEL = {
  FLAT: 'Per shipment', PER_SHIPMENT: 'Per shipment', PER_KG: 'Per kg', PER_CHARGEABLE_KG: 'Per chargeable kg',
  PER_CBM: 'Per CBM', PER_CONTAINER: 'Per container', PER_PIECE: 'Per piece', PER_HOUR: 'Per hour', PERCENTAGE: '% of freight',
};

// Standard air freight terms, used only when the quotation has none of its own.
export const DEFAULT_AIR_TERMS = [
  'Rates are valid until the date shown and subject to airline space at the time of booking.',
  'Charged on chargeable weight: the greater of actual weight and volume weight (1 CBM = 167 kg).',
  'Airline fuel and security surcharges may change; the rate on the flight date applies.',
  'Charges listed under "Not included" are billed only if they apply to the shipment.',
  'Duties, taxes and customs inspections are payable by the consignee unless stated.',
];

export function buildQuotationPdf(q = {}) {
  const currency = q.currency || 'USD';
  const money = (v) => Number(v || 0).toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
  const date = (d) => {
    if (!d) return '';
    const p = new Date(d);
    return isNaN(p.getTime()) ? String(d) : p.toLocaleDateString('en-GB', { day: '2-digit', month: 'short', year: 'numeric' });
  };
  const ff = getFreightForwarderProfile(q);
  const ffName = ff.name === 'YOUR FREIGHT FORWARDING COMPANY' ? '' : ff.name;
  const ffAddress = ff.address.startsWith('Company address not set') ? '' : ff.address;
  const quoteNumber = q.quotation_number || (q.id ? `QT-${q.id}` : 'Quotation');
  const mode = String(q.transport_mode || q.mode || '').toUpperCase();
  const isAir = mode.includes('AIR');
  const isSea = mode.includes('SEA') || mode.includes('OCEAN') || mode.includes('FCL') || mode.includes('LCL');

  const all = quotationCharges(q);
  const included = all.filter((c) => !c.optional && c.amount > 0);
  // A charge that will apply but has no price yet (e.g. the airline fee before the airline is chosen).
  const toConfirm = all.filter((c) => !c.optional && !(c.amount > 0));
  const notIncluded = all.filter((c) => c.optional);
  const total = Number(q.total_amount) || included.reduce((a, c) => a + c.amount, 0);
  const termsText = q.commercial_terms?.commercial_terms ?? q.commercial_terms;
  const terms = String(typeof termsText === 'string' ? termsText : '').split(/\r?\n/).map((l) => l.replace(/^[-•*\s]+/, '').trim()).filter(Boolean);
  const termLines = terms.length ? terms : (isAir ? DEFAULT_AIR_TERMS : []);
  const notes = q.customer_notes || (typeof q.commercial_terms === 'object' ? q.commercial_terms?.customer_notes : '') || '';
  const RED = '.8 .109804 .109804';
  const HEAD = '.933333 .945098 .960784';
  const AMBER = '.85098 .466667 .023529';
  // "2.04 / kg": the unit sits with the price, as forwarders write it.
  const unit = (c) => ({ 'Per chargeable kg': ' / kg', 'Per kg': ' / kg', 'Per shipment': '', 'Per CBM': ' / CBM', 'Per container': ' / container', 'Per piece': ' / piece', 'Per hour': ' / hour' }[c.basis] ?? (c.basis ? ` (${c.basis.toLowerCase()})` : ''));

  const right = PAGE_W - MARGIN;
  const pages = [makePage()];
  let page = pages[0];
  let y = PAGE_H - MARGIN;
  const FOOTER = MARGIN + 34;
  const newPage = () => { page = makePage(); pages.push(page); y = PAGE_H - MARGIN - 6; };
  const room = (h) => { if (y - h < FOOTER) newPage(); };

  // ── Header: forwarder on the left, document title and reference on the right ──
  const nameLines = splitTextToLines(ffName || 'Freight quotation', 280, 14, true).slice(0, 2);
  nameLines.forEach((l, i) => page.text(MARGIN, y - 14 - i * 16, l, { size: 14, bold: true, color: NAVY }));
  let hy = y - 14 - nameLines.length * 16 - 2;
  if (ffAddress) splitTextToLines(ffAddress, 280, 7.8).slice(0, 2).forEach((l) => { page.text(MARGIN, hy, l, { size: 7.8, color: MUTED }); hy -= 10; });
  const contact = [ff.phone, ff.email, ff.website].filter(Boolean).join('   ');
  if (contact) { page.text(MARGIN, hy, contact, { size: 7.8, color: MUTED, maxW: 290 }); hy -= 10; }

  page.text(right, y - 14, `${isAir ? 'AIR FREIGHT ' : isSea ? 'SEA FREIGHT ' : ''}QUOTATION`, { size: 12.5, bold: true, color: BLUE, align: 'right' });
  const meta = [['Reference', quoteNumber], ['Date', date(q.created_at || q.issue_date)], ['Valid until', date(q.valid_until || q.expiration_date)]].filter(([, v]) => v);
  const valueW = Math.max(...meta.map(([, v]) => getTextWidth(v, 8.2, true)), 60);
  meta.forEach(([k, v], i) => {
    page.text(right - valueW - 54, y - 32 - i * 12, k, { size: 7.8, color: MUTED });
    page.text(right, y - 32 - i * 12, v, { size: 8.2, bold: true, color: INK, align: 'right', maxW: 112 });
  });
  y = Math.min(hy, y - 32 - meta.length * 12) - 8;
  page.rect(MARGIN, y, CONTENT_W, 1.4, BLUE);
  y -= 16;

  // ── Who it is for and what is moving: two columns of label and value ──
  const left = [
    ['To', q.customer_name || q.customer?.name],
    ['Attention', q.customer?.contact_email || q.contact_email],
    ['From', [q.origin, q.origin_code && q.origin !== q.origin_code ? `(${q.origin_code})` : ''].filter(Boolean).join(' ')],
    ['To (destination)', [q.destination, q.destination_code && q.destination !== q.destination_code ? `(${q.destination_code})` : ''].filter(Boolean).join(' ')],
    ['Service', [isAir ? 'Air freight' : isSea ? 'Sea freight' : '', q.service_type && String(q.service_type).replace(/_/g, ' ').toLowerCase()].filter(Boolean).join(', ')],
    ['Carrier', q.carrier_name],
    ['Transit time', q.transit_time_days ? `About ${q.transit_time_days} day${Number(q.transit_time_days) === 1 ? '' : 's'}` : q.transit_time],
  ];
  const rightCol = [
    ['Cargo', q.commodity || q.cargo_description],
    ['Pieces', q.pieces],
    ['Gross weight', q.weight_kg || q.cargo_weight ? `${Number(q.weight_kg || q.cargo_weight).toLocaleString()} kg` : ''],
    ['Volume', q.volume_cbm ? `${Number(q.volume_cbm)} CBM` : ''],
    ['Chargeable weight', q.chargeable_weight_kg ? `${Number(q.chargeable_weight_kg).toLocaleString()} kg` : ''],
    ['Dimensions', q.dimensions],
    ['Incoterms', q.incoterms || q.incoterm],
    ['Payment terms', q.payment_terms && String(q.payment_terms).replace(/^NET_?(\d+)$/, 'Net $1 days')],
  ];
  const keep = (rows) => rows.filter(([, v]) => v !== undefined && v !== null && String(v).trim() !== '');
  const L = keep(left);
  const R = keep(rightCol);
  const half = CONTENT_W / 2;
  const rowsH = Math.max(L.length, R.length) * 13 + 14;
  page.rect(MARGIN, y - rowsH, CONTENT_W, rowsH, SOFT, LINE);
  page.line(MARGIN + half, y - rowsH + 8, MARGIN + half, y - 8);
  const kv = (rows, x) => rows.forEach(([k, v], i) => {
    page.text(x, y - 16 - i * 13, k, { size: 7.6, bold: true, color: MUTED });
    page.text(x + 84, y - 16 - i * 13, String(v), { size: 8.2, color: INK, maxW: half - 104 });
  });
  kv(L, MARGIN + 12);
  kv(R, MARGIN + half + 12);
  y -= rowsH + 18;

  // ── Tables: a light header row, thin rules, no heavy bars ──
  const X = { fee: MARGIN + 8, comment: MARGIN + 176, rate: right - 150, qty: right - 96, amount: right - 8 };
  const title = (text, accent) => {
    room(46);
    if (accent) page.rect(MARGIN, y - 2, 3, 12, accent);
    page.text(MARGIN + (accent ? 9 : 0), y, text, { size: 9, bold: true, color: NAVY });
    y -= 10;
  };
  const head = (cols) => {
    page.rect(MARGIN, y - 17, CONTENT_W, 17, HEAD);
    cols.forEach(([label, x, align]) => page.text(x, y - 11.5, label, { size: 6.8, bold: true, color: MUTED, align }));
    y -= 17;
  };
  const table = (heading, accent, cols, list, priced) => {
    title(heading, accent);
    head(cols);
    list.forEach((c) => {
      const commentW = (priced ? X.rate - 58 : X.amount - 110) - X.comment;
      const commentLines = c.comment ? splitTextToLines(c.comment, commentW, 7.8) : [];
      const nameLines = splitTextToLines(c.name, X.comment - X.fee - 12, 8.2, true).slice(0, 2);
      const h = Math.max(20, 8 + Math.max(nameLines.length, commentLines.length) * 10.5);
      if (y - h < FOOTER) { newPage(); title(`${heading} (continued)`, accent); head(cols); }
      nameLines.forEach((l, k) => page.text(X.fee, y - 13 - k * 10.5, l, { size: 8.2, bold: true, color: INK }));
      commentLines.forEach((l, k) => page.text(X.comment, y - 13 - k * 10.5, l, { size: 7.8, color: INK }));
      if (priced) {
        page.text(X.rate, y - 13, `${money(c.rate)}${unit(c)}`, { size: 8.2, color: INK, align: 'right' });
        page.text(X.qty, y - 13, Number(c.qty).toLocaleString(), { size: 8.2, color: INK, align: 'right' });
        page.text(X.amount, y - 13, money(c.amount), { size: 8.2, bold: true, color: INK, align: 'right' });
      } else {
        const price = c.rate || c.amount ? `${currency} ${money(c.rate || c.amount)}${unit(c).replace(' / ', ' per ')}` : 'To be confirmed';
        page.text(X.amount, y - 13, price, { size: 8.2, bold: true, color: priced ? INK : (c.rate || c.amount ? INK : AMBER), align: 'right' });
      }
      y -= h;
      page.line(MARGIN, y, right, y);
    });
    y -= 17;
  };

  if (included.length) {
    table('CHARGES INCLUDED IN THE PRICE', null,
      [['FEE', X.fee], ['COMMENT', X.comment], [`PRICE (${currency})`, X.rate, 'right'], ['QTY', X.qty, 'right'], [`AMOUNT (${currency})`, X.amount, 'right']],
      included, true);
    y += 12;
  } else {
    title('CHARGES INCLUDED IN THE PRICE');
    page.text(MARGIN, y - 12, 'Charges will be added before this quotation is sent.', { size: 8, color: MUTED });
    y -= 26;
  }

  // Total, right-aligned like a printed quotation, not a full-width banner.
  room(44);
  const tw = 230;
  page.rect(right - tw, y - 30, tw, 30, NAVY);
  page.text(right - tw + 12, y - 19, 'Total price', { size: 9, bold: true, color: '1 1 1' });
  page.text(right - 12, y - 20, `${currency} ${money(total)}`, { size: 13, bold: true, color: '1 1 1', align: 'right' });
  if (notIncluded.length || toConfirm.length) page.text(right - tw, y - 42, 'Charges listed below are not in this total.', { size: 7.2, color: MUTED });
  y -= 56;

  const plain = [['FEE', X.fee], ['COMMENT', X.comment], ['PRICE', X.amount, 'right']];
  if (toConfirm.length) table('MANDATORY: PRICE TO BE CONFIRMED', AMBER, plain, toConfirm, false);
  if (notIncluded.length) table('NOT INCLUDED: BILLED ONLY IF THEY APPLY', MUTED, plain, notIncluded, false);

  // ── Terms and notes ──
  const block = (heading, lines, numbered) => {
    title(heading);
    y -= 6;
    lines.forEach((raw, i) => {
      // A line written with "!" first is important: printed bold and red, as forwarders mark them.
      const important = raw.startsWith('!');
      const t = important ? raw.slice(1).trim() : raw;
      splitTextToLines(t, CONTENT_W - 18, 7.9, important).forEach((l, k) => {
        room(12);
        if (k === 0) page.text(MARGIN, y, numbered ? `${i + 1}.` : '\x7f', { size: 7.9, bold: true, color: important ? RED : MUTED });
        page.text(MARGIN + 16, y, l, { size: 7.9, color: important ? RED : INK, bold: important });
        y -= 11;
      });
      y -= 2;
    });
    y -= 8;
  };
  if (termLines.length) block('TERMS AND CONDITIONS', termLines, true);
  if (notes) block('NOTES', String(notes).split(/\r?\n/).filter((l) => l.trim()), false);

  // ── Signatures ──
  room(46);
  y -= 22;
  const sigW = half - 24;
  page.line(MARGIN, y, MARGIN + sigW, y, MUTED, 0.6);
  page.line(MARGIN + half + 24, y, right, y, MUTED, 0.6);
  page.text(MARGIN, y - 11, ffName ? `For ${ffName}` : 'For the forwarder', { size: 7.6, bold: true, color: INK, maxW: sigW });
  page.text(MARGIN, y - 21, ff.prepared_by ? `${ff.prepared_by}, authorised signatory` : 'Authorised signatory', { size: 7.4, color: MUTED, maxW: sigW });
  page.text(MARGIN + half + 24, y - 11, 'Accepted by the customer', { size: 7.6, bold: true, color: INK });
  page.text(MARGIN + half + 24, y - 21, 'Name, signature and date', { size: 7.4, color: MUTED });

  pages.forEach((pg, i) => {
    pg.line(MARGIN, MARGIN + 16, right, MARGIN + 16);
    pg.text(MARGIN, MARGIN + 4, fitTextToWidth([ffName, ffAddress].filter(Boolean).join('  \x7f  ') || `Quotation ${quoteNumber}`, 400, 7), { size: 7, color: MUTED });
    pg.text(right, MARGIN + 4, `${quoteNumber}  \x7f  Page ${i + 1} of ${pages.length}`, { size: 7, color: MUTED, align: 'right' });
  });
  return assemblePdf(pages);
}

/**
 * Creates a Blob containing the PDF.
 * @param {Object} q Quotation data object
 * @returns {Blob}
 */
export function buildQuotationPdfBlob(q) {
  const pdfString = buildQuotationPdf(q);
  // The PDF is WinAnsi: one byte per character (UTF-8 would shift the xref offsets).
  const bytes = Uint8Array.from(pdfString, (ch) => ch.charCodeAt(0) & 0xff);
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
