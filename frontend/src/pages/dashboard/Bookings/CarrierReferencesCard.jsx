import React, { useState } from 'react';
import { Copy, Check, ShieldCheck, Clock, FileCode, CheckCircle2, Ship, Plane } from 'lucide-react';
import { isAir } from '../../../utils/air';

export default function CarrierReferencesCard({ booking }) {
  const [copiedField, setCopiedField] = useState(null);

  if (!booking) return null;

  const handleCopy = (text, fieldName) => {
    if (!text) return;
    navigator.clipboard?.writeText(text);
    setCopiedField(fieldName);
    setTimeout(() => setCopiedField(null), 2000);
  };

  return (
    <div className="carrier-references-card" data-testid="carrier-references-card">
      <div className="card-header-row">
        <div className="card-header-left">
          <FileCode size={18} className="card-header-icon" />
          <h3 className="card-title">Carrier References & Identification</h3>
        </div>
        <span className="card-subtitle-pill">Which number to use</span>
      </div>

      <p className="card-desc">
        Your own booking number stays separate from the carrier's. Give terminals and truckers only the carrier's confirmed booking number.
      </p>

      <div className="references-grid">
        {/* Confirmed Carrier Booking Reference */}
        <div className="reference-item confirmed-item" data-testid="confirmed-reference-block">
          <div className="ref-label-row">
            <span className="ref-label">CONFIRMED CARRIER BOOKING REF</span>
            {booking.carrier_booking_reference && (
              <span className="carrier-verified-pill">
                <CheckCircle2 size={12} /> Confirmed by Carrier
              </span>
            )}
          </div>
          <div className="ref-value-row">
            {booking.carrier_booking_reference ? (
              <>
                <strong className="ref-code confirmed-code">{booking.carrier_booking_reference}</strong>
                <button
                  type="button"
                  className="btn-copy-small"
                  onClick={() => handleCopy(booking.carrier_booking_reference, 'confirmed_ref')}
                  title="Copy confirmed reference"
                >
                  {copiedField === 'confirmed_ref' ? <Check size={12} color="#16a34a" /> : <Copy size={12} />}
                  <span>{copiedField === 'confirmed_ref' ? 'Copied' : 'Copy'}</span>
                </button>
              </>
            ) : (
              <span className="ref-empty-sub">
                <Clock size={13} style={{ verticalAlign: 'middle', marginRight: '4px' }} />
                Pending carrier confirmation (Not yet issued by carrier)
              </span>
            )}
          </div>
          <span className="ref-help-text">{isAir(booking?.transport_mode) ? 'Quote this number to the airline when the cargo is delivered for acceptance.' : 'Use this number for container pickup and terminal delivery.'}</span>
        </div>

        {/* Carrier Request Reference */}
        <div className="reference-item" data-testid="request-reference-block">
          <div className="ref-label-row">
            <span className="ref-label">CARRIER REQUEST REFERENCE (INTAKE)</span>
            {booking.carrier_booking_request_reference && (
              <span className="intake-pill">
                <Clock size={12} /> Request number
              </span>
            )}
          </div>
          <div className="ref-value-row">
            {booking.carrier_booking_request_reference ? (
              <>
                <strong className="ref-code">{booking.carrier_booking_request_reference}</strong>
                <button
                  type="button"
                  className="btn-copy-small"
                  onClick={() => handleCopy(booking.carrier_booking_request_reference, 'request_ref')}
                  title="Copy request reference"
                >
                  {copiedField === 'request_ref' ? <Check size={12} color="#16a34a" /> : <Copy size={12} />}
                  <span>{copiedField === 'request_ref' ? 'Copied' : 'Copy'}</span>
                </button>
              </>
            ) : (
              <span className="ref-empty-sub">Not issued or not applicable</span>
            )}
          </div>
          <span className="ref-help-text">The number the carrier gave when it received your request, before confirming.</span>
        </div>

        {/* Internal LogisticsHQ Booking Reference */}
        <div className="reference-item">
          <div className="ref-label-row">
            <span className="ref-label">LOGISTICSHQ INTERNAL BOOKING REF</span>
            <span className="internal-pill">Yours</span>
          </div>
          <div className="ref-value-row">
            <strong className="ref-code">{booking.booking_number}</strong>
            <button
              type="button"
              className="btn-copy-small"
              onClick={() => handleCopy(booking.booking_number, 'internal_ref')}
              title="Copy internal reference"
            >
              {copiedField === 'internal_ref' ? <Check size={12} color="#16a34a" /> : <Copy size={12} />}
              <span>{copiedField === 'internal_ref' ? 'Copied' : 'Copy'}</span>
            </button>
          </div>
          <span className="ref-help-text">Internal identifier for LogisticsHQ tracking and shipment handoff.</span>
        </div>

        {/* Ocean Carrier SCAC */}
        <div className="reference-item">
          <div className="ref-label-row">
            <span className="ref-label">{isAir(booking?.transport_mode) ? 'AIRLINE CODE' : 'CARRIER IDENTIFICATION (SCAC)'}</span>
            <span className="carrier-chip">{isAir(booking?.transport_mode) ? <Plane size={12} /> : <Ship size={12} />} {booking.carrier_scac || 'Not set'}</span>
          </div>
          <div className="ref-value-row">
            <strong className="ref-carrier-name">{booking.carrier_name || 'Carrier not set'}</strong>
          </div>
          <span className="ref-help-text">{isAir(booking?.transport_mode) ? "The airline's 2-character IATA code." : "The carrier's standard 4-letter code."}</span>
        </div>
      </div>
    </div>
  );
}
