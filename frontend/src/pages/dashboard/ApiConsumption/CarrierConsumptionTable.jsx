import React from 'react';
import PropTypes from 'prop-types';
import {
  Ship,
  RefreshCw,
  ExternalLink,
  CheckCircle2,
  AlertCircle,
  Clock,
  HelpCircle,
  Radio,
} from 'lucide-react';

/**
 * CarrierConsumptionTable.jsx
 *
 * Carrier-wise consumption breakdown table.
 * Clearly separates Provider-Reported metrics from LogisticsHQ-Observed telemetry.
 */
export default function CarrierConsumptionTable({
  carriers = [],
  syncStatusMap = {},
  isSyncingMap = {},
  onTriggerSync,
  onInspectCarrier,
  isLoading = false,
  canSync = false,
}) {
  if (isLoading) {
    return (
      <div className="consumption-table-card" data-testid="carrier-table-loading">
        <div className="table-header-title">
          <h3>Carrier-Wise Consumption & Quota Telemetry</h3>
        </div>
        <div className="table-skeleton-rows">
          {[1, 2, 3].map((i) => (
            <div key={i} className="skeleton-row" />
          ))}
        </div>
      </div>
    );
  }

  if (!carriers || carriers.length === 0) {
    return (
      <div className="consumption-table-card empty" data-testid="carrier-table-empty">
        <div className="empty-state-icon">
          <Ship size={36} />
        </div>
        <h4>No Carrier Consumption Data Available</h4>
        <p>No active carrier consumption snapshots were found for the selected period.</p>
      </div>
    );
  }

  return (
    <div className="consumption-table-card" data-testid="carrier-consumption-table">
      <div className="table-header-row">
        <div>
          <h3 className="table-title">Carrier-Wise Consumption & Quota Telemetry</h3>
          <p className="table-subtitle">
            Monitored shipping line API calls, quota usage, and upstream sync health.
          </p>
        </div>
      </div>

      <div className="table-responsive">
        <table className="consumption-data-table">
          <thead>
            <tr>
              <th>Carrier</th>
              <th>Reporting Source</th>
              <th className="text-right">Total Requests</th>
              <th className="text-right">Successful</th>
              <th className="text-right">Failed</th>
              <th className="text-center">Success Rate</th>
              <th className="text-center">Sync Health</th>
              <th>Last Synced</th>
              <th className="text-right">Actions</th>
            </tr>
          </thead>
          <tbody>
            {carriers.map((c) => {
              const carrierCode = (c.carrier_code || c.carrierCode || '').toUpperCase();
              const scac = (c.carrier_scac || c.carrierScac || carrierCode).toUpperCase();
              const source = c.reporting_source || c.reportingSource || 'OBSERVED_INTERNAL';
              const isProviderReported = source === 'PROVIDER_REPORTED';

              const total = c.total_requests || 0;
              const success = c.successful_requests || 0;
              const failed = c.failed_requests || 0;
              const successRate = typeof c.success_percentage === 'number'
                ? c.success_percentage
                : total > 0
                  ? Math.round((success / total) * 10000) / 100
                  : 0;

              const syncMeta = syncStatusMap[carrierCode] || {};
              const isSyncing = Boolean(isSyncingMap[carrierCode]);
              const syncStatus = isSyncing ? 'SYNCING' : (syncMeta.status || 'SUCCESS');
              const lastSynced = syncMeta.last_synced_at
                ? new Date(syncMeta.last_synced_at).toLocaleString()
                : 'Recent snapshot';

              return (
                <tr key={`${carrierCode}-${source}`} data-testid={`carrier-row-${carrierCode.toLowerCase()}`}>
                  {/* 1. Carrier Identity */}
                  <td>
                    <div className="carrier-identity-cell">
                      <div className={`carrier-avatar ${carrierCode.toLowerCase()}`}>
                        {carrierCode.substring(0, 3)}
                      </div>
                      <div className="carrier-names">
                        <span className="carrier-code-text">{carrierCode}</span>
                        <span className="carrier-scac-badge">{scac}</span>
                      </div>
                    </div>
                  </td>

                  {/* 2. Reporting Source */}
                  <td>
                    <div className="source-badge-cell">
                      {isProviderReported ? (
                        <span className="source-badge provider" title="Official Developer Portal APIM statistics provided by carrier">
                          <Radio size={12} className="pulse-icon" />
                          Provider Reported
                        </span>
                      ) : (
                        <span className="source-badge observed" title="Observed internal HTTP traffic and sync executions in LogisticsHQ">
                          <Clock size={12} />
                          LogisticsHQ Observed
                        </span>
                      )}
                    </div>
                  </td>

                  {/* 3. Total Requests */}
                  <td className="text-right font-mono font-medium">
                    {total.toLocaleString()}
                  </td>

                  {/* 4. Successful */}
                  <td className="text-right font-mono text-green font-medium">
                    {success.toLocaleString()}
                  </td>

                  {/* 5. Failed */}
                  <td className="text-right font-mono text-red font-medium">
                    {failed > 0 ? failed.toLocaleString() : '0'}
                  </td>

                  {/* 6. Success Rate */}
                  <td className="text-center">
                    <div className="success-rate-cell">
                      <div className="rate-text">
                        <span className="rate-number">{successRate.toFixed(1)}%</span>
                      </div>
                      <div className="mini-progress-track">
                        <div
                          className={`mini-progress-bar ${successRate >= 95 ? 'emerald' : successRate >= 80 ? 'amber' : 'red'}`}
                          style={{ width: `${Math.min(Math.max(successRate, 0), 100)}%` }}
                        />
                      </div>
                    </div>
                  </td>

                  {/* 7. Sync Health */}
                  <td className="text-center">
                    <span className={`sync-health-pill ${syncStatus.toLowerCase()}`}>
                      {syncStatus === 'SYNCING' && <RefreshCw size={11} className="spin" />}
                      {syncStatus === 'SUCCESS' && <CheckCircle2 size={11} />}
                      {syncStatus === 'FAILED' && <AlertCircle size={11} />}
                      {syncStatus}
                    </span>
                  </td>

                  {/* 8. Last Synced */}
                  <td className="text-muted text-xs">
                    {lastSynced}
                  </td>

                  {/* 9. Actions */}
                  <td className="text-right">
                    <div className="table-actions-row">
                      {canSync && (
                        <button
                          type="button"
                          className="action-btn-sync"
                          disabled={isSyncing}
                          onClick={() => onTriggerSync(carrierCode)}
                          title={`Sync fresh consumption metrics for ${carrierCode}`}
                          data-testid={`sync-btn-${carrierCode.toLowerCase()}`}
                        >
                          <RefreshCw size={13} className={isSyncing ? 'spin' : ''} />
                          <span>{isSyncing ? 'Syncing...' : 'Sync'}</span>
                        </button>
                      )}
                      <button
                        type="button"
                        className="action-btn-inspect"
                        onClick={() => onInspectCarrier(c)}
                        title={`View detailed endpoint breakdown for ${carrierCode}`}
                        data-testid={`inspect-btn-${carrierCode.toLowerCase()}`}
                      >
                        <ExternalLink size={13} />
                        <span>Inspect</span>
                      </button>
                    </div>
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>

      <div className="table-footnote-row">
        <div className="footnote-item">
          <HelpCircle size={13} />
          <span>
            <strong>Provider Reported:</strong> Carrier APIM portal authoritative quota metrics (MSC).
          </span>
        </div>
        <div className="footnote-item">
          <span>
            <strong>LogisticsHQ Observed:</strong> Internal sync engine and webhook telemetry for shipping lines without external reporting gateways.
          </span>
        </div>
      </div>
    </div>
  );
}

CarrierConsumptionTable.propTypes = {
  carriers: PropTypes.arrayOf(PropTypes.object),
  syncStatusMap: PropTypes.object,
  isSyncingMap: PropTypes.object,
  onTriggerSync: PropTypes.func,
  onInspectCarrier: PropTypes.func,
  isLoading: PropTypes.bool,
  canSync: PropTypes.bool,
};

