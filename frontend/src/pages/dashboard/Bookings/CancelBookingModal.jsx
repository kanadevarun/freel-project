import React, { useState, useEffect } from 'react';
import {
  X, AlertTriangle, CheckCircle2, RefreshCw, Ban, ShieldAlert, Ship, MapPin, Anchor
} from 'lucide-react';
import bookingService from '../../../services/bookingService';

export default function CancelBookingModal({ isOpen, onClose, booking, onSuccess }) {
  const [reason, setReason] = useState('');
  const [confirmed, setConfirmed] = useState(false);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState(null);

  useEffect(() => {
    if (isOpen) {
      setReason('');
      setConfirmed(false);
      setError(null);
    }
  }, [isOpen]);

  if (!isOpen || !booking) return null;

  const charCount = reason.trim().length;
  const isReasonValid = charCount >= 1 && charCount <= 5000;

  const handleSubmit = async (e) => {
    e.preventDefault();

    if (!isReasonValid) {
      setError('A cancellation reason is required (between 1 and 5,000 characters).');
      return;
    }

    if (!confirmed) {
      setError('Please check the confirmation box to authorize submitting this cancellation request.');
      return;
    }

    try {
      setLoading(true);
      setError(null);

      const payload = {
        reason: reason.trim(),
        carrier_scac: booking.carrier_scac || 'MSCU',
      };

      const res = await bookingService.cancelCarrierBooking(booking.id, payload);
      if (onSuccess) {
        onSuccess(res?.data || res);
      }
      onClose();
    } catch (err) {
      console.error('Failed to submit cancellation:', err);
      setError(err.response?.data?.error?.message || err.message || 'Failed to submit cancellation request to carrier.');
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="bookings-modal-overlay" role="dialog" aria-modal="true" data-testid="cancel-booking-modal">
      <div className="bookings-modal-container" style={{ maxWidth: '580px' }}>
        {/* Header */}
        <div className="bookings-modal-header" style={{ borderBottomColor: '#fee2e2' }}>
          <div className="modal-title-with-icon">
            <div className="modal-icon-badge" style={{ background: '#fee2e2', color: '#dc2626' }}>
              <Ban size={20} />
            </div>
            <div>
              <h2 className="modal-title" style={{ color: '#991b1b' }}>Cancel Carrier Booking</h2>
              <p className="modal-subtitle">
                Transmit DCSA CancelBooking (PATCH) request to {booking.carrier_name || 'MSC'}.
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

        <form onSubmit={handleSubmit}>
          <div className="bookings-modal-body" style={{ maxHeight: '65vh', overflowY: 'auto' }}>
            {/* Booking Details Strip */}
            <div style={{ background: '#f8fafc', borderRadius: '8px', padding: '14px', border: '1px solid #e2e8f0', marginBottom: '16px' }}>
              <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '8px', fontSize: '0.85rem' }}>
                <div>
                  <span style={{ color: '#64748b', display: 'block', fontSize: '0.75rem', fontWeight: 600 }}>CARRIER</span>
                  <strong>{booking.carrier_name || 'MSC Mediterranean Shipping'}</strong>
                </div>
                <div>
                  <span style={{ color: '#64748b', display: 'block', fontSize: '0.75rem', fontWeight: 600 }}>CONFIRMED REFERENCE</span>
                  <strong>{booking.carrier_booking_reference || booking.carrier_booking_request_reference || booking.booking_number}</strong>
                </div>
                <div style={{ gridColumn: 'span 2', marginTop: '4px' }}>
                  <span style={{ color: '#64748b', display: 'block', fontSize: '0.75rem', fontWeight: 600 }}>CORRIDOR</span>
                  <span>{booking.origin_port || 'POL'} → {booking.destination_port || 'POD'}</span>
                </div>
              </div>
            </div>

            {/* Warning Alert Banner */}
            <div style={{ background: '#fff1f2', border: '1px solid #fecdd3', borderRadius: '8px', padding: '12px 14px', marginBottom: '16px' }}>
              <div style={{ display: 'flex', gap: '10px' }}>
                <ShieldAlert size={18} color="#e11d48" style={{ flexShrink: 0, marginTop: '2px' }} />
                <div style={{ fontSize: '0.82rem', color: '#9f1239', lineHeight: 1.45 }}>
                  <strong>Important Lifecycle Notice:</strong> Submitting a cancellation sends a PATCH request to MSC. Receipt of HTTP 202 does NOT cancel the booking immediately; the carrier cancellation status will transition to <code>CANCELLATION_RECEIVED</code> until MSC authoritatively confirms with <code>CANCELLATION_CONFIRMED</code>.
                </div>
              </div>
            </div>

            {/* Mandatory Cancellation Reason */}
            <div className="form-group" style={{ marginBottom: '16px' }}>
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '6px' }}>
                <label className="form-label" style={{ margin: 0 }}>
                  Cancellation Reason <span className="req">*</span>
                </label>
                <span style={{ fontSize: '0.78rem', color: charCount > 5000 ? '#dc2626' : '#64748b' }}>
                  {charCount} / 5,000 characters
                </span>
              </div>
              <textarea
                className="form-input"
                rows="4"
                value={reason}
                onChange={(e) => setReason(e.target.value)}
                placeholder="Provide a detailed business or operational justification for the cancellation (required by carrier audit logs)..."
                required
              />
            </div>

            {/* Confirmation Checkbox */}
            <label style={{ display: 'flex', alignItems: 'flex-start', gap: '10px', cursor: 'pointer', fontSize: '0.85rem', color: '#1e293b', userSelect: 'none' }}>
              <input
                type="checkbox"
                style={{ marginTop: '3px' }}
                checked={confirmed}
                onChange={(e) => setConfirmed(e.target.checked)}
              />
              <span>
                I confirm that this booking cancellation request has been approved and should be submitted directly to {booking.carrier_name || 'MSC'}.
              </span>
            </label>
          </div>

          {/* Footer */}
          <div className="bookings-modal-footer">
            <button type="button" className="btn-modal-secondary" onClick={onClose} disabled={loading}>
              Keep Booking Active
            </button>
            <button
              type="submit"
              className="btn-modal-primary"
              style={{ background: '#dc2626', color: '#ffffff' }}
              disabled={loading || !isReasonValid || !confirmed}
            >
              {loading ? (
                <>
                  <RefreshCw size={14} className="animate-spin" style={{ marginRight: '6px' }} />
                  Submitting Cancellation...
                </>
              ) : (
                <>
                  <Ban size={14} style={{ marginRight: '6px' }} />
                  Transmit Cancellation (PATCH)
                </>
              )}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
