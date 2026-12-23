import React, { useState, useMemo } from 'react';
import {
  ChevronDown,
  ChevronUp,
  Search,
  Filter,
  DollarSign,
  Calendar,
  AlertCircle,
  CheckCircle2,
  Tag,
  ShieldCheck,
  Scale,
  Layers,
  Info,
} from 'lucide-react';
import { formatCurrencyAmount, formatContractDate } from '../../../services/mscContractRatesService';

/**
 * AccessorialChargesExplorer.jsx
 *
 * Dedicated interactive explorer for MSC contract accessorial charges and surcharges:
 *  - Individual expandable charge cards (accordion)
 *  - Rate tiers with distinct validity intervals and calculation methods
 *  - Explicit multi-currency presentation
 *  - Applicability badges (AtOrigin, AsFreight, AtDestination)
 *  - Freight treatment (SubjectTo, InclusiveOf)
 *  - Operational flags (Waived, Local, VATOS, All-In, Paid With Freight)
 *  - Remaining conditions (weight boundaries, transit limitations, IMDG constraints)
 *  - Client-side filtering by code, name, applicability, and treatment
 */
export default function AccessorialChargesExplorer({ charges = [] }) {
  const [searchTerm, setSearchTerm] = useState('');
  const [applicabilityFilter, setApplicabilityFilter] = useState('ALL');
  const [treatmentFilter, setTreatmentFilter] = useState('ALL');
  const [expandedCodes, setExpandedCodes] = useState({});

  const toggleExpand = (code) => {
    setExpandedCodes((prev) => ({
      ...prev,
      [code]: !prev[code],
    }));
  };

  const handleExpandAll = () => {
    const all = {};
    charges.forEach((c) => {
      all[c.Code] = true;
    });
    setExpandedCodes(all);
  };

  const handleCollapseAll = () => {
    setExpandedCodes({});
  };

  // Filter charges locally for user convenience
  const filteredCharges = useMemo(() => {
    return charges.filter((charge) => {
      // 1. Search term match
      if (searchTerm.trim()) {
        const term = searchTerm.toLowerCase();
        const codeMatch = (charge.Code || '').toLowerCase().includes(term);
        const nameMatch = (charge.LongDisplayName || '').toLowerCase().includes(term);
        const groupMatch = (charge.Group || '').toLowerCase().includes(term);
        if (!codeMatch && !nameMatch && !groupMatch) return false;
      }

      // 2. Applicability match
      if (applicabilityFilter !== 'ALL') {
        if ((charge.Applicability || '').toUpperCase() !== applicabilityFilter.toUpperCase()) {
          return false;
        }
      }

      // 3. Treatment match (SubjectTo vs InclusiveOf)
      if (treatmentFilter !== 'ALL') {
        if ((charge.ApplicabilityToFreightAmount || '').toUpperCase() !== treatmentFilter.toUpperCase()) {
          return false;
        }
      }

      return true;
    });
  }, [charges, searchTerm, applicabilityFilter, treatmentFilter]);

  // Aggregate distinct currencies present among charges (for informational breakdown)
  const distinctCurrencies = useMemo(() => {
    const set = new Set();
    charges.forEach((c) => {
      if (Array.isArray(c.Rates)) {
        c.Rates.forEach((r) => {
          const cur = r.CalculationMethod?.Currency || c.CalculatedAmountCurrency;
          if (cur) set.add(cur);
        });
      }
    });
    return Array.from(set);
  }, [charges]);

  return (
    <div className="cr-card cr-charges-card" data-testid="accessorial-charges-explorer">
      {/* Header */}
      <div className="cr-card-header">
        <div className="cr-card-title-group">
          <div className="cr-card-badge-row">
            <span className="cr-badge cr-badge-charges">ACCESSORIAL CHARGES EXPLORER</span>
            <span className="cr-badge cr-badge-count" data-testid="charges-count-badge">
              TOTAL CHARGES: {charges.length}
            </span>
            {distinctCurrencies.length > 0 && (
              <span className="cr-badge cr-badge-currencies" data-testid="distinct-currencies-badge">
                CURRENCIES: {distinctCurrencies.join(', ')}
              </span>
            )}
          </div>
          <h3 className="cr-card-title">Surcharges, Local Fees & Applicable Tariffs</h3>
        </div>

        <div className="cr-charges-header-controls">
          <button
            type="button"
            className="cr-text-action-btn"
            onClick={handleExpandAll}
            data-testid="btn-expand-all"
          >
            Expand All
          </button>
          <span className="cr-dot-divider">•</span>
          <button
            type="button"
            className="cr-text-action-btn"
            onClick={handleCollapseAll}
            data-testid="btn-collapse-all"
          >
            Collapse All
          </button>
        </div>
      </div>

      {/* Filter / Search Bar */}
      <div className="cr-charges-toolbar">
        <div className="cr-search-box">
          <Search size={15} />
          <input
            type="text"
            className="cr-filter-input"
            placeholder="Filter surcharges by code (e.g. CSF, DRT) or name..."
            value={searchTerm}
            onChange={(e) => setSearchTerm(e.target.value)}
            data-testid="input-charges-filter"
          />
          {searchTerm && (
            <button
              type="button"
              className="cr-clear-filter-btn"
              onClick={() => setSearchTerm('')}
            >
              ×
            </button>
          )}
        </div>

        <div className="cr-filter-pills-row">
          {/* Applicability Filter */}
          <div className="cr-filter-group">
            <span className="cr-filter-label">Applicability:</span>
            <div className="cr-pills-toggle">
              {['ALL', 'AtOrigin', 'AsFreight', 'AtDestination'].map((opt) => (
                <button
                  key={opt}
                  type="button"
                  className={`cr-toggle-pill ${applicabilityFilter === opt ? 'active' : ''}`}
                  onClick={() => setApplicabilityFilter(opt)}
                  data-testid={`filter-app-${opt}`}
                >
                  {opt === 'ALL' ? 'All Lanes' : opt.replace('At', 'At ').replace('As', 'As ')}
                </button>
              ))}
            </div>
          </div>

          {/* Treatment Filter */}
          <div className="cr-filter-group">
            <span className="cr-filter-label">Freight Treatment:</span>
            <div className="cr-pills-toggle">
              {['ALL', 'SubjectTo', 'InclusiveOf'].map((opt) => (
                <button
                  key={opt}
                  type="button"
                  className={`cr-toggle-pill ${treatmentFilter === opt ? 'active' : ''}`}
                  onClick={() => setTreatmentFilter(opt)}
                  data-testid={`filter-treat-${opt}`}
                >
                  {opt === 'ALL' ? 'All' : opt === 'SubjectTo' ? 'Subject To' : 'Inclusive'}
                </button>
              ))}
            </div>
          </div>
        </div>
      </div>

      {/* Charges List */}
      {filteredCharges.length > 0 ? (
        <div className="cr-charges-accordion" data-testid="charges-accordion">
          {filteredCharges.map((charge, cIdx) => {
            const isExpanded = Boolean(expandedCodes[charge.Code]);
            const rates = Array.isArray(charge.Rates) ? charge.Rates : [];
            const primaryRate = rates[0] || {};
            const primaryMethod = primaryRate.CalculationMethod || {};
            const rateAmount = primaryRate.Amount !== undefined ? primaryRate.Amount : primaryMethod.Amount;
            const rateCurrency = primaryMethod.Currency || charge.CalculatedAmountCurrency || 'USD';
            const isSubjectTo = charge.ApplicabilityToFreightAmount === 'SubjectTo';
            const isInclusive = charge.ApplicabilityToFreightAmount === 'InclusiveOf';

            return (
              <div
                key={charge.Code || cIdx}
                className={`cr-charge-card ${isExpanded ? 'is-open' : ''}`}
                data-testid={`charge-card-${charge.Code}`}
              >
                {/* Clickable Card Header */}
                <div
                  className="cr-charge-card-header"
                  onClick={() => toggleExpand(charge.Code)}
                  role="button"
                  tabIndex={0}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter' || e.key === ' ') {
                      e.preventDefault();
                      toggleExpand(charge.Code);
                    }
                  }}
                  aria-expanded={isExpanded}
                >
                  <div className="cr-charge-header-left">
                    <span className="cr-charge-code-pill" data-testid={`charge-code-${charge.Code}`}>
                      {charge.Code}
                    </span>
                    <div className="cr-charge-name-block">
                      <span className="cr-charge-name">{charge.LongDisplayName || charge.Code}</span>
                      <span className="cr-charge-sub">
                        Group: {charge.Group || 'GENERAL'} • Applicability: {charge.Applicability || 'AsFreight'}
                      </span>
                    </div>
                  </div>

                  <div className="cr-charge-header-right">
                    {/* Treatment Badge */}
                    {isSubjectTo && (
                      <span className="cr-badge cr-badge-subject-to">SUBJECT TO FREIGHT</span>
                    )}
                    {isInclusive && (
                      <span className="cr-badge cr-badge-inclusive">INCLUSIVE OF FREIGHT</span>
                    )}

                    {/* Operational Flags */}
                    {charge.IsWaived && (
                      <span className="cr-badge cr-badge-waived">WAIVED</span>
                    )}
                    {charge.IsLocal && (
                      <span className="cr-badge cr-badge-local">LOCAL FEE</span>
                    )}
                    {charge.IsVatos && (
                      <span className="cr-badge cr-badge-vatos">VATOS</span>
                    )}

                    {/* Primary Amount Preview */}
                    <div className="cr-charge-price-preview">
                      <span className="cr-charge-preview-amount">
                        {formatCurrencyAmount(rateAmount, rateCurrency)}
                      </span>
                      {primaryMethod.ChargeLevel && (
                        <span className="cr-charge-preview-level">
                          /{primaryMethod.ChargeLevel}
                        </span>
                      )}
                    </div>

                    <div className="cr-expand-indicator" aria-hidden="true">
                      {isExpanded ? <ChevronUp size={18} /> : <ChevronDown size={18} />}
                    </div>
                  </div>
                </div>

                {/* Expanded Details Body */}
                {isExpanded && (
                  <div className="cr-charge-card-body" data-testid={`charge-body-${charge.Code}`}>
                    {/* Rate Tiers Table */}
                    <div className="cr-rates-table-container">
                      <h5 className="cr-rates-table-title">
                        <DollarSign size={14} />
                        <span>Calculation Method & Rate Tiers ({rates.length})</span>
                      </h5>
                      <table className="cr-rates-table">
                        <thead>
                          <tr>
                            <th>Tier / Description</th>
                            <th>Amount & Currency</th>
                            <th>Charge Level</th>
                            <th>Calculation Type</th>
                            <th>Valid From</th>
                            <th>Valid To</th>
                          </tr>
                        </thead>
                        <tbody>
                          {rates.map((rate, rIdx) => {
                            const method = rate.CalculationMethod || {};
                            const cur = method.Currency || rateCurrency;
                            const amt = rate.Amount !== undefined ? rate.Amount : method.Amount;
                            return (
                              <tr key={rIdx}>
                                <td>
                                  <div className="cr-tier-desc">
                                    <span className="cr-tier-name">
                                      {method.CalculationMethodDescription || `Rate Tier #${rIdx + 1}`}
                                    </span>
                                    {method.OtherBasis && (
                                      <span className="cr-tier-sub">Basis: {method.OtherBasis}</span>
                                    )}
                                  </div>
                                </td>
                                <td>
                                  <span className="cr-table-amount">
                                    {formatCurrencyAmount(amt, cur)}
                                  </span>
                                </td>
                                <td>
                                  <span className="cr-charge-level-badge">
                                    {method.ChargeLevel || 'Equipment'}
                                  </span>
                                </td>
                                <td>
                                  <span className="cr-calc-type">
                                    {method.Type || 'FixedAmount'}
                                  </span>
                                </td>
                                <td>{formatContractDate(rate.ValidFrom)}</td>
                                <td>{formatContractDate(rate.ValidTo)}</td>
                              </tr>
                            );
                          })}
                        </tbody>
                      </table>
                    </div>

                    {/* Operational Attributes & Flags Grid */}
                    <div className="cr-charge-flags-grid">
                      <div className="cr-flag-item">
                        <span className="cr-flag-label">Invoiced All-In:</span>
                        <span className="cr-flag-val">{charge.IsInvoicedAsAllIn ? 'Yes' : 'No'}</span>
                      </div>
                      <div className="cr-flag-item">
                        <span className="cr-flag-label">Paid With Freight:</span>
                        <span className="cr-flag-val">{charge.IsPaidWithFreight ? 'Yes' : 'No'}</span>
                      </div>
                      <div className="cr-flag-item">
                        <span className="cr-flag-label">Visible on Manifest:</span>
                        <span className="cr-flag-val">{charge.VisibleOnManifest ? 'Yes' : 'No'}</span>
                      </div>
                      <div className="cr-flag-item">
                        <span className="cr-flag-label">VATOS Applied:</span>
                        <span className="cr-flag-val">{charge.IsVatos ? 'Yes (Subject to VAT)' : 'No'}</span>
                      </div>
                      {charge.PaymentMethods && (
                        <div className="cr-flag-item">
                          <span className="cr-flag-label">Payment Method:</span>
                          <span className="cr-flag-val">{charge.PaymentMethods}</span>
                        </div>
                      )}
                    </div>

                    {/* Remaining Conditions (if present) */}
                    {charge.HasRemainingConditions && charge.RemainingConditions && (
                      <div className="cr-remaining-conditions-box" data-testid={`conditions-${charge.Code}`}>
                        <div className="cr-conditions-header">
                          <Scale size={14} />
                          <span>Conditional Thresholds & Applicability Rules</span>
                        </div>
                        <div className="cr-conditions-grid">
                          {(charge.RemainingConditions.MinWeight !== undefined || charge.RemainingConditions.MaxWeight !== undefined) && (
                            <div className="cr-condition-item">
                              <span className="cr-cond-label">Weight Bounds:</span>
                              <span className="cr-cond-val">
                                {charge.RemainingConditions.MinWeight || 0} → {charge.RemainingConditions.MaxWeight || 'Max'} {charge.RemainingConditions.WeightUnit || 'KGM'}
                              </span>
                            </div>
                          )}
                          {charge.RemainingConditions.ModeOfTransport && (
                            <div className="cr-condition-item">
                              <span className="cr-cond-label">Mode of Transport:</span>
                              <span className="cr-cond-val">{charge.RemainingConditions.ModeOfTransport}</span>
                            </div>
                          )}
                          {charge.RemainingConditions.ElectronicBillOfLading !== undefined && (
                            <div className="cr-condition-item">
                              <span className="cr-cond-label">Electronic B/L Required:</span>
                              <span className="cr-cond-val">
                                {charge.RemainingConditions.ElectronicBillOfLading ? 'Yes (eBL Required)' : 'Standard Paper B/L'}
                              </span>
                            </div>
                          )}
                        </div>
                      </div>
                    )}
                  </div>
                )}
              </div>
            );
          })}
        </div>
      ) : (
        <div className="cr-empty-charges" data-testid="no-matching-charges">
          <Info size={18} />
          <span>No accessorial charges match the current filters.</span>
          <button
            type="button"
            className="cr-text-action-btn"
            onClick={() => {
              setSearchTerm('');
              setApplicabilityFilter('ALL');
              setTreatmentFilter('ALL');
            }}
          >
            Reset filters
          </button>
        </div>
      )}
    </div>
  );
}

