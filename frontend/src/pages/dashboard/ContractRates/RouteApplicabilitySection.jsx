import React from 'react';
import {
  Compass,
  Anchor,
  MapPin,
  Truck,
  ArrowRight,
  Info,
  Ship,
} from 'lucide-react';

/**
 * RouteApplicabilitySection.jsx
 *
 * Displays trade lane and routing conditions covered by the contract offer:
 *  - Ports of Loading (POLs) & Ports of Discharge (PODs)
 *  - Inland Origins & Destinations
 *  - Origin / Destination Dry Ports
 *  - Transport Modes & Shipment Terms
 */
export default function RouteApplicabilitySection({ offer }) {
  if (!offer) return null;

  const pols = Array.isArray(offer.PortsOfLoading) ? offer.PortsOfLoading : [];
  const pods = Array.isArray(offer.PortsOfDischarge) ? offer.PortsOfDischarge : [];
  const origins = Array.isArray(offer.Origins) ? offer.Origins : [];
  const destinations = Array.isArray(offer.Destinations) ? offer.Destinations : [];
  const originDryPorts = Array.isArray(offer.OriginDryPorts) ? offer.OriginDryPorts : [];
  const destinationDryports = Array.isArray(offer.DestinationDryports) ? offer.DestinationDryports : [];

  return (
    <div className="cr-card cr-route-card" data-testid="route-applicability-section">
      <div className="cr-card-header">
        <div className="cr-card-title-group">
          <div className="cr-card-badge-row">
            <span className="cr-badge cr-badge-route">TRADE LANE APPLICABILITY</span>
            <span className="cr-badge cr-badge-terms">{offer.ShipmentTerms || 'CY/CY'}</span>
          </div>
          <h3 className="cr-card-title">Geographic Routing & Port Applicability</h3>
        </div>
      </div>

      <div className="cr-route-lanes-container">
        {/* Origin Side */}
        <div className="cr-lane-column cr-origin-lane" data-testid="origin-lane-column">
          <div className="cr-lane-header">
            <div className="cr-lane-icon origin-icon">
              <Anchor size={16} />
            </div>
            <div>
              <h4 className="cr-lane-title">Origin & Loading Ports</h4>
              <span className="cr-lane-sub">
                Method: {offer.OriginShipmentMethod || 'FCL'} • Mode: {offer.OriginModeOfTransport || 'VESSEL'}
              </span>
            </div>
          </div>

          {/* Ports of Loading */}
          <div className="cr-location-group">
            <span className="cr-location-type-label">Ports of Loading ({pols.length})</span>
            {pols.length > 0 ? (
              <div className="cr-pills-wrap">
                {pols.map((p, idx) => (
                  <div key={idx} className="cr-port-badge pol-badge" data-testid={`pol-badge-${idx}`}>
                    <Anchor size={12} />
                    <span className="cr-locode">{p.UnCode || 'UNKNOWN'}</span>
                  </div>
                ))}
              </div>
            ) : (
              <span className="cr-text-muted">No specific POL restriction specified (Worldwide)</span>
            )}
          </div>

          {/* Inland Origins */}
          {origins.length > 0 && (
            <div className="cr-location-group">
              <span className="cr-location-type-label">Origins ({origins.length})</span>
              <div className="cr-pills-wrap">
                {origins.map((loc, idx) => (
                  <div key={idx} className="cr-port-badge" data-testid={`origin-badge-${idx}`}>
                    <MapPin size={12} />
                    <span className="cr-locode">{loc.UnCode}</span>
                    {loc.LocationName && <span className="cr-loc-name">({loc.LocationName})</span>}
                  </div>
                ))}
              </div>
            </div>
          )}

          {/* Origin Dry Ports */}
          {originDryPorts.length > 0 && (
            <div className="cr-location-group">
              <span className="cr-location-type-label">Origin Dry Ports ({originDryPorts.length})</span>
              <div className="cr-pills-wrap">
                {originDryPorts.map((loc, idx) => (
                  <div key={idx} className="cr-port-badge dry-port" data-testid={`origin-dryport-${idx}`}>
                    <Truck size={12} />
                    <span className="cr-locode">{loc.UnCode}</span>
                    {loc.LocationName && <span className="cr-loc-name">({loc.LocationName})</span>}
                  </div>
                ))}
              </div>
            </div>
          )}
        </div>

        {/* Lane Connector */}
        <div className="cr-lane-divider" aria-hidden="true">
          <div className="cr-lane-divider-line" />
          <div className="cr-lane-divider-icon">
            <ArrowRight size={18} />
          </div>
          <div className="cr-lane-divider-line" />
        </div>

        {/* Destination Side */}
        <div className="cr-lane-column cr-dest-lane" data-testid="dest-lane-column">
          <div className="cr-lane-header">
            <div className="cr-lane-icon dest-icon">
              <Ship size={16} />
            </div>
            <div>
              <h4 className="cr-lane-title">Destination & Discharge Ports</h4>
              <span className="cr-lane-sub">
                Method: {offer.DestinationShipmentMethod || 'FCL'} • Mode: {offer.DestinationModeOfTransport || 'VESSEL'}
              </span>
            </div>
          </div>

          {/* Ports of Discharge */}
          <div className="cr-location-group">
            <span className="cr-location-type-label">Ports of Discharge ({pods.length})</span>
            {pods.length > 0 ? (
              <div className="cr-pills-wrap">
                {pods.map((p, idx) => (
                  <div key={idx} className="cr-port-badge pod-badge" data-testid={`pod-badge-${idx}`}>
                    <Ship size={12} />
                    <span className="cr-locode">{p.UnCode || 'UNKNOWN'}</span>
                  </div>
                ))}
              </div>
            ) : (
              <span className="cr-text-muted">No specific POD restriction specified (Worldwide)</span>
            )}
          </div>

          {/* Inland Destinations */}
          {destinations.length > 0 && (
            <div className="cr-location-group">
              <span className="cr-location-type-label">Destinations ({destinations.length})</span>
              <div className="cr-pills-wrap">
                {destinations.map((loc, idx) => (
                  <div key={idx} className="cr-port-badge" data-testid={`dest-badge-${idx}`}>
                    <MapPin size={12} />
                    <span className="cr-locode">{loc.UnCode}</span>
                    {loc.LocationName && <span className="cr-loc-name">({loc.LocationName})</span>}
                  </div>
                ))}
              </div>
            </div>
          )}

          {/* Destination Dry Ports */}
          {destinationDryports.length > 0 && (
            <div className="cr-location-group">
              <span className="cr-location-type-label">Destination Dry Ports ({destinationDryports.length})</span>
              <div className="cr-pills-wrap">
                {destinationDryports.map((loc, idx) => (
                  <div key={idx} className="cr-port-badge dry-port" data-testid={`dest-dryport-${idx}`}>
                    <Truck size={12} />
                    <span className="cr-locode">{loc.UnCode}</span>
                    {loc.LocationName && <span className="cr-loc-name">({loc.LocationName})</span>}
                  </div>
                ))}
              </div>
            </div>
          )}
        </div>
      </div>

      <div className="cr-notice-banner">
        <Info size={14} />
        <span>
          <strong>Provider Query Scope:</strong> The MSC Rate Integration API resolves contract offers globally by Offer Reference & Rate Holder. Routing parameters are evaluated post-retrieval against container line items.
        </span>
      </div>
    </div>
  );
}

