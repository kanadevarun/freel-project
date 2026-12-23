import React, { useState } from 'react';
import {
  FileText,
  Ship,
  MapPin,
  Calendar,
  Clock,
  CheckCircle2,
  AlertCircle,
  ArrowRight,
  Eye,
  FilePlus,
  Shield,
  Layers,
  DollarSign,
  Package,
} from 'lucide-react';
import { resolvePort } from '../Schedules/portDirectory';
import { formatCurrencyAmount, formatContractDate } from '../../../services/oneContractRatesService';

/**
 * OneRateCard.jsx
 *
 * Visual card displaying a single ONE contract rate offer option.
 * Displays corridor, container sizing matrix, inclusive vs subject-to surcharge counts,
 * D&D free-time concessions, and one-click RFQ handoff.
 */
export default function OneRateCard({
  record,
  index = 0,
  onOpenDetails,
  onUseInRFQ,
}) {
  const contract = record?.contract || {};
  const route = record?.route || {};
  const rateDetails = Array.isArray(record?.rate) ? record.rate : [];
  const ddConcessions = Array.isArray(record?.demurrageDetention) ? record.demurrageDetention : [];

  const originPort = resolvePort(route.placeOfReceipt);
  const destPort = resolvePort(route.delivery);

  // Active selected container size tab within this card
  const [selectedDetailIdx, setSelectedDetailIdx] = useState(0);
  const activeDetail = rateDetails[selectedDetailIdx] || rateDetails[0] || {};

  // Compute inclusive vs subject-to count for the active container size
  const surcharges = Array.isArray(activeDetail.surcharges) ? activeDetail.surcharges : [];
  const inclusiveCount = surcharges.filter((s) => s.inclusiveFlag === 'Y' || s.inclusive_flag === 'Y').length;
  const subjectToCount = surcharges.filter((s) => s.inclusiveFlag !== 'Y' && s.inclusive_flag !== 'Y').length;

  return (
    <div className="cr-card one-rate-card" data-testid={`one-rate-card-${index}`}>
      {/* ── 1. Card Top Bar: Contract Badge & Carrier Branding ── */}
      <div className="one-rate-card-header">
        <div className="one-header-left">
          <div className="one-carrier-badge">
            <span className="one-dot" />
            <span>OCEAN NETWORK EXPRESS (ONEY)</span>
          </div>
          <div className="one-contract-badge" data-testid="one-contract-number">
            <FileText size={13} />
            <span>Contract #{contract.contractNumber || 'OPEN TARIFF'}</span>
          </div>
          {contract.amendment !== undefined && contract.amendment !== null && (
            <span className="one-amendment-tag">Amd #{contract.amendment}</span>
          )}
          {contract.namedAccountCustomer && (
            <span className="one-customer-tag">
              <Shield size={12} />
              <span>{contract.namedAccountCustomer}</span>
            </span>
          )}
        </div>

        <div className="one-header-right">
          <span className="one-validity-tag">
            <Calendar size={12} />
            <span>
              {formatContractDate(contract.contractEffectiveDate || activeDetail.rateEffectiveDate)} —{' '}
              {formatContractDate(contract.contractExpirationDate || activeDetail.rateExpirationDate) || 'Open'}
            </span>
          </span>
        </div>
      </div>

      {/* ── 2. Corridor Routing & Transit Banner ── */}
      <div className="one-corridor-banner">
        <div className="one-corridor-node origin">
          <div className="node-code">{route.placeOfReceipt || 'ORIGIN'}</div>
          <div className="node-name">{originPort.name || 'Receipt Hub'}</div>
          <div className="node-term">{route.receiveTerm || 'CY'} Receipt</div>
        </div>

        <div className="one-corridor-middle">
          <div className="middle-transit">
            <Clock size={13} />
            <span>{route.transitTime ? `${route.transitTime} Days Transit` : 'Direct Routing'}</span>
          </div>
          <div className="middle-arrow-line">
            <div className="line" />
            <ArrowRight size={16} className="arrow" />
          </div>
          {route.routeNote && <div className="middle-note">{route.routeNote}</div>}
        </div>

        <div className="one-corridor-node destination">
          <div className="node-code">{route.delivery || 'DEST'}</div>
          <div className="node-name">{destPort.name || 'Delivery Hub'}</div>
          <div className="node-term">{route.deliveryTerm || 'CY'} Delivery</div>
        </div>
      </div>

      {/* ── 3. Container Size Selection Matrix ── */}
      <div className="one-container-matrix">
        <div className="one-matrix-label">
          <Package size={14} />
          <span>Available Equipment Rates ({rateDetails.length} Container Types):</span>
        </div>

        <div className="one-matrix-grid">
          {rateDetails.map((detail, dIdx) => {
            const isSelected = dIdx === selectedDetailIdx;
            const sizeSurcharges = Array.isArray(detail.surcharges) ? detail.surcharges : [];
            const sizeInclusive = sizeSurcharges.filter((s) => s.inclusiveFlag === 'Y' || s.inclusive_flag === 'Y').length;
            const sizeSubjectTo = sizeSurcharges.filter((s) => s.inclusiveFlag !== 'Y' && s.inclusive_flag !== 'Y').length;

            return (
              <div
                key={detail.ratingUnit || dIdx}
                className={`one-matrix-item ${isSelected ? 'active' : ''}`}
                onClick={() => setSelectedDetailIdx(dIdx)}
                role="button"
                tabIndex={0}
                data-testid={`one-matrix-item-${detail.ratingUnit}`}
              >
                <div className="matrix-item-top">
                  <span className="unit-badge">{detail.ratingUnit}</span>
                  <span className="freight-term">{detail.freightTerm === 'P' ? 'Prepaid' : 'Collect'}</span>
                </div>
                <div className="matrix-item-price">
                  <span className="currency">{detail.oftCurrency || 'USD'}</span>
                  <span className="amount">{Number(detail.oceanFreight || 0).toLocaleString('en-US', { minimumFractionDigits: 2 })}</span>
                </div>
                <div className="matrix-item-surcharges">
                  {sizeInclusive > 0 && (
                    <span className="pill inclusive" title={`${sizeInclusive} surcharges included in ocean freight`}>
                      {sizeInclusive} Inc
                    </span>
                  )}
                  {sizeSubjectTo > 0 && (
                    <span className="pill subject-to" title={`${sizeSubjectTo} surcharges subject to additional invoice`}>
                      {sizeSubjectTo} Subj
                    </span>
                  )}
                </div>
              </div>
            );
          })}
        </div>
      </div>

      {/* ── 4. Demurrage & Detention (Free Time) Preview ── */}
      {ddConcessions.length > 0 && (
        <div className="one-freetime-summary" data-testid="one-freetime-summary">
          <div className="freetime-label">
            <Clock size={13} />
            <span>Demurrage & Detention Free Time:</span>
          </div>
          <div className="freetime-chips">
            {ddConcessions.map((dd, ddIdx) => (
              <div key={ddIdx} className="freetime-chip">
                <span className="bound-tag">{dd.bound || 'All'}</span>
                <span className="days">{dd.freeTimeDays || 0} Free Days</span>
                <span className="source">({dd.source || 'Tariff'})</span>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* ── 5. Action Footer: Breakdown Drawer & RFQ Handoff ── */}
      <div className="one-card-actions">
        <button
          type="button"
          className="one-btn-breakdown"
          onClick={() => onOpenDetails(record, activeDetail)}
          data-testid="btn-view-rate-breakdown"
        >
          <Eye size={15} />
          <span>View Surcharges & Breakdown ({surcharges.length})</span>
        </button>

        <button
          type="button"
          className="one-btn-use-rfq"
          onClick={() => onUseInRFQ(record, activeDetail)}
          data-testid="btn-use-rate-rfq"
        >
          <FilePlus size={15} />
          <span>Use Rate in RFQ ({activeDetail.ratingUnit || 'FCL'})</span>
        </button>
      </div>
    </div>
  );
}

