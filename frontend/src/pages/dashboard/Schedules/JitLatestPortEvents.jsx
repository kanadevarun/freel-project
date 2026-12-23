import React, { useState } from 'react';
import {
  Anchor,
  Search,
  RotateCcw,
  Clock,
  MapPin,
  Ship,
  Info,
  AlertCircle,
  Eye,
  ChevronRight,
  ChevronLeft
} from 'lucide-react';
import toast from 'react-hot-toast';
import {
  mscJitService,
  formatTimestampWithTimezone,
  OPERATIONS_EVENT_TYPES,
  EVENT_CLASSIFIERS
} from '../../../services/mscJitService';
import { COMMON_HUB_PORTS, resolvePort } from './portDirectory';

const UNLOC_REGEX = /^[A-Z]{2}[A-Z2-9]{3}$/;

export default function JitLatestPortEvents({ onSelectEvent }) {
  const [portCode, setPortCode] = useState('');
  const [portError, setPortError] = useState('');
  const [isLoading, setIsLoading] = useState(false);
  const [isPaginating, setIsPaginating] = useState(false);
  const [searchError, setSearchError] = useState(null);
  const [hasSearched, setHasSearched] = useState(false);
  const [results, setResults] = useState(null);

  // Pagination (numeric tokens)
  const [currentPageIndex, setCurrentPageIndex] = useState(1);
  const [cursorHistory, setCursorHistory] = useState(['']);

  const validatePort = () => {
    const clean = portCode.trim().toUpperCase();
    if (!clean) {
      setPortError('UN/LOCODE is required to fetch latest port events.');
      return false;
    }
    if (!UNLOC_REGEX.test(clean)) {
      setPortError('Must be a valid 5-character UN/LOCODE (e.g. BEANR, NLRTM).');
      return false;
    }
    setPortError('');
    return true;
  };

  const executeSearch = async (cursorToken = '') => {
    const cleanPort = portCode.trim().toUpperCase();
    const isPaging = Boolean(cursorToken);
    if (isPaging) {
      setIsPaginating(true);
    } else {
      setIsLoading(true);
    }
    setSearchError(null);

    try {
      const res = await mscJitService.getLatestEventsByPort(cleanPort, {
        cursor: cursorToken || undefined,
        limit: 50,
      });
      setResults(res);
      setHasSearched(true);
    } catch (err) {
      console.error('Failed to get latest port events:', err);
      setSearchError(err?.message || `Failed to retrieve latest JIT milestones for port ${cleanPort}.`);
      if (!isPaging) {
        setResults(null);
      }
    } finally {
      setIsLoading(false);
      setIsPaginating(false);
    }
  };

  const handleSearchSubmit = (e) => {
    if (e) e.preventDefault();
    if (!validatePort()) return;

    setCurrentPageIndex(1);
    setCursorHistory(['']);
    executeSearch('');
  };

  const handleQuickSelect = (code) => {
    setPortCode(code);
    setPortError('');
  };

  const handleReset = () => {
    setPortCode('');
    setPortError('');
    setResults(null);
    setHasSearched(false);
    setSearchError(null);
    setCurrentPageIndex(1);
    setCursorHistory(['']);
  };

  const handleNextPage = () => {
    if (!results?.header?.nextPage && results?.header?.nextPage !== 0) return;
    const nextToken = String(results.header.nextPage);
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

  const events = results?.berthEvents || [];
  const header = results?.header || {};
  const hasNext = header.nextPage !== null && header.nextPage !== undefined;
  const hasPrev = currentPageIndex > 1;
  const portDetails = resolvePort(portCode);

  return (
    <div className="jit-latest-port-events" data-testid="jit-latest-port-events">
      {/* ── Search Card ── */}
      <div className="jit-card" data-testid="jit-port-search-card">
        <div className="jit-card-header">
          <div>
            <h2 className="jit-card-title">
              <Anchor size={18} /> Latest Port Milestone Events
            </h2>
            <p className="jit-card-subtitle">
              Retrieve the most recent operational milestone events recorded for a specific marine port.
            </p>
          </div>
          <span className="sph-spec-tag">GET /last/&#123;unLocationCode&#125;</span>
        </div>

        <form onSubmit={handleSearchSubmit} noValidate>
          <div className="jit-form-grid" style={{ gridTemplateColumns: 'minmax(260px, 360px)' }}>
            <div className="jit-form-group">
              <label htmlFor="latestPortCode" className="jit-label">
                UN Location Code (Port)
                <span className="jit-label-hint">5 uppercase chars</span>
              </label>
              <input
                id="latestPortCode"
                data-testid="input-latest-port-code"
                type="text"
                placeholder="e.g. BEANR (Antwerp), NLRTM (Rotterdam)"
                maxLength={5}
                className={`jit-input ${portError ? 'error' : ''}`}
                value={portCode}
                onChange={(e) => {
                  setPortCode(e.target.value.toUpperCase());
                  setPortError('');
                }}
              />
              {portError && (
                <span className="jit-field-error" data-testid="error-latest-port">{portError}</span>
              )}
            </div>
          </div>

          {/* Quick Hub Port Selector */}
          <div className="quick-hub-row">
            <span className="quick-hub-label">Common Hubs:</span>
            {COMMON_HUB_PORTS.map((hub) => (
              <button
                key={hub.code}
                type="button"
                className="quick-hub-pill"
                onClick={() => handleQuickSelect(hub.code)}
                data-testid={`quick-hub-${hub.code}`}
              >
                {hub.code} • {hub.name}
              </button>
            ))}
          </div>

          <div className="jit-form-actions" style={{ marginTop: 16 }}>
            <button
              type="button"
              className="btn-jit-secondary"
              onClick={handleReset}
              disabled={isLoading || isPaginating}
            >
              <RotateCcw size={15} />
              <span>Reset</span>
            </button>

            <button
              type="submit"
              className="btn-jit-primary"
              disabled={isLoading || isPaginating}
              data-testid="btn-search-port-events"
            >
              <Search size={15} />
              <span>{isLoading ? 'Retrieving Milestones...' : 'Get Latest Port Events'}</span>
            </button>
          </div>
        </form>
      </div>

      {/* ── Operational Disclaimer Banner ── */}
      <div className="jit-alert info">
        <Info size={18} style={{ flexShrink: 0 }} />
        <div>
          <div className="jit-alert-title">Operational Maritime Milestone Notice</div>
          <div>
            The events displayed represent operational berth milestones, harbor pilot boarding timestamps, and terminal activities reported by carriers and marine terminals under DCSA JIT v1.0. This view is intended for port coordination and berth tracking, <strong>not real-time AIS/GPS vessel positioning</strong>.
          </div>
        </div>
      </div>

      {/* ── Error Banner ── */}
      {searchError && (
        <div className="jit-alert error" data-testid="jit-port-error">
          <AlertCircle size={18} style={{ flexShrink: 0 }} />
          <div>
            <div className="jit-alert-title">Query Error</div>
            <div>{searchError}</div>
          </div>
        </div>
      )}

      {/* ── Results Area ── */}
      {isLoading ? (
        <div className="jit-empty-state">
          <Clock size={32} className="jit-empty-icon" style={{ animation: 'spin 1.5s linear infinite' }} />
          <h3 className="jit-empty-title">Querying Latest Milestones for {portCode}</h3>
          <p className="jit-empty-desc">Connecting to MSC gateway and assembling chronological port sequence...</p>
        </div>
      ) : hasSearched && events.length === 0 ? (
        <div className="jit-empty-state" data-testid="jit-port-empty-state">
          <Anchor size={32} className="jit-empty-icon" />
          <h3 className="jit-empty-title">No Recent Events for Port {portCode}</h3>
          <p className="jit-empty-desc">
            No active or planned JIT milestone events were found for port {portCode} ({portDetails.name || 'Unknown Port'}).
          </p>
        </div>
      ) : events.length > 0 ? (
        <div className="jit-card" style={{ padding: 0 }} data-testid="jit-port-results-card">
          <div style={{ padding: '16px 20px', borderBottom: '1px solid #E2E8F0', display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
            <div>
              <span className="jph-tag" style={{ marginRight: 8 }}>PORT MILESTONES</span>
              <span style={{ fontSize: 14, fontWeight: 700, color: '#0F172A' }}>
                {portCode} — {portDetails.name || 'Port Facilities'} ({portDetails.country || 'International'})
              </span>
            </div>
            <span style={{ fontSize: 12, color: '#64748B' }}>
              Showing {events.length} milestone events
            </span>
          </div>

          <div className="jit-table-container">
            <table className="jit-table" data-testid="jit-port-events-table">
              <thead>
                <tr>
                  <th>Milestone Sequence</th>
                  <th>Classifier</th>
                  <th>Milestone Time</th>
                  <th>Vessel (IMO)</th>
                  <th>Carrier Voyage</th>
                  <th>Facility / Berth</th>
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
                      data-testid={`port-event-row-${evt.eventId || 'item'}`}
                    >
                      <td>
                        <span className={`op-type-badge op-type-${(evt.operationsEventTypeCode || '').toLowerCase()}`}>
                          {opInfo.label}
                        </span>
                        <div style={{ fontSize: 11, color: '#64748B', marginTop: 2 }}>
                          {evt.operationsEventTypeCode}
                        </div>
                      </td>

                      <td>
                        <span className={`jit-badge ${clsInfo.badgeClass}`}>
                          {evt.eventClassifierCode || '—'}
                        </span>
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
                        <div style={{ fontWeight: 600 }}>
                          {tc.carrierExportVoyageNumber || tc.carrierImportVoyageNumber || '—'}
                        </div>
                        <div style={{ fontSize: 11, color: '#64748B' }}>
                          Service: {tc.carrierServiceCode || '—'}
                        </div>
                      </td>

                      <td>
                        <div>{loc.facilityTypeCode || evt.facilityTypeCode || 'Berth'}</div>
                        <div style={{ fontSize: 11, color: '#64748B' }}>
                          {loc.facilitySMDGCode || loc.berthLocation || 'Quay'}
                        </div>
                      </td>

                      <td>
                        <span style={{ fontSize: 12, color: '#475569' }}>
                          {evt.publisherRole || 'PORT_AUTHORITY'}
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
                          data-testid={`btn-view-port-details-${evt.eventId || 'item'}`}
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

          {/* Pagination */}
          <div style={{ padding: '12px 20px', borderTop: '1px solid #E2E8F0', display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
            <span style={{ fontSize: 12, color: '#64748B' }}>
              Page {currentPageIndex}
            </span>

            <div style={{ display: 'flex', gap: 8 }}>
              <button
                type="button"
                className="btn-jit-secondary"
                disabled={!hasPrev || isPaginating}
                onClick={handlePrevPage}
              >
                <ChevronLeft size={16} />
                <span>Previous</span>
              </button>

              <button
                type="button"
                className="btn-jit-secondary"
                disabled={!hasNext || isPaginating}
                onClick={handleNextPage}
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

