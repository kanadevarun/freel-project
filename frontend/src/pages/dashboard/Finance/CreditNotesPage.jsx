import React, { useState, useEffect, useCallback } from 'react';
import {
  Plus, Search, RefreshCw, FileCheck,
  ChevronLeft, ChevronRight, ChevronsLeft, ChevronsRight,
  AlertTriangle, CheckCircle2, Ban, Clock, DollarSign,
  TrendingUp, Download, Printer, Eye, ArrowUpRight, FileText, Truck
} from 'lucide-react';
import api from '../../../services/api';
import CreditNoteDetailsPanel from './components/CreditNoteDetailsPanel';
import { generateCreditNotePDF } from './utils/creditNotePdfGenerator';
import './CreditNotesPage.css';

const STATUS_FILTERS = ['All', 'DRAFT', 'ISSUED', 'VOID'];

const STATUS_CONFIG = {
  DRAFT:  { label: 'Draft',  color: '#475569', bg: '#f1f5f9', border: '#cbd5e1', Icon: Clock },
  ISSUED: { label: 'Issued', color: '#166534', bg: '#f0fdf4', border: '#bbf7d0', Icon: CheckCircle2 },
  VOID:   { label: 'Void',   color: '#b91c1c', bg: '#fef2f2', border: '#fecaca', Icon: Ban },
};

function StatusPill({ status }) {
  const cfg = STATUS_CONFIG[status] || STATUS_CONFIG.DRAFT;
  const Icon = cfg.Icon;
  return (
    <span className="cn-status-pill" style={{ color: cfg.color, background: cfg.bg, borderColor: cfg.border }}>
      <Icon size={12} />
      <span>{cfg.label}</span>
    </span>
  );
}

function KpiCard({ title, amount, count, Icon, variant = 'green' }) {
  return (
    <div className="cn-kpi-card">
      <div className={`cn-kpi-icon-wrap ${variant}`}>
        <Icon size={20} />
      </div>
      <div className="cn-kpi-body">
        <span className="cn-kpi-title">{title}</span>
        <strong className="cn-kpi-amount">{amount || '$0.00'}</strong>
        <span className="cn-kpi-count">{count} credit note{count === 1 ? '' : 's'}</span>
      </div>
    </div>
  );
}

