import React, { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import {
  X, FileText, Download, Trash2, ExternalLink, Calendar, HardDrive,
  ShieldCheck, AlertTriangle, Building, Truck, FileCode, CheckCircle2,
  Clock, PlusCircle, Printer, Lock, Edit3
} from 'lucide-react';
import api from '../../../services/api';
import { approvalsService } from '../../../services/approvalsService';
import { openStoredFile } from '../../../services/fileAccess';
import { statusGroup, statusLabel } from './documentStatus';
import { useRBAC } from '../../../context/RBACContext';

export default function DocumentDetailsModal({
  isOpen,
  onClose,
  document: doc,
  onDeleteSuccess,
  onRequestApprovalSuccess,
  onStatusChange,
  onEditSpecializedDoc
}) {
  const [isDeleting, setIsDeleting] = useState(false);
  const [showConfirmDelete, setShowConfirmDelete] = useState(false);
  const [requestingApproval, setRequestingApproval] = useState(false);
  const [approvalSuccessMsg, setApprovalSuccessMsg] = useState('');
  const [error, setError] = useState('');
  const [isDownloading, setIsDownloading] = useState(false);
  const [savingStatus, setSavingStatus] = useState('');
  const navigate = useNavigate();

  const { roleName, hasAnyRole } = useRBAC();
  const isForwarderStaff = !roleName || hasAnyRole(['SUPER_ADMIN', 'OPERATIONS_MANAGER', 'OPERATIONS', 'FORWARDER', 'PRICING_LEAD', 'ADMIN']);
  const isCustomerRole = roleName === 'SHIPPER' || roleName === 'CONSIGNEE' || roleName === 'CUSTOMER';

  if (!isOpen || !doc) return null;

  const fileName = doc.original_file_name || doc.file_name || `document-${doc.id}`;
  const group = statusGroup(doc);
  const canReview = !['DRAFT', 'ISSUED'].includes(String(doc.status || '').toUpperCase());
  const statusColor = group === 'VERIFIED' ? '#059669' : group === 'ATTENTION' ? '#DC2626' : '#D97706';
  const isMbl = doc.doc_type === 'MBL' || doc.file_name?.toLowerCase().includes('mbl') || doc.title?.toLowerCase().includes('master');
  const isMblRestricted = isMbl && isCustomerRole;

  const handleDownload = async () => {
    if (!doc || isMblRestricted) return;
    try {
      setIsDownloading(true);
      setError('');
      await openStoredFile(`/api/v1/documents/${doc.id}/download`, fileName, 'download');
    } catch (err) {
      console.error('Download failed:', err);
      setError(err?.message || 'The file could not be downloaded. Please try again.');
    } finally {
      setIsDownloading(false);
    }
  };

  const handleView = async () => {
    if (!doc || isMblRestricted) return;
    try {
      setError('');
      await openStoredFile(`/api/v1/documents/${doc.id}/download`, fileName, 'view');
    } catch (err) {
      console.error('View file failed:', err);
      setError(err?.message || 'The file could not be opened. Please try again.');
    }
  };

  const handleSetStatus = async (status) => {
    try {
      setSavingStatus(status);
      setError('');
      const res = await api.put(`/api/v1/documents/${doc.id}/status`, { status });
      const updated = res?.data || res;
      if (onStatusChange) onStatusChange({ ...doc, ...(updated && updated.id ? updated : {}), id: doc.id, status });
    } catch (err) {
      setError(err?.message || 'The status could not be saved. Please try again.');
    } finally {
      setSavingStatus('');
    }
  };

  const formatFileSize = (bytes) => {
    if (!bytes) return '—';
    const k = 1024;
    const sizes = ['B', 'KB', 'MB', 'GB'];
    const i = Math.floor(Math.log(bytes) / Math.log(k));
    return parseFloat((bytes / Math.pow(k, i)).toFixed(1)) + ' ' + sizes[i];
  };

  const handleDelete = async () => {
    try {
      setIsDeleting(true);
      setError('');
      await api.delete(`/api/v1/documents/${doc.id}`);
      if (onDeleteSuccess) {
        onDeleteSuccess(doc.id);
      }
      setShowConfirmDelete(false);
      onClose();
    } catch (err) {
      console.error('Delete document failed:', err);
      setError(err?.response?.data?.message || 'Failed to delete document. Please try again.');
    } finally {
      setIsDeleting(false);
    }
  };

  const handleRequestApproval = async () => {
    try {
      setRequestingApproval(true);
      setError('');
      setApprovalSuccessMsg('');

      const docName = doc.original_file_name || doc.file_name || `DOC-${doc.id}`;
      const parsedDocId = parseInt(doc.id, 10) || 0;
      const parsedShipmentId = parseInt(doc.shipment_id, 10) || 0;
      const parsedCustomerId = parseInt(doc.customer_id, 10) || 0;

      await approvalsService.createApproval({
        title: `${doc.doc_type || 'Document'} Approval - ${docName}`,
        category: 'DOCUMENTS',
        type: 'Document Approval',
        priority: 'HIGH',
        related_ref: `Document: ${docName}`,
        customer_name: doc.customer_name || '',
        document_id: parsedDocId,
        shipment_id: parsedShipmentId,
        customer_id: parsedCustomerId,
        description: `Compliance sign-off requested for document: ${docName} (${doc.doc_type || 'DOCUMENT'}).`,
      });

      setApprovalSuccessMsg('Approval request submitted successfully to Approval Center.');
      if (onRequestApprovalSuccess) {
        onRequestApprovalSuccess(doc.id);
      }
      setTimeout(() => setApprovalSuccessMsg(''), 4000);
    } catch (err) {
      console.error('Failed to request approval:', err);
      setError(err?.message || 'Failed to submit approval request.');
    } finally {
      setRequestingApproval(false);
    }
  };

  return (
    <div className="doc-upload-modal-overlay">
      <div className="doc-upload-modal-container" style={{ maxWidth: '620px' }}>
        {/* Header */}
        <div className="doc-upload-modal-header" style={{ background: '#F8FAFC' }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: 12 }}>
            <div style={{ width: 42, height: 42, borderRadius: 12, background: '#EFF6FF', border: '1px solid #BFDBFE', display: 'flex', alignItems: 'center', justifyContent: 'center', color: '#2563EB' }}>
              <FileText size={22} />
            </div>
            <div>
              <h3 style={{ margin: 0, fontSize: '1.1rem', fontWeight: 800, color: '#0F172A' }}>
                {doc.original_file_name || doc.file_name || `DOC-${doc.id}`}
              </h3>
              <div style={{ display: 'flex', alignItems: 'center', gap: 8, marginTop: 3 }}>
                <span className="doc-type-badge">{doc.doc_type}</span>
                <span style={{ fontSize: '0.76rem', color: '#64748B' }}>ID: #{doc.id}</span>
              </div>
            </div>
          </div>
          <button className="doc-upload-modal-close" onClick={onClose} disabled={isDeleting}>
            <X size={18} />
          </button>
        </div>

        {error && (
          <div className="doc-upload-modal-error">
            <AlertTriangle size={16} />
            <span>{error}</span>
          </div>
        )}

        {approvalSuccessMsg && (
          <div style={{ background: '#ECFDF5', border: '1px solid #A7F3D0', color: '#047857', padding: '10px 16px', margin: '16px 24px 0 24px', borderRadius: 8, display: 'flex', alignItems: 'center', gap: 8, fontSize: '0.84rem', fontWeight: 650 }}>
            <CheckCircle2 size={16} />
            <span>{approvalSuccessMsg}</span>
          </div>
        )}

        <div className="doc-upload-modal-body" style={{ gap: 20 }}>
          {/* CMA CGM & Carrier MBL Access Restriction Notice */}
          {isMblRestricted && (
            <div data-testid="mbl-access-restricted-banner" style={{ background: '#FEF2F2', border: '1px solid #FECACA', borderRadius: 10, padding: '12px 16px', display: 'flex', gap: 12, alignItems: 'flex-start', color: '#991B1B' }}>
              <Lock size={20} style={{ flexShrink: 0, marginTop: 2, color: '#DC2626' }} />
              <div>
                <div style={{ fontWeight: 750, fontSize: '0.86rem', color: '#991B1B' }}>
                  Access Restricted — CMA CGM & Ocean Carrier Confidentiality
                </div>
                <p style={{ margin: '4px 0 0 0', fontSize: '0.78rem', color: '#B91C1C', lineHeight: 1.45 }}>
                  The Master Bill of Lading (MBL) is an internal carrier-to-forwarder service contract containing proprietary buy-rates, routing agreements, and carrier booking covenants. Shippers and consignees must utilize their authorized <strong>House Bill of Lading (HBL)</strong> for shipment tracking, cargo release, and customs clearance.
                </p>
              </div>
            </div>
          )}

          {isMbl && isForwarderStaff && (
            <div style={{ background: '#EFF6FF', border: '1px solid #BFDBFE', borderRadius: 8, padding: '10px 14px', display: 'flex', alignItems: 'center', gap: 10, fontSize: '0.8rem', color: '#1E40AF', fontWeight: 650 }}>
              <ShieldCheck size={18} style={{ color: '#2563EB', flexShrink: 0 }} />
              <span>Carrier-Issued Master B/L Copy (Archived Reference). Forwarder Operations internal compliance view.</span>
            </div>
          )}

          {/* File Metadata Grid */}
          <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 12, background: '#F8FAFC', padding: 16, borderRadius: 12, border: '1px solid #F1F5F9' }}>
            <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
              <HardDrive size={16} style={{ color: '#64748B' }} />
              <div>
                <div style={{ fontSize: '0.72rem', color: '#64748B', fontWeight: 600 }}>File Size</div>
                <div style={{ fontSize: '0.84rem', fontWeight: 750, color: '#0F172A' }}>{formatFileSize(doc.file_size)}</div>
              </div>
            </div>

            <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
              <FileCode size={16} style={{ color: '#64748B' }} />
              <div>
                <div style={{ fontSize: '0.72rem', color: '#64748B', fontWeight: 600 }}>Format / MIME</div>
                <div style={{ fontSize: '0.84rem', fontWeight: 750, color: '#0F172A' }}>{doc.file_type || '—'}{doc.mime_type ? ` (${doc.mime_type})` : ''}</div>
              </div>
            </div>

            <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
              <Calendar size={16} style={{ color: '#64748B' }} />
              <div>
                <div style={{ fontSize: '0.72rem', color: '#64748B', fontWeight: 600 }}>Upload Date</div>
                <div style={{ fontSize: '0.84rem', fontWeight: 750, color: '#0F172A' }}>
                  {doc.created_at ? new Date(doc.created_at).toLocaleString() : '—'}
                </div>
              </div>
            </div>

            <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
              <ShieldCheck size={16} style={{ color: statusColor }} />
              <div>
                <div style={{ fontSize: '0.72rem', color: '#64748B', fontWeight: 600 }}>Review status</div>
                <div data-testid="doc-review-status" style={{ fontSize: '0.84rem', fontWeight: 750, color: statusColor, display: 'flex', alignItems: 'center', gap: 4 }}>
                  {group === 'VERIFIED' ? <CheckCircle2 size={13} /> : group === 'ATTENTION' ? <AlertTriangle size={13} /> : <Clock size={13} />} {statusLabel(doc.status)}
                </div>
              </div>
            </div>
          </div>

          {canReview && (
            <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 10, flexWrap: 'wrap', background: '#FFFFFF', border: '1px solid #E2E8F0', borderRadius: 12, padding: '12px 16px' }}>
              <div style={{ fontSize: '0.8rem', color: '#475569' }}>
                Checked this file? Mark it verified, or flag a problem so the team can fix it.
              </div>
              <div style={{ display: 'flex', gap: 8 }}>
                {group !== 'VERIFIED' && (
                  <button type="button" onClick={() => handleSetStatus('VERIFIED')} disabled={!!savingStatus}
                    style={{ background: '#ECFDF5', border: '1px solid #A7F3D0', color: '#047857', padding: '6px 12px', borderRadius: 8, fontSize: '0.78rem', fontWeight: 750, cursor: 'pointer', display: 'flex', alignItems: 'center', gap: 6 }}>
                    <CheckCircle2 size={14} /> {savingStatus === 'VERIFIED' ? 'Saving...' : 'Mark verified'}
                  </button>
                )}
                {group !== 'ATTENTION' && (
                  <button type="button" onClick={() => handleSetStatus('REQUIRES_ATTENTION')} disabled={!!savingStatus}
                    style={{ background: '#FEF2F2', border: '1px solid #FECACA', color: '#B91C1C', padding: '6px 12px', borderRadius: 8, fontSize: '0.78rem', fontWeight: 750, cursor: 'pointer', display: 'flex', alignItems: 'center', gap: 6 }}>
                    <AlertTriangle size={14} /> {savingStatus === 'REQUIRES_ATTENTION' ? 'Saving...' : 'Flag a problem'}
                  </button>
                )}
                {group !== 'PENDING' && (
                  <button type="button" onClick={() => handleSetStatus('PENDING_VERIFICATION')} disabled={!!savingStatus}
                    style={{ background: '#FFFFFF', border: '1px solid #CBD5E1', color: '#334155', padding: '6px 12px', borderRadius: 8, fontSize: '0.78rem', fontWeight: 700, cursor: 'pointer' }}>
                    {savingStatus === 'PENDING_VERIFICATION' ? 'Saving...' : 'Back to review'}
                  </button>
                )}
              </div>
            </div>
          )}

          {/* Linked Business Relationships & Approval Trigger */}
          <div style={{ background: '#FFFFFF', border: '1px solid #E2E8F0', borderRadius: 12, padding: 16 }}>
            <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: 12 }}>
              <h4 style={{ margin: 0, fontSize: '0.85rem', fontWeight: 800, color: '#334155' }}>
                Linked Business Context & Approvals
              </h4>
              <button
                type="button"
                onClick={() => { onClose(); navigate('/dashboard/approvals'); }}
                style={{ background: 'none', border: 'none', color: '#2563EB', fontSize: '0.76rem', fontWeight: 750, cursor: 'pointer', display: 'flex', alignItems: 'center', gap: 4 }}
              >
                Approval Center <ExternalLink size={12} />
              </button>
            </div>

            <div style={{ display: 'flex', flexDirection: 'column', gap: 10, fontSize: '0.82rem' }}>
              <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', padding: '8px 12px', background: '#F8FAFC', borderRadius: 8 }}>
                <span style={{ display: 'flex', alignItems: 'center', gap: 6, color: '#64748B', fontWeight: 600 }}>
                  <Truck size={15} /> Shipment
                </span>
                {doc.shipment_id ? (
                  <button
                    type="button"
                    onClick={() => { onClose(); navigate(`/dashboard/shipments/${doc.shipment_id}`); }}
                    style={{ background: 'none', border: 'none', color: '#2563EB', fontWeight: 750, cursor: 'pointer', display: 'flex', alignItems: 'center', gap: 4, padding: 0 }}
                  >
                    {doc.shipment_ref || `SH-${doc.shipment_id}`} <ExternalLink size={12} />
                  </button>
                ) : (
                  <span style={{ fontWeight: 750, color: '#94A3B8' }}>Not linked</span>
                )}
              </div>

              <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', padding: '8px 12px', background: '#F8FAFC', borderRadius: 8 }}>
                <span style={{ display: 'flex', alignItems: 'center', gap: 6, color: '#64748B', fontWeight: 600 }}>
                  <Building size={15} /> Customer
                </span>
                {doc.customer_id ? (
                  <button
                    type="button"
                    onClick={() => { onClose(); navigate(`/dashboard/customers/${doc.customer_id}`); }}
                    style={{ background: 'none', border: 'none', color: '#2563EB', fontWeight: 750, cursor: 'pointer', display: 'flex', alignItems: 'center', gap: 4, padding: 0 }}
                  >
                    {doc.customer_name || `Customer #${doc.customer_id}`} <ExternalLink size={12} />
                  </button>
                ) : (
                  <span style={{ fontWeight: 750, color: '#94A3B8' }}>Not linked</span>
                )}
              </div>
            </div>

            {/* Request Approval Button */}
            <div style={{ marginTop: 14, paddingTop: 12, borderTop: '1px solid #F1F5F9', display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
              <div style={{ fontSize: '0.78rem', color: '#64748B' }}>
                Need sign-off from compliance or operations manager?
              </div>
              <button
                type="button"
                onClick={handleRequestApproval}
                disabled={requestingApproval}
                style={{ background: '#FFFBEB', border: '1px solid #FDE68A', color: '#D97706', padding: '6px 12px', borderRadius: 8, fontSize: '0.78rem', fontWeight: 750, cursor: 'pointer', display: 'flex', alignItems: 'center', gap: 6 }}
              >
                <Clock size={14} /> {requestingApproval ? 'Submitting...' : 'Request Approval'}
              </button>
            </div>
          </div>

          {/* Delete Confirmation Step */}
          {showConfirmDelete ? (
            <div style={{ background: '#FEF2F2', border: '1px solid #FECACA', borderRadius: 12, padding: 14, display: 'flex', flexDirection: 'column', gap: 10 }}>
              <div style={{ fontSize: '0.84rem', fontWeight: 750, color: '#991B1B' }}>
                ⚠️ Are you sure you want to delete this document record?
              </div>
              <div style={{ fontSize: '0.78rem', color: '#B91C1C' }}>
                This will permanently remove the document from the compliance database.
              </div>
              <div style={{ display: 'flex', gap: 8, justifyContent: 'flex-end', marginTop: 4 }}>
                <button
                  type="button"
                  className="btn-cancel"
                  onClick={() => setShowConfirmDelete(false)}
                  disabled={isDeleting}
                >
                  Cancel
                </button>
                <button
                  type="button"
                  style={{ background: '#DC2626', color: '#FFFFFF', border: 'none', padding: '7px 14px', borderRadius: 8, fontSize: '0.82rem', fontWeight: 750, cursor: 'pointer' }}
                  onClick={handleDelete}
                  disabled={isDeleting}
                >
                  {isDeleting ? 'Deleting...' : 'Confirm Delete'}
                </button>
              </div>
            </div>
          ) : null}

          {/* Action Buttons */}
          <div className="doc-upload-modal-footer" style={{ borderTop: '1px solid #F1F5F9', paddingTop: 14, display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
            <button
              type="button"
              style={{ background: '#FEF2F2', border: '1px solid #FECACA', color: '#DC2626', padding: '8px 14px', borderRadius: 8, fontSize: '0.82rem', fontWeight: 700, cursor: 'pointer', display: 'flex', alignItems: 'center', gap: 6, marginRight: 'auto' }}
              onClick={() => setShowConfirmDelete(true)}
              disabled={showConfirmDelete || isDeleting}
            >
              <Trash2 size={15} /> Delete Document
            </button>

            {onEditSpecializedDoc && ['SHIPPING_INSTRUCTIONS', 'HBL', 'ARRIVAL_NOTICE', 'DELIVERY_ORDER'].includes(doc.doc_type) && (
              <button
                type="button"
                onClick={() => { onClose(); onEditSpecializedDoc(doc); }}
                style={{ background: '#EFF6FF', color: '#1D4ED8', border: '1px solid #BFDBFE', padding: '8px 14px', borderRadius: 8, fontSize: '0.82rem', fontWeight: 700, cursor: 'pointer', display: 'inline-flex', alignItems: 'center', gap: 6, marginRight: 8 }}
              >
                <Edit3 size={15} /> Edit / Review Draft
              </button>
            )}

            <button
              type="button"
              onClick={handleView}
              disabled={isMblRestricted}
              title={isMblRestricted ? 'Restricted under CMA CGM confidentiality' : 'View PDF'}
              style={{
                background: isMblRestricted ? '#F1F5F9' : '#FFFFFF',
                color: isMblRestricted ? '#94A3B8' : '#1E293B',
                border: '1px solid #CBD5E1',
                padding: '8px 16px',
                borderRadius: 8,
                fontSize: '0.82rem',
                fontWeight: 700,
                cursor: isMblRestricted ? 'not-allowed' : 'pointer',
                display: 'inline-flex',
                alignItems: 'center',
                gap: 6
              }}
            >
              {isMblRestricted ? <Lock size={15} /> : <Printer size={15} />} View file
            </button>

            <button
              type="button"
              onClick={handleDownload}
              disabled={isDownloading || isMblRestricted}
              title={isMblRestricted ? 'Restricted under CMA CGM confidentiality' : 'Download File'}
              style={{
                background: isMblRestricted ? '#94A3B8' : '#2563EB',
                color: '#FFFFFF',
                border: 'none',
                padding: '8px 18px',
                borderRadius: 8,
                fontSize: '0.82rem',
                fontWeight: 750,
                cursor: (isDownloading || isMblRestricted) ? 'not-allowed' : 'pointer',
                display: 'inline-flex',
                alignItems: 'center',
                gap: 6
              }}
            >
              {isMblRestricted ? <Lock size={16} /> : <Download size={16} />} {isDownloading ? 'Downloading...' : 'Download File'}
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
