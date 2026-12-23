import React, { useState, useEffect, useCallback } from 'react';
import {
  Search,
  Filter,
  RefreshCw,
  ChevronDown,
  ChevronRight,
  Eye,
  CheckCircle2,
  AlertTriangle,
  RotateCcw,
} from 'lucide-react';
import { mscReferentialService } from '../../../services/mscReferentialService';
import { useRBAC } from '../../../context/RBACContext';

/**
 * EquipmentActivitiesExplorer.jsx
 *
 * Dedicated search and inspection table for MSC Equipment Activity Codes.
 * Maps DCSA standard event classifications with legacy EDI status codes.
 */
export default function EquipmentActivitiesExplorer({ onSelectRecord }) {
  const { hasRole } = useRBAC();
  const canSync = hasRole('ADMIN') || hasRole('SUPER_ADMIN') || hasRole('CARRIER_MANAGER') || hasRole('OWNER');

  const [activities, setActivities] = useState([]);
  const [total, setTotal] = useState(0);
  const [page, setPage] = useState(1);
  const pageSize = 20;

  const [search, setSearch] = useState('');
  const [eventType, setEventType] = useState('');
  const [equipmentStatus, setEquipmentStatus] = useState('');

  const [isLoading, setIsLoading] = useState(false);
  const [error, setError] = useState(null);
  const [expandedRows, setExpandedRows] = useState(new Set());

  // Sync state
  const [isSyncing, setIsSyncing] = useState(false);
  const [syncFeedback, setSyncFeedback] = useState(null);

  const fetchActivities = useCallback(async (currentPage = 1) => {
    setIsLoading(true);
    setError(null);
    try {
      const offset = (currentPage - 1) * pageSize;
      const res = await mscReferentialService.getEquipmentActivities({
        search: search.trim(),
        eventType: eventType.trim(),
        equipmentStatus: equipmentStatus.trim(),
        limit: pageSize,
        offset,
      });
      setActivities(res.items || []);
      setTotal(res.total || 0);
    } catch (err) {
      console.error('Failed to fetch equipment activities:', err);
      setError(err?.message || 'Failed to load equipment activities from carrier database.');
    } finally {
      setIsLoading(false);
    }
  }, [search, eventType, equipmentStatus, pageSize]);

  // Load activities on query change
  useEffect(() => {
    fetchActivities(page);
  }, [fetchActivities, page]);

  const handleSearchSubmit = (e) => {
    e.preventDefault();
    setPage(1);
    fetchActivities(1);
  };

  const handleResetFilters = () => {
    setSearch('');
    setEventType('');
    setEquipmentStatus('');
    setPage(1);
  };

  const toggleRowExpansion = (id) => {
    const next = new Set(expandedRows);
    if (next.has(id)) {
      next.delete(id);
    } else {
      next.add(id);
    }
    setExpandedRows(next);
  };

  const handleTriggerSync = async () => {
    if (!canSync || isSyncing) return;
    setIsSyncing(true);
    setSyncFeedback(null);
    try {
      const res = await mscReferentialService.syncEquipmentActivities();
      setSyncFeedback({
        type: 'success',
        message: `Successfully synchronized ${res.recordCount || 0} equipment activities from MSC.`,
      });
      fetchActivities(1);
    } catch (err) {
      setSyncFeedback({
        type: 'error',
        message: err?.message || 'Administrative synchronization failed.',
      });
    } finally {
      setIsSyncing(false);
    }
  };

  const totalPages = Math.ceil(total / pageSize) || 1;

  return (
    <div className="ref-activities-explorer" data-testid="equipment-activities-explorer">
      {/* ── 1. Search & Filter Bar ── */}
      <form onSubmit={handleSearchSubmit} className="ref-filter-bar">
        <div className="ref-filter-group">
          {/* Keyword Search */}
          <div className="ref-search-box">
            <Search size={16} className="ref-search-icon" />
            <input
              type="text"
              className="ref-search-input"
              placeholder="Search by code or description..."
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              data-testid="input-activity-search"
            />
          </div>

          {/* Event Type Filter */}
          <select
            className="ref-select"
            value={eventType}
            onChange={(e) => { setEventType(e.target.value); setPage(1); }}
            data-testid="select-event-type"
          >
            <option value="">All Event Types</option>
            <option value="EQUIPMENT">EQUIPMENT</option>
            <option value="SHIPMENT">SHIPMENT</option>
            <option value="TRANSPORT">TRANSPORT</option>
          </select>

          {/* Equipment Status Filter */}
          <select
            className="ref-select"
            value={equipmentStatus}
            onChange={(e) => { setEquipmentStatus(e.target.value); setPage(1); }}
            data-testid="select-equipment-status"
          >
            <option value="">All Equipment Statuses</option>
            <option value="LADEN">LADEN</option>
            <option value="EMPTY">EMPTY</option>
          </select>

          {/* Reset Filters */}
          {(search || eventType || equipmentStatus) && (
            <button
              type="button"
              className="ref-btn-secondary"
              onClick={handleResetFilters}
              data-testid="btn-reset-activity-filters"
            >
              <RotateCcw size={14} />
              <span>Reset</span>
            </button>
          )}
        </div>

        {/* Sync Trigger Action */}
        <div className="ref-actions-group">
          {canSync && (
            <button
              type="button"
              className="ref-btn-primary"
              onClick={handleTriggerSync}
              disabled={isSyncing}
              data-testid="btn-sync-activities"
            >
              <RefreshCw size={14} className={isSyncing ? 'ref-loading-spinner' : ''} />
              <span>{isSyncing ? 'Syncing...' : 'Sync MSC Catalog'}</span>
            </button>
          )}
        </div>
      </form>

      {/* Sync Feedback Alert */}
      {syncFeedback && (
        <div className={`ref-alert-banner ${syncFeedback.type === 'success' ? 'success' : 'error'}`}>
          {syncFeedback.type === 'success' ? <CheckCircle2 size={16} /> : <AlertTriangle size={16} />}
          <span>{syncFeedback.message}</span>
        </div>
      )}

      {/* Error Banner */}
      {error && (
        <div className="ref-alert-banner error" data-testid="activities-error-banner">
          <AlertTriangle size={16} />
          <span>{error}</span>
        </div>
      )}

      {/* ── 2. Data Table ── */}
      <div className="ref-table-card">
        <div className="ref-table-container">
          <table className="ref-table" data-testid="activities-table">
            <thead>
              <tr>
                <th style={{ width: '40px' }} />
                <th>Code</th>
                <th>Activity Description</th>
                <th>DCSA Event Type</th>
                <th>Classifier</th>
                <th>Transport Mode</th>
                <th>Facility</th>
                <th>Equipment Status</th>
                <th>EDI Mappings</th>
                <th>Action</th>
              </tr>
            </thead>
            <tbody>
              {isLoading ? (
                <tr>
                  <td colSpan={10} style={{ textAlign: 'center', padding: '3rem' }}>
                    <div style={{ display: 'inline-flex', alignItems: 'center', gap: '0.5rem', color: '#64748B' }}>
                      <RefreshCw size={18} className="ref-loading-spinner" />
                      <span>Loading equipment activity codes...</span>
                    </div>
                  </td>
                </tr>
              ) : activities.length === 0 ? (
                <tr>
                  <td colSpan={10} style={{ textAlign: 'center', padding: '3rem' }}>
                    <div className="ref-empty-state">
                      <div className="ref-empty-icon">📦</div>
                      <h3>No equipment activities found</h3>
                      <p>Try modifying your search query or trigger a catalog sync.</p>
                    </div>
                  </td>
                </tr>
              ) : (
                activities.map((item) => {
                  const isExpanded = expandedRows.has(item.id);
                  const ediMappings = Array.isArray(item.edi_mappings) ? item.edi_mappings : [];

                  return (
                    <React.Fragment key={item.id}>
                      <tr className={isExpanded ? 'expanded-row' : ''} data-testid={`activity-row-${item.activity_code}`}>
                        {/* Expand Toggle */}
                        <td>
                          {ediMappings.length > 0 && (
                            <button
                              type="button"
                              style={{ background: 'none', border: 'none', cursor: 'pointer', color: '#64748B' }}
                              onClick={() => toggleRowExpansion(item.id)}
                              aria-label="Toggle EDI details"
                              data-testid={`toggle-expand-${item.activity_code}`}
                            >
                              {isExpanded ? <ChevronDown size={16} /> : <ChevronRight size={16} />}
                            </button>
                          )}
                        </td>

                        {/* Code */}
                        <td>
                          <span className="ref-code-pill" onClick={() => onSelectRecord(item, 'ACTIVITY')}>
                            {item.activity_code}
                          </span>
                        </td>

                        {/* Description */}
                        <td>
                          <div style={{ fontWeight: 600, color: '#0F172A' }}>{item.description}</div>
                          {item.glossary && (
                            <div style={{ fontSize: '0.78rem', color: '#64748B', marginTop: '0.2rem' }}>
                              {item.glossary}
                            </div>
                          )}
                        </td>

                        {/* DCSA Event Type */}
                        <td>
                          <span className="ref-badge event-equipment">
                            {item.event_type || 'EQUIPMENT'}
                          </span>
                        </td>

                        {/* Event Classifier */}
                        <td>
                          <span className={`ref-badge classifier-${(item.event_classifier || 'ACT').toLowerCase()}`}>
                            {item.event_classifier || 'ACT'}
                          </span>
                        </td>

                        {/* Transport Mode */}
                        <td>{item.transport_mode || 'VESSEL'}</td>

                        {/* Facility Type */}
                        <td>{item.facility_type || '—'}</td>

                        {/* Equipment Status */}
                        <td>
                          <span className={`ref-badge ${item.equipment_status === 'EMPTY' ? 'status-empty' : 'status-laden'}`}>
                            {item.equipment_status || 'LADEN'}
                          </span>
                        </td>

                        {/* EDI Mappings Count */}
                        <td>
                          {ediMappings.length > 0 ? (
                            <span
                              className="ref-code-pill"
                              style={{ fontSize: '0.75rem', background: '#EFF6FF', color: '#1E40AF' }}
                              onClick={() => toggleRowExpansion(item.id)}
                            >
                              {ediMappings.length} mapped
                            </span>
                          ) : (
                            <span style={{ color: '#94A3B8', fontSize: '0.8rem' }}>None</span>
                          )}
                        </td>

                        {/* Inspect Action */}
                        <td>
                          <button
                            type="button"
                            className="ref-btn-secondary"
                            style={{ padding: '0.25rem 0.55rem', fontSize: '0.75rem' }}
                            onClick={() => onSelectRecord(item, 'ACTIVITY')}
                            data-testid={`btn-inspect-${item.activity_code}`}
                          >
                            <Eye size={13} />
                            <span>Inspect</span>
                          </button>
                        </td>
                      </tr>

                      {/* Expandable Nested EDI Mappings */}
                      {isExpanded && ediMappings.length > 0 && (
                        <tr>
                          <td colSpan={10} style={{ padding: 0 }}>
                            <div className="ref-edi-panel" data-testid={`edi-panel-${item.activity_code}`}>
                              <span className="ref-edi-title">
                                Nested EDI Mappings for {item.activity_code}
                              </span>
                              <div className="ref-edi-grid">
                                {ediMappings.map((edi, idx) => (
                                  <div key={idx} className="ref-edi-card">
                                    {edi.ediStandard && (
                                      <div className="ref-edi-field">
                                        <span>Standard:</span>
                                        <strong style={{ color: '#2563EB' }}>{edi.ediStandard}</strong>
                                      </div>
                                    )}
                                    <div className="ref-edi-field">
                                      <span>Carrier Activity Code:</span>
                                      <strong>{edi.carrierEquipmentActivityCode || 'N/A'}</strong>
                                    </div>
                                    <div className="ref-edi-field">
                                      <span>Equipment Status:</span>
                                      <strong>{edi.equipmentStatusCode || 'N/A'}</strong>
                                    </div>
                                    <div className="ref-edi-field">
                                      <span>Shipment Status:</span>
                                      <strong>{edi.shipmentStatusCode || 'N/A'}</strong>
                                    </div>
                                  </div>
                                ))}
                              </div>
                            </div>
                          </td>
                        </tr>
                      )}
                    </React.Fragment>
                  );
                })
              )}
            </tbody>
          </table>
        </div>

        {/* ── 3. Pagination Controls ── */}
        <div className="ref-pagination">
          <div>
            Showing <strong>{activities.length}</strong> of <strong>{total}</strong> equipment activity codes
          </div>
          <div className="ref-pagination-buttons">
            <button
              type="button"
              className="ref-page-btn"
              onClick={() => setPage((p) => Math.max(1, p - 1))}
              disabled={page <= 1 || isLoading}
              data-testid="btn-activities-prev-page"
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
              data-testid="btn-activities-next-page"
            >
              Next
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}