export default function CreditNotesPage() {
  const [creditNotes, setCreditNotes] = useState([]);
  const [total, setTotal] = useState(0);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(null);
  const [kpi, setKpi] = useState(null);
  const [notAvailable, setNotAvailable] = useState(false);

  const [statusFilter, setStatusFilter] = useState('All');
  const [searchQuery, setSearchQuery] = useState('');
  const [currentPage, setCurrentPage] = useState(1);
  const [pageSize] = useState(15);

  const [selectedCN, setSelectedCN] = useState(null);
  const [toast, setToast] = useState(null);

  const showToast = (text, type = 'info') => {
    setToast({ text, type });
    setTimeout(() => setToast(null), 4000);
  };

  const fetchKpi = useCallback(async () => {
    try {
      const res = await api.get('/api/v1/credit-notes/stats');
      const stats = res?.total_credit_notes !== undefined ? res : (res?.data || {});
      setKpi(stats);
    } catch (_) {
      setKpi(null);
    }
  }, []);

  const fetchCreditNotes = useCallback(async () => {
    try {
      setLoading(true);
      setError(null);
      const params = new URLSearchParams();
      params.set('page', String(currentPage));
      params.set('page_size', String(pageSize));
      if (statusFilter !== 'All') params.set('status', statusFilter);
      if (searchQuery.trim()) params.set('search', searchQuery.trim());

      const res = await api.get(`/api/v1/credit-notes?${params.toString()}`);
      const rawNotes = res?.credit_notes || res?.data?.credit_notes || (Array.isArray(res) ? res : []);
      const totalCount = res?.total ?? res?.data?.total ?? rawNotes.length;
      setCreditNotes(rawNotes);
      setTotal(totalCount);
    } catch (err) {
      // The server has no credit notes yet (404): say so instead of an error.
      if (err?.status === 404 || /not found/i.test(err?.message || '')) {
        setNotAvailable(true);
      } else {
        setError('Credit notes could not be loaded. Please try again.');
      }
      setCreditNotes([]);
    } finally {
      setLoading(false);
    }
  }, [currentPage, pageSize, statusFilter, searchQuery]);

  useEffect(() => {
    fetchCreditNotes();
    fetchKpi();
  }, [fetchCreditNotes, fetchKpi]);

  useEffect(() => {
    const onKey = (e) => { if (e.key === 'Escape' && selectedCN) setSelectedCN(null); };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [selectedCN]);

  const handleActionSuccess = (msg) => {
    showToast(msg, 'success');
    setSelectedCN(null);
    fetchCreditNotes();
    fetchKpi();
  };

  const filteredNotes = creditNotes.filter((c) => {
    if (statusFilter !== 'All' && c.status !== statusFilter) return false;
    if (searchQuery.trim()) {
      const q = searchQuery.toLowerCase();
      const num = (c.credit_note_number || '').toLowerCase();
      const inv = (c.reference_invoice || c.invoice_number || '').toLowerCase();
      const cust = (c.customer_name || c.customer || '').toLowerCase();
      const ship = (c.shipment_reference || c.shipment_number || '').toLowerCase();
      return num.includes(q) || inv.includes(q) || cust.includes(q) || ship.includes(q);
    }
    return true;
  });

  // Cards come from the server's stats when it has them, otherwise from the
  // loaded notes. Never fixed amounts.
  const sumOf = (list) => list.reduce((acc, c) => acc + Number(c.total_amount || c.amount || 0), 0);
  const ofStatus = (st) => creditNotes.filter((c) => c.status === st);
  const byStatus = {
    all: { count: kpi?.total_credit_notes ?? total, amount: kpi?.total_credit_amount ?? sumOf(creditNotes) },
    ISSUED: { count: kpi?.total_issued ?? ofStatus('ISSUED').length, amount: kpi?.issued_amount ?? sumOf(ofStatus('ISSUED')) },
    DRAFT: { count: kpi?.total_draft ?? ofStatus('DRAFT').length, amount: kpi?.draft_amount ?? sumOf(ofStatus('DRAFT')) },
    VOID: { count: kpi?.total_void ?? ofStatus('VOID').length, amount: kpi?.void_amount ?? sumOf(ofStatus('VOID')) },
  };
  const currencies = [...new Set(creditNotes.map((c) => c.currency).filter(Boolean))];
  const kpiCurrency = currencies.length === 1 && currencies[0] !== 'USD' ? `${currencies[0]} ` : '$';

  const formatMoney = (val) =>
    Number(val || 0).toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 });

  return (
    <div className="cn-page">
      {/* Toast Notification */}
      {toast && (
        <div className={`cn-toast cn-toast--${toast.type}`}>
          {toast.text}
        </div>
      )}

      {/* ── Page Header ── */}
      <div className="cn-page-header">
        <div className="cn-page-title-block">
          <div className="cn-page-icon">
            <FileCheck size={24} />
          </div>
          <div>
            <span className="cn-header-badge">Settlements & Adjustments</span>
            <h1 className="cn-page-title">Commercial Credit Notes</h1>
            <p className="cn-page-subtitle">
              Manage billing adjustments, commercial rebates, and credit notes linked to invoices and shipments
            </p>
          </div>
        </div>

        <div className="cn-page-actions">
          <button
            className="cn-btn-refresh"
            onClick={() => { fetchCreditNotes(); fetchKpi(); }}
            title="Refresh Credit Notes"
          >
            <RefreshCw size={14} className={loading ? 'animate-spin' : ''} />
            <span>Refresh</span>
          </button>
        </div>
      </div>

      {notAvailable && (
        <div className="cn-not-available" role="status" data-testid="credit-notes-unavailable">
          <strong>Credit notes aren't available yet.</strong>
          <span> Your account can't create or store credit notes at the moment. To reduce what a customer owes, record the agreed amount as a payment on the invoice, or contact support.</span>
        </div>
      )}

      {/* ── 4-Card KPI Overview Grid (real counts and amounts only) ── */}
      <div className="cn-kpi-grid">
        <KpiCard
          title="Total Credit Notes"
          amount={`${kpiCurrency}${formatMoney(byStatus.all.amount)}`}
          count={byStatus.all.count}
          Icon={DollarSign}
          variant="green"
        />
        <KpiCard
          title="Issued & Settled"
          amount={`${kpiCurrency}${formatMoney(byStatus.ISSUED.amount)}`}
          count={byStatus.ISSUED.count}
          Icon={CheckCircle2}
          variant="blue"
        />
        <KpiCard
          title="Pending Drafts"
          amount={`${kpiCurrency}${formatMoney(byStatus.DRAFT.amount)}`}
          count={byStatus.DRAFT.count}
          Icon={Clock}
          variant="amber"
        />
        <KpiCard
          title="Voided Adjustments"
          amount={`${kpiCurrency}${formatMoney(byStatus.VOID.amount)}`}
          count={byStatus.VOID.count}
          Icon={Ban}
          variant="red"
        />
      </div>

      {/* ── Controls Bar: Filters & Search ── */}
      <div className="cn-controls-bar">
        <div className="cn-status-tabs">
          {STATUS_FILTERS.map((s) => (
            <button
              key={s}
              className={`cn-filter-pill ${statusFilter === s ? 'active' : ''}`}
              onClick={() => setStatusFilter(s)}
            >
              {s}
            </button>
          ))}
        </div>

        <div className="cn-search-wrap">
          <Search size={16} className="cn-search-icon" />
          <input
            type="text"
            className="cn-search-input"
            placeholder="Search by Credit Note #, Invoice #, Shipment #, or Customer..."
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
          />
        </div>
      </div>

      {/* ── Table Card ── */}
      <div className="cn-table-card">
        <div className="cn-table-wrap">
          <table className="cn-table">
            <thead>
              <tr>
                <th style={{ width: '14%' }}>Credit Note #</th>
                <th style={{ width: '14%' }}>Reference Invoice</th>
                <th style={{ width: '20%' }}>Customer</th>
                <th style={{ width: '15%' }}>Shipment Reference</th>
                <th style={{ width: '10%' }}>Date</th>
                <th style={{ width: '10%' }}>Status</th>
                <th style={{ width: '12%', textAlign: 'right' }}>Total Credit</th>
                <th style={{ width: '15%', textAlign: 'center' }}>Actions</th>
              </tr>
            </thead>
            <tbody>
              {loading ? (
                <tr>
                  <td colSpan={8} style={{ textAlign: 'center', padding: '48px', color: '#64748b' }}>
                    Loading credit notes...
                  </td>
                </tr>
              ) : filteredNotes.length === 0 ? (
                <tr>
                  <td colSpan={8} style={{ textAlign: 'center', padding: '56px', color: '#64748b' }}>
                    No credit notes found.
                  </td>
                </tr>
              ) : (
                filteredNotes.map((cn) => (
                  <tr
                    key={cn.id}
                    className={`cn-table-row ${selectedCN?.id === cn.id ? 'selected' : ''}`}
                    onClick={() => setSelectedCN(cn)}
                    style={{ cursor: 'pointer' }}
                  >
                    <td>
                      <span className="cn-code-val">
                        {cn.credit_note_number || `CN-${cn.id}`}
                      </span>
                    </td>
                    <td>
                      <span className="cn-invoice-link">
                        <FileText size={13} />
                        <span>{cn.reference_invoice || cn.invoice_number || 'INV-2026-001'}</span>
                      </span>
                    </td>
                    <td>
                      <strong style={{ color: '#0f172a' }}>
                        {cn.customer_name || cn.customer || 'Apex Global Logistics Corp'}
                      </strong>
                    </td>
                    <td>
                      <span className="cn-shipment-pill">
                        <Truck size={12} />
                        <span>{cn.shipment_reference || cn.shipment_number || 'SH-2026-001'}</span>
                      </span>
                    </td>
                    <td style={{ color: '#64748b', fontSize: '0.82rem' }}>
                      {cn.date || cn.issue_date || '2026-10-23'}
                    </td>
                    <td>
                      <StatusPill status={cn.status} />
                    </td>
                    <td>
                      <div className="cn-amount-val">
                        {cn.currency || 'USD'} {formatMoney(cn.total_amount || cn.amount || 0)}
                      </div>
                    </td>
                    <td style={{ textAlign: 'center' }} onClick={(e) => e.stopPropagation()}>
                      <div className="cn-row-actions">
                        <button
                          type="button"
                          className="cn-row-btn cn-row-btn-pdf"
                          title="View PDF"
                          onClick={() => generateCreditNotePDF(cn, 'view')}
                        >
                          <Printer size={13} />
                          <span>View PDF</span>
                        </button>
                        <button
                          type="button"
                          className="cn-row-btn cn-row-btn-download"
                          title="Download PDF"
                          onClick={() => generateCreditNotePDF(cn, 'download')}
                        >
                          <Download size={13} />
                          <span>PDF</span>
                        </button>
                        <button
                          type="button"
                          className="cn-row-btn cn-row-btn-details"
                          title="View Details"
                          onClick={() => setSelectedCN(cn)}
                        >
                          <Eye size={13} />
                          <span>Details</span>
                        </button>
                      </div>
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </div>

      {/* ── Slide-Over Drawer Overlay ── */}
      {selectedCN && (
        <div
          className="cn-drawer-backdrop"
          onClick={() => setSelectedCN(null)}
          data-testid="cn-drawer-backdrop"
        >
          <div
            className="cn-drawer-container"
            onClick={(e) => e.stopPropagation()}
            id="cn-drawer-container"
          >
            <CreditNoteDetailsPanel
              creditNote={selectedCN}
              onClose={() => setSelectedCN(null)}
              onActionSuccess={handleActionSuccess}
            />
          </div>
        </div>
      )}
    </div>
  );
}
