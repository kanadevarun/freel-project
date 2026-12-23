import React, { useState, useEffect } from 'react';
import {
  FileText,
  Clock,
  RotateCcw,
  Eye,
  CheckCircle2,
  AlertTriangle,
  AlertCircle,
  Ship,
  MapPin,
  ChevronLeft,
  ChevronRight,
  X
} from 'lucide-react';
import {
  mscJitService,
  formatTimestampWithTimezone,
  OPERATIONS_EVENT_TYPES,
  EVENT_CLASSIFIERS
} from '../../../services/mscJitService';

export default function JitSubmissionsHistory() {
  const [submissions, setSubmissions] = useState([]);
  const [totalCount, setTotalCount] = useState(0);
  const [limit] = useState(20);
  const [offset, setOffset] = useState(0);
  const [isLoading, setIsLoading] = useState(false);
  const [loadError, setLoadError] = useState(null);
  const [selectedSubmission, setSelectedSubmission] = useState(null);

  const fetchHistory = async (off = 0) => {
    setIsLoading(true);
    setLoadError(null);
    try {
      const res = await mscJitService.getSubmissions({ limit, offset: off });
      setSubmissions(res.items || []);
      setTotalCount(res.total || 0);
      setOffset(off);
    } catch (err) {
      console.error('Failed to load submission history:', err);
      setLoadError(err?.message || 'Failed to retrieve historical timestamp submissions.');
      setSubmissions([]);
    } finally {
      setIsLoading(false);
    }
  };

  useEffect(() => {
    fetchHistory(0);
  }, []);

  const handlePrevPage = () => {
    if (offset <= 0 || isLoading) return;
    const newOffset = Math.max(0, offset - limit);
    fetchHistory(newOffset);
  };

  const handleNextPage = () => {
    if (offset + limit >= totalCount || isLoading) return;
    fetchHistory(offset + limit);
  };

  const currentPage = Math.floor(offset / limit) + 1;
  const totalPages = Math.ceil(totalCount / limit) || 1;

  const renderStatusChip = (status) => {
    const s = String(status || '').toUpperCase();
    if (s === 'SUBMITTED') {
      return (
        <span className="status-chip submitted" data-testid="status-chip-submitted">
          <CheckCircle2 size={12} /> SUBMITTED
        </span>
      );
    }
    if (s === 'SUBMITTING') {
      return (
        <span className="status-chip submitting" data-testid="status-chip-submitting">
          <Clock size={12} /> SUBMITTING
        </span>
      );
    }
    if (s === 'AMBIGUOUS_TIMEOUT') {
      return (
        <span className="status-chip ambiguous" data-testid="status-chip-ambiguous">
          <AlertTriangle size={12} /> AMBIGUOUS TIMEOUT
        </span>
      );
    }
    return (
      <span className="status-chip failed" data-testid="status-chip-failed">
        <AlertCircle size={12} /> FAILED
      </span>
    );
  };

  return (
    <div className="jit-submissions-history" data-testid="jit-submissions-history">
      {/* ── Header Card ── */}
      <div className="jit-card" style={{ padding: 0 }}>
        <div style={{ padding: '16px 20px', borderBottom: '1px solid #E2E8F0', display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
          <div>
            <h2 className="jit-card-title" style={{ fontSize: 16 }}>
              <FileText size={18} /> Outbound Operational Timestamp Submissions
            </h2>
            <p className="jit-card-subtitle" style={{ marginTop: 2 }}>
              Immutable audit log of all JIT port call milestone events transmitted to MSC.
            </p>
          </div>
          <button
            type="button"
            className="btn-jit-secondary"
            onClick={() => fetchHistory(offset)}
            disabled={isLoading}
            data-testid="btn-refresh-history"
          >
            <RotateCcw size={14} style={{ animation: isLoading ? 'spin 1.5s linear infinite' : 'none' }} />
            <span>Refresh Audit Log</span>
          </button>
        </div>

        {/* ── Error Banner ── */}
        {loadError && (
          <div style={{ padding: 16 }}>
            <div className="jit-alert error">
              <AlertCircle size={18} style={{ flexShrink: 0 }} />
              <div>
                <div className="jit-alert-title">History Retrieval Error</div>
                <div>{loadError}</div>
              </div>
            </div>
          </div>
        )}

        {/* ── History Table ── */}
        {isLoading ? (
          <div className="jit-empty-state">
            <Clock size={32} className="jit-empty-icon" style={{ animation: 'spin 1.5s linear infinite' }} />
            <h3 className="jit-empty-title">Loading Submission Records</h3>
            <p className="jit-empty-desc">Querying tenant audit logs from database...</p>
          </div>
        ) : submissions.length === 0 ? (
          <div className="jit-empty-state" data-testid="jit-history-empty">
            <FileText size={32} className="jit-empty-icon" />
            <h3 className="jit-empty-title">No Timestamps Submitted Yet</h3>
            <p className="jit-empty-desc">
              Your organization has not yet transmitted any operational JIT timestamps to MSC. Use the "Submit Operational Timestamp" tab to transmit milestone updates.
            </p>
          </div>
        ) : (
          <div>
            <div className="jit-table-container" style={{ border: 'none', borderRadius: 0 }}>
              <table className="jit-table" data-testid="jit-submissions-table">
                <thead>
                  <tr>
                    <th>Audit ID</th>
                    <th>Submitted At</th>
                    <th>Status</th>
                    <th>Vessel (IMO)</th>
                    <th>Port</th>
                    <th>Milestone Type</th>
                    <th>Milestone Event Time</th>
                    <th>Gateway Code</th>
                    <th style={{ textAlign: 'right' }}>Actions</th>
                  </tr>
                </thead>
                <tbody>
                  {submissions.map((sub) => {
                    const timeInfo = formatTimestampWithTimezone(sub.created_at);
                    const eventTimeInfo = formatTimestampWithTimezone(sub.event_date_time);
                    const opInfo = OPERATIONS_EVENT_TYPES[sub.operations_event_type_code] || { label: sub.operations_event_type_code || '—' };
                    const clsInfo = EVENT_CLASSIFIERS[sub.event_classifier_code] || { label: sub.event_classifier_code || '—' };

                    return (
                      <tr key={sub.id} data-testid={`submission-row-${sub.id}`}>
                        <td className="mono" style={{ fontWeight: 700 }}>
                          #{sub.id}
                        </td>

                        <td>
                          <div style={{ fontSize: 13, fontWeight: 600 }}>{timeInfo.formatted}</div>
                          {timeInfo.timezone && <span className="tz-pill">{timeInfo.timezone}</span>}
                        </td>

                        <td>{renderStatusChip(sub.status)}</td>

                        <td>
                          <div style={{ fontWeight: 700 }}>{sub.vessel_name || 'Vessel'}</div>
                          <div className="mono" style={{ fontSize: 11, color: '#64748B' }}>
                            IMO {sub.vessel_imo_number}
                          </div>
                        </td>

                        <td>
                          <div style={{ fontWeight: 700, color: '#1E3A8A' }}>
                            {sub.un_location_code}
                          </div>
                          <div style={{ fontSize: 11, color: '#64748B' }}>
                            {sub.facility_type_code || 'Berth'}
                          </div>
                        </td>

                        <td>
                          <div style={{ fontWeight: 650 }}>{opInfo.label}</div>
                          <div style={{ fontSize: 11, color: '#64748B' }}>{clsInfo.label}</div>
                        </td>

                        <td>
                          <div style={{ fontSize: 12 }}>{eventTimeInfo.formatted}</div>
                          {eventTimeInfo.timezone && <span className="tz-pill">{eventTimeInfo.timezone}</span>}
                        </td>

                        <td>
                          <span className="mono" style={{ fontWeight: 650 }}>
                            {sub.provider_status_code ? `HTTP ${sub.provider_status_code}` : '—'}
                          </span>
                        </td>

                        <td style={{ textAlign: 'right' }}>
                          <button
                            type="button"
                            className="btn-jit-secondary"
                            style={{ padding: '4px 10px', fontSize: 12 }}
                            onClick={() => setSelectedSubmission(sub)}
                            data-testid={`btn-view-submission-${sub.id}`}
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
            <div style={{ padding: '14px 20px', borderTop: '1px solid #E2E8F0', display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
              <div style={{ fontSize: 13, color: '#64748B' }}>
                Showing {submissions.length} of {totalCount} records (Page {currentPage} of {totalPages})
              </div>

              <div style={{ display: 'flex', gap: 8 }}>
                <button
                  type="button"
                  className="btn-jit-secondary"
                  disabled={offset <= 0 || isLoading}
                  onClick={handlePrevPage}
                >
                  <ChevronLeft size={16} />
                  <span>Previous</span>
                </button>

                <button
                  type="button"
                  className="btn-jit-secondary"
                  disabled={offset + limit >= totalCount || isLoading}
                  onClick={handleNextPage}
                >
                  <span>Next</span>
                  <ChevronRight size={16} />
                </button>
              </div>
            </div>
          </div>
        )}
      </div>

      {/* ── Submission Detail Modal ── */}
      {selectedSubmission && (
        <div className="jit-modal-overlay" data-testid="submission-detail-modal" onClick={() => setSelectedSubmission(null)}>
          <div className="jit-modal-content" style={{ width: 560 }} onClick={(e) => e.stopPropagation()}>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', marginBottom: 16 }}>
              <div>
                <h3 className="jit-modal-title" style={{ margin: 0 }}>
                  Submission Audit Detail #{selectedSubmission.id}
                </h3>
                <span className="jit-modal-desc">
                  Recorded on {formatTimestampWithTimezone(selectedSubmission.created_at).formatted}
                </span>
              </div>
              <button
                type="button"
                className="jit-drawer-close"
                onClick={() => setSelectedSubmission(null)}
              >
                <X size={18} />
              </button>
            </div>

            <div className="jit-modal-summary">
              <div className="jit-modal-summary-row">
                <span style={{ color: '#64748B' }}>Execution Status:</span>
                <span>{renderStatusChip(selectedSubmission.status)}</span>
              </div>
              <div className="jit-modal-summary-row">
                <span style={{ color: '#64748B' }}>Carrier / Gateway:</span>
                <span>{selectedSubmission.carrier_code || 'MSC'} ({selectedSubmission.carrier_scac || 'MSCU'})</span>
              </div>
              <div className="jit-modal-summary-row">
                <span style={{ color: '#64748B' }}>Vessel IMO:</span>
                <span className="mono" style={{ fontWeight: 700 }}>
                  {selectedSubmission.vessel_imo_number} {selectedSubmission.vessel_name ? `(${selectedSubmission.vessel_name})` : ''}
                </span>
              </div>
              <div className="jit-modal-summary-row">
                <span style={{ color: '#64748B' }}>Port Location:</span>
                <span style={{ fontWeight: 700, color: '#1E3A8A' }}>
                  {selectedSubmission.un_location_code} ({selectedSubmission.facility_type_code || 'BRTH'})
                </span>
              </div>
              <div className="jit-modal-summary-row">
                <span style={{ color: '#64748B' }}>Operations Event:</span>
                <span style={{ fontWeight: 700 }}>
                  {selectedSubmission.operations_event_type_code} • {OPERATIONS_EVENT_TYPES[selectedSubmission.operations_event_type_code]?.label || ''}
                </span>
              </div>
              <div className="jit-modal-summary-row">
                <span style={{ color: '#64748B' }}>Classifier:</span>
                <span style={{ fontWeight: 700 }}>
                  {selectedSubmission.event_classifier_code} • {EVENT_CLASSIFIERS[selectedSubmission.event_classifier_code]?.label || ''}
                </span>
              </div>
              <div className="jit-modal-summary-row">
                <span style={{ color: '#64748B' }}>Milestone Event Time:</span>
                <span style={{ fontWeight: 700 }}>{selectedSubmission.event_date_time}</span>
              </div>
              {selectedSubmission.carrier_voyage_number && (
                <div className="jit-modal-summary-row">
                  <span style={{ color: '#64748B' }}>Voyage Number:</span>
                  <span>{selectedSubmission.carrier_voyage_number}</span>
                </div>
              )}
              {selectedSubmission.provider_status_code && (
                <div className="jit-modal-summary-row">
                  <span style={{ color: '#64748B' }}>Provider HTTP Status:</span>
                  <span className="mono" style={{ fontWeight: 700 }}>
                    {selectedSubmission.provider_status_code}
                  </span>
                </div>
              )}
              {selectedSubmission.error_message && (
                <div className="jit-modal-summary-row" style={{ flexDirection: 'column', alignItems: 'flex-start', gap: 4 }}>
                  <span style={{ color: '#DC2626', fontWeight: 650 }}>Error Information:</span>
                  <div style={{ color: '#991B1B', fontSize: 12, background: '#FEF2F2', padding: 8, borderRadius: 4, width: '100%', wordBreak: 'break-word' }}>
                    {selectedSubmission.error_message}
                  </div>
                </div>
              )}
            </div>

            <div className="jit-modal-actions">
              <button
                type="button"
                className="btn-jit-secondary"
                onClick={() => setSelectedSubmission(null)}
              >
                Close
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

