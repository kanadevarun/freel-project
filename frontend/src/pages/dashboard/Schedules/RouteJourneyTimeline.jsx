import React from 'react';
import { Ship, ArrowRight, Anchor, Clock, AlertTriangle, CheckCircle2, MapPin } from 'lucide-react';
import { resolvePort } from './portDirectory';

/**
 * Format ISO datetime string into human readable format: "12 Nov 2026, 14:00"
 */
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

function formatDate(isoStr) {
  if (!isoStr) return '—';
  try {
    const d = new Date(isoStr);
    if (isNaN(d.getTime())) return isoStr;
    return d.toLocaleDateString('en-GB', {
      day: '2-digit',
      month: 'short',
      year: 'numeric',
      timeZone: 'UTC',
    });
  } catch {
    return isoStr;
  }
}

/**
 * RouteJourneyTimeline
 *
 * Visual diagram for multi-leg maritime journeys.
 * Displays:
 *   Origin Port -> [Leg 1: Vessel, Voyage, Service] -> Transshipment Hub(s) -> [Leg N] -> Destination Port
 */
export default function RouteJourneyTimeline({ solution, compact = false }) {
  if (!solution) return null;

  const legs = Array.isArray(solution.legs) ? solution.legs : [];
  const originCode = solution.place_of_receipt?.location?.un_location_code ||
                     legs[0]?.transport_call?.un_location_code || 'ORIGIN';
  const destCode = solution.place_of_delivery?.location?.un_location_code ||
                   legs[legs.length - 1]?.transport_call?.un_location_code || 'DEST';

  const originPort = resolvePort(originCode, solution.place_of_receipt?.location?.location_name);
  const destPort = resolvePort(destCode, solution.place_of_delivery?.location?.location_name);

  // If no legs provided, render a simple direct origin-destination link
  if (legs.length === 0) {
    return (
      <div className="journey-timeline-simple">
        <div className="journey-node origin">
          <span className="node-code">{originPort.code}</span>
          <span className="node-name">{originPort.name}</span>
        </div>
        <div className="journey-connector">
          <ArrowRight size={16} />
          <span className="transit-label">{solution.total_transit_time_days || '—'} days</span>
        </div>
        <div className="journey-node dest">
          <span className="node-code">{destPort.code}</span>
          <span className="node-name">{destPort.name}</span>
        </div>
      </div>
    );
  }

  if (compact) {
    return (
      <div className="journey-timeline-compact">
        <div className="journey-pill-row">
          <div className="journey-point origin">
            <span className="locode">{originPort.code}</span>
            <span className="port-label">{originPort.name}</span>
          </div>

          {legs.map((leg, idx) => {
            const vesselName = leg.transport_call?.vessel?.vessel_name || 'Vessel';
            const voyage = leg.transport_call?.carrier_voyage_number || '';
            const service = leg.transport_call?.carrier_service_code || '';
            const isLast = idx === legs.length - 1;
            const nextCall = isLast ? destPort : resolvePort(leg.transport_call?.un_location_code);

            return (
              <React.Fragment key={idx}>
                <div className="journey-leg-segment">
                  <div className="segment-line">
                    <Ship size={13} className="segment-ship-icon" />
                  </div>
                  <div className="segment-meta">
                    <span className="segment-vessel" title={`${vesselName} (${voyage})`}>
                      {service ? `${service} • ` : ''}{vesselName}
                    </span>
                  </div>
                </div>

                {!isLast && (
                  <div className="journey-point transshipment" title="Transshipment Port">
                    <span className="locode">{nextCall.code}</span>
                    <span className="transship-badge">T/S</span>
                  </div>
                )}
              </React.Fragment>
            );
          })}

          <div className="journey-point dest">
            <span className="locode">{destPort.code}</span>
            <span className="port-label">{destPort.name}</span>
          </div>
        </div>
      </div>
    );
  }

  // Full detailed visual diagram
  return (
    <div className="journey-timeline-full">
      <div className="timeline-journey-header">
        <div className="transit-stat-badge">
          <Clock size={14} />
          <span>Total Transit: <strong>{solution.total_transit_time_days || '—'} Days</strong></span>
        </div>
        <div className="transshipment-stat-badge">
          <Anchor size={14} />
          <span>
            {legs.length <= 1 ? 'Direct Sailing (No Transshipment)' : `${legs.length - 1} Transshipment Port${legs.length > 2 ? 's' : ''}`}
          </span>
        </div>
      </div>

      <div className="timeline-track">
        {legs.map((leg, idx) => {
          const tc = leg.transport_call || {};
          const legLocode = tc.un_location_code || (idx === 0 ? originPort.code : '');
          const port = resolvePort(legLocode);
          const departure = tc.departure || {};
          const arrival = tc.arrival || {};
          const vessel = tc.vessel || {};
          const isFirst = idx === 0;
          const isLast = idx === legs.length - 1;

          return (
            <div key={idx} className="timeline-leg-card">
              <div className="leg-card-header">
                <span className="leg-number-badge">Leg {idx + 1} of {legs.length}</span>
                <span className="leg-service-tag">
                  {tc.carrier_service_code ? `Service ${tc.carrier_service_code}` : 'Ocean Leg'}
                </span>
              </div>

              <div className="leg-vessel-row">
                <div className="vessel-icon-circle">
                  <Ship size={18} />
                </div>
                <div className="vessel-identity">
                  <div className="vessel-name-bold">
                    {vessel.vessel_name || 'Scheduled Vessel'}
                  </div>
                  <div className="vessel-sub-details">
                    {vessel.vessel_imo_number && (
                      <span className="vessel-imo">IMO: {vessel.vessel_imo_number}</span>
                    )}
                    {tc.carrier_voyage_number && (
                      <span className="voyage-tag">Voyage: {tc.carrier_voyage_number}</span>
                    )}
                  </div>
                </div>
              </div>

              <div className="leg-port-schedule-grid">
                <div className="port-col origin-col">
                  <span className="col-label">{isFirst ? 'Origin Departure' : 'Transit Departure'}</span>
                  <div className="port-locode-name">
                    <strong>{port.code}</strong> — {port.name}
                  </div>
                  {tc.facility_name && (
                    <div className="terminal-note">{tc.facility_name}</div>
                  )}
                  <div className="schedule-event-time">
                    <span className="event-type-tag departure">ETD</span>
                    <span className="time-val">{formatDateTime(departure.event_date_time)}</span>
                  </div>
                </div>

                <div className="leg-arrow-divider">
                  <ArrowRight size={18} />
                </div>

                <div className="port-col dest-col">
                  <span className="col-label">{isLast ? 'Final Port Arrival' : 'Next Transshipment Port'}</span>
                  <div className="port-locode-name">
                    {isLast ? (
                      <><strong>{destPort.code}</strong> — {destPort.name}</>
                    ) : (
                      <><strong>{resolvePort(legs[idx + 1]?.transport_call?.un_location_code).code}</strong> — {resolvePort(legs[idx + 1]?.transport_call?.un_location_code).name}</>
                    )}
                  </div>
                  <div className="schedule-event-time">
                    <span className="event-type-tag arrival">ETA</span>
                    <span className="time-val">{formatDateTime(arrival.event_date_time)}</span>
                  </div>
                </div>
              </div>

              {/* Cut-off times if available on this leg */}
              {Array.isArray(leg.cut_off_times) && leg.cut_off_times.length > 0 && (
                <div className="leg-cutoffs-container">
                  <div className="cutoff-title">
                    <Clock size={12} />
                    <span>Cut-Off Deadlines:</span>
                  </div>
                  <div className="cutoff-chips-wrap">
                    {leg.cut_off_times.map((co, cIdx) => (
                      <div key={cIdx} className="cutoff-chip" title={co.cut_off_type}>
                        <span className="co-name">{co.cut_off_type}:</span>
                        <span className="co-date">{formatDateTime(co.cut_off_date_time)}</span>
                      </div>
                    ))}
                  </div>
                </div>
              )}
            </div>
          );
        })}
      </div>
    </div>
  );
}
