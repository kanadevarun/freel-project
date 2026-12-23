import React from 'react';
import {
  Layers, ShieldAlert, CheckCircle2, Clock, XCircle, AlertTriangle,
  RefreshCw, FileEdit, Ban, Info, HelpCircle
} from 'lucide-react';

/**
 * Format human-readable status labels across 4 independent lifecycle dimensions.
 */
export const formatMainStatus = (status) => {
  switch (status?.toUpperCase()) {
    case 'DRAFT': return { label: 'Draft Booking', theme: 'draft', desc: 'Internal booking draft created' };
    case 'REQUESTED': return { label: 'Space Requested', theme: 'requested', desc: 'Space requested from carrier' };
    case 'PENDING_CONFIRMATION': return { label: 'Pending Carrier Space', theme: 'pending', desc: 'Awaiting carrier booking confirmation' };
    case 'CONFIRMED': return { label: 'Confirmed Space', theme: 'confirmed', desc: 'Carrier booking confirmed and allocated' };
    case 'CANCELLED': return { label: 'Booking Cancelled', theme: 'cancelled', desc: 'Booking has been cancelled' };
    case 'COMPLETED': return { label: 'Completed & Executed', theme: 'completed', desc: 'Voyage executed and closed' };
    case 'REJECTED': return { label: 'Rejected by Carrier', theme: 'rejected', desc: 'Carrier rejected booking request' };
    case 'DECLINED': return { label: 'Declined by Shipper', theme: 'declined', desc: 'Commercial quote/space declined' };
    default: return { label: status || 'Unknown', theme: 'neutral', desc: 'Status unassigned' };
  }
};

export const formatCarrierStatus = (status) => {
  switch (status?.toUpperCase()) {
    case 'SUBMITTING': return { label: 'Carrier Submission in Progress...', theme: 'pending', desc: 'Transmitting booking request to carrier API' };
    case 'AWAITING_CARRIER_INTAKE':
    case 'RECEIVED': return { label: 'Awaiting Carrier Intake', theme: 'pending', desc: 'Carrier acknowledged request (HTTP 202); async intake active' };
    case 'CONFIRMED': return { label: 'Carrier Space Confirmed', theme: 'confirmed', desc: 'Carrier confirmed allocation and booking reference' };
    case 'SUBMISSION_UNKNOWN': return { label: 'Submission Outcome Unknown', theme: 'warning', desc: 'Network timeout during intake. Manual verification required' };
    case 'REJECTED': return { label: 'Carrier Rejected Request', theme: 'rejected', desc: 'Carrier rejected booking due to validation or space restrictions' };
    case 'DECLINED': return { label: 'Carrier Declined Request', theme: 'declined', desc: 'Carrier declined space for route or equipment' };
    case 'CANCELLED': return { label: 'Carrier Booking Cancelled', theme: 'cancelled', desc: 'Carrier confirmed booking cancellation' };
    default: return { label: status ? status.replace(/_/g, ' ') : 'Not Submitted to Carrier', theme: 'neutral', desc: 'Direct DCSA carrier submission pending' };
  }
};

export const formatAmendmentStatus = (status) => {
  switch (status?.toUpperCase()) {
    case 'AMENDING': return { label: 'Amendment in Progress...', theme: 'pending', desc: 'Transmitting amendment PUT request to carrier' };
    case 'AMENDMENT_RECEIVED': return { label: 'Amendment Intake Acknowledged', theme: 'pending', desc: 'Carrier acknowledged amendment receipt (HTTP 202)' };
    case 'AMENDMENT_CONFIRMED': return { label: 'Amendment Confirmed', theme: 'confirmed', desc: 'Carrier confirmed amended booking details' };
    case 'AMENDMENT_DECLINED': return { label: 'Amendment Declined', theme: 'declined', desc: 'Carrier declined proposed amendment changes' };
    case 'AMENDMENT_CANCELLED': return { label: 'Amendment Cancelled', theme: 'cancelled', desc: 'Carrier amendment was cancelled' };
    case 'AMENDMENT_UNKNOWN': return { label: 'Amendment Outcome Uncertain', theme: 'warning', desc: 'Timeout during amendment intake; verify carrier before retrying' };
    case 'AMENDMENT_FAILED': return { label: 'Amendment Submission Failed', theme: 'rejected', desc: 'Carrier API rejected amendment request' };
    default: return { label: 'No Active Amendment', theme: 'inactive', desc: 'No pending or historical amendment active' };
  }
};

export const formatCancellationStatus = (status) => {
  switch (status?.toUpperCase()) {
    case 'CANCELLATION_RECEIVED': return { label: 'Cancellation Request Received', theme: 'pending', desc: 'Carrier acknowledged cancellation request (HTTP 202); awaiting confirmation' };
    case 'CANCELLATION_CONFIRMED': return { label: 'Cancellation Confirmed', theme: 'cancelled', desc: 'Carrier confirmed booking cancellation' };
    case 'CANCELLATION_DECLINED': return { label: 'Cancellation Declined', theme: 'declined', desc: 'Carrier declined cancellation; booking remains confirmed' };
    case 'CANCELLATION_UNKNOWN': return { label: 'Cancellation Outcome Uncertain', theme: 'warning', desc: 'Timeout during cancellation intake; verify before retrying' };
    default: return { label: 'Active / Not Cancelled', theme: 'inactive', desc: 'No cancellation requested' };
  }
};

