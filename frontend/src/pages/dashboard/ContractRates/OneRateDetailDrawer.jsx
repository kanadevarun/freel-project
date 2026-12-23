import React, { useState } from 'react';
import {
  X,
  FileText,
  Ship,
  MapPin,
  Calendar,
  Clock,
  Layers,
  Package,
  CheckCircle2,
  AlertCircle,
  FilePlus,
  ShieldCheck,
  Info,
} from 'lucide-react';
import { resolvePort } from '../Schedules/portDirectory';
import { formatCurrencyAmount, formatContractDate } from '../../../services/oneContractRatesService';

/**
 * OneRateDetailDrawer.jsx
 *
 * Detailed slide-over inspector for ONE Contract Rates.
 * Itemizes base ocean freight, arbitrary haulage legs, granular accessorial surcharges,
 * inclusive vs subject-to flags, rating units, and D&D free time terms.
 */
export default function OneRateDetailDrawer({
  isOpen,
  onClose,
  record,
  selectedDetail,
  onUseInRFQ,
}) {
  if (!isOpen || !record) return null;

  const contract = record?.contract || {};
  const route = record?.route || {};
  const detail = selectedDetail || (Array.isArray(record?.rate) ? record.rate[0] : {}) || {};
  const surcharges = Array.isArray(detail?.surcharges) ? detail.surcharges : [];
  const arbitraries = Array.isArray(detail?.arbitraries) ? detail.arbitraries : [];
  const ddConcessions = Array.isArray(record?.demurrageDetention) ? record.demurrageDetention : [];

  const originPort = resolvePort(route.placeOfReceipt);
  const destPort = resolvePort(route.delivery);

  // Surcharge filter: 'all' | 'inclusive' | 'subject-to'
  const [surchargeFilter, setSurchargeFilter] = useState('all');

  const filteredSurcharges = surcharges.filter((s) => {
    const isInclusive = s.inclusiveFlag === 'Y' || s.inclusive_flag === 'Y';
    if (surchargeFilter === 'inclusive') return isInclusive;
    if (surchargeFilter === 'subject-to') return !isInclusive;
    return true;
  });

  const inclusiveTotalCount = surcharges.filter((s) => s.inclusiveFlag === 'Y' || s.inclusive_flag === 'Y').length;
  const subjectToTotalCount = surcharges.filter((s) => s.inclusiveFlag !== 'Y' && s.inclusive_flag !== 'Y').length;

  return (
    <div className="cr-drawer-overlay" onClick={onClose} data-testid="one-rate-detail-drawer">
      <div className="cr-drawer-panel one-drawer-panel" onClick={(e) => e.stopPropagation()}>
        {/* Drawer Header */}
        <div className="cr-drawer-header">
          <div className="drawer-header-left">
            <div className="drawer-carrier-tag">OCEAN NETWORK EXPRESS</div>
            <h2 className="drawer-title" data-testid="drawer-contract-title">
              Contract #{contract.contractNumber || 'OPEN TARIFF'} — Rate Breakdown
            </h2>
            <p className="drawer-subtitle">
              {route.placeOfReceipt} ({originPort.name}) ➔ {route.delivery} ({destPort.name}) • Container{' '}
              <strong>{detail.ratingUnit || 'FCL'}</strong>
            </p>
          </div>
          <button
            type="button"
            className="cr-drawer-close-btn"
            onClick={onClose}
            data-testid="btn-close-drawer"
            title="Close Drawer"
          >
            <X size={20} />
          </button>
        </div>

        {/* Drawer Body */}
        <div className="cr-drawer-body">
          {/* 1. Base Ocean Freight Card */}
          <div className="drawer-section">
            <h3 className="section-title">
              <Package size={15} />
              <span>Base Ocean Freight & Rating Unit</span>
            </h3>
            <div className="one-oft-card" data-testid="drawer-oft-card">
              <div className="oft-main-metric">
                <span className="oft-label">Ocean Freight (OFT)</span>
                <span className="oft-amount" data-testid="drawer-oft-amount">
                  {formatCurrencyAmount(detail.oceanFreight, detail.oftCurrency || 'USD')}
                </span>
                <span className="oft-unit">per {detail.ratingUnit || 'Container'}</span>
              </div>
              <div className="oft-meta-grid">
                <div className="meta-item">
                  <span className="meta-label">Rating Unit</span>
                  <span className="meta-value">{detail.ratingUnit || 'Standard'}</span>
                </div>
                <div className="meta-item">
                  <span className="meta-label">Payment Term</span>
                  <span className="meta-value">{detail.freightTerm === 'P' ? 'Prepaid (P)' : 'Collect (C)'}</span>
                </div>
                <div className="meta-item">
                  <span className="meta-label">Validity Period</span>
                  <span className="meta-value">
                    {formatContractDate(detail.rateEffectiveDate)} — {formatContractDate(detail.rateExpirationDate) || 'Open'}
                  </span>
                </div>
                <div className="meta-item">
                  <span className="meta-label">Corridor Terms</span>
                  <span className="meta-value">{route.receiveTerm || 'CY'} ➔ {route.deliveryTerm || 'CY'}</span>
                </div>
              </div>
            </div>
          </div>

          {/* 2. Arbitraries & Inland Haulage Legs (if present) */}
          {arbitraries.length > 0 && (
            <div className="drawer-section" data-testid="drawer-arbitraries-section">
              <h3 className="section-title">
                <Ship size={15} />
                <span>Inland Haulage Arbitraries ({arbitraries.length})</span>
              </h3>
              <div className="drawer-table-wrapper">
                <table className="drawer-table">
                  <thead>
                    <tr>
                      <th>Leg / Type</th>
                      <th>Location</th>
                      <th>Haulage Mode</th>
                      <th>Currency & Amount</th>
                    </tr>
                  </thead>
                  <tbody>
                    {arbitraries.map((arb, aIdx) => (
                      <tr key={aIdx}>
                        <td>
                          <span className={`badge-arb ${arb.arbitraryType === 'ORIGIN' ? 'origin' : 'dest'}`}>
                            {arb.arbitraryType || 'INLAND'}
                          </span>
                        </td>
                        <td><strong>{arb.locationCode || 'HUB'}</strong></td>
                        <td>{arb.transportMode || 'FEEDER / TRUCK'}</td>
                        <td><strong>{formatCurrencyAmount(arb.amount, arb.currency || 'USD')}</strong></td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          )}

          {/* 3. Itemized Surcharges Table */}
          <div className="drawer-section" data-testid="drawer-surcharges-section">
            <div className="section-header-row">
              <h3 className="section-title">
                <Layers size={15} />
                <span>Itemized Accessorial Surcharges ({surcharges.length})</span>
              </h3>
              {/* Surcharge Filter Pills */}
              <div className="surcharge-filter-pills">
                <button
                  type="button"
                  className={`s-pill ${surchargeFilter === 'all' ? 'active' : ''}`}
                  onClick={() => setSurchargeFilter('all')}
                  data-testid="filter-surcharges-all"
                >
                  All ({surcharges.length})
                </button>
                <button
                  type="button"
                  className={`s-pill inclusive ${surchargeFilter === 'inclusive' ? 'active' : ''}`}
                  onClick={() => setSurchargeFilter('inclusive')}
                  data-testid="filter-surcharges-inclusive"
                >
                  Inclusive ({inclusiveTotalCount})
                </button>
                <button
                  type="button"
                  className={`s-pill subject-to ${surchargeFilter === 'subject-to' ? 'active' : ''}`}
                  onClick={() => setSurchargeFilter('subject-to')}
                  data-testid="filter-surcharges-subject-to"
                >
                  Subject To ({subjectToTotalCount})
                </button>
              </div>
            </div>

            {/* Currency Independence Alert */}
            <div className="cr-currency-notice">
              <Info size={14} />
              <span>
                <strong>Accounting Standard:</strong> Each surcharge is displayed in its contracted source currency and rating unit (e.g. per box, per bill of lading) and never summed across differing currencies.
              </span>
            </div>

            {filteredSurcharges.length > 0 ? (
              <div className="drawer-table-wrapper">
                <table className="drawer-table" data-testid="table-surcharges">
                  <thead>
                    <tr>
                      <th>Code</th>
                      <th>Charge Description</th>
                      <th>Applicability</th>
                      <th>Direction</th>
                      <th>Rating Unit</th>
                      <th>Amount</th>
                    </tr>
                  </thead>
                  <tbody>
                    {filteredSurcharges.map((s, sIdx) => {
                      const isInc = s.inclusiveFlag === 'Y' || s.inclusive_flag === 'Y';
                      return (
                        <tr key={sIdx} data-testid={`surcharge-row-${s.chargeCode || sIdx}`}>
                          <td>
                            <strong className="code-pill">{s.chargeCode || 'SUR'}</strong>
                          </td>
                          <td>{s.chargeName || s.charge_name || s.chargeCode || 'Accessorial Charge'}</td>
                          <td>
                            {isInc ? (
                              <span className="badge-inclusive" data-testid={`badge-inclusive-${s.chargeCode}`}>
                                <CheckCircle2 size={12} />
                                <span>INCLUDED</span>
                              </span>
                            ) : (
                              <span className="badge-subject-to" data-testid={`badge-subject-to-${s.chargeCode}`}>
                                <AlertCircle size={12} />
                                <span>SUBJECT TO</span>
                              </span>
                            )}
                          </td>
                          <td>
                            <span className="badge-direction">
                              {s.originDestinationFlag === 'O' ? 'Origin' : s.originDestinationFlag === 'D' ? 'Destination' : 'Freight'}
                            </span>
                          </td>
                          <td>
                            <span className="unit-tag">{s.ratingUnit || s.rating_unit || 'BX'}</span>
                          </td>
                          <td>
                            <strong className="amount-cell">
                              {formatCurrencyAmount(s.amount, s.currency || 'USD')}
                            </strong>
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            ) : (
              <div className="cr-empty-drawer-state">
                <p>No surcharges match the selected filter ({surchargeFilter}).</p>
              </div>
            )}
          </div>

          {/* 4. Demurrage & Detention Free Time Concessions */}
          {ddConcessions.length > 0 && (
            <div className="drawer-section" data-testid="drawer-dd-section">
              <h3 className="section-title">
                <Clock size={15} />
                <span>Demurrage & Detention Free Time Terms</span>
              </h3>
              <div className="drawer-table-wrapper">
                <table className="drawer-table">
                  <thead>
                    <tr>
                      <th>Bound</th>
                      <th>Free Time Days</th>
                      <th>Concession Source</th>
                      <th>Calculation Basis</th>
                      <th>Commodity Restriction</th>
                    </tr>
                  </thead>
                  <tbody>
                    {ddConcessions.map((dd, ddIdx) => (
                      <tr key={ddIdx}>
                        <td>
                          <strong>{dd.bound || 'Origin / Destination'}</strong>
                        </td>
                        <td>
                          <span className="days-highlight">{dd.freeTimeDays || 0} Days</span>
                        </td>
                        <td>
                          <span className={`badge-source ${String(dd.source).toLowerCase()}`}>
                            {dd.source || 'Tariff'}
                          </span>
                        </td>
                        <td>{dd.calculationType || 'Calendar Days'}</td>
                        <td>{dd.commodityName || 'All General Cargo'}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          )}
        </div>

        {/* Drawer Action Footer */}
        <div className="cr-drawer-footer">
          <button
            type="button"
            className="cr-drawer-cancel-btn"
            onClick={onClose}
            data-testid="btn-drawer-cancel"
          >
            Close
          </button>
          <button
            type="button"
            className="cr-drawer-use-rfq-btn"
            onClick={() => {
              onClose();
              onUseInRFQ(record, detail);
            }}
            data-testid="btn-drawer-use-rfq"
          >
            <FilePlus size={15} />
            <span>Create RFQ with this Rate ({detail.ratingUnit || 'FCL'})</span>
          </button>
        </div>
      </div>
    </div>
  );
}

