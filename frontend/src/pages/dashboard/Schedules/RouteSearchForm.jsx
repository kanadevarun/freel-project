import React, { useState } from 'react';
import { Search, RotateCcw, AlertCircle, Calendar, ArrowRight, Filter, ChevronDown, ChevronUp, MapPin } from 'lucide-react';
import { COMMON_HUB_PORTS, isValidUNLocationCode, resolvePort } from './portDirectory';

export default function RouteSearchForm({ onSearch, isLoading, initialValues = {}, carrier = 'msc' }) {
  const isOne = String(carrier).toLowerCase() === 'one';
  const defaultOrigin = initialValues.placeOfReceipt || (isOne ? 'DEFBG' : 'INNSA');
  const defaultDest = initialValues.placeOfDelivery || (isOne ? 'BEANR' : 'NLRTM');

  const [formData, setFormData] = useState({
    placeOfReceipt: defaultOrigin,
    placeOfDelivery: defaultDest,
    dateFilterType: initialValues.dateFilterType || 'departure', // 'departure' | 'arrival' | 'none'
    departureStartDate: initialValues.departureStartDate || '',
    departureEndDate: initialValues.departureEndDate || '',
    arrivalStartDate: initialValues.arrivalStartDate || '',
    arrivalEndDate: initialValues.arrivalEndDate || '',
    receiptTypeAtOrigin: initialValues.receiptTypeAtOrigin || 'CY',
    deliveryTypeAtDestination: initialValues.deliveryTypeAtDestination || 'CY',
    cargoType: initialValues.cargoType || 'DRY',
    maxTransshipment: initialValues.maxTransshipment !== undefined ? initialValues.maxTransshipment : '',
    limit: initialValues.limit || 10,
  });

  const [errors, setErrors] = useState({});
  const [showAdvanced, setShowAdvanced] = useState(false);

  const handleInputChange = (field, value) => {
    setFormData((prev) => ({
      ...prev,
      [field]: value,
    }));

    // Clear error for field when changed
    if (errors[field]) {
      setErrors((prev) => {
        const next = { ...prev };
        delete next[field];
        return next;
      });
    }
  };

  const validate = () => {
    const errs = {};
    const origin = formData.placeOfReceipt.trim().toUpperCase();
    const dest = formData.placeOfDelivery.trim().toUpperCase();

    if (!origin) {
      errs.placeOfReceipt = 'Place of Receipt (Origin UN/LOCODE) is required';
    } else if (!isValidUNLocationCode(origin)) {
      errs.placeOfReceipt = 'Invalid UN/LOCODE format (e.g. INNSA, NLRTM)';
    }

    if (!dest) {
      errs.placeOfDelivery = 'Place of Delivery (Destination UN/LOCODE) is required';
    } else if (!isValidUNLocationCode(dest)) {
      errs.placeOfDelivery = 'Invalid UN/LOCODE format (e.g. NLRTM, SGSIN)';
    }

    if (origin && dest && origin === dest) {
      errs.placeOfDelivery = 'Destination must be different from origin port';
    }

    // Departure vs Arrival mutual exclusion rule enforced by MSC DCSA API
    const hasDeparture = Boolean(formData.departureStartDate || formData.departureEndDate);
    const hasArrival = Boolean(formData.arrivalStartDate || formData.arrivalEndDate);

    if (hasDeparture && hasArrival) {
      errs.dateFilterType = 'Carrier API restriction: You can filter by Departure Dates OR Arrival Dates, but not both simultaneously.';
    }

    if (formData.departureStartDate && formData.departureEndDate) {
      if (formData.departureEndDate < formData.departureStartDate) {
        errs.departureEndDate = 'Departure End Date cannot be before Start Date';
      }
    }

    if (formData.arrivalStartDate && formData.arrivalEndDate) {
      if (formData.arrivalEndDate < formData.arrivalStartDate) {
        errs.arrivalEndDate = 'Arrival End Date cannot be before Start Date';
      }
    }

    setErrors(errs);
    return Object.keys(errs).length === 0;
  };

  const handleSubmit = (e) => {
    e.preventDefault();
    if (!validate()) return;

    const payload = {
      placeOfReceipt: formData.placeOfReceipt.trim().toUpperCase(),
      placeOfDelivery: formData.placeOfDelivery.trim().toUpperCase(),
      receiptTypeAtOrigin: formData.receiptTypeAtOrigin || undefined,
      deliveryTypeAtDestination: formData.deliveryTypeAtDestination || undefined,
      cargoType: formData.cargoType || undefined,
      maxTransshipment: formData.maxTransshipment !== '' ? Number(formData.maxTransshipment) : undefined,
      limit: Number(formData.limit) || 10,
    };

    if (formData.dateFilterType === 'departure') {
      if (formData.departureStartDate) payload.departureStartDate = formData.departureStartDate;
      if (formData.departureEndDate) payload.departureEndDate = formData.departureEndDate;
    } else if (formData.dateFilterType === 'arrival') {
      if (formData.arrivalStartDate) payload.arrivalStartDate = formData.arrivalStartDate;
      if (formData.arrivalEndDate) payload.arrivalEndDate = formData.arrivalEndDate;
    }

    onSearch(payload);
  };

  const handleReset = () => {
    setFormData({
      placeOfReceipt: defaultOrigin,
      placeOfDelivery: defaultDest,
      dateFilterType: 'departure',
      departureStartDate: '',
      departureEndDate: '',
      arrivalStartDate: '',
      arrivalEndDate: '',
      receiptTypeAtOrigin: 'CY',
      deliveryTypeAtDestination: 'CY',
      cargoType: 'DRY',
      maxTransshipment: '',
      limit: 10,
    });
    setErrors({});
  };

  const quickSelectOrigin = (code) => {
    handleInputChange('placeOfReceipt', code);
  };

  const quickSelectDest = (code) => {
    handleInputChange('placeOfDelivery', code);
  };

  const originResolved = resolvePort(formData.placeOfReceipt);
  const destResolved = resolvePort(formData.placeOfDelivery);

  return (
    <form className="schedules-search-form" onSubmit={handleSubmit} noValidate>
      <div className="search-form-header">
        <div className="sfh-title-group">
          <span className="sfh-icon-wrap"><Search size={16} /></span>
          <div>
            <h3 className="sfh-title">Search Point-to-Point Commercial Routes</h3>
            <p className="sfh-subtitle">Query MSC global ocean corridors, transit durations, vessel voyages, and transshipment legs</p>
          </div>
        </div>
      </div>

      {errors.dateFilterType && (
        <div className="form-alert-error" role="alert">
          <AlertCircle size={15} />
          <span>{errors.dateFilterType}</span>
        </div>
      )}

      {/* Main Port Pair Row */}
      <div className="ports-pair-grid">
        <div className="form-group">
          <label htmlFor="route-origin-input" className="form-label">
            Place of Receipt (Origin Port) <span className="req-star">*</span>
          </label>
          <div className="input-with-icon">
            <MapPin size={16} className="field-icon origin-icon" />
            <input
              id="route-origin-input"
              type="text"
              className={`text-input uppercase-input ${errors.placeOfReceipt ? 'input-error' : ''}`}
              placeholder="e.g. INNSA"
              value={formData.placeOfReceipt}
              onChange={(e) => handleInputChange('placeOfReceipt', e.target.value.toUpperCase())}
              maxLength={5}
              autoComplete="off"
            />
          </div>
          {originResolved.name && (
            <span className="port-hint-tag">{originResolved.name} {originResolved.country ? `(${originResolved.country})` : ''}</span>
          )}
          {errors.placeOfReceipt && (
            <span className="field-error-msg">{errors.placeOfReceipt}</span>
          )}

          {/* Quick Hub Chips */}
          <div className="quick-hub-row">
            <span className="quick-label">Hubs:</span>
            {COMMON_HUB_PORTS.slice(0, 4).map((p) => (
              <button
                type="button"
                key={p.code}
                className={`quick-chip ${formData.placeOfReceipt === p.code ? 'active' : ''}`}
                onClick={() => quickSelectOrigin(p.code)}
              >
                {p.code}
              </button>
            ))}
          </div>
        </div>

        <div className="port-arrow-divider">
          <ArrowRight size={20} />
        </div>

        <div className="form-group">
          <label htmlFor="route-dest-input" className="form-label">
            Place of Delivery (Destination Port) <span className="req-star">*</span>
          </label>
          <div className="input-with-icon">
            <MapPin size={16} className="field-icon dest-icon" />
            <input
              id="route-dest-input"
              type="text"
              className={`text-input uppercase-input ${errors.placeOfDelivery ? 'input-error' : ''}`}
              placeholder="e.g. NLRTM"
              value={formData.placeOfDelivery}
              onChange={(e) => handleInputChange('placeOfDelivery', e.target.value.toUpperCase())}
              maxLength={5}
              autoComplete="off"
            />
          </div>
          {destResolved.name && (
            <span className="port-hint-tag">{destResolved.name} {destResolved.country ? `(${destResolved.country})` : ''}</span>
          )}
          {errors.placeOfDelivery && (
            <span className="field-error-msg">{errors.placeOfDelivery}</span>
          )}

          {/* Quick Hub Chips */}
          <div className="quick-hub-row">
            <span className="quick-label">Hubs:</span>
            {COMMON_HUB_PORTS.slice(4, 8).map((p) => (
              <button
                type="button"
                key={p.code}
                className={`quick-chip ${formData.placeOfDelivery === p.code ? 'active' : ''}`}
                onClick={() => quickSelectDest(p.code)}
              >
                {p.code}
              </button>
            ))}
          </div>
        </div>
      </div>

      {/* Date Filter Selection */}
      <div className="date-filter-section">
        <div className="date-type-tabs">
          <span className="date-filter-heading">Date Filter Mode:</span>
          <button
            type="button"
            className={`date-tab-btn ${formData.dateFilterType === 'departure' ? 'selected' : ''}`}
            onClick={() => {
              handleInputChange('dateFilterType', 'departure');
              handleInputChange('arrivalStartDate', '');
              handleInputChange('arrivalEndDate', '');
            }}
          >
            Filter by Departure Window
          </button>
          <button
            type="button"
            className={`date-tab-btn ${formData.dateFilterType === 'arrival' ? 'selected' : ''}`}
            onClick={() => {
              handleInputChange('dateFilterType', 'arrival');
              handleInputChange('departureStartDate', '');
              handleInputChange('departureEndDate', '');
            }}
          >
            Filter by Arrival Window
          </button>
          <button
            type="button"
            className={`date-tab-btn ${formData.dateFilterType === 'none' ? 'selected' : ''}`}
            onClick={() => {
              handleInputChange('dateFilterType', 'none');
              handleInputChange('departureStartDate', '');
              handleInputChange('departureEndDate', '');
              handleInputChange('arrivalStartDate', '');
              handleInputChange('arrivalEndDate', '');
            }}
          >
            All Available Dates
          </button>
        </div>

        {formData.dateFilterType === 'departure' && (
          <div className="date-inputs-row">
            <div className="form-group flex-1">
              <label htmlFor="dep-start-date" className="form-label">Departure From (ETD Start)</label>
              <div className="input-with-icon">
                <Calendar size={15} className="field-icon" />
                <input
                  id="dep-start-date"
                  type="date"
                  className="text-input"
                  value={formData.departureStartDate}
                  onChange={(e) => handleInputChange('departureStartDate', e.target.value)}
                />
              </div>
            </div>
            <div className="form-group flex-1">
              <label htmlFor="dep-end-date" className="form-label">Departure To (ETD End)</label>
              <div className="input-with-icon">
                <Calendar size={15} className="field-icon" />
                <input
                  id="dep-end-date"
                  type="date"
                  className={`text-input ${errors.departureEndDate ? 'input-error' : ''}`}
                  value={formData.departureEndDate}
                  onChange={(e) => handleInputChange('departureEndDate', e.target.value)}
                />
              </div>
              {errors.departureEndDate && (
                <span className="field-error-msg">{errors.departureEndDate}</span>
              )}
            </div>
          </div>
        )}

        {formData.dateFilterType === 'arrival' && (
          <div className="date-inputs-row">
            <div className="form-group flex-1">
              <label htmlFor="arr-start-date" className="form-label">Arrival From (ETA Start)</label>
              <div className="input-with-icon">
                <Calendar size={15} className="field-icon" />
                <input
                  id="arr-start-date"
                  type="date"
                  className="text-input"
                  value={formData.arrivalStartDate}
                  onChange={(e) => handleInputChange('arrivalStartDate', e.target.value)}
                />
              </div>
            </div>
            <div className="form-group flex-1">
              <label htmlFor="arr-end-date" className="form-label">Arrival To (ETA End)</label>
              <div className="input-with-icon">
                <Calendar size={15} className="field-icon" />
                <input
                  id="arr-end-date"
                  type="date"
                  className={`text-input ${errors.arrivalEndDate ? 'input-error' : ''}`}
                  value={formData.arrivalEndDate}
                  onChange={(e) => handleInputChange('arrivalEndDate', e.target.value)}
                />
              </div>
              {errors.arrivalEndDate && (
                <span className="field-error-msg">{errors.arrivalEndDate}</span>
              )}
            </div>
          </div>
        )}
      </div>

      {/* Advanced Filter Accordion Toggle */}
      <div className="advanced-filter-toggle-row">
        <button
          type="button"
          className="advanced-toggle-btn"
          onClick={() => setShowAdvanced(!showAdvanced)}
        >
          <Filter size={14} />
          <span>Operational Parameters (Receipt/Delivery, Transshipment, Cargo Type)</span>
          {showAdvanced ? <ChevronUp size={14} /> : <ChevronDown size={14} />}
        </button>
      </div>

      {showAdvanced && (
        <div className="advanced-filters-panel">
          <div className="advanced-grid">
            <div className="form-group">
              <label htmlFor="receipt-type" className="form-label">Receipt Type at Origin</label>
              <select
                id="receipt-type"
                className="select-input"
                value={formData.receiptTypeAtOrigin}
                onChange={(e) => handleInputChange('receiptTypeAtOrigin', e.target.value)}
              >
                <option value="CY">CY (Container Yard)</option>
                <option value="SD">SD (Store Door)</option>
                <option value="CFS">CFS (Container Freight Station)</option>
              </select>
            </div>

            <div className="form-group">
              <label htmlFor="delivery-type" className="form-label">Delivery Type at Destination</label>
              <select
                id="delivery-type"
                className="select-input"
                value={formData.deliveryTypeAtDestination}
                onChange={(e) => handleInputChange('deliveryTypeAtDestination', e.target.value)}
              >
                <option value="CY">CY (Container Yard)</option>
                <option value="SD">SD (Store Door)</option>
                <option value="CFS">CFS (Container Freight Station)</option>
              </select>
            </div>

            <div className="form-group">
              <label htmlFor="cargo-type" className="form-label">Cargo Type</label>
              <select
                id="cargo-type"
                className="select-input"
                value={formData.cargoType}
                onChange={(e) => handleInputChange('cargoType', e.target.value)}
              >
                <option value="DRY">Dry Standard Container</option>
                <option value="REEFER">Reefer (Temperature Controlled)</option>
              </select>
            </div>

            <div className="form-group">
              <label htmlFor="max-transshipment" className="form-label">Max Transshipments</label>
              <select
                id="max-transshipment"
                className="select-input"
                value={formData.maxTransshipment}
                onChange={(e) => handleInputChange('maxTransshipment', e.target.value)}
              >
                <option value="">Any (Direct or Transshipment)</option>
                <option value="0">0 — Direct Sailings Only</option>
                <option value="1">1 — Max 1 Transshipment</option>
                <option value="2">2 — Max 2 Transshipments</option>
                <option value="3">3 — Max 3 Transshipments</option>
              </select>
            </div>

            <div className="form-group">
              <label htmlFor="limit-size" className="form-label">Page Size</label>
              <select
                id="limit-size"
                className="select-input"
                value={formData.limit}
                onChange={(e) => handleInputChange('limit', e.target.value)}
              >
                <option value="5">5 results</option>
                <option value="10">10 results</option>
                <option value="20">20 results</option>
                <option value="50">50 results</option>
              </select>
            </div>
          </div>
        </div>
      )}

      {/* Form Action Buttons */}
      <div className="search-form-actions">
        <button
          type="button"
          className="btn-secondary"
          onClick={handleReset}
          disabled={isLoading}
        >
          <RotateCcw size={14} />
          <span>Reset</span>
        </button>

        <button
          type="submit"
          className="btn-primary"
          disabled={isLoading}
        >
          {isLoading ? (
            <>
              <span className="spinner-icon" />
              <span>Querying MSC Schedules...</span>
            </>
          ) : (
            <>
              <Search size={15} />
              <span>Find Routes</span>
            </>
          )}
        </button>
      </div>
    </form>
  );
}