export default function BookingLifecycleCard({ booking }) {
  if (!booking) return null;

  const mainStatusInfo = formatMainStatus(booking.status);
  const carrierStatusInfo = formatCarrierStatus(booking.carrier_booking_status);
  const amendmentStatusInfo = formatAmendmentStatus(booking.carrier_amendment_status);
  const cancellationStatusInfo = formatCancellationStatus(booking.carrier_cancellation_status);

  return (
    <div className="booking-lifecycle-card">
      <div className="lifecycle-card-header">
        <div className="lifecycle-header-title">
          <Layers size={18} className="lifecycle-header-icon" />
          <h3 className="lifecycle-title">Independent Carrier Booking Lifecycle Dimensions</h3>
        </div>
        <div className="lifecycle-header-badge" title="DCSA Event Synchronization Standard">
          <Info size={13} />
          <span>DCSA Event Architecture</span>
        </div>
      </div>

      <p className="lifecycle-card-desc">
        LogisticsHQ decouples main operational booking status, carrier confirmation, amendments, and cancellations into four independent dimensions to prevent state corruption from asynchronous carrier webhooks.
      </p>

      {/* Uncertainty Alert Banner for SUBMISSION_UNKNOWN */}
      {booking.carrier_booking_status === 'SUBMISSION_UNKNOWN' && (
        <div className="lifecycle-alert-banner warning">
          <AlertTriangle size={18} />
          <div>
            <strong>Operational Attention Required: Submission Outcome Unknown</strong>
            <p>
              The booking request was transmitted to MSC, but the intake confirmation timed out. Do NOT submit a duplicate booking. An authorized operator must verify MSC intake before resolving.
            </p>
          </div>
        </div>
      )}

      {/* Uncertainty Alert Banner for AMENDMENT_UNKNOWN */}
      {booking.carrier_amendment_status === 'AMENDMENT_UNKNOWN' && (
        <div className="lifecycle-alert-banner warning">
          <AlertTriangle size={18} />
          <div>
            <strong>Amendment Outcome Uncertain</strong>
            <p>
              The amendment request timed out during carrier intake. Avoid resubmitting until carrier intake status is confirmed via manual sync or webhook.
            </p>
          </div>
        </div>
      )}

      {/* Uncertainty Alert Banner for CANCELLATION_UNKNOWN */}
      {booking.carrier_cancellation_status === 'CANCELLATION_UNKNOWN' && (
        <div className="lifecycle-alert-banner warning">
          <AlertTriangle size={18} />
          <div>
            <strong>Cancellation Outcome Uncertain</strong>
            <p>
              The cancellation request timed out during carrier intake. Use "Sync Carrier Booking" to verify authoritative carrier outcome.
            </p>
          </div>
        </div>
      )}

      {/* 4 Dimension Grid */}
      <div className="lifecycle-dimensions-grid">
        {/* Dimension 1: Main Status */}
        <div className="dimension-col" data-testid="dimension-main-status">
          <div className="dimension-header">
            <span className="dimension-num">1</span>
            <span className="dimension-name">LogisticsHQ Booking Status</span>
          </div>
          <div className={`status-pill ${mainStatusInfo.theme}`} style={{ display: 'inline-flex', margin: '8px 0' }}>
            <span className="status-dot"></span>
            <strong>{mainStatusInfo.label}</strong>
          </div>
          <p className="dimension-desc">{mainStatusInfo.desc}</p>
        </div>

        {/* Dimension 2: Carrier Status */}
        <div className="dimension-col" data-testid="dimension-carrier-status">
          <div className="dimension-header">
            <span className="dimension-num">2</span>
            <span className="dimension-name">Carrier Booking Status</span>
          </div>
          <div className={`status-pill ${carrierStatusInfo.theme}`} style={{ display: 'inline-flex', margin: '8px 0' }}>
            <span className="status-dot"></span>
            <strong>{carrierStatusInfo.label}</strong>
          </div>
          <p className="dimension-desc">{carrierStatusInfo.desc}</p>
        </div>

        {/* Dimension 3: Amendment Status */}
        <div className="dimension-col" data-testid="dimension-amendment-status">
          <div className="dimension-header">
            <span className="dimension-num">3</span>
            <span className="dimension-name">Carrier Amendment Status</span>
          </div>
          <div className={`status-pill ${amendmentStatusInfo.theme}`} style={{ display: 'inline-flex', margin: '8px 0' }}>
            <span className="status-dot"></span>
            <strong>{amendmentStatusInfo.label}</strong>
          </div>
          <p className="dimension-desc">{amendmentStatusInfo.desc}</p>
        </div>

        {/* Dimension 4: Cancellation Status */}
        <div className="dimension-col" data-testid="dimension-cancellation-status">
          <div className="dimension-header">
            <span className="dimension-num">4</span>
            <span className="dimension-name">Carrier Cancellation Status</span>
          </div>
          <div className={`status-pill ${cancellationStatusInfo.theme}`} style={{ display: 'inline-flex', margin: '8px 0' }}>
            <span className="status-dot"></span>
            <strong>{cancellationStatusInfo.label}</strong>
          </div>
          <p className="dimension-desc">{cancellationStatusInfo.desc}</p>
        </div>
      </div>
    </div>
  );
}
