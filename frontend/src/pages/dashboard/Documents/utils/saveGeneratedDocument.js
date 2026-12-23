import api from '../../../../services/api';
import { buildLogisticsDocumentPdfBlob } from './logisticsDocumentPdfGenerator';

/**
 * Saves a document drafted in the app (HBL, shipping instructions, arrival
 * notice, delivery order): the PDF is built from the form, uploaded as the
 * document's file, and the form itself is kept so the draft can be edited.
 * Errors are thrown so the form can show them.
 */
export async function saveGeneratedDocument(payload) {
  const status = String(payload.status || 'DRAFT').toUpperCase() === 'ISSUED' ? 'ISSUED' : 'DRAFT';
  const doc = { ...payload, status };
  const fileName = (doc.file_name || `${doc.doc_type || 'DOCUMENT'}.pdf`).replace(/[\s/\\:]+/g, '_');
  const blob = buildLogisticsDocumentPdfBlob(doc);

  const form = new FormData();
  form.append('file', new File([blob], fileName, { type: 'application/pdf' }));
  form.append('doc_type', doc.doc_type || 'OTHER');
  form.append('status', status);
  form.append('form_data', JSON.stringify(doc));
  for (const key of ['shipment_id', 'customer_id', 'booking_id']) {
    const id = parseInt(doc[key], 10);
    if (id > 0) form.append(key, String(id));
  }
  const res = await api.post('/api/v1/documents/upload', form);
  return res?.data || res;
}
