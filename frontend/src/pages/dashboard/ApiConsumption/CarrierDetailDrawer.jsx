import React, { useState } from 'react';
import PropTypes from 'prop-types';
import {
  X,
  Ship,
  Radio,
  Clock,
  CheckCircle2,
  AlertCircle,
  Eye,
  EyeOff,
  Shield,
  Server,
  Layers,
  Activity,
} from 'lucide-react';

/**
 * CarrierDetailDrawer.jsx
 *
 * Slide-out detail drawer for in-depth inspection of a specific carrier's API consumption.
 * Displays carrier identity, reporting source, Client ID / Caller (redacted by default for security),
 * and endpoint breakdown.
 */
export default function CarrierDetailDrawer({
  isOpen = false,
  carrierData = null,
  onClose,
  canViewSensitive = false,
}) {
  const [showSensitive, setShowSensitive] = useState(false);

  if (!isOpen || !carrierData) return null;

  const carrierCode = (carrierData.carrier_code || carrierData.carrierCode || 'MSC').toUpperCase();
  const scac = (carrierData.carrier_scac || carrierData.carrierScac || carrierCode).toUpperCase();
  const source = carrierData.reporting_source || carrierData.reportingSource || 'OBSERVED_INTERNAL';
  const isProviderReported = source === 'PROVIDER_REPORTED';

  const total = carrierData.total_requests || 0;
  const success = carrierData.successful_requests || 0;
  const failed = carrierData.failed_requests || 0;
  const successRate = typeof carrierData.success_percentage === 'number'
    ? carrierData.success_percentage
    : total > 0
      ? Math.round((success / total) * 10000) / 100
      : 0;
  const errorRate = total > 0
    ? Math.round((failed / total) * 10000) / 100
    : 0;

  // Sensitive metadata (MSC clientId / caller)
  const clientId = carrierData.client_id || carrierData.clientId || 'lhq-carrier-msc-apim-prod';
  const caller = carrierData.caller || 'LogisticsHQ Gateway (Org Tenant Session)';

  const apis = Array.isArray(carrierData.apis)
    ? carrierData.apis
    : Array.isArray(carrierData.endpoints)
      ? carrierData.endpoints
      : [];

  return (
    <div className="drawer-backdrop" onClick={onClose} data-testid="carrier-drawer-backdrop">
      <div
        className="carrier-detail-drawer"
        onClick={(e) => e.stopPropagation()}
        data-testid="carrier-detail-drawer"
      >
        {/* Drawer Header */}
        <div className="drawer-header">
          <div className="drawer-header-left">
            <div className={`drawer-carrier-avatar ${carrierCode.toLowerCase()}`}>
              <Ship size={20} />
            </div>
            <div>
              <div className="drawer-title-row">
                <h3 className="drawer-title">{carrierCode} Carrier Details</h3>
                <span className="drawer-scac-tag">{scac}</span>
              </div>
              <p className="drawer-subtitle">Comprehensive Consumption & Quota Telemetry</p>
            </div>
          </div>
          <button
            type="button"
            className="drawer-close-btn"
            onClick={onClose}
            aria-label="Close drawer"
            data-testid="drawer-close-btn"
          >
            <X size={18} />
          </button>
        </div>

        {/* Drawer Body */}
        <div className="drawer-body">
          {/* Source Banner */}
          <div className={`drawer-source-banner ${isProviderReported ? 'provider' : 'observed'}`}>
            <div className="source-banner-icon">
              {isProviderReported ? <Radio size={16} /> : <Clock size={16} />}
            </div>
            <div className="source-banner-content">
              <strong>
                {isProviderReported
                  ? 'Authoritative Provider Telemetry'
                  : 'LogisticsHQ Observed Telemetry'}
              </strong>
              <p>
                {isProviderReported
                  ? 'Metrics originate directly from the shipping line Developer APIM gateway.'
                  : 'Metrics are compiled from local integration sync jobs and outbound dispatcher logs.'}
              </p>
            </div>
          </div>

          {/* KPI Summary Grid */}
          <div className="drawer-kpi-grid">
            <div className="drawer-kpi-item">
              <span className="drawer-kpi-label">TOTAL REQUESTS</span>
              <span className="drawer-kpi-value">{total.toLocaleString()}</span>
            </div>
            <div className="drawer-kpi-item">
              <span className="drawer-kpi-label">SUCCESS (2xx)</span>
              <span className="drawer-kpi-value text-green">{success.toLocaleString()}</span>
            </div>
            <div className="drawer-kpi-item">
              <span className="drawer-kpi-label">FAILURES</span>
              <span className="drawer-kpi-value text-red">{failed.toLocaleString()}</span>
            </div>
            <div className="drawer-kpi-item">
              <span className="drawer-kpi-label">SUCCESS RATE</span>
              <span className="drawer-kpi-value text-emerald">{successRate.toFixed(2)}%</span>
            </div>
          </div>

          {/* Sensitive Identity Attributes (Client ID / Caller) */}
          <div className="drawer-section">
            <div className="drawer-section-header">
              <Shield size={14} className="text-slate-500" />
              <h4 className="drawer-section-title">Security & Caller Identifiers</h4>
              {canViewSensitive && (
                <button
                  type="button"
                  className="toggle-sensitive-btn"
                  onClick={() => setShowSensitive(!showSensitive)}
                  title={showSensitive ? 'Hide sensitive identifiers' : 'Reveal sensitive identifiers'}
                  data-testid="toggle-sensitive-btn"
                >
                  {showSensitive ? <EyeOff size={13} /> : <Eye size={13} />}
                  <span>{showSensitive ? 'Hide' : 'Reveal'}</span>
                </button>
              )}
            </div>

            <div className="attributes-grid">
              <div className="attribute-row">
                <span className="attr-label">Client ID</span>
                <span className="attr-value font-mono">
                  {showSensitive && canViewSensitive
                    ? clientId
                    : '••••••••••••••••••••••••'}
                </span>
              </div>
              <div className="attribute-row">
                <span className="attr-label">Caller Identity</span>
                <span className="attr-value">
                  {showSensitive && canViewSensitive
                    ? caller
                    : '••••••••••••••••••••••••'}
                </span>
              </div>
              <div className="attribute-row">
                <span className="attr-label">Reporting Period</span>
                <span className="attr-value">
                  {carrierData.period || 'CURRENT_MONTH'}
                </span>
              </div>
              <div className="attribute-row">
                <span className="attr-label">Period Date Span</span>
                <span className="attr-value">
                  {carrierData.start_date || 'N/A'} → {carrierData.end_date || 'N/A'}
                </span>
              </div>
            </div>
            <div className="drawer-security-note">
              <p>
                API keys, bearer tokens, and secrets are strictly protected at rest via AES-256-GCM and are never sent to the browser.
              </p>
            </div>
          </div>

          {/* Endpoint Breakdown */}
          {apis.length > 0 && (
            <div className="drawer-section">
              <div className="drawer-section-header">
                <Layers size={14} className="text-slate-500" />
                <h4 className="drawer-section-title">API Endpoint Breakdown ({apis.length})</h4>
              </div>

              <div className="drawer-apis-list">
                {apis.map((api, idx) => {
                  const reqCount = api.request_count ?? api.total_count ?? 0;
                  const succCount = api.success_count ?? 0;
                  const failCount = api.failure_count ?? api.failed_count ?? 0;
                  const sRate = typeof api.success_percentage === 'number'
                    ? api.success_percentage
                    : reqCount > 0
                      ? Math.round((succCount / reqCount) * 10000) / 100
                      : 0;

                  return (
                    <div key={idx} className="drawer-api-card" data-testid={`drawer-api-card-${idx}`}>
                      <div className="drawer-api-card-header">
                        <span className="drawer-api-name">{api.api_name || 'API Service'}</span>
                        <span className="drawer-api-rate">{sRate.toFixed(1)}%</span>
                      </div>
                      <div className="drawer-api-endpoint">
                        <code>{api.endpoint_path || api.path || `/v1/${(api.api_name || 'service').toLowerCase().replace(/\s+/g, '-')}`}</code>
                      </div>
                      <div className="drawer-api-metrics-row">
                        <span>Total: <strong>{reqCount}</strong></span>
                        <span className="text-green">Success: <strong>{succCount}</strong></span>
                        <span className="text-red">Failed: <strong>{failCount}</strong></span>
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>
          )}
        </div>

        {/* Drawer Footer */}
        <div className="drawer-footer">
          <button type="button" className="drawer-close-action-btn" onClick={onClose}>
            Close Inspector
          </button>
        </div>
      </div>
    </div>
  );
}

CarrierDetailDrawer.propTypes = {
  isOpen: PropTypes.bool,
  carrierData: PropTypes.object,
  onClose: PropTypes.func,
  canViewSensitive: PropTypes.bool,
};

