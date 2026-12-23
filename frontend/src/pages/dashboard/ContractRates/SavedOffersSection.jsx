import React, { useState, useEffect, useCallback } from 'react';
import {
  Search,
  Filter,
  RotateCcw,
  Layers,
  ArrowRight,
  Eye,
  History,
  AlertCircle,
  Loader2,
  ChevronLeft,
  ChevronRight,
  Clock,
} from 'lucide-react';
import { mscContractRatesService, formatCurrencyAmount, formatContractDate } from '../../../services/mscContractRatesService';
import OfferDetailDrawer from './OfferDetailDrawer';
import OfferVersionDrawer from './OfferVersionDrawer';

/**
 * SavedOffersSection.jsx
 *
 * Displays saved MSC contract rate offers persisted to the database:
 *  - Filtering by Offer Reference, Rate Holder Code, and text search
 *  - Pagination support (limit/offset)
 *  - Inspect full offer details and normalized charges
 *  - Inspect version history drawer
 */
export default function SavedOffersSection({ onSelectForSearch }) {
  const [offers, setOffers] = useState([]);
  const [total, setTotal] = useState(0);
  const [limit] = useState(10);
  const [offset, setOffset] = useState(0);

  const [searchFilter, setSearchFilter] = useState('');
  const [refFilter, setRefFilter] = useState('');
  const [holderFilter, setHolderFilter] = useState('');

  const [isLoading, setIsLoading] = useState(true);
  const [error, setError] = useState(null);

  // Drawers
  const [detailOfferId, setDetailOfferId] = useState(null);
  const [versionOfferRef, setVersionOfferRef] = useState(null);

  const fetchOffers = useCallback(async () => {
    setIsLoading(true);
    setError(null);
    try {
      const res = await mscContractRatesService.listSavedOffers({
        offerReference: refFilter.trim() || undefined,
        rateHolderCode: holderFilter.trim() || undefined,
        search: searchFilter.trim() || undefined,
        limit,
        offset,
      });

      const payload = res?.data || res;
      setOffers(Array.isArray(payload.items) ? payload.items : []);
      setTotal(payload.total || 0);
    } catch (err) {
      setError(err?.message || 'Failed to load saved contract rate offers.');
      setOffers([]);
    } finally {
      setIsLoading(false);
    }
  }, [refFilter, holderFilter, searchFilter, limit, offset]);

  useEffect(() => {
    fetchOffers();
  }, [fetchOffers]);

  const handleApplyFilters = (e) => {
    if (e) e.preventDefault();
    setOffset(0);
    fetchOffers();
  };

  const handleClearFilters = () => {
    setSearchFilter('');
    setRefFilter('');
    setHolderFilter('');
    setOffset(0);
  };

  const totalPages = Math.ceil(total / limit) || 1;
  const currentPage = Math.floor(offset / limit) + 1;

  return (
    <div className="cr-card cr-saved-offers-card" data-testid="saved-offers-section">
      <div className="cr-card-header">
        <div className="cr-card-title-group">
          <div className="cr-card-badge-row">
            <span className="cr-badge cr-badge-repo">PERSISTENT REPOSITORY</span>
            <span className="cr-badge cr-badge-count" data-testid="saved-offers-total-badge">
              SAVED OFFERS: {total}
            </span>
          </div>
          <h3 className="cr-card-title">Saved Contract Rates & Audit Records</h3>
        </div>

        <button
          type="button"
          className="cr-btn-secondary"
          onClick={fetchOffers}
          disabled={isLoading}
          data-testid="btn-refresh-saved-offers"
        >
          <RotateCcw size={14} className={isLoading ? 'cr-spinner' : ''} />
          <span>Refresh</span>
        </button>
      </div>

      {/* Filter Bar */}
      <form className="cr-saved-filter-bar" onSubmit={handleApplyFilters}>
        <div className="cr-saved-filter-inputs">
          <div className="cr-saved-input-wrap">
            <Search size={14} />
            <input
              type="text"
              className="cr-input-sm"
              placeholder="Search reference, ports, rate holder..."
              value={searchFilter}
              onChange={(e) => setSearchFilter(e.target.value)}
              data-testid="input-saved-search"
            />
          </div>

          <div className="cr-saved-input-wrap">
            <input
              type="text"
              className="cr-input-sm"
              placeholder="Offer Reference..."
              value={refFilter}
              onChange={(e) => setRefFilter(e.target.value)}
              data-testid="input-saved-ref-filter"
            />
          </div>

          <div className="cr-saved-input-wrap">
            <input
              type="text"
              className="cr-input-sm"
              placeholder="Rate Holder..."
              value={holderFilter}
              onChange={(e) => setHolderFilter(e.target.value)}
              data-testid="input-saved-holder-filter"
            />
          </div>
        </div>

        <div className="cr-saved-filter-actions">
          <button
            type="submit"
            className="cr-btn-primary cr-btn-sm"
            data-testid="btn-apply-saved-filters"
          >
            <Filter size={13} />
            <span>Filter</span>
          </button>
          {(searchFilter || refFilter || holderFilter) && (
            <button
              type="button"
              className="cr-btn-secondary cr-btn-sm"
              onClick={handleClearFilters}
              data-testid="btn-clear-saved-filters"
            >
              Clear
            </button>
          )}
        </div>
      </form>

      {/* Error Banner */}
      {error && (
        <div className="cr-error-banner" role="alert" data-testid="saved-offers-error">
          <AlertCircle size={16} />
          <span>{error}</span>
          <button type="button" className="cr-btn-retry" onClick={fetchOffers}>
            Retry
          </button>
        </div>
      )}

      {/* Table Content */}
      {isLoading ? (
        <div className="cr-loading-state" data-testid="saved-offers-loading">
          <Loader2 size={24} className="cr-spinner" />
          <span>Loading saved offers from database...</span>
        </div>
      ) : offers.length > 0 ? (
        <div className="cr-table-responsive">
          <table className="cr-saved-table" data-testid="saved-offers-table">
            <thead>
              <tr>
                <th>Offer Reference</th>
                <th>Version</th>
                <th>Rate Holder</th>
                <th>Trade Lane (POL → POD)</th>
                <th>Ocean Freight</th>
                <th>Validity Interval</th>
                <th>Saved Date</th>
                <th>Actions</th>
              </tr>
            </thead>
            <tbody>
              {offers.map((item) => (
                <tr key={item.id} data-testid={`saved-offer-row-${item.id}`}>
                  <td>
                    <span className="cr-table-ref" data-testid={`row-ref-${item.id}`}>
                      {item.offer_reference}
                    </span>
                  </td>
                  <td>
                    <span className="cr-badge cr-badge-version">v{item.version}</span>
                  </td>
                  <td>
                    <span className="cr-table-holder">{item.rate_holder_code}</span>
                  </td>
                  <td>
                    <span className="cr-table-lane">
                      {item.origin_port || 'ORIG'} <ArrowRight size={11} inline="true" /> {item.destination_port || 'DEST'}
                    </span>
                  </td>
                  <td>
                    <span className="cr-table-amount">
                      {formatCurrencyAmount(item.freight_amount, item.freight_currency || 'USD')}
                    </span>
                  </td>
                  <td>
                    <span className="cr-table-dates">
                      {formatContractDate(item.valid_from)} → {formatContractDate(item.valid_to)}
                    </span>
                  </td>
                  <td>
                    <span className="cr-table-time">
                      {formatContractDate(item.created_at || item.updated_at)}
                    </span>
                  </td>
                  <td>
                    <div className="cr-table-actions">
                      <button
                        type="button"
                        className="cr-action-icon-btn"
                        onClick={() => setDetailOfferId(item.id)}
                        data-testid={`btn-inspect-offer-${item.id}`}
                        title="View details & accessorial charges"
                      >
                        <Eye size={15} />
                        <span>Inspect</span>
                      </button>

                      <button
                        type="button"
                        className="cr-action-icon-btn"
                        onClick={() => setVersionOfferRef(item.offer_reference)}
                        data-testid={`btn-versions-offer-${item.id}`}
                        title="View version amendments"
                      >
                        <History size={15} />
                        <span>Versions</span>
                      </button>

                      {onSelectForSearch && (
                        <button
                          type="button"
                          className="cr-action-icon-btn cr-action-requery"
                          onClick={() =>
                            onSelectForSearch({
                              offer_reference: item.offer_reference,
                              rate_holder_code: item.rate_holder_code,
                              reason: item.reason || 'RateInquiry',
                            })
                          }
                          data-testid={`btn-requery-offer-${item.id}`}
                          title="Re-query in Live Explorer"
                        >
                          <Search size={15} />
                          <span>Explorer</span>
                        </button>
                      )}
                    </div>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      ) : (
        <div className="cr-empty-saved-state" data-testid="saved-offers-empty">
          <Clock size={28} />
          <h4>No saved contract rate offers found</h4>
          <p>Search for an MSC contract rate card in the Explorer tab to persist offers here.</p>
        </div>
      )}

      {/* Pagination Footer */}
      {total > limit && (
        <div className="cr-pagination-row" data-testid="saved-offers-pagination">
          <span className="cr-pagination-info">
            Showing {offset + 1}–{Math.min(offset + limit, total)} of {total} records
          </span>

          <div className="cr-pagination-controls">
            <button
              type="button"
              className="cr-page-btn"
              disabled={offset === 0 || isLoading}
              onClick={() => setOffset((prev) => Math.max(0, prev - limit))}
              data-testid="btn-prev-page"
            >
              <ChevronLeft size={16} />
              <span>Previous</span>
            </button>

            <span className="cr-page-indicator">
              Page {currentPage} of {totalPages}
            </span>

            <button
              type="button"
              className="cr-page-btn"
              disabled={offset + limit >= total || isLoading}
              onClick={() => setOffset((prev) => prev + limit)}
              data-testid="btn-next-page"
            >
              <span>Next</span>
              <ChevronRight size={16} />
            </button>
          </div>
        </div>
      )}

      {/* Drawers */}
      {detailOfferId && (
        <OfferDetailDrawer
          offerId={detailOfferId}
          onClose={() => setDetailOfferId(null)}
          onLoadIntoExplorer={(offerRecord) => {
            if (onSelectForSearch) {
              onSelectForSearch({
                offer_reference: offerRecord.offer_reference,
                rate_holder_code: offerRecord.rate_holder_code,
                reason: offerRecord.reason || 'RateInquiry',
              });
            }
          }}
        />
      )}

      {versionOfferRef && (
        <OfferVersionDrawer
          offerReference={versionOfferRef}
          onClose={() => setVersionOfferRef(null)}
          onSelectVersion={(ver) => {
            if (onSelectForSearch) {
              onSelectForSearch({
                offer_reference: ver.offer_reference,
                rate_holder_code: ver.rate_holder_code,
                reason: ver.reason || 'RateInquiry',
              });
            }
          }}
        />
      )}
    </div>
  );
}

