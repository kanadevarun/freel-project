/**
 * invoicePdfGenerator.js
 * Authoritative Commercial Invoice PDF Generator & Export Suite
 *
 * Renders an official, customer-ready commercial freight invoice in standard A4 PDF 1.4 format
 * matching the LogisticsHQ Design Reference:
 * - Professional Header with Forwarder Branding & Contact
 * - 3-Column Card Block: Billed to / Customer, Issued by / Forwarder, Invoice Details
 * - Shipment & Route Details Box (Shipment Ref, Booking Ref, Multi-modal Route corridor)
 * - Itemized Charges & Services Table (Navy header, Description, Qty, Rate, Tax, Amount)
 * - Financial Totals (Subtotal, Tax breakdown, Total Amount, Paid Amount, Balance Due)
 * - Configured Payment Instructions with Bank details and Amount Due banner
 * - Authorized Signatory block and FIATA trading terms footer
 */

import { DEMO_ORG } from '../../../../services/demoMockData';
import { isDemoSession } from '../../../../services/demoInterceptor';

/**
 * Escapes characters for PDF string literals in Type 1 fonts (WinAnsiEncoding).
 */
export function escapePdfText(str) {
  if (str === null || str === undefined) return '';
  const cleanStr = String(str)
    .replace(/[•●]/g, '\x7f')
    .replace(/[—–]/g, '-')
    .replace(/➔|→/g, '->')
    .replace(/[“”]/g, '"')
    .replace(/[‘’]/g, "'")
    .replace(/₹/g, 'Rs.')
    .replace(/[\u0100-\uffff]/g, '?'); // Helvetica (WinAnsi) has no glyphs beyond Latin-1

  return cleanStr
    .replace(/\\/g, '\\\\')
    .replace(/\(/g, '\\(')
    .replace(/\)/g, '\\)');
}

/**
 * Calculates approximate visual width of text in points for standard Helvetica Type-1 fonts.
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
 * Retrieves the Freight Forwarder / Organization profile dynamically.
 */
export function getForwarderProfile(inv = {}) {
  const profile = {
    name: 'COMPANY NAME NOT SET',
    tagline: '',
    address: 'Company address not set (Settings > Company Profile)',
    email: '',
    phone: '',
    tax_id: 'Not set',
    bank_name: '',
    account_name: '',
    account_details: 'Ask us for payment details',
    signatory_title: 'Authorized Signatory',
  };

  try {
    if (typeof localStorage !== 'undefined') {
      const storedOrg = localStorage.getItem('freel_org') ||
        localStorage.getItem('freel_ff_company') ||
        localStorage.getItem('company_profile');

      if (storedOrg) {
        const parsed = JSON.parse(storedOrg);
        const orgData = parsed.org || parsed;
        if (orgData.legal_name || orgData.name) profile.name = (orgData.legal_name || orgData.name).toUpperCase();
        if (orgData.address) {
          const parts = [orgData.address, orgData.city, orgData.state, orgData.country].filter(Boolean);
          profile.address = parts.join(', ');
        }
        if (orgData.primary_email || orgData.email) profile.email = orgData.primary_email || orgData.email;
        if (orgData.phone_number || orgData.phone) profile.phone = orgData.phone_number || orgData.phone;
        if (orgData.tax_number || orgData.tax_id) profile.tax_id = orgData.tax_number || orgData.tax_id;
        if (orgData.bank_name) profile.bank_name = orgData.bank_name;
        if (orgData.account_details) profile.account_details = orgData.account_details;
      }
    }

    if (profile.name === 'COMPANY NAME NOT SET' && isDemoSession() && DEMO_ORG?.name) {
      profile.name = (DEMO_ORG.legal_name || DEMO_ORG.name).toUpperCase();
      if (DEMO_ORG.address) {
        profile.address = [DEMO_ORG.address, DEMO_ORG.city, DEMO_ORG.state, DEMO_ORG.country].filter(Boolean).join(', ');
      }
      if (DEMO_ORG.primary_email) profile.email = DEMO_ORG.primary_email;
      if (DEMO_ORG.phone_number) profile.phone = DEMO_ORG.phone_number;
      if (DEMO_ORG.tax_number) profile.tax_id = DEMO_ORG.tax_number;
    }
  } catch (_) {}

  return profile;
}

