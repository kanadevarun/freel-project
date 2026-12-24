import { describe, it, expect } from 'vitest';
import { buildShipmentDocuments, checklistStatus } from '../../services/demoShipmentDocuments';
import { buildRfqDocuments, canChangeDocStatus } from '../../services/demoRfqDocuments';

describe('demo shipment document checklist', () => {
  it('reads both status vocabularies like the server', () => {
    expect(checklistStatus('PENDING_VERIFICATION')).toBe('UNDER_REVIEW');
    expect(checklistStatus('PENDING_APPROVAL')).toBe('UNDER_REVIEW');
    expect(checklistStatus('VERIFIED')).toBe('APPROVED');
    expect(checklistStatus('REQUIRES_ATTENTION')).toBe('REJECTED');
  });

  it('counts only required documents as missing and reports the state', () => {
    const out = buildShipmentDocuments([
      { id: 1, doc_type: 'MBL', status: 'VERIFIED' },
      { id: 2, doc_type: 'COMMERCIAL_INVOICE', status: 'PENDING_VERIFICATION' },
    ]);
    const c = out.compliance_summary;
    expect(c.missing).toBe(2); // packing list + customs declaration; optional ones don't count
    expect(c.approved).toBe(1);
    expect(c.under_review).toBe(1);
    expect(c.compliance_state).toBe('ATTENTION_REQUIRED');
    expect(out.documents).toHaveLength(2);
  });

  it('is compliant only when every required document is in', () => {
    const now = Date.parse('2026-12-24T00:00:00Z');
    const docs = ['MBL', 'COMMERCIAL_INVOICE', 'PACKING_LIST', 'CUSTOMS_DECLARATION'].map((t, i) => ({ id: i, doc_type: t, status: 'APPROVED' }));
    expect(buildShipmentDocuments(docs, now).compliance_summary.compliance_state).toBe('COMPLIANT');
    docs[0].expires_at = '2026-12-01T00:00:00Z';
    expect(buildShipmentDocuments(docs, now).compliance_summary.compliance_state).toBe('BLOCKED');
  });
});

describe('demo RFQ document checklist', () => {
  it('ticks a required document once it is approved', () => {
    const before = buildRfqDocuments([]);
    expect(before.summary.missing_documents).toBe(2);
    expect(before.summary.readiness_percentage).toBe(0);
    const after = buildRfqDocuments([
      { id: 1, document_type: 'COMMERCIAL_INVOICE', status: 'APPROVED' },
      { id: 2, document_type: 'PACKING_LIST', status: 'UPLOADED' },
    ]);
    expect(after.summary.received_documents).toBe(1);
    expect(after.summary.under_review_documents).toBe(1);
    expect(after.summary.readiness_percentage).toBe(50);
    expect(after.current_stage_documents.find((d) => d.doc_type === 'packing_list').status).toBe('UNDER_REVIEW');
  });

  it('allows only the server status changes', () => {
    expect(canChangeDocStatus('UPLOADED', 'APPROVED')).toBe(true);
    expect(canChangeDocStatus('REQUESTED', 'APPROVED')).toBe(false);
    expect(canChangeDocStatus('APPROVED', 'REJECTED')).toBe(false);
  });
});
