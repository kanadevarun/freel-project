import React from 'react';
import {
  DollarSign,
  Scale,
  ShieldCheck,
  AlertTriangle,
  Info,
  Layers,
} from 'lucide-react';
import { formatCurrencyAmount } from '../../../services/mscContractRatesService';

/**
 * FreightAmountSection.jsx
 *
 * Renders verified ocean freight rates and contract payload weight thresholds:
 *  - Base Ocean Freight (FrtAmount)
 *  - Freight with Invoiced All-In (FrtAmountWithInvoicedAllIn)
 *  - Total Amount Per Equipment (TotalAmountPerEquipment)
 *  - Total Amount Per Bill of Lading (TotalAmountPerBillOfLading)
 *  - Per-container and overall weight boundaries
 *
 * MULTI-CURRENCY INTEGRITY:
 * Currency is explicitly attached to each figure. Surcharges in other currencies (GBP, EUR, MYR)
 * are NEVER synthetically converted or prematurely summed into a blended single total.
 */
export default function FreightAmountSection({ offer }) {
  if (!offer) return null;

  const currency = offer.FrtCurrency || 'USD';

  // Format weight helper
  const formatWeight = (min, max, unit) => {
    if ((min === undefined || min === null) && (max === undefined || max === null)) {
      return 'No weight restrictions specified';
    }
    const u = unit || 'KGM';
    const minStr = min !== undefined && min !== null ? `${min} ${u}` : '0';
    const maxStr = max !== undefined && max !== null ? `${max} ${u}` : 'Max permissible payload';
    return `${minStr} → ${maxStr}`;
  };

  return (
    <div className="cr-card cr-freight-card" data-testid="freight-amount-section">
      <div className="cr-card-header">
        <div className="cr-card-title-group">
          <div className="cr-card-badge-row">
            <span className="cr-badge cr-badge-freight-header">BASE OCEAN FREIGHT</span>
            <span className="cr-badge cr-badge-currency">DENOMINATED: {currency}</span>
          </div>
          <h3 className="cr-card-title">Freight Amounts & Weight Boundaries</h3>
        </div>
      </div>

      <div className="cr-freight-grid">
        {/* Metric 1: Base Ocean Freight */}
        <div className="cr-amount-card cr-primary-amount">
          <span className="cr-amount-label">Base Ocean Freight (FrtAmount)</span>
          <div className="cr-amount-figure" data-testid="amount-base-freight">
            {formatCurrencyAmount(offer.FrtAmount, currency)}
          </div>
          <span className="cr-amount-desc">Excludes optional and conditional surcharges</span>
        </div>

        {/* Metric 2: Freight with Invoiced All-In */}
        <div className="cr-amount-card">
          <span className="cr-amount-label">Freight with Invoiced All-In</span>
          <div className="cr-amount-figure" data-testid="amount-all-in-freight">
            {formatCurrencyAmount(offer.FrtAmountWithInvoicedAllIn, currency)}
          </div>
          <span className="cr-amount-desc">Includes mandatory all-in inclusive surcharges</span>
        </div>

        {/* Metric 3: Per-Equipment Total */}
        <div className="cr-amount-card">
          <span className="cr-amount-label">Per-Equipment Freight</span>
          <div className="cr-amount-figure" data-testid="amount-per-equipment">
            {offer.TotalAmountPerEquipment !== undefined && offer.TotalAmountPerEquipment !== null
              ? formatCurrencyAmount(offer.TotalAmountPerEquipment, currency)
              : formatCurrencyAmount(offer.FrtAmount, currency)}
          </div>
          <span className="cr-amount-desc">Applied per qualifying container</span>
        </div>

        {/* Metric 4: Per-Bill of Lading Total */}
        <div className="cr-amount-card">
          <span className="cr-amount-label">Per-Bill of Lading Total</span>
          <div className="cr-amount-figure" data-testid="amount-per-bl">
            {offer.TotalAmountPerBillOfLading !== undefined && offer.TotalAmountPerBillOfLading !== null
              ? formatCurrencyAmount(offer.TotalAmountPerBillOfLading, currency)
              : '—'}
          </div>
          <span className="cr-amount-desc">Fixed documentation / document release fees</span>
        </div>
      </div>

      {/* Weight Boundaries Block */}
      <div className="cr-weights-row" data-testid="weight-boundaries-block">
        <div className="cr-weight-item">
          <span className="cr-weight-label">
            <Scale size={14} />
            <span>Equipment Weight Interval:</span>
          </span>
          <span className="cr-weight-val" data-testid="weight-equipment-interval">
            {formatWeight(offer.MinWeight, offer.MaxWeight, offer.WeightUnit)}
          </span>
        </div>

        <div className="cr-weight-item">
          <span className="cr-weight-label">
            <Layers size={14} />
            <span>Overall Contract Weight Limits:</span>
          </span>
          <span className="cr-weight-val" data-testid="weight-overall-interval">
            {formatWeight(offer.OverallMinWeight, offer.OverallMaxWeight, offer.OverallWeightUnit)}
          </span>
        </div>
      </div>

      {/* Multi-Currency Safety Callout */}
      <div className="cr-multi-currency-callout" data-testid="multi-currency-notice">
        <Info size={15} />
        <div>
          <strong>Multi-Currency Protection Policy:</strong>
          <span>
            Accessorial surcharges and origin/destination fees are billed in their native currencies (e.g. Origin THC in EUR, Document fees in GBP). LogisticsHQ does not synthesize a blended single total to safeguard against premature FX distortions and pricing errors.
          </span>
        </div>
      </div>
    </div>
  );
}

