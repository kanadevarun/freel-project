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
 * Retrieves the Freight Forwarder / Organization profile dynamically.
 */
export function getForwarderProfile(inv = {}) {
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
 * Builds standard-compliant PDF 1.4 binary string for a Commercial Invoice.
 * @param {Object} inv Invoice data
 * @returns {string} PDF binary content
 */
export function buildInvoicePdf(inv = {}) {
  const currency = inv.currency || 'USD';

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

  const invoiceNumber = inv.invoiceNumber || inv.invoice_number || `INV-2026-${String(inv.id || '001').padStart(3, '0')}`;
  const statusRaw = String(inv.status || 'ISSUED').toUpperCase();
  const statusDisplay = statusRaw === 'DRAFT' ? 'SAMPLE \x7f DRAFT' : `STATUS \x7f ${statusRaw}`;

  const ff = getForwarderProfile(inv);

  // Customer resolution
  const customerName = inv.customer || inv.customer_name || 'ABC Exports Pvt. Ltd.';
  const customerAddress = inv.customerAddress || inv.customer_address || (inv.customerCountry ? `Commercial District, ${inv.customerCountry}` : 'Pune, Maharashtra, India');
  const customerTaxId = inv.customerTaxId || inv.customer_tax_id || (inv.customer_id ? `TAX-CUST-${inv.customer_id}` : '[Customer Tax ID]');

  const invoiceDate = formatDate(inv.invoiceDate || inv.invoice_date || inv.created_at, '24 Oct 2026');
  const dueDate = formatDate(inv.dueDate || inv.due_date, '24 Nov 2026');
  const paymentTerms = inv.paymentTerms || inv.payment_terms || 'Net 30';

  // Shipment references
  const shipmentRef = inv.shipmentNumber || inv.shipment_number || inv.shipmentId || (inv.shipment_id ? `SH-2026-${inv.shipment_id}` : 'SH-2026-001');
  const bookingRef = inv.bookingNumber || inv.booking_number || (inv.booking_id ? `BKG-2026-${inv.booking_id}` : 'BKG-2026-001');
  const routeText = inv.route || (inv.origin && inv.destination ? `${inv.origin} -> ${inv.destination}` : 'Mumbai (INNSA) -> Hamburg (DEHAM)');
  const serviceModeText = inv.serviceMode || inv.service_mode || 'Ocean Freight \x7f FCL';

  // Line items extraction & normalization
  const rawItems = Array.isArray(inv.lineItems) && inv.lineItems.length > 0
    ? inv.lineItems
    : (Array.isArray(inv.line_items) && inv.line_items.length > 0
      ? inv.line_items
      : []);

  let lineItems = [];
  if (rawItems.length > 0) {
    lineItems = rawItems.map((item) => {
      const qty = Number(item.quantity || 1);
      const rate = Number(item.rate !== undefined ? item.rate : (item.unit_price !== undefined ? item.unit_price : (item.amount || 0)));
      const amt = Number(item.amount !== undefined ? item.amount : (item.total_amount !== undefined ? item.total_amount : (qty * rate)));
      const taxRate = item.tax_rate !== undefined ? item.tax_rate : (item.tax !== undefined ? item.tax : null);
      let taxStr = '—';
      if (taxRate !== null && Number(taxRate) > 0) {
        taxStr = `${taxRate}%`;
      }
      return {
        description: item.description || 'Freight & Logistics Services',
        qty: String(qty),
        rate: formatMoney(rate),
        tax: taxStr,
        amount: formatMoney(amt),
        rawAmount: amt,
      };
    });
  } else {
    // Default standard realistic freight itemization matching design reference
    lineItems = [
      { description: 'Ocean freight', qty: '1', rate: '1,250.00', tax: '—', amount: '1,250.00', rawAmount: 1250 },
      { description: 'Origin handling', qty: '1', rate: '180.00', tax: '—', amount: '180.00', rawAmount: 180 },
      { description: 'Documentation fee', qty: '1', rate: '45.00', tax: '—', amount: '45.00', rawAmount: 45 },
    ];
  }

  // Totals reconciliation - ensure calculated line items take precedence over zero defaults
  const calculatedItemsTotal = lineItems.reduce((acc, it) => acc + (it.rawAmount || 0), 0);
  const subtotal = (Number(inv.subtotal) > 0)
    ? Number(inv.subtotal)
    : (calculatedItemsTotal > 0 ? calculatedItemsTotal : Number(inv.total_amount || inv.amount || inv.total || 0));
  const tax = Number(inv.tax !== undefined ? inv.tax : (inv.tax_amount !== undefined ? inv.tax_amount : 0));
  const totalAmount = (Number(inv.total_amount) > 0)
    ? Number(inv.total_amount)
    : ((Number(inv.amount) > 0) ? Number(inv.amount) : ((Number(inv.total) > 0) ? Number(inv.total) : (subtotal + tax)));
  const paidAmount = Number(inv.amountPaid !== undefined ? inv.amountPaid : (inv.paid_amount !== undefined ? inv.paid_amount : (statusRaw === 'PAID' ? totalAmount : 0)));
  const balanceDue = Number(inv.balance !== undefined ? inv.balance : (inv.balance_due !== undefined ? inv.balance_due : Math.max(0, totalAmount - paidAmount)));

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
  const maxLeftHeaderW = 280;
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

  // Right Header: COMMERCIAL INVOICE (Royal Blue #2563eb, 16pt Bold, flush right-aligned)
  const colRightEnd = 493.2283;
  const invTitle = 'COMMERCIAL INVOICE';
  const invTitleW = getTextWidth(invTitle, 16, true);
  const titleX = Math.max(295, colRightEnd - invTitleW);

  ops.push('q');
  ops.push(`1 0 0 1 ${titleX.toFixed(2)} 56 cm`);
  ops.push('q');
  ops.push('.145098 .388235 .921569 rg');
  ops.push(`BT 1 0 0 1 0 3 Tm /F2 16 Tf 20 TL (${invTitle}) Tj T* ET`);
  ops.push('Q');
  ops.push('Q');

  // Invoice Number (9pt Bold, flush right-aligned)
  const numW = getTextWidth(invoiceNumber, 9, true);
  const numX = Math.max(295, colRightEnd - numW);
  ops.push('q');
  ops.push(`1 0 0 1 ${numX.toFixed(2)} 42 cm`);
  ops.push('q');
  ops.push('.090196 .12549 .2 rg');
  ops.push(`BT 1 0 0 1 0 3 Tm /F2 9 Tf 12 TL (${escapePdfText(invoiceNumber)}) Tj T* ET`);
  ops.push('Q');
  ops.push('Q');

  // Status tag (8.5pt Bold, flush right-aligned)
  const statusW = getTextWidth(statusDisplay, 8.5, true);
  const statusX = Math.max(295, colRightEnd - statusW);
  ops.push('q');
  ops.push(`1 0 0 1 ${statusX.toFixed(2)} 30 cm`);
  ops.push('q');
  ops.push('.090196 .12549 .2 rg');
  ops.push(`BT 1 0 0 1 0 3 Tm /F2 8.5 Tf 11 TL (${escapePdfText(statusDisplay)}) Tj T* ET`);
  ops.push('Q');
  ops.push('Q');

  // Separator Blue Accent Line (1.4pt width, #2563eb)
  ops.push('q');
  ops.push('1 J 1 j .145098 .388235 .921569 RG 1.4 w');
  ops.push('n 0 0 m 493.2283 0 l S');
  ops.push('Q');

  ops.push('Q');
  ops.push('Q');

  // ── 2. Three-Column Parties & Document Details Card (y = 644.2047) ───────
  ops.push('q');
  ops.push('1 0 0 1 51.02362 644.2047 cm');
  ops.push('q');
  ops.push('.960784 .968627 .984314 rg'); // Light slate bg #f5f7fb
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

  // Col 3: Invoice Details (Starts at x = 336.8189, stays fully within colRightEnd)
  ops.push('q 1 0 0 1 336.8189 48 cm q .392157 .454902 .545098 rg BT 1 0 0 1 0 2 Tm /F2 7 Tf 9 TL (INVOICE DETAILS) Tj T* ET Q Q');
  ops.push(`q 1 0 0 1 336.8189 32 cm q .090196 .12549 .2 rg BT 1 0 0 1 0 3 Tm /F2 8.5 Tf 11 TL (Invoice date: ${escapePdfText(invoiceDate)}) Tj T* ET Q Q`);
  ops.push(`q 1 0 0 1 336.8189 20 cm q .090196 .12549 .2 rg BT 1 0 0 1 0 3 Tm /F1 8 Tf 11 TL (Due date: ${escapePdfText(dueDate)}) Tj T* ET Q Q`);
  ops.push(`q 1 0 0 1 336.8189 8 cm q .090196 .12549 .2 rg BT 1 0 0 1 0 3 Tm /F1 8 Tf 11 TL (Currency: ${currency} \x7f Terms: ${escapePdfText(paymentTerms)}) Tj T* ET Q Q`);

  // Card Borders & Dividers
  ops.push('q 1 J 1 j .847059 .878431 .917647 RG .6 w');
  ops.push('n 0 63 m 493.2283 63 l S');
  ops.push('n 0 0 m 493.2283 0 l S');
  ops.push('n 0 0 m 0 63 l S');
  ops.push('n 493.2283 0 m 493.2283 63 l S');
  ops.push('n 164.4094 0 m 164.4094 63 l S');
  ops.push('n 328.8189 0 m 328.8189 63 l S');
  ops.push('Q');

  ops.push('Q');
  ops.push('Q');

  // ── 3. Shipment & Route Details Box (y = 558.2047) ───────────────────────
  ops.push('q 1 0 0 1 57.02362 622.2047 cm q BT 1 0 0 1 0 2 Tm 10 TL /F2 8 Tf .078431 .168627 .290196 rg (SHIPMENT & ROUTE DETAILS) Tj T* ET Q Q');

  ops.push('q');
  ops.push('1 0 0 1 51.02362 558.2047 cm');
  ops.push('q');
  ops.push('.960784 .968627 .984314 rg');
  ops.push('n 0 59 493.2283 -23 re f*');
  ops.push('0 0 0 rg BT /F1 10 Tf 12 TL ET');

  // Headers
  ops.push('q 1 0 0 1 7 43 cm q .392157 .454902 .545098 rg BT 1 0 0 1 0 2 Tm /F2 7 Tf 9 TL (SHIPMENT REFERENCE) Tj T* ET Q Q');
  ops.push('q 1 0 0 1 145.8976 43 cm q .392157 .454902 .545098 rg BT 1 0 0 1 0 2 Tm /F2 7 Tf 9 TL (BOOKING REFERENCE) Tj T* ET Q Q');
  ops.push('q 1 0 0 1 284.7953 43 cm q .392157 .454902 .545098 rg BT 1 0 0 1 0 2 Tm /F2 7 Tf 9 TL (ROUTE / SERVICE) Tj T* ET Q Q');

  // Values
  ops.push(`q 1 0 0 1 7 17 cm q .090196 .12549 .2 rg BT 1 0 0 1 0 3 Tm /F2 9 Tf 12 TL (${escapePdfText(shipmentRef)}) Tj T* ET Q Q`);
  ops.push(`q 1 0 0 1 145.8976 17 cm q .090196 .12549 .2 rg BT 1 0 0 1 0 3 Tm /F2 9 Tf 12 TL (${escapePdfText(bookingRef)}) Tj T* ET Q Q`);
  ops.push(`q 1 0 0 1 284.7953 7 cm q BT 1 0 0 1 0 14 Tm 11 TL /F1 8 Tf .090196 .12549 .2 rg (${escapePdfText(routeText)}) Tj T* (${escapePdfText(serviceModeText)}) Tj T* ET Q Q`);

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

  ops.push('Q');
  ops.push('Q');

  // ── 4. Itemized Charges Table ─────────────────────────────────────────
  ops.push('q 1 0 0 1 57.02362 536.2047 cm q BT 1 0 0 1 0 2 Tm 10 TL /F2 8 Tf .078431 .168627 .290196 rg (CHARGES & SERVICES) Tj T* ET Q Q');

  const tableTopY = 525;
  const rowHeight = 27;
  const headerHeight = 25;
  const rowCount = Math.min(lineItems.length, 4); // Keep to clean 1-page A4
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

    // Unit rate (right-aligned in col x=269.62 to 342.99, width=73.37)
    const rateW = getTextWidth(item.rate, 8, false);
    const rateOff = Math.max(0, 73.37 - 6 - rateW);
    ops.push(`q 1 0 0 1 269.622 ${rowYPos} cm q .090196 .12549 .2 rg BT 1 0 0 1 0 3 Tm /F1 8 Tf 11 TL ${rateOff.toFixed(2)} 0 Td (${escapePdfText(item.rate)}) Tj T* -${rateOff.toFixed(2)} 0 Td ET Q Q`);

    // Tax (center/right aligned in col x=348.99 to 399.68, width=50.69)
    const taxW = getTextWidth(item.tax, 8, false);
    const taxOff = Math.max(0, (50.69 - taxW) / 2);
    ops.push(`q 1 0 0 1 348.9921 ${rowYPos} cm q .090196 .12549 .2 rg BT 1 0 0 1 0 3 Tm /F1 8 Tf 11 TL ${taxOff.toFixed(2)} 0 Td (${escapePdfText(item.tax)}) Tj T* -${taxOff.toFixed(2)} 0 Td ET Q Q`);

    // Amount (right-aligned in col x=405.685 to 487.559, width=81.87)
    const amtW = getTextWidth(item.amount, 8, false);
    const amtOff = Math.max(0, 81.87 - 6 - amtW);
    ops.push(`q 1 0 0 1 405.685 ${rowYPos} cm q .090196 .12549 .2 rg BT 1 0 0 1 0 3 Tm /F1 8 Tf 11 TL ${amtOff.toFixed(2)} 0 Td (${escapePdfText(item.amount)}) Tj T* -${amtOff.toFixed(2)} 0 Td ET Q Q`);
  }

  // Table Grid Borders
  ops.push('q 1 J 1 j .847059 .878431 .917647 RG .5 w');
  ops.push(`n 0 ${tableHeight} m 487.5591 ${tableHeight} l S`);
  ops.push('n 0 0 m 487.5591 0 l S');
  ops.push(`n 0 0 m 0 ${tableHeight} l S`);
  ops.push(`n 487.5591 0 m 487.5591 ${tableHeight} l S`);

  // Horizontal divider lines
  for (let idx = 0; idx <= rowCount; idx++) {
    const yLine = tableHeight - headerHeight - idx * rowHeight;
    ops.push(`n 0 ${yLine} m 487.5591 ${yLine} l S`);
  }

  // Vertical column lines
  ops.push(`n 221.1024 0 m 221.1024 ${tableHeight} l S`);
  ops.push(`n 263.622 0 m 263.622 ${tableHeight} l S`);
  ops.push(`n 342.9921 0 m 342.9921 ${tableHeight} l S`);
  ops.push(`n 399.685 0 m 399.685 ${tableHeight} l S`);
  ops.push('Q');

  ops.push('Q');
  ops.push('Q');

  // ── 5. Financial Totals Card (Right-aligned) ───────────────────────────
  const totalsTopY = tableBaseY - 14;
  const totalsHeight = 92;
  const totalsBaseY = totalsTopY - totalsHeight;

  ops.push('q');
  ops.push(`1 0 0 1 51.02362 ${totalsBaseY} cm`);
  ops.push('q 0 0 0 rg BT /F1 10 Tf 12 TL ET');
  ops.push('q 1 0 0 1 266.4567 3 cm q');

  // Background rects: upper subtotal (.960784 .968627 .984314) and lower total highlight (.933333 .956863 1)
  ops.push('.960784 .968627 .984314 rg');
  ops.push('n 0 92 226.7717 -46 re f*');
  ops.push('.933333 .956863 1 rg');
  ops.push('n 0 46 226.7717 -46 re f*');
  ops.push('0 0 0 rg BT /F1 10 Tf 12 TL ET');

  // Subtotal row
  const subtotalStr = `${currency} ${formatMoney(subtotal)}`;
  const subtotalW = getTextWidth(subtotalStr, 8, false);
  const subtotalOff = Math.max(0, 86 - subtotalW);
  ops.push('q 1 0 0 1 8 75 cm q .090196 .12549 .2 rg BT 1 0 0 1 0 3 Tm /F1 8 Tf 11 TL (Subtotal) Tj T* ET Q Q');
  ops.push(`q 1 0 0 1 132.7244 75 cm q .090196 .12549 .2 rg BT 1 0 0 1 0 3 Tm /F1 8 Tf 11 TL ${subtotalOff.toFixed(2)} 0 Td (${escapePdfText(subtotalStr)}) Tj T* -${subtotalOff.toFixed(2)} 0 Td ET Q Q`);

  // Tax row
  const taxStr = `${currency} ${formatMoney(tax)}`;
  const taxW = getTextWidth(taxStr, 8, false);
  const taxOff = Math.max(0, 86 - taxW);
  ops.push('q 1 0 0 1 8 52 cm q .090196 .12549 .2 rg BT 1 0 0 1 0 3 Tm /F1 8 Tf 11 TL (Tax) Tj T* ET Q Q');
  ops.push(`q 1 0 0 1 132.7244 52 cm q .090196 .12549 .2 rg BT 1 0 0 1 0 3 Tm /F1 8 Tf 11 TL ${taxOff.toFixed(2)} 0 Td (${escapePdfText(taxStr)}) Tj T* -${taxOff.toFixed(2)} 0 Td ET Q Q`);

  // TOTAL AMOUNT row (14pt Bold, Navy)
  const totalAmountStr = formatMoney(totalAmount);
  const currW = getTextWidth(currency, 14, true);
  const totalNumW = getTextWidth(totalAmountStr, 14, true);
  const totalRowOff = Math.max(0, 86 - (currW + totalNumW + 6));

  ops.push('q 1 0 0 1 8 16 cm q .090196 .12549 .2 rg BT 1 0 0 1 0 3 Tm /F2 9 Tf 12 TL (TOTAL AMOUNT) Tj T* ET Q Q');
  ops.push(`q 1 0 0 1 132.7244 16 cm q .078431 .168627 .290196 rg BT 1 0 0 1 0 3 Tm /F2 14 Tf 17 TL ${totalRowOff.toFixed(2)} 0 Td (${escapePdfText(currency)} ${escapePdfText(totalAmountStr)}) Tj T* -${totalRowOff.toFixed(2)} 0 Td ET Q Q`);

  // Borders & Divider
  ops.push('q 1 J 1 j .847059 .878431 .917647 RG .6 w');
  ops.push('n 0 92 m 226.7717 92 l S');
  ops.push('n 0 0 m 226.7717 0 l S');
  ops.push('n 0 0 m 0 92 l S');
  ops.push('n 226.7717 0 m 226.7717 92 l S');
  ops.push('.145098 .388235 .921569 RG 1 w');
  ops.push('n 0 46 m 226.7717 46 l S');
  ops.push('Q');

  ops.push('Q Q Q Q');

  // ── 6. Payment Instructions & Balance Due Box ─────────────────────────
  const payBoxBaseY = 221.2047;
  const payBoxHeight = 86;

  ops.push('q');
  ops.push(`1 0 0 1 51.02362 ${payBoxBaseY} cm`);
  ops.push('q .960784 .968627 .984314 rg');
  ops.push(`n 0 ${payBoxHeight} 493.2283 -${payBoxHeight} re f*`);
  ops.push('0 0 0 rg BT /F1 10 Tf 12 TL ET');

  // Title
  ops.push('q 1 0 0 1 8 68 cm q .078431 .168627 .290196 rg BT 1 0 0 1 0 2 Tm /F2 8 Tf 10 TL (PAYMENT INSTRUCTIONS) Tj T* ET Q Q');

  // Right banner: BALANCE DUE or AMOUNT DUE
  const dueLabel = balanceDue > 0 ? (paidAmount > 0 ? 'BALANCE DUE' : 'AMOUNT DUE') : 'PAID IN FULL';
  ops.push(`q 1 0 0 1 302.8031 69 cm q .392157 .454902 .545098 rg BT 1 0 0 1 0 2 Tm /F2 7 Tf 9 TL (${dueLabel}) Tj T* ET Q Q`);

  const dueValStr = `${currency} ${formatMoney(balanceDue > 0 ? balanceDue : 0)}`;
  const dueValW = getTextWidth(dueValStr, 14, true);
  const dueValOff = Math.max(0, 182 - dueValW);
  ops.push(`q 1 0 0 1 302.8031 35 cm q .078431 .168627 .290196 rg BT 1 0 0 1 0 3 Tm /F2 14 Tf 17 TL ${dueValOff.toFixed(2)} 0 Td (${escapePdfText(dueValStr)}) Tj T* -${dueValOff.toFixed(2)} 0 Td ET Q Q`);

  // Left Bank & Wire details
  ops.push('q 1 0 0 1 8 8 cm q');
  ops.push(`BT 1 0 0 1 0 36 Tm 11 TL /F1 8 Tf .090196 .12549 .2 rg (Bank: ${escapePdfText(ff.bank_name)}) Tj T* (Account name: ${escapePdfText(ff.account_name)}) Tj T* (Account details: ${escapePdfText(ff.account_details)}) Tj T* (Please quote invoice number ${escapePdfText(invoiceNumber)} when paying.) Tj T* ET`);
  ops.push('Q Q');

  // Borders
  ops.push('q 1 J 1 j .847059 .878431 .917647 RG .6 w');
  ops.push(`n 0 ${payBoxHeight} m 493.2283 ${payBoxHeight} l S`);
  ops.push('n 0 0 m 493.2283 0 l S');
  ops.push(`n 0 0 m 0 ${payBoxHeight} l S`);
  ops.push(`n 493.2283 0 m 493.2283 ${payBoxHeight} l S`);
  ops.push('Q');

  ops.push('Q Q');

  // ── 7. Signatures & Footer ────────────────────────────────────────────
  // Thank you note
  ops.push('q 1 0 0 1 57.02362 200.2047 cm q .090196 .12549 .2 rg BT 1 0 0 1 0 3 Tm /F1 8 Tf 11 TL (Thank you for your business. Contact our billing team if you have questions about this invoice.) Tj T* ET Q Q');

  // Signature line
  ops.push('q 1 0 0 1 57.02362 179.2047 cm q .090196 .12549 .2 rg BT 1 0 0 1 0 3 Tm /F1 8 Tf 11 TL (Prepared by: ____________________________     Authorized signatory: ____________________________) Tj T* ET Q Q');

  // Subtle statutory line
  ops.push('q 1 0 0 1 51.02362 152.2047 cm q 0 0 0 rg BT /F1 10 Tf 12 TL ET');
  ops.push('q 1 0 0 1 6 3 cm q .392157 .454902 .545098 rg BT 1 0 0 1 0 2 Tm /F1 7 Tf 9 TL (Freel Global Logistics Operating System \x7f All freight forwarding transactions subject to standard FIATA trading terms.) Tj T* ET Q Q');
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
 * @param {Object} inv Invoice data object
 * @returns {Blob}
 */
export function buildInvoicePdfBlob(inv) {
  const pdfString = buildInvoicePdf(inv);
  const bytes = new TextEncoder().encode(pdfString);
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