// ── Page drawing helpers (A4, points; origin at the bottom left) ────────────
export const PAGE_W = 595.2756;
export const PAGE_H = 841.8898;
export const MARGIN = 44;
export const CONTENT_W = PAGE_W - MARGIN * 2;
export const NAVY = '.078431 .168627 .290196';
export const BLUE = '.145098 .388235 .921569';
export const INK = '.090196 .12549 .2';
export const MUTED = '.392157 .454902 .545098';
export const LINE = '.847059 .878431 .917647';
export const SOFT = '.960784 .968627 .984314';
const fmt = (n) => Number(n).toFixed(2);

export function makePage() {
  const ops = [];
  return {
    ops,
    text(x, y, str, { size = 8.5, bold = false, color = INK, align = 'left', maxW = 0 } = {}) {
      let t = String(str ?? '');
      if (maxW) t = fitTextToWidth(t, maxW, size, bold);
      if (!t) return;
      const w = getTextWidth(t, size, bold);
      const tx = align === 'right' ? x - w : align === 'center' ? x - w / 2 : x;
      ops.push(`BT /${bold ? 'F2' : 'F1'} ${size} Tf ${color} rg 1 0 0 1 ${fmt(tx)} ${fmt(y)} Tm (${escapePdfText(t)}) Tj ET`);
    },
    rect(x, y, w, h, fill, stroke) {
      if (fill) ops.push(`${fill} rg ${fmt(x)} ${fmt(y)} ${fmt(w)} ${fmt(h)} re f`);
      if (stroke) ops.push(`${stroke} RG .6 w ${fmt(x)} ${fmt(y)} ${fmt(w)} ${fmt(h)} re S`);
    },
    line(x1, y1, x2, y2, color = LINE, width = 0.6) {
      ops.push(`${color} RG ${width} w ${fmt(x1)} ${fmt(y1)} m ${fmt(x2)} ${fmt(y2)} l S`);
    },
  };
}

// Status pill colours: what the customer most needs to see at a glance.
function statusStyle(statusRaw) {
  const s = statusRaw.replace(/_/g, ' ');
  if (s === 'DRAFT') return { label: 'SAMPLE \x7f DRAFT', fill: '.580392 .639216 .721569' };
  if (s === 'PAID') return { label: 'PAID', fill: '.086275 .639216 .290196' };
  if (s.includes('PARTIAL')) return { label: 'PARTIALLY PAID', fill: '.85098 .466667 .023529' };
  if (s === 'OVERDUE') return { label: 'OVERDUE', fill: '.862745 .14902 .14902' };
  if (s === 'CANCELLED' || s === 'VOID') return { label: s, fill: '.392157 .454902 .545098' };
  return { label: s || 'ISSUED', fill: BLUE };
}

/**
 * Builds a PDF 1.4 document for a customer invoice. Fields that are not set are
 * left out (no "not set" placeholders on a customer's copy); long charge lists
 * continue on further pages with the table header repeated.
 * @param {Object} inv Invoice data
 * @returns {string} PDF content, one character per byte (WinAnsi)
 */
