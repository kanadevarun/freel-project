import React, { useState, useEffect } from 'react';
import { X, Layers, Clock, AlertCircle, Loader2, ArrowRight } from 'lucide-react';
import { mscContractRatesService, formatCurrencyAmount, formatContractDate } from '../../../services/mscContractRatesService';

/**
 * OfferVersionDrawer.jsx
 *
 * Slide-over drawer displaying all historical revisions of a specific MSC offer reference:
 *  - Queries GET /api/v1/carriers/msc/contract-rates/offers/:ref/versions
 *  - Displays version numbers, validity intervals, freight amounts, and updated timestamps
 */
export default function OfferVersionDrawer({ offerReference, onClose, onSelectVersion }) {
  const [versions, setVersions] = useState([]);
  const [isLoading, setIsLoading] = useState(true);
  const [error, setError] = useState(null);

  useEffect(() => {
    let isMounted = true;
    if (!offerReference) return;

    setIsLoading(true);
    setError(null);

    mscContractRatesService
      .listOfferVersions(offerReference)
      .then((data) => {
        if (isMounted) {
          const list = Array.isArray(data) ? data : (data?.data || []);
          setVersions(list);
          setIsLoading(false);
        }
      })
      .catch((err) => {
        if (isMounted) {
          setError(err?.message || 'Failed to load offer version history.');
          setIsLoading(false);
        }
      });

    return () => {
      isMounted = false;
    };
  }, [offerReference]);

  useEffect(() => {
    const handleKeyDown = (e) => {
      if (e.key === 'Escape') {
        onClose?.();
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [onClose]);

  return (
    <div className="cr-drawer-backdrop" onClick={onClose} data-testid="offer-version-drawer">
      <div className="cr-drawer-panel" onClick={(e) => e.stopPropagation()}>
        {/* Header */}
        <div className="cr-drawer-header">
          <div className="cr-drawer-title-group">
            <span className="cr-badge cr-badge-ref">OFFER REF: {offerReference}</span>
            <h3 className="cr-drawer-title">Offer Revision & Amendment History</h3>
          </div>
          <button
            type="button"
            className="cr-drawer-close-btn"
            onClick={onClose}
            data-testid="btn-close-version-drawer"
            aria-label="Close"
          >
            <X size={18} />
          </button>
        </div>

        {/* Content */}
        <div className="cr-drawer-body">
          {isLoading && (
            <div className="cr-drawer-loading" data-testid="drawer-loading">
              <Loader2 size={24} className="cr-spinner" />
              <span>Fetching agreement versions from database...</span>
            </div>
          )}

          {error && (
            <div className="cr-drawer-error" role="alert" data-testid="drawer-error">
              <AlertCircle size={16} />
              <span>{error}</span>
            </div>
          )}

          {!isLoading && !error && versions.length === 0 && (
            <div className="cr-drawer-empty" data-testid="drawer-empty-versions">
              <Clock size={24} />
              <p>No historical revisions found for offer reference "{offerReference}".</p>
            </div>
          )}

          {!isLoading && !error && versions.length > 0 && (
            <div className="cr-version-timeline" data-testid="version-timeline">
              {versions.map((ver, idx) => (
                <div key={ver.id || idx} className="cr-version-card" data-testid={`version-item-${ver.version}`}>
                  <div className="cr-version-badge-row">
                    <span className="cr-badge cr-badge-version">Version {ver.version}</span>
                    <span className="cr-version-date">
                      Saved: {formatContractDate(ver.created_at || ver.updated_at)}
                    </span>
                  </div>

                  <div className="cr-version-details-grid">
                    <div>
                      <span className="cr-meta-label">Ocean Freight:</span>
                      <span className="cr-version-freight">
                        {formatCurrencyAmount(ver.freight_amount, ver.freight_currency || 'USD')}
                      </span>
                    </div>

                    <div>
                      <span className="cr-meta-label">Validity:</span>
                      <span className="cr-version-validity">
                        {formatContractDate(ver.valid_from)} → {formatContractDate(ver.valid_to)}
                      </span>
                    </div>

                    {(ver.origin_port || ver.destination_port) && (
                      <div>
                        <span className="cr-meta-label">Trade Lane:</span>
                        <span className="cr-version-lane">
                          {ver.origin_port || 'ORIGIN'} <ArrowRight size={11} inline="true" /> {ver.destination_port || 'DEST'}
                        </span>
                      </div>
                    )}
                  </div>

                  {onSelectVersion && (
                    <div className="cr-version-actions">
                      <button
                        type="button"
                        className="cr-btn-inspect-version"
                        onClick={() => {
                          onSelectVersion(ver);
                          onClose();
                        }}
                        data-testid={`btn-select-version-${ver.version}`}
                      >
                        Inspect Version {ver.version}
                      </button>
                    </div>
                  )}
                </div>
              ))}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}

