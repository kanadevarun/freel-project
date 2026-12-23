import React, { useState, useEffect, useCallback } from 'react';
import {
  Search,
  Ship,
  Copy,
  Check,
  Eye,
  RefreshCw,
  AlertTriangle,
  RotateCcw,
  Radio,
} from 'lucide-react';
import { mscReferentialService } from '../../../services/mscReferentialService';

/**
 * VesselsExplorer.jsx
 *
 * Searchable vessel fleet explorer for MSC carrier integration.
 * Displays IMO numbers, radio call signs, flag states, and fleet status.
 */
export default function VesselsExplorer({ onSelectRecord }) {
  const [vessels, setVessels] = useState([]);
  const [total, setTotal] = useState(0);
  const [page, setPage] = useState(1);
  const pageSize = 20;

  const [search, setSearch] = useState('');
  const [liveLookup, setLiveLookup] = useState(false);
  const [copiedImo, setCopiedImo] = useState(null);

  const [isLoading, setIsLoading] = useState(false);
  const [error, setError] = useState(null);

  const fetchVessels = useCallback(async (currentPage = 1) => {
    setIsLoading(true);
    setError(null);
    try {
      const offset = (currentPage - 1) * pageSize;
      const res = await mscReferentialService.searchVessels({
        search: search.trim(),
        liveLookup,
        limit: pageSize,
        offset,
      });
      setVessels(res.items || []);
      setTotal(res.total || 0);
    } catch (err) {
      console.error('Failed to search vessels:', err);
      setError(err?.message || 'Failed to search MSC vessel fleet catalog.');
    } finally {
      setIsLoading(false);
    }
  }, [search, liveLookup, pageSize]);

  // Load vessels on change
  useEffect(() => {
    fetchVessels(page);
  }, [fetchVessels, page]);

  const handleSearchSubmit = (e) => {
    e.preventDefault();
    setPage(1);
    fetchVessels(1);
  };

  const handleReset = () => {
    setSearch('');
    setLiveLookup(false);
    setPage(1);
  };

  const handleCopyImo = (imo) => {
    try {
      navigator.clipboard.writeText(imo);
      setCopiedImo(imo);
      setTimeout(() => setCopiedImo(null), 2000);
    } catch (err) {
      console.warn('Clipboard copy failed:', err);
    }
  };

  const totalPages = Math.ceil(total / pageSize) || 1;

  return (
    <div className="ref-vessels-explorer" data-testid="vessels-explorer">
      {/* ── 1. Search & Filter Bar ── */}
      <form onSubmit={handleSearchSubmit} className="ref-filter-bar">
        <div className="ref-filter-group">
          {/* Keyword Search */}
          <div className="ref-search-box">
            <Search size={16} className="ref-search-icon" />
            <input
              type="text"
              className="ref-search-input"
              placeholder="Search by vessel name, 7-digit IMO, or call sign..."
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              data-testid="input-vessel-search"
            />
          </div>

          {/* Live Carrier Lookup Toggle */}
          <label className="ref-toggle-label" title="Query live MSC API if vessel is not cached locally">
            <input
              type="checkbox"
              checked={liveLookup}
              onChange={(e) => setLiveLookup(e.target.checked)}
              data-testid="toggle-live-vessel-lookup"
            />
            <span>Live MSC Lookup</span>
          </label>

          {/* Search Action */}
          <button type="submit" className="ref-btn-primary" data-testid="btn-submit-vessel-search">
            <Search size={14} />
            <span>Search</span>
          </button>

          {/* Reset */}
          {(search || liveLookup) && (
            <button type="button" className="ref-btn-secondary" onClick={handleReset} data-testid="btn-reset-vessel-search">
              <RotateCcw size={14} />
              <span>Reset</span>
            </button>
          )}
        </div>
      </form>

      {/* Error Banner */}
      {error && (
        <div className="ref-alert-banner error" data-testid="vessels-error-banner">
          <AlertTriangle size={16} />
          <span>{error}</span>
        </div>
      )}

      {/* ── 2. Data Table ── */}
      <div className="ref-table-card">
        <div className="ref-table-container">
          <table className="ref-table" data-testid="vessels-table">
            <thead>
              <tr>
                <th>Vessel Name</th>
                <th>IMO Number</th>
                <th>Call Sign</th>
                <th>Flag State</th>
                <th>Status</th>
                <th>Carrier</th>
                <th>Action</th>
              </tr>
            </thead>
            <tbody>
              {isLoading ? (
                <tr>
                  <td colSpan={7} style={{ textAlign: 'center', padding: '3rem' }}>
                    <div style={{ display: 'inline-flex', alignItems: 'center', gap: '0.5rem', color: '#64748B' }}>
                      <RefreshCw size={18} className="ref-loading-spinner" />
                      <span>Searching vessel fleet records...</span>
                    </div>
                  </td>
                </tr>
              ) : vessels.length === 0 ? (
                <tr>
                  <td colSpan={7} style={{ textAlign: 'center', padding: '3rem' }}>
                    <div className="ref-empty-state">
                      <div className="ref-empty-icon">🚢</div>
                      <h3>No vessels found</h3>
                      <p>
                        {search
                          ? `No vessels matching "${search}". Enable 'Live MSC Lookup' to query MSC directly.`
                          : 'Enter a vessel name or IMO number above to search the fleet registry.'}
                      </p>
                    </div>
                  </td>
                </tr>
              ) : (
                vessels.map((v) => {
                  const imo = v.vessel_imo_number || 'N/A';
                  const isCopied = copiedImo === imo;

                  return (
                    <tr key={v.id || imo} data-testid={`vessel-row-${imo}`}>
                      {/* Name */}
                      <td>
                        <div style={{ fontWeight: 700, color: '#0F172A', display: 'flex', alignItems: 'center', gap: '0.45rem' }}>
                          <Ship size={16} color="#4F46E5" />
                          <span>{v.vessel_name || 'UNKNOWN VESSEL'}</span>
                        </div>
                      </td>

                      {/* IMO Number with Copy Pill */}
                      <td>
                        <button
                          type="button"
                          className="ref-code-pill"
                          onClick={() => handleCopyImo(imo)}
                          title="Click to copy IMO"
                          data-testid={`btn-copy-imo-${imo}`}
                        >
                          <span>{imo}</span>
                          {isCopied ? <Check size={12} color="#059669" /> : <Copy size={12} />}
                        </button>
                      </td>

                      {/* Call Sign */}
                      <td>
                        <span style={{ fontFamily: 'monospace', fontWeight: 600 }}>
                          {v.vessel_call_sign || '—'}
                        </span>
                      </td>

                      {/* Flag Code */}
                      <td>
                        <span className="ref-badge" style={{ background: '#F1F5F9', color: '#1E293B', fontWeight: 700 }}>
                          {v.vessel_flag || '—'}
                        </span>
                      </td>

                      {/* Status */}
                      <td>
                        <span className="ref-badge status-active">
                          {v.status || 'ACTIVE'}
                        </span>
                      </td>

                      {/* Carrier */}
                      <td>{v.carrier_code || 'MSC'}</td>

                      {/* Details */}
                      <td>
                        <button
                          type="button"
                          className="ref-btn-secondary"
                          style={{ padding: '0.25rem 0.55rem', fontSize: '0.75rem' }}
                          onClick={() => onSelectRecord(v, 'VESSEL')}
                          data-testid={`btn-inspect-vessel-${imo}`}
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
            Showing <strong>{vessels.length}</strong> of <strong>{total}</strong> vessels
          </div>
          <div className="ref-pagination-buttons">
            <button
              type="button"
              className="ref-page-btn"
              onClick={() => setPage((p) => Math.max(1, p - 1))}
              disabled={page <= 1 || isLoading}
              data-testid="btn-vessels-prev-page"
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
              data-testid="btn-vessels-next-page"
            >
              Next
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}

