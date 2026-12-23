import React from 'react';
import { Ship, Clock, ArrowRight, Eye, FilePlus, Anchor, CheckCircle2, AlertCircle } from 'lucide-react';
import { resolvePort } from './portDirectory';
import RouteJourneyTimeline from './RouteJourneyTimeline';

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

export default function RouteCard({ solution, index, onSelectRoute, onUseForRFQ, carrier = 'msc' }) {
  if (!solution) return null;

  const displayCarrier = solution.carrier_code || (carrier ? carrier.toUpperCase() : 'MSC');

  const legs = Array.isArray(solution.legs) ? solution.legs : [];
  const firstLeg = legs[0];
  const lastLeg = legs[legs.length - 1];

  const originCode = solution.place_of_receipt?.location?.un_location_code ||
                     firstLeg?.transport_call?.un_location_code;
  const destCode = solution.place_of_delivery?.location?.un_location_code ||
                   lastLeg?.transport_call?.un_location_code;

  const originPort = resolvePort(originCode, solution.place_of_receipt?.location?.location_name);
  const destPort = resolvePort(destCode, solution.place_of_delivery?.location?.location_name);

  const primaryVessel = firstLeg?.transport_call?.vessel || {};
  const primaryService = firstLeg?.transport_call?.carrier_service_code;
  const primaryVoyage = firstLeg?.transport_call?.carrier_voyage_number;

  const departureTime = firstLeg?.transport_call?.departure?.event_date_time;
  const arrivalTime = lastLeg?.transport_call?.arrival?.event_date_time;

  const transitDays = solution.total_transit_time_days || '—';
  const legCount = solution.number_of_legs || legs.length || 1;
  const isDirect = legCount <= 1;

  // Extract cut-off times from first leg if available
  const cutOffs = Array.isArray(firstLeg?.cut_off_times) ? firstLeg.cut_off_times : [];
  const vgmCutOff = cutOffs.find(c => (c.cut_off_type || '').toUpperCase() === 'VGM');
  const docCutOff = cutOffs.find(c => (c.cut_off_type || '').toUpperCase().includes('DOC'));

  return (
    <div className="route-result-card" data-testid="route-card">
      <div className="rrc-top-bar">
        <div className="rrc-solution-badge">
          <span className="badge-carrier">{displayCarrier}</span>
          <span className="badge-sol-idx">Option #{index + 1}</span>
        </div>

        <div className="rrc-tags-group">
          {isDirect ? (
            <span className="direct-badge">
              <CheckCircle2 size={12} /> Direct Sailing
            </span>
          ) : (
            <span className="ts-badge">
              <Anchor size={12} /> {legCount - 1} Transshipment{legCount > 2 ? 's' : ''}
            </span>
          )}

          {solution.place_of_receipt?.service_type && (
            <span className="service-type-badge">
              Origin: {solution.place_of_receipt.service_type}
            </span>
          )}
          {solution.place_of_delivery?.service_type && (
            <span className="service-type-badge">
              Dest: {solution.place_of_delivery.service_type}
            </span>
          )}
        </div>
      </div>

      <div className="rrc-main-body">
        {/* Ports & Transit Summary */}
        <div className="rrc-corridor-row">
          <div className="corridor-port origin">
            <span className="locode-bold">{originPort.code}</span>
            <span className="port-subname">{originPort.name}</span>
            <div className="timing-badge etd">
              <span className="lbl">ETD:</span>
              <span className="val">{formatDateTime(departureTime)}</span>
            </div>
          </div>

          <div className="corridor-transit-center">
            <span className="transit-days-pill">
              <Clock size={13} /> {transitDays} Days
            </span>
            <div className="transit-arrow-track">
              <span className="track-line" />
              <Ship size={15} className="track-icon" />
              <span className="track-line" />
            </div>
            <span className="legs-note">{legCount} Leg{legCount > 1 ? 's' : ''}</span>
          </div>

          <div className="corridor-port dest">
            <span className="locode-bold">{destPort.code}</span>
            <span className="port-subname">{destPort.name}</span>
            <div className="timing-badge eta">
              <span className="lbl">ETA:</span>
              <span className="val">{formatDateTime(arrivalTime)}</span>
            </div>
          </div>
        </div>

        {/* Vessel & Service Details */}
        <div className="rrc-vessel-strip">
          <div className="vessel-badge-chip">
            <Ship size={14} />
            <span className="vessel-name-txt">{primaryVessel.vessel_name || 'Scheduled Vessel'}</span>
            {primaryVessel.vessel_imo_number && (
              <span className="vessel-imo-chip">IMO {primaryVessel.vessel_imo_number}</span>
            )}
          </div>

          {primaryVoyage && (
            <div className="voyage-badge-chip">
              <span className="lbl">Voyage:</span>
              <span className="val">{primaryVoyage}</span>
            </div>
          )}

          {primaryService && (
            <div className="service-badge-chip">
              <span className="lbl">Service:</span>
              <span className="val">{primaryService}</span>
            </div>
          )}

          {/* Quick Cut-Off preview */}
          {vgmCutOff && (
            <div className="cutoff-preview-chip">
              <span className="lbl">VGM Cut-Off:</span>
              <span className="val">{formatDateTime(vgmCutOff.cut_off_date_time)}</span>
            </div>
          )}
          {docCutOff && (
            <div className="cutoff-preview-chip">
              <span className="lbl">Doc Cut-Off:</span>
              <span className="val">{formatDateTime(docCutOff.cut_off_date_time)}</span>
            </div>
          )}
        </div>

        {/* Compact visual journey preview */}
        <div className="rrc-journey-timeline-wrap">
          <RouteJourneyTimeline solution={solution} compact={true} />
        </div>
      </div>

      {/* Card Action Footer */}
      <div className="rrc-footer">
        <div className="rrc-disclaimer-subtle">
          Indicative schedule • Subject to space & confirmation
        </div>

        <div className="rrc-buttons-row">
          <button
            type="button"
            className="btn-outline-action"
            onClick={() => onSelectRoute(solution)}
          >
            <Eye size={14} />
            <span>View Full Journey</span>
          </button>

          <button
            type="button"
            className="btn-rfq-action"
            onClick={() => onUseForRFQ(solution)}
            title="Prefill RFQ builder using this verified route corridor"
          >
            <FilePlus size={14} />
            <span>Use This Route for RFQ</span>
          </button>
        </div>
      </div>
    </div>
  );
}
