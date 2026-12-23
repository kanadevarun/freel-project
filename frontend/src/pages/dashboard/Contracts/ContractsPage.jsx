import React, { useState, useEffect, useCallback } from 'react';
import { 
  Plus, Search, FileText, ChevronRight, AlertTriangle, 
  AlertCircle, Plane, Ship, Truck, Layers, Calendar, 
  Clock, ShieldCheck, X, ArrowUpDown, ArrowUp, ArrowDown,
  Edit2, Archive, Eye
} from 'lucide-react';
import toast from 'react-hot-toast';
import { contractsService } from '../../../services/contractsService';
import ContractDrawer from './ContractDrawer';
import ContractForm from './ContractForm';
import ConfirmModal from '../Settings/ConfirmModal';
import './ContractsPage.css';

// Tab keys -> the contract_type values saved by the contract form.
const CATEGORY_TYPES = { CUSTOMER: 'CUSTOMER_SLA', CARRIER: 'CARRIER_AGREEMENT', VENDOR: 'VENDOR_CONTRACT' };

export default function ContractsPage() {
  const [overview, setOverview] = useState({
    total_contracts: 0,
    active_contracts: 0,
    expiring_soon: 0,
  });
  const [contracts, setContracts] = useState([]);
  const [isLoading, setIsLoading] = useState(true);
  
  // Search & Category / Secondary Filters
  const [searchQuery, setSearchQuery] = useState('');
  const [activeCategory, setActiveCategory] = useState('ALL'); // 'ALL' | 'CUSTOMER' | 'CARRIER' | 'VENDOR'
  const [statusFilter, setStatusFilter] = useState('ALL'); // 'ALL' | 'ACTIVE' | 'DRAFT' | 'EXPIRED' | 'ARCHIVED'
  const [modeFilter, setModeFilter] = useState('ALL'); // 'ALL' | 'OCEAN' | 'AIR' | 'ROAD' | 'MULTIMODAL'
  
  // Sorting State
  const [sortField, setSortField] = useState('created_at');
  const [sortDirection, setSortDirection] = useState('desc');
  
  // Drawer & Form States
  const [selectedContract, setSelectedContract] = useState(null);
  const [isDrawerOpen, setIsDrawerOpen] = useState(false);
  const [isFormOpen, setIsFormOpen] = useState(false);
  const [contractToEdit, setContractToEdit] = useState(null);

  // Archive Modal State
  const [contractToArchive, setContractToArchive] = useState(null);
  const [isArchiving, setIsArchiving] = useState(false);

  const fetchData = useCallback(async () => {
    setIsLoading(true);
    try {
      const [overviewData, contractsList] = await Promise.all([
        contractsService.getOverview().catch(() => null),
        contractsService.listContracts({ 
          search: searchQuery,
          contract_type: CATEGORY_TYPES[activeCategory],
          status: statusFilter !== 'ALL' ? statusFilter : undefined,
          transport_mode: modeFilter !== 'ALL' ? modeFilter : undefined,
          include_archived: statusFilter === 'ARCHIVED',
        }),
      ]);

      const rawContracts = contractsList?.contracts || contractsList?.data?.contracts || contractsList?.data?.data || contractsList?.data || contractsList || [];
      const contractsArray = Array.isArray(rawContracts) ? rawContracts : [];
      setContracts(contractsArray);

      // Compute overview figures accurately from backend or loaded records
      const overviewPayload = overviewData?.data || overviewData || {};
      if (overviewPayload.total_contracts !== undefined && overviewPayload.active_contracts !== undefined) {
        setOverview({
          total_contracts: overviewPayload.total_contracts ?? 0,
          active_contracts: overviewPayload.active_contracts ?? 0,
          expiring_soon: overviewPayload.expiring_soon ?? 0,
        });
      } else {
        // Fallback calculation directly from non-archived records
        const nonArchived = contractsArray.filter(c => !c.archived_at && c.status !== 'ARCHIVED');
        const activeCount = nonArchived.filter(c => c.status === 'ACTIVE').length;
        const now = Date.now();
        const expiringCount = nonArchived.filter(c => {
          if (!c.expiry_date || c.status !== 'ACTIVE') return false;
          const diff = Math.ceil((new Date(c.expiry_date).getTime() - now) / 86400000);
          return diff >= 0 && diff <= 30;
        }).length;

        setOverview({
          total_contracts: nonArchived.length,
          active_contracts: activeCount,
          expiring_soon: expiringCount,
        });
      }
    } catch (err) {
      console.error('Failed to fetch contracts', err);
      toast.error('Failed to load contracts');
    } finally {
      setIsLoading(false);
    }
  }, [searchQuery, activeCategory, statusFilter, modeFilter]);

  useEffect(() => {
    fetchData();
  }, [fetchData]);

  const handleRowClick = (contract) => {
    setSelectedContract(contract);
    setIsDrawerOpen(true);
  };

  const handleCreateNew = () => {
    setContractToEdit(null);
    setIsFormOpen(true);
  };

  const handleEdit = (contract, e) => {
    if (e) e.stopPropagation();
    setIsDrawerOpen(false);
    setContractToEdit(contract);
    setIsFormOpen(true);
  };

  const handleOpenArchiveModal = (contract, e) => {
    if (e) e.stopPropagation();
    setContractToArchive(contract);
  };

  const handleConfirmArchive = async () => {
    if (!contractToArchive) return;
    setIsArchiving(true);
    try {
      await contractsService.archiveContract(contractToArchive.id);
      toast.success(`Contract ${contractToArchive.contract_reference || contractToArchive.contract_name} archived successfully`);
      setContractToArchive(null);
      if (selectedContract?.id === contractToArchive.id) {
        setIsDrawerOpen(false);
      }
      fetchData();
    } catch (err) {
      console.error('Failed to archive contract', err);
      toast.error(err?.message || 'Failed to archive contract');
    } finally {
      setIsArchiving(false);
    }
  };

  const onFormSuccess = () => {
    setIsFormOpen(false);
    fetchData();
  };

  const getModeIcon = (mode) => {
    switch ((mode || '').toUpperCase()) {
      case 'AIR': return <Plane size={13} className="mode-ico-air" />;
      case 'OCEAN':
      case 'SEA': return <Ship size={13} className="mode-ico-ocean" />;
      case 'ROAD': return <Truck size={13} className="mode-ico-road" />;
      default: return <Layers size={13} className="mode-ico-multi" />;
    }
  };

  const getComputedStatus = (contract) => {
    if (contract.archived_at || contract.status === 'ARCHIVED') {
      return 'ARCHIVED';
    }
    if (contract.status === 'DRAFT') {
      return 'DRAFT';
    }
    const todayStr = new Date().toISOString().split('T')[0];
    if (contract.expiry_date && contract.expiry_date < todayStr) {
      return 'EXPIRED';
    }
    if (contract.effective_date && contract.effective_date > todayStr) {
      return 'DRAFT';
    }
    return contract.status || 'ACTIVE';
  };

  const renderStatusBadge = (contract) => {
    const computed = getComputedStatus(contract);
    switch (computed) {
      case 'ACTIVE':
        return (
          <span className="status-badge active">
            <span className="status-dot-pulse"></span>
            Active
          </span>
        );
      case 'DRAFT':
        return (
          <span className="status-badge draft">
            <span className="status-dot-slate"></span>
            Draft
          </span>
        );
      case 'EXPIRED':
        return (
          <span className="status-badge expired">
            <span className="status-dot-rose"></span>
            Expired
          </span>
        );
      case 'ARCHIVED':
        return (
          <span className="status-badge default">
            <span className="status-dot-gray"></span>
            Archived
          </span>
        );
      default:
        return <span className="status-badge default">{computed}</span>;
    }
  };

  const handleSort = (field) => {
    if (sortField === field) {
      setSortDirection(prev => prev === 'asc' ? 'desc' : 'asc');
    } else {
      setSortField(field);
      setSortDirection('asc');
    }
  };

  const getSortIcon = (field) => {
    if (sortField !== field) return <ArrowUpDown size={12} className="th-sort-icon muted" />;
    return sortDirection === 'asc' 
      ? <ArrowUp size={12} className="th-sort-icon active" /> 
      : <ArrowDown size={12} className="th-sort-icon active" />;
  };

  const sortedContracts = [...contracts].sort((a, b) => {
    let aVal = a[sortField];
    let bVal = b[sortField];

    if (sortField === 'expiry_date' || sortField === 'effective_date') {
      aVal = a[sortField] ? new Date(a[sortField]).getTime() : 9999999999999;
      bVal = b[sortField] ? new Date(b[sortField]).getTime() : 9999999999999;
    } else if (typeof aVal === 'string') {
      aVal = (aVal || '').toLowerCase();
      bVal = (bVal || '').toLowerCase();
      return sortDirection === 'asc' ? aVal.localeCompare(bVal) : bVal.localeCompare(aVal);
    }

    if (aVal < bVal) return sortDirection === 'asc' ? -1 : 1;
    if (aVal > bVal) return sortDirection === 'asc' ? 1 : -1;
    return 0;
  });

  return (
    <div className="contracts-page">
      
      {/* ── 2.1 Page Header ── */}
      <div className="contracts-page-header">
        <div className="cph-left">
          <h1 className="cph-title" data-testid="contracts-page-title">Contracts</h1>
          <p className="cph-description">
            Manage customer agreements, carrier contracts and vendor agreements.
          </p>
        </div>
        <div className="cph-actions">
          <button className="cph-btn-primary" onClick={handleCreateNew} id="btn-new-contract">
            <Plus size={16} />
            <span>New Contract</span>
          </button>
        </div>
      </div>

      {/* ── 2.2 Summary Cards (Exactly 3 Summary Cards) ── */}
      <div className="contracts-kpi-grid">
        
        {/* 1. Total Contracts */}
        <div className="contracts-kpi-card kpi-blue">
          <div className="kpi-card-header">
            <div className="kpi-icon-wrapper kpi-icon-blue">
              <FileText size={18} />
            </div>
            <span className="kpi-tag kpi-tag-blue">Portfolio</span>
          </div>
          <div className="kpi-card-body">
            <span className="kpi-card-label">Total Contracts</span>
            <div className="kpi-card-number">{overview.total_contracts}</div>
            <span className="kpi-card-subtitle">Non-archived agreements</span>
          </div>
        </div>

        {/* 2. Active Contracts */}
        <div className="contracts-kpi-card kpi-emerald">
          <div className="kpi-card-header">
            <div className="kpi-icon-wrapper kpi-icon-emerald">
              <ShieldCheck size={18} />
            </div>
            <span className="kpi-tag kpi-tag-emerald">In Effect</span>
          </div>
          <div className="kpi-card-body">
            <span className="kpi-card-label">Active Contracts</span>
            <div className="kpi-card-number text-emerald">{overview.active_contracts}</div>
            <span className="kpi-card-subtitle">Currently effective commercial terms</span>
          </div>
        </div>

        {/* 3. Expiring Soon */}
        <div className="contracts-kpi-card kpi-amber">
          <div className="kpi-card-header">
            <div className="kpi-icon-wrapper kpi-icon-amber">
              <Clock size={18} />
            </div>
            <span className="kpi-tag kpi-tag-amber">Renewal Notice</span>
          </div>
          <div className="kpi-card-body">
            <span className="kpi-card-label">Expiring Soon</span>
            <div className="kpi-card-number text-amber">{overview.expiring_soon}</div>
            <span className="kpi-card-subtitle">Expiring within next 30 days</span>
          </div>
        </div>

      </div>

      {/* ── 2.3 & 2.4 Category Navigation & Filter Bar ── */}
      <div className="contracts-workspace">
        <div className="workspace-toolbar">
          
          {/* 4 Simple Category Filters */}
          <div className="tabs">
            {[
              { key: 'ALL', label: 'All Contracts' },
              { key: 'CUSTOMER', label: 'Customer Contracts' },
              { key: 'CARRIER', label: 'Carrier Agreements' },
              { key: 'VENDOR', label: 'Vendor Contracts' }
            ].map(tab => (
              <button
                key={tab.key}
                className={`tab-btn ${activeCategory === tab.key ? 'active' : ''}`}
                onClick={() => setActiveCategory(tab.key)}
              >
                <span>{tab.label}</span>
              </button>
            ))}
          </div>

          <div className="toolbar-actions">
            
            {/* Search Field */}
            <div className="search-box">
              <Search size={14} className="search-icon" />
              <input
                type="text"
                placeholder="Search by contract name, ref, or counterparty..."
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
              />
              {searchQuery && (
                <button 
                  type="button" 
                  className="search-clear-btn" 
                  onClick={() => setSearchQuery('')}
                  title="Clear search"
                >
                  <X size={13} />
                </button>
              )}
            </div>

            {/* Status Filter */}
            <select
              className="contracts-filter-select"
              value={statusFilter}
              onChange={(e) => setStatusFilter(e.target.value)}
              title="Filter by status"
            >
              <option value="ALL">All Statuses</option>
              <option value="ACTIVE">Active</option>
              <option value="DRAFT">Draft</option>
              <option value="EXPIRED">Expired</option>
              <option value="ARCHIVED">Archived</option>
            </select>

            {/* Mode Filter */}
            <select
              className="contracts-filter-select"
              value={modeFilter}
              onChange={(e) => setModeFilter(e.target.value)}
              title="Filter by transport mode"
            >
              <option value="ALL">All Modes</option>
              <option value="OCEAN">Ocean</option>
              <option value="AIR">Air</option>
              <option value="ROAD">Road</option>
              <option value="MULTIMODAL">Multimodal</option>
            </select>

            <div className="toolbar-count-badge">
              <span>{contracts.length} {contracts.length === 1 ? 'Record' : 'Records'}</span>
            </div>
          </div>
        </div>

        {/* ── 2.5 Contracts Table ── */}
        <div className="table-container">
          <table className="data-table">
            <thead>
              <tr>
                <th style={{ width: '26%' }} className="sortable-th" onClick={() => handleSort('contract_name')}>
                  <div className="th-content">
                    <span>Contract Name</span>
                    {getSortIcon('contract_name')}
                  </div>
                </th>
                <th style={{ width: '13%' }} className="sortable-th" onClick={() => handleSort('contract_reference')}>
                  <div className="th-content">
                    <span>Reference</span>
                    {getSortIcon('contract_reference')}
                  </div>
                </th>
                <th style={{ width: '18%' }} className="sortable-th" onClick={() => handleSort('party_name')}>
                  <div className="th-content">
                    <span>Counterparty</span>
                    {getSortIcon('party_name')}
                  </div>
                </th>
                <th style={{ width: '14%' }} className="sortable-th" onClick={() => handleSort('transport_mode')}>
                  <div className="th-content">
                    <span>Category / Mode</span>
                    {getSortIcon('transport_mode')}
                  </div>
                </th>
                <th style={{ width: '10%' }} className="sortable-th" onClick={() => handleSort('effective_date')}>
                  <div className="th-content">
                    <span>Effective</span>
                    {getSortIcon('effective_date')}
                  </div>
                </th>
                <th style={{ width: '10%' }} className="sortable-th" onClick={() => handleSort('expiry_date')}>
                  <div className="th-content">
                    <span>Expiry</span>
                    {getSortIcon('expiry_date')}
                  </div>
                </th>
                <th style={{ width: '9%' }} className="sortable-th" onClick={() => handleSort('status')}>
                  <div className="th-content">
                    <span>Status</span>
                    {getSortIcon('status')}
                  </div>
                </th>
                <th style={{ width: '10%', textAlign: 'right' }}>Actions</th>
              </tr>
            </thead>
            <tbody>
              {isLoading ? (
                <tr>
                  <td colSpan="8" className="table-status-cell">
                    <div className="loading-spinner-wrap">
                      <Clock size={18} className="spin-animate text-muted" />
                      <span>Loading contracts...</span>
                    </div>
                  </td>
                </tr>
              ) : sortedContracts.length === 0 ? (
                <tr>
                  <td colSpan="8" className="table-status-cell">
                    <div className="table-empty-wrap">
                      <FileText size={32} className="text-muted mb-2" />
                      <p className="empty-head">No Contracts Found</p>
                      <p className="empty-sub">
                        {searchQuery || statusFilter !== 'ALL' || modeFilter !== 'ALL' || activeCategory !== 'ALL'
                          ? 'No contracts match your selected filters. Try clearing filters or search terms.'
                          : 'No contracts registered in this organization. Click "New Contract" to add one.'}
                      </p>
                    </div>
                  </td>
                </tr>
              ) : (
                sortedContracts.map(contract => {
                  const isArchived = contract.archived_at || contract.status === 'ARCHIVED';
                  return (
                    <tr 
                      key={contract.id} 
                      onClick={() => handleRowClick(contract)} 
                      className={`clickable-row ${isArchived ? 'row-archived' : ''}`}
                    >
                      <td>
                        <div className="contract-name-cell">
                          <span className="contract-name-text">{contract.contract_name}</span>
                          {contract.owner && (
                            <span className="contract-owner-sub">
                              <span className="owner-dot"></span>
                              Owner: {contract.owner}
                            </span>
                          )}
                        </div>
                      </td>
                      <td>
                        <span className="contract-ref-badge">{contract.contract_reference || `CNT-${contract.id}`}</span>
                      </td>
                      <td>
                        <div className="party-cell-wrapper">
                          <span className="party-name-cell">
                            {contract.party_name || 'Standard Partner'}
                          </span>
                        </div>
                      </td>
                      <td>
                        <div className="mode-type-wrap">
                          <span className="mode-badge-cell">
                            {getModeIcon(contract.transport_mode)}
                            <span className="mode-name">{contract.transport_mode || 'MULTIMODAL'}</span>
                          </span>
                          <span className="type-subtext">
                            {(contract.contract_type || 'AGREEMENT').replace(/_/g, ' ')}
                          </span>
                        </div>
                      </td>
                      <td>
                        <span className="date-cell-text">{contract.effective_date || '—'}</span>
                      </td>
                      <td>
                        <span className="date-cell-text">{contract.expiry_date || 'No Expiry'}</span>
                      </td>
                      <td>
                        {renderStatusBadge(contract)}
                      </td>
                      <td className="row-action-cell" onClick={(e) => e.stopPropagation()}>
                        <div className="action-buttons-group">
                          <button 
                            type="button" 
                            className="btn-row-action"
                            onClick={() => handleRowClick(contract)}
                            title="View contract details"
                          >
                            <Eye size={14} />
                          </button>
                          <button 
                            type="button" 
                            className="btn-row-action"
                            onClick={(e) => handleEdit(contract, e)}
                            title="Edit contract"
                          >
                            <Edit2 size={14} />
                          </button>
                          {!isArchived && (
                            <button 
                              type="button" 
                              className="btn-row-action action-archive"
                              onClick={(e) => handleOpenArchiveModal(contract, e)}
                              title="Archive contract"
                            >
                              <Archive size={14} />
                            </button>
                          )}
                        </div>
                      </td>
                    </tr>
                  );
                })
              )}
            </tbody>
          </table>
        </div>

        {/* ── Table Footer ── */}
        <div className="table-footer-bar">
          <div className="table-footer-left">
            <span>Showing <strong>{sortedContracts.length}</strong> {sortedContracts.length === 1 ? 'contract' : 'contracts'}</span>
          </div>
          <div className="table-footer-right">
            <span>Click any row to open the contract details drawer</span>
          </div>
        </div>
      </div>

      {/* ── Simplified 3-Tab Contract Detail Drawer ── */}
      {isDrawerOpen && (
        <ContractDrawer 
          contract={selectedContract} 
          onClose={() => setIsDrawerOpen(false)} 
          onEdit={() => handleEdit(selectedContract)}
          onUpdate={fetchData}
        />
      )}

      {/* ── Create / Edit Form ── */}
      {isFormOpen && (
        <ContractForm 
          contract={contractToEdit}
          onClose={() => setIsFormOpen(false)}
          onSuccess={onFormSuccess}
        />
      )}

      {/* ── Archive Confirmation Modal ── */}
      <ConfirmModal
        isOpen={!!contractToArchive}
        title="Archive Contract"
        message={`Are you sure you want to archive contract "${contractToArchive?.contract_reference || contractToArchive?.contract_name}"? Archived contracts will be hidden from default views, but all linked rates and audit records remain preserved.`}
        confirmText="Archive Contract"
        confirmStyle="danger"
        isLoading={isArchiving}
        onConfirm={handleConfirmArchive}
        onCancel={() => setContractToArchive(null)}
      />

    </div>
  );
}
