import React, { useState, useMemo } from 'react';
import PropTypes from 'prop-types';
import {
  Search,
  Filter,
  Layers,
  ChevronLeft,
  ChevronRight,
  Server,
  Zap,
} from 'lucide-react';

/**
 * ApiBreakdownTable.jsx
 *
 * Detailed per-endpoint and per-API breakdown table.
 * Supports searching by API name, carrier filtering, and environment filtering.
 */
export default function ApiBreakdownTable({
  items = [],
  isLoading = false,
  selectedCarrier = 'ALL',
}) {
  const [searchTerm, setSearchTerm] = useState('');
  const [envFilter, setEnvFilter] = useState('ALL');
  const [currentPage, setCurrentPage] = useState(1);
  const [pageSize, setPageSize] = useState(10);

  // Filter items based on carrier, search query, and environment
  const filteredItems = useMemo(() => {
    return items.filter((item) => {
      // Carrier match
      if (
        selectedCarrier !== 'ALL' &&
        item.carrier_code?.toUpperCase() !== selectedCarrier.toUpperCase()
      ) {
        return false;
      }

      // Environment match
      if (
        envFilter !== 'ALL' &&
        item.environment?.toUpperCase() !== envFilter.toUpperCase()
      ) {
        return false;
      }

      // Search term match
      if (searchTerm.trim() !== '') {
        const query = searchTerm.toLowerCase();
        const apiName = (item.api_name || '').toLowerCase();
        const path = (item.endpoint_path || '').toLowerCase();
        const carrier = (item.carrier_code || '').toLowerCase();
        return (
          apiName.includes(query) ||
          path.includes(query) ||
          carrier.includes(query)
        );
      }

      return true;
    });
  }, [items, selectedCarrier, envFilter, searchTerm]);

  // Pagination slicing
  const totalPages = Math.ceil(filteredItems.length / pageSize) || 1;
  const paginatedItems = useMemo(() => {
    const start = (currentPage - 1) * pageSize;
    return filteredItems.slice(start, start + pageSize);
  }, [filteredItems, currentPage, pageSize]);

  const handlePageChange = (newPage) => {
    if (newPage >= 1 && newPage <= totalPages) {
      setCurrentPage(newPage);
    }
  };

  if (isLoading) {
    return (
      <div className="consumption-table-card" data-testid="api-breakdown-loading">
        <div className="table-header-title">
          <h3>API-Level Consumption Breakdown</h3>
        </div>
        <div className="table-skeleton-rows">
          {[1, 2, 3, 4].map((i) => (
            <div key={i} className="skeleton-row" />
          ))}
        </div>
      </div>
    );
  }

  return (
    <div className="consumption-table-card" data-testid="api-breakdown-card">
      <div className="table-header-row flex-between">
        <div>
          <h3 className="table-title">API-Level Consumption Breakdown</h3>
          <p className="table-subtitle">
            Granular traffic, latency, and reliability metrics grouped by carrier and API service.
          </p>
        </div>

        {/* Search & Filter Toolbar */}
        <div className="breakdown-toolbar">
          <div className="search-input-wrapper">
            <Search size={14} className="search-icon" />
            <input
              type="text"
              className="search-input"
              placeholder="Search API or endpoint..."
              value={searchTerm}
              onChange={(e) => {
                setSearchTerm(e.target.value);
                setCurrentPage(1);
              }}
              data-testid="api-search-input"
            />
          </div>

          <div className="filter-select-wrapper">
            <Filter size={13} className="select-icon" />
            <select
              className="filter-select"
              value={envFilter}
              onChange={(e) => {
                setEnvFilter(e.target.value);
                setCurrentPage(1);
              }}
              data-testid="api-env-filter"
            >
              <option value="ALL">All Environments</option>
              <option value="PRODUCTION">Production</option>
              <option value="SANDBOX">Sandbox</option>
            </select>
          </div>
        </div>
      </div>

      {filteredItems.length === 0 ? (
        <div className="empty-breakdown-state" data-testid="api-breakdown-empty">
          <Layers size={32} />
          <h4>No API metrics match your filters</h4>
          <p>Try adjusting your search query, carrier selection, or environment filter.</p>
        </div>
      ) : (
        <>
          <div className="table-responsive">
            <table className="consumption-data-table">
              <thead>
                <tr>
                  <th>Carrier</th>
                  <th>API Name</th>
                  <th>Endpoint Path</th>
                  <th>Environment</th>
                  <th className="text-right">Requests</th>
                  <th className="text-right">Success</th>
                  <th className="text-right">Failure</th>
                  <th className="text-center">Success %</th>
                  <th className="text-right">Avg Latency</th>
                  <th className="text-center">Status</th>
                </tr>
              </thead>
              <tbody>
                {paginatedItems.map((item, index) => {
                  const carrier = (item.carrier_code || 'MSC').toUpperCase();
                  const total = item.request_count || 0;
                  const success = item.success_count || 0;
                  const failure = item.failure_count || 0;
                  const successRate = typeof item.success_percentage === 'number'
                    ? item.success_percentage
                    : total > 0
                      ? Math.round((success / total) * 10000) / 100
                      : 0;

                  const avgLatency = item.avg_latency_ms || 0;
                  const statusCode = item.last_status_code || 200;
                  const isOkStatus = statusCode >= 200 && statusCode < 300;

                  return (
                    <tr key={`${carrier}-${item.api_name}-${index}`} data-testid={`api-row-${index}`}>
                      {/* 1. Carrier */}
                      <td>
                        <span className={`carrier-tag-pill ${carrier.toLowerCase()}`}>
                          {carrier}
                        </span>
                      </td>

                      {/* 2. API Name */}
                      <td className="font-semibold text-slate-800">
                        {item.api_name || 'Standard API'}
                      </td>

                      {/* 3. Endpoint Path */}
                      <td>
                        <code className="endpoint-code">
                          {item.endpoint_path || '/v1/resource'}
                        </code>
                      </td>

                      {/* 4. Environment */}
                      <td>
                        <span className={`env-pill ${item.environment?.toLowerCase() === 'sandbox' ? 'sandbox' : 'prod'}`}>
                          {item.environment || 'PRODUCTION'}
                        </span>
                      </td>

                      {/* 5. Total Requests */}
                      <td className="text-right font-mono font-medium">
                        {total.toLocaleString()}
                      </td>

                      {/* 6. Success */}
                      <td className="text-right font-mono text-green">
                        {success.toLocaleString()}
                      </td>

                      {/* 7. Failure */}
                      <td className="text-right font-mono text-red">
                        {failure > 0 ? failure.toLocaleString() : '0'}
                      </td>

                      {/* 8. Success % */}
                      <td className="text-center">
                        <span className={`rate-badge ${successRate >= 95 ? 'success' : successRate >= 80 ? 'warning' : 'danger'}`}>
                          {successRate.toFixed(1)}%
                        </span>
                      </td>

                      {/* 9. Latency */}
                      <td className="text-right font-mono text-slate-600">
                        {avgLatency > 0 ? (
                          <span title={`p95: ${item.p95_latency_ms || avgLatency}ms`}>
                            {avgLatency} ms
                          </span>
                        ) : (
                          <span className="text-muted text-xs">—</span>
                        )}
                      </td>

                      {/* 10. Status */}
                      <td className="text-center">
                        <span className={`http-status-code ${isOkStatus ? 'ok' : 'err'}`}>
                          {statusCode}
                        </span>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>

          {/* Pagination Controls */}
          <div className="table-pagination-footer">
            <span className="pagination-info">
              Showing {(currentPage - 1) * pageSize + 1} to{' '}
              {Math.min(currentPage * pageSize, filteredItems.length)} of{' '}
              {filteredItems.length} APIs
            </span>

            <div className="pagination-buttons">
              <button
                type="button"
                className="pagination-btn"
                disabled={currentPage === 1}
                onClick={() => handlePageChange(currentPage - 1)}
                data-testid="pagination-prev"
              >
                <ChevronLeft size={14} />
                <span>Previous</span>
              </button>
              <span className="pagination-current-page">
                {currentPage} of {totalPages}
              </span>
              <button
                type="button"
                className="pagination-btn"
                disabled={currentPage === totalPages}
                onClick={() => handlePageChange(currentPage + 1)}
                data-testid="pagination-next"
              >
                <span>Next</span>
                <ChevronRight size={14} />
              </button>
            </div>
          </div>
        </>
      )}
    </div>
  );
}

ApiBreakdownTable.propTypes = {
  items: PropTypes.arrayOf(PropTypes.object),
  isLoading: PropTypes.bool,
  selectedCarrier: PropTypes.string,
};

