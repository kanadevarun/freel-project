import React, { useState, useEffect, useCallback } from 'react';
import {
  Search,
  Database,
  Calendar,
  FileText,
  MapPin,
  RefreshCw,
  ChevronLeft,
  ChevronRight,
  Eye,
  FilePlus,
  AlertCircle,
  Package,
} from 'lucide-react';
import {
  oneContractRatesService,
  formatCurrencyAmount,
  formatContractDate,
} from '../../../services/oneContractRatesService';
import { resolvePort } from '../Schedules/portDirectory';

/**
 * OneSavedRatesSection.jsx
 *
 * Tab component for searching and inspecting persisted ONE contract rates from organization DB.
 * Allows filtering by contract number, corridor ports, and inquiry batch IDs.
 */
export default function OneSavedRatesSection({ onSelectForInspection, onUseInRFQ }) {
  const [items, setItems] = useState([]);
  const [total, setTotal] = useState(0);
  const [limit] = useState(15);
  const [offset, setOffset] = useState(0);
  const [isLoading, setIsLoading] = useState(false);
  const [error, setError] = useState(null);

  // Filters
  const [contractNumber, setContractNumber] = useState('');
  const [placeOfReceipt, setPlaceOfReceipt] = useState('');
  const [placeOfDelivery, setPlaceOfDelivery] = useState('');
  const [inquiryId, setInquiryId] = useState('');
  const [activeOnly, setActiveOnly] = useState(false);

  const fetchRates = useCallback(async () => {
    setIsLoading(true);
    setError(null);
    try {
      const resp = await oneContractRatesService.listSavedRates({
        contractNumber,
        placeOfReceipt,
        placeOfDelivery,
        inquiryId,
        activeOnly,
        limit,
        offset,
      });

      const payload = resp?.data || resp || {};
      const rateItems = Array.isArray(payload.items) ? payload.items : [];
      setItems(rateItems);
      setTotal(payload.total || rateItems.length);
    } catch (err) {
      console.error('Failed to list saved ONE contract rates:', err);
      setError(err?.message || 'Failed to retrieve saved contract rates from repository.');
    } finally {
      setIsLoading(false);
    }
  }, [contractNumber, placeOfReceipt, placeOfDelivery, inquiryId, activeOnly, limit, offset]);

  useEffect(() => {
    fetchRates();
  }, [fetchRates]);

  const handleSearchSubmit = (e) => {
    e.preventDefault();
    setOffset(0);
    fetchRates();
  };

  const handleResetFilters = () => {
    setContractNumber('');
    setPlaceOfReceipt('');
    setPlaceOfDelivery('');
    setInquiryId('');
    setActiveOnly(false);
    setOffset(0);
  };

  return (
    <div className="cr-saved-section one-saved-section" data-testid="one-saved-rates-section">
      {/* ── 1. Filter Bar ── */}
      <form className="cr-saved-filters-bar" onSubmit={handleSearchSubmit}>
        <div className="filter-input-wrap">
          <FileText size={14} />
          <input
            type="text"
            className="filter-input"
            placeholder="Filter by Contract Number..."
            value={contractNumber}
            onChange={(e) => setContractNumber(e.target.value)}
            data-testid="filter-contract-number"
          />
        </div>

        <div className="filter-input-wrap">
          <MapPin size={14} />
          <input
            type="text"
            className="filter-input"
            placeholder="Origin LOCODE (e.g. SGSIN)..."
            value={placeOfReceipt}
            maxLength={5}
            onChange={(e) => setPlaceOfReceipt(e.target.value.toUpperCase())}
            data-testid="filter-origin"
          />
        </div>

        <div className="filter-input-wrap">
          <MapPin size={14} />
          <input
            type="text"
            className="filter-input"
            placeholder="Dest LOCODE (e.g. USLAX)..."
            value={placeOfDelivery}
            maxLength={5}
            onChange={(e) => setPlaceOfDelivery(e.target.value.toUpperCase())}
            data-testid="filter-destination"
          />
        </div>

        <div className="filter-input-wrap">
          <Search size={14} />
          <input
            type="text"
            className="filter-input"
            placeholder="Inquiry ID..."
            value={inquiryId}
            onChange={(e) => setInquiryId(e.target.value)}
            data-testid="filter-inquiry-id"
          />
        </div>

        <label className="filter-checkbox-label">
          <input
            type="checkbox"
            checked={activeOnly}
            onChange={(e) => setActiveOnly(e.target.checked)}
            data-testid="filter-active-only"
          />
          <span>Active Only</span>
        </label>

        <button type="submit" className="filter-btn-search" data-testid="btn-apply-saved-filters">
          <Search size={14} />
          <span>Filter</span>
        </button>

        <button
          type="button"
          className="filter-btn-reset"
          onClick={handleResetFilters}
          data-testid="btn-reset-saved-filters"
        >
          <RefreshCw size={14} />
          <span>Reset</span>
        </button>
      </form>

      {/* Error Notice */}
      {error && (
        <div className="cr-error-banner" data-testid="saved-rates-error">
          <AlertCircle size={16} />
          <span>{error}</span>
        </div>
      )}

      {/* ── 2. Rates Table / List ── */}
      {isLoading ? (
        <div className="cr-loading-state" data-testid="saved-rates-loading">
          <div className="cr-spinner" />
          <span>Loading persisted ONE contract rates...</span>
        </div>
      ) : items.length > 0 ? (
        <div className="cr-table-container">
          <table className="cr-saved-table" data-testid="one-saved-rates-table">
            <thead>
              <tr>
                <th>Contract #</th>
                <th>Corridor (Receipt ➔ Delivery)</th>
                <th>Equipment Rates</th>
                <th>Validity Window</th>
                <th>Saved At</th>
                <th>Actions</th>
              </tr>
            </thead>
            <tbody>
              {items.map((fullRecord, rIdx) => {
                const rate = fullRecord.rate || {};
                const details = Array.isArray(fullRecord.details) ? fullRecord.details : [];
                const firstDetail = details[0] || {};
                const originPort = resolvePort(rate.place_of_receipt);
                const destPort = resolvePort(rate.place_of_delivery);

                // Convert db aggregate into a shape OneRateDetailDrawer can render
                const syntheticRecord = {
                  contract: {
                    contractNumber: rate.contract_number,
                    contractCustomerName: rate.customer_name,
                    carrierName: 'Ocean Network Express',
                    amendment: rate.amendment,
                    contractEffectiveDate: rate.effective_date,
                    contractExpirationDate: rate.expiration_date,
                    namedAccountCustomer: rate.named_account_customer,
                  },
                  route: {
                    placeOfReceipt: rate.place_of_receipt,
                    delivery: rate.place_of_delivery,
                    receiveTerm: rate.receive_term,
                    deliveryTerm: rate.delivery_term,
                    transitTime: rate.transit_time,
                  },
                  rate: details.map((d) => ({
                    ratingUnit: d.detail?.container_size || 'D2',
                    oceanFreight: d.detail?.ocean_freight || 0,
                    oftCurrency: d.detail?.currency || 'USD',
                    freightTerm: d.detail?.freight_term || 'P',
                    rateEffectiveDate: d.detail?.effective_date,
                    rateExpirationDate: d.detail?.expiration_date,
                    surcharges: (d.charges || []).map((c) => ({
                      chargeCode: c.charge_code,
                      chargeName: c.charge_name,
                      amount: c.amount,
                      currency: c.currency,
                      ratingUnit: c.rating_unit,
                      inclusiveFlag: c.inclusive_flag,
                      originDestinationFlag: c.origin_destination_flag,
                    })),
                  })),
                };

                return (
                  <tr key={rate.id || rIdx} data-testid={`saved-row-${rate.id || rIdx}`}>
                    <td>
                      <div className="table-contract-cell">
                        <strong className="contract-num">{rate.contract_number || 'OPEN'}</strong>
                        {rate.amendment !== undefined && rate.amendment !== null && (
                          <span className="amend-badge">v{rate.amendment}</span>
                        )}
                      </div>
                    </td>
                    <td>
                      <div className="table-corridor-cell">
                        <span className="ports">
                          <strong>{rate.place_of_receipt}</strong> ({originPort.name || 'Origin'}) ➔{' '}
                          <strong>{rate.place_of_delivery}</strong> ({destPort.name || 'Dest'})
                        </span>
                        <span className="terms">
                          {rate.receive_term || 'CY'} / {rate.delivery_term || 'CY'} • {rate.cargo_type || 'GC'}
                        </span>
                      </div>
                    </td>
                    <td>
                      <div className="table-rates-chips">
                        {details.map((d, dIdx) => (
                          <span key={dIdx} className="rate-chip">
                            <strong>{d.detail?.container_size}:</strong>{' '}
                            {formatCurrencyAmount(d.detail?.ocean_freight, d.detail?.currency || 'USD')}
                          </span>
                        ))}
                      </div>
                    </td>
                    <td>
                      <span className="table-date">
                        {formatContractDate(rate.effective_date)} — {formatContractDate(rate.expiration_date) || 'Open'}
                      </span>
                    </td>
                    <td>
                      <span className="table-timestamp">
                        {rate.created_at ? new Date(rate.created_at).toLocaleString() : '—'}
                      </span>
                    </td>
                    <td>
                      <div className="table-actions-cell">
                        <button
                          type="button"
                          className="btn-inspect"
                          onClick={() => onSelectForInspection(syntheticRecord, syntheticRecord.rate[0])}
                          data-testid={`btn-inspect-${rate.id}`}
                          title="Inspect Surcharge Breakdown"
                        >
                          <Eye size={13} />
                          <span>Inspect</span>
                        </button>
                        <button
                          type="button"
                          className="btn-rfq"
                          onClick={() => onUseInRFQ(syntheticRecord, syntheticRecord.rate[0])}
                          data-testid={`btn-rfq-${rate.id}`}
                          title="Create RFQ from this saved rate"
                        >
                          <FilePlus size={13} />
                          <span>RFQ</span>
                        </button>
                      </div>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      ) : (
        <div className="cr-empty-saved" data-testid="empty-saved-rates">
          <Database size={32} />
          <h3>No Persisted ONE Contract Rates Found</h3>
          <p>No stored rate inquiries matched your search criteria. Execute a query in the Rate Explorer tab to populate organization records.</p>
        </div>
      )}

      {/* ── 3. Pagination Footer ── */}
      {total > limit && (
        <div className="cr-pagination-bar">
          <span className="pagination-info">
            Showing {offset + 1}–{Math.min(offset + limit, total)} of {total} records
          </span>
          <div className="pagination-buttons">
            <button
              type="button"
              className="page-btn"
              disabled={offset <= 0}
              onClick={() => setOffset(Math.max(0, offset - limit))}
              data-testid="btn-prev-page"
            >
              <ChevronLeft size={14} />
              <span>Previous</span>
            </button>
            <button
              type="button"
              className="page-btn"
              disabled={offset + limit >= total}
              onClick={() => setOffset(offset + limit)}
              data-testid="btn-next-page"
            >
              <span>Next</span>
              <ChevronRight size={14} />
            </button>
          </div>
        </div>
      )}
    </div>
  );
}

