import React, { useState, useEffect, useMemo } from 'react';
import { Plus, CheckCircle2, AlertCircle, ChevronLeft, ChevronRight, Inbox, RefreshCw } from 'lucide-react';
import PageHeader from '../../../components/dashboard/PageHeader';
import ApprovalStats from './ApprovalStats';
import ApprovalFilters from './ApprovalFilters';
import ApprovalRow from './ApprovalRow';
import NewApprovalModal from './NewApprovalModal';
import ApprovalDetailsModal from './ApprovalDetailsModal';
import RejectionModal from './RejectionModal';
import ReturnModal from './ReturnModal';
import { approvalsService } from '../../../services/approvalsService';
import { useAuth } from '../../../context/AuthContext';
import { dueText as dueTextFor, daysUntilDue, isOverdue as overdueNow, needsMyDecision, statusKey } from './approvalModel';
import './ApprovalsPage.css';

export default function ApprovalsPage() {
  const { user } = useAuth();
  const [approvals, setApprovals] = useState([]);
  const [stats, setStats] = useState({ pending: 0, approved: 0, rejected: 0, overdue: 0, pendingTrend: '', approvedTrend: '', rejectedTrend: '' });

  // Current logged in user context fetched dynamically
  const currentUser = user?.full_name || 
    (user?.name && !user.name.includes('@') ? user.name : null) || 
    (user?.first_name ? `${user.first_name} ${user.last_name || ''}`.trim() : null) || 
    user?.email || 
    '<IdentifiedUser>';

  // Filters State
  const [activeCategory, setActiveCategory] = useState('ALL');
  const [searchQuery, setSearchQuery] = useState('');
  const [typeFilter, setTypeFilter] = useState('ALL');
  const [statusFilter, setStatusFilter] = useState('ALL');
  const [riskFilter, setRiskFilter] = useState('ALL');
  const [moduleFilter, setModuleFilter] = useState('ALL');
  const [requesterFilter, setRequesterFilter] = useState('ALL');
  const [dateFilter, setDateFilter] = useState('ANYTIME');
  const [sortBy, setSortBy] = useState('NEWEST');

  // UI States
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(null);
  const [actionSuccess, setActionSuccess] = useState('');
  const [actionError, setActionError] = useState('');
  const [isNewModalOpen, setIsNewModalOpen] = useState(false);
  const [selectedApproval, setSelectedApproval] = useState(null);
  const [rejectingApproval, setRejectingApproval] = useState(null);
  const [returningApproval, setReturningApproval] = useState(null);

  // Pagination
  const [currentPage, setCurrentPage] = useState(1);
  const rowsPerPage = 10;

  // Load approvals & stats on mount
  useEffect(() => {
    fetchData();
  }, []);

  const fetchData = async () => {
    try {
      setLoading(true);
      setError(null);
      const [listData, statsData] = await Promise.all([
        approvalsService.listApprovals(),
        approvalsService.getApprovalStats(),
      ]);

      if (Array.isArray(listData)) {
        setApprovals(normalizeApprovals(listData));
      } else {
        setApprovals([]);
      }

      if (statsData) {
        setStats({
          pending: statsData.pending ?? 0,
          pendingTrend: statsData.pending_trend || '',
          approved: statsData.approved ?? 0,
          approvedTrend: statsData.approved_trend || '',
          rejected: statsData.rejected ?? 0,
          rejectedTrend: statsData.rejected_trend || '',
          overdue: statsData.overdue ?? 0,
        });
      }
    } catch (err) {
      console.error('Failed to load backend approvals:', err);
      setError('Failed to load approval requests from the server.');
      setApprovals([]);
    } finally {
      setLoading(false);
    }
  };

  const normalizeApprovals = (rawList) => {
    return rawList.map((item) => {
      const days = daysUntilDue(item);
      const isOverdue = overdueNow(item);
      const isDueSoon = !isOverdue && days !== null && days <= 2 && statusKey(item.status) === 'PENDING';
      const dueText = dueTextFor(item);

      return {
        id: item.request_code || item.id || `APP-${item.id}`,
        dbId: item.id,
        title: item.title || 'Untitled Request',
        category: item.category || 'DOCUMENTS',
        type: item.type || 'Document Approval',
        relatedRef: item.related_ref || (item.shipment_id ? `Shipment #${item.shipment_id}` : ''),
        relatedEntityType: item.related_entity_type || (item.shipment_id ? 'SHIPMENT' : ''),
        relatedEntityId: item.related_entity_id || item.shipment_id || null,
        customerName: item.customer_name || '',
        requesterName: item.requested_by_name || (item.actor_type === 'AI_AGENT' ? `AI assistant${item.source ? ` (${item.source})` : ''}` : 'Unknown'),
        requestedById: item.requested_by_id || null,
        department: item.department || '',
        assignedTo: item.assigned_to || '',
        avatar: item.avatar || (item.actor_type === 'AI_AGENT' ? '🤖' : (item.requested_by_name ? item.requested_by_name.split(' ').map(n=>n[0]).join('').substring(0,2).toUpperCase() : 'AP')),
        dueDate: item.due_date ? new Date(item.due_date).toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric' }) : 'No due date',
        dueText,
        isOverdue,
        isDueSoon,
        status: isOverdue && item.status === 'Pending' ? 'Overdue' : (item.status || 'Pending'),
        priority: item.priority || 'MEDIUM',
        rejectionReason: item.rejection_reason || '',
        description: item.description || item.comments || '',
        createdAt: item.created_at || '',
        actorType: item.actor_type,
        source: item.source,
        actionName: item.action_name,
        riskLevel: item.risk_level,
        requiredPermission: item.required_permission,
        aiTaskId: item.ai_task_id,
        threadId: item.thread_id,
        proposedPayload: item.proposed_payload,
        expiresAt: item.expires_at,
        cancelledBy: item.cancelled_by,
        cancelledAt: item.cancelled_at,
        executionStatus: item.execution_status || 'NOT_STARTED',
        executionResult: item.execution_result,
        executionError: item.execution_error,
        executionRetries: item.execution_retries || 0,
        sourceModule: item.source_module,
        sourceRecordType: item.source_record_type,
        sourceRecordId: item.source_record_id,
        evidence: item.evidence,
        impactSummary: item.impact_summary,
        isReversible: Boolean(item.is_reversible),
        externalCommunication: Boolean(item.external_communication),
        requiredApprovalLevel: item.required_approval_level,
        returnedBy: item.returned_by,
        returnedAt: item.returned_at,
        returnedReason: item.returned_reason,
      };
    });
  };

  // Who is signed in, for "Needs my decision" (open requests someone else filed).
  const me = useMemo(() => ({ id: user?.id || user?.user_id || null, name: currentUser }), [user, currentUser]);
  const isMine = (item) => needsMyDecision({ status: item.status, requested_by_id: item.requestedById, requested_by_name: item.requesterName }, me);

  // Category & Tab Counts Calculation
  const categoryCounts = useMemo(() => {
    const counts = { ALL: approvals.length, PENDING: 0, ASSIGNED_TO_ME: 0, RETURNED_FOR_CHANGES: 0, DOCUMENTS: 0, COMMERCIAL: 0, OPERATIONS: 0, FINANCE: 0 };
    approvals.forEach((item) => {
      const cat = item.category ? item.category.toUpperCase() : 'DOCUMENTS';
      if (counts[cat] !== undefined) {
        counts[cat] += 1;
      }
      if (['PENDING', 'PENDING_APPROVAL', 'IN_REVIEW', 'OVERDUE'].includes(statusKey(item.status))) {
        counts.PENDING += 1;
      }
      if (item.status === 'Returned for Changes' || item.status === 'RETURNED_FOR_CHANGES') {
        counts.RETURNED_FOR_CHANGES += 1;
      }
      if (isMine(item)) {
        counts.ASSIGNED_TO_ME += 1;
      }
    });
    return counts;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [approvals, me]);

  // Dynamic Requester Options
  const requesterOptions = useMemo(() => {
    const set = new Set();
    approvals.forEach((a) => {
      if (a.requesterName) set.add(a.requesterName);
    });
    return Array.from(set);
  }, [approvals]);

  // Filtering & Sorting logic
  const filteredApprovals = useMemo(() => {
    let result = approvals.filter((item) => {
      // 1. Category tab filter
      if (activeCategory === 'ASSIGNED_TO_ME') {
        if (!isMine(item)) return false;
      } else if (activeCategory === 'PENDING') {
        if (!['PENDING', 'PENDING_APPROVAL', 'IN_REVIEW', 'OVERDUE'].includes(statusKey(item.status))) return false;
      } else if (activeCategory === 'RETURNED_FOR_CHANGES') {
        if (item.status !== 'Returned for Changes' && item.status !== 'RETURNED_FOR_CHANGES') return false;
      } else if (activeCategory !== 'ALL') {
        if ((item.category || '').toUpperCase() !== activeCategory) return false;
      }

      // 2. Type filter
      if (typeFilter !== 'ALL' && item.type !== typeFilter) return false;

      // 3. Status filter
      if (statusFilter !== 'ALL') {
        const want = statusKey(statusFilter);
        const have = statusKey(item.status);
        if (want === 'OVERDUE') {
          if (!item.isOverdue) return false;
        } else if (want === 'DUE_SOON') {
          if (!item.isDueSoon) return false;
        } else if (want === 'PENDING') {
          if (!['PENDING', 'PENDING_APPROVAL', 'IN_REVIEW'].includes(have)) return false;
        } else if (['EXECUTING', 'COMPLETED', 'FAILED'].includes(want)) {
          if (have !== want && statusKey(item.executionStatus) !== want) return false;
        } else if (have !== want) {
          return false;
        }
      }

      // 3b. Risk filter
      if (riskFilter !== 'ALL') {
        if ((item.riskLevel || '').toUpperCase() !== riskFilter.toUpperCase()) return false;
      }

      // 3c. Module filter
      if (moduleFilter !== 'ALL') {
        const itemModule = ((item.sourceModule || item.category || '')).toUpperCase();
        if (!itemModule.includes(moduleFilter.toUpperCase())) return false;
      }

      // 4. Requester filter
      if (requesterFilter !== 'ALL' && item.requesterName !== requesterFilter) return false;

      // 5. Date filter
      if (dateFilter === 'OVERDUE' && !item.isOverdue) return false;
      if (dateFilter === 'DUE_SOON' && !item.isDueSoon) return false;
      if (dateFilter === 'TODAY' && item.dueText !== 'Due today') return false;

      // 6. Search query
      if (searchQuery.trim()) {
        const q = searchQuery.toLowerCase();
        const title = (item.title || '').toLowerCase();
        const id = String(item.id || '').toLowerCase();
        const cust = (item.customerName || '').toLowerCase();
        const ref = (item.relatedRef || '').toLowerCase();
        const req = (item.requesterName || '').toLowerCase();
        const act = (item.actionName || '').toLowerCase();

        return (
          title.includes(q) ||
          id.includes(q) ||
          cust.includes(q) ||
          ref.includes(q) ||
          req.includes(q) ||
          act.includes(q)
        );
      }

      return true;
    });

    // Sort Result
    return result.sort((a, b) => {
      if (sortBy === 'DUE_DATE') {
        return new Date(a.dueDate) - new Date(b.dueDate);
      }
      if (sortBy === 'PRIORITY') {
        const rank = { URGENT: 4, HIGH: 3, MEDIUM: 2, LOW: 1 };
        return (rank[b.priority] || 0) - (rank[a.priority] || 0);
      }
      if (sortBy === 'RISK') {
        const riskRank = { CRITICAL: 4, HIGH_RISK: 3, MEDIUM: 2, LOW: 1 };
        return (riskRank[b.riskLevel] || 0) - (riskRank[a.riskLevel] || 0);
      }
      if (sortBy === 'OLDEST') {
        return new Date(a.createdAt) - new Date(b.createdAt);
      }
      // NEWEST default
      return new Date(b.createdAt) - new Date(a.createdAt);
    });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [approvals, me, activeCategory, typeFilter, statusFilter, riskFilter, moduleFilter, requesterFilter, dateFilter, searchQuery, sortBy]);

  const paginatedApprovals = useMemo(() => {
    const startIndex = (currentPage - 1) * rowsPerPage;
    return filteredApprovals.slice(startIndex, startIndex + rowsPerPage);
  }, [filteredApprovals, currentPage]);

  const totalPages = Math.ceil(filteredApprovals.length / rowsPerPage) || 1;

  // Handlers. A failed call never changes the list: the error is shown and
  // passed back so the open form can show it too.
  const flash = (msg) => {
    setActionError('');
    setActionSuccess(msg);
    setTimeout(() => setActionSuccess(''), 4000);
  };
  const failed = (err, what) => {
    const msg = err?.message || `Could not ${what}. Please try again.`;
    setActionSuccess('');
    setActionError(msg);
    throw new Error(msg);
  };

  const handleCreateApproval = async (input) => {
    try {
      await approvalsService.createApproval({
        title: input.title,
        category: input.category,
        type: input.type,
        priority: input.priority,
        related_ref: input.relatedRef,
        customer_name: input.customerName,
        department: input.department,
        due_date: input.dueDate,
        description: input.description,
        shipment_id: input.shipmentId || 0,
        document_id: input.documentId || 0,
        customer_id: input.customerId || 0,
      });
      await fetchData();
      flash('Approval request submitted.');
    } catch (err) {
      failed(err, 'submit the request');
    }
  };

  const runDecision = async (item, call, done, what) => {
    if (!item.dbId) {
      failed(null, what);
    }
    try {
      await call();
    } catch (err) {
      failed(err, what);
    }
    await fetchData();
    flash(done);
  };

  const handleApprove = (item, notes) =>
    runDecision(item, () => approvalsService.approveRequest(item.dbId, notes), `Request ${item.id} approved.`, 'approve the request');

  const handleConfirmReject = (item, reason, notes) =>
    runDecision(item, () => approvalsService.rejectRequest(item.dbId, reason, notes), `Request ${item.id} rejected.`, 'reject the request');

  const handleConfirmReturn = (item, reason, notes) =>
    runDecision(item, () => approvalsService.returnRequest(item.dbId, reason, notes), `Request ${item.id} sent back for changes.`, 'send the request back');

  const handleRetryExecution = (item) =>
    runDecision(item, () => approvalsService.retryExecution(item.dbId), `Trying ${item.id} again.`, 'retry the action');

  const handleCancel = (item, notes) =>
    runDecision(item, () => approvalsService.cancelRequest(item.dbId, notes), `Request ${item.id} cancelled.`, 'cancel the request');

  const handleClearAll = () => {
    setActiveCategory('ALL');
    setSearchQuery('');
    setTypeFilter('ALL');
    setStatusFilter('ALL');
    setRiskFilter('ALL');
    setModuleFilter('ALL');
    setRequesterFilter('ALL');
    setDateFilter('ANYTIME');
    setSortBy('NEWEST');
  };

  return (
    <div className="approvals-page">
      {/* Header Row */}
      <div className="approvals-header-row">
        <PageHeader
          title="Approval Center"
          subtitle="Review and take action on requests that need your approval across the organization."
        />
        <button
          className="btn-new-approval"
          onClick={() => setIsNewModalOpen(true)}
        >
          <Plus size={16} /> New Approval Request
        </button>
      </div>

      {/* KPI / Summary Cards Grid */}
      <ApprovalStats
        stats={stats}
        onFilterOverdue={() => {
          setStatusFilter('Overdue');
          setDateFilter('OVERDUE');
        }}
      />



      {/* Category Tabs & Toolbar Filters */}
      <ApprovalFilters
        activeCategory={activeCategory}
        onCategoryChange={setActiveCategory}
        categoryCounts={categoryCounts}
        searchQuery={searchQuery}
        onSearchChange={setSearchQuery}
        typeFilter={typeFilter}
        onTypeFilterChange={setTypeFilter}
        statusFilter={statusFilter}
        onStatusFilterChange={setStatusFilter}
        riskFilter={riskFilter}
        onRiskFilterChange={setRiskFilter}
        moduleFilter={moduleFilter}
        onModuleFilterChange={setModuleFilter}
        requesterFilter={requesterFilter}
        onRequesterFilterChange={setRequesterFilter}
        requesterOptions={requesterOptions}
        dateFilter={dateFilter}
        onDateFilterChange={setDateFilter}
        sortBy={sortBy}
        onSortChange={setSortBy}
        onClearAll={handleClearAll}
      />

      {/* Success Notification Banner */}
      {actionSuccess && (
        <div style={{ background: '#ECFDF5', border: '1px solid #A7F3D0', color: '#047857', padding: '10px 16px', borderRadius: 8, display: 'flex', alignItems: 'center', gap: 8, fontSize: '0.84rem', fontWeight: 650 }}>
          <CheckCircle2 size={16} />
          <span>{actionSuccess}</span>
        </div>
      )}

      {actionError && (
        <div className="approvals-error-banner" role="alert" data-testid="approval-action-error">
          <span>⚠️ {actionError}</span>
          <button onClick={() => setActionError('')} className="btn-retry">Dismiss</button>
        </div>
      )}

      {error && (
        <div className="approvals-error-banner">
          <span>⚠️ {error}</span>
          <button onClick={fetchData} className="btn-retry">
            <RefreshCw size={14} /> Retry
          </button>
        </div>
      )}

      {/* Main Approvals Workspace Table */}
      {loading ? (
        <div className="approvals-skeleton">
          {[1, 2, 3, 4].map((i) => (
            <div key={i} className="skeleton-row" />
          ))}
        </div>
      ) : filteredApprovals.length === 0 ? (
        <div className="approvals-empty-state">
          <div className="empty-icon-circle">
            <Inbox size={26} />
          </div>
          <h3>No approval requests found</h3>
          <p>
            No active approval requests match your selected category or filters.
          </p>
          {(searchQuery || statusFilter !== 'ALL' || activeCategory !== 'ALL') && (
            <button
              className="btn-cancel"
              style={{ marginTop: 16 }}
              onClick={handleClearAll}
            >
              Reset Filters
            </button>
          )}
        </div>
      ) : (
        <div className="approvals-table-card">
          <table className="approvals-table">
            <thead>
              <tr>
                <th>Request</th>
                <th>Type</th>
                <th>Related To</th>
                <th>Requested By</th>
                <th>Due Date</th>
                <th>Status</th>
                <th style={{ textAlign: 'right' }}>Actions</th>
              </tr>
            </thead>
            <tbody>
              {paginatedApprovals.map((item) => (
                <ApprovalRow
                  key={item.id}
                  item={item}
                  onSelect={setSelectedApproval}
                  onApprove={handleApprove}
                  onOpenRejectModal={setRejectingApproval}
                />
              ))}
            </tbody>
          </table>

          {/* Table Footer Pagination */}
          <div className="approvals-table-footer">
            <div>
              Showing <strong>{paginatedApprovals.length > 0 ? (currentPage - 1) * rowsPerPage + 1 : 0}</strong> to{' '}
              <strong>{Math.min(currentPage * rowsPerPage, filteredApprovals.length)}</strong> of{' '}
              <strong>{filteredApprovals.length}</strong> approvals
            </div>

            <div className="pagination-controls">
              <button
                className="page-btn"
                disabled={currentPage === 1}
                onClick={() => setCurrentPage((p) => Math.max(1, p - 1))}
              >
                <ChevronLeft size={14} />
              </button>
              {[...Array(totalPages)].map((_, idx) => (
                <button
                  key={idx + 1}
                  className={`page-btn ${currentPage === idx + 1 ? 'active' : ''}`}
                  onClick={() => setCurrentPage(idx + 1)}
                >
                  {idx + 1}
                </button>
              ))}
              <button
                className="page-btn"
                disabled={currentPage === totalPages}
                onClick={() => setCurrentPage((p) => Math.min(totalPages, p + 1))}
              >
                <ChevronRight size={14} />
              </button>
            </div>
          </div>
        </div>
      )}

      {/* New Approval Request Modal */}
      <NewApprovalModal
        isOpen={isNewModalOpen}
        existingApprovals={approvals}
        onClose={() => setIsNewModalOpen(false)}
        onSubmit={handleCreateApproval}
      />

      {/* Approval Details Modal */}
      <ApprovalDetailsModal
        item={selectedApproval}
        currentUser={currentUser}
        onClose={() => setSelectedApproval(null)}
        onApprove={handleApprove}
        onOpenRejectModal={setRejectingApproval}
        onOpenReturnModal={setReturningApproval}
        onCancel={handleCancel}
        onRetryExecution={handleRetryExecution}
      />

      {/* Rejection Reason Modal */}
      <RejectionModal
        isOpen={Boolean(rejectingApproval)}
        item={rejectingApproval}
        onClose={() => setRejectingApproval(null)}
        onConfirmReject={handleConfirmReject}
      />

      {/* Return for Changes Modal */}
      <ReturnModal
        isOpen={Boolean(returningApproval)}
        item={returningApproval}
        onClose={() => setReturningApproval(null)}
        onConfirmReturn={handleConfirmReturn}
      />
    </div>
  );
}
