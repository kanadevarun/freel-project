import React, { useState, useEffect } from 'react';
import {
  Ship, Search, RotateCcw, AlertCircle, Calendar,
  ChevronDown, ChevronUp, MapPin, Anchor, Filter, Clock,
  Layers, CheckCircle2, AlertTriangle, Eye
} from 'lucide-react';
import mscCommercialSchedulesService from '../../../services/mscCommercialSchedulesService';
import commercialSchedulesService from '../../../services/commercialSchedulesService';
import CursorPagination from './CursorPagination';
import IndicativeScheduleDisclaimer from './IndicativeScheduleDisclaimer';
import { resolvePort, isValidUNLocationCode } from './portDirectory';

function formatDateTime(isoStr) {
  if (!isoStr) return '—';
  try {
    const d = new Date(isoStr);
    if (isNaN(d.getTime())) return isoStr;
    return d.toLocaleDateString('en-GB', {
      day: '2-digit',
      month: 'short',
      year: 'numeric',
      hour: '2-digit',
      minute: '2-digit',
      timeZone: 'UTC',
    }) + ' UTC';
  } catch {
    return isoStr;
  }
}

export default function VesselScheduleSection({ carrier = 'msc' }) {
  const isOne = String(carrier).toLowerCase() === 'one';

  // Search state
  const [filters, setFilters] = useState({
    vesselIMONumber: isOne ? '9792682' : '9811000',
    vesselName: isOne ? 'ONE APUS' : '',
    carrierServiceCode: '',
    carrierVoyageNumber: '',
    universalServiceReference: '',
    universalVoyageReference: '',
    unLocationCode: '',
    facilitySMDGLCode: '',
    vesselOperatorCarrierCode: isOne ? 'ONEY' : 'MSCU',
    startDate: '',
    endDate: '',
    limit: 10,
  });

  useEffect(() => {
    setFilters((prev) => ({
      ...prev,
      vesselIMONumber: isOne ? '9792682' : '9811000',
      vesselName: isOne ? 'ONE APUS' : '',
      vesselOperatorCarrierCode: isOne ? 'ONEY' : 'MSCU',
    }));
  }, [carrier, isOne]);

  const [validationError, setValidationError] = useState('');
  const [showAdvanced, setShowAdvanced] = useState(false);

  // Results & Pagination state
  const [schedules, setSchedules] = useState([]);
  const [isLoading, setIsLoading] = useState(false);
  const [apiError, setApiError] = useState(null);
  const [searched, setSearched] = useState(false);

  // Pagination
  const [cursorHistory, setCursorHistory] = useState(['']); // index 0 is first page
  const [currentPageIndex, setCurrentPageIndex] = useState(1);
  const [nextCursor, setNextCursor] = useState('');
  const [hasMore, setHasMore] = useState(false);

  // Expanded voyage calls state (map of schedule index -> boolean)
  const [expandedSchedules, setExpandedSchedules] = useState({});

  const handleInputChange = (field, val) => {
    setFilters((prev) => ({
      ...prev,
      [field]: val,
    }));
    if (validationError) setValidationError('');
  };

  const validate = () => {
    // Backend rule: At least one identifying filter must be supplied
    const hasIdentifier = Boolean(
      (filters.vesselIMONumber && filters.vesselIMONumber.trim()) ||
      (filters.vesselName && filters.vesselName.trim()) ||
      (filters.carrierServiceCode && filters.carrierServiceCode.trim()) ||
      (filters.universalServiceReference && filters.universalServiceReference.trim()) ||
      (filters.carrierVoyageNumber && filters.carrierVoyageNumber.trim()) ||
      (filters.universalVoyageReference && filters.universalVoyageReference.trim()) ||
      (filters.unLocationCode && filters.unLocationCode.trim())
    );

    if (!hasIdentifier) {
      setValidationError('Please provide at least one identifying filter (e.g. Vessel IMO, Name, Service Code, Voyage Number, or UN/LOCODE).');
      return false;
    }

    if (filters.vesselIMONumber && !/^\d{7}$/.test(filters.vesselIMONumber.trim())) {
      setValidationError('Vessel IMO Number must be exactly 7 digits (e.g. 9811000).');
      return false;
    }

    if (filters.unLocationCode && !isValidUNLocationCode(filters.unLocationCode.trim())) {
      setValidationError('Invalid UN/LOCODE format (must be 5 alphanumeric characters, e.g. NLRTM).');
      return false;
    }

    if (filters.startDate && filters.endDate && filters.endDate < filters.startDate) {
      setValidationError('End Date cannot be before Start Date.');
      return false;
    }

    setValidationError('');
    return true;
  };

  const fetchVesselSchedules = async (cursorToken = '') => {
    setIsLoading(true);
    setApiError(null);
    try {
      const params = {
        vesselIMONumber: filters.vesselIMONumber ? filters.vesselIMONumber.trim() : undefined,
        vesselName: filters.vesselName ? filters.vesselName.trim() : undefined,
        carrierServiceCode: filters.carrierServiceCode ? filters.carrierServiceCode.trim() : undefined,
        carrierVoyageNumber: filters.carrierVoyageNumber ? filters.carrierVoyageNumber.trim() : undefined,
        universalServiceReference: filters.universalServiceReference ? filters.universalServiceReference.trim() : undefined,
        universalVoyageReference: filters.universalVoyageReference ? filters.universalVoyageReference.trim() : undefined,
        unLocationCode: filters.unLocationCode ? filters.unLocationCode.trim().toUpperCase() : undefined,
        facilitySMDGLCode: filters.facilitySMDGLCode ? filters.facilitySMDGLCode.trim() : undefined,
        vesselOperatorCarrierCode: filters.vesselOperatorCarrierCode ? filters.vesselOperatorCarrierCode.trim() : undefined,
        startDate: filters.startDate || undefined,
        endDate: filters.endDate || undefined,
        limit: Number(filters.limit) || 10,
        cursor: cursorToken || undefined,
      };

      const res = isOne
        ? await commercialSchedulesService.searchVessels(carrier, params)
        : await mscCommercialSchedulesService.searchVessels(params);
      const list = Array.isArray(res?.vessel_schedules)
        ? res.vessel_schedules
        : (Array.isArray(res?.schedules) ? res.schedules : []);
      setSchedules(list);
      setNextCursor(res?.next_page_cursor || '');
      setHasMore(Boolean(res?.has_more));
      setSearched(true);
      // Auto expand first schedule if single result
      if (list.length === 1) {
        setExpandedSchedules({ 0: true });
      }
    } catch (err) {
      console.error('Failed to query vessel schedules:', err);
      setApiError(err?.message || 'Carrier server rejected vessel schedule query. Verify criteria.');
      setSchedules([]);
    } finally {
      setIsLoading(false);
    }
  };

  const handleSearch = (e) => {
    e.preventDefault();
    if (!validate()) return;
    setCursorHistory(['']);
    setCurrentPageIndex(1);
    fetchVesselSchedules('');
  };

  const handleReset = () => {
    setFilters({
      vesselIMONumber: '9811000',
      vesselName: '',
      carrierServiceCode: '',
      carrierVoyageNumber: '',
      universalServiceReference: '',
      universalVoyageReference: '',
      unLocationCode: '',
      facilitySMDGLCode: '',
      vesselOperatorCarrierCode: 'MSCU',
      startDate: '',
      endDate: '',
      limit: 10,
    });
    setValidationError('');
    setSchedules([]);
    setSearched(false);
    setApiError(null);
  };

  const handleNextPage = (token) => {
    const nextIdx = currentPageIndex + 1;
    setCurrentPageIndex(nextIdx);
    setCursorHistory((prev) => [...prev, token]);
    fetchVesselSchedules(token);
  };

  const handlePrevPage = () => {
    if (currentPageIndex <= 1) return;
    const prevIdx = currentPageIndex - 1;
    const prevCursor = cursorHistory[prevIdx - 1] || '';
    setCurrentPageIndex(prevIdx);
    setCursorHistory((prev) => prev.slice(0, prevIdx));
    fetchVesselSchedules(prevCursor);
  };

  const toggleExpand = (idx) => {
    setExpandedSchedules((prev) => ({
      ...prev,
      [idx]: !prev[idx],
    }));
  };

  return (
    <div className="vessels-section-container">
      <IndicativeScheduleDisclaimer variant="banner" />

      {/* Vessel Search Form */}
      <form className="schedules-search-form" onSubmit={handleSearch} noValidate>
        <div className="search-form-header">
          <div className="sfh-title-group">
            <span className="sfh-icon-wrap"><Ship size={16} /></span>
            <div>
              <h3 className="sfh-title">{isOne ? 'Search ONE Vessel Schedules' : 'Search MSC Vessel Schedules'}</h3>
              <p className="sfh-subtitle">Explore voyage rotations, port call sequence, terminal facilities, and ETA/ETD timelines</p>
            </div>
          </div>
        </div>

        {validationError && (
          <div className="form-alert-error" role="alert">
            <AlertCircle size={15} />
            <span>{validationError}</span>
          </div>
        )}

        {/* Primary Filter Grid */}
        <div className="vessel-primary-grid">
          <div className="form-group">
            <label htmlFor="vessel-imo" className="form-label">
              Vessel IMO Number
            </label>
            <input
              id="vessel-imo"
              type="text"
              className="text-input"
              placeholder="e.g. 9811000 (7 digits)"
              value={filters.vesselIMONumber}
              onChange={(e) => handleInputChange('vesselIMONumber', e.target.value)}
              maxLength={7}
            />
          </div>

          <div className="form-group">
            <label htmlFor="vessel-name" className="form-label">
              Vessel Name
            </label>
            <input
              id="vessel-name"
              type="text"
              className="text-input uppercase-input"
              placeholder="e.g. MSC GULSUN"
              value={filters.vesselName}
              onChange={(e) => handleInputChange('vesselName', e.target.value.toUpperCase())}
            />
          </div>

          <div className="form-group">
            <label htmlFor="service-code" className="form-label">
              Carrier Service Code
            </label>
            <input
              id="service-code"
              type="text"
              className="text-input uppercase-input"
              placeholder="e.g. IP1 or AE1"
              value={filters.carrierServiceCode}
              onChange={(e) => handleInputChange('carrierServiceCode', e.target.value.toUpperCase())}
            />
          </div>

          <div className="form-group">
            <label htmlFor="voyage-number" className="form-label">
              Carrier Voyage Number
            </label>
            <input
              id="voyage-number"
              type="text"
              className="text-input uppercase-input"
              placeholder="e.g. 2401W"
              value={filters.carrierVoyageNumber}
              onChange={(e) => handleInputChange('carrierVoyageNumber', e.target.value.toUpperCase())}
            />
          </div>
        </div>

        {/* Date Window */}
        <div className="vessel-date-grid">
          <div className="form-group">
            <label htmlFor="vessel-start-date" className="form-label">Schedule Window Start</label>
            <div className="input-with-icon">
              <Calendar size={15} className="field-icon" />
              <input
                id="vessel-start-date"
                type="date"
                className="text-input"
                value={filters.startDate}
                onChange={(e) => handleInputChange('startDate', e.target.value)}
              />
            </div>
          </div>

          <div className="form-group">
            <label htmlFor="vessel-end-date" className="form-label">Schedule Window End</label>
            <div className="input-with-icon">
              <Calendar size={15} className="field-icon" />
              <input
                id="vessel-end-date"
                type="date"
                className="text-input"
                value={filters.endDate}
                onChange={(e) => handleInputChange('endDate', e.target.value)}
              />
            </div>
          </div>

          <div className="form-group">
            <label htmlFor="vessel-locode" className="form-label">Port of Call (UN/LOCODE)</label>
            <div className="input-with-icon">
              <MapPin size={15} className="field-icon" />
              <input
                id="vessel-locode"
                type="text"
                className="text-input uppercase-input"
                placeholder="e.g. NLRTM"
                value={filters.unLocationCode}
                onChange={(e) => handleInputChange('unLocationCode', e.target.value.toUpperCase())}
                maxLength={5}
              />
            </div>
          </div>
        </div>

        {/* Advanced Filters Toggle */}
        <div className="advanced-filter-toggle-row">
          <button
            type="button"
            className="advanced-toggle-btn"
            onClick={() => setShowAdvanced(!showAdvanced)}
          >
            <Filter size={14} />
            <span>Universal References & Terminal Parameters</span>
            {showAdvanced ? <ChevronUp size={14} /> : <ChevronDown size={14} />}
          </button>
        </div>

        {showAdvanced && (
          <div className="advanced-filters-panel">
            <div className="advanced-grid">
              <div className="form-group">
                <label htmlFor="univ-service-ref" className="form-label">Universal Service Reference</label>
                <input
                  id="univ-service-ref"
                  type="text"
                  className="text-input"
                  placeholder="e.g. SR12345"
                  value={filters.universalServiceReference}
                  onChange={(e) => handleInputChange('universalServiceReference', e.target.value)}
                />
              </div>

              <div className="form-group">
                <label htmlFor="univ-voyage-ref" className="form-label">Universal Voyage Reference</label>
                <input
                  id="univ-voyage-ref"
                  type="text"
                  className="text-input"
                  placeholder="e.g. VR67890"
                  value={filters.universalVoyageReference}
                  onChange={(e) => handleInputChange('universalVoyageReference', e.target.value)}
                />
              </div>

              <div className="form-group">
                <label htmlFor="facility-smdg" className="form-label">Facility SMDG Code</label>
                <input
                  id="facility-smdg"
                  type="text"
                  className="text-input uppercase-input"
                  placeholder="e.g. NSFT"
                  value={filters.facilitySMDGLCode}
                  onChange={(e) => handleInputChange('facilitySMDGLCode', e.target.value.toUpperCase())}
                />
              </div>

              <div className="form-group">
                <label htmlFor="vessel-limit" className="form-label">Page Size</label>
                <select
                  id="vessel-limit"
                  className="select-input"
                  value={filters.limit}
                  onChange={(e) => handleInputChange('limit', e.target.value)}
                >
                  <option value="5">5 schedules</option>
                  <option value="10">10 schedules</option>
                  <option value="25">25 schedules</option>
                </select>
              </div>
            </div>
          </div>
        )}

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
                <span>Searching Vessels...</span>
              </>
            ) : (
              <>
                <Search size={15} />
                <span>Search Vessel Schedules</span>
              </>
            )}
          </button>
        </div>
      </form>

      {/* Error state */}
      {apiError && (
        <div className="results-alert-box error" role="alert">
          <AlertCircle size={18} />
          <div className="msg-content">
            <strong>Carrier Request Notice:</strong>
            <p>{apiError}</p>
          </div>
        </div>
      )}

      {/* Loading state */}
      {isLoading && (
        <div className="schedules-loading-state" data-testid="vessel-loading">
          <div className="loading-spinner-lg" />
          <p className="loading-title">Retrieving Vessel Schedules from MSC</p>
          <span className="loading-subtitle">Inspecting voyage rotations, terminal calls, and event timestamps...</span>
        </div>
      )}

      {/* Empty state */}
      {!isLoading && searched && schedules.length === 0 && !apiError && (
        <div className="schedules-empty-state" data-testid="vessel-empty">
          <Ship size={36} className="empty-icon" />
          <h4 className="empty-heading">No Vessel Schedules Found</h4>
          <p className="empty-desc">
            No matching vessel calls were returned for the provided search parameters. Try expanding the date range or querying by IMO / Service Code.
          </p>
        </div>
      )}

      {/* Results List */}
      {!isLoading && schedules.length > 0 && (
        <div className="vessel-schedules-list" data-testid="vessel-results">
          <div className="results-header-bar">
            <span className="count-txt">
              Found <strong>{schedules.length}</strong> Vessel Schedule{schedules.length > 1 ? 's' : ''}
            </span>
            <span className="carrier-stamp">Carrier: {isOne ? 'Ocean Network Express (ONEY)' : 'Mediterranean Shipping Company (MSCU)'}</span>
          </div>

          {schedules.map((vs, idx) => {
            const vessel = vs.vessel || {};
            const portCalls = Array.isArray(vs.port_calls) ? vs.port_calls : [];
            const isExpanded = Boolean(expandedSchedules[idx]);

            return (
              <div key={idx} className="vessel-schedule-card">
                <div className="vsc-header">
                  <div className="vsc-title-block">
                    <div className="vsc-ship-circle">
                      <Ship size={20} />
                    </div>
                    <div>
                      <h4 className="vsc-vessel-name">{vessel.vessel_name || 'Vessel'}</h4>
                      <div className="vsc-identifiers">
                        {vessel.vessel_imo_number && (
                          <span className="vsc-imo">IMO: {vessel.vessel_imo_number}</span>
                        )}
                        {vs.carrier_service_code && (
                          <span className="vsc-service">Service: {vs.carrier_service_code}</span>
                        )}
                        {vs.carrier_voyage_number && (
                          <span className="vsc-voyage">Voyage: {vs.carrier_voyage_number}</span>
                        )}
                        {vs.universal_voyage_reference && (
                          <span className="vsc-univ-voyage">Univ Ref: {vs.universal_voyage_reference}</span>
                        )}
                      </div>
                    </div>
                  </div>

                  <div className="vsc-header-actions">
                    <span className="port-calls-count-badge">
                      <Anchor size={13} /> {portCalls.length} Port Call{portCalls.length !== 1 ? 's' : ''} in Rotation
                    </span>
                    <button
                      type="button"
                      className="btn-toggle-expand"
                      onClick={() => toggleExpand(idx)}
                      aria-expanded={isExpanded}
                    >
                      <span>{isExpanded ? 'Collapse Voyage Rotation' : 'Inspect All Port Calls'}</span>
                      {isExpanded ? <ChevronUp size={15} /> : <ChevronDown size={15} />}
                    </button>
                  </div>
                </div>

                {/* Always show summary rotation strip */}
                <div className="vsc-rotation-summary">
                  <div className="rotation-track-pills">
                    {portCalls.slice(0, 6).map((pc, pIdx) => {
                      const port = resolvePort(pc.un_location_code);
                      return (
                        <React.Fragment key={pIdx}>
                          <div className="rotation-pill" title={`${port.name} (${port.code})`}>
                            <span className="pill-code">{port.code}</span>
                          </div>
                          {pIdx < Math.min(portCalls.length, 6) - 1 && (
                            <span className="rotation-arrow">→</span>
                          )}
                        </React.Fragment>
                      );
                    })}
                    {portCalls.length > 6 && (
                      <span className="rotation-more-pill">+{portCalls.length - 6} more calls</span>
                    )}
                  </div>
                </div>

                {/* Expanded Full Schedule Table */}
                {isExpanded && (
                  <div className="vsc-expanded-table-wrap">
                    <div className="table-caption-bar">
                      Complete Voyage Call Sequence for {vessel.vessel_name || 'Vessel'} (Voyage: {vs.carrier_voyage_number || '—'})
                    </div>
                    <table className="vessel-calls-table">
                      <thead>
                        <tr>
                          <th>Seq</th>
                          <th>Port of Call</th>
                          <th>Terminal / Facility</th>
                          <th>Arrival (ETA/ATA)</th>
                          <th>Departure (ETD/ATD)</th>
                          <th>Classifier</th>
                        </tr>
                      </thead>
                      <tbody>
                        {portCalls.map((pc, callIdx) => {
                          const port = resolvePort(pc.un_location_code);
                          const arr = pc.arrival || {};
                          const dep = pc.departure || {};
                          const isAct = arr.event_classifier_code === 'ACT' || dep.event_classifier_code === 'ACT';

                          return (
                            <tr key={callIdx}>
                              <td>
                                <span className="seq-badge">#{pc.transport_call_sequence_number || callIdx + 1}</span>
                              </td>
                              <td>
                                <strong>{port.code}</strong> — {port.name}
                                {port.country ? ` (${port.country})` : ''}
                              </td>
                              <td>
                                {pc.facility_name ? (
                                  <span>{pc.facility_name} {pc.facility_smdg_code ? `(${pc.facility_smdg_code})` : ''}</span>
                                ) : (
                                  <span className="muted-text">—</span>
                                )}
                              </td>
                              <td>
                                {arr.event_date_time ? (
                                  <span className="event-date-cell">{formatDateTime(arr.event_date_time)}</span>
                                ) : (
                                  <span className="muted-text">—</span>
                                )}
                              </td>
                              <td>
                                {dep.event_date_time ? (
                                  <span className="event-date-cell">{formatDateTime(dep.event_date_time)}</span>
                                ) : (
                                  <span className="muted-text">—</span>
                                )}
                              </td>
                              <td>
                                <span className={`status-pill ${isAct ? 'status-actual' : 'status-estimated'}`}>
                                  {isAct ? 'Actual (ACT)' : 'Estimated (EST)'}
                                </span>
                              </td>
                            </tr>
                          );
                        })}
                      </tbody>
                    </table>
                  </div>
                )}
              </div>
            );
          })}

          {/* Cursor Pagination */}
          <CursorPagination
            pageIndex={currentPageIndex}
            hasMore={hasMore}
            nextCursor={nextCursor}
            canPrev={currentPageIndex > 1}
            onNextPage={handleNextPage}
            onPrevPage={handlePrevPage}
            isLoading={isLoading}
            totalItems={schedules.length}
            itemLabel="vessel schedules"
          />
        </div>
      )}
    </div>
  );
}
