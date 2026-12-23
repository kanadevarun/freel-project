import React, { useEffect } from 'react';
import {
  X,
  Clock,
  Ship,
  Anchor,
  Compass,
  MapPin,
  Layers,
  FileText,
  AlertTriangle,
  Info,
  CheckCircle2,
  Copy,
  ExternalLink
} from 'lucide-react';
import toast from 'react-hot-toast';
import {
  formatTimestampWithTimezone,
  OPERATIONS_EVENT_TYPES,
  EVENT_CLASSIFIERS,
  FACILITY_TYPES,
  DELAY_REASONS
} from '../../../services/mscJitService';

/**
 * JitEventDetailDrawer
 *
 * Slide-out detail drawer for exploring complete DCSA and MSC proprietary telemetry.
 * Gracefully handles null/missing fields and preserves original timestamps and timezones.
 */
export default function JitEventDetailDrawer({ event, onClose }) {
  useEffect(() => {
    const handleKeyDown = (e) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [onClose]);

  if (!event) return null;

  const loc = event.eventLocation || {};
  const tc = event.transportCall || {};
  const vessel = tc.vessel || {};
  const msc = event.extensionsMsc || {};

  const eventTime = formatTimestampWithTimezone(event.eventDateTime);
  const createdTime = formatTimestampWithTimezone(event.eventCreatedDateTime);
  const pilotTime = formatTimestampWithTimezone(msc.pilotOnBoardTimeStamp?.piloteOnBoard);

  const prevEtd = formatTimestampWithTimezone(msc.routing?.previousPortEtd);
  const nextEta = formatTimestampWithTimezone(msc.routing?.nextPortEta);

  const opTypeInfo = OPERATIONS_EVENT_TYPES[event.operationsEventTypeCode] || {
    label: event.operationsEventTypeCode || '—',
  };
  const classifierInfo = EVENT_CLASSIFIERS[event.eventClassifierCode] || {
    label: event.eventClassifierCode || '—',
    badgeClass: 'jit-badge-pln',
  };
  const facilityInfo = FACILITY_TYPES[event.facilityTypeCode || loc.facilityTypeCode] || {
    label: event.facilityTypeCode || loc.facilityTypeCode || '—',
  };
  const delayDesc = DELAY_REASONS[event.delayReasonCode] || event.delayReasonCode;

  const copyToClipboard = (text, label) => {
    if (!text) return;
    navigator.clipboard?.writeText(text);
    toast.success(`Copied ${label} to clipboard`);
  };

  return (
    <div className="jit-drawer-overlay" data-testid="jit-detail-drawer" onClick={onClose}>
      <div className="jit-drawer-panel" onClick={(e) => e.stopPropagation()}>
        {/* ── Drawer Header ── */}
        <div className="jit-drawer-header">
          <div className="jit-drawer-title-row">
            <span className="jph-tag" style={{ width: 'fit-content' }}>
              DCSA JIT MILESTONE EVENT
            </span>
            <h2 className="jit-drawer-title">
              {vessel.vesselName || 'Vessel'} • {opTypeInfo.label} ({classifierInfo.label})
            </h2>
            <span className="jit-drawer-subtitle">
              Port: {loc.UNLocationCode || '—'} {loc.locationName ? `(${loc.locationName})` : ''}
            </span>
          </div>
          <button
            type="button"
            className="jit-drawer-close"
            onClick={onClose}
            aria-label="Close details"
            data-testid="btn-close-jit-drawer"
          >
            <X size={20} />
          </button>
        </div>

        {/* ── Drawer Body ── */}
        <div className="jit-drawer-body">
          {/* Section 1: Event Information */}
          <div className="jit-section">
            <h3 className="jit-section-title">
              <Clock size={16} /> 1. Milestone Event Information
            </h3>
            <div className="jit-grid-2">
              <div className="jit-data-item">
                <span className="jit-data-label">Event ID</span>
                <span className="jit-data-val mono" style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
                  {event.eventId || '—'}
                  {event.eventId && (
                    <Copy
                      size={13}
                      style={{ cursor: 'pointer', color: '#64748B' }}
                      onClick={() => copyToClipboard(event.eventId, 'Event ID')}
                    />
                  )}
                </span>
              </div>

              <div className="jit-data-item">
                <span className="jit-data-label">Event Classifier</span>
                <span className="jit-data-val">
                  <span className={`jit-badge ${classifierInfo.badgeClass}`}>
                    {event.eventClassifierCode || '—'} ({classifierInfo.label})
                  </span>
                </span>
              </div>

              <div className="jit-data-item">
                <span className="jit-data-label">Operations Event Type</span>
                <span className="jit-data-val">
                  <span className={`op-type-badge op-type-${(event.operationsEventTypeCode || '').toLowerCase()}`}>
                    {event.operationsEventTypeCode || '—'} • {opTypeInfo.label}
                  </span>
                </span>
              </div>

              <div className="jit-data-item">
                <span className="jit-data-label">Facility Type</span>
                <span className="jit-data-val">
                  {facilityInfo.label}
                </span>
              </div>

              <div className="jit-data-item">
                <span className="jit-data-label">Event Date & Time</span>
                <span className="jit-data-val" style={{ fontWeight: 700 }}>
                  {eventTime.formatted}
                  {eventTime.timezone && <span className="tz-pill">{eventTime.timezone}</span>}
                </span>
              </div>

              <div className="jit-data-item">
                <span className="jit-data-label">Event Created At</span>
                <span className="jit-data-val">
                  {createdTime.formatted}
                  {createdTime.timezone && <span className="tz-pill">{createdTime.timezone}</span>}
                </span>
              </div>

              <div className="jit-data-item">
                <span className="jit-data-label">Publisher</span>
                <span className="jit-data-val">
                  {event.publisher?.publisherName || '—'}
                </span>
              </div>

              <div className="jit-data-item">
                <span className="jit-data-label">Publisher Role</span>
                <span className="jit-data-val">
                  {event.publisherRole || '—'}
                </span>
              </div>

              {event.delayReasonCode && (
                <div className="jit-data-item" style={{ gridColumn: '1 / -1' }}>
                  <span className="jit-data-label" style={{ color: '#DC2626' }}>Delay Reason</span>
                  <span className="jit-data-val" style={{ color: '#B91C1C', display: 'flex', alignItems: 'center', gap: 6 }}>
                    <AlertTriangle size={14} />
                    {event.delayReasonCode} — {delayDesc}
                  </span>
                </div>
              )}

              {event.remark && (
                <div className="jit-data-item" style={{ gridColumn: '1 / -1' }}>
                  <span className="jit-data-label">Operational Remark</span>
                  <span className="jit-data-val" style={{ fontStyle: 'italic', color: '#475569' }}>
                    "{event.remark}"
                  </span>
                </div>
              )}
            </div>
          </div>

          {/* Section 2: Vessel Information */}
          <div className="jit-section">
            <h3 className="jit-section-title">
              <Ship size={16} /> 2. Vessel Telemetry
            </h3>
            <div className="jit-grid-2">
              <div className="jit-data-item">
                <span className="jit-data-label">Vessel Name</span>
                <span className="jit-data-val" style={{ fontWeight: 700 }}>
                  {vessel.vesselName || '—'}
                </span>
              </div>

              <div className="jit-data-item">
                <span className="jit-data-label">Vessel IMO Number</span>
                <span className="jit-data-val mono">
                  {vessel.vesselIMONumber || '—'}
                </span>
              </div>

              <div className="jit-data-item">
                <span className="jit-data-label">Call Sign</span>
                <span className="jit-data-val mono">
                  {vessel.vesselCallSign || '—'}
                </span>
              </div>

              <div className="jit-data-item">
                <span className="jit-data-label">Flag State</span>
                <span className="jit-data-val">
                  {vessel.vesselFlag || '—'}
                </span>
              </div>

              {event.vesselDraft !== null && (
                <div className="jit-data-item">
                  <span className="jit-data-label">Vessel Draught</span>
                  <span className="jit-data-val">
                    {event.vesselDraft} {event.vesselDraftUnit || 'MTR'}
                  </span>
                </div>
              )}

              {event.milesToDestinationPort !== null && (
                <div className="jit-data-item">
                  <span className="jit-data-label">Miles to Destination</span>
                  <span className="jit-data-val">
                    {event.milesToDestinationPort} NM
                  </span>
                </div>
              )}

              {event.vesselPosition && (
                <div className="jit-data-item" style={{ gridColumn: '1 / -1' }}>
                  <span className="jit-data-label">Vessel Geo Coordinates</span>
                  <span className="jit-data-val mono" style={{ fontSize: 12 }}>
                    Lat: {event.vesselPosition.latitude}° • Lon: {event.vesselPosition.longitude}°
                    {event.vesselPosition.timestamp && ` (Recorded: ${event.vesselPosition.timestamp})`}
                  </span>
                </div>
              )}
            </div>
          </div>

          {/* Section 3: Transport Call Information */}
          <div className="jit-section">
            <h3 className="jit-section-title">
              <Compass size={16} /> 3. Transport Call Information
            </h3>
            <div className="jit-grid-2">
              <div className="jit-data-item">
                <span className="jit-data-label">Transport Call ID</span>
                <span className="jit-data-val mono" style={{ fontSize: 11 }}>
                  {tc.transportCallID || '—'}
                </span>
              </div>

              <div className="jit-data-item">
                <span className="jit-data-label">Transport Call Reference</span>
                <span className="jit-data-val mono">
                  {tc.transportCallReference || '—'}
                </span>
              </div>

              <div className="jit-data-item">
                <span className="jit-data-label">Port Visit Reference</span>
                <span className="jit-data-val mono">
                  {tc.portVisitReference || '—'}
                </span>
              </div>

              <div className="jit-data-item">
                <span className="jit-data-label">Carrier Service Code</span>
                <span className="jit-data-val" style={{ fontWeight: 700 }}>
                  {tc.carrierServiceCode || '—'}
                </span>
              </div>

              <div className="jit-data-item">
                <span className="jit-data-label">Export Voyage Number</span>
                <span className="jit-data-val mono">
                  {tc.carrierExportVoyageNumber || '—'}
                </span>
              </div>

              <div className="jit-data-item">
                <span className="jit-data-label">Import Voyage Number</span>
                <span className="jit-data-val mono">
                  {tc.carrierImportVoyageNumber || '—'}
                </span>
              </div>

              <div className="jit-data-item">
                <span className="jit-data-label">Transport Call Sequence</span>
                <span className="jit-data-val">
                  {tc.transportCallSequenceNumber !== null ? tc.transportCallSequenceNumber : '—'}
                </span>
              </div>

              <div className="jit-data-item">
                <span className="jit-data-label">Mode of Transport</span>
                <span className="jit-data-val">
                  {tc.modeOfTransport || 'VESSEL'}
                </span>
              </div>
            </div>
          </div>

          {/* Section 4: Port and Terminal */}
          <div className="jit-section">
            <h3 className="jit-section-title">
              <MapPin size={16} /> 4. Port and Marine Terminal
            </h3>
            <div className="jit-grid-2">
              <div className="jit-data-item">
                <span className="jit-data-label">UN/LOCODE</span>
                <span className="jit-data-val" style={{ fontWeight: 700, color: '#1E3A8A' }}>
                  {loc.UNLocationCode || '—'}
                </span>
              </div>

              <div className="jit-data-item">
                <span className="jit-data-label">Location Name</span>
                <span className="jit-data-val">
                  {loc.locationName || '—'}
                </span>
              </div>

              <div className="jit-data-item">
                <span className="jit-data-label">Facility SMDG Code</span>
                <span className="jit-data-val mono">
                  {loc.facilitySMDGCode || '—'}
                </span>
              </div>

              <div className="jit-data-item">
                <span className="jit-data-label">Facility Type</span>
                <span className="jit-data-val">
                  {loc.facilityTypeCode || event.facilityTypeCode || '—'}
                </span>
              </div>

              <div className="jit-data-item" style={{ gridColumn: '1 / -1' }}>
                <span className="jit-data-label">Berth / Quay Designation</span>
                <span className="jit-data-val">
                  {loc.berthLocation || msc.terminal?.berthLocation || '—'}
                </span>
              </div>
            </div>
          </div>

          {/* Section 5: MSC Proprietary Extensions */}
          <div className="jit-section msc-ext-box" data-testid="msc-extensions-box">
            <h3 className="jit-section-title" style={{ color: '#B45309' }}>
              <Layers size={16} /> 5. MSC-Specific Proprietary Extensions
            </h3>
            <div className="jit-grid-2">
              <div className="jit-data-item">
                <span className="jit-data-label">Unique Call ID (UC ID)</span>
                <span className="jit-data-val mono" style={{ fontWeight: 700, color: '#B45309' }}>
                  {msc.ucId !== null ? msc.ucId : '—'}
                </span>
              </div>

              <div className="jit-data-item">
                <span className="jit-data-label">Call Execution Status</span>
                <span className="jit-data-val">
                  {msc.callStatus?.statusCode || '—'}
                  {msc.callStatus?.description && ` (${msc.callStatus.description})`}
                </span>
              </div>

              <div className="jit-data-item">
                <span className="jit-data-label">Call Type Indicator</span>
                <span className="jit-data-val">
                  {msc.isFakeCall ? (
                    <span className="jit-badge jit-badge-req" style={{ background: '#FFF1F2', color: '#BE123C' }}>
                      Simulation / Dummy Call
                    </span>
                  ) : (
                    <span className="jit-badge jit-badge-act">
                      Verified Port Call
                    </span>
                  )}
                </span>
              </div>

              <div className="jit-data-item">
                <span className="jit-data-label">Commercial Service</span>
                <span className="jit-data-val">
                  {msc.service?.name || '—'}
                </span>
              </div>

              <div className="jit-data-item">
                <span className="jit-data-label">Operated By</span>
                <span className="jit-data-val">
                  {msc.operatedBy?.vesselOperator || '—'}
                </span>
              </div>

              <div className="jit-data-item">
                <span className="jit-data-label">Pilot On Board</span>
                <span className="jit-data-val">
                  {pilotTime.formatted !== '—' ? `${pilotTime.formatted} (${pilotTime.timezone})` : '—'}
                </span>
              </div>

              {msc.terminal && (
                <div className="jit-data-item">
                  <span className="jit-data-label">MSC Terminal</span>
                  <span className="jit-data-val">
                    {msc.terminal.terminalName || '—'}{msc.terminal.mscTerminalCode ? ` (${msc.terminal.mscTerminalCode})` : ''}
                  </span>
                </div>
              )}

              {/* Routing Telemetry */}
              {msc.routing && (
                <>
                  <div className="jit-data-item">
                    <span className="jit-data-label">Previous Port & ETD</span>
                    <span className="jit-data-val">
                      {msc.routing.previousPortCode || '—'}
                      {prevEtd.formatted !== '—' && ` @ ${prevEtd.formatted}`}
                    </span>
                  </div>

                  <div className="jit-data-item">
                    <span className="jit-data-label">Next Port & ETA</span>
                    <span className="jit-data-val">
                      {msc.routing.nextPortCode || '—'}
                      {nextEta.formatted !== '—' && ` @ ${nextEta.formatted}`}
                    </span>
                  </div>
                </>
              )}

              {/* Move Metrics */}
              {msc.move && (
                <div className="jit-data-item" style={{ gridColumn: '1 / -1' }}>
                  <span className="jit-data-label">Container Move Counts</span>
                  <div className="jit-grid-3" style={{ marginTop: 4, background: '#FFFFFF', padding: 8, borderRadius: 6, border: '1px solid #E2E8F0' }}>
                    <div>
                      <span style={{ fontSize: 11, color: '#64748B' }}>Discharge:</span>
                      <div style={{ fontWeight: 700, fontSize: 12 }}>
                        Full: {msc.move.moveDischargeFull ?? 0} • Empty: {msc.move.moveDischargeEmpty ?? 0}
                      </div>
                    </div>
                    <div>
                      <span style={{ fontSize: 11, color: '#64748B' }}>Load:</span>
                      <div style={{ fontWeight: 700, fontSize: 12 }}>
                        Full: {msc.move.moveLoadFull ?? 0} • Empty: {msc.move.moveLoadEmpty ?? 0}
                      </div>
                    </div>
                    <div>
                      <span style={{ fontSize: 11, color: '#64748B' }}>Restow:</span>
                      <div style={{ fontWeight: 700, fontSize: 12 }}>
                        Full: {msc.move.moveRestowFull ?? 0} • Empty: {msc.move.moveRestowEmpty ?? 0}
                      </div>
                    </div>
                  </div>
                </div>
              )}

              {/* Draft Measurements */}
              {msc.vesselDraft && (
                <div className="jit-data-item" style={{ gridColumn: '1 / -1' }}>
                  <span className="jit-data-label">Measured Drafts (Forward / Aft / Air)</span>
                  <div className="jit-grid-2" style={{ marginTop: 4, background: '#FFFFFF', padding: 8, borderRadius: 6, border: '1px solid #E2E8F0' }}>
                    <div>
                      <span style={{ fontSize: 11, color: '#64748B' }}>Arrival:</span>
                      <div style={{ fontSize: 12 }}>
                        Fwd: {msc.vesselDraft.draftOnArrivalForward ?? '—'}m • Aft: {msc.vesselDraft.draftOnArrivalAfter ?? '—'}m (Air: {msc.vesselDraft.airDraftAtArrivalInMeter ?? '—'}m)
                      </div>
                    </div>
                    <div>
                      <span style={{ fontSize: 11, color: '#64748B' }}>Departure:</span>
                      <div style={{ fontSize: 12 }}>
                        Fwd: {msc.vesselDraft.draftOnDepartureForward ?? '—'}m • Aft: {msc.vesselDraft.draftOnDepartureAfter ?? '—'}m (Air: {msc.vesselDraft.airDraftAtDepartureInMeter ?? '—'}m)
                      </div>
                    </div>
                  </div>
                </div>
              )}
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
