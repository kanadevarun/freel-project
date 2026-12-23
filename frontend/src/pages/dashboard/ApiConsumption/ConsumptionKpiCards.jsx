import React from 'react';
import PropTypes from 'prop-types';
import {
  Activity,
  CheckCircle2,
  AlertTriangle,
  Percent,
  Layers,
  ArrowUpRight,
} from 'lucide-react';

/**
 * ConsumptionKpiCards.jsx
 *
 * Displays the 4 mandatory top KPI metric cards:
 *   1. Total API Requests
 *   2. Successful Requests
 *   3. Failed Requests
 *   4. Success Rate (% + Error %)
 *
 * Enforces real backend values only.
 */
export default function ConsumptionKpiCards({
  overview = {},
  isLoading = false,
  selectedPeriod = 'CURRENT_MONTH',
  selectedSource = 'ALL',
}) {
  const totalRequests = overview?.total_requests || 0;
  const successfulRequests = overview?.successful_requests || 0;
  const failedRequests = overview?.failed_requests || 0;
  const successPercentage = typeof overview?.success_percentage === 'number'
    ? overview.success_percentage
    : totalRequests > 0
      ? Math.round((successfulRequests / totalRequests) * 10000) / 100
      : 0;

  const errorPercentage = totalRequests > 0
    ? Math.round((failedRequests / totalRequests) * 10000) / 100
    : 0;

  if (isLoading) {
    return (
      <div className="consumption-kpi-grid" data-testid="consumption-kpi-loading">
        {[1, 2, 3, 4].map((i) => (
          <div key={i} className="consumption-kpi-card skeleton-card">
            <div className="skeleton-line skeleton-title" />
            <div className="skeleton-line skeleton-value" />
            <div className="skeleton-line skeleton-sub" />
          </div>
        ))}
      </div>
    );
  }

  return (
    <div className="consumption-kpi-grid" data-testid="consumption-kpi-grid">
      {/* 1. Total Requests */}
      <div className="consumption-kpi-card" data-testid="kpi-total-requests">
        <div className="kpi-header">
          <span className="kpi-label">TOTAL API REQUESTS</span>
          <div className="kpi-icon-badge blue">
            <Activity size={18} />
          </div>
        </div>
        <div className="kpi-value">{totalRequests.toLocaleString()}</div>
        <div className="kpi-footer">
          <span className="kpi-tag blue">
            <Layers size={12} />
            {overview?.carrier_count || 0} Carriers Monitored
          </span>
          <span className="kpi-period-label">{selectedPeriod.replace('_', ' ')}</span>
        </div>
      </div>

      {/* 2. Successful Requests */}
      <div className="consumption-kpi-card" data-testid="kpi-successful-requests">
        <div className="kpi-header">
          <span className="kpi-label">SUCCESSFUL REQUESTS</span>
          <div className="kpi-icon-badge green">
            <CheckCircle2 size={18} />
          </div>
        </div>
        <div className="kpi-value text-green">{successfulRequests.toLocaleString()}</div>
        <div className="kpi-footer">
          <span className="kpi-tag green">
            <ArrowUpRight size={12} />
            HTTP 2xx Successes
          </span>
          <span className="kpi-subtext">
            {totalRequests > 0 ? `${successPercentage}% of total` : '0%'}
          </span>
        </div>
      </div>

      {/* 3. Failed Requests */}
      <div className="consumption-kpi-card" data-testid="kpi-failed-requests">
        <div className="kpi-header">
          <span className="kpi-label">FAILED REQUESTS</span>
          <div className="kpi-icon-badge red">
            <AlertTriangle size={18} />
          </div>
        </div>
        <div className="kpi-value text-red">{failedRequests.toLocaleString()}</div>
        <div className="kpi-footer">
          <span className="kpi-tag red">HTTP 4xx / 5xx Errors</span>
          <span className="kpi-subtext">
            {totalRequests > 0 ? `${errorPercentage}% failure rate` : '0%'}
          </span>
        </div>
      </div>

      {/* 4. Success Rate */}
      <div className="consumption-kpi-card" data-testid="kpi-success-rate">
        <div className="kpi-header">
          <span className="kpi-label">SUCCESS RATE</span>
          <div className="kpi-icon-badge emerald">
            <Percent size={18} />
          </div>
        </div>
        <div className="kpi-value-row">
          <span className="kpi-value text-emerald">{successPercentage.toFixed(2)}%</span>
          {totalRequests > 0 && (
            <span className={`kpi-status-badge ${successPercentage >= 95 ? 'success' : successPercentage >= 80 ? 'warning' : 'danger'}`}>
              {successPercentage >= 95 ? 'Optimal' : successPercentage >= 80 ? 'Degraded' : 'Critical'}
            </span>
          )}
        </div>
        <div className="kpi-footer">
          <div className="kpi-progress-bar-container">
            <div
              className={`kpi-progress-bar-fill ${successPercentage >= 95 ? 'emerald' : successPercentage >= 80 ? 'amber' : 'red'}`}
              style={{ width: `${Math.min(Math.max(successPercentage, 0), 100)}%` }}
            />
          </div>
          <div className="kpi-footer-meta">
            <span className="kpi-subtext">Error: {errorPercentage.toFixed(2)}%</span>
            <span className="kpi-source-pill">
              {selectedSource === 'PROVIDER_REPORTED'
                ? 'Provider Reported'
                : selectedSource === 'OBSERVED_INTERNAL'
                  ? 'Observed Telemetry'
                  : 'Consolidated'}
            </span>
          </div>
        </div>
      </div>
    </div>
  );
}

ConsumptionKpiCards.propTypes = {
  overview: PropTypes.shape({
    total_requests: PropTypes.number,
    successful_requests: PropTypes.number,
    failed_requests: PropTypes.number,
    success_percentage: PropTypes.number,
    carrier_count: PropTypes.number,
  }),
  isLoading: PropTypes.bool,
  selectedPeriod: PropTypes.string,
  selectedSource: PropTypes.string,
};

