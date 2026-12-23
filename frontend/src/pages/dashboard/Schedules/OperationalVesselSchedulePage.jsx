import React, { useState } from 'react';
import { Link } from 'react-router-dom';
import toast from 'react-hot-toast';
import {
  Ship,
  Compass,
  Anchor,
  Clock,
  MapPin,
  Calendar,
  AlertTriangle,
  CheckCircle2,
  AlertCircle,
  Search,
  RotateCcw,
  ChevronRight,
  ChevronDown,
  Layers,
  ArrowRight,
  ExternalLink,
  Info,
  Radio,
  FileText,
  Receipt,
  BookOpen
} from 'lucide-react';
import mscOperationalVesselSchedulesService from '../../../services/mscOperationalVesselSchedulesService';
import CursorPagination from './CursorPagination';
import './OperationalVesselSchedulePage.css';

const IMO_REGEX = /^\d{7}$/;
const USR_REGEX = /^SR\d{5}[A-Z]$/;
const DATE_REGEX = /^\d{4}-\d{2}-\d{2}$/;

export default function OperationalVesselSchedulePage({ embedded = false }) {
  // Form input state
  const [formData, setFormData] = useState({
    vesselIMONumber: '',
    vesselName: '',
    carrierServiceCode: '',
    universalServiceReference: '',
    startDate: '',
    endDate: '',
    limit: '100',
  });

  // Validation errors
  const [formErrors, setFormErrors] = useState({});

  // Query and results state
  const [isLoading, setIsLoading] = useState(false);
  const [isPaginating, setIsPaginating] = useState(false);
  const [searchError, setSearchError] = useState(null);
  const [hasSearched, setHasSearched] = useState(false);
  const [resultsData, setResultsData] = useState(null);

  // Active search criteria (for context display)
  const [activeCriteria, setActiveCriteria] = useState(null);

  // Pagination state (Cursor-only flow)
  const [cursorHistory, setCursorHistory] = useState(['']);
  const [currentPageIndex, setCurrentPageIndex] = useState(1);

  // Expanded services and vessels state (accordions)
  const [expandedServices, setExpandedServices] = useState({});
  const [expandedVessels, setExpandedVessels] = useState({});

  // Validate form before initial search
  const validateSearch = () => {
    const errors = {};
    const imo = formData.vesselIMONumber.trim();
    const name = formData.vesselName.trim();
    const serviceCode = formData.carrierServiceCode.trim();
    const usr = formData.universalServiceReference.trim();
    const start = formData.startDate.trim();
    const end = formData.endDate.trim();
    const lim = formData.limit.trim();

    // Required: at least one identifying parameter
    if (!imo && !name) {
      errors.identifying = 'At least one of Vessel Name or 7-digit Vessel IMO Number must be provided.';
    }

    if (imo && !IMO_REGEX.test(imo)) {
      errors.vesselIMONumber = 'Vessel IMO Number must be exactly 7 digits (e.g. 9321483).';
    }

    if (name && name.length > 35) {
      errors.vesselName = 'Vessel Name cannot exceed 35 characters.';
    }

    if (serviceCode && serviceCode.length > 11) {
      errors.carrierServiceCode = 'Carrier Service Code cannot exceed 11 characters.';
    }

    if (usr && !USR_REGEX.test(usr)) {
      errors.universalServiceReference = 'Universal Service Reference must match ^SR\\d{5}[A-Z]$ (e.g. SR12345A).';
    }

    if (start && !DATE_REGEX.test(start)) {
      errors.startDate = 'Start date must be in YYYY-MM-DD format.';
    }

    if (end && !DATE_REGEX.test(end)) {
      errors.endDate = 'End date must be in YYYY-MM-DD format.';
    }

    if (start && end && start > end) {
      errors.dateOrder = 'Start Date cannot be later than End Date.';
    }

    if (lim) {
      const num = parseInt(lim, 10);
      if (isNaN(num) || num < 0) {
        errors.limit = 'Limit must be an integer greater than or equal to 0.';
      }
    }

    setFormErrors(errors);
    return Object.keys(errors).length === 0;
  };

  const handleInputChange = (field, value) => {
    setFormData((prev) => ({ ...prev, [field]: value }));
    // Clear field-level error
    if (formErrors[field] || formErrors.identifying || formErrors.dateOrder) {
      setFormErrors((prev) => {
        const next = { ...prev };
        delete next[field];
        if (field === 'vesselIMONumber' || field === 'vesselName') {
          delete next.identifying;
        }
        if (field === 'startDate' || field === 'endDate') {
          delete next.dateOrder;
        }
        return next;
      });
    }
  };

  // Perform operational search: Initial search with filters OR Continuation with cursor ONLY
  const executeSearch = async (cursorToken = '') => {
    const isPagination = Boolean(cursorToken);
    if (isPagination) {
      setIsPaginating(true);
    } else {
      setIsLoading(true);
      setSearchError(null);
    }

    try {
      let queryParams = {};
      if (isPagination) {
        // MANDATORY DCSA CONTRACT: Cursor must be the ONLY query parameter
        queryParams = { cursor: cursorToken };
      } else {
        queryParams = {
          vesselIMONumber: formData.vesselIMONumber.trim() || undefined,
          vesselName: formData.vesselName.trim() || undefined,
          carrierServiceCode: formData.carrierServiceCode.trim() || undefined,
          universalServiceReference: formData.universalServiceReference.trim() || undefined,
          startDate: formData.startDate.trim() || undefined,
          endDate: formData.endDate.trim() || undefined,
          limit: formData.limit.trim() ? parseInt(formData.limit.trim(), 10) : 100,
        };
      }

      const res = await mscOperationalVesselSchedulesService.searchOperationalSchedules(queryParams);
      setResultsData(res);
      setHasSearched(true);

      // Auto-expand first service & first vessel for instant visibility
      if (res?.schedules?.length > 0) {
        setExpandedServices({ 0: true });
        setExpandedVessels({ '0-0': true });
      }
    } catch (err) {
      console.error('Operational vessel schedule search failed:', err);
      const safeMsg = err?.message || 'Carrier server rejected operational schedule search. Please verify IMO or vessel name.';
      setSearchError(safeMsg);
      if (!isPagination) {
        setResultsData(null);
      }
    } finally {
      setIsLoading(false);
      setIsPaginating(false);
    }
  };

  const handleSubmit = (e) => {
    e.preventDefault();
    if (!validateSearch()) {
      toast.error('Please resolve the highlighted validation errors before searching.');
      return;
    }

    setActiveCriteria({ ...formData });
    setCursorHistory(['']);
    setCurrentPageIndex(1);
    executeSearch('');
  };

  const handleReset = () => {
    setFormData({
      vesselIMONumber: '',
      vesselName: '',
      carrierServiceCode: '',
      universalServiceReference: '',
      startDate: '',
      endDate: '',
      limit: '100',
    });
    setFormErrors({});
    setResultsData(null);
    setHasSearched(false);
    setSearchError(null);
    setActiveCriteria(null);
    setCursorHistory(['']);
    setCurrentPageIndex(1);
  };

  const handleNextPage = (token) => {
    if (!token || isPaginating) return;
    const nextIdx = currentPageIndex + 1;
    setCurrentPageIndex(nextIdx);
    setCursorHistory((prev) => [...prev, token]);
    executeSearch(token);
  };

  const handlePrevPage = () => {
    if (currentPageIndex <= 1 || isPaginating) return;
    const prevIdx = currentPageIndex - 1;
    const prevToken = cursorHistory[prevIdx - 1] || '';
    setCurrentPageIndex(prevIdx);
    setCursorHistory((prev) => prev.slice(0, prevIdx));
    executeSearch(prevToken);
  };

  const toggleService = (idx) => {
    setExpandedServices((prev) => ({ ...prev, [idx]: !prev[idx] }));
  };

  const toggleVessel = (key) => {
    setExpandedVessels((prev) => ({ ...prev, [key]: !prev[key] }));
  };

  const fillQuickSearch = (imo, name) => {
    setFormData((prev) => ({
      ...prev,
      vesselIMONumber: imo || '',
      vesselName: name || '',
    }));
    setFormErrors({});
  };

  const schedules = resultsData?.schedules || [];
  const totalSchedules = resultsData?.total_schedules || schedules.length;
  const nextCursor = resultsData?.next_page_cursor || '';
  const hasMore = Boolean(resultsData?.has_more && nextCursor);

  return (
    <div className="operational-schedules-page" data-testid="operational-schedules-page">
      {/* ── 1. Page Header (hidden when embedded inside unified Schedules hub) ── */}
      {!embedded && (
        <div className="osp-header">
          <div className="osp-header-left">
            <div className="osp-badge-row">
              <span className="osp-tag">FREIGHT OS OPERATIONS</span>
              <span className="osp-carrier-badge">MSC MEDITERRANEAN SHIPPING COMPANY</span>
              <span className="osp-spec-tag">DCSA OPERATIONAL VESSEL SCHEDULE V1.0 / V3.0</span>
              <span className="osp-live-indicator">
                <span className="osp-pulse" /> Live Adapter Connected
              </span>
            </div>
            <h1 className="osp-title">MSC Operational Vessel Schedule</h1>
            <p className="osp-subtitle">
              Search vessel schedules and explore operational port calls, voyage information, and schedule updates from MSC.
            </p>
          </div>

          {/* Navigation Switcher between Commercial, Operational & JIT */}
          <div className="osp-header-switcher">
            <Link to="/dashboard/schedules" className="switcher-btn">
              <Compass size={15} />
              <span>Commercial Schedules</span>
            </Link>
            <div className="switcher-btn active">
              <Anchor size={15} />
              <span>Operational Schedules</span>
            </div>
            <Link to="/dashboard/jit-events" className="switcher-btn" data-testid="link-to-jit-events">
              <Clock size={15} />
              <span>JIT Port Calls</span>
            </Link>
            <Link to="/dashboard/rate-management?workspace=contract_rates" className="switcher-btn" data-testid="link-to-contract-rates">
              <Receipt size={15} />
              <span>Contract Rates</span>
            </Link>
            <Link to="/dashboard/referential" className="switcher-btn" data-testid="link-to-referential">
              <BookOpen size={15} />
              <span>Referential</span>
            </Link>
          </div>
        </div>
      )}

      {/* ── 2. Search Card ── */}
      <div className="osp-search-card" data-testid="operational-search-card">
        <div className="search-card-header">
          <div className="sch-title-area">
            <Search size={18} className="sch-icon" />
            <h2 className="sch-title">Operational Search Parameters</h2>
          </div>
          <span className="sch-note">
            * At least one of Vessel Name or 7-digit IMO Number is required
          </span>
        </div>

        <form onSubmit={handleSubmit} className="osp-search-form" noValidate>
          {/* Identifying error banner */}
          {formErrors.identifying && (
            <div className="form-alert-inline" data-testid="identifying-error">
              <AlertCircle size={16} />
              <span>{formErrors.identifying}</span>
            </div>
          )}

          {formErrors.dateOrder && (
            <div className="form-alert-inline" data-testid="date-order-error">
              <AlertCircle size={16} />
              <span>{formErrors.dateOrder}</span>
            </div>
          )}

          <div className="form-grid">
            {/* Vessel IMO Number */}
            <div className="form-group">
              <label htmlFor="vesselIMONumber" className="form-label">
                Vessel IMO Number
                <span className="field-hint">7 digits</span>
              </label>
              <div className="input-wrap">
                <input
                  id="vesselIMONumber"
                  data-testid="input-vesselIMONumber"
                  type="text"
                  placeholder="e.g. 9321483"
                  maxLength={7}
                  className={`form-input ${formErrors.vesselIMONumber ? 'error' : ''}`}
                  value={formData.vesselIMONumber}
                  onChange={(e) => handleInputChange('vesselIMONumber', e.target.value)}
                />
                <Ship size={16} className="input-icon" />
              </div>
              {formErrors.vesselIMONumber && (
                <span className="field-error-msg" data-testid="error-vesselIMONumber">
                  {formErrors.vesselIMONumber}
                </span>
              )}
            </div>

            {/* Vessel Name */}
            <div className="form-group">
              <label htmlFor="vesselName" className="form-label">
                Vessel Name
                <span className="field-hint">Max 35 chars</span>
              </label>
              <div className="input-wrap">
                <input
                  id="vesselName"
                  data-testid="input-vesselName"
                  type="text"
                  placeholder="e.g. MSC GULSUN or King of the Seas"
                  maxLength={35}
                  className={`form-input ${formErrors.vesselName ? 'error' : ''}`}
                  value={formData.vesselName}
                  onChange={(e) => handleInputChange('vesselName', e.target.value)}
                />
                <Anchor size={16} className="input-icon" />
              </div>
              {formErrors.vesselName && (
                <span className="field-error-msg" data-testid="error-vesselName">
                  {formErrors.vesselName}
                </span>
              )}
            </div>

            {/* Carrier Service Code */}
            <div className="form-group">
              <label htmlFor="carrierServiceCode" className="form-label">
                Carrier Service Code
                <span className="field-hint">Optional (e.g. FE1)</span>
              </label>
              <div className="input-wrap">
                <input
                  id="carrierServiceCode"
                  data-testid="input-carrierServiceCode"
                  type="text"
                  placeholder="e.g. FE1"
                  maxLength={11}
                  className={`form-input ${formErrors.carrierServiceCode ? 'error' : ''}`}
                  value={formData.carrierServiceCode}
                  onChange={(e) => handleInputChange('carrierServiceCode', e.target.value)}
                />
                <Layers size={16} className="input-icon" />
              </div>
              {formErrors.carrierServiceCode && (
                <span className="field-error-msg">
                  {formErrors.carrierServiceCode}
                </span>
              )}
            </div>

            {/* Universal Service Reference */}
            <div className="form-group">
              <label htmlFor="universalServiceReference" className="form-label">
                Universal Service Ref
                <span className="field-hint">e.g. SR12345A</span>
              </label>
              <div className="input-wrap">
                <input
                  id="universalServiceReference"
                  data-testid="input-universalServiceReference"
                  type="text"
                  placeholder="e.g. SR12345A"
                  maxLength={8}
                  className={`form-input ${formErrors.universalServiceReference ? 'error' : ''}`}
                  value={formData.universalServiceReference}
                  onChange={(e) => handleInputChange('universalServiceReference', e.target.value)}
                />
                <Radio size={16} className="input-icon" />
              </div>
              {formErrors.universalServiceReference && (
                <span className="field-error-msg" data-testid="error-universalServiceReference">
                  {formErrors.universalServiceReference}
                </span>
              )}
            </div>

            {/* Start Date */}
            <div className="form-group">
              <label htmlFor="startDate" className="form-label">
                Start Date
                <span className="field-hint">YYYY-MM-DD</span>
              </label>
              <div className="input-wrap">
                <input
                  id="startDate"
                  data-testid="input-startDate"
                  type="date"
                  className={`form-input ${formErrors.startDate ? 'error' : ''}`}
                  value={formData.startDate}
                  onChange={(e) => handleInputChange('startDate', e.target.value)}
                />
                <Calendar size={16} className="input-icon" />
              </div>
              {formErrors.startDate && (
                <span className="field-error-msg">
                  {formErrors.startDate}
                </span>
              )}
            </div>

            {/* End Date */}
            <div className="form-group">
              <label htmlFor="endDate" className="form-label">
                End Date
                <span className="field-hint">YYYY-MM-DD</span>
              </label>
              <div className="input-wrap">
                <input
                  id="endDate"
                  data-testid="input-endDate"
                  type="date"
                  className={`form-input ${formErrors.endDate ? 'error' : ''}`}
                  value={formData.endDate}
                  onChange={(e) => handleInputChange('endDate', e.target.value)}
                />
                <Calendar size={16} className="input-icon" />
              </div>
              {formErrors.endDate && (
                <span className="field-error-msg">
                  {formErrors.endDate}
                </span>
              )}
            </div>

            {/* Limit */}
            <div className="form-group">
              <label htmlFor="limit" className="form-label">
                Page Limit
                <span className="field-hint">Default 100</span>
              </label>
              <div className="input-wrap">
                <input
                  id="limit"
                  data-testid="input-limit"
                  type="number"
                  min="0"
                  max="100"
                  className={`form-input ${formErrors.limit ? 'error' : ''}`}
                  value={formData.limit}
                  onChange={(e) => handleInputChange('limit', e.target.value)}
                />
              </div>
              {formErrors.limit && (
                <span className="field-error-msg">
                  {formErrors.limit}
                </span>
              )}
            </div>
          </div>

          {/* Quick-Pick Suggestions */}
          <div className="quick-pick-row">
            <span className="qp-label">Quick Suggestions:</span>
            <button
              type="button"
              className="qp-chip"
              onClick={() => fillQuickSearch('9321483', '')}
            >
              IMO 9321483
            </button>
            <button
              type="button"
              className="qp-chip"
              onClick={() => fillQuickSearch('', 'Great Lion')}
            >
              Vessel: Great Lion
            </button>
            <button
              type="button"
              className="qp-chip"
              onClick={() => fillQuickSearch('9811000', 'MSC GULSUN')}
            >
              MSC GULSUN (9811000)
            </button>
          </div>

          {/* Form Actions */}
          <div className="form-actions-bar">
            <button
              type="button"
              className="btn-reset"
              onClick={handleReset}
              disabled={isLoading || isPaginating}
            >
              <RotateCcw size={15} />
              <span>Reset</span>
            </button>

            <button
              type="submit"
              className="btn-submit"
              data-testid="btn-search-operational"
              disabled={isLoading || isPaginating}
            >
              {isLoading ? (
                <>
                  <span className="spinner-inline" />
                  <span>Querying MSC Gateway...</span>
                </>
              ) : (
                <>
                  <Search size={16} />
                  <span>Search Operational Schedules</span>
                </>
              )}
            </button>
          </div>
        </form>
      </div>

      {/* ── 3. Search Error Banner ── */}
      {searchError && (
        <div className="osp-error-banner" data-testid="search-error-banner">
          <AlertTriangle size={20} className="error-icon" />
          <div className="error-content">
            <h4 className="error-title">Operational Schedule Search Error</h4>
            <p className="error-msg">{searchError}</p>
          </div>
        </div>
      )}

      {/* ── 4. Active Search Context Bar ── */}
      {activeCriteria && hasSearched && !isLoading && (
        <div className="active-context-bar" data-testid="active-context-bar">
          <span className="context-label">Search Context:</span>
          {activeCriteria.vesselIMONumber && (
            <span className="context-chip">
              IMO: <strong>{activeCriteria.vesselIMONumber}</strong>
            </span>
          )}
          {activeCriteria.vesselName && (
            <span className="context-chip">
              Vessel: <strong>{activeCriteria.vesselName}</strong>
            </span>
          )}
          {activeCriteria.carrierServiceCode && (
            <span className="context-chip">
              Service: <strong>{activeCriteria.carrierServiceCode}</strong>
            </span>
          )}
          {activeCriteria.startDate && (
            <span className="context-chip">
              From: <strong>{activeCriteria.startDate}</strong>
            </span>
          )}
          {activeCriteria.endDate && (
            <span className="context-chip">
              To: <strong>{activeCriteria.endDate}</strong>
            </span>
          )}
          <span className="context-meta">
            Carrier: <strong>MSCU</strong> • Standard DCSA OVS Hierarchy
          </span>
        </div>
      )}

      {/* ── 5. Empty Results State ── */}
      {!isLoading && hasSearched && schedules.length === 0 && !searchError && (
        <div className="osp-empty-state" data-testid="operational-empty-state">
          <Anchor size={42} className="empty-icon" />
          <h3 className="empty-title">No Operational Vessel Schedules Found</h3>
          <p className="empty-desc">
            MSC returned zero service schedules for the requested vessel criteria.
            Please verify the 7-digit IMO number, vessel name spelling, or date range.
          </p>
        </div>
      )}

      {/* ── 6. Results Hierarchy (Service -> Vessel -> Transport Calls -> Timestamps) ── */}
      {!isLoading && schedules.length > 0 && (
        <div className="osp-results-section" data-testid="operational-results-section">
          <div className="results-summary-header">
            <span className="summary-count">
              Found <strong>{schedules.length}</strong> Service Schedule{schedules.length > 1 ? 's' : ''}
            </span>
            <span className="summary-carrier">MSCU Operational Rotation Intelligence</span>
          </div>

          <div className="services-list">
            {schedules.map((service, sIdx) => {
              const isServiceExpanded = expandedServices[sIdx] !== false;
              const vessels = service.vesselSchedules || [];

              return (
                <div
                  key={sIdx}
                  className="service-card"
                  data-testid={`service-schedule-${sIdx}`}
                >
                  {/* Service Header (Parent Level 1) */}
                  <div
                    className="service-card-header"
                    onClick={() => toggleService(sIdx)}
                    role="button"
                    tabIndex={0}
                    aria-expanded={isServiceExpanded}
                  >
                    <div className="sch-left">
                      <div className="sch-badge-group">
                        <span className="badge-svc-code">
                          {service.carrierServiceCode || 'SERVICE'}
                        </span>
                        {service.universalServiceReference && (
                          <span className="badge-usr" title="Universal Service Reference">
                            USR: {service.universalServiceReference}
                          </span>
                        )}
                        <span className="badge-vessel-count">
                          {vessels.length} Vessel{vessels.length !== 1 ? 's' : ''}
                        </span>
                      </div>
                      <h3 className="service-name">
                        {service.carrierServiceName || 'Carrier Service Loop'}
                      </h3>
                    </div>

                    <div className="sch-right">
                      {isServiceExpanded ? <ChevronDown size={20} /> : <ChevronRight size={20} />}
                    </div>
                  </div>

                  {/* Vessels Container (Level 2) */}
                  {isServiceExpanded && (
                    <div className="vessels-container">
                      {vessels.map((vessel, vIdx) => {
                        const vKey = `${sIdx}-${vIdx}`;
                        const isVesselExpanded = expandedVessels[vKey] !== false;
                        const calls = vessel.transportCalls || [];

                        return (
                          <div
                            key={vIdx}
                            className="vessel-card"
                            data-testid={`vessel-schedule-${vIdx}`}
                          >
                            {/* Vessel Header */}
                            <div
                              className="vessel-card-header"
                              onClick={() => toggleVessel(vKey)}
                              role="button"
                              tabIndex={0}
                              aria-expanded={isVesselExpanded}
                            >
                              <div className="vch-left">
                                <Ship size={18} className="vessel-icon" />
                                <div className="vessel-title-area">
                                  <h4 className="vessel-name">
                                    {vessel.vesselName || 'Unnamed Vessel'}
                                  </h4>
                                  <div className="vessel-meta-pills">
                                    {vessel.vesselIMONumber && (
                                      <span className="meta-pill">
                                        IMO: <strong>{vessel.vesselIMONumber}</strong>
                                      </span>
                                    )}
                                    {vessel.mmsiNumber && (
                                      <span className="meta-pill">
                                        MMSI: <strong>{vessel.mmsiNumber}</strong>
                                      </span>
                                    )}
                                    {vessel.vesselCallSign && (
                                      <span className="meta-pill">
                                        Call Sign: <strong>{vessel.vesselCallSign}</strong>
                                      </span>
                                    )}
                                    {vessel.vesselOperatorSMDGLinerCode && (
                                      <span className="meta-pill liner-pill">
                                        Liner: {vessel.vesselOperatorSMDGLinerCode}
                                      </span>
                                    )}
                                    {vessel.isDummyVessel && (
                                      <span className="badge-dummy-vessel">
                                        Dummy / Feeder Vessel
                                      </span>
                                    )}
                                  </div>
                                </div>
                              </div>

                              <div className="vch-right">
                                <span className="calls-count">
                                  {calls.length} Port Call{calls.length !== 1 ? 's' : ''}
                                </span>
                                {isVesselExpanded ? <ChevronDown size={18} /> : <ChevronRight size={18} />}
                              </div>
                            </div>

                            {/* Transport Calls Rotation (Level 3 & 4) */}
                            {isVesselExpanded && (
                              <div className="calls-container">
                                {calls.length === 0 ? (
                                  <div className="no-calls-msg">
                                    No port calls scheduled for this vessel rotation.
                                  </div>
                                ) : (
                                  <div className="calls-timeline">
                                    {calls.map((call, cIdx) => {
                                      const loc = call.location || {};
                                      const isOmitted = (call.statusCodes || []).includes('OMIT');
                                      const timestamps = call.timestamps || [];

                                      return (
                                        <div
                                          key={cIdx}
                                          className={`call-item ${isOmitted ? 'omitted-call' : ''}`}
                                          data-testid={`transport-call-${cIdx}`}
                                        >
                                          {/* Step indicator */}
                                          <div className="step-col">
                                            <div className={`step-dot ${isOmitted ? 'omitted' : ''}`}>
                                              {cIdx + 1}
                                            </div>
                                            {cIdx < calls.length - 1 && <div className="step-line" />}
                                          </div>

                                          {/* Call Details Card */}
                                          <div className="call-details-card">
                                            <div className="call-top-row">
                                              <div className="port-info">
                                                <MapPin size={16} className="port-pin" />
                                                <span className="port-locode">
                                                  {loc.UNLocationCode || 'UN/LOCODE'}
                                                </span>
                                                <span className="port-name">
                                                  {loc.locationName || 'Port Name'}
                                                </span>
                                                {loc.locationType && (
                                                  <span className="loc-type-badge">
                                                    {loc.locationType}
                                                  </span>
                                                )}
                                                {loc.facilitySMDGLocationCode && (
                                                  <span className="terminal-badge" title="Facility SMDG Code">
                                                    Terminal: {loc.facilitySMDGLocationCode}
                                                  </span>
                                                )}
                                              </div>

                                              {/* Status Codes */}
                                              <div className="status-codes-wrap">
                                                {isOmitted && (
                                                  <span className="badge-status-omitted" data-testid="status-omitted">
                                                    OMITTED PORT CALL
                                                  </span>
                                                )}
                                                {(call.statusCodes || [])
                                                  .filter((sc) => sc !== 'OMIT')
                                                  .map((sc, scIdx) => (
                                                    <span key={scIdx} className="badge-status-generic">
                                                      {sc}
                                                    </span>
                                                  ))}
                                              </div>
                                            </div>

                                            {/* Voyage References */}
                                            <div className="call-voyage-row">
                                              {(call.carrierImportVoyageNumber || call.universalImportVoyageReference) && (
                                                <span className="voyage-pill">
                                                  Import Voyage: <strong>{call.carrierImportVoyageNumber || call.universalImportVoyageReference}</strong>
                                                </span>
                                              )}
                                              {(call.carrierExportVoyageNumber || call.universalExportVoyageReference) && (
                                                <span className="voyage-pill">
                                                  Export Voyage: <strong>{call.carrierExportVoyageNumber || call.universalExportVoyageReference}</strong>
                                                </span>
                                              )}
                                              {call.portVisitReference && (
                                                <span className="pvr-pill">
                                                  Visit Ref: {call.portVisitReference}
                                                </span>
                                              )}
                                            </div>

                                            {/* Timestamps (Level 4) */}
                                            {timestamps.length > 0 && (
                                              <div className="timestamps-list">
                                                {timestamps.map((ts, tsIdx) => {
                                                  const isArrival = ts.eventTypeCode === 'ARRI';
                                                  const isActual = ts.eventClassifierCode === 'ACT';
                                                  const isEstimated = ts.eventClassifierCode === 'EST';
                                                  const isPlanned = ts.eventClassifierCode === 'PLN';

                                                  const tzFormatted = mscOperationalVesselSchedulesService.formatTimestampWithTimezone(
                                                    ts.eventDateTime
                                                  );

                                                  return (
                                                    <div
                                                      key={tsIdx}
                                                      className="timestamp-item"
                                                      data-testid={`timestamp-item-${tsIdx}`}
                                                    >
                                                      <div className="ts-main">
                                                        <span
                                                          className={`badge-event-type ${isArrival ? 'arrival' : 'departure'}`}
                                                        >
                                                          {isArrival ? 'ARRIVAL' : 'DEPARTURE'} ({ts.eventTypeCode || 'EVENT'})
                                                        </span>

                                                        <span
                                                          className={`badge-classifier ${
                                                            isActual
                                                              ? 'actual'
                                                              : isEstimated
                                                              ? 'estimated'
                                                              : 'planned'
                                                          }`}
                                                        >
                                                          {isActual ? 'CONFIRMED ACTUAL' : isEstimated ? 'ESTIMATED' : 'PLANNED'} ({ts.eventClassifierCode || 'CLS'})
                                                        </span>

                                                        <span className="ts-datetime" title={`Original Carrier Time: ${ts.eventDateTime}`}>
                                                          <Clock size={13} className="clock-icon" />
                                                          <span className="dt-str">{tzFormatted.formatted}</span>
                                                          <span className="tz-label">{tzFormatted.timezone}</span>
                                                        </span>
                                                      </div>

                                                      {/* Delay Reason Codes & Remarks */}
                                                      {(ts.delayReasonCodes?.length > 0 || ts.changeRemark) && (
                                                        <div className="ts-delay-area">
                                                          {ts.delayReasonCodes?.length > 0 && (
                                                            <div className="delay-codes-row">
                                                              {ts.delayReasonCodes.map((code, dIdx) => (
                                                                <span key={dIdx} className="badge-delay-code" data-testid="delay-reason-badge">
                                                                  <AlertTriangle size={12} />
                                                                  Delay Reason: {code}
                                                                </span>
                                                              ))}
                                                            </div>
                                                          )}

                                                          {ts.changeRemark && (
                                                            <div className="change-remark-row" data-testid="change-remark-text">
                                                              <Info size={13} />
                                                              <span>{ts.changeRemark}</span>
                                                            </div>
                                                          )}
                                                        </div>
                                                      )}
                                                    </div>
                                                  );
                                                })}
                                              </div>
                                            )}
                                          </div>
                                        </div>
                                      );
                                    })}
                                  </div>
                                )}
                              </div>
                            )}
                          </div>
                        );
                      })}
                    </div>
                  )}
                </div>
              );
            })}
          </div>

          {/* ── 7. Cursor Pagination Flow ── */}
          <div className="osp-pagination-wrap" data-testid="operational-pagination-wrap">
            <CursorPagination
              pageIndex={currentPageIndex}
              hasMore={hasMore}
              nextCursor={nextCursor}
              canPrev={currentPageIndex > 1}
              onNextPage={handleNextPage}
              onPrevPage={handlePrevPage}
              isLoading={isPaginating}
              totalItems={schedules.length}
              itemLabel="service schedules"
            />
          </div>
        </div>
      )}
    </div>
  );
}