export function buildInvoicePdf(inv = {}) {
  const currency = inv.currency || 'USD';
  const money = (val) => Number(val || 0).toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
  const formatDate = (d) => {
    if (!d) return '';
    const parsed = new Date(d);
    return isNaN(parsed.getTime()) ? String(d) : parsed.toLocaleDateString('en-GB', { day: '2-digit', month: 'short', year: 'numeric' });
  };
  const present = (v) => v !== undefined && v !== null && String(v).trim() !== '' && String(v).trim() !== '—' && String(v).trim() !== '-';

  const invoiceNumber = inv.invoiceNumber || inv.invoice_number || `INV-2026-${String(inv.id || '001').padStart(3, '0')}`;
  const statusRaw = String(inv.status || 'ISSUED').toUpperCase();
  const status = statusStyle(statusRaw);
  const ff = getForwarderProfile(inv);
  const ffName = ff.name === 'COMPANY NAME NOT SET' ? '' : ff.name;
  const ffAddress = ff.address.startsWith('Company address not set') ? '' : ff.address;
  const ffTax = ff.tax_id === 'Not set' ? '' : ff.tax_id;

  const customerName = inv.customer || inv.customer_name || 'Customer';
  const customerAddress = inv.customerAddress || inv.customer_address || (present(inv.customerCountry) ? inv.customerCountry : (present(inv.customer_country) ? inv.customer_country : ''));
  const customerTaxId = inv.customerTaxId || inv.customer_tax_id || '';

  const details = [
    ['Invoice date', formatDate(inv.invoiceDate || inv.invoice_date || inv.created_at)],
    ['Due date', formatDate(inv.dueDate || inv.due_date)],
    ['Payment terms', inv.paymentTerms || inv.payment_terms],
    ['Currency', currency],
  ].filter(([, v]) => present(v));

  const route = inv.route || (inv.origin && inv.destination ? `${inv.origin} -> ${inv.destination}` : '');
  const shipmentFacts = [
    ['Shipment', inv.shipmentNumber || inv.shipment_number || (inv.shipment_id ? `#${inv.shipment_id}` : '')],
    ['Booking', inv.bookingNumber || inv.booking_number || (inv.booking_id ? `#${inv.booking_id}` : '')],
    ['Route', route],
    ['Mode', inv.serviceMode || inv.service_mode || inv.transport_mode],
    ['MAWB', inv.mawb_number || inv.awb_number],
    ['HAWB', inv.hawb_number],
    ['Flight', inv.flight_number],
    ['Quotation', inv.quote_number],
  ].filter(([, v]) => present(v)).slice(0, 6);

  // Charge lines
  const rawItems = (Array.isArray(inv.lineItems) && inv.lineItems.length ? inv.lineItems : null)
    || (Array.isArray(inv.line_items) && inv.line_items.length ? inv.line_items : []);
  let lineItems = rawItems.map((item) => {
    const qty = Number(item.quantity || 1);
    const rate = Number(item.rate !== undefined ? item.rate : (item.unit_price !== undefined ? item.unit_price : (item.amount || 0)));
    const amt = Number(item.amount !== undefined ? item.amount : (item.total_amount !== undefined ? item.total_amount : qty * rate));
    const taxRate = item.tax_rate !== undefined ? item.tax_rate : (item.tax !== undefined ? item.tax : null);
    return {
      description: item.description || 'Freight & logistics services',
      qty: String(qty),
      rate: money(rate),
      tax: taxRate !== null && Number(taxRate) > 0 ? `${taxRate}%` : '-',
      amount: money(amt),
      rawAmount: amt,
    };
  });
  if (!lineItems.length) {
    // No itemised charges were saved: one line for the total rather than an invented breakdown.
    const whole = Number(inv.subtotal || inv.total_amount || inv.amount || inv.total || 0);
    lineItems = [{ description: 'Charges as invoiced', qty: '1', rate: money(whole), tax: '-', amount: money(whole), rawAmount: whole }];
  }

  const itemsTotal = lineItems.reduce((acc, it) => acc + (it.rawAmount || 0), 0);
  const subtotal = Number(inv.subtotal) > 0 ? Number(inv.subtotal) : (itemsTotal > 0 ? itemsTotal : Number(inv.total_amount || inv.amount || inv.total || 0));
  const tax = Number(inv.tax !== undefined ? inv.tax : (inv.tax_amount || 0));
  const discount = Number(inv.discount_amount || 0);
  const totalAmount = Number(inv.total_amount) > 0 ? Number(inv.total_amount)
    : (Number(inv.amount) > 0 ? Number(inv.amount) : (Number(inv.total) > 0 ? Number(inv.total) : subtotal + tax - discount));
  const paidAmount = Number(inv.amountPaid !== undefined ? inv.amountPaid : (inv.paid_amount !== undefined ? inv.paid_amount : (statusRaw === 'PAID' ? totalAmount : 0)));
  const balanceDue = Number(inv.balance !== undefined ? inv.balance : (inv.balance_due !== undefined ? inv.balance_due : Math.max(0, totalAmount - paidAmount)));

  const pages = [];
  let page;
  let y;
  const right = MARGIN + CONTENT_W;

  // Table columns: description, qty, unit rate, tax, amount (right edges for numbers)
  const col = { desc: MARGIN + 10, qty: MARGIN + 300, rate: MARGIN + 395, tax: MARGIN + 440, amount: right - 10 };
  const tableHeader = () => {
    page.rect(MARGIN, y - 22, CONTENT_W, 22, NAVY);
    page.text(col.desc, y - 14.5, 'DESCRIPTION', { size: 7, bold: true, color: '1 1 1' });
    page.text(col.qty, y - 14.5, 'QTY', { size: 7, bold: true, color: '1 1 1', align: 'right' });
    page.text(col.rate, y - 14.5, 'UNIT RATE', { size: 7, bold: true, color: '1 1 1', align: 'right' });
    page.text(col.tax, y - 14.5, 'TAX', { size: 7, bold: true, color: '1 1 1', align: 'right' });
    page.text(col.amount, y - 14.5, `AMOUNT (${currency})`, { size: 7, bold: true, color: '1 1 1', align: 'right' });
    y -= 22;
  };
  const newPage = (continued) => {
    page = makePage();
    pages.push(page);
    page.rect(0, PAGE_H - 6, PAGE_W, 6, BLUE); // brand strip
    y = PAGE_H - MARGIN;
    if (continued) {
      page.text(MARGIN, y - 10, ffName || 'Invoice', { size: 10, bold: true, color: NAVY });
      page.text(right, y - 10, `${invoiceNumber} (continued)`, { size: 9, bold: true, align: 'right' });
      y -= 30;
      tableHeader();
    }
  };

  // ── Page 1 header ──
  newPage(false);
  const headTop = y;
  const nameLines = ffName ? splitTextToLines(ffName, 290, 15, true).slice(0, 2) : [];
  nameLines.forEach((ln, i) => page.text(MARGIN, headTop - 14 - i * 17, ln, { size: 15, bold: true, color: NAVY }));
  let ly = headTop - 14 - nameLines.length * 17 - 2;
  [ffAddress, [ff.email, ff.phone].filter(Boolean).join('  \x7f  '), ffTax ? `GSTIN / Tax ID: ${ffTax}` : '']
    .filter(Boolean)
    .forEach((ln) => { page.text(MARGIN, ly, ln, { size: 8, color: MUTED, maxW: 300 }); ly -= 11; });

  page.text(right, headTop - 16, 'COMMERCIAL INVOICE', { size: 17, bold: true, color: BLUE, align: 'right' });
  page.text(right, headTop - 31, invoiceNumber, { size: 10, bold: true, align: 'right' });
  const pillW = getTextWidth(status.label, 7.5, true) + 16;
  page.rect(right - pillW, headTop - 52, pillW, 15, status.fill);
  page.text(right - pillW / 2, headTop - 47, status.label, { size: 7.5, bold: true, color: '1 1 1', align: 'center' });

  y = Math.min(ly, headTop - 60) - 8;
  page.line(MARGIN, y, right, y, BLUE, 1.2);
  y -= 14;

  // ── Bill to + invoice details ──
  const cardH = 70;
  const half = (CONTENT_W - 12) / 2;
  page.rect(MARGIN, y - cardH, half, cardH, SOFT, LINE);
  page.rect(MARGIN + half + 12, y - cardH, half, cardH, SOFT, LINE);
  page.text(MARGIN + 10, y - 14, 'BILL TO', { size: 7, bold: true, color: MUTED });
  const custLines = splitTextToLines(customerName, half - 20, 10, true).slice(0, 2);
  custLines.forEach((ln, i) => page.text(MARGIN + 10, y - 28 - i * 12, ln, { size: 10, bold: true }));
  let cy = y - 28 - custLines.length * 12 - 1;
  [customerAddress, customerTaxId ? `Tax ID: ${customerTaxId}` : ''].filter(Boolean)
    .forEach((ln) => { page.text(MARGIN + 10, cy, ln, { size: 8, color: MUTED, maxW: half - 20 }); cy -= 11; });

  const dx = MARGIN + half + 22;
  page.text(dx, y - 14, 'INVOICE DETAILS', { size: 7, bold: true, color: MUTED });
  details.forEach(([k, v], i) => {
    page.text(dx, y - 28 - i * 11.5, k, { size: 8, color: MUTED });
    page.text(right - 10, y - 28 - i * 11.5, v, { size: 8, bold: true, align: 'right', maxW: half - 110 });
  });
  y -= cardH + 14;

  // ── Shipment facts ──
  if (shipmentFacts.length) {
    const cellW = CONTENT_W / shipmentFacts.length;
    page.rect(MARGIN, y - 36, CONTENT_W, 36, null, LINE);
    shipmentFacts.forEach(([k, v], i) => {
      const x = MARGIN + i * cellW;
      if (i) page.line(x, y - 36, x, y);
      page.text(x + 9, y - 13, k.toUpperCase(), { size: 6.5, bold: true, color: MUTED });
      page.text(x + 9, y - 27, v, { size: 8.5, bold: true, maxW: cellW - 16 });
    });
    y -= 36 + 16;
  }

  // ── Charges ──
  tableHeader();
  const bottomLimit = MARGIN + 40;
  lineItems.forEach((it, idx) => {
    const descLines = splitTextToLines(it.description, col.qty - col.desc - 40, 8.5, false).slice(0, 2);
    const rowH = descLines.length > 1 ? 30 : 22;
    if (y - rowH < bottomLimit) newPage(true);
    if (idx % 2 === 1) page.rect(MARGIN, y - rowH, CONTENT_W, rowH, SOFT);
    descLines.forEach((ln, i) => page.text(col.desc, y - 14 - i * 10, ln, { size: 8.5 }));
    page.text(col.qty, y - 14, it.qty, { size: 8.5, align: 'right' });
    page.text(col.rate, y - 14, it.rate, { size: 8.5, align: 'right' });
    page.text(col.tax, y - 14, it.tax, { size: 8.5, align: 'right', color: MUTED });
    page.text(col.amount, y - 14, it.amount, { size: 8.5, bold: true, align: 'right' });
    y -= rowH;
    page.line(MARGIN, y, right, y);
  });
  y -= 14;

  // ── Totals (right) and payment instructions (left); keep together on one page ──
  const totals = [['Subtotal', subtotal], ['Tax', tax]];
  if (discount > 0) totals.push(['Discount', -discount]);
  const blockH = totals.length * 15 + 34 + (paidAmount > 0 ? 15 : 0) + 34 + 60;
  if (y - blockH < bottomLimit) newPage(false);
  const tw = 220;
  const tx = right - tw;
  let ty = y;
  totals.forEach(([k, v]) => {
    page.text(tx + 10, ty - 12, k, { size: 8.5, color: MUTED });
    page.text(right - 10, ty - 12, `${currency} ${money(v)}`, { size: 8.5, align: 'right' });
    ty -= 15;
  });
  page.line(tx, ty - 3, right, ty - 3, BLUE, 1);
  page.text(tx + 10, ty - 21, 'TOTAL', { size: 9, bold: true });
  page.text(right - 10, ty - 22, `${currency} ${money(totalAmount)}`, { size: 13, bold: true, color: NAVY, align: 'right' });
  ty -= 32;
  if (paidAmount > 0) {
    page.text(tx + 10, ty - 10, 'Paid', { size: 8.5, color: '.086275 .639216 .290196' });
    page.text(right - 10, ty - 10, `- ${currency} ${money(paidAmount)}`, { size: 8.5, color: '.086275 .639216 .290196', align: 'right' });
    ty -= 15;
  }
  page.rect(tx, ty - 30, tw, 28, balanceDue > 0 ? NAVY : '.086275 .639216 .290196');
  page.text(tx + 10, ty - 20, 'BALANCE DUE', { size: 8, bold: true, color: '1 1 1' });
  page.text(right - 10, ty - 21, `${currency} ${money(balanceDue)}`, { size: 12, bold: true, color: '1 1 1', align: 'right' });
  ty -= 30;

  const pw = CONTENT_W - tw - 16;
  page.text(MARGIN, y - 12, 'PAYMENT INSTRUCTIONS', { size: 7.5, bold: true, color: NAVY });
  let py = y - 26;
  const payLines = [
    ff.bank_name ? `Bank: ${ff.bank_name}` : '',
    ff.account_name ? `Account name: ${ff.account_name}` : '',
    ff.account_details && ff.account_details !== 'Ask us for payment details' ? ff.account_details : '',
  ].filter(Boolean);
  if (!payLines.length) payLines.push(ff.email ? `Bank details on request: ${ff.email}` : 'Bank details are available on request.');
  payLines.push(`Please quote ${invoiceNumber} when paying.`);
  if (present(inv.notes)) payLines.push(...splitTextToLines(`Note: ${inv.notes}`, pw, 8, false).slice(0, 3));
  payLines.forEach((ln) => { page.text(MARGIN, py, ln, { size: 8, maxW: pw }); py -= 11; });

  y = Math.min(ty, py) - 26;
  page.text(MARGIN, y, 'Thank you for your business.', { size: 8.5, color: MUTED });
  page.line(right - 170, y - 2, right, y - 2, INK, 0.5);
  page.text(right, y - 13, ffName ? `For ${ffName}` : 'Authorised signatory', { size: 7.5, color: MUTED, align: 'right', maxW: 170 });
  if (ffName) page.text(right, y - 23, 'Authorised signatory', { size: 7.5, color: MUTED, align: 'right' });

  // Footer on every page
  pages.forEach((pg, i) => {
    pg.line(MARGIN, MARGIN + 14, right, MARGIN + 14);
    pg.text(MARGIN, MARGIN + 3, fitTextToWidth(`${ffName ? `${ffName}  \x7f  ` : ''}Invoice ${invoiceNumber}`, 380, 7), { size: 7, color: MUTED });
    pg.text(right, MARGIN + 3, `Page ${i + 1} of ${pages.length}`, { size: 7, color: MUTED, align: 'right' });
  });

  return assemblePdf(pages);
}

