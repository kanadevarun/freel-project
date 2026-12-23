import React, { useState } from 'react';
import {
  Search,
  RotateCcw,
  Sparkles,
  ChevronDown,
  ChevronUp,
  MapPin,
  Calendar,
  Layers,
  Package,
  Shield,
  FileText,
  Ship,
} from 'lucide-react';
import { resolvePort } from '../Schedules/portDirectory';
import {
  CONTAINER_SIZE_OPTIONS,
  RECEIVE_DELIVERY_TERMS,
  CARGO_TYPES,
} from '../../../services/oneContractRatesService';

/**
 * OneContractRateSearchForm.jsx
 *
 * Rate inquiry form for ONE Contract Rate API (OpenAPI v1.3.0).
 * Implements strict preflight validation and supports sample pre-fill.
 */
export default function OneContractRateSearchForm({ onSearch, isLoading, initialValues = {} }) {
  const [showAdvanced, setShowAdvanced] = useState(false);

  const [formData, setFormData] = useState({
    porCode: initialValues.porCode || '',
    delCode: initialValues.delCode || '',
    receiveTerm: initialValues.receiveTerm || 'CY',
    deliveryTerm: initialValues.deliveryTerm || 'CY',
    effectiveDate: initialValues.effectiveDate || new Date().toISOString().split('T')[0],
    cargoType: initialValues.cargoType || 'GC',
    containerSize: initialValues.containerSize || ['D2', 'D4', 'D5'],
    polCode: initialValues.polCode || '',
    podCode: initialValues.podCode || '',
    expirationDate: initialValues.expirationDate || '',
    contractNumber: initialValues.contractNumber || '',
    commodity: initialValues.commodity || '',
    commodityCode: initialValues.commodityCode || '',
    namedAccountCustomer: initialValues.namedAccountCustomer || '',
    amendment: initialValues.amendment || '',
    persist: initialValues.persist !== undefined ? initialValues.persist : true,
  });

  const [validationErrors, setValidationErrors] = useState({});

  const handleTextChange = (field, value) => {
    setFormData((prev) => ({ ...prev, [field]: value }));
    if (validationErrors[field]) {
      setValidationErrors((prev) => {
        const next = { ...prev };
        delete next[field];
        return next;
      });
    }
  };

  const handleContainerSizeToggle = (sizeCode) => {
    setFormData((prev) => {
      const current = prev.containerSize || [];
      const exists = current.includes(sizeCode);
      const updated = exists ? current.filter((s) => s !== sizeCode) : [...current, sizeCode];
      return { ...prev, containerSize: updated };
    });
    if (validationErrors.containerSize) {
      setValidationErrors((prev) => {
        const next = { ...prev };
        delete next.containerSize;
        return next;
      });
    }
  };

  const validate = () => {
    const errs = {};
    if (!formData.porCode.trim()) {
      errs.porCode = 'Place of Receipt (UN/LOCODE) is mandatory.';
    } else if (formData.porCode.trim().length > 5) {
      errs.porCode = 'Place of Receipt must not exceed 5 characters.';
    }

    if (!formData.delCode.trim()) {
      errs.delCode = 'Place of Delivery (UN/LOCODE) is mandatory.';
    } else if (formData.delCode.trim().length > 5) {
      errs.delCode = 'Place of Delivery must not exceed 5 characters.';
    }

    if (!formData.effectiveDate) {
      errs.effectiveDate = 'Effective Date is mandatory.';
    }

    if (!formData.containerSize || formData.containerSize.length === 0) {
      errs.containerSize = 'At least one container size must be selected.';
    }

    setValidationErrors(errs);
    return Object.keys(errs).length === 0;
  };

  const handleSubmit = (e) => {
    e.preventDefault();
    if (!validate()) return;
    onSearch(formData);
  };

  const handleFillSample = () => {
    const sample = {
      porCode: 'SGSIN',
      delCode: 'USLAX',
      receiveTerm: 'CY',
      deliveryTerm: 'CY',
      effectiveDate: '2026-11-06',
      cargoType: 'GC',
      containerSize: ['D2', 'D4', 'D5'],
      polCode: 'SGSIN',
      podCode: 'USLAX',
      expirationDate: '2026-12-31',
      contractNumber: 'CON-ONE-2026-PAC',
      commodity: 'General Commodities',
      commodityCode: '847130',
      namedAccountCustomer: 'Global Logistics Corp',
      amendment: '1',
      persist: true,
    };
    setFormData(sample);
    setValidationErrors({});
  };

  const handleReset = () => {
    setFormData({
      porCode: '',
      delCode: '',
      receiveTerm: 'CY',
      deliveryTerm: 'CY',
      effectiveDate: new Date().toISOString().split('T')[0],
      cargoType: 'GC',
      containerSize: ['D2', 'D4', 'D5'],
      polCode: '',
      podCode: '',
      expirationDate: '',
      contractNumber: '',
      commodity: '',
      commodityCode: '',
      namedAccountCustomer: '',
      amendment: '',
      persist: true,
    });
    setValidationErrors({});
  };

  const originPort = resolvePort(formData.porCode);
  const destPort = resolvePort(formData.delCode);

  return (
    <form
      className="cr-search-form one-search-form"
      onSubmit={handleSubmit}
      data-testid="one-contract-rates-search-form"
    >
      <div className="cr-form-header">
        <div className="cr-form-title-group">
          <div className="cr-form-badge one-badge">ONE RATE INQUIRY</div>
          <h2 className="cr-form-title">Search ONE Contract Rates & Surcharges</h2>
          <p className="cr-form-description">
            Specify corridor origin, destination, terms, and container sizes to simulate live contracted ocean freight with itemized inclusive and subject-to surcharges.
          </p>
        </div>
        <div className="cr-form-actions-top">
          <button
            type="button"
            className="cr-btn-sample one-sample-btn"
            onClick={handleFillSample}
            disabled={isLoading}
            data-testid="one-btn-sample"
            title="Pre-populate with verified Singapore to Los Angeles contract sample"
          >
            <Sparkles size={14} />
            <span>Fill Verified Sample</span>
          </button>
          <button
            type="button"
            className="cr-btn-reset"
            onClick={handleReset}
            disabled={isLoading}
            data-testid="one-btn-reset"
          >
            <RotateCcw size={14} />
            <span>Reset</span>
          </button>
        </div>
      </div>

      {/* Primary Mandatory Fields Grid */}
      <div className="cr-form-grid one-form-grid">
        {/* Place of Receipt (POR) */}
        <div className="cr-field-group">
          <label htmlFor="one-input-por" className="cr-field-label">
            <MapPin size={13} />
            <span>Place of Receipt (porCode) *</span>
          </label>
          <div className="cr-input-wrapper">
            <input
              id="one-input-por"
              type="text"
              className={`cr-text-input ${validationErrors.porCode ? 'error' : ''}`}
              placeholder="e.g. SGSIN"
              value={formData.porCode}
              maxLength={5}
              onChange={(e) => handleTextChange('porCode', e.target.value.toUpperCase())}
              disabled={isLoading}
              data-testid="one-input-por"
            />
            {formData.porCode && (
              <span className="cr-input-resolved-hint">
                {originPort.name || originPort.code}
              </span>
            )}
          </div>
          {validationErrors.porCode && (
            <span className="cr-field-error" data-testid="error-porCode">
              {validationErrors.porCode}
            </span>
          )}
          <div className="cr-quick-chips">
            {['SGSIN', 'INNSA', 'CNSHA', 'JPTYO'].map((code) => (
              <button
                key={code}
                type="button"
                className={`cr-chip ${formData.porCode === code ? 'active' : ''}`}
                onClick={() => handleTextChange('porCode', code)}
              >
                {code}
              </button>
            ))}
          </div>
        </div>

        {/* Place of Delivery (DEL) */}
        <div className="cr-field-group">
          <label htmlFor="one-input-del" className="cr-field-label">
            <MapPin size={13} />
            <span>Place of Delivery (delCode) *</span>
          </label>
          <div className="cr-input-wrapper">
            <input
              id="one-input-del"
              type="text"
              className={`cr-text-input ${validationErrors.delCode ? 'error' : ''}`}
              placeholder="e.g. USLAX"
              value={formData.delCode}
              maxLength={5}
              onChange={(e) => handleTextChange('delCode', e.target.value.toUpperCase())}
              disabled={isLoading}
              data-testid="one-input-del"
            />
            {formData.delCode && (
              <span className="cr-input-resolved-hint">
                {destPort.name || destPort.code}
              </span>
            )}
          </div>
          {validationErrors.delCode && (
            <span className="cr-field-error" data-testid="error-delCode">
              {validationErrors.delCode}
            </span>
          )}
          <div className="cr-quick-chips">
            {['USLAX', 'USNYC', 'NLRTM', 'DEHAM'].map((code) => (
              <button
                key={code}
                type="button"
                className={`cr-chip ${formData.delCode === code ? 'active' : ''}`}
                onClick={() => handleTextChange('delCode', code)}
              >
                {code}
              </button>
            ))}
          </div>
        </div>

        {/* Receive Term */}
        <div className="cr-field-group">
          <label htmlFor="one-select-receive-term" className="cr-field-label">
            <Layers size={13} />
            <span>Receive Term *</span>
          </label>
          <select
            id="one-select-receive-term"
            className="cr-select-input"
            value={formData.receiveTerm}
            onChange={(e) => handleTextChange('receiveTerm', e.target.value)}
            disabled={isLoading}
            data-testid="one-select-receive-term"
          >
            {RECEIVE_DELIVERY_TERMS.map((t) => (
              <option key={t.value} value={t.value}>
                {t.label}
              </option>
            ))}
          </select>
        </div>

        {/* Delivery Term */}
        <div className="cr-field-group">
          <label htmlFor="one-select-delivery-term" className="cr-field-label">
            <Layers size={13} />
            <span>Delivery Term *</span>
          </label>
          <select
            id="one-select-delivery-term"
            className="cr-select-input"
            value={formData.deliveryTerm}
            onChange={(e) => handleTextChange('deliveryTerm', e.target.value)}
            disabled={isLoading}
            data-testid="one-select-delivery-term"
          >
            {RECEIVE_DELIVERY_TERMS.map((t) => (
              <option key={t.value} value={t.value}>
                {t.label}
              </option>
            ))}
          </select>
        </div>

        {/* Effective Date */}
        <div className="cr-field-group">
          <label htmlFor="one-input-effective-date" className="cr-field-label">
            <Calendar size={13} />
            <span>Effective Date *</span>
          </label>
          <input
            id="one-input-effective-date"
            type="date"
            className={`cr-text-input ${validationErrors.effectiveDate ? 'error' : ''}`}
            value={formData.effectiveDate}
            onChange={(e) => handleTextChange('effectiveDate', e.target.value)}
            disabled={isLoading}
            data-testid="one-input-effective-date"
          />
          {validationErrors.effectiveDate && (
            <span className="cr-field-error" data-testid="error-effectiveDate">
              {validationErrors.effectiveDate}
            </span>
          )}
        </div>

        {/* Cargo Type */}
        <div className="cr-field-group">
          <label htmlFor="one-select-cargo-type" className="cr-field-label">
            <Package size={13} />
            <span>Cargo Type *</span>
          </label>
          <select
            id="one-select-cargo-type"
            className="cr-select-input"
            value={formData.cargoType}
            onChange={(e) => handleTextChange('cargoType', e.target.value)}
            disabled={isLoading}
            data-testid="one-select-cargo-type"
          >
            {CARGO_TYPES.map((c) => (
              <option key={c.value} value={c.value}>
                {c.label}
              </option>
            ))}
          </select>
        </div>
      </div>

      {/* Container Sizes Multi-Select */}
      <div className="cr-container-size-selector">
        <label className="cr-field-label">
          <Package size={13} />
          <span>Container Sizes & Profiles (containerSize) *</span>
        </label>
        <div className="cr-size-pills-row">
          {CONTAINER_SIZE_OPTIONS.map((opt) => {
            const isChecked = (formData.containerSize || []).includes(opt.value);
            return (
              <label
                key={opt.value}
                className={`cr-size-pill ${isChecked ? 'active' : ''}`}
                data-testid={`one-checkbox-container-${opt.value.toLowerCase()}`}
              >
                <input
                  type="checkbox"
                  checked={isChecked}
                  onChange={() => handleContainerSizeToggle(opt.value)}
                  disabled={isLoading}
                  data-testid={`one-checkbox-${opt.value.toLowerCase()}`}
                />
                <span className="size-code">{opt.value}</span>
                <span className="size-desc">{opt.label.split('(')[0].trim()}</span>
              </label>
            );
          })}
        </div>
        {validationErrors.containerSize && (
          <span className="cr-field-error" data-testid="error-containerSize">
            {validationErrors.containerSize}
          </span>
        )}
      </div>

      {/* Advanced Filter Accordion Toggle */}
      <div className="cr-advanced-toggle-bar">
        <button
          type="button"
          className="cr-advanced-btn"
          onClick={() => setShowAdvanced(!showAdvanced)}
          data-testid="one-toggle-advanced-filters"
        >
          {showAdvanced ? <ChevronUp size={15} /> : <ChevronDown size={15} />}
          <span>{showAdvanced ? 'Hide Advanced Contract & Route Parameters' : 'Show Advanced Contract & Route Parameters (Contract Number, POL/POD, Commodity)'}</span>
        </button>
      </div>

      {/* Advanced Parameters Section */}
      {showAdvanced && (
        <div className="cr-advanced-section one-advanced-section" data-testid="one-advanced-fields">
          <div className="cr-form-grid">
            <div className="cr-field-group">
              <label htmlFor="one-input-contract-number" className="cr-field-label">
                <FileText size={13} />
                <span>Contract Number (Optional)</span>
              </label>
              <input
                id="one-input-contract-number"
                type="text"
                className="cr-text-input"
                placeholder="e.g. CON-ONE-2026-PAC"
                value={formData.contractNumber}
                maxLength={20}
                onChange={(e) => handleTextChange('contractNumber', e.target.value)}
                disabled={isLoading}
                data-testid="one-input-contract-number"
              />
            </div>

            <div className="cr-field-group">
              <label htmlFor="one-input-pol" className="cr-field-label">
                <Ship size={13} />
                <span>Port of Loading (polCode)</span>
              </label>
              <input
                id="one-input-pol"
                type="text"
                className="cr-text-input"
                placeholder="e.g. SGSIN"
                value={formData.polCode}
                maxLength={5}
                onChange={(e) => handleTextChange('polCode', e.target.value.toUpperCase())}
                disabled={isLoading}
                data-testid="one-input-pol"
              />
            </div>

            <div className="cr-field-group">
              <label htmlFor="one-input-pod" className="cr-field-label">
                <Ship size={13} />
                <span>Port of Discharge (podCode)</span>
              </label>
              <input
                id="one-input-pod"
                type="text"
                className="cr-text-input"
                placeholder="e.g. USLAX"
                value={formData.podCode}
                maxLength={5}
                onChange={(e) => handleTextChange('podCode', e.target.value.toUpperCase())}
                disabled={isLoading}
                data-testid="one-input-pod"
              />
            </div>

            <div className="cr-field-group">
              <label htmlFor="one-input-expiration" className="cr-field-label">
                <Calendar size={13} />
                <span>Expiration Date</span>
              </label>
              <input
                id="one-input-expiration"
                type="date"
                className="cr-text-input"
                value={formData.expirationDate}
                onChange={(e) => handleTextChange('expirationDate', e.target.value)}
                disabled={isLoading}
                data-testid="one-input-expiration"
              />
            </div>

            <div className="cr-field-group">
              <label htmlFor="one-input-commodity" className="cr-field-label">
                <Package size={13} />
                <span>Commodity Name</span>
              </label>
              <input
                id="one-input-commodity"
                type="text"
                className="cr-text-input"
                placeholder="e.g. Consumer Electronics"
                value={formData.commodity}
                onChange={(e) => handleTextChange('commodity', e.target.value)}
                disabled={isLoading}
                data-testid="one-input-commodity"
              />
            </div>

            <div className="cr-field-group">
              <label htmlFor="one-input-named-customer" className="cr-field-label">
                <Shield size={13} />
                <span>Named Account Customer</span>
              </label>
              <input
                id="one-input-named-customer"
                type="text"
                className="cr-text-input"
                placeholder="e.g. Apex Global Logistics"
                value={formData.namedAccountCustomer}
                onChange={(e) => handleTextChange('namedAccountCustomer', e.target.value)}
                disabled={isLoading}
                data-testid="one-input-named-customer"
              />
            </div>
          </div>
        </div>
      )}

      {/* Form Submission Footer */}
      <div className="cr-form-footer">
        <label className="cr-persist-checkbox" data-testid="one-persist-label">
          <input
            type="checkbox"
            checked={formData.persist}
            onChange={(e) => handleTextChange('persist', e.target.checked)}
            disabled={isLoading}
            data-testid="one-checkbox-persist"
          />
          <span>Persist inquiry & offers to organization database for quoting audit trail</span>
        </label>

        <button
          type="submit"
          className="cr-btn-submit one-btn-submit"
          disabled={isLoading}
          data-testid="one-btn-submit"
        >
          {isLoading ? (
            <>
              <div className="cr-spinner" />
              <span>Querying ONE Gateway...</span>
            </>
          ) : (
            <>
              <Search size={16} />
              <span>Query ONE Contract Rates</span>
            </>
          )}
        </button>
      </div>
    </form>
  );
}

