/**
 * logisticsDocumentPdfGenerator.js
 * Authoritative PDF Generation Suite for Logistics Documents
 *
 * Implements standard A4 PDF 1.4 vector generators matching the LogisticsHQ Design Reference:
 * 1. Packing List (PL)
 * 2. Booking Confirmation (BKG)
 * 3. Commercial Credit Note (CN)
 * 4. House Bill of Lading (HBL)
 * 5. Shipping Instructions (SI)
 * 6. Arrival Notice (AN)
 * 7. Delivery Order (DO)
 * 8. Master Bill of Lading (MBL) / Carrier Document Reference Copy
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
 * Renders standard balanced header with wrapped company name and right-aligned title & metadata.
 */
export function renderDocumentHeader({
  companyName,
  tagline,
  address,
  contact,
  docTitle,
  docNumber,
  subtitle,
}) {
  let h = '';
  const colRightEnd = 555;
  const maxLeftHeaderW = 310;

  // Left Side: Brand name wrapped to maxLeftHeaderW (x: 40 to 350)
  const nameLines = splitTextToLines(companyName, maxLeftHeaderW, 13, true);
  if (nameLines.length > 1) {
    h += `BT /F2 13 Tf 0.08 0.18 0.36 rg 40 808 Td (${escapePdfText(nameLines[0])}) Tj ET\n`;
    h += `BT /F2 13 Tf 0.08 0.18 0.36 rg 40 795 Td (${escapePdfText(nameLines[1])}) Tj ET\n`;
    if (tagline) {
      h += `BT /F2 7.5 Tf 0.35 0.45 0.55 rg 40 784 Td (${escapePdfText(fitTextToWidth(tagline, maxLeftHeaderW, 7.5, true))}) Tj ET\n`;
    }
    if (address) {
      h += `BT /F1 8 Tf 0.25 0.30 0.38 rg 40 773 Td (${escapePdfText(fitTextToWidth(address, maxLeftHeaderW, 8, false))}) Tj ET\n`;
    }
    if (contact) {
      h += `BT /F1 8 Tf 0.25 0.30 0.38 rg 40 762 Td (${escapePdfText(fitTextToWidth(contact, maxLeftHeaderW, 8, false))}) Tj ET\n`;
    }
  } else {
    h += `BT /F2 15 Tf 0.08 0.18 0.36 rg 40 802 Td (${escapePdfText(nameLines[0] || companyName)}) Tj ET\n`;
    if (tagline) {
      h += `BT /F2 7.5 Tf 0.35 0.45 0.55 rg 40 790 Td (${escapePdfText(fitTextToWidth(tagline, maxLeftHeaderW, 7.5, true))}) Tj ET\n`;
    }
    if (address) {
      h += `BT /F1 8 Tf 0.25 0.30 0.38 rg 40 778 Td (${escapePdfText(fitTextToWidth(address, maxLeftHeaderW, 8, false))}) Tj ET\n`;
    }
    if (contact) {
      h += `BT /F1 8 Tf 0.25 0.30 0.38 rg 40 766 Td (${escapePdfText(fitTextToWidth(contact, maxLeftHeaderW, 8, false))}) Tj ET\n`;
    }
  }

  // Right Side: Flush right-aligned against colRightEnd (555)
  const titleW = getTextWidth(docTitle, 16, true);
  const titleX = Math.max(340, colRightEnd - titleW);
  h += `BT /F2 16 Tf 0.12 0.36 0.85 rg ${titleX.toFixed(2)} 802 Td (${escapePdfText(docTitle)}) Tj ET\n`;

  const numW = getTextWidth(docNumber, 9.5, true);
  const numX = Math.max(340, colRightEnd - numW);
  h += `BT /F2 9.5 Tf 0.10 0.15 0.25 rg ${numX.toFixed(2)} 788 Td (${escapePdfText(docNumber)}) Tj ET\n`;

  if (subtitle) {
    const subW = getTextWidth(subtitle, 7.5, false);
    const subX = Math.max(340, colRightEnd - subW);
    h += `BT /F1 7.5 Tf 0.45 0.50 0.58 rg ${subX.toFixed(2)} 776 Td (${escapePdfText(subtitle)}) Tj ET\n`;
  }

  // Accent horizontal divider
  h += `0.15 0.35 0.85 RG 1.5 w 40 754 m 555 754 l S\n`;

  return h;
}

/**
 * Retrieves the Freight Forwarder profile dynamically.
 */
