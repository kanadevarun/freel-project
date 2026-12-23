import React, { useState, useEffect } from 'react';
import { X, AlertCircle, Loader2, DollarSign, Calendar, Layers, ShieldCheck, ArrowRight, Anchor, Ship } from 'lucide-react';
import { mscContractRatesService, formatCurrencyAmount, formatContractDate } from '../../../services/mscContractRatesService';

/**
 * OfferDetailDrawer.jsx
 *
 * Slide-over drawer displaying full details and normalized charges for a saved offer:
 *  - Queries GET /api/v1/carriers/msc/contract-rates/:offerId
 *  - Header metadata, routing, freight amounts
 *  - Normalized child accessorial charges from carrier_msc_contract_rate_charges
 */
export default function OfferDetailDrawer({ offerId, onClose, onLoadIntoExplorer }) {
  const [data, setData] = useState(null);
  const [isLoading, setIsLoading] = useState(true);
  const [error, setError] = useState(null);

  useEffect(() => {
    let isMounted = true;
    if (!offerId) return;

    setIsLoading(true);
    setError(null);

    mscContractRatesService
      .getOfferById(offerId)
      .then((res) => {
        if (isMounted) {
          setData(res?.data || res);
          setIsLoading(false);
        }
      })
      .catch((err) => {
        if (isMounted) {
          setError(err?.message || 'Failed to retrieve offer details.');
          setIsLoading(false);
        }
      });

    return () => {
      isMounted = false;
    };
  }, [offerId]);

  useEffect(() => {
    const handleKeyDown = (e) => {
      if (e.key === 'Escape') {
        onClose?.();
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [onClose]);

  const offer = data?.offer;
  const charges = Array.isArray(data?.charges) ? data.charges : [];

  return (
    <div className="cr-drawer-backdrop" onClick={onClose} data-testid="offer-detail-drawer">
      <div className="cr-drawer-panel" onClick={(e) => e.stopPropagation()}>
        {/* Header */}
        <div className="cr-drawer-header">
          <div className="cr-drawer-title-group">
            <span className="cr-badge cr-badge-ref">
              OFFER #{offerId} • {offer?.offer_reference || 'MSC OFFER'}
            </span>
            <h3 className="cr-drawer-title">Saved Contract Rate Offer Details</h3>
          </div>
          <button
            type="button"
            className="cr-drawer-close-btn"
            onClick={onClose}
            data-testid="btn-close-detail-drawer"
            aria-label="Close"
          >
            <X size={18} />
          </button>
        </div>

        {/* Body */}
        <div className="cr-drawer-body">
          {isLoading && (
            <div className="cr-drawer-loading" data-testid="detail-loading">
              <Loader2 size={24} className="cr-spinner" />
              <span>Loading saved offer from repository...</span>
            </div>
          )}

          {error && (
            <div className="cr-drawer-error" role="alert" data-testid="detail-error">
              <AlertCircle size={16} />
              <span>{error}</span>
            </div>
          )}

          {!isLoading && !error && offer && (
            <div className="cr-detail-content">
              {/* Summary Cards Grid */}
              <div className="cr-detail-summary-grid">
                <div className="cr-detail-summary-item">
                  <span className="cr-meta-label">Carrier & SCAC:</span>
                  <span className="cr-meta-value">
                    {offer.carrier_code?.toUpperCase() || 'MSC'} ({offer.carrier_scac || 'MSCU'})
                  </span>
                </div>

                <div className="cr-detail-summary-item">
                  <span className="cr-meta-label">Contract Version:</span>
                  <span className="cr-meta-value">Version {offer.version || '1'}</span>
                </div>

                <div className="cr-detail-summary-item">
                  <span className="cr-meta-label">Rate Holder Code:</span>
                  <span className="cr-meta-value">{offer.rate_holder_code || '—'}</span>
                </div>

                <div className="cr-detail-summary-item">
                  <span className="cr-meta-label">Search Reason:</span>
                  <span className="cr-meta-value">{offer.reason || 'RateInquiry'}</span>
                </div>

                <div className="cr-detail-summary-item">
                  <span className="cr-meta-label">Base Ocean Freight:</span>
                  <span className="cr-detail-freight">
                    {formatCurrencyAmount(offer.freight_amount, offer.freight_currency || 'USD')}
                  </span>
                </div>

                <div className="cr-detail-summary-item">
                  <span className="cr-meta-label">Validity Period:</span>
                  <span className="cr-meta-value">
                    {formatContractDate(offer.valid_from)} → {formatContractDate(offer.valid_to)}
                  </span>
                </div>

                <div className="cr-detail-summary-item full-width">
                  <span className="cr-meta-label">Port Pair / Trade Lane:</span>
                  <span className="cr-meta-value">
                    {offer.origin_port || 'ORIGIN'} ({offer.origin_name || 'POL'}){' '}
                    <ArrowRight size={12} inline="true" />{' '}
                    {offer.destination_port || 'DEST'} ({offer.destination_name || 'POD'})
                  </span>
                </div>
              </div>

              {/* Normalized Charges Breakdown */}
              <div className="cr-detail-charges-section">
                <h4 className="cr-sub-title">
                  <DollarSign size={15} />
                  <span>Itemized Surcharges & Accessorial Fees ({charges.length})</span>
                </h4>

                {charges.length > 0 ? (
                  <table className="cr-rates-table">
                    <thead>
                      <tr>
                        <th>Code</th>
                        <th>Name</th>
                        <th>Amount</th>
                        <th>Level</th>
                        <th>Calculation</th>
                      </tr>
                    </thead>
                    <tbody>
                      {charges.map((ch, idx) => (
                        <tr key={ch.id || idx}>
                          <td>
                            <span className="cr-charge-code-pill">{ch.charge_code}</span>
                          </td>
                          <td>{ch.charge_name}</td>
                          <td>
                            <span className="cr-table-amount">
                              {formatCurrencyAmount(ch.amount, ch.currency)}
                            </span>
                          </td>
                          <td>
                            <span className="cr-charge-level-badge">
                              {ch.charge_level || 'Equipment'}
                            </span>
                          </td>
                          <td>{ch.calculation_type || 'FixedAmount'}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                ) : (
                  <p className="cr-empty-subtext">No accessorial charges associated with this offer record.</p>
                )}
              </div>

              {/* Actions Footer */}
              {onLoadIntoExplorer && (
                <div className="cr-drawer-footer">
                  <button
                    type="button"
                    className="cr-btn-primary"
                    onClick={() => {
                      onLoadIntoExplorer(offer);
                      onClose();
                    }}
                    data-testid="btn-load-into-explorer"
                  >
                    Load into Contract Rate Explorer
                  </button>
                </div>
              )}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}

