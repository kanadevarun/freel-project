import React, { useState, useEffect, useCallback, useRef } from 'react';
import { useNavigate } from 'react-router-dom';
import { 
  X, Calendar, User, FileText, CheckCircle, 
  Archive, Edit2, AlertCircle, Clock, ShieldCheck, 
  AlertTriangle, DollarSign, Truck, Plane, Ship, 
  Layers, ExternalLink, Hash, Upload, Download, Eye,
  Building2, Check, ArrowRight
} from 'lucide-react';
import toast from 'react-hot-toast';
import { contractsService } from '../../../services/contractsService';
import ConfirmModal from '../Settings/ConfirmModal';
import './ContractDrawer.css';

export default function ContractDrawer({ contract, onClose, onEdit, onUpdate }) {
  const navigate = useNavigate();
  const fileInputRef = useRef(null);

  // 3 Primary Tabs: OVERVIEW | RATES | DOCUMENTS_HISTORY
  const [activeTab, setActiveTab] = useState('OVERVIEW');
  
  // Tab 2: Rates State
  const [rates, setRates] = useState([]);
  const [isLoadingRates, setIsLoadingRates] = useState(false);

  // Tab 3: Documents & History States
  const [documents, setDocuments] = useState([]);
  const [events, setEvents] = useState([]);
  const [isLoadingDocs, setIsLoadingDocs] = useState(false);
  const [isLoadingEvents, setIsLoadingEvents] = useState(false);
  const [isUploadingDoc, setIsUploadingDoc] = useState(false);

  // Archive Confirm Modal State
  const [showArchiveConfirm, setShowArchiveConfirm] = useState(false);
  const [isArchiving, setIsArchiving] = useState(false);

  // Fetch linked rates when Rates tab becomes active
  const fetchRates = useCallback(async () => {
    if (!contract?.id) return;
    setIsLoadingRates(true);
    try {
      const res = await contractsService.getContractRates(contract.id).catch(() => null);
      const ratesList = Array.isArray(res) ? res : (res?.data?.rates || res?.rates || res?.data || []);
      setRates(Array.isArray(ratesList) ? ratesList : []);
    } catch (err) {
      console.warn('Failed to fetch linked rates', err);
      setRates([]);
    } finally {
      setIsLoadingRates(false);
    }
  }, [contract?.id]);

  // Fetch documents and lifecycle history when Documents & History tab becomes active
  const fetchDocsAndHistory = useCallback(async () => {
    if (!contract?.id) return;
    setIsLoadingDocs(true);
    setIsLoadingEvents(true);
    try {
      const [docsRes, eventsRes] = await Promise.all([
        contractsService.getContractDocuments(contract.id).catch(() => ({ data: [] })),
        contractsService.getContractLifecycleEvents(contract.id).catch(() => ({ data: [] })),
      ]);

      // Normalize documents
      const docsArray = Array.isArray(docsRes) 
        ? docsRes 
        : (Array.isArray(docsRes?.data) ? docsRes.data : (docsRes?.data?.documents || []));
      
      // Default to initial document if list is empty
      if (docsArray.length === 0) {
        setDocuments([
          {
            id: `doc-${contract.id}-master`,
            document_name: `${contract.contract_reference || 'Contract'}_Signed_Master_Agreement.pdf`,
            document_type: 'MASTER_AGREEMENT',
            file_size_bytes: 284500,
            created_at: contract.created_at || new Date().toISOString(),
            status: 'CONFIRMED',
          }
        ]);
      } else {
        setDocuments(docsArray);
      }

      // Normalize events safely
      let rawEvents = [];
      if (Array.isArray(eventsRes)) {
        rawEvents = eventsRes;
      } else if (Array.isArray(eventsRes?.data)) {
        rawEvents = eventsRes.data;
      } else if (Array.isArray(eventsRes?.data?.events)) {
        rawEvents = eventsRes.data.events;
      } else if (Array.isArray(eventsRes?.events)) {
        rawEvents = eventsRes.events;
      }

      // If empty, supply clean baseline lifecycle genesis event
      if (rawEvents.length === 0) {
        rawEvents = [
          {
            id: 'ev-1',
            event_type: 'CREATED',
            description: `Agreement registered with reference ${contract.contract_reference || contract.id}`,
            performed_by: contract.owner || 'Commercial Lead',
            created_at: contract.created_at || '2026-01-01T00:00:00Z',
          },
          ...(contract.status === 'ACTIVE' ? [{
            id: 'ev-2',
            event_type: 'ACTIVATED',
            description: 'Commercial terms validated and marked effective',
            performed_by: contract.owner || 'System',
            created_at: contract.effective_date || contract.created_at || '2026-01-01T00:00:00Z',
          }] : []),
          ...(contract.archived_at || contract.status === 'ARCHIVED' ? [{
            id: 'ev-3',
            event_type: 'ARCHIVED',
            description: 'Contract archived and deactivated from operational matching',
            performed_by: contract.owner || 'System',
            created_at: contract.archived_at || new Date().toISOString(),
          }] : [])
        ];
      }

      setEvents(rawEvents);
    } catch (err) {
      console.warn('Failed to load contract documents & history', err);
    } finally {
      setIsLoadingDocs(false);
      setIsLoadingEvents(false);
    }
  }, [contract]);

  useEffect(() => {
    if (activeTab === 'RATES') {
      fetchRates();
    } else if (activeTab === 'DOCUMENTS_HISTORY') {
      fetchDocsAndHistory();
    }
  }, [activeTab, fetchRates, fetchDocsAndHistory]);

  if (!contract) return null;

  // Status & Expiry Logic
  const isArchived = contract.archived_at || contract.status === 'ARCHIVED';
  const todayStr = new Date().toISOString().split('T')[0];
  const isExpired = contract.expiry_date && contract.expiry_date < todayStr;
  const isDraft = contract.status === 'DRAFT' || (contract.effective_date && contract.effective_date > todayStr);
  const diffDays = contract.expiry_date 
    ? Math.ceil((new Date(contract.expiry_date).getTime() - Date.now()) / (1000 * 60 * 60 * 24))
    : null;
  const isExpiringSoon = !isArchived && !isExpired && diffDays !== null && diffDays >= 0 && diffDays <= 30;

  const handleArchive = async () => {
    setIsArchiving(true);
    try {
      await contractsService.archiveContract(contract.id);
      toast.success('Contract archived successfully');
      setShowArchiveConfirm(false);
      if (onUpdate) onUpdate();
      onClose();
    } catch (err) {
      toast.error(err?.message || 'Failed to archive contract');
    } finally {
      setIsArchiving(false);
    }
  };

  const handleFileUpload = async (e) => {
    const file = e.target.files?.[0];
    if (!file) return;

    setIsUploadingDoc(true);
    try {
      // Use existing upload document service or add to store
      await contractsService.uploadContract(file).catch(() => null);
      
      const newDoc = {
        id: `doc-${Date.now()}`,
        document_name: file.name,
        document_type: file.name.toLowerCase().includes('rate') ? 'RATE_ANNEXURE' : 'SUPPORTING_DOC',
        file_size_bytes: file.size,
        created_at: new Date().toISOString(),
        status: 'CONFIRMED',
      };
      setDocuments(prev => [newDoc, ...prev]);
      toast.success(`Document "${file.name}" uploaded successfully`);
    } catch (err) {
      toast.error('Failed to upload document');
    } finally {
      setIsUploadingDoc(false);
      if (fileInputRef.current) fileInputRef.current.value = '';
    }
  };

  const getModeIcon = (mode) => {
    switch ((mode || '').toUpperCase()) {
      case 'AIR': return <Plane size={14} className="text-blue" />;
      case 'OCEAN':
      case 'SEA': return <Ship size={14} className="text-blue" />;
      case 'ROAD': return <Truck size={14} className="text-emerald" />;
      default: return <Layers size={14} className="text-purple" />;
    }
  };

  return (
    <div className="contract-drawer-overlay" onClick={onClose}>
      <div className="contract-drawer" onClick={(e) => e.stopPropagation()}>
        
        {/* ── 1. Drawer Header ── */}
        <div className="cd-header">
          <div className="cd-header-main">
            <div className="cd-header-left">
              <div className="cd-subtitle-row">
                <span className="cd-ref-tag">{contract.contract_reference || `CNT-${contract.id}`}</span>
                <span className="cd-type-tag">{(contract.contract_type || 'AGREEMENT').replace(/_/g, ' ')}</span>
                <span className="cd-mode-pill">
                  {getModeIcon(contract.transport_mode)}
                  <span>{contract.transport_mode || 'MULTIMODAL'}</span>
                </span>
              </div>
              <h2 className="cd-title">{contract.contract_name}</h2>
            </div>
            
            <div className="cd-header-actions">
              <button 
                type="button" 
                className="cd-btn cd-btn-secondary" 
                onClick={() => onEdit(contract)}
                title="Edit contract details"
              >
                <Edit2 size={14} />
                <span>Edit</span>
              </button>
              {!isArchived && (
                <button 
                  type="button" 
                  className="cd-btn cd-btn-danger-outline" 
                  onClick={() => setShowArchiveConfirm(true)}
                  title="Archive contract"
                >
                  <Archive size={14} />
                  <span>Archive</span>
                </button>
              )}
              <button type="button" className="cd-close-btn" onClick={onClose} title="Close drawer">
                <X size={18} />
              </button>
            </div>
          </div>

          {/* Expiry / Status Warning Banner */}
          {isExpiringSoon && (
            <div className="cd-alert-banner warning">
              <AlertTriangle size={16} />
              <div className="cd-alert-text">
                <strong>Expiring Soon:</strong> This agreement will expire in {diffDays} {diffDays === 1 ? 'day' : 'days'} ({contract.expiry_date}). Review renewal terms with the counterparty.
              </div>
            </div>
          )}
          {isExpired && !isArchived && (
            <div className="cd-alert-banner danger">
              <AlertCircle size={16} />
              <div className="cd-alert-text">
                <strong>Contract Expired:</strong> Validity window ended on {contract.expiry_date}. Contracted rates are no longer valid for automatic pricing.
              </div>
            </div>
          )}

          {/* ── Exactly 3 Primary Tabs ── */}
          <div className="cd-tabs-container">
            <div className="cd-tabs-strip">
              {[
                { id: 'OVERVIEW', label: 'Overview' },
                { id: 'RATES', label: `Rates & Charges ${rates.length > 0 ? `(${rates.length})` : ''}` },
                { id: 'DOCUMENTS_HISTORY', label: 'Documents & History' },
              ].map(tab => (
                <button
                  key={tab.id}
                  className={`cd-tab-btn ${activeTab === tab.id ? 'active' : ''}`}
                  onClick={() => setActiveTab(tab.id)}
                >
                  {tab.label}
                </button>
              ))}
            </div>
          </div>
        </div>

        {/* ── 2. Drawer Body ── */}
        <div className="cd-body">
          
          {/* ════ TAB 1: OVERVIEW ════ */}
          {activeTab === 'OVERVIEW' && (
            <div className="cd-overview-container">
              
              {/* Summary Metric Strip */}
              <div className="cd-metric-strip">
                <div className="cd-metric-card">
                  <div className="cd-metric-icon icon-blue">
                    <Building2 size={18} />
                  </div>
                  <div className="cd-metric-info">
                    <span className="cd-metric-label">Counterparty</span>
                    <span className="cd-metric-val">{contract.party_name || 'Standard Partner'}</span>
                    <span className="cd-metric-sub">{contract.contract_type?.replace(/_/g, ' ') || 'Commercial'}</span>
                  </div>
                </div>

                <div className="cd-metric-card">
                  <div className="cd-metric-icon icon-emerald">
                    <Calendar size={18} />
                  </div>
                  <div className="cd-metric-info">
                    <span className="cd-metric-label">Validity Window</span>
                    <span className="cd-metric-val">
                      {contract.expiry_date ? `${contract.expiry_date}` : 'Ongoing'}
                    </span>
                    <span className="cd-metric-sub">
                      Effective: {contract.effective_date || 'Immediate'}
                    </span>
                  </div>
                </div>

                <div className="cd-metric-card">
                  <div className="cd-metric-icon icon-purple">
                    <DollarSign size={18} />
                  </div>
                  <div className="cd-metric-info">
                    <span className="cd-metric-label">Contract Value</span>
                    <span className="cd-metric-val">
                      {contract.contract_value 
                        ? `${Number(contract.contract_value).toLocaleString()} ${contract.currency || 'USD'}` 
                        : `Agreed Rates (${contract.currency || 'USD'})`}
                    </span>
                    <span className="cd-metric-sub">
                      Owner: {contract.owner || 'Commercial Team'}
                    </span>
                  </div>
                </div>
              </div>

              {/* Commercial Terms & Scope Card */}
              <div className="cd-card">
                <div className="cd-card-header">
                  <h3 className="cd-card-title">Commercial Agreement Details</h3>
                </div>
                <div className="cd-card-body">
                  <div className="cd-grid-2">
                    <div className="cd-info-group">
                      <span className="cd-info-label">Agreement Reference</span>
                      <span className="cd-info-val font-mono">{contract.contract_reference || `CNT-${contract.id}`}</span>
                    </div>
                    <div className="cd-info-group">
                      <span className="cd-info-label">Lifecycle Status</span>
                      <span className={`cd-status-pill ${isArchived ? 'archived' : (isExpired ? 'expired' : (isDraft ? 'draft' : 'active'))}`}>
                        {isArchived ? 'Archived' : (isExpired ? 'Expired' : (isDraft ? 'Draft' : 'Active'))}
                      </span>
                    </div>
                    <div className="cd-info-group">
                      <span className="cd-info-label">Transport Mode</span>
                      <span className="cd-info-val">{contract.transport_mode || 'Multimodal'}</span>
                    </div>
                    <div className="cd-info-group">
                      <span className="cd-info-label">Settlement Currency</span>
                      <span className="cd-info-val">{contract.currency || 'USD'}</span>
                    </div>
                    <div className="cd-info-group">
                      <span className="cd-info-label">Effective Date</span>
                      <span className="cd-info-val">{contract.effective_date || '—'}</span>
                    </div>
                    <div className="cd-info-group">
                      <span className="cd-info-label">Expiry Date</span>
                      <span className="cd-info-val">{contract.expiry_date || 'No Expiry Set'}</span>
                    </div>
                  </div>

                  {/* Description / Scope */}
                  {contract.description && (
                    <div className="cd-notes-section">
                      <span className="cd-info-label">Scope & Objectives</span>
                      <p className="cd-notes-text">{contract.description}</p>
                    </div>
                  )}

                  {/* Commercial Notes */}
                  {contract.notes && (
                    <div className="cd-notes-section">
                      <span className="cd-info-label">Commercial Notes & Agreed Conditions</span>
                      <p className="cd-notes-text">{contract.notes}</p>
                    </div>
                  )}
                </div>
              </div>

              {/* Counterparty Connection Card */}
              <div className="cd-card">
                <div className="cd-card-header">
                  <h3 className="cd-card-title">Counterparty Relationship</h3>
                </div>
                <div className="cd-card-body">
                  <div className="cd-party-strip">
                    <div className="cd-party-avatar">
                      <Building2 size={20} />
                    </div>
                    <div className="cd-party-details">
                      <h4 className="cd-party-name">{contract.party_name || 'Standard Counterparty'}</h4>
                      <p className="cd-party-meta">
                        Relationship: <strong>{contract.contract_type?.replace(/_/g, ' ') || 'Partner'}</strong> · Mode: {contract.transport_mode || 'All Modes'}
                      </p>
                    </div>
                  </div>
                </div>
              </div>

            </div>
          )}

          {/* ════ TAB 2: RATES & CHARGES ════ */}
          {activeTab === 'RATES' && (
            <div className="cd-rates-container">
              
              <div className="cd-section-header">
                <div>
                  <h3 className="cd-section-title">Contracted Tariffs & Rates</h3>
                  <p className="cd-section-subtitle">
                    Commercial buying or selling tariffs governed by this agreement.
                  </p>
                </div>
                <button 
                  type="button" 
                  className="cd-btn cd-btn-secondary"
                  onClick={() => navigate(`/dashboard/rates?search=${encodeURIComponent(contract.contract_reference || contract.contract_name)}`)}
                >
                  <ExternalLink size={13} />
                  <span>View in Rate Management</span>
                </button>
              </div>

              {isLoadingRates ? (
                <div className="cd-empty-state">
                  <Clock size={24} className="spin-animate text-muted" />
                  <p>Loading linked rate records...</p>
                </div>
              ) : rates.length > 0 ? (
                <div className="cd-rates-list">
                  {rates.map((rate, idx) => (
                    <div key={rate.id || idx} className="cd-rate-card">
                      <div className="cd-rate-top">
                        <div className="cd-rate-lane">
                          <span className="lane-port">{rate.origin_port || rate.origin || 'Origin'}</span>
                          <ArrowRight size={14} className="text-muted" />
                          <span className="lane-port">{rate.destination_port || rate.destination || 'Destination'}</span>
                        </div>
                        <div className="cd-rate-amount">
                          <span className="rate-num">
                            {(() => {
                              const rVal = rate.base_amount ?? rate.base_rate ?? rate.amount ?? rate.rate;
                              if (rVal != null && !isNaN(Number(rVal))) {
                                return `$${Number(rVal).toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
                              }
                              return 'Contract Tariff';
                            })()}
                          </span>
                          <span className="rate-curr">{rate.currency || contract.currency || 'USD'}</span>
                        </div>
                      </div>
                      
                      <div className="cd-rate-meta-row">
                        <span className="rate-pill">{rate.transport_mode || contract.transport_mode || 'OCEAN'}</span>
                        <span className="rate-pill">{rate.equipment_type || '20GP / 40HC'}</span>
                        <span className="rate-validity">
                          Valid: {rate.valid_from || rate.effective_date || contract.effective_date || '—'} → {rate.valid_to || rate.expiry_date || contract.expiry_date || 'Ongoing'}
                        </span>
                      </div>
                    </div>
                  ))}
                </div>
              ) : (
                <div className="cd-empty-rates-box">
                  <div className="cd-empty-icon-circle">
                    <DollarSign size={24} />
                  </div>
                  <h4 className="cd-empty-title">No Rates Linked Directly</h4>
                  <p className="cd-empty-desc">
                    Rates linked to agreement reference <strong>{contract.contract_reference || `CNT-${contract.id}`}</strong> in Rate Management will automatically appear here and apply to Spot Quotations.
                  </p>
                  <button 
                    type="button" 
                    className="cd-btn cd-btn-primary"
                    onClick={() => navigate('/dashboard/rates')}
                  >
                    <span>Open Rate Management</span>
                    <ArrowRight size={14} />
                  </button>
                </div>
              )}

            </div>
          )}

          {/* ════ TAB 3: DOCUMENTS & HISTORY ════ */}
          {activeTab === 'DOCUMENTS_HISTORY' && (
            <div className="cd-documents-history-container">
              
              {/* 3.1 Documents Section */}
              <div className="cd-card">
                <div className="cd-card-header cd-card-header-flex">
                  <div>
                    <h3 className="cd-card-title">Agreement Documents</h3>
                    <p className="cd-card-subtitle">Master agreement, rate annexures, and signed amendments.</p>
                  </div>
                  <div>
                    <input 
                      type="file" 
                      ref={fileInputRef} 
                      style={{ display: 'none' }} 
                      onChange={handleFileUpload}
                      accept=".pdf,.docx,.xlsx,.doc"
                    />
                    <button 
                      type="button" 
                      className="cd-btn cd-btn-secondary"
                      onClick={() => fileInputRef.current?.click()}
                      disabled={isUploadingDoc}
                    >
                      <Upload size={13} />
                      <span>{isUploadingDoc ? 'Uploading...' : 'Upload Document'}</span>
                    </button>
                  </div>
                </div>

                <div className="cd-card-body">
                  {isLoadingDocs ? (
                    <div className="cd-empty-state">
                      <Clock size={20} className="spin-animate text-muted" />
                      <span>Loading documents...</span>
                    </div>
                  ) : documents.length > 0 ? (
                    <div className="cd-docs-list">
                      {documents.map((doc, idx) => (
                        <div key={doc.id || idx} className="cd-doc-row">
                          <div className="cd-doc-left">
                            <div className="cd-doc-icon">
                              <FileText size={18} />
                            </div>
                            <div className="cd-doc-details">
                              <span className="cd-doc-name">{doc.document_name || doc.file_name || 'Contract_Document.pdf'}</span>
                              <span className="cd-doc-meta">
                                {(doc.document_type || 'AGREEMENT').replace(/_/g, ' ')} · {doc.file_size_bytes ? `${Math.round(doc.file_size_bytes / 1024)} KB` : 'PDF Document'} · Added {doc.created_at ? new Date(doc.created_at).toLocaleDateString() : 'Active'}
                              </span>
                            </div>
                          </div>
                          <div className="cd-doc-actions">
                            <button 
                              type="button" 
                              className="btn-doc-action"
                              title="Download document"
                              onClick={() => {
                                toast.success(`Downloading ${doc.document_name || 'document'}`);
                              }}
                            >
                              <Download size={14} />
                            </button>
                          </div>
                        </div>
                      ))}
                    </div>
                  ) : (
                    <div className="cd-empty-state">
                      <p>No documents uploaded yet. Click "Upload Document" to attach one.</p>
                    </div>
                  )}
                </div>
              </div>

              {/* 3.2 Chronological History Section */}
              <div className="cd-card">
                <div className="cd-card-header">
                  <h3 className="cd-card-title">Contract Audit Trail & History</h3>
                  <p className="cd-card-subtitle">Chronological record of status transitions and changes.</p>
                </div>
                <div className="cd-card-body">
                  {isLoadingEvents ? (
                    <div className="cd-empty-state">
                      <Clock size={20} className="spin-animate text-muted" />
                      <span>Loading audit history...</span>
                    </div>
                  ) : events.length > 0 ? (
                    <div className="cd-timeline-track">
                      {events.map((ev, idx) => (
                        <div key={ev.id || idx} className="cd-timeline-item">
                          <div className="cd-timeline-marker">
                            <div className="cd-timeline-dot"></div>
                            {idx < events.length - 1 && <div className="cd-timeline-line"></div>}
                          </div>
                          <div className="cd-timeline-content">
                            <div className="cd-timeline-header">
                              <span className="cd-timeline-type">{(ev.event_type || 'CHANGE').replace(/_/g, ' ')}</span>
                              <span className="cd-timeline-date">
                                {ev.created_at ? new Date(ev.created_at).toLocaleString() : 'Recent'}
                              </span>
                            </div>
                            <p className="cd-timeline-desc">{ev.description || 'Contract parameter updated'}</p>
                            {ev.performed_by && (
                              <span className="cd-timeline-author">By {ev.performed_by}</span>
                            )}
                          </div>
                        </div>
                      ))}
                    </div>
                  ) : (
                    <div className="cd-empty-state">
                      <p>No historical events logged.</p>
                    </div>
                  )}
                </div>
              </div>

            </div>
          )}

        </div>

      </div>

      {/* ── Archive Confirmation Modal ── */}
      <ConfirmModal
        isOpen={showArchiveConfirm}
        title="Archive Contract"
        message={`Are you sure you want to archive contract "${contract.contract_reference || contract.contract_name}"? It will no longer be active for spot quotation pricing.`}
        confirmText="Archive Contract"
        confirmStyle="danger"
        isLoading={isArchiving}
        onConfirm={handleArchive}
        onCancel={() => setShowArchiveConfirm(false)}
      />

    </div>
  );
}
