import React, { useState } from 'react';
import {
  Layers,
  Ship,
  MapPin,
  Barcode,
  RefreshCw,
  CheckCircle2,
  Clock,
  AlertTriangle,
  ArrowRight,
  ShieldCheck,
  Search,
} from 'lucide-react';
import { useRBAC } from '../../../context/RBACContext';

/**
 * ReferentialOverviewTab.jsx
 *
 * Dashboard overview for MSC Referential datasets.
 * Displays aggregate counts, dataset sync health, and quick navigation.
 */
export default function ReferentialOverviewTab({
  stats = {},
  isLoading = false,
  onNavigateTab,
  onTriggerSync,
  isSyncing = false,
  syncResult = null,
}) {
  const { hasRole } = useRBAC();
  const canSync = hasRole('ADMIN') || hasRole('SUPER_ADMIN') || hasRole('CARRIER_MANAGER') || hasRole('OWNER');

  const {
    activitiesCount = 0,
    vesselsCount = 0,
    unlocodesCount = 0,
    hsCodesCount = 0,
    syncStatus = [],
  } = stats;

  const formatTime = (ts) => {
    if (!ts) return 'Never';
    try {
      return new Date(ts).toLocaleString();
    } catch {
      return ts;
    }
  };

  // Find sync metadata for each dataset or provide fallback
  const getDatasetSync = (type) => {
    if (!Array.isArray(syncStatus)) return null;
    return syncStatus.find((s) => s.dataset_type === type);
  };

  const actSync = getDatasetSync('EQUIPMENT_ACTIVITIES');
  const vesSync = getDatasetSync('VESSELS');
  const unSync = getDatasetSync('UNLOCATION_CODES');
  const hsSync = getDatasetSync('HARMONIZED_SYSTEM_CODES');

  return (
    <div className="ref-overview-tab" data-testid="ref-overview-tab">
      {/* ── 1. KPI Metric Cards ── */}
      <div className="ref-overview-grid">
        {/* Activities */}
        <div
          className="ref-metric-card"
          onClick={() => onNavigateTab('activities')}
          data-testid="metric-card-activities"
          role="button"
          tabIndex={0}
        >
          <div className="ref-metric-top">
            <div className="ref-metric-icon blue">
              <Layers size={22} />
            </div>
            <span className={`ref-metric-status ${actSync?.status === 'SUCCESS' ? 'synced' : 'pending'}`}>
              {actSync?.status || 'CACHED'}
            </span>
          </div>
          <div className="ref-metric-value">{isLoading ? '—' : activitiesCount}</div>
          <h3 className="ref-metric-title">Equipment Activity Codes</h3>
          <p className="ref-metric-desc">
            DCSA operational events, container lifecycle milestones, and EDI status codes.
          </p>
          <div className="ref-metric-footer">
            <span>Explore Activities</span>
            <ArrowRight size={14} />
          </div>
        </div>

        {/* Vessels */}
        <div
          className="ref-metric-card"
          onClick={() => onNavigateTab('vessels')}
          data-testid="metric-card-vessels"
          role="button"
          tabIndex={0}
        >
          <div className="ref-metric-top">
            <div className="ref-metric-icon indigo">
              <Ship size={22} />
            </div>
            <span className={`ref-metric-status ${vesSync?.status === 'SUCCESS' ? 'synced' : 'pending'}`}>
              {vesSync?.status || 'ACTIVE'}
            </span>
          </div>
          <div className="ref-metric-value">{isLoading ? '—' : vesselsCount}</div>
          <h3 className="ref-metric-title">Fleet Vessels</h3>
          <p className="ref-metric-desc">
            MSC container ship registry, IMO identifiers, flag states, and radio call signs.
          </p>
          <div className="ref-metric-footer">
            <span>Explore Fleet</span>
            <ArrowRight size={14} />
          </div>
        </div>

        {/* UN/LOCODEs */}
        <div
          className="ref-metric-card"
          onClick={() => onNavigateTab('unlocodes')}
          data-testid="metric-card-unlocodes"
          role="button"
          tabIndex={0}
        >
          <div className="ref-metric-top">
            <div className="ref-metric-icon emerald">
              <MapPin size={22} />
            </div>
            <span className={`ref-metric-status ${unSync?.status === 'SUCCESS' ? 'synced' : 'pending'}`}>
              {unSync?.status || 'GLOBAL'}
            </span>
          </div>
          <div className="ref-metric-value">{isLoading ? '—' : unlocodesCount}</div>
          <h3 className="ref-metric-title">UN Location Codes</h3>
          <p className="ref-metric-desc">
            UN/LOCODE port terminals, inland container depots, and geographic trade hubs.
          </p>
          <div className="ref-metric-footer">
            <span>Explore Ports</span>
            <ArrowRight size={14} />
          </div>
        </div>

        {/* HS Codes */}
        <div
          className="ref-metric-card"
          onClick={() => onNavigateTab('hscodes')}
          data-testid="metric-card-hscodes"
          role="button"
          tabIndex={0}
        >
          <div className="ref-metric-top">
            <div className="ref-metric-icon amber">
              <Barcode size={22} />
            </div>
            <span className={`ref-metric-status ${hsSync?.status === 'SUCCESS' ? 'synced' : 'pending'}`}>
              {hsSync?.status || 'WCO 2026'}
            </span>
          </div>
          <div className="ref-metric-value">{isLoading ? '—' : hsCodesCount}</div>
          <h3 className="ref-metric-title">Harmonized System Codes</h3>
          <p className="ref-metric-desc">
            6-digit international commodity tariff classifications for customs declaration.
          </p>
          <div className="ref-metric-footer">
            <span>Explore HS Codes</span>
            <ArrowRight size={14} />
          </div>
        </div>
      </div>

      {/* Sync result notification */}
      {syncResult && (
        <div className={`ref-alert-banner ${syncResult.status === 'SUCCESS' ? 'success' : 'error'}`}>
          {syncResult.status === 'SUCCESS' ? <CheckCircle2 size={18} /> : <AlertTriangle size={18} />}
          <span>{syncResult.message || `Synchronized ${syncResult.recordCount} records.`}</span>
        </div>
      )}

      {/* ── 2. Synchronization Health Section ── */}
      <div className="ref-sync-card">
        <div className="ref-card-header">
          <div>
            <h2 className="ref-card-title">
              <ShieldCheck size={20} color="#2563EB" />
              <span>Carrier Master Data Health & Synchronization</span>
            </h2>
            <p style={{ margin: '0.25rem 0 0 0', fontSize: '0.85rem', color: '#64748B' }}>
              Reference datasets are cached in-memory and persisted in relational database tables for resilient high-speed queries.
            </p>
          </div>

          <div style={{ display: 'flex', gap: '0.5rem', alignItems: 'center' }}>
            {canSync ? (
              <button
                type="button"
                className="ref-btn-primary"
                onClick={onTriggerSync}
                disabled={isSyncing}
                data-testid="ref-btn-trigger-sync"
              >
                <RefreshCw size={14} className={isSyncing ? 'ref-loading-spinner' : ''} />
                <span>{isSyncing ? 'Synchronizing MSC Data...' : 'Sync Activity Codes'}</span>
              </button>
            ) : (
              <span style={{ fontSize: '0.8rem', color: '#64748B', fontStyle: 'italic' }}>
                (Admin sync restricted)
              </span>
            )}
          </div>
        </div>

        {/* Sync Summary Table */}
        <div className="ref-table-container">
          <table className="ref-table" data-testid="ref-sync-table">
            <thead>
              <tr>
                <th>Dataset</th>
                <th>Standard Spec</th>
                <th>Sync Status</th>
                <th>Cached Records</th>
                <th>Last Synchronized</th>
                <th>Errors</th>
                <th>Action</th>
              </tr>
            </thead>
            <tbody>
              {/* Equipment Activities */}
              <tr>
                <td>
                  <strong>Equipment Activities</strong>
                </td>
                <td>DCSA Standard & EDI legacy</td>
                <td>
                  <span className={`ref-badge ${actSync?.status === 'SUCCESS' ? 'status-active' : 'classifier-act'}`}>
                    {actSync?.status || 'READY'}
                  </span>
                </td>
                <td>{activitiesCount}</td>
                <td>{formatTime(actSync?.last_synced_at)}</td>
                <td>{actSync?.last_error ? <span style={{ color: '#DC2626' }}>{actSync.last_error}</span> : 'None'}</td>
                <td>
                  <button
                    type="button"
                    className="ref-btn-secondary"
                    style={{ padding: '0.25rem 0.6rem', fontSize: '0.75rem' }}
                    onClick={() => onNavigateTab('activities')}
                  >
                    Inspect
                  </button>
                </td>
              </tr>

              {/* Vessels */}
              <tr>
                <td>
                  <strong>Fleet Vessels</strong>
                </td>
                <td>IMO 7-digit & Call Signs</td>
                <td>
                  <span className="ref-badge status-active">
                    {vesSync?.status || 'READY'}
                  </span>
                </td>
                <td>{vesselsCount}</td>
                <td>{formatTime(vesSync?.last_synced_at)}</td>
                <td>{vesSync?.last_error ? <span style={{ color: '#DC2626' }}>{vesSync.last_error}</span> : 'None'}</td>
                <td>
                  <button
                    type="button"
                    className="ref-btn-secondary"
                    style={{ padding: '0.25rem 0.6rem', fontSize: '0.75rem' }}
                    onClick={() => onNavigateTab('vessels')}
                  >
                    Inspect
                  </button>
                </td>
              </tr>

              {/* UN/LOCODEs */}
              <tr>
                <td>
                  <strong>UN/LOCODE Ports</strong>
                </td>
                <td>UNECE Trade Facilitation</td>
                <td>
                  <span className="ref-badge status-active">
                    {unSync?.status || 'READY'}
                  </span>
                </td>
                <td>{unlocodesCount}</td>
                <td>{formatTime(unSync?.last_synced_at)}</td>
                <td>{unSync?.last_error ? <span style={{ color: '#DC2626' }}>{unSync.last_error}</span> : 'None'}</td>
                <td>
                  <button
                    type="button"
                    className="ref-btn-secondary"
                    style={{ padding: '0.25rem 0.6rem', fontSize: '0.75rem' }}
                    onClick={() => onNavigateTab('unlocodes')}
                  >
                    Inspect
                  </button>
                </td>
              </tr>

              {/* Harmonized System */}
              <tr>
                <td>
                  <strong>Harmonized System Codes</strong>
                </td>
                <td>WCO 6-digit Tariff</td>
                <td>
                  <span className="ref-badge status-active">
                    {hsSync?.status || 'READY'}
                  </span>
                </td>
                <td>{hsCodesCount}</td>
                <td>{formatTime(hsSync?.last_synced_at)}</td>
                <td>{hsSync?.last_error ? <span style={{ color: '#DC2626' }}>{hsSync.last_error}</span> : 'None'}</td>
                <td>
                  <button
                    type="button"
                    className="ref-btn-secondary"
                    style={{ padding: '0.25rem 0.6rem', fontSize: '0.75rem' }}
                    onClick={() => onNavigateTab('hscodes')}
                  >
                    Inspect
                  </button>
                </td>
              </tr>
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
}

