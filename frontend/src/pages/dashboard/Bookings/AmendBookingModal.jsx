import React, { useState, useEffect } from 'react';
import {
  X, FileEdit, AlertTriangle, CheckCircle2, RefreshCw,
  ArrowRight, ShieldCheck, Box, Calendar, FileText
} from 'lucide-react';
import bookingService from '../../../services/bookingService';

export default function AmendBookingModal({ isOpen, onClose, booking, cargoSummary, onSuccess }) {
  const [step, setStep] = useState(1); // 1 = Edit, 2 = Confirm Review
  const [quantity, setQuantity] = useState(1);
  const [cargoReadyDate, setCargoReadyDate] = useState('');
  const [commodity, setCommodity] = useState('');
  const [notes, setNotes] = useState('');
  const [isEquipmentSubstitutionAllowed, setIsEquipmentSubstitutionAllowed] = useState(false);
  const [declaredValue, setDeclaredValue] = useState('');
  const [declaredValueCurrency, setDeclaredValueCurrency] = useState('USD');
  const [confirmedByOperator, setConfirmedByOperator] = useState(false);

  const [loading, setLoading] = useState(false);
  const [error, setError] = useState(null);

  useEffect(() => {
    if (booking) {
      setQuantity(booking.container_count || cargoSummary?.items_count || 1);
      if (booking.etd) {
        setCargoReadyDate(new Date(booking.etd).toISOString().slice(0, 10));
      } else {
        setCargoReadyDate(new Date().toISOString().slice(0, 10));
      }
      setCommodity(booking.cargo_summary || cargoSummary?.commodity || 'Containerized General Cargo');
      setNotes(booking.special_instructions || '');
      setIsEquipmentSubstitutionAllowed(false);
      setStep(1);
      setError(null);
      setConfirmedByOperator(false);
    }
  }, [booking, cargoSummary, isOpen]);

  if (!isOpen || !booking) return null;

  const handleNextToConfirm = (e) => {
    e.preventDefault();
    if (quantity <= 0) {
      setError('Container quantity must be at least 1.');
      return;
    }
    setError(null);
    setStep(2);
  };

  const handleSubmitAmendment = async () => {
    if (!confirmedByOperator) {
      setError('Please check the confirmation box to authorize submitting this amendment.');
      return;
    }

    try {
      setLoading(true);
      setError(null);

      const payload = {
        quantity: parseInt(quantity, 10),
        commodity: commodity.trim() || undefined,
        notes: notes.trim() || undefined,
        is_equipment_substitution_allowed: Boolean(isEquipmentSubstitutionAllowed),
      };

      if (cargoReadyDate) {
        payload.cargo_ready_date = new Date(cargoReadyDate).toISOString();
      }

      if (declaredValue && parseFloat(declaredValue) > 0) {
        payload.declared_value = parseFloat(declaredValue);
        payload.declared_value_currency = declaredValueCurrency;
      }

      const res = await bookingService.amendCarrierBooking(booking.id, payload);
      if (onSuccess) {
        onSuccess(res?.data || res);
      }
      onClose();
    } catch (err) {
      console.error('Failed to submit amendment:', err);
      setError(err.response?.data?.error?.message || err.message || 'Failed to submit booking amendment to carrier.');
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="bookings-modal-overlay" role="dialog" aria-modal="true" data-testid="amend-booking-modal">
      <div className="bookings-modal-container" style={{ maxWidth: '640px' }}>
        {/* Header */}
        <div className="bookings-modal-header">
          <div className="modal-title-with-icon">
            <div className="modal-icon-badge" style={{ background: '#eff6ff', color: '#2563eb' }}>
              <FileEdit size={20} />
            </div>
            <div>
              <h2 className="modal-title">Amend Carrier Booking</h2>
              <p className="modal-subtitle">
                Transmit DCSA UpdateBooking (PUT) request to {booking.carrier_name || 'MSC'}. Original booking reference is strictly preserved.
              </p>
            </div>
          </div>
          <button type="button" className="btn-close-modal" onClick={onClose} disabled={loading}>
            <X size={18} />
          </button>
        </div>

        {error && (
          <div className="modal-error-banner" style={{ margin: '16px 24px 0' }}>
            <AlertTriangle size={16} />
            <span>{error}</span>
          </div>
        )}

        {/* Step 1: Edit Amendment Fields */}
        {step === 1 && (
          <form onSubmit={handleNextToConfirm}>
            <div className="bookings-modal-body" style={{ maxHeight: '65vh', overflowY: 'auto' }}>
              <div className="form-notice" style={{ background: '#f8fafc', border: '1px solid #e2e8f0', borderRadius: '8px', padding: '12px 14px', marginBottom: '16px' }}>
                <span style={{ fontSize: '0.82rem', color: '#475569', lineHeight: 1.4 }}>
                  <strong>Carrier Reference Guard:</strong> Submitting an amendment updates cargo and container parameters with the carrier. The confirmed booking reference <strong>{booking.carrier_booking_reference || booking.booking_number}</strong> will not be overwritten.
                </span>
              </div>

              {/* Container Quantity */}
              <div className="form-group" style={{ marginBottom: '14px' }}>
                <label className="form-label">
                  Container Quantity <span className="req">*</span>
                </label>
                <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
                  <input
                    type="number"
                    min="1"
                    max="99"
                    className="form-input"
                    value={quantity}
                    onChange={(e) => setQuantity(e.target.value)}
                    required
                  />
                  <span style={{ fontSize: '0.85rem', color: '#64748b', fontWeight: 600 }}>Units (40HC FCL)</span>
                </div>
              </div>

              {/* Cargo Ready Date */}
              <div className="form-group" style={{ marginBottom: '14px' }}>
                <label className="form-label">Cargo Ready Date</label>
                <input
                  type="date"
                  className="form-input"
                  value={cargoReadyDate}
                  onChange={(e) => setCargoReadyDate(e.target.value)}
                />
              </div>

              {/* Commodity Description */}
              <div className="form-group" style={{ marginBottom: '14px' }}>
                <label className="form-label">Commodity Description</label>
                <input
                  type="text"
                  className="form-input"
                  value={commodity}
                  onChange={(e) => setCommodity(e.target.value)}
                  placeholder="e.g. Commercial Containerized Machinery"
                />
              </div>

              {/* Equipment Substitution Allowed */}
              <div className="form-group" style={{ marginBottom: '14px' }}>
                <label style={{ display: 'flex', alignItems: 'center', gap: '8px', cursor: 'pointer', fontSize: '0.88rem', fontWeight: 600, color: '#334155' }}>
                  <input
                    type="checkbox"
                    checked={isEquipmentSubstitutionAllowed}
                    onChange={(e) => setIsEquipmentSubstitutionAllowed(e.target.checked)}
                  />
                  Allow Carrier Equipment Substitution (e.g., 40HC in lieu of 40GP)
                </label>
              </div>

              {/* Amendment Special Instructions / Notes */}
              <div className="form-group" style={{ marginBottom: '14px' }}>
                <label className="form-label">Amendment Notes / Carrier Remarks</label>
                <textarea
                  className="form-input"
                  rows="3"
                  value={notes}
                  onChange={(e) => setNotes(e.target.value)}
                  placeholder="Specify operational reasons for the amendment (e.g., increased container allocation requested by shipper)..."
                />
              </div>
            </div>

            <div className="bookings-modal-footer">
              <button type="button" className="btn-modal-secondary" onClick={onClose}>
                Cancel
              </button>
              <button type="submit" className="btn-modal-primary" style={{ background: '#2563eb' }}>
                Review Amendment <ArrowRight size={14} style={{ marginLeft: '4px' }} />
              </button>
            </div>
          </form>
        )}

        {/* Step 2: Confirmation & Diff Review */}
        {step === 2 && (
          <div>
            <div className="bookings-modal-body" style={{ maxHeight: '65vh', overflowY: 'auto' }}>
              <div style={{ background: '#f8fafc', borderRadius: '8px', padding: '16px', border: '1px solid #e2e8f0', marginBottom: '16px' }}>
                <h4 style={{ margin: '0 0 12px 0', fontSize: '0.95rem', fontWeight: 700, color: '#0f172a' }}>
                  Summary of Proposed Amendment
                </h4>
                <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '10px', fontSize: '0.85rem' }}>
                  <div>
                    <span style={{ color: '#64748b', display: 'block' }}>Target Carrier:</span>
                    <strong>{booking.carrier_name || 'MSC Mediterranean Shipping'}</strong>
                  </div>
                  <div>
                    <span style={{ color: '#64748b', display: 'block' }}>Booking Reference:</span>
                    <strong>{booking.carrier_booking_reference || booking.booking_number}</strong>
                  </div>
                  <div>
                    <span style={{ color: '#64748b', display: 'block' }}>New Quantity:</span>
                    <strong style={{ color: '#2563eb' }}>{quantity} Containers</strong>
                  </div>
                  <div>
                    <span style={{ color: '#64748b', display: 'block' }}>Cargo Ready Date:</span>
                    <strong>{cargoReadyDate || 'Unchanged'}</strong>
                  </div>
                  <div style={{ gridColumn: 'span 2' }}>
                    <span style={{ color: '#64748b', display: 'block' }}>Commodity:</span>
                    <strong>{commodity}</strong>
                  </div>
                  {notes && (
                    <div style={{ gridColumn: 'span 2' }}>
                      <span style={{ color: '#64748b', display: 'block' }}>Amendment Remarks:</span>
                      <p style={{ margin: '2px 0 0', color: '#1e293b' }}>{notes}</p>
                    </div>
                  )}
                </div>
              </div>

              <div style={{ background: '#fffbeb', border: '1px solid #fcd34d', borderRadius: '8px', padding: '12px 14px', marginBottom: '16px' }}>
                <p style={{ margin: 0, fontSize: '0.82rem', color: '#92400e', lineHeight: 1.4 }}>
                  ⚠️ <strong>Asynchronous Carrier Confirmation:</strong> Submitting will transition the carrier amendment status to <code>AMENDMENT_RECEIVED</code> upon HTTP 202 acceptance. The amendment is not finalized until MSC confirms via webhook or GET sync.
                </p>
              </div>

              {/* Operator Authorization Checkbox */}
              <label style={{ display: 'flex', alignItems: 'flex-start', gap: '10px', cursor: 'pointer', fontSize: '0.85rem', color: '#1e293b', userSelect: 'none' }}>
                <input
                  type="checkbox"
                  style={{ marginTop: '3px' }}
                  checked={confirmedByOperator}
                  onChange={(e) => setConfirmedByOperator(e.target.checked)}
                />
                <span>
                  I confirm this amendment has been authorized and should be transmitted directly to {booking.carrier_name || 'MSC'}.
                </span>
              </label>
            </div>

            <div className="bookings-modal-footer">
              <button
                type="button"
                className="btn-modal-secondary"
                onClick={() => setStep(1)}
                disabled={loading}
              >
                Back to Edit
              </button>
              <button
                type="button"
                className="btn-modal-primary"
                style={{ background: '#2563eb' }}
                onClick={handleSubmitAmendment}
                disabled={loading || !confirmedByOperator}
              >
                {loading ? (
                  <>
                    <RefreshCw size={14} className="animate-spin" style={{ marginRight: '6px' }} />
                    Transmitting to MSC...
                  </>
                ) : (
                  <>
                    <CheckCircle2 size={14} style={{ marginRight: '6px' }} />
                    Submit Amendment (PUT)
                  </>
                )}
              </button>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
