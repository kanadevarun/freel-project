import React, { useState, useEffect, useCallback } from 'react';
import {
  Search,
  MapPin,
  Copy,
  Check,
  Eye,
  RefreshCw,
  AlertTriangle,
  RotateCcw,
  Globe,
} from 'lucide-react';
import { mscReferentialService } from '../../../services/mscReferentialService';

/**
 * UNLocationsExplorer.jsx
 *
 * Searchable port and container terminal catalog conforming to UNECE UN/LOCODE standard.
 */
export default function UNLocationsExplorer({ onSelectRecord }) {
  const [locations, setLocations] = useState([]);
  const [total, setTotal] = useState(0);
  const [page, setPage] = useState(1);
  const pageSize = 20;

  const [search, setSearch] = useState('');
  const [countryCode, setCountryCode] = useState('');
  const [liveLookup, setLiveLookup] = useState(false);
  const [copiedCode, setCopiedCode] = useState(null);

  const [isLoading, setIsLoading] = useState(false);
  const [error, setError] = useState(null);

  const fetchLocations = useCallback(async (currentPage = 1) => {
    setIsLoading(true);
    setError(null);
    try {
      const offset = (currentPage - 1) * pageSize;
      const res = await mscReferentialService.searchUNLocations({
        search: search.trim(),
        countryCode: countryCode.trim().toUpperCase(),
        liveLookup,
        limit: pageSize,
        offset,
      });
      setLocations(res.items || []);
      setTotal(res.total || 0);
    } catch (err) {
      console.error('Failed to search UN/LOCODEs:', err);
      setError(err?.message || 'Failed to search UN/LOCODE location catalog.');
    } finally {
      setIsLoading(false);
    }
  }, [search, countryCode, liveLookup, pageSize]);

  // Load locations on change
  useEffect(() => {
    fetchLocations(page);
  }, [fetchLocations, page]);

  const handleSearchSubmit = (e) => {
    e.preventDefault();
    setPage(1);
    fetchLocations(1);
  };

  const handleReset = () => {
    setSearch('');
    setCountryCode('');
    setLiveLookup(false);
    setPage(1);
  };

  const handleCopyCode = (code) => {
    try {
      navigator.clipboard.writeText(code);
      setCopiedCode(code);
      setTimeout(() => setCopiedCode(null), 2000);
    } catch (err) {
      console.warn('Clipboard copy failed:', err);
    }
  };

  const totalPages = Math.ceil(total / pageSize) || 1;

  return (
    <div className="ref-unlocations-explorer" data-testid="unlocations-explorer">
      {/* ── 1. Search & Filter Bar ── */}
      <form onSubmit={handleSearchSubmit} className="ref-filter-bar">
        <div className="ref-filter-group">
          {/* Keyword / Port Search */}
          <div className="ref-search-box">
            <Search size={16} className="ref-search-icon" />
            <input
              type="text"
              className="ref-search-input"
              placeholder="Search by port name or 5-char UN/LOCODE..."
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              data-testid="input-unlocode-search"
            />
          </div>

          {/* Country Code Filter */}
          <div style={{ width: '130px' }}>
            <input
              type="text"
              className="ref-search-input"
              placeholder="Country (e.g. US)"
              maxLength={2}
              value={countryCode}
              onChange={(e) => setCountryCode(e.target.value.toUpperCase())}
              style={{ textTransform: 'uppercase', paddingLeft: '0.75rem' }}
              data-testid="input-country-filter"
            />
          </div>

          {/* Live Carrier Lookup Toggle */}
          <label className="ref-toggle-label" title="Query live MSC API if UN/LOCODE is not cached locally">
            <input
              type="checkbox"
              checked={liveLookup}
              onChange={(e) => setLiveLookup(e.target.checked)}
              data-testid="toggle-live-unlocode-lookup"
            />
            <span>Live MSC Lookup</span>
          </label>

          {/* Search Button */}
          <button type="submit" className="ref-btn-primary" data-testid="btn-submit-unlocode-search">
            <Search size={14} />
            <span>Search</span>
          </button>

          {/* Reset */}
          {(search || countryCode || liveLookup) && (
            <button type="button" className="ref-btn-secondary" onClick={handleReset} data-testid="btn-reset-unlocode-search">
              <RotateCcw size={14} />
              <span>Reset</span>
            </button>
          )}
        </div>
      </form>

      {/* Error Banner */}
      {error && (
        <div className="ref-alert-banner error" data-testid="unlocations-error-banner">
          <AlertTriangle size={16} />
          <span>{error}</span>
        </div>
      )}

      {/* ── 2. Data Table ── */}
      <div className="ref-table-card">
        <div className="ref-table-container">
          <table className="ref-table" data-testid="unlocations-table">
            <thead>
              <tr>
                <th>UN/LOCODE</th>
                <th>Port / Terminal Name</th>
                <th>Country Code</th>
                <th>Subdivision</th>
                <th>Status</th>
                <th>Coordinates</th>
                <th>Action</th>
              </tr>
            </thead>
            <tbody>
              {isLoading ? (
                <tr>
                  <td colSpan={7} style={{ textAlign: 'center', padding: '3rem' }}>
                    <div style={{ display: 'inline-flex', alignItems: 'center', gap: '0.5rem', color: '#64748B' }}>
                      <RefreshCw size={18} className="ref-loading-spinner" />
                      <span>Loading UN/LOCODE location data...</span>
                    </div>
                  </td>
                </tr>
              ) : locations.length === 0 ? (
                <tr>
                  <td colSpan={7} style={{ textAlign: 'center', padding: '3rem' }}>
                    <div className="ref-empty-state">
                      <div className="ref-empty-icon">📍</div>
                      <h3>No UN/LOCODE locations found</h3>
                      <p>
                        {search
                          ? `No locations found matching "${search}". Enable 'Live MSC Lookup' to query MSC upstream.`
                          : 'Enter a port name or 5-character UN/LOCODE above.'}
                      </p>
                    </div>
                  </td>
                </tr>
              ) : (
                locations.map((loc) => {
                  const code = loc.un_location_code || 'N/A';
                  const isCopied = copiedCode === code;

                  return (
                    <tr key={loc.id || code} data-testid={`unlocode-row-${code}`}>
                      {/* Code with Copy Pill */}
                      <td>
                        <button
                          type="button"
                          className="ref-code-pill"
                          onClick={() => handleCopyCode(code)}
                          title="Click to copy UN/LOCODE"
                          data-testid={`btn-copy-unlocode-${code}`}
                        >
                          <MapPin size={12} color="#059669" />
                          <span>{code}</span>
                          {isCopied ? <Check size={12} color="#059669" /> : <Copy size={12} />}
                        </button>
                      </td>

                      {/* Name */}
                      <td>
                        <div style={{ fontWeight: 700, color: '#0F172A' }}>
                          {loc.location_name || 'UNNAMED LOCATION'}
                        </div>
                      </td>

                      {/* Country */}
                      <td>
                        <span className="ref-badge" style={{ background: '#EFF6FF', color: '#1E40AF', fontWeight: 700 }}>
                          {loc.country_code || '—'}
                        </span>
                      </td>

                      {/* Subdivision */}
                      <td>{loc.location_code || '—'}</td>

                      {/* Status */}
                      <td>
                        <span className="ref-badge status-active">
                          {loc.status || 'AI'}
                        </span>
                      </td>

                      {/* Coordinates */}
                      <td>
                        <span style={{ fontSize: '0.8rem', color: '#64748B' }}>
                          {loc.latitude && loc.longitude
                            ? `${loc.latitude.toFixed(3)}, ${loc.longitude.toFixed(3)}`
                            : 'Standard Port'}
                        </span>
                      </td>

                      {/* Action */}
                      <td>
                        <button
                          type="button"
                          className="ref-btn-secondary"
                          style={{ padding: '0.25rem 0.55rem', fontSize: '0.75rem' }}
                          onClick={() => onSelectRecord(loc, 'UNLOCODE')}
                          data-testid={`btn-inspect-unlocode-${code}`}
                        >
                          <Eye size={13} />
                          <span>Inspect</span>
                        </button>
                      </td>
                    </tr>
                  );
                })
              )}
            </tbody>
          </table>
        </div>

        {/* ── 3. Pagination Controls ── */}
        <div className="ref-pagination">
          <div>
            Showing <strong>{locations.length}</strong> of <strong>{total}</strong> locations
          </div>
          <div className="ref-pagination-buttons">
            <button
              type="button"
              className="ref-page-btn"
              onClick={() => setPage((p) => Math.max(1, p - 1))}
              disabled={page <= 1 || isLoading}
              data-testid="btn-unlocations-prev-page"
            >
              Previous
            </button>
            <span style={{ margin: '0 0.5rem', fontWeight: 600 }}>
              Page {page} of {totalPages}
            </span>
            <button
              type="button"
              className="ref-page-btn"
              onClick={() => setPage((p) => Math.min(totalPages, p + 1))}
              disabled={page >= totalPages || isLoading}
              data-testid="btn-unlocations-next-page"
            >
              Next
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}

