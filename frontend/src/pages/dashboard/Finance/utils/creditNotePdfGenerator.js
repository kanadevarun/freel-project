/**
 * creditNotePdfGenerator.js
 * Authoritative Commercial Credit Note PDF Generator & Export Suite
 *
 * Implements standard A4 PDF 1.4 vector generator matching the LogisticsHQ Design Reference (Page 3)
 */

import {
  buildCreditNotePdf,
  getForwarderProfile,
  escapePdfText,
  getTextWidth
} from '../../Documents/utils/logisticsDocumentPdfGenerator';

export { getForwarderProfile, escapePdfText, getTextWidth, buildCreditNotePdf };

export function buildCreditNotePdfBlob(cn = {}) {
  const pdfString = buildCreditNotePdf({ ...cn, doc_type: 'CREDIT_NOTE' });
  const len = pdfString.length;
  const bytes = new Uint8Array(len);
  for (let i = 0; i < len; i++) {
    bytes[i] = pdfString.charCodeAt(i) & 0xff;
  }
  return new Blob([bytes], { type: 'application/pdf' });
}

export function generateCreditNotePDF(cn = {}, mode = 'download') {
  try {
    const blob = buildCreditNotePdfBlob(cn);
    const blobUrl = URL.createObjectURL(blob);
    const docNumber = cn.credit_note_number || cn.document_number || cn.id || 'Credit note';
    const filename = `CreditNote_${docNumber}.pdf`.replace(/[\s/\\:]+/g, '_');

    if (mode === 'view') {
      const viewerWindow = window.open(blobUrl, '_blank');
      if (!viewerWindow) {
        const a = document.createElement('a');
        a.href = blobUrl;
        a.download = filename;
        document.body.appendChild(a);
        a.click();
        document.body.removeChild(a);
      }
      return blobUrl;
    }

    const a = document.createElement('a');
    a.href = blobUrl;
    a.download = filename;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    setTimeout(() => URL.revokeObjectURL(blobUrl), 30000);
    return blobUrl;
  } catch (err) {
    console.error('Failed to generate Credit Note PDF:', err);
    throw err;
  }
}
