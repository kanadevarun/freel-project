/**
 * debitNotePdfGenerator.js
 * Authoritative Commercial Debit Note PDF Generator & Export Suite
 *
 * Renders an official, customer-ready Commercial Debit Note in standard A4 PDF 1.4 format
 * matching the LogisticsHQ Design Reference (Page 2):
 * - Clear COMMERCIAL DEBIT NOTE Heading with Document Number and Status
 * - 3-Column Card Block: Billed to / Customer, Issued by / Forwarder, Debit Note Details
 * - Transaction References Box (Reference Invoice, Shipment Reference, Reason for Debit)
 * - Itemized Additional Charges & Adjustments Table (Navy header, Description, Qty, Rate, Tax, Amount)
 * - Financial Subtotal, Tax Breakdown, and TOTAL DEBIT AMOUNT
 * - Dedicated Adjustment Explanation Box
 * - Payment / Settlement Instructions with Additional Amount Due banner
 * - Authorized Signatory block and FIATA trading terms footer
 */

import { DEMO_ORG } from '../../../../services/demoMockData';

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
    .replace(/[‘’]/g, "'");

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
 * Retrieves the Freight Forwarder profile dynamically.
 */
export function getForwarderProfile(dn = {}) {
  const profile = {
    name: 'LOGISTICSHQ GLOBAL FREIGHT',
    tagline: 'FREIGHT FORWARDING & LOGISTICS OPERATIONS',
    address: 'Level 14, Platina Tower, BKC, Mumbai, India',
    email: 'billing@logisticshq.in',
    phone: '+91 22 6890 4000',
    tax_id: '27AAACV1234F1Z8',
    bank_name: 'HDFC Bank Ltd. / JPMorgan Chase',
    account_name: 'LogisticsHQ Global Freight Solutions',
    account_details: 'Account # 50200012345678 • IFSC: HDFC0000060 • Swift: HDFCINBB',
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
      }
    }

    if (profile.name === 'LOGISTICSHQ GLOBAL FREIGHT' && DEMO_ORG?.name) {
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

/**
 * Builds standard-compliant PDF 1.4 binary string for Commercial Debit Note.
 * @param {Object} dn Debit Note data
 * @returns {string} PDF binary content
 */
export function buildDebitNotePdf(dn = {}) {
  const currency = dn.currency || 'USD';

  const formatMoney = (val) =>
    Number(val || 0).toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 });

  const formatDate = (d, fallback = '—') => {
    if (!d) return fallback;
    try {
      const parsed = new Date(d);
      if (isNaN(parsed.getTime())) return d;
      return parsed.toLocaleDateString('en-GB', { day: '2-digit', month: 'short', year: 'numeric' });
    } catch (_) {
      return fallback;
    }
  };

  const debitNoteNumber = dn.debit_note_number || dn.debitNoteNumber || `DN-2026-${String(dn.id || '001').padStart(3, '0')}`;
  const statusRaw = String(dn.status || 'ISSUED').toUpperCase();
  const statusDisplay = statusRaw === 'DRAFT' ? 'SAMPLE \x7f DRAFT' : `STATUS \x7f ${statusRaw}`;

  const ff = getForwarderProfile(dn);

  // Customer resolution
  const customerName = dn.customer_name || dn.customer || 'ABC Exports Pvt. Ltd.';
  const customerAddress = dn.customer_address || dn.customerAddress || (dn.customer_country ? `Commercial District, ${dn.customer_country}` : 'Pune, Maharashtra, India');
  const customerTaxId = dn.customer_tax_id || dn.customerTaxId || (dn.customer_id ? `TAX-CUST-${dn.customer_id}` : '[Customer Tax ID]');

  const issueDate = formatDate(dn.issue_date || dn.created_at, '24 Oct 2026');
  const dueDate = formatDate(dn.due_date, '07 Nov 2026');

  // References
  const refInvoice = dn.invoice_number || dn.invoiceNumber || (dn.invoice_id ? `INV-2026-${dn.invoice_id}` : 'INV-2026-001');
  const refShipment = dn.shipment_number || dn.shipmentNumber || (dn.shipment_id ? `SH-2026-${dn.shipment_id}` : 'SH-2026-001');
  const reasonText = dn.reason || 'Additional handling charge confirmed after original invoice';
  const explanationText = dn.notes || dn.reason || 'Additional charges were confirmed after the original invoice was prepared. Replace this with the actual reason and supporting details.';

  // Line items
  const rawItems = Array.isArray(dn.line_items) && dn.line_items.length > 0
    ? dn.line_items
    : (Array.isArray(dn.lineItems) && dn.lineItems.length > 0 ? dn.lineItems : []);

  let lineItems = [];
  if (rawItems.length > 0) {
    lineItems = rawItems.map((item) => {
      const qty = Number(item.quantity || 1);
      const rate = Number(item.unit_price !== undefined ? item.unit_price : (item.rate !== undefined ? item.rate : (item.amount || item.total_amount || 0)));
      const amt = Number(item.total_amount !== undefined ? item.total_amount : (item.amount !== undefined ? item.amount : (qty * rate)));
      const taxRate = item.tax_rate !== undefined ? item.tax_rate : (item.tax !== undefined ? item.tax : null);
      let taxStr = '—';
      if (taxRate !== null && Number(taxRate) > 0) {
        taxStr = `${taxRate}%`;
      }
      return {
        description: item.description || item.service_category || 'Additional freight charge adjustment',
        qty: String(qty),
        rate: formatMoney(rate),
        tax: taxStr,
        amount: formatMoney(amt),
        rawAmount: amt,
      };
    });
  } else {
    // Default 2 realistic adjustment rows matching design reference
    lineItems = [
      { description: 'Additional handling charge', qty: '1', rate: '125.00', tax: '—', amount: '125.00', rawAmount: 125 },
      { description: 'Demurrage / detention adjustment (if applicable)', qty: '1', rate: '75.00', tax: '—', amount: '75.00', rawAmount: 75 },
    ];
  }

  // Financial Totals - prioritize calculated items total if subtotal/total are missing or 0
  const calculatedItemsTotal = lineItems.reduce((acc, it) => acc + (it.rawAmount || 0), 0);
  const subtotal = (Number(dn.subtotal) > 0)
    ? Number(dn.subtotal)
    : (calculatedItemsTotal > 0 ? calculatedItemsTotal : Number(dn.total_amount || dn.amount || dn.total || 0));
  const tax = Number(dn.tax_amount !== undefined ? dn.tax_amount : (dn.tax !== undefined ? dn.tax : 0));
  const totalAmount = (Number(dn.total_amount) > 0)
    ? Number(dn.total_amount)
    : ((Number(dn.amount) > 0) ? Number(dn.amount) : ((Number(dn.total) > 0) ? Number(dn.total) : (subtotal + tax)));

  const ops = [];

  // Initial graphic state
  ops.push('1 0 0 1 0 0 cm  BT /F1 12 Tf 14.4 TL ET');

  // ── 1. Top Header Block ───────────────────────────────────────────────
  ops.push('q');
  ops.push('1 0 0 1 51.02362 717.2047 cm');
  ops.push('q');
  ops.push('0 0 0 rg');
  ops.push('BT /F1 10 Tf 12 TL ET');

  // Left Side: Company Brand Name (Navy #142b4a, 13pt Bold with auto line-wrapping)
  const maxLeftHeaderW = 275;
  const nameLines = splitTextToLines(ff.name, maxLeftHeaderW, 13, true);
  const hasTwoNameLines = nameLines.length > 1;

  if (hasTwoNameLines) {
    ops.push('q 1 0 0 1 0 62 cm q .078431 .168627 .290196 rg');
    ops.push(`BT 1 0 0 1 0 3 Tm /F2 13 Tf 15 TL (${escapePdfText(nameLines[0])}) Tj T* ET Q Q`);
    ops.push('q 1 0 0 1 0 49 cm q .078431 .168627 .290196 rg');
    ops.push(`BT 1 0 0 1 0 3 Tm /F2 13 Tf 15 TL (${escapePdfText(nameLines[1])}) Tj T* ET Q Q`);
    ops.push('q 1 0 0 1 0 38 cm q .392157 .454902 .545098 rg');
    ops.push(`BT 1 0 0 1 0 2.5 Tm 10 TL /F1 7.5 Tf (${escapePdfText(fitTextToWidth(ff.tagline, maxLeftHeaderW, 7.5, false))}) Tj T* ET Q Q`);
    ops.push('q 1 0 0 1 0 26 cm q .090196 .12549 .2 rg');
    ops.push(`BT 1 0 0 1 0 3 Tm /F1 8 Tf 11 TL (${escapePdfText(fitTextToWidth(ff.address, maxLeftHeaderW, 8, false))}) Tj T* ET Q Q`);
    ops.push('q 1 0 0 1 0 16 cm q .090196 .12549 .2 rg');
    ops.push(`BT 1 0 0 1 0 3 Tm /F1 8 Tf 11 TL (${escapePdfText(fitTextToWidth(`${ff.email} \x7f ${ff.phone}`, maxLeftHeaderW, 8, false))}) Tj T* ET Q Q`);
    ops.push('q 1 0 0 1 0 6 cm q .090196 .12549 .2 rg');
    ops.push(`BT 1 0 0 1 0 3 Tm /F1 8 Tf 11 TL (Tax / GST ID: ${escapePdfText(ff.tax_id)}) Tj T* ET Q Q`);
  } else {
    ops.push('q 1 0 0 1 0 56 cm q .078431 .168627 .290196 rg');
    ops.push(`BT 1 0 0 1 0 3 Tm /F2 14 Tf 17 TL (${escapePdfText(nameLines[0] || ff.name)}) Tj T* ET Q Q`);
    ops.push('q 1 0 0 1 0 45 cm q .392157 .454902 .545098 rg');
    ops.push(`BT 1 0 0 1 0 2.5 Tm 10 TL /F1 7.5 Tf (${escapePdfText(fitTextToWidth(ff.tagline, maxLeftHeaderW, 7.5, false))}) Tj T* ET Q Q`);
    ops.push('q 1 0 0 1 0 30 cm q .090196 .12549 .2 rg');
    ops.push(`BT 1 0 0 1 0 3 Tm /F1 8 Tf 11 TL (${escapePdfText(fitTextToWidth(ff.address, maxLeftHeaderW, 8, false))}) Tj T* ET Q Q`);
    ops.push('q 1 0 0 1 0 19 cm q .090196 .12549 .2 rg');
    ops.push(`BT 1 0 0 1 0 3 Tm /F1 8 Tf 11 TL (${escapePdfText(fitTextToWidth(`${ff.email} \x7f ${ff.phone}`, maxLeftHeaderW, 8, false))}) Tj T* ET Q Q`);
    ops.push('q 1 0 0 1 0 8 cm q .090196 .12549 .2 rg');
    ops.push(`BT 1 0 0 1 0 3 Tm /F1 8 Tf 11 TL (Tax / GST ID: ${escapePdfText(ff.tax_id)}) Tj T* ET Q Q`);
  }

  // Right Header: COMMERCIAL DEBIT NOTE (Royal Blue #2563eb, 16pt Bold, flush right-aligned)
  const colRightEnd = 493.2283;
  const dnTitle = 'COMMERCIAL DEBIT NOTE';
  const dnTitleW = getTextWidth(dnTitle, 16, true);
  const titleX = Math.max(285, colRightEnd - dnTitleW);

  ops.push('q');
  ops.push(`1 0 0 1 ${titleX.toFixed(2)} 56 cm`);
  ops.push('q');
  ops.push('.145098 .388235 .921569 rg');
  ops.push(`BT 1 0 0 1 0 3 Tm /F2 16 Tf 20 TL (${dnTitle}) Tj T* ET`);
  ops.push('Q');
  ops.push('Q');

  // Debit Note Number (9pt Bold, flush right-aligned)
  const numW = getTextWidth(debitNoteNumber, 9, true);
  const numX = Math.max(285, colRightEnd - numW);
  ops.push('q');
  ops.push(`1 0 0 1 ${numX.toFixed(2)} 42 cm`);
  ops.push('q');
  ops.push('.090196 .12549 .2 rg');
  ops.push(`BT 1 0 0 1 0 3 Tm /F2 9 Tf 12 TL (${escapePdfText(debitNoteNumber)}) Tj T* ET`);
  ops.push('Q');
  ops.push('Q');

  // Status tag (8.5pt Bold, flush right-aligned)
  const statusW = getTextWidth(statusDisplay, 8.5, true);
  const statusX = Math.max(285, colRightEnd - statusW);
  ops.push('q');
  ops.push(`1 0 0 1 ${statusX.toFixed(2)} 30 cm`);
  ops.push('q');
  ops.push('.090196 .12549 .2 rg');
  ops.push(`BT 1 0 0 1 0 3 Tm /F2 8.5 Tf 11 TL (${escapePdfText(statusDisplay)}) Tj T* ET`);
  ops.push('Q');
  ops.push('Q');

  // Separator Blue Accent Line (1.4pt width)
  ops.push('q 1 J 1 j .145098 .388235 .921569 RG 1.4 w n 0 0 m 493.2283 0 l S Q');

  ops.push('Q Q');

  // ── 2. Three-Column Parties & Document Details Card (y = 644.2047) ───────
  ops.push('q');
  ops.push('1 0 0 1 51.02362 644.2047 cm');
  ops.push('q .960784 .968627 .984314 rg');
  ops.push('n 0 63 493.2283 -63 re f*');
  ops.push('0 0 0 rg BT /F1 10 Tf 12 TL ET');

  // Col 1: Billed To / Customer (Width ~148 pt max)
  const col1W = 148;
  const col1NameLines = splitTextToLines(customerName, col1W, 8.5, true);
  ops.push('q 1 0 0 1 8 48 cm q .392157 .454902 .545098 rg BT 1 0 0 1 0 2 Tm /F2 7 Tf 9 TL (BILLED TO / CUSTOMER) Tj T* ET Q Q');
  if (col1NameLines.length > 1) {
    ops.push(`q 1 0 0 1 8 36 cm q .090196 .12549 .2 rg BT 1 0 0 1 0 2 Tm /F2 8.5 Tf 10 TL (${escapePdfText(col1NameLines[0])}) Tj T* ET Q Q`);
    ops.push(`q 1 0 0 1 8 26 cm q .090196 .12549 .2 rg BT 1 0 0 1 0 2 Tm /F2 8.5 Tf 10 TL (${escapePdfText(col1NameLines[1])}) Tj T* ET Q Q`);
    ops.push(`q 1 0 0 1 8 16 cm q .090196 .12549 .2 rg BT 1 0 0 1 0 2 Tm /F1 7.5 Tf 9 TL (${escapePdfText(fitTextToWidth(customerAddress, col1W, 7.5, false))}) Tj T* ET Q Q`);
    ops.push(`q 1 0 0 1 8 6 cm q .090196 .12549 .2 rg BT 1 0 0 1 0 2 Tm /F1 7.5 Tf 9 TL (Tax ID: ${escapePdfText(customerTaxId)}) Tj T* ET Q Q`);
  } else {
    ops.push(`q 1 0 0 1 8 32 cm q .090196 .12549 .2 rg BT 1 0 0 1 0 3 Tm /F2 9 Tf 12 TL (${escapePdfText(col1NameLines[0] || customerName)}) Tj T* ET Q Q`);
    ops.push(`q 1 0 0 1 8 20 cm q .090196 .12549 .2 rg BT 1 0 0 1 0 3 Tm /F1 8 Tf 11 TL (${escapePdfText(fitTextToWidth(customerAddress, col1W, 8, false))}) Tj T* ET Q Q`);
    ops.push(`q 1 0 0 1 8 8 cm q .090196 .12549 .2 rg BT 1 0 0 1 0 3 Tm /F1 8 Tf 11 TL (Tax ID: ${escapePdfText(customerTaxId)}) Tj T* ET Q Q`);
  }

  // Col 2: Issued By / Forwarder (Width ~148 pt max, starts at x = 172.4094, divider at 328.8189)
  const col2W = 148;
  const col2NameLines = splitTextToLines(ff.name, col2W, 8, true);
  ops.push('q 1 0 0 1 172.4094 48 cm q .392157 .454902 .545098 rg BT 1 0 0 1 0 2 Tm /F2 7 Tf 9 TL (ISSUED BY / FORWARDER) Tj T* ET Q Q');
  if (col2NameLines.length > 1) {
    ops.push(`q 1 0 0 1 172.4094 36 cm q .090196 .12549 .2 rg BT 1 0 0 1 0 2 Tm /F2 8 Tf 10 TL (${escapePdfText(col2NameLines[0])}) Tj T* ET Q Q`);
    ops.push(`q 1 0 0 1 172.4094 26 cm q .090196 .12549 .2 rg BT 1 0 0 1 0 2 Tm /F2 8 Tf 10 TL (${escapePdfText(col2NameLines[1])}) Tj T* ET Q Q`);
    ops.push('q 1 0 0 1 172.4094 16 cm q BT 1 0 0 1 0 2 Tm 9 TL /F1 7.5 Tf .090196 .12549 .2 rg (Billing & Finance Department) Tj T* ET Q Q');
    ops.push(`q 1 0 0 1 172.4094 6 cm q .090196 .12549 .2 rg BT 1 0 0 1 0 2 Tm /F1 7.5 Tf 9 TL (Tax ID: ${escapePdfText(ff.tax_id)}) Tj T* ET Q Q`);
  } else {
    ops.push(`q 1 0 0 1 172.4094 32 cm q .090196 .12549 .2 rg BT 1 0 0 1 0 3 Tm /F2 8.5 Tf 11 TL (${escapePdfText(col2NameLines[0] || ff.name)}) Tj T* ET Q Q`);
    ops.push('q 1 0 0 1 172.4094 20 cm q BT 1 0 0 1 0 3 Tm 11 TL /F1 8 Tf .090196 .12549 .2 rg (Billing & Finance Department) Tj T* ET Q Q');
    ops.push(`q 1 0 0 1 172.4094 8 cm q .090196 .12549 .2 rg BT 1 0 0 1 0 3 Tm /F1 8 Tf 11 TL (Tax ID: ${escapePdfText(ff.tax_id)}) Tj T* ET Q Q`);
  }

  // Col 3: Debit Note Details (Starts at x = 336.8189, stays fully within colRightEnd)
  ops.push('q 1 0 0 1 336.8189 48 cm q .392157 .454902 .545098 rg BT 1 0 0 1 0 2 Tm /F2 7 Tf 9 TL (DEBIT NOTE DETAILS) Tj T* ET Q Q');
  ops.push(`q 1 0 0 1 336.8189 32 cm q .090196 .12549 .2 rg BT 1 0 0 1 0 3 Tm /F2 8.5 Tf 11 TL (Issue date: ${escapePdfText(issueDate)}) Tj T* ET Q Q`);
  ops.push(`q 1 0 0 1 336.8189 20 cm q .090196 .12549 .2 rg BT 1 0 0 1 0 3 Tm /F1 8 Tf 11 TL (Due date: ${escapePdfText(dueDate)}) Tj T* ET Q Q`);
  ops.push(`q 1 0 0 1 336.8189 8 cm q .090196 .12549 .2 rg BT 1 0 0 1 0 3 Tm /F1 8 Tf 11 TL (Currency: ${currency} \x7f Status: ${escapePdfText(statusRaw)}) Tj T* ET Q Q`);

  // Card Borders & Dividers
  ops.push('q 1 J 1 j .847059 .878431 .917647 RG .6 w');
  ops.push('n 0 63 m 493.2283 63 l S');
  ops.push('n 0 0 m 493.2283 0 l S');
  ops.push('n 0 0 m 0 63 l S');
  ops.push('n 493.2283 0 m 493.2283 63 l S');
  ops.push('n 164.4094 0 m 164.4094 63 l S');
  ops.push('n 328.8189 0 m 328.8189 63 l S');
  ops.push('Q');

  ops.push('Q Q');

  // ── 3. Transaction References Box (y = 558.2047) ─────────────────────────
  ops.push('q 1 0 0 1 57.02362 622.2047 cm q .078431 .168627 .290196 rg BT 1 0 0 1 0 2 Tm /F2 8 Tf 10 TL (TRANSACTION REFERENCES) Tj T* ET Q Q');

  ops.push('q');
  ops.push('1 0 0 1 51.02362 558.2047 cm');
  ops.push('q .960784 .968627 .984314 rg');
  ops.push('n 0 59 493.2283 -23 re f*');
  ops.push('0 0 0 rg BT /F1 10 Tf 12 TL ET');

  // Headers
  ops.push('q 1 0 0 1 7 43 cm q .392157 .454902 .545098 rg BT 1 0 0 1 0 2 Tm /F2 7 Tf 9 TL (REFERENCE INVOICE) Tj T* ET Q Q');
  ops.push('q 1 0 0 1 145.8976 43 cm q .392157 .454902 .545098 rg BT 1 0 0 1 0 2 Tm /F2 7 Tf 9 TL (SHIPMENT REFERENCE) Tj T* ET Q Q');
  ops.push('q 1 0 0 1 284.7953 43 cm q .392157 .454902 .545098 rg BT 1 0 0 1 0 2 Tm /F2 7 Tf 9 TL (REASON FOR DEBIT) Tj T* ET Q Q');

  // Values
  ops.push(`q 1 0 0 1 7 17 cm q .090196 .12549 .2 rg BT 1 0 0 1 0 3 Tm /F2 9 Tf 12 TL (${escapePdfText(refInvoice)}) Tj T* ET Q Q`);
  ops.push(`q 1 0 0 1 145.8976 17 cm q .090196 .12549 .2 rg BT 1 0 0 1 0 3 Tm /F2 9 Tf 12 TL (${escapePdfText(refShipment)}) Tj T* ET Q Q`);

  // Multi-line wrap reason text safely
  const reasonLine1 = reasonText.length > 38 ? reasonText.substring(0, 38) : reasonText;
  const reasonLine2 = reasonText.length > 38 ? reasonText.substring(38).trim() : '';

  if (reasonLine2) {
    ops.push(`q 1 0 0 1 284.7953 7 cm q .090196 .12549 .2 rg BT 1 0 0 1 0 14 Tm /F1 8 Tf 11 TL (${escapePdfText(reasonLine1)}) Tj T* (${escapePdfText(reasonLine2)}) Tj T* ET Q Q`);
  } else {
    ops.push(`q 1 0 0 1 284.7953 17 cm q .090196 .12549 .2 rg BT 1 0 0 1 0 3 Tm /F1 8 Tf 11 TL (${escapePdfText(reasonLine1)}) Tj T* ET Q Q`);
  }

  // Borders & Dividers
  ops.push('q 1 J 1 j .847059 .878431 .917647 RG .6 w');
  ops.push('n 0 59 m 493.2283 59 l S');
  ops.push('n 0 0 m 493.2283 0 l S');
  ops.push('n 0 0 m 0 59 l S');
  ops.push('n 493.2283 0 m 493.2283 59 l S');
  ops.push('.5 w');
  ops.push('n 0 36 m 493.2283 36 l S');
  ops.push('n 138.8976 0 m 138.8976 59 l S');
  ops.push('n 277.7953 0 m 277.7953 59 l S');
  ops.push('Q');

  ops.push('Q Q');

  // ── 4. Itemized Additional Charges Table ───────────────────────────────
  ops.push('q 1 0 0 1 57.02362 536.2047 cm q .078431 .168627 .290196 rg BT 1 0 0 1 0 2 Tm /F2 8 Tf 10 TL (ADDITIONAL CHARGES / ADJUSTMENTS) Tj T* ET Q Q');

  const tableTopY = 525;
  const rowHeight = 27;
  const headerHeight = 25;
  const rowCount = Math.min(lineItems.length, 3);
  const tableHeight = headerHeight + rowCount * rowHeight;
  const tableBaseY = tableTopY - tableHeight;

  ops.push('q');
  ops.push(`1 0 0 1 53.85827 ${tableBaseY} cm`);
  ops.push('q');

  // Dark Navy Header Row (#142b4a)
  ops.push('.078431 .168627 .290196 rg');
  ops.push(`n 0 ${tableHeight} 487.5591 -${headerHeight} re f*`);
  ops.push('0 0 0 rg BT /F1 10 Tf 12 TL ET');

  // Header Titles (White text, /F2 7pt)
  const headerYPos = tableHeight - headerHeight + 8;
  ops.push(`q 1 0 0 1 6 ${headerYPos} cm q 1 1 1 rg BT 1 0 0 1 0 2 Tm /F2 7 Tf 9 TL (DESCRIPTION / SERVICE) Tj T* ET Q Q`);
  ops.push(`q 1 0 0 1 227.1024 ${headerYPos} cm q 1 1 1 rg BT 1 0 0 1 0 2 Tm /F2 7 Tf 9 TL (QTY) Tj T* ET Q Q`);
  ops.push(`q 1 0 0 1 269.622 ${headerYPos} cm q 1 1 1 rg BT 1 0 0 1 0 2 Tm /F2 7 Tf 9 TL (UNIT RATE) Tj T* ET Q Q`);
  ops.push(`q 1 0 0 1 348.9921 ${headerYPos} cm q 1 1 1 rg BT 1 0 0 1 0 2 Tm /F2 7 Tf 9 TL (TAX) Tj T* ET Q Q`);
  ops.push(`q 1 0 0 1 405.685 ${headerYPos} cm q 1 1 1 rg BT 1 0 0 1 0 2 Tm /F2 7 Tf 9 TL (AMOUNT) Tj T* ET Q Q`);

  // Line item rows
  for (let idx = 0; idx < rowCount; idx++) {
    const item = lineItems[idx];
    const rowYPos = tableHeight - headerHeight - (idx + 1) * rowHeight + 8;

    // Description
    ops.push(`q 1 0 0 1 6 ${rowYPos} cm q .090196 .12549 .2 rg BT 1 0 0 1 0 3 Tm /F1 8 Tf 11 TL (${escapePdfText(item.description)}) Tj T* ET Q Q`);

    // Qty
    ops.push(`q 1 0 0 1 227.1024 ${rowYPos} cm q .090196 .12549 .2 rg BT 1 0 0 1 0 3 Tm /F1 8 Tf 11 TL (${escapePdfText(item.qty)}) Tj T* ET Q Q`);

    // Unit rate
    const rateW = getTextWidth(item.rate, 8, false);
    const rateOff = Math.max(0, 73.37 - 6 - rateW);
    ops.push(`q 1 0 0 1 269.622 ${rowYPos} cm q .090196 .12549 .2 rg BT 1 0 0 1 0 3 Tm /F1 8 Tf 11 TL ${rateOff.toFixed(2)} 0 Td (${escapePdfText(item.rate)}) Tj T* -${rateOff.toFixed(2)} 0 Td ET Q Q`);

    // Tax
    const taxW = getTextWidth(item.tax, 8, false);
    const taxOff = Math.max(0, (50.69 - taxW) / 2);
    ops.push(`q 1 0 0 1 348.9921 ${rowYPos} cm q .090196 .12549 .2 rg BT 1 0 0 1 0 3 Tm /F1 8 Tf 11 TL ${taxOff.toFixed(2)} 0 Td (${escapePdfText(item.tax)}) Tj T* -${taxOff.toFixed(2)} 0 Td ET Q Q`);

    // Amount
    const amtW = getTextWidth(item.amount, 8, false);
    const amtOff = Math.max(0, 81.87 - 6 - amtW);
    ops.push(`q 1 0 0 1 405.685 ${rowYPos} cm q .090196 .12549 .2 rg BT 1 0 0 1 0 3 Tm /F1 8 Tf 11 TL ${amtOff.toFixed(2)} 0 Td (${escapePdfText(item.amount)}) Tj T* -${amtOff.toFixed(2)} 0 Td ET Q Q`);
  }

  // Borders
  ops.push('q 1 J 1 j .847059 .878431 .917647 RG .5 w');
  ops.push(`n 0 ${tableHeight} m 487.5591 ${tableHeight} l S`);
  ops.push('n 0 0 m 487.5591 0 l S');
  ops.push(`n 0 0 m 0 ${tableHeight} l S`);
  ops.push(`n 487.5591 0 m 487.5591 ${tableHeight} l S`);

  for (let idx = 0; idx <= rowCount; idx++) {
    const yLine = tableHeight - headerHeight - idx * rowHeight;
    ops.push(`n 0 ${yLine} m 487.5591 ${yLine} l S`);
  }

  ops.push(`n 221.1024 0 m 221.1024 ${tableHeight} l S`);
  ops.push(`n 263.622 0 m 263.622 ${tableHeight} l S`);
  ops.push(`n 342.9921 0 m 342.9921 ${tableHeight} l S`);
  ops.push(`n 399.685 0 m 399.685 ${tableHeight} l S`);
  ops.push('Q');

  ops.push('Q Q');

  // ── 5. Financial Totals Card ──────────────────────────────────────────
  const totalsTopY = tableBaseY - 14;
  const totalsHeight = 75;
  const totalsBaseY = totalsTopY - totalsHeight;

  ops.push('q');
  ops.push(`1 0 0 1 51.02362 ${totalsBaseY} cm`);
  ops.push('q 0 0 0 rg BT /F1 10 Tf 12 TL ET');
  ops.push('q 1 0 0 1 266.4567 3 cm q');

  // Background rects: upper subtotal (.960784 .968627 .984314) and lower total highlight (.933333 .956863 1)
  ops.push('.960784 .968627 .984314 rg');
  ops.push('n 0 75 226.7717 -46 re f*');
  ops.push('.933333 .956863 1 rg');
  ops.push('n 0 29 226.7717 -29 re f*');
  ops.push('0 0 0 rg BT /F1 10 Tf 12 TL ET');

  // Subtotal row
  const subtotalStr = `${currency} ${formatMoney(subtotal)}`;
  const subtotalW = getTextWidth(subtotalStr, 8, false);
  const subtotalOff = Math.max(0, 86 - subtotalW);
  ops.push('q 1 0 0 1 8 58 cm q .090196 .12549 .2 rg BT 1 0 0 1 0 3 Tm /F1 8 Tf 11 TL (Subtotal) Tj T* ET Q Q');
  ops.push(`q 1 0 0 1 132.7244 58 cm q .090196 .12549 .2 rg BT 1 0 0 1 0 3 Tm /F1 8 Tf 11 TL ${subtotalOff.toFixed(2)} 0 Td (${escapePdfText(subtotalStr)}) Tj T* -${subtotalOff.toFixed(2)} 0 Td ET Q Q`);

  // Tax row
  const taxStr = `${currency} ${formatMoney(tax)}`;
  const taxW = getTextWidth(taxStr, 8, false);
  const taxOff = Math.max(0, 86 - taxW);
  ops.push('q 1 0 0 1 8 35 cm q .090196 .12549 .2 rg BT 1 0 0 1 0 3 Tm /F1 8 Tf 11 TL (Tax) Tj T* ET Q Q');
  ops.push(`q 1 0 0 1 132.7244 35 cm q .090196 .12549 .2 rg BT 1 0 0 1 0 3 Tm /F1 8 Tf 11 TL ${taxOff.toFixed(2)} 0 Td (${escapePdfText(taxStr)}) Tj T* -${taxOff.toFixed(2)} 0 Td ET Q Q`);

  // TOTAL DEBIT AMOUNT row (14pt Bold, Navy)
  const totalStr = `${currency} ${formatMoney(totalAmount)}`;
  const totalW = getTextWidth(totalStr, 14, true);
  const totalOff = Math.max(0, 86 - totalW);

  ops.push('q 1 0 0 1 8 6 cm q .090196 .12549 .2 rg BT 1 0 0 1 0 3 Tm /F2 9 Tf 12 TL (TOTAL DEBIT AMOUNT) Tj T* ET Q Q');
  ops.push(`q 1 0 0 1 132.7244 6 cm q .078431 .168627 .290196 rg BT 1 0 0 1 0 3 Tm /F2 14 Tf 17 TL ${totalOff.toFixed(2)} 0 Td (${escapePdfText(totalStr)}) Tj T* -${totalOff.toFixed(2)} 0 Td ET Q Q`);

  // Borders & Divider
  ops.push('q 1 J 1 j .847059 .878431 .917647 RG .6 w');
  ops.push('n 0 75 m 226.7717 75 l S');
  ops.push('n 0 0 m 226.7717 0 l S');
  ops.push('n 0 0 m 0 75 l S');
  ops.push('n 226.7717 0 m 226.7717 75 l S');
  ops.push('.145098 .388235 .921569 RG 1 w');
  ops.push('n 0 29 m 226.7717 29 l S');
  ops.push('Q');

  ops.push('Q Q Q Q');

  // ── 6. Adjustment Explanation Box ─────────────────────────────────────
  const explainTopY = totalsBaseY - 14;
  const explainHeight = 49;
  const explainBaseY = explainTopY - explainHeight;

  ops.push('q');
  ops.push(`1 0 0 1 51.02362 ${explainBaseY} cm`);
  ops.push('q .960784 .968627 .984314 rg');
  ops.push(`n 0 ${explainHeight} 493.2283 -${explainHeight} re f*`);
  ops.push('0 0 0 rg BT /F1 10 Tf 12 TL ET');

  // Title
  ops.push('q 1 0 0 1 8 32 cm q .078431 .168627 .290196 rg BT 1 0 0 1 0 2 Tm /F2 8 Tf 10 TL (ADJUSTMENT EXPLANATION) Tj T* ET Q Q');

  // Multi-line wrap
  const expLine1 = explanationText.length > 95 ? explanationText.substring(0, 95) : explanationText;
  const expLine2 = explanationText.length > 95 ? explanationText.substring(95).trim() : '';

  if (expLine2) {
    ops.push(`q 1 0 0 1 8 7 cm q .090196 .12549 .2 rg BT 1 0 0 1 0 14 Tm /F1 8 Tf 11 TL (${escapePdfText(expLine1)}) Tj T* (${escapePdfText(expLine2)}) Tj T* ET Q Q`);
  } else {
    ops.push(`q 1 0 0 1 8 13 cm q .090196 .12549 .2 rg BT 1 0 0 1 0 3 Tm /F1 8 Tf 11 TL (${escapePdfText(expLine1)}) Tj T* ET Q Q`);
  }

  // Borders
  ops.push('q 1 J 1 j .847059 .878431 .917647 RG .6 w');
  ops.push(`n 0 ${explainHeight} m 493.2283 ${explainHeight} l S`);
  ops.push('n 0 0 m 493.2283 0 l S');
  ops.push('n 0 0 m 0 ${explainHeight} l S');
  ops.push('n 493.2283 0 m 493.2283 ${explainHeight} l S');
  ops.push('Q');

  ops.push('Q Q');

  // ── 7. Payment / Settlement Instructions Box ──────────────────────────
  const settleTopY = explainBaseY - 14;
  const settleHeight = 64;
  const settleBaseY = settleTopY - settleHeight;

  ops.push('q');
  ops.push(`1 0 0 1 51.02362 ${settleBaseY} cm`);
  ops.push('q .960784 .968627 .984314 rg');
  ops.push(`n 0 ${settleHeight} 493.2283 -${settleHeight} re f*`);
  ops.push('0 0 0 rg BT /F1 10 Tf 12 TL ET');

  // Title
  ops.push('q 1 0 0 1 8 46 cm q .078431 .168627 .290196 rg BT 1 0 0 1 0 2 Tm /F2 8 Tf 10 TL (PAYMENT / SETTLEMENT INSTRUCTIONS) Tj T* ET Q Q');

  // Right banner: ADDITIONAL AMOUNT DUE
  ops.push('q 1 0 0 1 302.8031 47 cm q .392157 .454902 .545098 rg BT 1 0 0 1 0 2 Tm /F2 7 Tf 9 TL (ADDITIONAL AMOUNT DUE) Tj T* ET Q Q');

  const addDueStr = `${currency} ${formatMoney(totalAmount)}`;
  const addDueW = getTextWidth(addDueStr, 14, true);
  const addDueOff = Math.max(0, 182 - addDueW);
  ops.push(`q 1 0 0 1 302.8031 13 cm q .078431 .168627 .290196 rg BT 1 0 0 1 0 3 Tm /F2 14 Tf 17 TL ${addDueOff.toFixed(2)} 0 Td (${escapePdfText(addDueStr)}) Tj T* -${addDueOff.toFixed(2)} 0 Td ET Q Q`);

  // Left instructions
  ops.push('q 1 0 0 1 8 8 cm q');
  ops.push(`BT 1 0 0 1 0 14 Tm /F1 8 Tf 11 TL (Please quote debit note number ${escapePdfText(debitNoteNumber)} and reference invoice ${escapePdfText(refInvoice)}) Tj T* (when settling this adjustment. Use verified company payment details.) Tj T* ET`);
  ops.push('Q Q');

  // Borders
  ops.push('q 1 J 1 j .847059 .878431 .917647 RG .6 w');
  ops.push(`n 0 ${settleHeight} m 493.2283 ${settleHeight} l S`);
  ops.push('n 0 0 m 493.2283 0 l S');
  ops.push('n 0 0 m 0 ${settleHeight} l S');
  ops.push('n 493.2283 0 m 493.2283 ${settleHeight} l S');
  ops.push('Q');

  ops.push('Q Q');

  // ── 8. Signatures & Footer ────────────────────────────────────────────
  // Signature line
  ops.push('q 1 0 0 1 57.02362 203.2047 cm q .090196 .12549 .2 rg BT 1 0 0 1 0 3 Tm /F1 8 Tf 11 TL (Prepared by: ____________________________     Authorized signatory: ____________________________) Tj T* ET Q Q');

  // Statutory disclaimer footer
  ops.push('q 1 0 0 1 51.02362 176.2047 cm q 0 0 0 rg BT /F1 10 Tf 12 TL ET');
  ops.push('q 1 0 0 1 6 3 cm q .392157 .454902 .545098 rg BT 1 0 0 1 0 2 Tm /F1 7 Tf 9 TL (Freel Global Logistics Operating System \x7f Commercial debit adjustment subject to standard freight forwarding terms.) Tj T* ET Q Q');
  ops.push('q 1 J 1 j .847059 .878431 .917647 RG .6 w n 0 19 m 493.2283 19 l S Q');
  ops.push('Q Q');

  // Compile final PDF stream content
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
 * @param {Object} dn Debit Note data object
 * @returns {Blob}
 */
export function buildDebitNotePdfBlob(dn) {
  const pdfString = buildDebitNotePdf(dn);
  const bytes = new TextEncoder().encode(pdfString);
  return new Blob([bytes], { type: 'application/pdf' });
}

/**
 * Authoritative Debit Note PDF action handler:
 * - 'view': Opens PDF in a new browser tab with browser's native PDF reader.
 * - 'download': Triggers an instant download of the PDF document.
 * @param {Object} dn Debit Note data
 * @param {'download'|'view'} mode
 */
export function generateDebitNotePDF(dn, mode = 'download') {
  if (!dn) return;

  const dnNum = dn.debit_note_number || dn.debitNoteNumber || `DN-2026-${String(dn.id || '001').padStart(3, '0')}`;
  const fileName = `Commercial_Debit_Note_${dnNum}.pdf`;
  const blob = buildDebitNotePdfBlob(dn);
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
