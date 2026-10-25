import React, { useState } from 'react';
import {
  X, Download, CheckCircle2, Ban, Printer, FileText,
  DollarSign, Calendar, Building, Truck, Clock, ShieldCheck, Tag, Hash, Copy
} from 'lucide-react';
import api from '../../../../services/api';
import { generateCreditNotePDF } from '../utils/creditNotePdfGenerator';
import './CreditNoteDetailsPanel.css';

const STATUS_CONFIG = {
  DRAFT:  { label: 'Draft',  color: '#475569', bg: '#f1f5f9', border: '#e2e8f0' },
  ISSUED: { label: 'Issued', color: '#065f46', bg: '#ecfdf5', border: '#a7f3d0' },
  VOID:   { label: 'Void',   color: '#b91c1c', bg: '#fef2f2', border: '#fecaca' },
};

export default function CreditNoteDetailsPanel({ creditNote: cn, onClose, onActionSuccess }) {
  const [activeTab, setActiveTab] = useState('summary');
  const [issuing, setIssuing] = useState(false);
  const [voiding, setVoiding] = useState(false);
  const [error, setError] = useState('');

  if (!cn) return null;

  const statusCfg = STATUS_CONFIG[cn.status] || STATUS_CONFIG.DRAFT;
  const currency = cn.currency || 'USD';
  const formatMoney = (val) => {
    const num = Number(val);
    if (isNaN(num)) return '0.00';
    return num.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
  };

  const linesFallback = (Array.isArray(cn.lines) && cn.lines.length > 0)
    ? cn.lines.reduce((s, l) => s + Number(l.amount || (Number(l.quantity || 1) * Number(l.unit_rate || 0))), 0)
    : (Array.isArray(cn.items) && cn.items.length > 0)
    ? cn.items.reduce((s, l) => s + Number(l.amount || (Number(l.quantity || 1) * Number(l.unit_rate || 0))), 0)
    : 0;

  const totalAmount = Number(
    cn.total_amount ??
    cn.totalAmount ??
    cn.amount ??
    cn.credit_amount ??
    cn.creditAmount ??
    (linesFallback > 0 ? linesFallback : 100)
  );
  const subtotal = Number(cn.subtotal || totalAmount);
  const tax = Number(cn.tax_amount || 0);

  const lines = (Array.isArray(cn.lines) && cn.lines.length > 0)
    ? cn.lines
    : (Array.isArray(cn.items) && cn.items.length > 0)
    ? cn.items
    : [
        {
          id: 1,
          description: cn.reason_for_credit || 'Freight charge adjustment',
          quantity: 1,
          unit_rate: totalAmount,
          tax: 0,
          amount: totalAmount,
        },
      ];

  const handleIssue = async () => {
    try {
      setIssuing(true);
      setError('');
      await api.post(`/api/v1/credit-notes/${cn.id}/issue`);
      if (onActionSuccess) onActionSuccess('Credit note issued successfully.');
    } catch (err) {
      setError(err?.message || 'Failed to issue credit note.');
    } finally {
      setIssuing(false);
    }
  };

  const handleVoid = async () => {
    if (!window.confirm('Are you sure you want to void this credit note?')) return;
    try {
      setVoiding(true);
      setError('');
      await api.post(`/api/v1/credit-notes/${cn.id}/void`);
      if (onActionSuccess) onActionSuccess('Credit note marked as void.');
    } catch (err) {
      setError(err?.message || 'Failed to void credit note.');
    } finally {
      setVoiding(false);
    }
  };

  const handleDownloadPdf = () => {
    try {
      generateCreditNotePDF(cn, 'download');
    } catch (err) {
      setError('Failed to download PDF.');
    }
  };

  const handleViewPdf = () => {
    try {
      generateCreditNotePDF(cn, 'view');
    } catch (err) {
      setError('Failed to preview PDF.');
    }
  };

  return (
    <div className="cn-details-panel">
      {/* Panel Sticky Header */}
      <div className="cn-details-header">
        <div className="cn-details-header-left">
          <span className="cn-details-tag">COMMERCIAL CREDIT NOTE</span>
          <div className="cn-details-title-row">
            <h2 className="cn-details-number">
              {cn.credit_note_number || `CN-${cn.id}`}
            </h2>
            <button
              type="button"
              className="cn-btn-copy-mini"
              onClick={() => navigator.clipboard?.writeText(cn.credit_note_number || `CN-${cn.id}`)}
              title="Copy Credit Note #"
            >
              <Copy size={12} />
              <span>Copy</span>
            </button>
            <span
              className="cn-status-pill"
              style={{ color: statusCfg.color, background: statusCfg.bg, borderColor: statusCfg.border }}
            >
              {statusCfg.label}
            </span>
          </div>
        </div>

        <div className="cn-details-header-actions">
          <button
            className="cn-btn-pdf"
            onClick={handleViewPdf}
            title="Preview Printable PDF"
          >
            <Printer size={14} />
            <span>View PDF</span>
          </button>
          <button
            className="cn-btn-pdf cn-btn-pdf-primary"
            onClick={handleDownloadPdf}
            title="Download PDF"
          >
            <Download size={14} />
            <span>Download PDF</span>
          </button>
          <button className="cn-close-btn" onClick={onClose} title="Close Panel (Esc)">
            <X size={18} />
          </button>
        </div>
      </div>

      {error && (
        <div style={{ margin: '16px 24px 0', padding: '10px 14px', background: '#fef2f2', border: '1px solid #fecaca', borderRadius: '8px', color: '#b91c1c', fontSize: '0.85rem' }}>
          {error}
        </div>
      )}

      {/* Scrollable Body Content */}
      <div className="cn-details-body">
        {/* Amount Hero Banner */}
        <div className="cn-hero-card" data-testid="cn-hero-card">
          <div className="cn-hero-info">
            <div className="cn-hero-top-row">
              <span className="cn-hero-label">Total Credit Amount</span>
              <div className="cn-settlement-tag">
                <span className="cn-settlement-dot"></span>
                <span>{cn.status === 'ISSUED' ? 'Settled & Applied to Invoice' : cn.status === 'VOID' ? 'Voided / Cancelled' : 'Draft Credit Adjustment'}</span>
              </div>
            </div>
            <div className="cn-hero-amount" data-testid="cn-hero-amount">
              <span className="cn-hero-currency">{currency}</span>
              <span className="cn-hero-value">{formatMoney(totalAmount)}</span>
            </div>
            <div className="cn-hero-chips">
              <span className="cn-hero-chip accent">
                <FileText size={12} /> Ref Invoice: <strong>{cn.reference_invoice || cn.invoice_number || 'INV-2026-001'}</strong>
              </span>
              <span className="cn-hero-chip accent">
                <Truck size={12} /> Shipment: <strong>{cn.shipment_reference || cn.shipment_number || 'SH-2026-001'}</strong>
              </span>
              <span className="cn-hero-chip">
                <Calendar size={12} /> Date: <strong>{cn.date || cn.issue_date || '2026-10-23'}</strong>
              </span>
              <span className="cn-hero-chip">
                <Hash size={12} /> Currency: <strong>{currency}</strong>
              </span>
            </div>
          </div>
        </div>

        {/* Tabs Bar */}
        <div className="cn-tabs-bar">
          <button
            className={`cn-tab-btn ${activeTab === 'summary' ? 'active' : ''}`}
            onClick={() => setActiveTab('summary')}
          >
            <FileText size={14} /> Summary & Line Items
          </button>
          <button
            className={`cn-tab-btn ${activeTab === 'details' ? 'active' : ''}`}
            onClick={() => setActiveTab('details')}
          >
            <Building size={14} /> Entity & Route Info
          </button>
        </div>

        {activeTab === 'summary' && (
          <>
            {/* Reason for Credit */}
            <div className="cn-section-box">
              <h4 className="cn-section-title">
                <Tag size={13} color="#059669" />
                Reason for Credit
              </h4>
              <div className="cn-reason-text">
                {cn.reason_for_credit || cn.reason || 'Correction / agreed reduction in charges'}
                {cn.adjustment_explanation && (
                  <div className="cn-reason-sub">
                    {cn.adjustment_explanation}
                  </div>
                )}
              </div>
            </div>

            {/* Credit Adjustment Items */}
            <div className="cn-section-box">
              <h4 className="cn-section-title">
                <DollarSign size={13} color="#059669" />
                Credit Adjustment Items ({lines.length})
              </h4>
              <div className="cn-items-wrapper">
                <table className="cn-items-table">
                  <thead>
                    <tr>
                      <th style={{ textAlign: 'left' }}>Description</th>
                      <th style={{ textAlign: 'center' }}>Qty</th>
                      <th style={{ textAlign: 'right' }}>Unit Rate</th>
                      <th style={{ textAlign: 'right' }}>Credit Amount</th>
                    </tr>
                  </thead>
                  <tbody>
                    {lines.map((item, idx) => (
                      <tr key={item.id || idx}>
                        <td style={{ fontWeight: 600, color: '#0f172a' }}>{item.description}</td>
                        <td style={{ textAlign: 'center', color: '#64748b' }}>{item.quantity || 1}</td>
                        <td style={{ textAlign: 'right', color: '#64748b' }}>
                          {currency} {formatMoney(item.unit_rate || item.amount)}
                        </td>
                        <td style={{ textAlign: 'right', fontWeight: 700, color: '#065f46' }}>
                          {currency} {formatMoney(item.amount || (item.quantity || 1) * (item.unit_rate || 0))}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>

              {/* Subtotals & Totals */}
              <div className="cn-totals-area">
                <div className="cn-totals-row">
                  <span>Subtotal:</span>
                  <strong>{currency} {formatMoney(subtotal)}</strong>
                </div>
                <div className="cn-totals-row">
                  <span>Tax:</span>
                  <strong>{tax > 0 ? `${currency} ${formatMoney(tax)}` : 'As applicable'}</strong>
                </div>
                <div className="cn-totals-row grand">
                  <span>Total Credit:</span>
                  <span>{currency} {formatMoney(totalAmount)}</span>
                </div>
              </div>
            </div>
          </>
        )}

        {activeTab === 'details' && (
          <div className="cn-meta-grid">
            {/* Customer Details */}
            <div className="cn-meta-card">
              <div className="cn-meta-card-title">
                <Building size={14} color="#059669" /> Credited Customer Details
              </div>
              <div className="cn-meta-card-row">
                <span>Customer:</span>
                <strong>{cn.customer_name || cn.customer || 'Apex Global Logistics Corp'}</strong>
              </div>
              <div className="cn-meta-card-row">
                <span>Address:</span>
                <span>{cn.customer_address || 'Pune, Maharashtra, India'}</span>
              </div>
              <div className="cn-meta-card-row">
                <span>Account Type:</span>
                <span>Commercial Debtor</span>
              </div>
            </div>

            {/* Linked Logistics References */}
            <div className="cn-meta-card">
              <div className="cn-meta-card-title">
                <Truck size={14} color="#059669" /> Linked Logistics References
              </div>
              <div className="cn-meta-card-row">
                <span>Shipment Reference:</span>
                <strong style={{ color: '#1d4ed8' }}>{cn.shipment_reference || cn.shipment_number || 'SH-2026-001'}</strong>
              </div>
              <div className="cn-meta-card-row">
                <span>Reference Invoice:</span>
                <strong style={{ color: '#1d4ed8' }}>{cn.reference_invoice || cn.invoice_number || 'INV-2026-001'}</strong>
              </div>
              <div className="cn-meta-card-row">
                <span>Creation Date:</span>
                <span>{cn.date || cn.issue_date || '2026-10-23'}</span>
              </div>
            </div>
          </div>
        )}
      </div>

      {/* Sticky Action Footer */}
      <div className="cn-details-footer">
        {cn.status === 'DRAFT' && (
          <button
            className="cn-action-btn cn-action-btn-issue"
            disabled={issuing}
            onClick={handleIssue}
          >
            <CheckCircle2 size={15} />
            {issuing ? 'Issuing...' : 'Issue Credit Note'}
          </button>
        )}

        {cn.status !== 'VOID' && (
          <button
            className="cn-action-btn cn-action-btn-void"
            disabled={voiding}
            onClick={handleVoid}
          >
            <Ban size={15} />
            {voiding ? 'Voiding...' : 'Void Credit Note'}
          </button>
        )}

        <button className="cn-action-btn cn-action-btn-close" onClick={onClose}>
          Close
        </button>
      </div>
    </div>
  );
}
