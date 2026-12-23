import React from 'react';
import { Info, AlertCircle, ShieldAlert } from 'lucide-react';

/**
 * IndicativeScheduleDisclaimer
 *
 * Prominent operational and compliance disclaimer for MSC commercial schedules.
 * Communicates clearly that schedules are indicative and not guaranteed capacity or rate commitments.
 */
export default function IndicativeScheduleDisclaimer({ variant = 'banner', className = '' }) {
  if (variant === 'compact') {
    return (
      <div className={`indicative-disclaimer-compact ${className}`}>
        <Info size={13} className="disclaimer-icon" />
        <span>
          <strong>Indicative Schedule:</strong> Not a guarantee of vessel capacity, container slots, freight rates, or confirmed sailing.
        </span>
      </div>
    );
  }

  if (variant === 'card') {
    return (
      <div className={`indicative-disclaimer-card ${className}`}>
        <div className="disclaimer-header">
          <ShieldAlert size={16} className="disclaimer-icon-alert" />
          <span className="disclaimer-title">Operational Notice & Carrier Schedule Advisory</span>
        </div>
        <p className="disclaimer-text">
          Commercial schedules published by Mediterranean Shipping Company (MSC) via DCSA Commercial Schedules v1.0 are subject to operational changes, weather delays, port congestion, and rotation amendments without prior notice.
        </p>
        <ul className="disclaimer-bullet-list">
          <li>Schedules are strictly indicative and do <strong>not</strong> guarantee container allocation or vessel capacity.</li>
          <li>Does <strong>not</strong> constitute a spot rate quote, freight rate contract, or booking confirmation.</li>
          <li>Final documentation cut-offs and container gate-in deadlines are governed by carrier terminal directives.</li>
        </ul>
      </div>
    );
  }

  // Default 'banner' variant
  return (
    <div className={`indicative-disclaimer-banner ${className}`} role="note" aria-label="Indicative schedule notice">
      <div className="disclaimer-banner-content">
        <Info size={16} className="disclaimer-banner-icon" />
        <div className="disclaimer-banner-text">
          <span className="disclaimer-bold">Notice to Freight Forwarders:</span> Published commercial schedules are indicative and subject to carrier operational adjustments. They do not constitute guaranteed vessel capacity, container space reservation, or spot rate commitments.
        </div>
      </div>
    </div>
  );
}
