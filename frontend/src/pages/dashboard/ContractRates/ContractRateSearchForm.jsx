import React, { useState } from 'react';
import { Search, RotateCcw, Sparkles, AlertCircle, Loader2 } from 'lucide-react';

/**
 * ContractRateSearchForm.jsx
 *
 * Search interface for MSC Contract Rates based strictly on the three mandatory parameters:
 *  1. Offer Reference (e.g. FYKWYM47X.00004)
 *  2. Rate Holder Code (e.g. MSC12345)
 *  3. Reason (e.g. RateInquiry, BookingQuote)
 *
 * No unsupported filter parameters (such as origin/destination/equipment) are submitted
 * to the provider endpoint, preventing upstream 400 Bad Request rejections.
 */
export default function ContractRateSearchForm({
  onSearch,
  isLoading = false,
  initialValues = {},
}) {
  const [offerRef, setOfferRef] = useState(initialValues.offer_reference || '');
  const [rateHolderCode, setRateHolderCode] = useState(initialValues.rate_holder_code || '');
  const [reason, setReason] = useState(initialValues.reason || 'RateInquiry');
  const [persist, setPersist] = useState(true);
  const [bypassCache, setBypassCache] = useState(false);
  const [errors, setErrors] = useState({});

  const validate = () => {
    const errs = {};
    if (!offerRef.trim()) {
      errs.offerRef = 'Offer Reference is required.';
    }
    if (!rateHolderCode.trim()) {
      errs.rateHolderCode = 'Rate Holder Code is required.';
    }
    if (!reason.trim()) {
      errs.reason = 'Reason is required.';
    }
    setErrors(errs);
    return Object.keys(errs).length === 0;
  };

  const handleSubmit = (e) => {
    if (e) e.preventDefault();
    if (isLoading) return;

    if (!validate()) {
      return;
    }

    onSearch({
      offer_reference: offerRef.trim(),
      rate_holder_code: rateHolderCode.trim(),
      reason: reason.trim(),
      persist,
      bypass_cache: bypassCache,
    });
  };

  const handleClear = () => {
    setOfferRef('');
    setRateHolderCode('');
    setReason('RateInquiry');
    setErrors({});
  };

  const handleFillExample = () => {
    setOfferRef('FYKWYM47X.00004');
    setRateHolderCode('MSC12345');
    setReason('RateInquiry');
    setErrors({});
  };

  return (
    <form className="cr-search-form" onSubmit={handleSubmit} data-testid="msc-contract-rates-search-form">
      <div className="cr-form-header">
        <div className="cr-form-title-group">
          <h2 className="cr-form-title">Search Contract Rate Card</h2>
          <p className="cr-form-subtitle">
            Query MSC Rate Integration API using approved agreement references. All three fields are mandatory.
          </p>
        </div>
        <button
          type="button"
          className="cr-preset-btn"
          onClick={handleFillExample}
          disabled={isLoading}
          data-testid="btn-fill-example"
          title="Populate verified Swagger example contract"
        >
          <Sparkles size={14} />
          <span>Fill Verified Sample (FYKWYM47X.00004)</span>
        </button>
      </div>

      <div className="cr-form-grid">
        {/* Field 1: Offer Reference */}
        <div className={`cr-input-group ${errors.offerRef ? 'has-error' : ''}`}>
          <label htmlFor="cr-offer-ref" className="cr-label">
            Offer Reference <span className="cr-required">*</span>
          </label>
          <input
            id="cr-offer-ref"
            type="text"
            className="cr-input"
            placeholder="e.g. FYKWYM47X.00004 or MSC241103001"
            value={offerRef}
            onChange={(e) => {
              setOfferRef(e.target.value);
              if (errors.offerRef) setErrors((prev) => ({ ...prev, offerRef: null }));
            }}
            disabled={isLoading}
            data-testid="input-offer-reference"
            aria-required="true"
            aria-invalid={Boolean(errors.offerRef)}
          />
          {errors.offerRef && (
            <div className="cr-field-error" role="alert" data-testid="error-offer-reference">
              <AlertCircle size={13} />
              <span>{errors.offerRef}</span>
            </div>
          )}
        </div>

        {/* Field 2: Rate Holder Code */}
        <div className={`cr-input-group ${errors.rateHolderCode ? 'has-error' : ''}`}>
          <label htmlFor="cr-rate-holder" className="cr-label">
            Rate Holder Code <span className="cr-required">*</span>
          </label>
          <input
            id="cr-rate-holder"
            type="text"
            className="cr-input"
            placeholder="e.g. MSC12345 or MSCGBL"
            value={rateHolderCode}
            onChange={(e) => {
              setRateHolderCode(e.target.value);
              if (errors.rateHolderCode) setErrors((prev) => ({ ...prev, rateHolderCode: null }));
            }}
            disabled={isLoading}
            data-testid="input-rate-holder-code"
            aria-required="true"
            aria-invalid={Boolean(errors.rateHolderCode)}
          />
          {errors.rateHolderCode && (
            <div className="cr-field-error" role="alert" data-testid="error-rate-holder-code">
              <AlertCircle size={13} />
              <span>{errors.rateHolderCode}</span>
            </div>
          )}
        </div>

        {/* Field 3: Reason */}
        <div className={`cr-input-group ${errors.reason ? 'has-error' : ''}`}>
          <label htmlFor="cr-reason" className="cr-label">
            Search Reason <span className="cr-required">*</span>
          </label>
          <input
            id="cr-reason"
            type="text"
            className="cr-input"
            placeholder="e.g. RateInquiry, BookingQuote, BOOKING"
            value={reason}
            onChange={(e) => {
              setReason(e.target.value);
              if (errors.reason) setErrors((prev) => ({ ...prev, reason: null }));
            }}
            disabled={isLoading}
            data-testid="input-reason"
            aria-required="true"
            aria-invalid={Boolean(errors.reason)}
          />
          {errors.reason && (
            <div className="cr-field-error" role="alert" data-testid="error-reason">
              <AlertCircle size={13} />
              <span>{errors.reason}</span>
            </div>
          )}
        </div>
      </div>

      {/* Options Row */}
      <div className="cr-options-row">
        <label className="cr-checkbox-label">
          <input
            type="checkbox"
            checked={persist}
            onChange={(e) => setPersist(e.target.checked)}
            disabled={isLoading}
            data-testid="checkbox-persist"
          />
          <span>Persist retrieved rate offer & accessorials to repository</span>
        </label>

        <label className="cr-checkbox-label">
          <input
            type="checkbox"
            checked={bypassCache}
            onChange={(e) => setBypassCache(e.target.checked)}
            disabled={isLoading}
            data-testid="checkbox-bypass-cache"
          />
          <span>Bypass cache (force fresh upstream carrier lookup)</span>
        </label>
      </div>

      {/* Form Action Controls */}
      <div className="cr-actions-row">
        <button
          type="button"
          className="cr-btn-secondary"
          onClick={handleClear}
          disabled={isLoading}
          data-testid="btn-clear-search"
        >
          <RotateCcw size={15} />
          <span>Clear</span>
        </button>

        <button
          type="submit"
          className="cr-btn-primary"
          disabled={isLoading}
          data-testid="btn-submit-search"
        >
          {isLoading ? (
            <>
              <Loader2 size={16} className="cr-spinner" />
              <span>Querying MSC APIM Gateway...</span>
            </>
          ) : (
            <>
              <Search size={16} />
              <span>Search Rates</span>
            </>
          )}
        </button>
      </div>
    </form>
  );
}

