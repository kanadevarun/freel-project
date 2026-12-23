import React, { useState } from 'react';
import {
  Search,
  RotateCcw,
  Clock,
  Ship,
  MapPin,
  Layers,
  Calendar,
  AlertCircle,
  AlertTriangle,
  ChevronRight,
  Eye,
  Hash,
  ChevronLeft
} from 'lucide-react';
import toast from 'react-hot-toast';
import {
  mscJitService,
  formatTimestampWithTimezone,
  OPERATIONS_EVENT_TYPES,
  EVENT_CLASSIFIERS
} from '../../../services/mscJitService';

const IMO_REGEX = /^\d{7}$/;
const UNLOC_REGEX = /^[A-Z]{2}[A-Z2-9]{3}$/;

export default function JitEventsExplorer({ onSelectEvent }) {
  // Form search filters
  const [filters, setFilters] = useState({
    transportCallId: '',
    vesselImoNumber: '',
    carrierExportVoyageNumber: '',
    unLocationCode: '',
    carrierServiceCode: '',
    operationsEventTypeCode: '',
    eventCreatedDateTime: '',
    eventClassifierCode: '',
    limit: '50',
  });

  const [formErrors, setFormErrors] = useState({});
  const [isLoading, setIsLoading] = useState(false);
  const [isPaginating, setIsPaginating] = useState(false);
  const [searchError, setSearchError] = useState(null);
  const [hasSearched, setHasSearched] = useState(false);
  const [eventsResult, setEventsResult] = useState(null);

  // Active search parameters snapshot (for pagination)
  const [activeParams, setActiveParams] = useState(null);

  // Pagination state (numeric cursor tokens: 0, 1, 2...)
  const [cursorHistory, setCursorHistory] = useState(['']);
  const [currentPageIndex, setCurrentPageIndex] = useState(1);

  // Validation
  const validateFilters = () => {
    const errors = {};
    const imo = filters.vesselImoNumber.trim();
    const unloc = filters.unLocationCode.trim().toUpperCase();

    if (imo && !IMO_REGEX.test(imo)) {
      errors.vesselImoNumber = 'Vessel IMO must be exactly 7 digits (e.g. 9839272).';
    }

    if (unloc && !UNLOC_REGEX.test(unloc)) {
      errors.unLocationCode = 'UN/LOCODE must be a 5-character port code (e.g. BEANR).';
    }

    if (filters.transportCallId.trim() && filters.transportCallId.trim().length > 64) {
      errors.transportCallId = 'Transport Call ID cannot exceed 64 characters.';
    }

    setFormErrors(errors);
    return Object.keys(errors).length === 0;
  };

  const executeSearch = async (cursorToken = '') => {
    const isPaging = Boolean(cursorToken);
    if (isPaging) {
      setIsPaginating(true);
    } else {
      setIsLoading(true);
    }
    setSearchError(null);

    try {
      let queryPayload = {};
      if (cursorToken) {
        // STRICT RULE: cursor is the ONLY parameter sent
        queryPayload = { cursor: cursorToken };
      } else {
        queryPayload = {
          ...filters,
          unLocationCode: filters.unLocationCode.trim().toUpperCase(),
        };
      }

      const res = await mscJitService.getEvents(queryPayload);
      setEventsResult(res);
      setHasSearched(true);
    } catch (err) {
      console.error('JIT search failed:', err);
      setSearchError(err?.message || 'Carrier server rejected the query. Please verify filter parameters.');
      if (!isPaging) {
        setEventsResult(null);
      }
    } finally {
      setIsLoading(false);
      setIsPaginating(false);
    }
  };

  const handleSearchSubmit = (e) => {
    if (e) e.preventDefault();
    if (!validateFilters()) {
      toast.error('Please resolve validation errors before searching.');
      return;
    }

    setActiveParams({ ...filters });
    setCursorHistory(['']);
    setCurrentPageIndex(1);
    executeSearch('');
  };

  const handleClearFilters = () => {
    setFilters({
      transportCallId: '',
      vesselImoNumber: '',
      carrierExportVoyageNumber: '',
      unLocationCode: '',
      carrierServiceCode: '',
      operationsEventTypeCode: '',
      eventCreatedDateTime: '',
      eventClassifierCode: '',
      limit: '50',
    });
    setFormErrors({});
    setSearchError(null);
    setEventsResult(null);
    setHasSearched(false);
    setActiveParams(null);
    setCursorHistory(['']);
    setCurrentPageIndex(1);
  };

  const handleNextPage = () => {
    if (!eventsResult?.header?.nextPage && eventsResult?.header?.nextPage !== 0) return;
    const nextToken = String(eventsResult.header.nextPage);
    const nextIdx = currentPageIndex + 1;
    setCurrentPageIndex(nextIdx);
    setCursorHistory((prev) => [...prev, nextToken]);
    executeSearch(nextToken);
  };

  const handlePrevPage = () => {
    if (currentPageIndex <= 1) return;
    const prevIdx = currentPageIndex - 1;
    const prevToken = cursorHistory[prevIdx - 1] || '';
    setCurrentPageIndex(prevIdx);
    setCursorHistory((prev) => prev.slice(0, prevIdx));
    executeSearch(prevToken);
  };

  const events = eventsResult?.berthEvents || [];
  const header = eventsResult?.header || {};
  const hasNext = header.nextPage !== null && header.nextPage !== undefined;
  const hasPrev = currentPageIndex > 1;

  return (
    <div className="jit-events-explorer" data-testid="jit-events-explorer">
      {/* ── Search and Filter Panel ── */}
      <div className="jit-card" data-testid="jit-search-card">
        <div className="jit-card-header">
          <div>
            <h2 className="jit-card-title">
              <Search size={18} /> JIT Events Search Filters
            </h2>
            <p className="jit-card-subtitle">
              Filter port call operational milestone events by vessel, port, export voyage, or event classification.
            </p>
          </div>
          <span className="sph-spec-tag">DCSA JIT V1.0</span>
        </div>

        <form onSubmit={handleSearchSubmit} noValidate>
          <div className="jit-form-grid">
            {/* Vessel IMO */}
            <div className="jit-form-group">
              <label htmlFor="vesselImoNumber" className="jit-label">
                Vessel IMO Number
                <span className="jit-label-hint">7 digits</span>
              </label>
              <input
                id="vesselImoNumber"
                data-testid="input-vesselImoNumber"
                type="text"
                placeholder="e.g. 9839272"
                maxLength={7}
                className={`jit-input ${formErrors.vesselImoNumber ? 'error' : ''}`}
                value={filters.vesselImoNumber}
                onChange={(e) => setFilters({ ...filters, vesselImoNumber: e.target.value })}
              />
              {formErrors.vesselImoNumber && (
                <span className="jit-field-error" data-testid="error-vesselImoNumber">{formErrors.vesselImoNumber}</span>
              )}
            </div>

            {/* UN Location Code */}
            <div className="jit-form-group">
              <label htmlFor="unLocationCode" className="jit-label">
                Port (UN/LOCODE)
                <span className="jit-label-hint">5 uppercase chars</span>
              </label>
              <input
                id="unLocationCode"
                data-testid="input-unLocationCode"
                type="text"
                placeholder="e.g. BEANR, NLRTM"
                maxLength={5}
                className={`jit-input ${formErrors.unLocationCode ? 'error' : ''}`}
                value={filters.unLocationCode}
                onChange={(e) => setFilters({ ...filters, unLocationCode: e.target.value.toUpperCase() })}
              />
              {formErrors.unLocationCode && (
                <span className="jit-field-error" data-testid="error-unLocationCode">{formErrors.unLocationCode}</span>
              )}
            </div>

            {/* Export Voyage */}
            <div className="jit-form-group">
              <label htmlFor="carrierExportVoyageNumber" className="jit-label">
                Export Voyage
                <span className="jit-label-hint">e.g. 2411W</span>
              </label>
              <input
                id="carrierExportVoyageNumber"
                data-testid="input-carrierExportVoyageNumber"
                type="text"
                placeholder="e.g. 2411W"
                maxLength={35}
                className="jit-input"
                value={filters.carrierExportVoyageNumber}
                onChange={(e) => setFilters({ ...filters, carrierExportVoyageNumber: e.target.value })}
              />
            </div>

            {/* Carrier Service Code */}
            <div className="jit-form-group">
              <label htmlFor="carrierServiceCode" className="jit-label">
                Liner Service Loop
                <span className="jit-label-hint">e.g. LION, TA1</span>
              </label>
              <input
                id="carrierServiceCode"
                data-testid="input-carrierServiceCode"
                type="text"
                placeholder="e.g. LION"
                maxLength={11}
                className="jit-input"
                value={filters.carrierServiceCode}
                onChange={(e) => setFilters({ ...filters, carrierServiceCode: e.target.value })}
              />
            </div>

            {/* Operations Event Type */}
            <div className="jit-form-group">
              <label htmlFor="operationsEventTypeCode" className="jit-label">
                Operations Milestone
              </label>
              <select
                id="operationsEventTypeCode"
                data-testid="select-operationsEventTypeCode"
                className="jit-select"
                value={filters.operationsEventTypeCode}
                onChange={(e) => setFilters({ ...filters, operationsEventTypeCode: e.target.value })}
              >
                <option value="">All Operations Milestones</option>
                <option value="ARRI">ARRI — Vessel Arrival</option>
                <option value="DEPA">DEPA — Vessel Departure</option>
                <option value="STRT">STRT — Start Operations</option>
                <option value="CMPL">CMPL — Complete Operations</option>
              </select>
            </div>

            {/* Event Classifier */}
            <div className="jit-form-group">
              <label htmlFor="eventClassifierCode" className="jit-label">
                Classifier
              </label>
              <select
                id="eventClassifierCode"
                data-testid="select-eventClassifierCode"
                className="jit-select"
                value={filters.eventClassifierCode}
                onChange={(e) => setFilters({ ...filters, eventClassifierCode: e.target.value })}
              >
                <option value="">All Classifiers (ACT, EST, PLN, REQ)</option>
                <option value="ACT">ACT — Actual (Completed Event)</option>
                <option value="EST">EST — Estimated (Predictive)</option>
                <option value="PLN">PLN — Planned (Service Schedule)</option>
                <option value="REQ">REQ — Requested (Terminal Target)</option>
              </select>
            </div>

            {/* Transport Call ID */}
            <div className="jit-form-group">
              <label htmlFor="transportCallId" className="jit-label">
                Transport Call ID
                <span className="jit-label-hint">UUID</span>
              </label>
              <input
                id="transportCallId"
                data-testid="input-transportCallId"
                type="text"
                placeholder="e.g. 550e8400-e29b-41d4..."
                className="jit-input"
                value={filters.transportCallId}
                onChange={(e) => setFilters({ ...filters, transportCallId: e.target.value })}
              />
            </div>

            {/* Page Size Limit */}
            <div className="jit-form-group">
              <label htmlFor="limit" className="jit-label">
                Page Limit
              </label>
              <select
                id="limit"
                data-testid="select-limit"
                className="jit-select"
                value={filters.limit}
                onChange={(e) => setFilters({ ...filters, limit: e.target.value })}
              >
                <option value="25">25 events / page</option>
                <option value="50">50 events / page</option>
                <option value="100">100 events / page</option>
              </select>
            </div>
          </div>

          <div className="jit-form-actions">
            <button
              type="button"
              className="btn-jit-secondary"
              onClick={handleClearFilters}
              disabled={isLoading || isPaginating}
              data-testid="btn-clear-filters"
            >
              <RotateCcw size={15} />
              <span>Clear Filters</span>
            </button>

            <button
              type="submit"
              className="btn-jit-primary"
              disabled={isLoading || isPaginating}
              data-testid="btn-search-events"
            >
              <Search size={15} />
              <span>{isLoading ? 'Searching MSC Gateway...' : 'Search JIT Events'}</span>
            </button>
          </div>
        </form>
      </div>

      {/* ── Error Banner ── */}
      {searchError && (
        <div className="jit-alert error" data-testid="jit-search-error">
          <AlertCircle size={18} style={{ flexShrink: 0 }} />
          <div>
            <div className="jit-alert-title">JIT Gateway Error</div>
            <div>{searchError}</div>
          </div>
        </div>
      )}

      {/* ── Events Results Table ── */}
      {isLoading ? (
        <div className="jit-empty-state">
          <Clock size={32} className="jit-empty-icon" style={{ animation: 'spin 1.5s linear infinite' }} />
          <h3 className="jit-empty-title">Retrieving JIT Milestone Events</h3>
          <p className="jit-empty-desc">Connecting to MSC carrier integration and decrypting operational telemetry...</p>
        </div>
      ) : hasSearched && events.length === 0 ? (
        <div className="jit-empty-state" data-testid="jit-empty-state">
          <Clock size={32} className="jit-empty-icon" />
          <h3 className="jit-empty-title">No Matching JIT Events Found</h3>
          <p className="jit-empty-desc">
            No port call milestones match your query filters. Try adjusting the UN/LOCODE, IMO number, or event classifier.
          </p>
        </div>
      ) : events.length > 0 ? (
        <div className="jit-card" style={{ padding: 0 }} data-testid="jit-results-card">
          <div style={{ padding: '16px 20px', borderBottom: '1px solid #E2E8F0', display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
            <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
              <span className="jph-tag">EVENTS FOUND</span>
              <span style={{ fontSize: 13, fontWeight: 700, color: '#0F172A' }}>
                Showing {events.length} milestone events (Total: {header.eventsCount || events.length})
              </span>
            </div>
            {header.currentPage !== null && (
              <span style={{ fontSize: 12, color: '#64748B' }}>
                Page {currentPageIndex}
              </span>
            )}
          </div>

          <div className="jit-table-container">
            <table className="jit-table" data-testid="jit-events-table">
              <thead>
                <tr>
                  <th>Event Classification</th>
                  <th>Milestone Type</th>
                  <th>Event Date & Time</th>
                  <th>Vessel (IMO)</th>
                  <th>Port (UN/LOCODE)</th>
                  <th>Voyage / Service</th>
                  <th>Publisher Role</th>
                  <th style={{ textAlign: 'right' }}>Actions</th>
                </tr>
              </thead>
              <tbody>
                {events.map((evt) => {
                  const tc = evt.transportCall || {};
                  const vessel = tc.vessel || {};
                  const loc = evt.eventLocation || {};
                  const timeInfo = formatTimestampWithTimezone(evt.eventDateTime);
                  const opInfo = OPERATIONS_EVENT_TYPES[evt.operationsEventTypeCode] || { label: evt.operationsEventTypeCode || '—' };
                  const clsInfo = EVENT_CLASSIFIERS[evt.eventClassifierCode] || { label: evt.eventClassifierCode || '—', badgeClass: 'jit-badge-pln' };

                  return (
                    <tr
                      key={evt.eventId || `${evt.eventDateTime}-${Math.random()}`}
                      className="clickable-row"
                      onClick={() => onSelectEvent(evt)}
                      data-testid={`event-row-${evt.eventId || 'item'}`}
                    >
                      <td>
                        <span className={`jit-badge ${clsInfo.badgeClass}`}>
                          {evt.eventClassifierCode || '—'}
                        </span>
                      </td>

                      <td>
                        <span className={`op-type-badge op-type-${(evt.operationsEventTypeCode || '').toLowerCase()}`}>
                          {opInfo.label}
                        </span>
                        <div style={{ fontSize: 11, color: '#64748B', marginTop: 2 }}>
                          {evt.facilityTypeCode || loc.facilityTypeCode || 'Berth'}
                        </div>
                      </td>

                      <td>
                        <div style={{ fontWeight: 650, color: '#0F172A' }}>
                          {timeInfo.formatted}
                        </div>
                        {timeInfo.timezone && (
                          <span className="tz-pill">{timeInfo.timezone}</span>
                        )}
                      </td>

                      <td>
                        <div style={{ fontWeight: 700, color: '#1E293B' }}>
                          {vessel.vesselName || '—'}
                        </div>
                        <div className="mono" style={{ fontSize: 11, color: '#64748B' }}>
                          IMO {vessel.vesselIMONumber || '—'}
                        </div>
                      </td>

                      <td>
                        <div style={{ fontWeight: 700, color: '#1E3A8A' }}>
                          {loc.UNLocationCode || '—'}
                        </div>
                        <div style={{ fontSize: 11, color: '#64748B' }}>
                          {loc.locationName || 'Port Facility'}
                        </div>
                      </td>

                      <td>
                        <div style={{ fontWeight: 600 }}>
                          Voyage: {tc.carrierExportVoyageNumber || '—'}
                        </div>
                        <div style={{ fontSize: 11, color: '#64748B' }}>
                          Service: {tc.carrierServiceCode || '—'}
                        </div>
                      </td>

                      <td>
                        <span style={{ fontSize: 12, color: '#475569' }}>
                          {evt.publisherRole || 'CARRIER'}
                        </span>
                      </td>

                      <td style={{ textAlign: 'right' }}>
                        <button
                          type="button"
                          className="btn-jit-secondary"
                          style={{ padding: '4px 10px', fontSize: 12 }}
                          onClick={(e) => {
                            e.stopPropagation();
                            onSelectEvent(evt);
                          }}
                          data-testid={`btn-view-details-${evt.eventId || 'item'}`}
                        >
                          <Eye size={13} />
                          <span>Details</span>
                        </button>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>

          {/* ── Pagination Bar ── */}
          <div style={{ padding: '12px 20px', borderTop: '1px solid #E2E8F0', display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
            <div style={{ display: 'flex', alignItems: 'center', gap: 8, fontSize: 13, color: '#64748B' }}>
              <span className="tab-badge">Page {currentPageIndex}</span>
              {header.eventsCount !== undefined && (
                <span>Total Milestones: {header.eventsCount}</span>
              )}
            </div>

            <div style={{ display: 'flex', gap: 8 }}>
              <button
                type="button"
                className="btn-jit-secondary"
                disabled={!hasPrev || isPaginating}
                onClick={handlePrevPage}
                data-testid="btn-prev-page"
              >
                <ChevronLeft size={16} />
                <span>Previous</span>
              </button>

              <button
                type="button"
                className="btn-jit-secondary"
                disabled={!hasNext || isPaginating}
                onClick={handleNextPage}
                data-testid="btn-next-page"
              >
                <span>Next</span>
                <ChevronRight size={16} />
              </button>
            </div>
          </div>
        </div>
      ) : null}
    </div>
  );
}

