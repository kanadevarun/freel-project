import React from 'react';
import { X, Ship, Clock, Calendar, Anchor, MapPin, FilePlus, ExternalLink, ShieldAlert, CheckCircle2 } from 'lucide-react';
import { resolvePort } from './portDirectory';
import RouteJourneyTimeline from './RouteJourneyTimeline';
import IndicativeScheduleDisclaimer from './IndicativeScheduleDisclaimer';

function formatDateTime(isoStr) {
  if (!isoStr) return '—';
  try {
    const d = new Date(isoStr);
    if (isNaN(d.getTime())) return isoStr;
    return d.toLocaleDateString('en-GB', {
      day: '2-digit',
      month: 'short',
      year: 'numeric',
      hour: '2-digit',
      minute: '2-digit',
      timeZone: 'UTC',
    }) + ' UTC';
  } catch {
    return isoStr;
  }
}

export default function RouteDetailDrawer({ solution, isOpen, onClose, onUseForRFQ, carrier = 'msc' }) {
  if (!isOpen || !solution) return null;

  const isOne = String(carrier).toLowerCase() === 'one';
  const carrierName = isOne ? 'Ocean Network Express (ONE)' : 'MSC Mediterranean Shipping Company';
  const carrierScac = isOne ? 'ONEY' : 'MSCU';
  const specVersion = isOne ? 'DCSA CS v1.0.0' : 'DCSA CS v1.0';

  const legs = Array.isArray(solution.legs) ? solution.legs : [];
  const firstLeg = legs[0];
  const lastLeg = legs[legs.length - 1];

  const originCode = solution.place_of_receipt?.location?.un_location_code ||
                     firstLeg?.transport_call?.un_location_code;
  const destCode = solution.place_of_delivery?.location?.un_location_code ||
                   lastLeg?.transport_call?.un_location_code;

  const originPort = resolvePort(originCode, solution.place_of_receipt?.location?.location_name);
  const destPort = resolvePort(destCode, solution.place_of_delivery?.location?.location_name);

  return (
    <div className="schedules-drawer-overlay" onClick={onClose} role="dialog" aria-modal="true">
      <div className="schedules-drawer-container" onClick={(e) => e.stopPropagation()}>
        {/* Drawer Header */}
        <div className="drawer-header">
          <div className="dh-left">
            <div className="carrier-tag-row">
              <span className="carrier-pill">{carrierName}</span>
              <span className="carrier-scac">{carrierScac}</span>
              <span className="spec-version">{specVersion}</span>
            </div>
            <h2 className="drawer-title">
              {originPort.name} ({originPort.code}) → {destPort.name} ({destPort.code})
            </h2>
            <div className="drawer-meta-subtitle">
              <span>Total Transit: <strong>{solution.total_transit_time_days || '—'} Days</strong></span>
              <span>•</span>
              <span>{legs.length} Transport Leg{legs.length > 1 ? 's' : ''}</span>
              <span>•</span>
              <span>{legs.length <= 1 ? 'Direct Corridor' : `${legs.length - 1} Transshipment`}</span>
            </div>
          </div>

          <button
            type="button"
            className="drawer-close-btn"
            onClick={onClose}
            aria-label="Close drawer"
          >
            <X size={20} />
          </button>
        </div>

        {/* Drawer Body */}
        <div className="drawer-body">
          {/* Operational Disclaimer */}
          <IndicativeScheduleDisclaimer variant="card" />

          {/* Action Row */}
          <div className="drawer-action-banner">
            <div className="dab-text">
              <strong>Need a commercial quotation for this route?</strong>
              <p>Carry over this corridor (origin, destination, vessel, voyage, transit duration) into a new RFQ draft.</p>
            </div>
            <button
              type="button"
              className="btn-rfq-primary"
              onClick={() => {
                onUseForRFQ(solution);
                onClose();
              }}
            >
              <FilePlus size={15} />
              <span>Use This Route for RFQ</span>
            </button>
          </div>

          {/* Full Visual Timeline */}
          <div className="drawer-section">
            <h3 className="section-title">
              <MapPin size={16} /> Complete Journey & Transport Leg Sequence
            </h3>
            <RouteJourneyTimeline solution={solution} compact={false} />
          </div>

          {/* Transport Legs Table / Detailed List */}
          <div className="drawer-section">
            <h3 className="section-title">
              <Ship size={16} /> Detailed Transport Leg Breakdown
            </h3>
            <div className="legs-detail-list">
              {legs.map((leg, idx) => {
                const tc = leg.transport_call || {};
                const vessel = tc.vessel || {};
                const departure = tc.departure || {};
                const arrival = tc.arrival || {};
                const port = resolvePort(tc.un_location_code);

                return (
                  <div key={idx} className="leg-detail-item">
                    <div className="ldi-header">
                      <div className="ldi-title">
                        <span className="leg-index-tag">Leg {idx + 1}</span>
                        <span className="vessel-heading">{vessel.vessel_name || 'Vessel'}</span>
                        {vessel.vessel_imo_number && (
                          <span className="imo-tag">IMO: {vessel.vessel_imo_number}</span>
                        )}
                      </div>
                      <div className="ldi-service-voyage">
                        {tc.carrier_service_code && (
                          <span className="tag-service">Service: {tc.carrier_service_code}</span>
                        )}
                        {tc.carrier_voyage_number && (
                          <span className="tag-voyage">Voyage: {tc.carrier_voyage_number}</span>
                        )}
                      </div>
                    </div>

                    <div className="ldi-port-call-grid">
                      <div className="call-box">
                        <span className="box-label">Port of Call / Terminal</span>
                        <div className="box-val-bold">{port.code} — {port.name}</div>
                        {tc.facility_name && (
                          <div className="box-subval">{tc.facility_name} ({tc.facility_smdg_code || 'SMDG'})</div>
                        )}
                      </div>

                      <div className="call-box">
                        <span className="box-label">Departure (ETD)</span>
                        <div className="box-val">{formatDateTime(departure.event_date_time)}</div>
                        <div className="classifier-tag">
                          Status: {departure.event_classifier_code === 'ACT' ? 'Actual' : 'Estimated (EST)'}
                        </div>
                      </div>

                      <div className="call-box">
                        <span className="box-label">Arrival (ETA)</span>
                        <div className="box-val">{formatDateTime(arrival.event_date_time)}</div>
                        <div className="classifier-tag">
                          Status: {arrival.event_classifier_code === 'ACT' ? 'Actual' : 'Estimated (EST)'}
                        </div>
                      </div>
                    </div>

                    {/* Cut-Offs for this leg */}
                    {Array.isArray(leg.cut_off_times) && leg.cut_off_times.length > 0 && (
                      <div className="ldi-cutoffs-table-wrap">
                        <div className="cutoffs-subhead">Cut-Off Schedules & Milestones:</div>
                        <table className="cutoffs-table">
                          <thead>
                            <tr>
                              <th>Milestone / Cut-Off Type</th>
                              <th>Deadline (UTC)</th>
                              <th>Requirement</th>
                            </tr>
                          </thead>
                          <tbody>
                            {leg.cut_off_times.map((co, cIdx) => (
                              <tr key={cIdx}>
                                <td>
                                  <strong>{co.cut_off_type}</strong>
                                </td>
                                <td>{formatDateTime(co.cut_off_date_time)}</td>
                                <td>
                                  {co.cut_off_type === 'VGM' && 'Verified Gross Mass declaration submission'}
                                  {co.cut_off_type === 'DOCUMENTATION' && 'Shipping instructions & draft B/L approval'}
                                  {co.cut_off_type === 'CARGO' && 'Container physical gate-in at terminal'}
                                  {!['VGM', 'DOCUMENTATION', 'CARGO'].includes(co.cut_off_type) && 'Mandatory carrier deadline'}
                                </td>
                              </tr>
                            ))}
                          </tbody>
                        </table>
                      </div>
                    )}
                  </div>
                );
              })}
            </div>
          </div>
        </div>

        {/* Drawer Footer */}
        <div className="drawer-footer">
          <button
            type="button"
            className="btn-secondary"
            onClick={onClose}
          >
            Close
          </button>
          <button
            type="button"
            className="btn-rfq-primary"
            onClick={() => {
              onUseForRFQ(solution);
              onClose();
            }}
          >
            <FilePlus size={15} />
            <span>Use This Route for RFQ</span>
          </button>
        </div>
      </div>
    </div>
  );
}
