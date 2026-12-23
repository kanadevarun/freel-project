import React from 'react';
import {
  FileText,
  Calendar,
  Layers,
  Tag,
  Building2,
  Clock,
  ShieldCheck,
  CheckCircle2,
  HelpCircle,
} from 'lucide-react';
import { formatContractDate } from '../../../services/mscContractRatesService';

/**
 * ContractOverviewCard.jsx
 *
 * Renders verified contract header metadata:
 *  - Reference, Version, External Reference
 *  - Rate Card Type (e.g. SVC - Service Contract)
 *  - Tariff Tier
 *  - Validity Intervals (ValidFrom to ValidTo)
 *  - Quote Expiration Date
 *  - Authorized Rate Holders and NAC account baskets
 */
export default function ContractOverviewCard({ offer }) {
  if (!offer) return null;

  const rateHolders = Array.isArray(offer.RateHolders) ? offer.RateHolders : [];
  const nacCodes = Array.isArray(offer.NacCodes) ? offer.NacCodes : [];

  return (
    <div className="cr-card cr-overview-card" data-testid="contract-overview-card">
      <div className="cr-card-header">
        <div className="cr-card-title-group">
          <div className="cr-card-badge-row">
            <span className="cr-badge cr-badge-carrier">MSC MEDITERRANEAN SHIPPING COMPANY</span>
            <span className="cr-badge cr-badge-ref" data-testid="badge-offer-reference">
              REF: {offer.Reference || '—'}
            </span>
            <span className="cr-badge cr-badge-version" data-testid="badge-offer-version">
              v{offer.Version !== undefined && offer.Version !== null ? offer.Version : '1'}
            </span>
            {offer.RateCardType && (
              <span className="cr-badge cr-badge-type">
                TYPE: {offer.RateCardType}
              </span>
            )}
          </div>
          <h3 className="cr-card-title">Contract Overview & Agreement Metadata</h3>
        </div>
      </div>

      <div className="cr-overview-grid">
        {/* Row 1: External Reference & Tariff Tier */}
        <div className="cr-meta-item">
          <span className="cr-meta-label">
            <FileText size={14} />
            <span>External Reference</span>
          </span>
          <span className="cr-meta-value" data-testid="meta-external-reference">
            {offer.ExternalReference || '—'}
          </span>
        </div>

        <div className="cr-meta-item">
          <span className="cr-meta-label">
            <Layers size={14} />
            <span>Rate Card Type / Tariff Tier</span>
          </span>
          <span className="cr-meta-value">
            {offer.RateCardType || 'SVC'} {offer.TariffTier ? `(Tier ${offer.TariffTier})` : ''}
          </span>
        </div>

        {/* Row 2: Validity Dates */}
        <div className="cr-meta-item">
          <span className="cr-meta-label">
            <Calendar size={14} />
            <span>Agreement Validity Interval</span>
          </span>
          <span className="cr-meta-value cr-dates-value" data-testid="meta-validity-range">
            {formatContractDate(offer.ValidFrom)} → {formatContractDate(offer.ValidTo)}
          </span>
        </div>

        <div className="cr-meta-item">
          <span className="cr-meta-label">
            <Clock size={14} />
            <span>Quote Expiration Date</span>
          </span>
          <span className="cr-meta-value" data-testid="meta-quote-expiration">
            {offer.QuoteExpirationDate ? formatContractDate(offer.QuoteExpirationDate) : 'Not specified by carrier'}
          </span>
        </div>

        {/* Row 3: Shipment Terms & Methods */}
        <div className="cr-meta-item">
          <span className="cr-meta-label">
            <Tag size={14} />
            <span>Shipment Terms</span>
          </span>
          <span className="cr-meta-value cr-highlight-term" data-testid="meta-shipment-terms">
            {offer.ShipmentTerms || 'CY/CY'}
          </span>
        </div>

        <div className="cr-meta-item">
          <span className="cr-meta-label">
            <ShieldCheck size={14} />
            <span>Origin / Destination Method</span>
          </span>
          <span className="cr-meta-value">
            {offer.OriginShipmentMethod || 'FCL'} / {offer.DestinationShipmentMethod || 'FCL'}
          </span>
        </div>
      </div>

      {/* Authorized Rate Holders Section */}
      <div className="cr-sub-section">
        <h4 className="cr-sub-title">
          <Building2 size={15} />
          <span>Authorized Rate Holders ({rateHolders.length})</span>
        </h4>
        {rateHolders.length > 0 ? (
          <div className="cr-rate-holders-list" data-testid="rate-holders-list">
            {rateHolders.map((holder, idx) => (
              <div key={idx} className="cr-rate-holder-pill" data-testid={`rate-holder-${idx}`}>
                <span className="cr-holder-code">{holder.MscCode || holder.Code || 'MSC-CODE'}</span>
                <span className="cr-holder-name">{holder.Name || 'Authorized Contracting Entity'}</span>
              </div>
            ))}
          </div>
        ) : (
          <p className="cr-empty-subtext">No rate holders explicitly itemized in agreement header.</p>
        )}
      </div>

      {/* Named Account Codes (NAC) & Baskets Section */}
      {nacCodes.length > 0 && (
        <div className="cr-sub-section">
          <h4 className="cr-sub-title">
            <Tag size={15} />
            <span>Named Account Codes & Baskets ({nacCodes.length})</span>
          </h4>
          <div className="cr-nac-grid" data-testid="nac-codes-list">
            {nacCodes.map((nac, nIdx) => (
              <div key={nIdx} className="cr-nac-card">
                {Array.isArray(nac.Baskets) && nac.Baskets.map((b, bIdx) => (
                  <div key={bIdx} className="cr-basket-item">
                    <span className="cr-basket-code">{b.NacCode || `BASKET-${bIdx + 1}`}</span>
                    {Array.isArray(b.NamedAccounts) && b.NamedAccounts.length > 0 && (
                      <span className="cr-basket-accounts">
                        {b.NamedAccounts.map((a) => a.Name || a.MscCode).join(', ')}
                      </span>
                    )}
                  </div>
                ))}
              </div>
            ))}
          </div>
        </div>
      )}
    </div>
  );
}