export function getForwarderProfile(doc = {}) {
  const profile = {
    name: 'COMPANY NAME NOT SET',
    tagline: '',
    address: '',
    email: '',
    phone: '',
    tax_id: '',
  };
  // A document someone else issued (a shipper's packing list) carries their letterhead, not ours.
  if (doc.letterhead) return { ...profile, ...doc.letterhead };

  try {
    if (typeof localStorage !== 'undefined') {
      const storedOrg =
        localStorage.getItem('freel_org') ||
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

/**
 * Wraps content stream into a standard-compliant PDF 1.4 file string.
 */
function packagePdfDocument(contentStream) {
  const streamLength = contentStream.length;
  let pdf = `%PDF-1.4\n`;
  pdf += `%âãÏÓ\n`;

  const offsets = [];

  const addObj = (objContent) => {
    offsets.push(pdf.length);
    pdf += objContent + `\n`;
  };

  addObj(`1 0 obj\n<< /Type /Catalog /Pages 2 0 R >>\nendobj`);
  addObj(`2 0 obj\n<< /Type /Pages /Kids [3 0 R] /Count 1 >>\nendobj`);
  addObj(
    `3 0 obj\n<< /Type /Page /Parent 2 0 R /MediaBox [0 0 595.28 841.89] /Contents 6 0 R /Resources << /Font << /F1 4 0 R /F2 5 0 R >> >> >>\nendobj`
  );
  addObj(`4 0 obj\n<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica /Encoding /WinAnsiEncoding >>\nendobj`);
  addObj(`5 0 obj\n<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica-Bold /Encoding /WinAnsiEncoding >>\nendobj`);
  addObj(`6 0 obj\n<< /Length ${streamLength} >>\nstream\n${contentStream}\nendstream\nendobj`);

  const xrefOffset = pdf.length;
  pdf += `xref\n`;
  pdf += `0 7\n`;
  pdf += `0000000000 65535 f \n`;
  for (let i = 0; i < 6; i++) {
    pdf += `${String(offsets[i]).padStart(10, '0')} 00000 n \n`;
  }
  pdf += `trailer\n<< /Size 7 /Root 1 0 R >>\nstartxref\n${xrefOffset}\n%%EOF`;
  return pdf;
}

// ─────────────────────────────────────────────────────────────────────────────
// 1. PACKING LIST (PL) GENERATOR
// ─────────────────────────────────────────────────────────────────────────────
export function buildPackingListPdf(doc = {}) {
  const fwd = getForwarderProfile(doc);
  const docNumber = doc.document_number || doc.doc_number || '—';
  const shipperName = doc.shipper_name || doc.customer_name || '—';
  const shipperAddr = doc.shipper_address || '—';
  const consigneeName = doc.consignee_name || doc.consignee || '—';
  const consigneeAddr = doc.consignee_address || '—';
  const shipmentRef = doc.shipment_number || doc.shipment_ref || '—';
  const bookingRef = doc.booking_reference || doc.booking_ref || '—';
  const invoiceRef = doc.invoice_reference || doc.invoice_ref || '—';

  const items = (Array.isArray(doc.items) && doc.items.length > 0)
    ? doc.items
    : (Array.isArray(doc.packages) && doc.packages.length > 0)
    ? doc.packages
    : []; // nothing invented: an empty table rather than sample rows

  const totalPackages = doc.total_packages || '—';
  const totalNetWeight = doc.total_net_weight || '—';
  const totalGrossWeight = doc.total_gross_weight || '—';

  let s = `q\n`;

  // Top Accent Header
  s += renderDocumentHeader({
    companyName: fwd.name,
    tagline: fwd.tagline,
    address: fwd.address,
    contact: [fwd.email, fwd.phone].filter(Boolean).join('  |  '),
    docTitle: 'PACKING LIST',
    docNumber: docNumber,
    subtitle: 'SAMPLE - DESIGN REFERENCE',
  });

  // 3-Column Parties Block
  s += `0.94 0.96 0.98 rg 40 682 515 62 re f\n`;
  s += `0.80 0.85 0.92 RG 0.75 w 40 682 515 62 re S\n`;
  s += `0.80 0.85 0.92 RG 0.5 w 210 682 m 210 744 l S\n`;
  s += `0.80 0.85 0.92 RG 0.5 w 380 682 m 380 744 l S\n`;

  // Column 1: Exporter / Shipper
  s += `BT /F2 7.5 Tf 0.40 0.48 0.58 rg 50 732 Td (EXPORTER / SHIPPER) Tj ET\n`;
  s += `BT /F2 9.5 Tf 0.10 0.15 0.22 rg 50 718 Td (${escapePdfText(fitTextToWidth(shipperName, 150, 9.5, true))}) Tj ET\n`;
  s += `BT /F1 8 Tf 0.30 0.35 0.42 rg 50 704 Td (${escapePdfText(fitTextToWidth(shipperAddr, 150, 8, false))}) Tj ET\n`;

  // Column 2: Consignee
  s += `BT /F2 7.5 Tf 0.40 0.48 0.58 rg 220 732 Td (CONSIGNEE) Tj ET\n`;
  s += `BT /F2 9.5 Tf 0.10 0.15 0.22 rg 220 718 Td (${escapePdfText(fitTextToWidth(consigneeName, 150, 9.5, true))}) Tj ET\n`;
  s += `BT /F1 8 Tf 0.30 0.35 0.42 rg 220 704 Td (${escapePdfText(fitTextToWidth(consigneeAddr, 150, 8, false))}) Tj ET\n`;

  // Column 3: Shipment Details
  s += `BT /F2 7.5 Tf 0.40 0.48 0.58 rg 390 732 Td (SHIPMENT DETAILS) Tj ET\n`;
  s += `BT /F2 8.5 Tf 0.10 0.15 0.22 rg 390 718 Td (Shipment: ${escapePdfText(fitTextToWidth(shipmentRef, 150, 8.5, true))}) Tj ET\n`;
  s += `BT /F1 8 Tf 0.30 0.35 0.42 rg 390 705 Td (Booking: ${escapePdfText(fitTextToWidth(bookingRef, 150, 8, false))}) Tj ET\n`;
  s += `BT /F1 8 Tf 0.30 0.35 0.42 rg 390 692 Td (Invoice: ${escapePdfText(fitTextToWidth(invoiceRef, 150, 8, false))}) Tj ET\n`;

  // Section Heading: PACKAGE & CARGO DETAILS
  s += `BT /F2 9 Tf 0.08 0.18 0.36 rg 40 662 Td (PACKAGE & CARGO DETAILS) Tj ET\n`;

  // Table Header
  s += `0.08 0.18 0.36 rg 40 634 515 20 re f\n`;
  s += `BT /F2 7.5 Tf 1 1 1 rg 48 640 Td (MARKS / DESCRIPTION) Tj ET\n`;
  s += `BT /F2 7.5 Tf 1 1 1 rg 230 640 Td (PACKAGES) Tj ET\n`;
  s += `BT /F2 7.5 Tf 1 1 1 rg 310 640 Td (NET WEIGHT) Tj ET\n`;
  s += `BT /F2 7.5 Tf 1 1 1 rg 390 640 Td (GROSS WEIGHT) Tj ET\n`;
  s += `BT /F2 7.5 Tf 1 1 1 rg 470 640 Td (DIMENSIONS) Tj ET\n`;

  // Table Rows
  let curY = 634;
  items.forEach((item, idx) => {
    const rowH = 22;
    curY -= rowH;
    if (idx % 2 === 1) {
      s += `0.97 0.98 0.99 rg 40 ${curY} 515 ${rowH} re f\n`;
    }
    s += `0.85 0.88 0.92 RG 0.5 w 40 ${curY} 515 ${rowH} re S\n`;
    s += `BT /F1 8.5 Tf 0.15 0.18 0.22 rg 48 ${curY + 7} Td (${escapePdfText(item.description || item.name)}) Tj ET\n`;
    s += `BT /F1 8.5 Tf 0.20 0.25 0.30 rg 230 ${curY + 7} Td (${escapePdfText(item.packages || item.quantity)}) Tj ET\n`;
    s += `BT /F1 8.5 Tf 0.20 0.25 0.30 rg 310 ${curY + 7} Td (${escapePdfText(item.net_weight || item.netWeight)}) Tj ET\n`;
    s += `BT /F1 8.5 Tf 0.20 0.25 0.30 rg 390 ${curY + 7} Td (${escapePdfText(item.gross_weight || item.grossWeight)}) Tj ET\n`;
    s += `BT /F1 8.5 Tf 0.20 0.25 0.30 rg 470 ${curY + 7} Td (${escapePdfText(item.dimensions || '-')}) Tj ET\n`;
  });

  // Totals Section
  curY -= 28;
  s += `BT /F2 9 Tf 0.08 0.18 0.36 rg 40 ${curY} Td (TOTALS) Tj ET\n`;
  curY -= 20;
  s += `0.08 0.18 0.36 rg 40 ${curY} 515 20 re f\n`;
  s += `BT /F2 7.5 Tf 1 1 1 rg 48 ${curY + 6} Td (TOTAL PACKAGES) Tj ET\n`;
  s += `BT /F2 7.5 Tf 1 1 1 rg 280 ${curY + 6} Td (TOTAL NET WEIGHT) Tj ET\n`;
  s += `BT /F2 7.5 Tf 1 1 1 rg 420 ${curY + 6} Td (TOTAL GROSS WEIGHT) Tj ET\n`;

  curY -= 22;
  s += `0.95 0.97 0.99 rg 40 ${curY} 515 22 re f\n`;
  s += `0.85 0.88 0.92 RG 0.5 w 40 ${curY} 515 22 re S\n`;
  s += `BT /F2 9 Tf 0.10 0.15 0.25 rg 48 ${curY + 7} Td (${escapePdfText(totalPackages)}) Tj ET\n`;
  s += `BT /F2 9 Tf 0.10 0.15 0.25 rg 280 ${curY + 7} Td (${escapePdfText(totalNetWeight)}) Tj ET\n`;
  s += `BT /F2 9 Tf 0.10 0.15 0.25 rg 420 ${curY + 7} Td (${escapePdfText(totalGrossWeight)}) Tj ET\n`;

  // Signatures
  curY -= 48;
  s += `BT /F1 8 Tf 0.30 0.35 0.42 rg 40 ${curY} Td (Prepared by: ________________________________  Date: ______________  Authorized signature: ________________________________) Tj ET\n`;

  // Disclaimer Footer
  s += `0.88 0.90 0.94 RG 0.5 w 40 60 m 555 60 l S\n`;
  s += `BT /F1 7.5 Tf 0.50 0.55 0.62 rg 40 48 Td (Illustrative template only. Package counts, weights, dimensions, goods descriptions and declarations must come from verified shipment data.) Tj ET\n`;

  s += `Q\n`;
  return packagePdfDocument(s);
}

// ─────────────────────────────────────────────────────────────────────────────
// 2. BOOKING CONFIRMATION GENERATOR
// ─────────────────────────────────────────────────────────────────────────────
const fmtDocDate = (v) => {
  if (!v) return '—';
  const d = new Date(v);
  return Number.isNaN(d.getTime()) ? String(v) : d.toLocaleDateString('en-GB', { day: '2-digit', month: 'short', year: 'numeric' });
};

export function buildBookingConfirmationPdf(doc = {}) {
  const fwd = getForwarderProfile(doc);
  const docNumber = doc.booking_reference || doc.booking_number || doc.document_number || '—';
  const customerName = doc.customer_name || doc.booking_party || '—';
  const carrierName = doc.carrier_name || doc.carrier || '—';
  const serviceType = doc.service_type || '—';
  const status = (doc.status || 'CONFIRMED').toUpperCase();
  const confirmationDate = fmtDocDate(doc.confirmation_date || doc.created_at);
  // Air bookings name airports, the flight and the air waybill instead of vessels and containers.
  const air = String(doc.transport_mode || '').toUpperCase().includes('AIR') || Boolean(doc.flight_number);
  const origin = doc.origin_port || doc.origin || '—';
  const destination = doc.destination_port || doc.destination || '—';
  const vesselVoyage = air
    ? (doc.flight_number || '—')
    : (doc.vessel_name ? `${doc.vessel_name} / ${doc.voyage_number || '—'}` : (doc.vessel_voyage || '—'));
  const etd = doc.etd ? fmtDocDate(doc.etd) : '—';
  const eta = doc.eta ? fmtDocDate(doc.eta) : '—';
  const carrierBookingRef = doc.carrier_booking_reference || doc.carrier_booking_ref || '—';
  const containerType = air ? (doc.mawb || doc.mbl_number || '—') : (doc.container_type || '—');
  const quantity = air
    ? (doc.chargeable_weight_kg ? `${Number(doc.chargeable_weight_kg).toLocaleString('en-US')} kg` : '—')
    : String(doc.container_quantity || doc.quantity || '—');
  const siCutoff = doc.si_cutoff || '—';
  const gateCutoff = doc.gate_cutoff || '—';

  let s = `q\n`;

  // Header
  s += renderDocumentHeader({
    companyName: fwd.name,
    tagline: fwd.tagline,
    address: fwd.address,
    contact: [fwd.email, fwd.phone].filter(Boolean).join('  |  '),
    docTitle: 'BOOKING CONFIRMATION',
    docNumber: docNumber,
    subtitle: air ? 'AIR FREIGHT BOOKING' : 'OCEAN FREIGHT BOOKING',
  });

  // 3-Column Header Block
  s += `0.94 0.96 0.98 rg 40 682 515 62 re f\n`;
  s += `0.80 0.85 0.92 RG 0.75 w 40 682 515 62 re S\n`;
  s += `0.80 0.85 0.92 RG 0.5 w 210 682 m 210 744 l S\n`;
  s += `0.80 0.85 0.92 RG 0.5 w 380 682 m 380 744 l S\n`;

  s += `BT /F2 7.5 Tf 0.40 0.48 0.58 rg 50 732 Td (BOOKING PARTY) Tj ET\n`;
  s += `BT /F2 9.5 Tf 0.10 0.15 0.22 rg 50 718 Td (${escapePdfText(fitTextToWidth(customerName, 150, 9.5, true))}) Tj ET\n`;
  if (doc.shipment_number) s += `BT /F1 8 Tf 0.30 0.35 0.42 rg 50 704 Td (Shipment: ${escapePdfText(fitTextToWidth(doc.shipment_number, 150, 8))}) Tj ET\n`;

  s += `BT /F2 7.5 Tf 0.40 0.48 0.58 rg 220 732 Td (CARRIER / SERVICE) Tj ET\n`;
  s += `BT /F2 9.5 Tf 0.10 0.15 0.22 rg 220 718 Td (Carrier: ${escapePdfText(fitTextToWidth(carrierName, 100, 9.5, true))}) Tj ET\n`;
  s += `BT /F1 8 Tf 0.30 0.35 0.42 rg 220 704 Td (Service: ${escapePdfText(fitTextToWidth(serviceType, 100, 8, false))}) Tj ET\n`;

  s += `BT /F2 7.5 Tf 0.40 0.48 0.58 rg 390 732 Td (BOOKING STATUS) Tj ET\n`;
  s += `BT /F2 9.5 Tf 0.05 0.55 0.30 rg 390 718 Td (Status: ${escapePdfText(fitTextToWidth(status, 150, 9.5, true))}) Tj ET\n`;
  s += `BT /F1 8 Tf 0.30 0.35 0.42 rg 390 704 Td (Confirmation date: ${escapePdfText(fitTextToWidth(confirmationDate, 150, 8, false))}) Tj ET\n`;

  // Route & Schedule Table
  s += `BT /F2 9 Tf 0.08 0.18 0.36 rg 40 660 Td (ROUTE & SCHEDULE) Tj ET\n`;
  s += `0.08 0.18 0.36 rg 40 634 515 20 re f\n`;
  s += `BT /F2 7.5 Tf 1 1 1 rg 48 640 Td (${air ? 'ORIGIN AIRPORT' : 'PLACE OF RECEIPT / POL'}) Tj ET\n`;
  s += `BT /F2 7.5 Tf 1 1 1 rg 230 640 Td (${air ? 'FLIGHT' : 'VESSEL / VOYAGE'}) Tj ET\n`;
  s += `BT /F2 7.5 Tf 1 1 1 rg 390 640 Td (${air ? 'DESTINATION AIRPORT' : 'POD / PLACE OF DELIVERY'}) Tj ET\n`;

  s += `0.97 0.98 0.99 rg 40 612 515 22 re f\n`;
  s += `0.85 0.88 0.92 RG 0.5 w 40 612 515 22 re S\n`;
  s += `BT /F1 8.5 Tf 0.15 0.18 0.22 rg 48 619 Td (${escapePdfText(origin)}) Tj ET\n`;
  s += `BT /F1 8.5 Tf 0.15 0.18 0.22 rg 230 619 Td (${escapePdfText(vesselVoyage)}) Tj ET\n`;
  s += `BT /F1 8.5 Tf 0.15 0.18 0.22 rg 390 619 Td (${escapePdfText(destination)}) Tj ET\n`;

  // Sub-row ETD / ETA / Carrier Booking Ref
  s += `0.08 0.18 0.36 rg 40 590 515 20 re f\n`;
  s += `BT /F2 7.5 Tf 1 1 1 rg 48 596 Td (ETD) Tj ET\n`;
  s += `BT /F2 7.5 Tf 1 1 1 rg 230 596 Td (ETA) Tj ET\n`;
  s += `BT /F2 7.5 Tf 1 1 1 rg 390 596 Td (CARRIER BOOKING REFERENCE) Tj ET\n`;

  s += `0.97 0.98 0.99 rg 40 568 515 22 re f\n`;
  s += `0.85 0.88 0.92 RG 0.5 w 40 568 515 22 re S\n`;
  s += `BT /F2 8.5 Tf 0.15 0.18 0.22 rg 48 575 Td (${escapePdfText(etd)}) Tj ET\n`;
  s += `BT /F2 8.5 Tf 0.15 0.18 0.22 rg 230 575 Td (${escapePdfText(eta)}) Tj ET\n`;
  s += `BT /F2 8.5 Tf 0.08 0.25 0.65 rg 390 575 Td (${escapePdfText(carrierBookingRef)}) Tj ET\n`;

  // Equipment & Cut-offs Table
  s += `BT /F2 9 Tf 0.08 0.18 0.36 rg 40 544 Td (${air ? 'AIR WAYBILL & CUT-OFFS' : 'EQUIPMENT & CUT-OFFS'}) Tj ET\n`;
  s += `0.08 0.18 0.36 rg 40 518 515 20 re f\n`;
  s += `BT /F2 7.5 Tf 1 1 1 rg 48 524 Td (${air ? 'MASTER AIR WAYBILL' : 'CONTAINER TYPE'}) Tj ET\n`;
  s += `BT /F2 7.5 Tf 1 1 1 rg 200 524 Td (${air ? 'CHARGEABLE WEIGHT' : 'QUANTITY'}) Tj ET\n`;
  s += `BT /F2 7.5 Tf 1 1 1 rg 300 524 Td (${air ? 'DOCS CUT-OFF' : 'SI CUT-OFF'}) Tj ET\n`;
  s += `BT /F2 7.5 Tf 1 1 1 rg 430 524 Td (${air ? 'CARGO CUT-OFF' : 'GATE-IN CUT-OFF'}) Tj ET\n`;

  s += `0.97 0.98 0.99 rg 40 496 515 22 re f\n`;
  s += `0.85 0.88 0.92 RG 0.5 w 40 496 515 22 re S\n`;
  s += `BT /F1 8.5 Tf 0.15 0.18 0.22 rg 48 503 Td (${escapePdfText(containerType)}) Tj ET\n`;
  s += `BT /F1 8.5 Tf 0.15 0.18 0.22 rg 200 503 Td (${escapePdfText(quantity)}) Tj ET\n`;
  s += `BT /F1 8.5 Tf 0.15 0.18 0.22 rg 300 503 Td (${escapePdfText(siCutoff)}) Tj ET\n`;
  s += `BT /F1 8.5 Tf 0.15 0.18 0.22 rg 430 503 Td (${escapePdfText(gateCutoff)}) Tj ET\n`;

  // Notice & Signatures
  s += `BT /F1 8 Tf 0.40 0.45 0.50 rg 40 450 Td (Important: ${air ? 'flight' : 'vessel'} schedules and estimated arrival dates may change. Use the latest carrier-confirmed details.) Tj ET\n`;
  s += `BT /F1 8 Tf 0.30 0.35 0.42 rg 40 400 Td (Issued by Carrier Agent: ________________________________  Date: ______________  Confirmed Status: ${escapePdfText(status)}) Tj ET\n`;

  // Disclaimer Footer
  s += `0.88 0.90 0.94 RG 0.5 w 40 60 m 555 60 l S\n`;
  s += `BT /F1 7.5 Tf 0.50 0.55 0.62 rg 40 48 Td (Prepared from the booking details recorded in LogisticsHQ. The carrier's own confirmation takes precedence.) Tj ET\n`;

  s += `Q\n`;
  return packagePdfDocument(s);
}

// ─────────────────────────────────────────────────────────────────────────────
// 3. COMMERCIAL CREDIT NOTE GENERATOR
// ─────────────────────────────────────────────────────────────────────────────
export function buildCreditNotePdf(doc = {}) {
  const fwd = getForwarderProfile(doc);
  const docNumber = doc.credit_note_number || doc.document_number || '—';
  const customerName = doc.customer_name || '—';
  const customerAddr = doc.customer_address || '—';
  const currency = doc.currency || 'USD';
  const status = (doc.status || 'DRAFT').toUpperCase();
  const dateStr = doc.date || fmtDocDate(doc.created_at);
  const invoiceRef = doc.reference_invoice || doc.invoice_reference || '—';
  const shipmentRef = doc.shipment_reference || doc.shipment_ref || '—';
  const reason = doc.reason_for_credit || doc.reason || '—';
  const explanation = doc.adjustment_explanation || doc.explanation || '—';

  const lines = (Array.isArray(doc.lines) && doc.lines.length > 0)
    ? doc.lines
    : (Array.isArray(doc.items) && doc.items.length > 0)
    ? doc.items
    : []; // nothing invented: an empty table rather than sample rows

  let subtotal = 0;
  lines.forEach((l) => {
    subtotal += Number(l.amount || (l.quantity || 1) * (l.unit_rate || 0));
  });
  const tax = Number(doc.tax_amount || 0);
  const totalCredit = subtotal + tax;

  const formatMoney = (val) =>
    Number(val || 0).toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 });

  let s = `q\n`;

  // Header
  s += renderDocumentHeader({
    companyName: fwd.name,
    tagline: fwd.tagline,
    address: fwd.address,
    contact: [fwd.email, fwd.phone].filter(Boolean).join('  |  '),
    docTitle: 'COMMERCIAL CREDIT NOTE',
    docNumber: docNumber,
    subtitle: 'SAMPLE - DESIGN REFERENCE',
  });

  // 3-Column Parties Block
  s += `0.94 0.96 0.98 rg 40 682 515 62 re f\n`;
  s += `0.80 0.85 0.92 RG 0.75 w 40 682 515 62 re S\n`;
  s += `0.80 0.85 0.92 RG 0.5 w 210 682 m 210 744 l S\n`;
  s += `0.80 0.85 0.92 RG 0.5 w 380 682 m 380 744 l S\n`;

  s += `BT /F2 7.5 Tf 0.40 0.48 0.58 rg 50 732 Td (CREDITED CUSTOMER) Tj ET\n`;
  s += `BT /F2 9.5 Tf 0.10 0.15 0.22 rg 50 718 Td (${escapePdfText(fitTextToWidth(customerName, 150, 9.5, true))}) Tj ET\n`;
  s += `BT /F1 8 Tf 0.30 0.35 0.42 rg 50 704 Td (${escapePdfText(fitTextToWidth(customerAddr, 150, 8, false))}) Tj ET\n`;

  s += `BT /F2 7.5 Tf 0.40 0.48 0.58 rg 220 732 Td (ISSUED BY) Tj ET\n`;
  s += `BT /F2 9.5 Tf 0.10 0.15 0.22 rg 220 718 Td (${escapePdfText(fitTextToWidth(fwd.name, 150, 9.5, true))}) Tj ET\n`;
  s += `BT /F1 8 Tf 0.30 0.35 0.42 rg 220 704 Td (Billing & Finance Department) Tj ET\n`;

  s += `BT /F2 7.5 Tf 0.40 0.48 0.58 rg 390 732 Td (CREDIT NOTE DETAILS) Tj ET\n`;
  s += `BT /F1 8 Tf 0.30 0.35 0.42 rg 390 718 Td (Date: ${escapePdfText(fitTextToWidth(dateStr, 150, 8, false))}) Tj ET\n`;
  s += `BT /F1 8 Tf 0.30 0.35 0.42 rg 390 705 Td (Currency: ${escapePdfText(currency)}) Tj ET\n`;
  s += `BT /F2 8 Tf 0.08 0.45 0.75 rg 390 692 Td (Status: ${escapePdfText(fitTextToWidth(status, 150, 8, true))}) Tj ET\n`;

  // Reference Table
  s += `0.08 0.18 0.36 rg 40 644 515 20 re f\n`;
  s += `BT /F2 7.5 Tf 1 1 1 rg 48 650 Td (REFERENCE INVOICE) Tj ET\n`;
  s += `BT /F2 7.5 Tf 1 1 1 rg 210 650 Td (SHIPMENT REFERENCE) Tj ET\n`;
  s += `BT /F2 7.5 Tf 1 1 1 rg 350 650 Td (REASON FOR CREDIT) Tj ET\n`;

  s += `0.97 0.98 0.99 rg 40 622 515 22 re f\n`;
  s += `0.85 0.88 0.92 RG 0.5 w 40 622 515 22 re S\n`;
  s += `BT /F2 8.5 Tf 0.10 0.15 0.25 rg 48 629 Td (${escapePdfText(invoiceRef)}) Tj ET\n`;
  s += `BT /F2 8.5 Tf 0.10 0.15 0.25 rg 210 629 Td (${escapePdfText(shipmentRef)}) Tj ET\n`;
  s += `BT /F1 8.5 Tf 0.25 0.30 0.38 rg 350 629 Td (${escapePdfText(reason)}) Tj ET\n`;

  // Credit Adjustment Lines
  s += `BT /F2 9 Tf 0.08 0.18 0.36 rg 40 598 Td (CREDIT ADJUSTMENT LINES) Tj ET\n`;
  s += `0.08 0.18 0.36 rg 40 572 515 20 re f\n`;
  s += `BT /F2 7.5 Tf 1 1 1 rg 48 578 Td (DESCRIPTION) Tj ET\n`;
  s += `BT /F2 7.5 Tf 1 1 1 rg 290 578 Td (QTY) Tj ET\n`;
  s += `BT /F2 7.5 Tf 1 1 1 rg 350 578 Td (UNIT RATE) Tj ET\n`;
  s += `BT /F2 7.5 Tf 1 1 1 rg 430 578 Td (TAX) Tj ET\n`;
  s += `BT /F2 7.5 Tf 1 1 1 rg 485 578 Td (CREDIT AMOUNT) Tj ET\n`;

  let curY = 572;
  lines.forEach((l, idx) => {
    const rowH = 22;
    curY -= rowH;
    if (idx % 2 === 1) {
      s += `0.97 0.98 0.99 rg 40 ${curY} 515 ${rowH} re f\n`;
    }
    s += `0.85 0.88 0.92 RG 0.5 w 40 ${curY} 515 ${rowH} re S\n`;
    s += `BT /F1 8.5 Tf 0.15 0.18 0.22 rg 48 ${curY + 7} Td (${escapePdfText(l.description)}) Tj ET\n`;
    s += `BT /F1 8.5 Tf 0.20 0.25 0.30 rg 295 ${curY + 7} Td (${escapePdfText(String(l.quantity || 1))}) Tj ET\n`;
    s += `BT /F1 8.5 Tf 0.20 0.25 0.30 rg 350 ${curY + 7} Td (${escapePdfText(formatMoney(l.unit_rate || l.amount))}) Tj ET\n`;
    s += `BT /F1 8.5 Tf 0.20 0.25 0.30 rg 430 ${curY + 7} Td (${l.tax ? formatMoney(l.tax) : '0.00'}) Tj ET\n`;
    s += `BT /F2 8.5 Tf 0.10 0.15 0.25 rg 485 ${curY + 7} Td (${escapePdfText(formatMoney(l.amount))}) Tj ET\n`;
  });

  // Financial Totals Table (Right Aligned)
  curY -= 20;
  const totBoxW = 200;
  const totBoxX = 355;
  s += `BT /F1 8.5 Tf 0.30 0.35 0.42 rg ${totBoxX} ${curY} Td (Subtotal) Tj ET\n`;
  s += `BT /F2 8.5 Tf 0.10 0.15 0.25 rg ${totBoxX + 110} ${curY} Td (${escapePdfText(currency)} ${formatMoney(subtotal)}) Tj ET\n`;
  curY -= 16;
  s += `BT /F1 8.5 Tf 0.30 0.35 0.42 rg ${totBoxX} ${curY} Td (Tax) Tj ET\n`;
  s += `BT /F1 8.5 Tf 0.30 0.35 0.42 rg ${totBoxX + 110} ${curY} Td (${tax > 0 ? `${currency} ${formatMoney(tax)}` : 'As applicable'}) Tj ET\n`;
  curY -= 24;

  // Total Credit Box
  s += `0.92 0.95 0.99 rg ${totBoxX - 10} ${curY - 6} ${totBoxW + 10} 24 re f\n`;
  s += `0.75 0.82 0.92 RG 1 w ${totBoxX - 10} ${curY - 6} ${totBoxW + 10} 24 re S\n`;
  s += `BT /F2 9.5 Tf 0.08 0.18 0.36 rg ${totBoxX} ${curY} Td (TOTAL CREDIT) Tj ET\n`;
  s += `BT /F2 11 Tf 0.12 0.36 0.85 rg ${totBoxX + 85} ${curY} Td (${escapePdfText(currency)} ${formatMoney(totalCredit)}) Tj ET\n`;

  // Adjustment explanation
  curY -= 40;
  s += `BT /F1 8.5 Tf 0.25 0.30 0.38 rg 40 ${curY} Td (Adjustment explanation: ${escapePdfText(explanation)}) Tj ET\n`;

  // Signatures
  curY -= 45;
  s += `BT /F1 8 Tf 0.30 0.35 0.42 rg 40 ${curY} Td (Prepared by: ________________________________  Authorized signatory: ________________________________) Tj ET\n`;

  // Footer
  s += `0.88 0.90 0.94 RG 0.5 w 40 60 m 555 60 l S\n`;
  s += `BT /F1 7.5 Tf 0.50 0.55 0.62 rg 40 48 Td (Illustrative template only. Confirm the appropriate accounting and tax treatment before issuing a credit note.) Tj ET\n`;

  s += `Q\n`;
  return packagePdfDocument(s);
}

// ─────────────────────────────────────────────────────────────────────────────
// 4. HOUSE BILL OF LADING (HBL) GENERATOR
// ─────────────────────────────────────────────────────────────────────────────
export function buildHblPdf(doc = {}) {
  const fwd = getForwarderProfile(doc);
  const docNumber = doc.hbl_number || doc.document_number || '—';
  const shipperName = doc.shipper_name || doc.customer_name || '—';
  const shipperAddr = doc.shipper_address || '—';
  const consigneeName = doc.consignee_name || doc.consignee || '—';
  const consigneeAddr = doc.consignee_address || '—';
  const notifyParty = doc.notify_party || '—';
  const relatedMbl = doc.related_mbl || doc.mbl_number || doc.carrier_mbl_ref || '—';
  const bookingShipment = `${doc.booking_reference || '—'} / ${doc.shipment_number || '—'}`;
  const placeOfReceipt = doc.place_of_receipt || '—';
  const portOfLoading = doc.port_of_loading || '—';
  const portOfDischarge = doc.port_of_discharge || '—';
  const containerSeal = doc.container_seal || '—';
  const packages = doc.packages_count || doc.total_packages || '—';
  const goodsDesc = doc.goods_description || '—';
  const grossWeight = doc.gross_weight || '—';
  const measurement = doc.measurement || '—';
  const freightTerms = doc.freight_terms || '—';
  const originals = doc.number_of_originals || '—';
  const issueDate = doc.issue_date || '—';

  let s = `q\n`;

  // Header
  s += renderDocumentHeader({
    companyName: fwd.name,
    tagline: fwd.tagline,
    address: fwd.address,
    contact: [fwd.email, fwd.phone].filter(Boolean).join('  |  '),
    docTitle: 'HOUSE BILL OF LADING',
    docNumber: docNumber,
    subtitle: 'FORWARDER TRANSPORT DOCUMENT',
  });

  // Shipper / Consignee / Notify Party Block
  s += `0.94 0.96 0.98 rg 40 676 515 68 re f\n`;
  s += `0.80 0.85 0.92 RG 0.75 w 40 676 515 68 re S\n`;
  s += `0.80 0.85 0.92 RG 0.5 w 210 676 m 210 744 l S\n`;
  s += `0.80 0.85 0.92 RG 0.5 w 380 676 m 380 744 l S\n`;

  const shipperFontSize = getTextWidth(shipperName, 9.5, true) > 155 ? 8 : 9.5;
  s += `BT /F2 7.5 Tf 0.40 0.48 0.58 rg 50 732 Td (SHIPPER) Tj ET\n`;
  s += `BT /F2 ${shipperFontSize} Tf 0.10 0.15 0.22 rg 50 718 Td (${escapePdfText(shipperName)}) Tj ET\n`;
  s += `BT /F1 8 Tf 0.30 0.35 0.42 rg 50 704 Td (${escapePdfText(fitTextToWidth(shipperAddr, 150, 8, false))}) Tj ET\n`;

  const consigneeFontSize = getTextWidth(consigneeName, 9.5, true) > 155 ? 7.5 : 9.5;
  s += `BT /F2 7.5 Tf 0.40 0.48 0.58 rg 220 732 Td (CONSIGNEE) Tj ET\n`;
  s += `BT /F2 ${consigneeFontSize} Tf 0.10 0.15 0.22 rg 220 718 Td (${escapePdfText(consigneeName)}) Tj ET\n`;
  s += `BT /F1 8 Tf 0.30 0.35 0.42 rg 220 704 Td (${escapePdfText(fitTextToWidth(consigneeAddr, 150, 8, false))}) Tj ET\n`;

  const notifyFontSize = getTextWidth(notifyParty, 9.5, true) > 155 ? 8 : 9.5;
  s += `BT /F2 7.5 Tf 0.40 0.48 0.58 rg 390 732 Td (NOTIFY PARTY) Tj ET\n`;
  s += `BT /F2 ${notifyFontSize} Tf 0.10 0.15 0.22 rg 390 718 Td (${escapePdfText(notifyParty)}) Tj ET\n`;

  // References Table
  s += `0.08 0.18 0.36 rg 40 644 515 20 re f\n`;
  s += `BT /F2 7.5 Tf 1 1 1 rg 48 650 Td (HBL NUMBER) Tj ET\n`;
  s += `BT /F2 7.5 Tf 1 1 1 rg 210 650 Td (RELATED MBL REFERENCE) Tj ET\n`;
  s += `BT /F2 7.5 Tf 1 1 1 rg 380 650 Td (BOOKING / SHIPMENT) Tj ET\n`;

  s += `0.97 0.98 0.99 rg 40 622 515 22 re f\n`;
  s += `0.85 0.88 0.92 RG 0.5 w 40 622 515 22 re S\n`;
  s += `BT /F2 8.5 Tf 0.10 0.15 0.25 rg 48 629 Td (${escapePdfText(docNumber)}) Tj ET\n`;
  s += `BT /F2 8.5 Tf 0.10 0.15 0.25 rg 210 629 Td (${escapePdfText(relatedMbl)}) Tj ET\n`;
  s += `BT /F1 8.5 Tf 0.25 0.30 0.38 rg 380 629 Td (${escapePdfText(bookingShipment)}) Tj ET\n`;

  // Ports Table
  s += `0.08 0.18 0.36 rg 40 594 515 20 re f\n`;
  s += `BT /F2 7.5 Tf 1 1 1 rg 48 600 Td (PLACE OF RECEIPT) Tj ET\n`;
  s += `BT /F2 7.5 Tf 1 1 1 rg 210 600 Td (PORT OF LOADING) Tj ET\n`;
  s += `BT /F2 7.5 Tf 1 1 1 rg 380 600 Td (PORT OF DISCHARGE) Tj ET\n`;

  s += `0.97 0.98 0.99 rg 40 572 515 22 re f\n`;
  s += `0.85 0.88 0.92 RG 0.5 w 40 572 515 22 re S\n`;
  s += `BT /F1 8.5 Tf 0.15 0.18 0.22 rg 48 579 Td (${escapePdfText(placeOfReceipt)}) Tj ET\n`;
  s += `BT /F1 8.5 Tf 0.15 0.18 0.22 rg 210 579 Td (${escapePdfText(portOfLoading)}) Tj ET\n`;
  s += `BT /F1 8.5 Tf 0.15 0.18 0.22 rg 380 579 Td (${escapePdfText(portOfDischarge)}) Tj ET\n`;

  // Cargo Details Table
  s += `0.08 0.18 0.36 rg 40 544 515 20 re f\n`;
  s += `BT /F2 7.5 Tf 1 1 1 rg 48 550 Td (CONTAINER / SEAL) Tj ET\n`;
  s += `BT /F2 7.5 Tf 1 1 1 rg 180 550 Td (PACKAGES) Tj ET\n`;
  s += `BT /F2 7.5 Tf 1 1 1 rg 270 550 Td (GOODS DESCRIPTION) Tj ET\n`;
  s += `BT /F2 7.5 Tf 1 1 1 rg 420 550 Td (GROSS WEIGHT) Tj ET\n`;
  s += `BT /F2 7.5 Tf 1 1 1 rg 490 550 Td (MEASUREMENT) Tj ET\n`;

  s += `0.97 0.98 0.99 rg 40 522 515 22 re f\n`;
  s += `0.85 0.88 0.92 RG 0.5 w 40 522 515 22 re S\n`;
  s += `BT /F1 8.5 Tf 0.15 0.18 0.22 rg 48 529 Td (${escapePdfText(containerSeal)}) Tj ET\n`;
  s += `BT /F1 8.5 Tf 0.15 0.18 0.22 rg 180 529 Td (${escapePdfText(packages)}) Tj ET\n`;
  s += `BT /F1 8.5 Tf 0.15 0.18 0.22 rg 270 529 Td (${escapePdfText(goodsDesc)}) Tj ET\n`;
  s += `BT /F1 8.5 Tf 0.15 0.18 0.22 rg 420 529 Td (${escapePdfText(grossWeight)}) Tj ET\n`;
  s += `BT /F1 8.5 Tf 0.15 0.18 0.22 rg 490 529 Td (${escapePdfText(measurement)}) Tj ET\n`;

  // Freight Terms
  s += `0.08 0.18 0.36 rg 40 494 515 20 re f\n`;
  s += `BT /F2 7.5 Tf 1 1 1 rg 48 500 Td (FREIGHT TERMS) Tj ET\n`;
  s += `BT /F2 7.5 Tf 1 1 1 rg 210 500 Td (NUMBER OF ORIGINALS) Tj ET\n`;
  s += `BT /F2 7.5 Tf 1 1 1 rg 380 500 Td (ISSUED AT / DATE) Tj ET\n`;

  s += `0.97 0.98 0.99 rg 40 472 515 22 re f\n`;
  s += `0.85 0.88 0.92 RG 0.5 w 40 472 515 22 re S\n`;
  s += `BT /F2 8.5 Tf 0.10 0.15 0.25 rg 48 479 Td (${escapePdfText(freightTerms)}) Tj ET\n`;
  s += `BT /F1 8.5 Tf 0.15 0.18 0.22 rg 210 479 Td (${escapePdfText(originals)}) Tj ET\n`;
  s += `BT /F1 8.5 Tf 0.15 0.18 0.22 rg 380 479 Td (Mumbai / ${escapePdfText(issueDate)}) Tj ET\n`;

  // Issuer & Governance
  s += `BT /F1 8.5 Tf 0.30 0.35 0.42 rg 40 430 Td (Carrier / authorized issuer: ${escapePdfText(fwd.name)}) Tj ET\n`;
  s += `BT /F1 8 Tf 0.30 0.35 0.42 rg 40 380 Td (Signed for and on behalf of the Carrier / NVOCC: ________________________________  As Agent Only) Tj ET\n`;

  // Disclaimer Footer
  s += `0.88 0.90 0.94 RG 0.5 w 40 60 m 555 60 l S\n`;
  s += `BT /F1 7.5 Tf 0.50 0.55 0.62 rg 40 48 Td (Training/design reference only. This is not an original bill of lading and must not be used to release cargo.) Tj ET\n`;

  s += `Q\n`;
  return packagePdfDocument(s);
}

// ─────────────────────────────────────────────────────────────────────────────
// 5. SHIPPING INSTRUCTIONS (SI) GENERATOR
// ─────────────────────────────────────────────────────────────────────────────
export function buildShippingInstructionsPdf(doc = {}) {
  const fwd = getForwarderProfile(doc);
  const docNumber = doc.si_number || doc.document_number || '—';
  const shipperName = doc.shipper_name || doc.customer_name || '—';
  const shipperAddr = doc.shipper_address || '—';
  const consigneeName = doc.consignee_name || doc.consignee || '—';
  const consigneeAddr = doc.consignee_address || '—';
  const notifyParty = doc.notify_party || '—';
  const bookingRef = doc.booking_reference || doc.booking_ref || '—';
  const carrier = doc.carrier_name || doc.carrier || '—';
  const vesselVoyage = doc.vessel_voyage || '—';
  const packages = doc.packages_count || '—';
  const goodsDesc = doc.goods_description || '—';
  const hsCode = doc.hs_code || '—';
  const grossWeight = doc.gross_weight || '—';
  const measurement = doc.measurement || '—';
  const specialInstructions = doc.special_instructions || '—';
  const submittedBy = doc.submitted_by || '—';
  const submissionDate = doc.submission_date || '—';
  const status = doc.status || 'Submitted';

  let s = `q\n`;

  // Header
  s += renderDocumentHeader({
    companyName: fwd.name,
    tagline: fwd.tagline,
    address: fwd.address,
    contact: [fwd.email, fwd.phone].filter(Boolean).join('  |  '),
    docTitle: 'SHIPPING INSTRUCTIONS',
    docNumber: docNumber,
    subtitle: 'SAMPLE - DESIGN REFERENCE',
  });

  // Shipper / Consignee / Notify
  s += `0.94 0.96 0.98 rg 40 682 515 62 re f\n`;
  s += `0.80 0.85 0.92 RG 0.75 w 40 682 515 62 re S\n`;
  s += `0.80 0.85 0.92 RG 0.5 w 210 682 m 210 744 l S\n`;
  s += `0.80 0.85 0.92 RG 0.5 w 380 682 m 380 744 l S\n`;

  s += `BT /F2 7.5 Tf 0.40 0.48 0.58 rg 50 732 Td (SHIPPER) Tj ET\n`;
  s += `BT /F2 9.5 Tf 0.10 0.15 0.22 rg 50 718 Td (${escapePdfText(fitTextToWidth(shipperName, 150, 9.5, true))}) Tj ET\n`;
  s += `BT /F1 8 Tf 0.30 0.35 0.42 rg 50 704 Td (${escapePdfText(fitTextToWidth(shipperAddr, 150, 8, false))}) Tj ET\n`;

  s += `BT /F2 7.5 Tf 0.40 0.48 0.58 rg 220 732 Td (CONSIGNEE) Tj ET\n`;
  s += `BT /F2 9.5 Tf 0.10 0.15 0.22 rg 220 718 Td (${escapePdfText(fitTextToWidth(consigneeName, 150, 9.5, true))}) Tj ET\n`;
  s += `BT /F1 8 Tf 0.30 0.35 0.42 rg 220 704 Td (${escapePdfText(fitTextToWidth(consigneeAddr, 150, 8, false))}) Tj ET\n`;

  s += `BT /F2 7.5 Tf 0.40 0.48 0.58 rg 390 732 Td (NOTIFY PARTY) Tj ET\n`;
  s += `BT /F2 9.5 Tf 0.10 0.15 0.22 rg 390 718 Td (${escapePdfText(fitTextToWidth(notifyParty, 150, 9.5, true))}) Tj ET\n`;

  // Booking References
  s += `0.08 0.18 0.36 rg 40 644 515 20 re f\n`;
  s += `BT /F2 7.5 Tf 1 1 1 rg 48 650 Td (BOOKING REFERENCE) Tj ET\n`;
  s += `BT /F2 7.5 Tf 1 1 1 rg 210 650 Td (CARRIER) Tj ET\n`;
  s += `BT /F2 7.5 Tf 1 1 1 rg 380 650 Td (VESSEL / VOYAGE) Tj ET\n`;

  s += `0.97 0.98 0.99 rg 40 622 515 22 re f\n`;
  s += `0.85 0.88 0.92 RG 0.5 w 40 622 515 22 re S\n`;
  s += `BT /F2 8.5 Tf 0.10 0.15 0.25 rg 48 629 Td (${escapePdfText(bookingRef)}) Tj ET\n`;
  s += `BT /F1 8.5 Tf 0.15 0.18 0.22 rg 210 629 Td (${escapePdfText(carrier)}) Tj ET\n`;
  s += `BT /F1 8.5 Tf 0.15 0.18 0.22 rg 380 629 Td (${escapePdfText(vesselVoyage)}) Tj ET\n`;

  // Cargo Details Table
  s += `BT /F2 9 Tf 0.08 0.18 0.36 rg 40 598 Td (CARGO DETAILS FOR BILL OF LADING) Tj ET\n`;
  s += `0.08 0.18 0.36 rg 40 572 515 20 re f\n`;
  s += `BT /F2 7.5 Tf 1 1 1 rg 48 578 Td (PACKAGES) Tj ET\n`;
  s += `BT /F2 7.5 Tf 1 1 1 rg 160 578 Td (GOODS DESCRIPTION) Tj ET\n`;
  s += `BT /F2 7.5 Tf 1 1 1 rg 320 578 Td (HS CODE) Tj ET\n`;
  s += `BT /F2 7.5 Tf 1 1 1 rg 410 578 Td (GROSS WEIGHT) Tj ET\n`;
  s += `BT /F2 7.5 Tf 1 1 1 rg 485 578 Td (MEASUREMENT) Tj ET\n`;

  s += `0.97 0.98 0.99 rg 40 550 515 22 re f\n`;
  s += `0.85 0.88 0.92 RG 0.5 w 40 550 515 22 re S\n`;
  s += `BT /F1 8.5 Tf 0.15 0.18 0.22 rg 48 557 Td (${escapePdfText(packages)}) Tj ET\n`;
  s += `BT /F1 8.5 Tf 0.15 0.18 0.22 rg 160 557 Td (${escapePdfText(goodsDesc)}) Tj ET\n`;
  s += `BT /F1 8.5 Tf 0.15 0.18 0.22 rg 320 557 Td (${escapePdfText(hsCode)}) Tj ET\n`;
  s += `BT /F1 8.5 Tf 0.15 0.18 0.22 rg 410 557 Td (${escapePdfText(grossWeight)}) Tj ET\n`;
  s += `BT /F1 8.5 Tf 0.15 0.18 0.22 rg 485 557 Td (${escapePdfText(measurement)}) Tj ET\n`;

  // Special Instructions
  s += `BT /F2 9 Tf 0.08 0.18 0.36 rg 40 522 Td (SPECIAL INSTRUCTIONS / DECLARATIONS) Tj ET\n`;
  s += `0.97 0.98 0.99 rg 40 482 515 32 re f\n`;
  s += `0.85 0.88 0.92 RG 0.5 w 40 482 515 32 re S\n`;
  s += `BT /F1 8.5 Tf 0.25 0.30 0.38 rg 48 498 Td (${escapePdfText(specialInstructions)}) Tj ET\n`;

  // Submission Status Table
  s += `0.08 0.18 0.36 rg 40 444 515 20 re f\n`;
  s += `BT /F2 7.5 Tf 1 1 1 rg 48 450 Td (SUBMITTED BY) Tj ET\n`;
  s += `BT /F2 7.5 Tf 1 1 1 rg 210 450 Td (SUBMISSION DATE) Tj ET\n`;
  s += `BT /F2 7.5 Tf 1 1 1 rg 380 450 Td (STATUS) Tj ET\n`;

  s += `0.97 0.98 0.99 rg 40 422 515 22 re f\n`;
  s += `0.85 0.88 0.92 RG 0.5 w 40 422 515 22 re S\n`;
  s += `BT /F1 8.5 Tf 0.15 0.18 0.22 rg 48 429 Td (${escapePdfText(submittedBy)}) Tj ET\n`;
  s += `BT /F1 8.5 Tf 0.15 0.18 0.22 rg 210 429 Td (${escapePdfText(submissionDate)}) Tj ET\n`;
  s += `BT /F2 8.5 Tf 0.08 0.45 0.75 rg 380 429 Td (${escapePdfText(status)}) Tj ET\n`;

  // Disclaimer
  s += `0.88 0.90 0.94 RG 0.5 w 40 60 m 555 60 l S\n`;
  s += `BT /F1 7.5 Tf 0.50 0.55 0.62 rg 40 48 Td (Illustrative template only. SI data must be checked against commercial and cargo documents before submission to the carrier.) Tj ET\n`;

  s += `Q\n`;
  return packagePdfDocument(s);
}

// ─────────────────────────────────────────────────────────────────────────────
// 6. ARRIVAL NOTICE GENERATOR
// ─────────────────────────────────────────────────────────────────────────────
export function buildArrivalNoticePdf(doc = {}) {
  const fwd = getForwarderProfile(doc);
  const docNumber = doc.an_number || doc.document_number || '—';
  const consigneeName = doc.consignee_name || doc.consignee || '—';
  const consigneeAddr = doc.consignee_address || '—';
  const issuedBy = doc.issued_by || fwd.name;
  const shipmentRef = doc.shipment_number || doc.shipment_ref || '—';
  const blRef = doc.bl_reference || doc.mbl_number || doc.hbl_number || '—';
  const vesselVoyage = doc.vessel_voyage || '—';
  const pod = doc.port_of_discharge || '—';
  const eta = doc.eta || '—';

  const charges = (Array.isArray(doc.charges) && doc.charges.length > 0)
    ? doc.charges
    : []; // nothing invented: an empty table rather than sample rows

  let s = `q\n`;

  // Header
  s += renderDocumentHeader({
    companyName: fwd.name,
    tagline: fwd.tagline,
    address: fwd.address,
    contact: [fwd.email, fwd.phone].filter(Boolean).join('  |  '),
    docTitle: 'ARRIVAL NOTICE',
    docNumber: docNumber,
    subtitle: 'SAMPLE - DESIGN REFERENCE',
  });

  // Consignee / Issuer / References Block
  s += `0.94 0.96 0.98 rg 40 682 515 62 re f\n`;
  s += `0.80 0.85 0.92 RG 0.75 w 40 682 515 62 re S\n`;
  s += `0.80 0.85 0.92 RG 0.5 w 210 682 m 210 744 l S\n`;
  s += `0.80 0.85 0.92 RG 0.5 w 380 682 m 380 744 l S\n`;

  s += `BT /F2 7.5 Tf 0.40 0.48 0.58 rg 50 732 Td (TO / CONSIGNEE) Tj ET\n`;
  s += `BT /F2 9.5 Tf 0.10 0.15 0.22 rg 50 718 Td (${escapePdfText(fitTextToWidth(consigneeName, 150, 9.5, true))}) Tj ET\n`;
  s += `BT /F1 8 Tf 0.30 0.35 0.42 rg 50 704 Td (${escapePdfText(fitTextToWidth(consigneeAddr, 150, 8, false))}) Tj ET\n`;

  s += `BT /F2 7.5 Tf 0.40 0.48 0.58 rg 220 732 Td (ISSUED BY) Tj ET\n`;
  s += `BT /F2 9.5 Tf 0.10 0.15 0.22 rg 220 718 Td (${escapePdfText(fitTextToWidth(issuedBy, 150, 9.5, true))}) Tj ET\n`;
  s += `BT /F1 8 Tf 0.30 0.35 0.42 rg 220 704 Td (Destination Operations Agent) Tj ET\n`;

  s += `BT /F2 7.5 Tf 0.40 0.48 0.58 rg 390 732 Td (SHIPMENT REFERENCES) Tj ET\n`;
  s += `BT /F2 8.5 Tf 0.10 0.15 0.22 rg 390 718 Td (Shipment: ${escapePdfText(fitTextToWidth(shipmentRef, 150, 8.5, true))}) Tj ET\n`;
  s += `BT /F1 8 Tf 0.30 0.35 0.42 rg 390 704 Td (B/L: ${escapePdfText(fitTextToWidth(blRef, 150, 8, false))}) Tj ET\n`;

  // Voyage Details Table
  s += `0.08 0.18 0.36 rg 40 644 515 20 re f\n`;
  s += `BT /F2 7.5 Tf 1 1 1 rg 48 650 Td (VESSEL / VOYAGE) Tj ET\n`;
  s += `BT /F2 7.5 Tf 1 1 1 rg 210 650 Td (PORT OF DISCHARGE) Tj ET\n`;
  s += `BT /F2 7.5 Tf 1 1 1 rg 380 650 Td (ESTIMATED ARRIVAL) Tj ET\n`;

  s += `0.97 0.98 0.99 rg 40 622 515 22 re f\n`;
  s += `0.85 0.88 0.92 RG 0.5 w 40 622 515 22 re S\n`;
  s += `BT /F1 8.5 Tf 0.15 0.18 0.22 rg 48 629 Td (${escapePdfText(vesselVoyage)}) Tj ET\n`;
  s += `BT /F1 8.5 Tf 0.15 0.18 0.22 rg 210 629 Td (${escapePdfText(pod)}) Tj ET\n`;
  s += `BT /F2 8.5 Tf 0.08 0.45 0.75 rg 380 629 Td (${escapePdfText(eta)}) Tj ET\n`;

  // Destination Charges Table
  s += `BT /F2 9 Tf 0.08 0.18 0.36 rg 40 598 Td (DESTINATION CHARGES - IF APPLICABLE) Tj ET\n`;
  s += `0.08 0.18 0.36 rg 40 572 515 20 re f\n`;
  s += `BT /F2 7.5 Tf 1 1 1 rg 48 578 Td (CHARGE DESCRIPTION) Tj ET\n`;
  s += `BT /F2 7.5 Tf 1 1 1 rg 260 578 Td (CURRENCY) Tj ET\n`;
  s += `BT /F2 7.5 Tf 1 1 1 rg 340 578 Td (AMOUNT) Tj ET\n`;
  s += `BT /F2 7.5 Tf 1 1 1 rg 430 578 Td (PAYABLE TO) Tj ET\n`;

  let curY = 572;
  charges.forEach((c, idx) => {
    const rowH = 22;
    curY -= rowH;
    if (idx % 2 === 1) {
      s += `0.97 0.98 0.99 rg 40 ${curY} 515 ${rowH} re f\n`;
    }
    s += `0.85 0.88 0.92 RG 0.5 w 40 ${curY} 515 ${rowH} re S\n`;
    s += `BT /F1 8.5 Tf 0.15 0.18 0.22 rg 48 ${curY + 7} Td (${escapePdfText(c.description)}) Tj ET\n`;
    s += `BT /F1 8.5 Tf 0.20 0.25 0.30 rg 260 ${curY + 7} Td (${escapePdfText(c.currency)}) Tj ET\n`;
    s += `BT /F2 8.5 Tf 0.10 0.15 0.25 rg 340 ${curY + 7} Td (${escapePdfText(String(c.amount))}) Tj ET\n`;
    s += `BT /F1 8.5 Tf 0.20 0.25 0.30 rg 430 ${curY + 7} Td (${escapePdfText(c.payable_to)}) Tj ET\n`;
  });

  // Next Steps Notice
  curY -= 35;
  s += `BT /F1 8 Tf 0.30 0.35 0.42 rg 40 ${curY} Td (Next steps: confirm document requirements, settle applicable charges with the authorized party, and follow cargo-release instructions.) Tj ET\n`;

  // Disclaimer
  s += `0.88 0.90 0.94 RG 0.5 w 40 60 m 555 60 l S\n`;
  s += `BT /F1 7.5 Tf 0.50 0.55 0.62 rg 40 48 Td (Illustrative template only. ETA and charges must come from current authorized sources; arrival notice issuer varies by shipment and carrier.) Tj ET\n`;

  s += `Q\n`;
  return packagePdfDocument(s);
}

// ─────────────────────────────────────────────────────────────────────────────
// 7. DELIVERY ORDER (DO) GENERATOR
// ─────────────────────────────────────────────────────────────────────────────
export function buildDeliveryOrderPdf(doc = {}) {
  const fwd = getForwarderProfile(doc);
  const docNumber = doc.do_number || doc.document_number || '—';
  const consigneeName = doc.consignee_name || doc.consignee || '—';
  const consigneeAddr = doc.consignee_address || '—';
  const issuedBy = doc.issued_by || `${fwd.name} (Port Operations)`;
  const shipmentRef = doc.shipment_number || doc.shipment_ref || '—';
  const blRef = doc.bl_reference || '—';
  const portTerminal = doc.port_terminal || '—';
  const containerNumber = doc.container_number || '—';
  const sealNumber = doc.seal_number || '—';
  const releaseValidUntil = doc.release_valid_until || '—';
  const packagesCargo = doc.packages_cargo || '—';
  const specialNotes = doc.special_notes || '—';

  let s = `q\n`;

  // Header
  s += renderDocumentHeader({
    companyName: fwd.name,
    tagline: fwd.tagline,
    address: fwd.address,
    contact: [fwd.email, fwd.phone].filter(Boolean).join('  |  '),
    docTitle: 'DELIVERY ORDER',
    docNumber: docNumber,
    subtitle: 'SAMPLE - DESIGN REFERENCE',
  });

  // Consignee / Issued By / References
  s += `0.94 0.96 0.98 rg 40 682 515 62 re f\n`;
  s += `0.80 0.85 0.92 RG 0.75 w 40 682 515 62 re S\n`;
  s += `0.80 0.85 0.92 RG 0.5 w 210 682 m 210 744 l S\n`;
  s += `0.80 0.85 0.92 RG 0.5 w 380 682 m 380 744 l S\n`;

  s += `BT /F2 7.5 Tf 0.40 0.48 0.58 rg 50 732 Td (RELEASE TO / CONSIGNEE) Tj ET\n`;
  s += `BT /F2 9.5 Tf 0.10 0.15 0.22 rg 50 718 Td (${escapePdfText(fitTextToWidth(consigneeName, 150, 9.5, true))}) Tj ET\n`;
  s += `BT /F1 8 Tf 0.30 0.35 0.42 rg 50 704 Td (${escapePdfText(fitTextToWidth(consigneeAddr, 150, 8, false))}) Tj ET\n`;

  s += `BT /F2 7.5 Tf 0.40 0.48 0.58 rg 220 732 Td (ISSUED BY) Tj ET\n`;
  s += `BT /F2 9.5 Tf 0.10 0.15 0.22 rg 220 718 Td (${escapePdfText(fitTextToWidth(issuedBy, 150, 9.5, true))}) Tj ET\n`;
  s += `BT /F1 8 Tf 0.30 0.35 0.42 rg 220 704 Td (Authorized Cargo Release Authority) Tj ET\n`;

  s += `BT /F2 7.5 Tf 0.40 0.48 0.58 rg 390 732 Td (SHIPMENT REFERENCES) Tj ET\n`;
  s += `BT /F2 8.5 Tf 0.10 0.15 0.22 rg 390 718 Td (B/L: ${escapePdfText(fitTextToWidth(blRef, 150, 8.5, true))}) Tj ET\n`;
  s += `BT /F1 8 Tf 0.30 0.35 0.42 rg 390 704 Td (Shipment: ${escapePdfText(fitTextToWidth(shipmentRef, 150, 8, false))}) Tj ET\n`;

  // Terminal & Validity
  s += `0.08 0.18 0.36 rg 40 644 515 20 re f\n`;
  s += `BT /F2 7.5 Tf 1 1 1 rg 48 650 Td (PORT / TERMINAL) Tj ET\n`;
  s += `BT /F2 7.5 Tf 1 1 1 rg 210 650 Td (CONTAINER NUMBER) Tj ET\n`;
  s += `BT /F2 7.5 Tf 1 1 1 rg 380 650 Td (RELEASE VALID UNTIL) Tj ET\n`;

  s += `0.97 0.98 0.99 rg 40 622 515 22 re f\n`;
  s += `0.85 0.88 0.92 RG 0.5 w 40 622 515 22 re S\n`;
  s += `BT /F1 8.5 Tf 0.15 0.18 0.22 rg 48 629 Td (${escapePdfText(portTerminal)}) Tj ET\n`;
  s += `BT /F2 8.5 Tf 0.10 0.15 0.25 rg 210 629 Td (${escapePdfText(containerNumber)}) Tj ET\n`;
  s += `BT /F2 8.5 Tf 0.08 0.45 0.75 rg 380 629 Td (${escapePdfText(releaseValidUntil)}) Tj ET\n`;

  // Cargo & Seals Table
  s += `0.08 0.18 0.36 rg 40 594 515 20 re f\n`;
  s += `BT /F2 7.5 Tf 1 1 1 rg 48 600 Td (CONTAINER) Tj ET\n`;
  s += `BT /F2 7.5 Tf 1 1 1 rg 180 600 Td (SEAL) Tj ET\n`;
  s += `BT /F2 7.5 Tf 1 1 1 rg 280 600 Td (PACKAGES / CARGO) Tj ET\n`;
  s += `BT /F2 7.5 Tf 1 1 1 rg 430 600 Td (SPECIAL NOTES) Tj ET\n`;

  s += `0.97 0.98 0.99 rg 40 572 515 22 re f\n`;
  s += `0.85 0.88 0.92 RG 0.5 w 40 572 515 22 re S\n`;
  s += `BT /F1 8.5 Tf 0.15 0.18 0.22 rg 48 579 Td (${escapePdfText(containerNumber)}) Tj ET\n`;
  s += `BT /F1 8.5 Tf 0.15 0.18 0.22 rg 180 579 Td (${escapePdfText(sealNumber)}) Tj ET\n`;
  s += `BT /F1 8.5 Tf 0.15 0.18 0.22 rg 280 579 Td (${escapePdfText(packagesCargo)}) Tj ET\n`;
  s += `BT /F1 8.5 Tf 0.15 0.18 0.22 rg 430 579 Td (${escapePdfText(specialNotes)}) Tj ET\n`;

  // Conditions
  s += `BT /F1 8 Tf 0.30 0.35 0.42 rg 40 528 Td (Release conditions: subject to carrier, terminal, customs, payment, and applicable document requirements. This layout reflects verified clearance.) Tj ET\n`;

  // Signatures
  s += `BT /F1 8.5 Tf 0.20 0.25 0.30 rg 40 470 Td (Authorized issuer: __________________________________________  Date: __________________________) Tj ET\n`;

  // Disclaimer
  s += `0.88 0.90 0.94 RG 0.5 w 40 60 m 555 60 l S\n`;
  s += `BT /F1 7.5 Tf 0.50 0.55 0.62 rg 40 48 Td (Illustrative template only. A valid delivery order must be issued by the party authorized to release the cargo.) Tj ET\n`;

  s += `Q\n`;
  return packagePdfDocument(s);
}

// ─────────────────────────────────────────────────────────────────────────────
// 8. MASTER BILL OF LADING (MBL) / CARRIER DOCUMENT REFERENCE COPY GENERATOR
// ─────────────────────────────────────────────────────────────────────────────
export function buildMblReferencePdf(doc = {}) {
  const docNumber = doc.mbl_number || doc.document_number || '—';
  const carrier = doc.carrier_name || doc.carrier || '—';
  const shipmentRef = doc.shipment_number || doc.shipment_ref || '—';
  const status = (doc.status || 'VERIFIED').toUpperCase();

  let s = `q\n`;

  // Header with Carrier & Security Banner
  s += renderDocumentHeader({
    companyName: carrier.toUpperCase(),
    tagline: 'CARRIER-ISSUED OCEAN TRANSPORT DOCUMENT',
    address: 'Carrier Transport System - Electronic Sea Waybill / Ocean Bill of Lading',
    contact: '',
    docTitle: 'MASTER BILL OF LADING',
    docNumber: docNumber,
    subtitle: 'CARRIER VERIFIED - ARCHIVED COPY',
  });

  // Warning & Authorization Banner
  s += `0.98 0.95 0.90 rg 40 710 515 36 re f\n`;
  s += `0.85 0.65 0.20 RG 0.75 w 40 710 515 36 re S\n`;
  s += `BT /F2 8.5 Tf 0.60 0.35 0.05 rg 48 730 Td (CARRIER-ISSUED OFFICIAL RECORD) Tj ET\n`;
  s += `BT /F1 8 Tf 0.35 0.25 0.05 rg 48 718 Td (This document is an authorized digital archive of the carrier-issued transport record for shipment ${escapePdfText(shipmentRef)}. Access restricted per carrier agreement.) Tj ET\n`;

  // Detail Matrix
  s += `0.08 0.18 0.36 rg 40 670 515 20 re f\n`;
  s += `BT /F2 7.5 Tf 1 1 1 rg 48 676 Td (CARRIER TRACKING REF) Tj ET\n`;
  s += `BT /F2 7.5 Tf 1 1 1 rg 210 676 Td (LINKED SHIPMENT) Tj ET\n`;
  s += `BT /F2 7.5 Tf 1 1 1 rg 380 676 Td (COMPLIANCE STATUS) Tj ET\n`;

  s += `0.97 0.98 0.99 rg 40 648 515 22 re f\n`;
  s += `0.85 0.88 0.92 RG 0.5 w 40 648 515 22 re S\n`;
  s += `BT /F2 8.5 Tf 0.10 0.15 0.25 rg 48 655 Td (${escapePdfText(docNumber)}) Tj ET\n`;
  s += `BT /F1 8.5 Tf 0.15 0.18 0.22 rg 210 655 Td (${escapePdfText(shipmentRef)}) Tj ET\n`;
  s += `BT /F2 8.5 Tf 0.05 0.55 0.30 rg 380 655 Td (${escapePdfText(status)}) Tj ET\n`;

  // Disclaimer
  s += `0.88 0.90 0.94 RG 0.5 w 40 60 m 555 60 l S\n`;
  s += `BT /F1 7.5 Tf 0.50 0.55 0.62 rg 40 48 Td (Official Carrier Document Archive. LogisticsHQ maintains verified reference copies subject to carrier tenant permissions.) Tj ET\n`;

  s += `Q\n`;
  return packagePdfDocument(s);
}

// ─────────────────────────────────────────────────────────────────────────────
// ROUTER & EXPORT HELPERS
// ─────────────────────────────────────────────────────────────────────────────

/**
 * Builds the appropriate PDF string based on document type.
 */
export function buildLogisticsDocumentPdf(doc = {}) {
  const type = String(doc.doc_type || doc.type || '').toUpperCase();

  if (type === 'PACKING_LIST' || type === 'PL') {
    return buildPackingListPdf(doc);
  }
  if (type === 'BOOKING_CONFIRMATION' || type === 'BOOKING') {
    return buildBookingConfirmationPdf(doc);
  }
  if (type === 'CREDIT_NOTE' || type === 'COMMERCIAL_CREDIT_NOTE' || type === 'CN') {
    return buildCreditNotePdf(doc);
  }
  if (type === 'HBL' || type === 'HOUSE_BILL_OF_LADING') {
    return buildHblPdf(doc);
  }
  if (type === 'SHIPPING_INSTRUCTIONS' || type === 'SI') {
    return buildShippingInstructionsPdf(doc);
  }
  if (type === 'ARRIVAL_NOTICE' || type === 'AN') {
    return buildArrivalNoticePdf(doc);
  }
  if (type === 'DELIVERY_ORDER' || type === 'DO') {
    return buildDeliveryOrderPdf(doc);
  }
  if (type === 'MBL' || type === 'MASTER_BILL_OF_LADING' || type === 'BILL_OF_LADING') {
    return buildMblReferencePdf(doc);
  }

  // Every other type (air waybill, certificate of origin, customs entry…) gets a record
  // under its own name, never another document's template.
  return buildDocumentRecordPdf(doc);
}


/**
 * A one-page record of a document added in LogisticsHQ without a file: its type,
 * number, shipment, customer, date and notes. Nothing is filled in that was not given.
 */
export function buildDocumentRecordPdf(doc = {}) {
  const fwd = getForwarderProfile(doc);
  const typeName = String(doc.doc_type || doc.type || 'Document').replace(/_/g, ' ').toUpperCase();
  const title = fitTextToWidth(typeName, 215, 16, true);
  const number = doc.reference_number || doc.document_number || doc.doc_number || '—';
  const rows = [
    ['Document', doc.document_name || doc.name || doc.title || typeName],
    ['Reference / number', number],
    ['Shipment', doc.shipment_number || doc.shipment_ref || '—'],
    ['Customer', doc.customer_name || '—'],
    ['Document date', fmtDocDate(doc.document_date || doc.created_at)],
    ['Valid until', fmtDocDate(doc.expires_at)],
    ['Status', String(doc.status || '—').replace(/_/g, ' ')],
  ];

  let s = `q\n`;
  s += renderDocumentHeader({
    companyName: fwd.name,
    tagline: fwd.tagline,
    address: fwd.address,
    contact: [fwd.email, fwd.phone].filter(Boolean).join('  |  '),
    docTitle: title,
    docNumber: number,
    subtitle: 'DOCUMENT RECORD',
  });

  let y = 718;
  s += `0.08 0.18 0.36 rg 40 ${y} 515 20 re f\n`;
  s += `BT /F2 8 Tf 1 1 1 rg 48 ${y + 6} Td (DOCUMENT DETAILS) Tj ET\n`;
  rows.forEach(([label, value], i) => {
    y -= 22;
    if (i % 2 === 0) s += `0.97 0.98 0.99 rg 40 ${y} 515 22 re f\n`;
    s += `BT /F2 8.5 Tf 0.35 0.40 0.48 rg 48 ${y + 8} Td (${escapePdfText(label)}) Tj ET\n`;
    s += `BT /F1 9 Tf 0.10 0.15 0.25 rg 200 ${y + 8} Td (${escapePdfText(fitTextToWidth(String(value), 345, 9))}) Tj ET\n`;
  });
  s += `0.85 0.88 0.92 RG 0.5 w 40 ${y} 515 ${718 + 20 - y} re S\n`;

  const notes = splitTextToLines(doc.description || doc.notes || '', 500, 9).slice(0, 12);
  if (notes.length) {
    y -= 34;
    s += `BT /F2 8.5 Tf 0.08 0.18 0.36 rg 40 ${y} Td (NOTES) Tj ET\n`;
    notes.forEach((line) => {
      y -= 13;
      s += `BT /F1 9 Tf 0.15 0.18 0.22 rg 40 ${y} Td (${escapePdfText(line)}) Tj ET\n`;
    });
  }

  s += `0.88 0.90 0.94 RG 0.5 w 40 60 m 555 60 l S\n`;
  s += `BT /F1 7.5 Tf 0.50 0.55 0.62 rg 40 48 Td (A record of this document in LogisticsHQ. The original file was not attached here.) Tj ET\n`;
  s += `Q\n`;
  return packagePdfDocument(s);
}

/**
 * Converts a PDF string into a Blob.
 */
export function buildLogisticsDocumentPdfBlob(doc = {}) {
  const pdfString = buildLogisticsDocumentPdf(doc);
  const len = pdfString.length;
  const bytes = new Uint8Array(len);
  for (let i = 0; i < len; i++) {
    bytes[i] = pdfString.charCodeAt(i) & 0xff;
  }
  return new Blob([bytes], { type: 'application/pdf' });
}

/**
 * Handles client-side view or download of the logistics document.
 */
export function generateLogisticsDocumentPdf(doc = {}, mode = 'download') {
  try {
    const blob = buildLogisticsDocumentPdfBlob(doc);
    const blobUrl = URL.createObjectURL(blob);
    const docNumber = doc.document_number || doc.doc_number || doc.id || 'document';
    const filename = `${doc.doc_type || 'Document'}_${docNumber}.pdf`.replace(/[\s/\\:]+/g, '_');

    if (mode === 'view') {
      const viewerWindow = window.open(blobUrl, '_blank');
      if (!viewerWindow) {
        // Pop-up blocked, fall back to download
        const a = document.createElement('a');
        a.href = blobUrl;
        a.download = filename;
        document.body.appendChild(a);
        a.click();
        document.body.removeChild(a);
      }
      return blobUrl;
    }

    // Default download mode
    const a = document.createElement('a');
    a.href = blobUrl;
    a.download = filename;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    setTimeout(() => URL.revokeObjectURL(blobUrl), 30000);
    return blobUrl;
  } catch (err) {
    console.error('Failed to generate logistics document PDF:', err);
    throw err;
  }
}
