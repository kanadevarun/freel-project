import React, { useState } from 'react';
import {
  MapPin, Calendar, Search, RotateCcw, AlertCircle,
  Ship, Clock, Anchor, ArrowDownRight, ArrowUpRight,
  Filter, CheckCircle2, AlertTriangle, Layers
} from 'lucide-react';
import mscCommercialSchedulesService from '../../../services/mscCommercialSchedulesService';
import commercialSchedulesService from '../../../services/commercialSchedulesService';
import CursorPagination from './CursorPagination';
import IndicativeScheduleDisclaimer from './IndicativeScheduleDisclaimer';
import { resolvePort, isValidUNLocationCode, COMMON_HUB_PORTS } from './portDirectory';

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

export default function PortScheduleSection({ carrier = 'msc' }) {
  const isOne = String(carrier).toLowerCase() === 'one';
  const todayStr = new Date().toISOString().split('T')[0];

  const [unLocationCode, setUnLocationCode] = useState('NLRTM');
  const [scheduleDate, setScheduleDate] = useState(todayStr);
  const [eventTypeFilter, setEventTypeFilter] = useState('ALL'); // 'ALL' | 'ARRIVAL' | 'DEPARTURE'

  const [validationError, setValidationError] = useState('');
  const [isLoading, setIsLoading] = useState(false);
  const [apiError, setApiError] = useState(null);
  const [searched, setSearched] = useState(false);

  // Result data
  const [portResult, setPortResult] = useState(null);
  const [events, setEvents] = useState([]);

  // Pagination
  const [cursorHistory, setCursorHistory] = useState(['']);
  const [currentPageIndex, setCurrentPageIndex] = useState(1);
  const [nextCursor, setNextCursor] = useState('');
  const [hasMore, setHasMore] = useState(false);

  const validate = () => {
    const cleanCode = unLocationCode.trim().toUpperCase();
    if (!cleanCode) {
      setValidationError('UN/LOCODE is required (e.g. NLRTM, INNSA, SGSIN).');
      return false;
    }
    if (!isValidUNLocationCode(cleanCode)) {
      setValidationError('Invalid UN/LOCODE format. Must be 5 characters (e.g. NLRTM).');
      return false;
    }
    if (!scheduleDate) {
      setValidationError('Schedule Date is required (YYYY-MM-DD).');
      return false;
    }
    setValidationError('');
    return true;
  };

  const fetchPortSchedules = async (cursorToken = '') => {
    setIsLoading(true);
    setApiError(null);
    try {
      const params = {
        unLocationCode: unLocationCode.trim().toUpperCase(),
        date: scheduleDate,
        cursor: cursorToken || undefined,
        limit: 20,
      };

      const res = isOne
        ? await commercialSchedulesService.searchPorts('one', params)
        : await mscCommercialSchedulesService.searchPorts(params);
      setPortResult(res);
      const calls = Array.isArray(res?.terminal_calls) ? res.terminal_calls : [];
      setEvents(calls);
      setNextCursor(res?.next_page_cursor || '');
      setHasMore(Boolean(res?.has_more));
      setSearched(true);
    } catch (err) {
      console.error('Failed to query port schedules:', err);
      setApiError(err?.message || `Failed to retrieve port schedules from ${isOne ? 'ONE' : 'MSC'}.`);
      setEvents([]);
      setPortResult(null);
    } finally {
      setIsLoading(false);
    }
  };

  const handleSearch = (e) => {
    e.preventDefault();
    if (!validate()) return;
    setCursorHistory(['']);
    setCurrentPageIndex(1);
    fetchPortSchedules('');
  };

  const handleReset = () => {
    setUnLocationCode('NLRTM');
    setScheduleDate(todayStr);
    setEventTypeFilter('ALL');
    setValidationError('');
    setPortResult(null);
    setEvents([]);
    setSearched(false);
    setApiError(null);
  };

  const handleNextPage = (token) => {
    const nextIdx = currentPageIndex + 1;
    setCurrentPageIndex(nextIdx);
    setCursorHistory((prev) => [...prev, token]);
    fetchPortSchedules(token);
  };

  const handlePrevPage = () => {
    if (currentPageIndex <= 1) return;
    const prevIdx = currentPageIndex - 1;
    const prevCursor = cursorHistory[prevIdx - 1] || '';
    setCurrentPageIndex(prevIdx);
    setCursorHistory((prev) => prev.slice(0, prevIdx));
    fetchPortSchedules(prevCursor);
  };

  // Filter events by arrival/departure tab
  const filteredEvents = events.filter((ev) => {
    if (eventTypeFilter === 'ALL') return true;
    return (ev.event_type || '').toUpperCase() === eventTypeFilter;
  });

  const resolvedPort = resolvePort(unLocationCode);

  return (
    <div className="ports-section-container">
      <IndicativeScheduleDisclaimer variant="banner" />

      {/* Search Form */}
      <form className="schedules-search-form" onSubmit={handleSearch} noValidate>
        <div className="search-form-header">
          <div className="sfh-title-group">
            <span className="sfh-icon-wrap"><Anchor size={16} /></span>
            <div>
              <h3 className="sfh-title">{isOne ? 'Search ONE Port Schedules & Vessel Calls' : 'Search MSC Port Schedules & Vessel Calls'}</h3>
              <p className="sfh-subtitle">Inspect scheduled vessel arrivals and departures for a specific port and date</p>
            </div>
          </div>
        </div>

        {validationError && (
          <div className="form-alert-error" role="alert">
            <AlertCircle size={15} />
            <span>{validationError}</span>
          </div>
        )}

        <div className="port-search-inputs-row">
          <div className="form-group flex-1">
            <label htmlFor="port-locode-input" className="form-label">
              Port UN/LOCODE <span className="req-star">*</span>
            </label>
            <div className="input-with-icon">
              <MapPin size={16} className="field-icon origin-icon" />
              <input
                id="port-locode-input"
                type="text"
                className={`text-input uppercase-input ${validationError ? 'input-error' : ''}`}
                placeholder="e.g. NLRTM"
                value={unLocationCode}
                onChange={(e) => {
                  setUnLocationCode(e.target.value.toUpperCase());
                  if (validationError) setValidationError('');
                }}
                maxLength={5}
              />
            </div>
            {resolvedPort.name && (
              <span className="port-hint-tag">{resolvedPort.name} {resolvedPort.country ? `(${resolvedPort.country})` : ''}</span>
            )}

            {/* Quick Hub Port Chips */}
            <div className="quick-hub-row">
              <span className="quick-label">Popular Hubs:</span>
              {COMMON_HUB_PORTS.slice(0, 5).map((p) => (
                <button
                  type="button"
                  key={p.code}
                  className={`quick-chip ${unLocationCode === p.code ? 'active' : ''}`}
                  onClick={() => setUnLocationCode(p.code)}
                >
                  {p.code}
                </button>
              ))}
            </div>
          </div>

          <div className="form-group flex-1">
            <label htmlFor="port-date-input" className="form-label">
              Schedule Date <span className="req-star">*</span>
            </label>
            <div className="input-with-icon">
              <Calendar size={16} className="field-icon" />
              <input
                id="port-date-input"
                type="date"
                className="text-input"
                value={scheduleDate}
                onChange={(e) => {
                  setScheduleDate(e.target.value);
                  if (validationError) setValidationError('');
                }}
              />
            </div>
            <span className="port-hint-tag">Retrieves all 24h operational movements for this date</span>
          </div>
        </div>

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
                <span>Querying Port Schedules...</span>
              </>
            ) : (
              <>
                <Search size={15} />
                <span>Search Port Calls</span>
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
            <strong>Port Schedule Query Error:</strong>
            <p>{apiError}</p>
          </div>
        </div>
      )}

      {/* Loading state */}
      {isLoading && (
        <div className="schedules-loading-state" data-testid="port-loading">
          <div className="loading-spinner-lg" />
          <p className="loading-title">Retrieving Port Schedules from {isOne ? 'ONE' : 'MSC'}</p>
          <span className="loading-subtitle">Querying terminal calls, vessel arrivals, and departures for {unLocationCode}...</span>
        </div>
      )}

      {/* Empty state */}
      {!isLoading && searched && events.length === 0 && !apiError && (
        <div className="schedules-empty-state" data-testid="port-empty">
          <Anchor size={36} className="empty-icon" />
          <h4 className="empty-heading">No Vessel Events Scheduled</h4>
          <p className="empty-desc">
            No vessel arrivals or departures were found for port {unLocationCode} on {scheduleDate}. Try selecting an adjacent date or another regional hub.
          </p>
        </div>
      )}

      {/* Results View */}
      {!isLoading && events.length > 0 && (
        <div className="port-schedule-results" data-testid="port-results">
          {/* Header Summary & Filters */}
          <div className="port-results-header">
            <div className="prh-title-meta">
              <h4 className="port-heading">
                {resolvedPort.name} ({resolvedPort.code})
                {resolvedPort.country ? ` — ${resolvedPort.country}` : ''}
              </h4>
              <span className="schedule-date-tag">Date: {scheduleDate}</span>
            </div>

            <div className="event-filter-tabs">
              <button
                type="button"
                className={`ev-tab ${eventTypeFilter === 'ALL' ? 'active' : ''}`}
                onClick={() => setEventTypeFilter('ALL')}
              >
                All Movements ({events.length})
              </button>
              <button
                type="button"
                className={`ev-tab ${eventTypeFilter === 'ARRIVAL' ? 'active' : ''}`}
                onClick={() => setEventTypeFilter('ARRIVAL')}
              >
                <ArrowDownRight size={13} className="ev-icon-arr" />
                Arrivals Only ({events.filter(e => (e.event_type || '').toUpperCase() === 'ARRIVAL').length})
              </button>
              <button
                type="button"
                className={`ev-tab ${eventTypeFilter === 'DEPARTURE' ? 'active' : ''}`}
                onClick={() => setEventTypeFilter('DEPARTURE')}
              >
                <ArrowUpRight size={13} className="ev-icon-dep" />
                Departures Only ({events.filter(e => (e.event_type || '').toUpperCase() === 'DEPARTURE').length})
              </button>
            </div>
          </div>

          {/* Events Table */}
          <div className="port-events-table-wrap">
            <table className="port-events-table">
              <thead>
                <tr>
                  <th>Movement Type</th>
                  <th>Vessel Details</th>
                  <th>Service & Voyage</th>
                  <th>Terminal / Facility</th>
                  <th>Event Timestamp</th>
                  <th>Status</th>
                </tr>
              </thead>
              <tbody>
                {filteredEvents.map((ev, idx) => {
                  const vessel = ev.vessel || {};
                  const isArrival = (ev.event_type || '').toUpperCase() === 'ARRIVAL';
                  const isDummy = Boolean(vessel.is_dummy_vessel);
                  const isActual = Boolean(ev.is_actual || ev.event_classifier_code === 'ACT');

                  return (
                    <tr key={idx} className={isDummy ? 'dummy-vessel-row' : ''}>
                      <td>
                        <div className="movement-cell">
                          {isArrival ? (
                            <span className="movement-badge arrival">
                              <ArrowDownRight size={13} /> ARRIVAL
                            </span>
                          ) : (
                            <span className="movement-badge departure">
                              <ArrowUpRight size={13} /> DEPARTURE
                            </span>
                          )}
                        </div>
                      </td>

                      <td>
                        <div className="vessel-cell">
                          <div className="vessel-title-row">
                            <Ship size={14} className="cell-ship-icon" />
                            <strong className="vessel-name-cell">{vessel.vessel_name || 'Vessel'}</strong>
                          </div>
                          <div className="vessel-sub-meta">
                            {vessel.vessel_imo_number && (
                              <span className="imo-txt">IMO: {vessel.vessel_imo_number}</span>
                            )}
                            {isDummy && (
                              <span
                                className="dummy-vessel-badge"
                                title="Placeholder / feeder slot allocation vessel. Not a physical MSC line vessel."
                              >
                                Dummy / Feeder Vessel
                              </span>
                            )}
                          </div>
                        </div>
                      </td>

                      <td>
                        <div className="service-voyage-cell">
                          {ev.carrier_service_code && (
                            <span className="service-chip">Service: {ev.carrier_service_code}</span>
                          )}
                          {ev.carrier_voyage_number && (
                            <span className="voyage-chip">Voyage: {ev.carrier_voyage_number}</span>
                          )}
                        </div>
                      </td>

                      <td>
                        <div className="facility-cell">
                          <strong>{ev.terminal_name || ev.terminal_code || 'Main Terminal'}</strong>
                          {ev.terminal_code && ev.terminal_name && (
                            <span className="facility-code">({ev.terminal_code})</span>
                          )}
                        </div>
                      </td>

                      <td>
                        <div className="datetime-cell">
                          <Clock size={13} className="dt-icon" />
                          <span>{formatDateTime(ev.event_date_time)}</span>
                        </div>
                      </td>

                      <td>
                        <span className={`status-pill ${isActual ? 'status-actual' : 'status-estimated'}`}>
                          {isActual ? 'Actual (ACT)' : 'Estimated (EST)'}
                        </span>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>

          {/* Cursor Pagination */}
          <CursorPagination
            pageIndex={currentPageIndex}
            hasMore={hasMore}
            nextCursor={nextCursor}
            canPrev={currentPageIndex > 1}
            onNextPage={handleNextPage}
            onPrevPage={handlePrevPage}
            isLoading={isLoading}
            totalItems={filteredEvents.length}
            itemLabel="port movements"
          />
        </div>
      )}
    </div>
  );
}
