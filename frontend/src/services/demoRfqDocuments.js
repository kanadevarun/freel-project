// RFQ document checklist for demo mode, in the server's shape and with its
// rules (backend/internal/rfq/document_lifecycle.go). Demo mode had no RFQ
// documents at all, so the Documents tab could never show what was attached.

const REQUIREMENTS = [
  { doc_type: 'commercial_invoice', title: 'Commercial Invoice', applicable_stage: 'RFQ_STAGE', is_required: true, is_conditional: false, reason: 'Required before shipment processing and customs clearance.' },
  { doc_type: 'packing_list', title: 'Packing List', applicable_stage: 'RFQ_STAGE', is_required: true, is_conditional: false, reason: 'Required before shipment processing for customs and carrier acceptance.' },
  { doc_type: 'proforma_invoice', title: 'Proforma Invoice', applicable_stage: 'QUOTATION_STAGE', is_required: false, is_conditional: true, reason: 'Required if advance payment or LC terms apply.' },
  { doc_type: 'dg_declaration', title: 'Dangerous Goods Declaration (MSDS/SDS)', applicable_stage: 'RFQ_STAGE', is_required: false, is_conditional: true, reason: 'Required for IMDG-classified dangerous goods before carrier acceptance.' },
  { doc_type: 'bill_of_lading', title: 'Bill of Lading (OBL)', applicable_stage: 'SHIPMENT_EXECUTION', is_required: false, is_conditional: false, reason: 'Generated at shipment execution stage after carrier confirmation.' },
  { doc_type: 'hbl', title: 'House Bill of Lading (HBL)', applicable_stage: 'BOOKING_CONFIRMED', is_required: false, is_conditional: true, reason: 'Applicable based on freight forwarding structure (house BL issued by freight forwarder).' },
  { doc_type: 'mbl', title: 'Master Bill of Lading (MBL)', applicable_stage: 'BOOKING_CONFIRMED', is_required: false, is_conditional: true, reason: 'Applicable based on carrier and forwarding structure (master BL from shipping line).' },
  { doc_type: 'certificate_of_origin', title: 'Certificate of Origin', applicable_stage: 'SHIPMENT_EXECUTION', is_required: false, is_conditional: true, reason: 'May be needed for preferential import duty. Confirm with the customer.' },
  { doc_type: 'air_waybill', title: 'Air Waybill (HAWB/MAWB)', applicable_stage: 'SHIPMENT_EXECUTION', is_required: false, is_conditional: true, reason: 'Applicable only for air freight shipments at execution stage.' },
];

const PRIORITY = { APPROVED: 5, UNDER_REVIEW: 4, UPLOADED: 3, REQUESTED: 2, REJECTED: 1, MISSING: 0 };
// Allowed status changes, as on the server (ValidateStatusTransition).
const TRANSITIONS = {
  MISSING: ['REQUESTED', 'UPLOADED'],
  REQUESTED: ['UPLOADED', 'NOT_REQUIRED'],
  UPLOADED: ['UNDER_REVIEW', 'APPROVED', 'REJECTED'],
  UNDER_REVIEW: ['APPROVED', 'REJECTED', 'UPLOADED'],
  APPROVED: ['EXPIRED', 'UNDER_REVIEW'],
  REJECTED: ['UPLOADED', 'REQUESTED'],
  EXPIRED: ['UPLOADED', 'REQUESTED'],
  NOT_REQUIRED: ['REQUESTED', 'UPLOADED'],
};
export function canChangeDocStatus(from, to) {
  const a = String(from || 'MISSING').toUpperCase();
  const b = String(to || '').toUpperCase();
  return a === b || (TRANSITIONS[a] || []).includes(b);
}

export const normalizeDocType = (t) => String(t || '').trim().toLowerCase().replace(/[\s-]+/g, '_');

function requirementStatus(req, doc) {
  if (!doc) return req.is_required ? 'MISSING' : 'NOT_APPLICABLE';
  if (doc.status === 'UPLOADED') return 'UNDER_REVIEW';
  return doc.status;
}

export function buildRfqDocuments(allDocs) {
  const byType = {};
  for (const d of allDocs) {
    const t = normalizeDocType(d.document_type);
    if (!byType[t] || (PRIORITY[d.status] ?? 0) > (PRIORITY[byType[t].status] ?? 0)) byType[t] = d;
  }
  const current = [];
  const conditional = [];
  const future = [];
  const n = { req: 0, received: 0, missing: 0, review: 0, approved: 0, rejected: 0 };
  for (const req of REQUIREMENTS) {
    const doc = byType[req.doc_type];
    const res = { ...req, status: requirementStatus(req, doc) };
    if (doc) {
      Object.assign(res, {
        document_id: doc.id, document_status: doc.status, file_name: doc.file_name, file_url: doc.file_url,
        uploaded_at: doc.uploaded_at, reviewed_at: doc.reviewed_at, document_record: doc,
      });
    }
    const early = req.applicable_stage === 'RFQ_STAGE' || req.applicable_stage === 'QUOTATION_STAGE';
    if (!early) future.push(res);
    else if (req.is_conditional) conditional.push(res);
    else current.push(res);

    const st = doc?.status;
    if (req.is_required && early) {
      n.req++;
      if (st === 'APPROVED') { n.received++; n.approved++; }
      else if (st === 'UNDER_REVIEW' || st === 'UPLOADED') n.review++;
      else if (st === 'REJECTED') { n.rejected++; n.missing++; }
      else n.missing++;
    } else if (st === 'APPROVED') n.approved++;
    else if (st === 'UNDER_REVIEW' || st === 'UPLOADED') n.review++;
    else if (st === 'REJECTED') n.rejected++;
  }
  return {
    summary: {
      total_documents: allDocs.length, required_documents: n.req, received_documents: n.received,
      missing_documents: n.missing, under_review_documents: n.review, approved_documents: n.approved,
      rejected_documents: n.rejected, future_stage_documents: future.length,
      readiness_percentage: n.req ? Math.min(100, Math.floor((n.received / n.req) * 100)) : 100,
    },
    current_stage_documents: current,
    conditional_documents: conditional,
    future_stage_documents: future,
    all_documents: allDocs,
  };
}
