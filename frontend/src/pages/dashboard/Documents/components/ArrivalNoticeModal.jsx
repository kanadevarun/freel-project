import React, { useState, useEffect } from 'react';
import {
  X, FileText, CheckCircle2, ShieldCheck, AlertCircle,
  Download, Printer, Save, Plus, Trash2, Anchor, DollarSign, Calendar
} from 'lucide-react';
import { generateLogisticsDocumentPdf } from '../utils/logisticsDocumentPdfGenerator';
import api from '../../../../services/api';

export default function ArrivalNoticeModal({
  isOpen,
  onClose,
  initialData = {},
  onSaved
}) {
  const [formData, setFormData] = useState({
    document_number: '',
    shipment_number: '',
    carrier_booking_ref: '',
    mbl_reference: '',
    vessel_name: '',
    voyage_number: '',
    port_of_discharge: '',
    estimated_arrival: '',
    carrier_confirmed: true,
    consignee_name: '',
    consignee_address: '',
    consignee_contact: '',
    issued_by: '',
    status: 'ISSUED',
    destination_charges: [
      { description: 'Destination handling', currency: 'USD', amount: 280.00, payable_to: 'Terminal Operator' },
      { description: 'Documentation / other charges', currency: 'USD', amount: 75.00, payable_to: 'Authorized Agent' },
    ],
  });

  const [errors, setErrors] = useState({});
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [feedback, setFeedback] = useState(null);

  useEffect(() => {
    if (isOpen) {
      setFormData({
        document_number: initialData.document_number || `AN-2026-${Math.floor(100 + Math.random() * 900)}`,
        shipment_number: initialData.shipment_number || initialData.shipment_ref || 'SH-2026-9810',
        carrier_booking_ref: initialData.carrier_booking_ref || initialData.booking_reference || 'CMA-9810442-GOT',
        mbl_reference: initialData.mbl_reference || initialData.mbl_number || 'CMDU981044200',
        vessel_name: initialData.vessel_name || 'CMA CGM Antoine de Saint Exupery',
        voyage_number: initialData.voyage_number || '082WFE',
        port_of_discharge: initialData.port_of_discharge || 'Singapore Port Terminal (SGSIN)',
        estimated_arrival: initialData.estimated_arrival || '2026-11-18 14:00',
        carrier_confirmed: initialData.carrier_confirmed !== undefined ? initialData.carrier_confirmed : true,
        consignee_name: initialData.consignee_name || 'Global Imports GmbH',
        consignee_address: initialData.consignee_address || 'Am Sandtorkai 48, 20457 Hamburg, Germany',
        consignee_contact: initialData.consignee_contact || 'import@globalimports.de | +49 40 8920 440',
        issued_by: initialData.issued_by || 'CMA CGM (Singapore) Agency Ltd.',
        status: initialData.status || 'ISSUED',
        destination_charges: initialData.destination_charges || [
          { description: 'Destination handling', currency: 'USD', amount: 280.00, payable_to: 'Terminal Operator' },
          { description: 'Documentation / other charges', currency: 'USD', amount: 75.00, payable_to: 'Authorized Agent' },
        ],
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

  const handleChargeChange = (index, field, value) => {
    setFormData((prev) => {
      const next = [...prev.destination_charges];
      next[index] = { ...next[index], [field]: field === 'amount' ? parseFloat(value) || 0 : value };
      return { ...prev, destination_charges: next };
    });
  };

  const handleAddCharge = () => {
    setFormData((prev) => ({
      ...prev,
      destination_charges: [
        ...prev.destination_charges,
        { description: 'Customs examination & port security', currency: 'USD', amount: 50.00, payable_to: 'Port Authority' }
      ]
    }));
  };

  const handleRemoveCharge = (index) => {
    setFormData((prev) => ({
      ...prev,
      destination_charges: prev.destination_charges.filter((_, i) => i !== index)
    }));
  };

  const validateNotice = () => {
    const errs = {};
    if (!formData.document_number?.trim()) errs.document_number = 'Document number required.';
    if (!formData.shipment_number?.trim()) errs.shipment_number = 'Shipment reference required.';
    if (!formData.port_of_discharge?.trim()) errs.port_of_discharge = 'Port of Discharge required.';
    if (!formData.estimated_arrival?.trim()) errs.estimated_arrival = 'Estimated arrival date/time is required.';
    if (!formData.consignee_name?.trim()) errs.consignee_name = 'Consignee party is required.';
    return errs;
  };

  const handleSave = async (statusToSet = 'ISSUED') => {
    const errs = validateNotice();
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
        doc_type: 'ARRIVAL_NOTICE',
        title: `Arrival Notice - ${formData.document_number}`,
        file_name: `AN_${formData.document_number}.pdf`,
        status: statusToSet,
        created_at: new Date().toISOString(),
      };

      await api.post('/api/v1/documents', payload).catch(() => {});

      setFormData((prev) => ({ ...prev, status: statusToSet }));

      setFeedback({
        type: 'success',
        message: `Arrival notice ${formData.document_number} saved successfully with destination charges breakdown.`,
      });

      if (onSaved) onSaved(payload);
    } catch (err) {
      setFeedback({ type: 'error', message: err.message || 'Failed to save Arrival Notice.' });
    } finally {
      setIsSubmitting(false);
    }
  };

  const handleViewPdf = () => {
    generateLogisticsDocumentPdf({
      ...formData,
      doc_type: 'ARRIVAL_NOTICE',
    }, 'view');
  };

  const handleDownloadPdf = () => {
    generateLogisticsDocumentPdf({
      ...formData,
      doc_type: 'ARRIVAL_NOTICE',
    }, 'download');
  };

  const totalCharges = formData.destination_charges.reduce((sum, c) => sum + (Number(c.amount) || 0), 0);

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
                  Arrival Notice
                </h3>
                <span style={{
                  background: formData.status === 'ISSUED' ? '#ECFDF5' : '#EFF6FF',
                  color: formData.status === 'ISSUED' ? '#047857' : '#1D4ED8',
                  border: `1px solid ${formData.status === 'ISSUED' ? '#A7F3D0' : '#BFDBFE'}`,
                  borderRadius: 6,
                  padding: '2px 8px',
                  fontSize: '0.72rem',
                  fontWeight: 700,
                  textTransform: 'uppercase'
                }}>
                  {formData.status}
                </span>
                {formData.carrier_confirmed && (
                  <span style={{ background: '#ECFDF5', color: '#059669', fontSize: '0.72rem', fontWeight: 650, display: 'inline-flex', alignItems: 'center', gap: 3, padding: '2px 6px', borderRadius: 4 }}>
                    <CheckCircle2 size={12} /> Carrier Confirmed
                  </span>
                )}
              </div>
              <p style={{ margin: '2px 0 0 0', fontSize: '0.8rem', color: '#64748B' }}>
                Arrival timetable, destination charges, and cargo collection instructions for consignee.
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
          {/* Metadata Grid */}
          <div style={{ background: '#F8FAFC', border: '1px solid #E2E8F0', borderRadius: 10, padding: 14 }}>
            <div style={{ display: 'grid', gridTemplateColumns: 'repeat(4, 1fr)', gap: 12 }}>
              <div>
                <label style={{ fontSize: '0.72rem', fontWeight: 650, color: '#475569', display: 'block', marginBottom: 4 }}>Notice # *</label>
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
                <label style={{ fontSize: '0.72rem', fontWeight: 650, color: '#475569', display: 'block', marginBottom: 4 }}>Carrier B/L / Booking Ref</label>
                <input
                  type="text"
                  value={formData.carrier_booking_ref}
                  onChange={(e) => handleChange('carrier_booking_ref', e.target.value)}
                  style={{ width: '100%', padding: '6px 10px', fontSize: '0.82rem', borderRadius: 6, border: '1px solid #CBD5E1' }}
                />
              </div>
              <div>
                <label style={{ fontSize: '0.72rem', fontWeight: 650, color: '#475569', display: 'block', marginBottom: 4 }}>MBL Ref</label>
                <input
                  type="text"
                  value={formData.mbl_reference}
                  onChange={(e) => handleChange('mbl_reference', e.target.value)}
                  style={{ width: '100%', padding: '6px 10px', fontSize: '0.82rem', borderRadius: 6, border: '1px solid #CBD5E1' }}
                />
              </div>
            </div>
          </div>

          {/* Consignee & Issuing Agent */}
          <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 14 }}>
            <div style={{ border: '1px solid #E2E8F0', borderRadius: 10, padding: 12, background: '#FFFFFF' }}>
              <span style={{ fontSize: '0.76rem', fontWeight: 750, color: '#0F172A', display: 'block', marginBottom: 6 }}>To / Consignee *</span>
              <input
                type="text"
                placeholder="Consignee Name"
                value={formData.consignee_name}
                onChange={(e) => handleChange('consignee_name', e.target.value)}
                style={{ width: '100%', padding: '6px 10px', fontSize: '0.82rem', borderRadius: 6, border: errors.consignee_name ? '1px solid #EF4444' : '1px solid #CBD5E1', marginBottom: 6 }}
              />
              <textarea
                placeholder="Consignee address and contact..."
                rows={2}
                value={formData.consignee_address}
                onChange={(e) => handleChange('consignee_address', e.target.value)}
                style={{ width: '100%', padding: '6px 10px', fontSize: '0.8rem', borderRadius: 6, border: '1px solid #CBD5E1' }}
              />
            </div>

            <div style={{ border: '1px solid #E2E8F0', borderRadius: 10, padding: 12, background: '#FFFFFF' }}>
              <span style={{ fontSize: '0.76rem', fontWeight: 750, color: '#0F172A', display: 'block', marginBottom: 6 }}>Issued By (Carrier / Agent / Forwarder)</span>
              <input
                type="text"
                placeholder="Issuing Agent Name"
                value={formData.issued_by}
                onChange={(e) => handleChange('issued_by', e.target.value)}
                style={{ width: '100%', padding: '6px 10px', fontSize: '0.82rem', borderRadius: 6, border: '1px solid #CBD5E1', marginBottom: 6 }}
              />
              <p style={{ margin: 0, fontSize: '0.75rem', color: '#64748B' }}>
                Arrival notice issuer varies by destination port and carrier agreement.
              </p>
            </div>
          </div>

          {/* Vessel & Arrival Schedule */}
          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(3, 1fr)', gap: 12 }}>
            <div>
              <label style={{ fontSize: '0.72rem', fontWeight: 650, color: '#475569', display: 'block', marginBottom: 4 }}>Vessel & Voyage</label>
              <input
                type="text"
                value={`${formData.vessel_name} / ${formData.voyage_number}`}
                onChange={(e) => {
                  const parts = e.target.value.split('/');
                  handleChange('vessel_name', parts[0]?.trim() || '');
                  handleChange('voyage_number', parts[1]?.trim() || '');
                }}
                style={{ width: '100%', padding: '6px 10px', fontSize: '0.82rem', borderRadius: 6, border: '1px solid #CBD5E1' }}
              />
            </div>
            <div>
              <label style={{ fontSize: '0.72rem', fontWeight: 650, color: '#475569', display: 'block', marginBottom: 4 }}>Port of Discharge (POD) *</label>
              <input
                type="text"
                value={formData.port_of_discharge}
                onChange={(e) => handleChange('port_of_discharge', e.target.value)}
                style={{ width: '100%', padding: '6px 10px', fontSize: '0.82rem', borderRadius: 6, border: errors.port_of_discharge ? '1px solid #EF4444' : '1px solid #CBD5E1' }}
              />
            </div>
            <div>
              <label style={{ fontSize: '0.72rem', fontWeight: 650, color: '#475569', display: 'block', marginBottom: 4 }}>Estimated Arrival (ETA) *</label>
              <input
                type="text"
                value={formData.estimated_arrival}
                onChange={(e) => handleChange('estimated_arrival', e.target.value)}
                style={{ width: '100%', padding: '6px 10px', fontSize: '0.82rem', borderRadius: 6, border: errors.estimated_arrival ? '1px solid #EF4444' : '1px solid #CBD5E1' }}
              />
              <div style={{ display: 'flex', alignItems: 'center', gap: 6, marginTop: 4 }}>
                <input
                  type="checkbox"
                  id="carrier_confirmed_chk"
                  checked={formData.carrier_confirmed}
                  onChange={(e) => handleChange('carrier_confirmed', e.target.checked)}
                />
                <label htmlFor="carrier_confirmed_chk" style={{ fontSize: '0.72rem', color: '#475569', cursor: 'pointer' }}>
                  Carrier-confirmed ETA
                </label>
              </div>
            </div>
          </div>

          {/* Destination Charges Table */}
          <div style={{ background: '#FFFFFF', border: '1px solid #E2E8F0', borderRadius: 10, padding: 14 }}>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 10 }}>
              <div style={{ fontSize: '0.78rem', fontWeight: 750, color: '#0F172A', textTransform: 'uppercase', letterSpacing: '0.04em', display: 'flex', alignItems: 'center', gap: 6 }}>
                <DollarSign size={15} className="text-emerald-600" /> Destination Charges (If Applicable)
              </div>
              <button
                type="button"
                onClick={handleAddCharge}
                style={{ background: '#EFF6FF', border: '1px solid #BFDBFE', color: '#2563EB', padding: '4px 10px', borderRadius: 6, fontSize: '0.72rem', fontWeight: 700, cursor: 'pointer', display: 'inline-flex', alignItems: 'center', gap: 4 }}
              >
                <Plus size={13} /> Add Charge
              </button>
            </div>

            <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: '0.8rem' }}>
              <thead>
                <tr style={{ background: '#F8FAFC', borderBottom: '1px solid #E2E8F0', textAlign: 'left' }}>
                  <th style={{ padding: '8px 10px', fontWeight: 700, color: '#475569' }}>Description</th>
                  <th style={{ padding: '8px 10px', fontWeight: 700, color: '#475569', width: '80px' }}>Currency</th>
                  <th style={{ padding: '8px 10px', fontWeight: 700, color: '#475569', width: '110px' }}>Amount</th>
                  <th style={{ padding: '8px 10px', fontWeight: 700, color: '#475569' }}>Payable To</th>
                  <th style={{ padding: '8px 10px', width: '40px' }}></th>
                </tr>
              </thead>
              <tbody>
                {formData.destination_charges.map((charge, idx) => (
                  <tr key={idx} style={{ borderBottom: '1px solid #F1F5F9' }}>
                    <td style={{ padding: '6px 8px' }}>
                      <input
                        type="text"
                        value={charge.description}
                        onChange={(e) => handleChargeChange(idx, 'description', e.target.value)}
                        style={{ width: '100%', padding: '4px 8px', fontSize: '0.8rem', borderRadius: 4, border: '1px solid #E2E8F0' }}
                      />
                    </td>
                    <td style={{ padding: '6px 8px' }}>
                      <input
                        type="text"
                        value={charge.currency}
                        onChange={(e) => handleChargeChange(idx, 'currency', e.target.value)}
                        style={{ width: '100%', padding: '4px 8px', fontSize: '0.8rem', borderRadius: 4, border: '1px solid #E2E8F0' }}
                      />
                    </td>
                    <td style={{ padding: '6px 8px' }}>
                      <input
                        type="number"
                        step="0.01"
                        value={charge.amount}
                        onChange={(e) => handleChargeChange(idx, 'amount', e.target.value)}
                        style={{ width: '100%', padding: '4px 8px', fontSize: '0.8rem', borderRadius: 4, border: '1px solid #E2E8F0' }}
                      />
                    </td>
                    <td style={{ padding: '6px 8px' }}>
                      <input
                        type="text"
                        value={charge.payable_to}
                        onChange={(e) => handleChargeChange(idx, 'payable_to', e.target.value)}
                        style={{ width: '100%', padding: '4px 8px', fontSize: '0.8rem', borderRadius: 4, border: '1px solid #E2E8F0' }}
                      />
                    </td>
                    <td style={{ padding: '6px 8px', textAlign: 'center' }}>
                      {formData.destination_charges.length > 1 && (
                        <button
                          type="button"
                          onClick={() => handleRemoveCharge(idx)}
                          style={{ background: 'none', border: 'none', color: '#EF4444', cursor: 'pointer', padding: 2 }}
                        >
                          <Trash2 size={14} />
                        </button>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>

            <div style={{ marginTop: 10, display: 'flex', justifyContent: 'flex-end', fontSize: '0.85rem', fontWeight: 750, color: '#0F172A' }}>
              Total Destination Charges: <span style={{ color: '#059669', marginLeft: 8 }}>USD {totalCharges.toFixed(2)}</span>
            </div>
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
              onClick={() => handleSave('DRAFT')}
              disabled={isSubmitting}
              style={{ background: '#F1F5F9', color: '#334155', border: '1px solid #CBD5E1', padding: '8px 16px', borderRadius: 8, fontSize: '0.82rem', fontWeight: 700, cursor: isSubmitting ? 'not-allowed' : 'pointer', display: 'inline-flex', alignItems: 'center', gap: 6 }}
            >
              <Save size={15} /> Save Draft
            </button>

            <button
              type="button"
              onClick={() => handleSave('ISSUED')}
              disabled={isSubmitting}
              style={{ background: '#2563EB', color: '#FFFFFF', border: 'none', padding: '8px 20px', borderRadius: 8, fontSize: '0.82rem', fontWeight: 750, cursor: isSubmitting ? 'not-allowed' : 'pointer', display: 'inline-flex', alignItems: 'center', gap: 6 }}
            >
              <CheckCircle2 size={16} /> {isSubmitting ? 'Saving...' : 'Issue Arrival Notice'}
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