// Catalog, pages, one content stream per page, two fonts (Helvetica, Helvetica-Bold).
export function assemblePdf(pages) {
  const n = pages.length;
  const fontF1 = 3 + n * 2;
  const fontF2 = fontF1 + 1;
  const objects = [];
  objects[1] = '<< /Type /Catalog /Pages 2 0 R >>';
  objects[2] = `<< /Type /Pages /Kids [${pages.map((_, i) => `${3 + i * 2} 0 R`).join(' ')}] /Count ${n} >>`;
  pages.forEach((pg, i) => {
    const content = pg.ops.join('\n');
    objects[3 + i * 2] = `<< /Type /Page /Parent 2 0 R /MediaBox [ 0 0 ${PAGE_W} ${PAGE_H} ] /Contents ${4 + i * 2} 0 R /Resources << /Font << /F1 ${fontF1} 0 R /F2 ${fontF2} 0 R >> >> >>`;
    objects[4 + i * 2] = `<< /Length ${content.length} >>\nstream\n${content}\nendstream`;
  });
  objects[fontF1] = '<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica /Encoding /WinAnsiEncoding >>';
  objects[fontF2] = '<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica-Bold /Encoding /WinAnsiEncoding >>';

  // One character per byte, so string lengths are byte offsets.
  let body = '%PDF-1.4\n%\xe2\xe3\xcf\xd3\n';
  const offsets = [];
  for (let i = 1; i < objects.length; i++) {
    offsets[i] = body.length;
    body += `${i} 0 obj\n${objects[i]}\nendobj\n`;
  }
  const startxref = body.length;
  body += `xref\n0 ${objects.length}\n0000000000 65535 f \n`;
  for (let i = 1; i < objects.length; i++) body += `${String(offsets[i]).padStart(10, '0')} 00000 n \n`;
  body += `trailer\n<< /Size ${objects.length} /Root 1 0 R >>\nstartxref\n${startxref}\n%%EOF\n`;
  return body;
}

/**
 * Creates a standard Blob containing the PDF binary.
 * @param {Object} inv Invoice data object
 * @returns {Blob}
 */
export function buildInvoicePdfBlob(inv) {
  const pdfString = buildInvoicePdf(inv);
  // The PDF is WinAnsi: one byte per character (UTF-8 would shift the xref offsets).
  const bytes = Uint8Array.from(pdfString, (ch) => ch.charCodeAt(0) & 0xff);
  return new Blob([bytes], { type: 'application/pdf' });
}

/**
 * Authoritative Invoice PDF action handler:
 * - 'view': Opens PDF in a new browser tab with browser's native PDF reader.
 * - 'download': Triggers an instant download of the PDF document.
 * @param {Object} inv Invoice data
 * @param {'download'|'view'} mode
 */
export function generateInvoicePDF(inv, mode = 'download') {
  if (!inv) return;

  const invNum = inv.invoiceNumber || inv.invoice_number || `INV-2026-${String(inv.id || '001').padStart(3, '0')}`;
  const fileName = `Commercial_Invoice_${invNum}.pdf`;
  const blob = buildInvoicePdfBlob(inv);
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
      // Fallback if popup blocked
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
