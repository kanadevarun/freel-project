import React, { useState, useEffect, useCallback } from 'react';
import {
  Search,
  Barcode,
  Copy,
  Check,
  Eye,
  RefreshCw,
  AlertTriangle,
  RotateCcw,
} from 'lucide-react';
import { mscReferentialService } from '../../../services/mscReferentialService';

/**
 * HSCodesExplorer.jsx
 *
 * Searchable Harmonized System (HS) commodity tariff code directory.
 * Breaks down 6-digit classification into Chapter (2 digits) and Heading (4 digits).
 */
export default function HSCodesExplorer({ onSelectRecord }) {
  const [hsCodes, setHsCodes] = useState([]);
  const [total, setTotal] = useState(0);
  const [page, setPage] = useState(1);
  const pageSize = 20;

  const [search, setSearch] = useState('');
  const [liveLookup, setLiveLookup] = useState(false);
  const [copiedCode, setCopiedCode] = useState(null);

  const [isLoading, setIsLoading] = useState(false);
  const [error, setError] = useState(null);

  const fetchHSCodes = useCallback(async (currentPage = 1) => {
    setIsLoading(true);
    setError(null);
    try {
      const offset = (currentPage - 1) * pageSize;
      const cleanSearch = search.trim();
      const isPrefix = /^\d+$/.test(cleanSearch);

      const res = await mscReferentialService.searchHSCodes({
        search: isPrefix ? '' : cleanSearch,
        prefix: isPrefix ? cleanSearch : '',
        liveLookup,
        limit: pageSize,
        offset,
      });
      setHsCodes(res.items || []);
      setTotal(res.total || 0);
    } catch (err) {
      console.error('Failed to search Harmonized System codes:', err);
      setError(err?.message || 'Failed to search HS tariff commodity catalog.');
    } finally {
      setIsLoading(false);
    }
  }, [search, liveLookup, pageSize]);

  // Load HS codes on change
  useEffect(() => {
    fetchHSCodes(page);
  }, [fetchHSCodes, page]);

  const handleSearchSubmit = (e) => {
    e.preventDefault();
    setPage(1);
    fetchHSCodes(1);
  };

  const handleReset = () => {
    setSearch('');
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

  // Format HS code as XX.XX.XX or XXXXXX
  const formatHsCode = (code = '') => {
    if (code.length === 6) {
      return `${code.slice(0, 4)}.${code.slice(4)}`;
    }
    return code;
  };

  return (
    <div className="ref-hscodes-explorer" data-testid="hscodes-explorer">
      {/* ── 1. Search & Filter Bar ── */}
      <form onSubmit={handleSearchSubmit} className="ref-filter-bar">
        <div className="ref-filter-group">
          {/* Keyword or Prefix Search */}
          <div className="ref-search-box">
            <Search size={16} className="ref-search-icon" />
            <input
              type="text"
              className="ref-search-input"
              placeholder="Search by 2-6 digit HS code or goods description..."
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              data-testid="input-hscode-search"
            />
          </div>

          {/* Live Carrier Lookup Toggle */}
          <label className="ref-toggle-label" title="Query live MSC API if HS code is not cached locally">
            <input
              type="checkbox"
              checked={liveLookup}
              onChange={(e) => setLiveLookup(e.target.checked)}
              data-testid="toggle-live-hscode-lookup"
            />
            <span>Live MSC Lookup</span>
          </label>

          {/* Search Button */}
          <button type="submit" className="ref-btn-primary" data-testid="btn-submit-hscode-search">
            <Search size={14} />
            <span>Search</span>
          </button>

          {/* Reset */}
          {(search || liveLookup) && (
            <button type="button" className="ref-btn-secondary" onClick={handleReset} data-testid="btn-reset-hscode-search">
              <RotateCcw size={14} />
              <span>Reset</span>
            </button>
          )}
        </div>
      </form>

      {/* Error Banner */}
      {error && (
        <div className="ref-alert-banner error" data-testid="hscodes-error-banner">
          <AlertTriangle size={16} />
          <span>{error}</span>
        </div>
      )}

      {/* ── 2. Data Table ── */}
      <div className="ref-table-card">
        <div className="ref-table-container">
          <table className="ref-table" data-testid="hscodes-table">
            <thead>
              <tr>
                <th>HS Code</th>
                <th>Chapter (2d)</th>
                <th>Heading (4d)</th>
                <th>Commodity Description</th>
                <th>Status</th>
                <th>Action</th>
              </tr>
            </thead>
            <tbody>
              {isLoading ? (
                <tr>
                  <td colSpan={6} style={{ textAlign: 'center', padding: '3rem' }}>
                    <div style={{ display: 'inline-flex', alignItems: 'center', gap: '0.5rem', color: '#64748B' }}>
                      <RefreshCw size={18} className="ref-loading-spinner" />
                      <span>Loading Harmonized System codes...</span>
                    </div>
                  </td>
                </tr>
              ) : hsCodes.length === 0 ? (
                <tr>
                  <td colSpan={6} style={{ textAlign: 'center', padding: '3rem' }}>
                    <div className="ref-empty-state">
                      <div className="ref-empty-icon">🔢</div>
                      <h3>No Harmonized System codes found</h3>
                      <p>
                        {search
                          ? `No commodity codes found matching "${search}". Enable 'Live MSC Lookup' to query MSC directly.`
                          : 'Enter a 6-digit tariff code (e.g. 090121) or goods keyword above.'}
                      </p>
                    </div>
                  </td>
                </tr>
              ) : (
                hsCodes.map((item) => {
                  const rawCode = item.hs_code || '';
                  const formatted = formatHsCode(rawCode);
                  const isCopied = copiedCode === rawCode;
                  const chapter = rawCode.substring(0, 2) || '—';
                  const heading = rawCode.substring(0, 4) || '—';

                  return (
                    <tr key={item.id || rawCode} data-testid={`hscode-row-${rawCode}`}>
                      {/* Code with Copy Pill */}
                      <td>
                        <button
                          type="button"
                          className="ref-code-pill"
                          onClick={() => handleCopyCode(rawCode)}
                          title="Click to copy 6-digit HS code"
                          data-testid={`btn-copy-hscode-${rawCode}`}
                        >
                          <Barcode size={13} color="#D97706" />
                          <span>{formatted}</span>
                          {isCopied ? <Check size={12} color="#059669" /> : <Copy size={12} />}
                        </button>
                      </td>

                      {/* Chapter */}
                      <td>
                        <span className="ref-badge" style={{ background: '#FFFBEB', color: '#92400E', fontWeight: 700 }}>
                          Ch. {chapter}
                        </span>
                      </td>

                      {/* Heading */}
                      <td>
                        <span style={{ fontFamily: 'monospace', fontWeight: 600, color: '#475569' }}>
                          {heading}
                        </span>
                      </td>

                      {/* Description */}
                      <td>
                        <div style={{ fontWeight: 600, color: '#0F172A', maxWidth: '600px' }}>
                          {item.code_description || 'NO DESCRIPTION PROVIDED'}
                        </div>
                      </td>

                      {/* Status */}
                      <td>
                        <span className="ref-badge status-active">
                          {item.status || 'ACTIVE'}
                        </span>
                      </td>

                      {/* Inspect */}
                      <td>
                        <button
                          type="button"
                          className="ref-btn-secondary"
                          style={{ padding: '0.25rem 0.55rem', fontSize: '0.75rem' }}
                          onClick={() => onSelectRecord(item, 'HSCODE')}
                          data-testid={`btn-inspect-hscode-${rawCode}`}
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
            Showing <strong>{hsCodes.length}</strong> of <strong>{total}</strong> HS codes
          </div>
          <div className="ref-pagination-buttons">
            <button
              type="button"
              className="ref-page-btn"
              onClick={() => setPage((p) => Math.max(1, p - 1))}
              disabled={page <= 1 || isLoading}
              data-testid="btn-hscodes-prev-page"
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
              data-testid="btn-hscodes-next-page"
            >
              Next
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}

