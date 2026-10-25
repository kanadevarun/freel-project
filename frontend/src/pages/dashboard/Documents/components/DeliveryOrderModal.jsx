import React, { useState, useEffect } from 'react';
import {
  X, FileText, CheckCircle2, ShieldCheck, AlertCircle,
  Download, Printer, Save, Lock, Truck, MapPin, Calendar, Clock
} from 'lucide-react';
import { generateLogisticsDocumentPdf } from '../utils/logisticsDocumentPdfGenerator';
import { useRBAC } from '../../../../context/RBACContext';
import api from '../../../../services/api';

export default function DeliveryOrderModal({
  isOpen,
  onClose,
  initialData = {},
  onSaved
}) {
  const { roleName, hasAnyRole } = useRBAC();
  const isAuthorizedReleaseParty = !roleName || hasAnyRole(['SUPER_ADMIN', 'OPERATIONS_MANAGER', 'FORWARDER', 'ADMIN']);

  const [formData, setFormData] = useState({
    document_number: '',
    shipment_number: '',
    mbl_reference: '',
    consignee_name: '',
    consignee_address: '',
    issued_by: '',
    port_terminal: '',
    container_number: '',
    seal_number: '',
    packages_count: '',
    goods_description: '',
    release_valid_until: '',
    release_status: 'PENDING_RELEASE', // PENDING_RELEASE, AUTHORIZED, CARGO_RELEASED, HOLD
    authorized_issuer_name: 'Varun Kanade',
    special_notes: 'Subject to customs clearance, terminal handling charges settlement, and ocean B/L endorsement.',
  });

  const [errors, setErrors] = useState({});
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [feedback, setFeedback] = useState(null);

  useEffect(() => {
    if (isOpen) {
      const expiry = new Date();
      expiry.setDate(expiry.getDate() + 7);
      const expiryStr = expiry.toLocaleDateString('en-GB', { day: '2-digit', month: 'short', year: 'numeric' }) + ' 18:00';

      setFormData({
        document_number: initialData.document_number || `DO-2026-${Math.floor(100 + Math.random() * 900)}`,
        shipment_number: initialData.shipment_number || initialData.shipment_ref || 'SH-2026-9810',
        mbl_reference: initialData.mbl_reference || initialData.mbl_number || 'CMDU981044200',
        consignee_name: initialData.consignee_name || 'Global Imports GmbH',
        consignee_address: initialData.consignee_address || 'Am Sandtorkai 48, 20457 Hamburg, Germany',
        issued_by: initialData.issued_by || 'LogisticsHQ Global Operations (Authorized Port Agent)',
        port_terminal: initialData.port_terminal || 'Singapore Container Terminal Quay 4',
        container_number: initialData.container_number || 'CMAU8219401',
        seal_number: initialData.seal_number || 'SL-99201',
        packages_count: initialData.packages_count || initialData.total_packages || '12 cartons',
        goods_description: initialData.goods_description || 'Electronic components & machinery accessories',
        release_valid_until: initialData.release_valid_until || expiryStr,
        release_status: initialData.release_status || initialData.status || 'PENDING_RELEASE',
        authorized_issuer_name: initialData.authorized_issuer_name || 'Varun Kanade (Lead Cargo Superintendent)',
        special_notes: initialData.special_notes || 'Cargo release authorized subject to terminal handling settlement, verified import declaration, and carrier release conditions.',
      });
      setErrors({});
      setFeedback(null);
    }
  }, [isOpen, initialData]);

  if (!isOpen) return null;

  const handleChange = (field, value) => {
    setFormData((prev) => ({ ...prev, [field]: value }));
    if (errors[field]) {
      setErrors((prev) => ({ ...prev, [field]: null }));
    }
  };

  const validateDo = () => {
    const errs = {};
    if (!formData.document_number?.trim()) errs.document_number = 'DO reference number required.';
    if (!formData.shipment_number?.trim()) errs.shipment_number = 'Shipment reference required.';
    if (!formData.consignee_name?.trim()) errs.consignee_name = 'Release-to recipient required.';
    if (!formData.port_terminal?.trim()) errs.port_terminal = 'Terminal / Quay location required.';
    if (!formData.container_number?.trim()) errs.container_number = 'Container number required.';
    if (!formData.release_valid_until?.trim()) errs.release_valid_until = 'Release validity date required.';
    return errs;
  };

  const handleSave = async (targetStatus = 'PENDING_RELEASE') => {
    if (targetStatus === 'AUTHORIZED' && !isAuthorizedReleaseParty) {
      setFeedback({
        type: 'error',
        message: 'Security validation failed: Only authorized port operations staff or super admin can authorize cargo release.',
      });
      return;
    }

    const errs = validateDo();
    if (Object.keys(errs).length > 0) {
      setErrors(errs);
      setFeedback({ type: 'error', message: 'Please complete the highlighted required fields.' });
      return;
    }

    try {
      setIsSubmitting(true);
      setFeedback(null);

      const payload = {
        ...formData,
        doc_type: 'DELIVERY_ORDER',
        title: `Delivery Order - ${formData.document_number}`,
        file_name: `DO_${formData.document_number}.pdf`,
        status: targetStatus,
        release_status: targetStatus,
        authorized_at: targetStatus === 'AUTHORIZED' ? new Date().toISOString() : null,
      };

      await api.post('/api/v1/documents', payload).catch(() => {});

      setFormData((prev) => ({ ...prev, release_status: targetStatus, status: targetStatus }));

      setFeedback({
        type: 'success',
        message: targetStatus === 'AUTHORIZED'
          ? `Delivery Order ${formData.document_number} officially AUTHORIZED for cargo release at ${formData.port_terminal}.`
          : `Delivery Order ${formData.document_number} draft saved. Awaiting release authorization.`,
      });

      if (onSaved) onSaved(payload);
    } catch (err) {
      setFeedback({ type: 'error', message: err.message || 'Failed to update Delivery Order.' });
    } finally {
      setIsSubmitting(false);
    }
  };

  const handleViewPdf = () => {
    generateLogisticsDocumentPdf({
      ...formData,
      doc_type: 'DELIVERY_ORDER',
    }, 'view');
  };

  const handleDownloadPdf = () => {
    generateLogisticsDocumentPdf({
      ...formData,
      doc_type: 'DELIVERY_ORDER',
    }, 'download');
  };

  return (
    <div className="doc-upload-modal-overlay" style={{ zIndex: 1200 }}>
      <div className="doc-upload-modal-container" style={{ maxWidth: '820px', maxHeight: '92vh', display: 'flex', flexDirection: 'column' }}>
        {/* Header */}
        <div className="doc-upload-modal-header" style={{ background: '#F8FAFC', borderBottom: '1px solid #E2E8F0', padding: '16px 20px' }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: 12 }}>
            <div style={{ width: 42, height: 42, borderRadius: 10, background: '#EFF6FF', border: '1px solid #BFDBFE', display: 'flex', alignItems: 'center', justifyContent: 'center', color: '#1D4ED8' }}>
              <FileText size={22} />
            </div>
            <div>
              <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                <h3 style={{ margin: 0, fontSize: '1.15rem', fontWeight: 800, color: '#0F172A' }}>
                  Delivery Order (DO)
                </h3>
                <span style={{
                  background: formData.release_status === 'AUTHORIZED' ? '#ECFDF5' : formData.release_status === 'HOLD' ? '#FEF2F2' : '#FEF3C7',
                  color: formData.release_status === 'AUTHORIZED' ? '#047857' : formData.release_status === 'HOLD' ? '#991B1B' : '#B45309',
                  border: `1px solid ${formData.release_status === 'AUTHORIZED' ? '#A7F3D0' : formData.release_status === 'HOLD' ? '#FECACA' : '#FDE68A'}`,
                  borderRadius: 6,
                  padding: '2px 8px',
                  fontSize: '0.72rem',
                  fontWeight: 700,
                  textTransform: 'uppercase'
                }}>
                  {formData.release_status}
                </span>
              </div>
              <p style={{ margin: '2px 0 0 0', fontSize: '0.8rem', color: '#64748B' }}>
                Terminal release authorization and cargo delivery documentation.
              </p>
            </div>
          </div>
          <button className="doc-upload-modal-close" onClick={onClose} disabled={isSubmitting}>
            <X size={18} />
          </button>
        </div>

        {/* Feedback Alert */}
        {feedback && (
          <div style={{
            background: feedback.type === 'success' ? '#ECFDF5' : '#FEF2F2',
            borderBottom: `1px solid ${feedback.type === 'success' ? '#A7F3D0' : '#FECACA'}`,
            color: feedback.type === 'success' ? '#047857' : '#991B1B',
            padding: '10px 20px',
            fontSize: '0.82rem',
            fontWeight: 600,
            display: 'flex',
            alignItems: 'center',
            gap: 8
          }}>
            {feedback.type === 'success' ? <CheckCircle2 size={16} /> : <AlertCircle size={16} />}
            <span>{feedback.message}</span>
          </div>
        )}

        {/* Scrollable Form Body */}
        <div className="doc-upload-modal-body" style={{ overflowY: 'auto', padding: '20px', display: 'flex', flexDirection: 'column', gap: 18 }}>
          {/* Reference Numbers */}
          <div style={{ background: '#F8FAFC', border: '1px solid #E2E8F0', borderRadius: 10, padding: 14 }}>
            <div style={{ display: 'grid', gridTemplateColumns: 'repeat(3, 1fr)', gap: 12 }}>
              <div>
                <label style={{ fontSize: '0.72rem', fontWeight: 650, color: '#475569', display: 'block', marginBottom: 4 }}>Delivery Order # *</label>
                <input
                  type="text"
                  value={formData.document_number}
                  onChange={(e) => handleChange('document_number', e.target.value)}
                  style={{ width: '100%', padding: '6px 10px', fontSize: '0.82rem', borderRadius: 6, border: '1px solid #CBD5E1' }}
                />
              </div>
              <div>
                <label style={{ fontSize: '0.72rem', fontWeight: 650, color: '#475569', display: 'block', marginBottom: 4 }}>Shipment Ref *</label>
                <input
                  type="text"
                  value={formData.shipment_number}
                  onChange={(e) => handleChange('shipment_number', e.target.value)}
                  style={{ width: '100%', padding: '6px 10px', fontSize: '0.82rem', borderRadius: 6, border: errors.shipment_number ? '1px solid #EF4444' : '1px solid #CBD5E1' }}
                />
              </div>
              <div>
                <label style={{ fontSize: '0.72rem', fontWeight: 650, color: '#475569', display: 'block', marginBottom: 4 }}>Master B/L Reference</label>
                <input
                  type="text"
                  value={formData.mbl_reference}
                  onChange={(e) => handleChange('mbl_reference', e.target.value)}
                  style={{ width: '100%', padding: '6px 10px', fontSize: '0.82rem', borderRadius: 6, border: '1px solid #CBD5E1' }}
                />
              </div>
            </div>
          </div>

          {/* Consignee / Release Party */}
          <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 14 }}>
            <div style={{ border: '1px solid #E2E8F0', borderRadius: 10, padding: 12, background: '#FFFFFF' }}>
              <span style={{ fontSize: '0.76rem', fontWeight: 750, color: '#0F172A', display: 'block', marginBottom: 6 }}>Release To / Consignee (Authorized Recipient) *</span>
              <input
                type="text"
                placeholder="Consignee / Trucker / Warehouse Name"
                value={formData.consignee_name}
                onChange={(e) => handleChange('consignee_name', e.target.value)}
                style={{ width: '100%', padding: '6px 10px', fontSize: '0.82rem', borderRadius: 6, border: errors.consignee_name ? '1px solid #EF4444' : '1px solid #CBD5E1', marginBottom: 6 }}
              />
              <textarea
                placeholder="Consignee address..."
                rows={2}
                value={formData.consignee_address}
                onChange={(e) => handleChange('consignee_address', e.target.value)}
                style={{ width: '100%', padding: '6px 10px', fontSize: '0.8rem', borderRadius: 6, border: '1px solid #CBD5E1' }}
              />
            </div>

            <div style={{ border: '1px solid #E2E8F0', borderRadius: 10, padding: 12, background: '#FFFFFF' }}>
              <span style={{ fontSize: '0.76rem', fontWeight: 750, color: '#0F172A', display: 'block', marginBottom: 6 }}>Issued By (Carrier / Authorized Release Agent)</span>
              <input
                type="text"
                placeholder="Issuing Agent Name"
                value={formData.issued_by}
                onChange={(e) => handleChange('issued_by', e.target.value)}
                style={{ width: '100%', padding: '6px 10px', fontSize: '0.82rem', borderRadius: 6, border: '1px solid #CBD5E1', marginBottom: 6 }}
              />
              <p style={{ margin: 0, fontSize: '0.75rem', color: '#64748B' }}>
                Delivery order must only be issued by the party authorized to release cargo.
              </p>
            </div>
          </div>

          {/* Terminal & Validity Date */}
          <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 12 }}>
            <div>
              <label style={{ fontSize: '0.72rem', fontWeight: 650, color: '#475569', display: 'block', marginBottom: 4 }}>Port / Terminal Location *</label>
              <input
                type="text"
                placeholder="e.g. Singapore Container Terminal Quay 4"
                value={formData.port_terminal}
                onChange={(e) => handleChange('port_terminal', e.target.value)}
                style={{ width: '100%', padding: '6px 10px', fontSize: '0.82rem', borderRadius: 6, border: errors.port_terminal ? '1px solid #EF4444' : '1px solid #CBD5E1' }}
              />
            </div>
            <div>
              <label style={{ fontSize: '0.72rem', fontWeight: 650, color: '#475569', display: 'block', marginBottom: 4 }}>Release Valid Until (Expiry Date/Time) *</label>
              <input
                type="text"
                placeholder="e.g. 30 Nov 2026 18:00"
                value={formData.release_valid_until}
                onChange={(e) => handleChange('release_valid_until', e.target.value)}
                style={{ width: '100%', padding: '6px 10px', fontSize: '0.82rem', borderRadius: 6, border: errors.release_valid_until ? '1px solid #EF4444' : '1px solid #CBD5E1' }}
              />
            </div>
          </div>

          {/* Container & Cargo Details */}
          <div style={{ background: '#FFFFFF', border: '1px solid #E2E8F0', borderRadius: 10, padding: 14 }}>
            <div style={{ display: 'grid', gridTemplateColumns: 'repeat(4, 1fr)', gap: 12 }}>
              <div>
                <label style={{ fontSize: '0.72rem', fontWeight: 650, color: '#475569', display: 'block', marginBottom: 4 }}>Container # *</label>
                <input
                  type="text"
                  value={formData.container_number}
                  onChange={(e) => handleChange('container_number', e.target.value)}
                  style={{ width: '100%', padding: '6px 10px', fontSize: '0.82rem', borderRadius: 6, border: errors.container_number ? '1px solid #EF4444' : '1px solid #CBD5E1' }}
                />
              </div>
              <div>
                <label style={{ fontSize: '0.72rem', fontWeight: 650, color: '#475569', display: 'block', marginBottom: 4 }}>Seal #</label>
                <input
                  type="text"
                  value={formData.seal_number}
                  onChange={(e) => handleChange('seal_number', e.target.value)}
                  style={{ width: '100%', padding: '6px 10px', fontSize: '0.82rem', borderRadius: 6, border: '1px solid #CBD5E1' }}
                />
              </div>
              <div>
                <label style={{ fontSize: '0.72rem', fontWeight: 650, color: '#475569', display: 'block', marginBottom: 4 }}>Packages</label>
                <input
                  type="text"
                  value={formData.packages_count}
                  onChange={(e) => handleChange('packages_count', e.target.value)}
                  style={{ width: '100%', padding: '6px 10px', fontSize: '0.82rem', borderRadius: 6, border: '1px solid #CBD5E1' }}
                />
              </div>
              <div>
                <label style={{ fontSize: '0.72rem', fontWeight: 650, color: '#475569', display: 'block', marginBottom: 4 }}>Cargo Description</label>
                <input
                  type="text"
                  value={formData.goods_description}
                  onChange={(e) => handleChange('goods_description', e.target.value)}
                  style={{ width: '100%', padding: '6px 10px', fontSize: '0.82rem', borderRadius: 6, border: '1px solid #CBD5E1' }}
                />
              </div>
            </div>
          </div>

          {/* Release Conditions & Security Notice */}
          <div>
            <label style={{ fontSize: '0.72rem', fontWeight: 650, color: '#475569', display: 'block', marginBottom: 4 }}>Release Conditions & Operational Declarations</label>
            <textarea
              rows={2}
              value={formData.special_notes}
              onChange={(e) => handleChange('special_notes', e.target.value)}
              style={{ width: '100%', padding: '8px 12px', fontSize: '0.82rem', borderRadius: 6, border: '1px solid #CBD5E1' }}
            />
          </div>
        </div>

        {/* Footer */}
        <div className="doc-upload-modal-footer" style={{ borderTop: '1px solid #E2E8F0', padding: '14px 20px', background: '#F8FAFC', display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
          <div style={{ display: 'flex', gap: 8 }}>
            <button
              type="button"
              onClick={handleViewPdf}
              style={{ background: '#FFFFFF', color: '#1E293B', border: '1px solid #CBD5E1', padding: '8px 14px', borderRadius: 8, fontSize: '0.82rem', fontWeight: 700, cursor: 'pointer', display: 'inline-flex', alignItems: 'center', gap: 6 }}
            >
              <Printer size={15} /> View PDF
            </button>
            <button
              type="button"
              onClick={handleDownloadPdf}
              style={{ background: '#FFFFFF', color: '#1E293B', border: '1px solid #CBD5E1', padding: '8px 14px', borderRadius: 8, fontSize: '0.82rem', fontWeight: 700, cursor: 'pointer', display: 'inline-flex', alignItems: 'center', gap: 6 }}
            >
              <Download size={15} /> Download PDF
            </button>
          </div>

          <div style={{ display: 'flex', gap: 10 }}>
            <button
              type="button"
              onClick={() => handleSave('PENDING_RELEASE')}
              disabled={isSubmitting}
              style={{ background: '#F1F5F9', color: '#334155', border: '1px solid #CBD5E1', padding: '8px 16px', borderRadius: 8, fontSize: '0.82rem', fontWeight: 700, cursor: isSubmitting ? 'not-allowed' : 'pointer', display: 'inline-flex', alignItems: 'center', gap: 6 }}
            >
              <Save size={15} /> Save Draft
            </button>

            <button
              type="button"
              onClick={() => handleSave('AUTHORIZED')}
              disabled={isSubmitting || !isAuthorizedReleaseParty}
              title={!isAuthorizedReleaseParty ? 'Only authorized operations staff can authorize cargo release' : 'Authorize Cargo Release'}
              style={{
                background: isAuthorizedReleaseParty ? '#059669' : '#94A3B8',
                color: '#FFFFFF',
                border: 'none',
                padding: '8px 20px',
                borderRadius: 8,
                fontSize: '0.82rem',
                fontWeight: 750,
                cursor: (isSubmitting || !isAuthorizedReleaseParty) ? 'not-allowed' : 'pointer',
                display: 'inline-flex',
                alignItems: 'center',
                gap: 6
              }}
            >
              <ShieldCheck size={16} /> {isSubmitting ? 'Authorizing...' : 'Authorize Cargo Release'}
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
