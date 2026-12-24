// Shipment document checklist for demo mode, in the server's shape and with
// its rules (backend/internal/shipments/document_compliance_engine.go). Demo
// mode used to return a plain list, which the page ignored, so demo shipments
// never showed their documents and the checklist always read "compliant".

const REQUIREMENTS = [
  { doc_type: 'MBL', name: 'Master Bill of Lading (MBL) / Waybill', category: 'TRANSPORT', requirement_level: 'CRITICAL', reason: 'Authoritative carrier title and release document required for transit execution' },
  { doc_type: 'COMMERCIAL_INVOICE', name: 'Commercial Invoice', category: 'COMMERCIAL', requirement_level: 'CRITICAL', reason: 'Mandatory for customs valuation, import duties, and financial reconciliation' },
  { doc_type: 'PACKING_LIST', name: 'Packing List', category: 'COMMERCIAL', requirement_level: 'REQUIRED', reason: 'Required for physical container inspection, destination tally, and delivery' },
  { doc_type: 'CUSTOMS_DECLARATION', name: 'Customs Declaration / Entry', category: 'CUSTOMS', requirement_level: 'REQUIRED', reason: 'Required for border agency compliance and customs clearance release' },
  { doc_type: 'CERTIFICATE_OF_ORIGIN', name: 'Certificate of Origin', category: 'COMMERCIAL', requirement_level: 'OPTIONAL', reason: 'Required if preferential tariff or FTA duty concessions apply' },
  { doc_type: 'INSURANCE_CERTIFICATE', name: 'Cargo Insurance Certificate', category: 'INSURANCE', requirement_level: 'OPTIONAL', reason: 'Verifies marine cargo coverage and risk policy terms' },
];

const TYPE_ALIASES = {
  MASTER_BL: 'MBL', MASTER_BILL_OF_LADING: 'MBL', BILL_OF_LADING: 'MBL', BL: 'MBL', OBL: 'MBL',
  INVOICE: 'COMMERCIAL_INVOICE', CI: 'COMMERCIAL_INVOICE',
  PL: 'PACKING_LIST',
  CUSTOMS_ENTRY: 'CUSTOMS_DECLARATION', BILL_OF_ENTRY: 'CUSTOMS_DECLARATION', SHIPPING_BILL: 'CUSTOMS_DECLARATION',
  COO: 'CERTIFICATE_OF_ORIGIN',
  INSURANCE: 'INSURANCE_CERTIFICATE', INSURANCE_CERT: 'INSURANCE_CERTIFICATE',
};

export function normalizeShipmentDocType(raw) {
  const t = String(raw || '').trim().toUpperCase().replace(/[\s-]+/g, '_');
  return TYPE_ALIASES[t] || t;
}

// Both status vocabularies count the same way, as on the server.
export function checklistStatus(raw) {
  const st = String(raw || '').trim().toUpperCase();
  if (st === 'PENDING_VERIFICATION' || st === 'PENDING_APPROVAL') return 'UNDER_REVIEW';
  if (st === 'VERIFIED') return 'APPROVED';
  if (st === 'REQUIRES_ATTENTION') return 'REJECTED';
  return st;
}

const DAY = 24 * 60 * 60 * 1000;

function validity(expiresAt, now) {
  if (!expiresAt) return 'VALID';
  const t = new Date(expiresAt).getTime();
  if (Number.isNaN(t)) return 'VALID';
  if (t < now) return 'EXPIRED';
  if (t < now + 14 * DAY) return 'EXPIRING_SOON';
  return 'VALID';
}

export function buildShipmentDocuments(docs, now = Date.now()) {
  const byType = {};
  let available = 0;
  let underReview = 0;
  let approved = 0;
  let rejected = 0;
  let expired = 0;
  let expiringSoon = 0;
  const out = docs.map((d) => {
    let status = checklistStatus(d.status);
    const v = validity(d.expires_at, now);
    if (v === 'EXPIRED' && status !== 'REJECTED') {
      status = 'EXPIRED';
      expired++;
    } else if (v === 'EXPIRING_SOON' && status !== 'REJECTED') {
      expiringSoon++;
    }
    if (status === 'APPROVED') { approved++; available++; }
    else if (status === 'UNDER_REVIEW') { underReview++; available++; }
    else if (status === 'UPLOADED') available++;
    else if (status === 'REJECTED') rejected++;
    const doc = { ...d, validity_status: v, status: status === 'EXPIRED' ? 'EXPIRED' : d.status };
    const t = normalizeShipmentDocType(d.doc_type || d.type);
    (byType[t] = byType[t] || []).push({ ...doc, _st: status });
    return doc;
  });

  let missingRequired = 0;
  let criticalMissing = false;
  let criticalRejected = false;
  let requiredMissing = false;
  let blocker = '';
  const missingDocuments = REQUIREMENTS.map((req) => {
    const existing = byType[req.doc_type] || [];
    let current = 'MISSING';
    let valid = false;
    for (const d of existing) {
      if (d._st === 'REJECTED') current = 'REJECTED';
      else if (d._st === 'EXPIRED') current = 'EXPIRED';
      else if (d._st === 'APPROVED') { valid = true; current = 'APPROVED'; }
      else if (d._st === 'UNDER_REVIEW' || d._st === 'UPLOADED') {
        valid = true;
        if (current !== 'APPROVED') current = d._st;
      }
    }
    const isMissing = !valid;
    if (isMissing && req.requirement_level !== 'OPTIONAL') {
      missingRequired++;
      if (req.requirement_level === 'CRITICAL') {
        criticalMissing = true;
        if (current === 'REJECTED') {
          criticalRejected = true;
          blocker = `Critical requirement '${req.name}' was rejected`;
        } else if (!blocker) {
          blocker = `Critical requirement '${req.name}' is missing`;
        }
      } else {
        requiredMissing = true;
      }
    }
    return { ...req, is_missing: isMissing, status: current };
  });

  let state = 'COMPLIANT';
  if (criticalRejected || expired > 0) {
    state = 'BLOCKED';
    if (!blocker && expired > 0) blocker = `${expired} operational document(s) have expired`;
  } else if (criticalMissing || requiredMissing) {
    state = 'ATTENTION_REQUIRED';
    if (!blocker) blocker = `${missingRequired} required document(s) missing`;
  } else if (expiringSoon > 0 || underReview > 0) {
    state = 'AT_RISK';
    if (!blocker && expiringSoon > 0) blocker = `${expiringSoon} document(s) expiring soon`;
  }

  return {
    documents: out,
    compliance_summary: {
      total_required: 4,
      available,
      missing: missingRequired,
      under_review: underReview,
      approved,
      rejected,
      expired,
      expiring_soon: expiringSoon,
      compliance_state: state,
      blocker_reason: blocker,
      missing_documents: missingDocuments,
    },
    discrepancies: [],
  };
}
