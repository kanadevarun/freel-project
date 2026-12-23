import React, { useState } from 'react';
import { 
  Sparkles, CheckCircle2, AlertTriangle, AlertCircle, FileSpreadsheet, 
  Send, RefreshCw, ChevronRight, ChevronDown, HelpCircle, Package, ArrowRight, ShieldCheck,
  Quote, Calendar, Anchor, MapPin
} from 'lucide-react';
import commServiceModule, { communicationsService as commServiceNamed } from '../../../../services/communicationsService';
const communicationsService = commServiceNamed || commServiceModule || {};

export default function AiRfqInsightsCard({
  insight,
  thread,
  onOpenClarificationModal,
  onOpenReviewModal,
  onRefreshTriage,
  isTriaging = false,
}) {
  const [showEvidence, setShowEvidence] = useState(false);

  if (!insight) return null;

  // Don't show RFQ insight box if non-logistics or excluded
  if (!insight.is_logistics_related || insight.processing_status === 'EXCLUDED') {
    return (
      <div 
        style={{
          margin: '0.75rem 1.5rem',
          padding: '0.75rem 1rem',
          backgroundColor: '#f8fafc',
          border: '1px solid #e2e8f0',
          borderRadius: '8px',
          display: 'flex',
          alignItems: 'center',
          gap: '0.75rem',
          fontSize: '0.8125rem',
          color: '#64748b'
        }}
        data-testid="ai-excluded-banner"
      >
        <ShieldCheck size={16} className="text-muted" />
        <span>AI Mailbox Triage: Non-freight conversation excluded from LogisticsHQ RFQ processing.</span>
      </div>
    );
  }

  let extracted = {};
  let missingFields = [];
  let ambiguousFields = [];
  let sourceEvidence = [];

  try {
    extracted = typeof insight.extracted_entities === 'string'
      ? JSON.parse(insight.extracted_entities)
      : (insight.extracted_entities || {});
    missingFields = typeof insight.missing_fields === 'string'
      ? JSON.parse(insight.missing_fields)
      : (insight.missing_fields || []);
    ambiguousFields = typeof insight.ambiguous_fields === 'string'
      ? JSON.parse(insight.ambiguous_fields)
      : (insight.ambiguous_fields || []);
    sourceEvidence = typeof insight.source_evidence === 'string'
      ? JSON.parse(insight.source_evidence)
      : (insight.source_evidence || []);
  } catch (err) {
    console.warn('Error parsing AI insight payloads:', err);
  }

  const confidencePct = Math.round((insight.confidence || 0.85) * 100);
  const isRfq = insight.intent === 'RFQ_REQUEST';

  return (
    <div 
      className="ai-rfq-insights-card"
      style={{
        margin: '0.75rem 1.5rem',
        padding: '1rem 1.25rem',
        backgroundColor: '#faf5ff',
        border: '1px solid #e9d5ff',
        borderRadius: '10px',
        boxShadow: '0 1px 3px rgba(0,0,0,0.05)',
      }}
      data-testid="ai-rfq-insights-card"
    >
      {/* Header */}
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '0.75rem' }}>
        <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem' }}>
          <div style={{ backgroundColor: '#7c3aed', color: '#fff', borderRadius: '6px', padding: '4px', display: 'flex' }}>
            <Sparkles size={16} />
          </div>
          <div>
            <span style={{ fontWeight: 700, fontSize: '0.875rem', color: '#581c87' }}>
              LogisticsHQ RFQ Intelligence
            </span>
            <span 
              style={{
                marginLeft: '8px',
                backgroundColor: '#ede9fe',
                color: '#6d28d9',
                padding: '2px 8px',
                borderRadius: '9999px',
                fontSize: '0.75rem',
                fontWeight: 600,
              }}
              data-testid="ai-intent-badge"
            >
              {isRfq ? 'Freight Quote Request' : insight.intent || 'Logistics Inquiry'} ({confidencePct}%)
            </span>
          </div>
        </div>

        <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem' }}>
          {insight.review_status === 'RFQ_CREATED' ? (
            <span style={{ display: 'flex', alignItems: 'center', gap: '4px', color: '#059669', fontSize: '0.75rem', fontWeight: 600 }} data-testid="rfq-created-badge">
              <CheckCircle2 size={14} /> RFQ Created
            </span>
          ) : (
            <span style={{ fontSize: '0.75rem', color: '#7c3aed', fontWeight: 500 }} data-testid="review-required-badge">
              Review Required
            </span>
          )}
          <button
            type="button"
            className="btn-icon-subtle"
            onClick={onRefreshTriage}
            title="Re-run AI extraction"
            disabled={isTriaging}
            style={{ padding: '4px', background: 'none', border: 'none', cursor: 'pointer', color: '#6d28d9' }}
            data-testid="refresh-triage-btn"
          >
            <RefreshCw size={13} className={isTriaging ? 'spin-icon' : ''} />
          </button>
        </div>
      </div>

      {/* Extracted Corridor & Details */}
      {(isRfq || extracted.origin || extracted.destination || extracted.container_type) && (
        <div 
          style={{
            display: 'grid',
            gridTemplateColumns: 'repeat(auto-fit, minmax(130px, 1fr))',
            gap: '0.75rem',
            backgroundColor: '#fff',
            border: '1px solid #f3e8ff',
            borderRadius: '8px',
            padding: '0.75rem 1rem',
            marginBottom: '0.75rem',
          }}
          data-testid="extracted-details-grid"
        >
          <div>
            <div style={{ fontSize: '0.6875rem', textTransform: 'uppercase', color: '#6b7280', fontWeight: 600 }}>Corridor</div>
            <div style={{ fontSize: '0.8125rem', fontWeight: 700, color: '#111827', marginTop: '2px' }} data-testid="extracted-corridor">
              {extracted.origin || 'Unknown'} → {extracted.destination || 'Unknown'}
            </div>
          </div>
          <div>
            <div style={{ fontSize: '0.6875rem', textTransform: 'uppercase', color: '#6b7280', fontWeight: 600 }}>Equipment / Qty</div>
            <div style={{ fontSize: '0.8125rem', fontWeight: 600, color: '#111827', marginTop: '2px' }}>
              {extracted.container_count ? `${extracted.container_count}x ` : ''}{extracted.container_type || 'FCL'}
            </div>
          </div>
          <div>
            <div style={{ fontSize: '0.6875rem', textTransform: 'uppercase', color: '#6b7280', fontWeight: 600 }}>Incoterms</div>
            <div style={{ fontSize: '0.8125rem', fontWeight: 600, color: '#111827', marginTop: '2px' }}>
              {extracted.incoterms || 'Not specified'}
            </div>
          </div>
          <div>
            <div style={{ fontSize: '0.6875rem', textTransform: 'uppercase', color: '#6b7280', fontWeight: 600 }}>Gross Weight / Vol</div>
            <div style={{ fontSize: '0.8125rem', fontWeight: 600, color: '#111827', marginTop: '2px' }}>
              {extracted.weight_kg ? `${extracted.weight_kg.toLocaleString()} kg` : '—'}
              {extracted.volume_cbm ? ` / ${extracted.volume_cbm} CBM` : ''}
            </div>
          </div>
          {(extracted.cargo_ready_date || extracted.target_date) && (
            <div>
              <div style={{ fontSize: '0.6875rem', textTransform: 'uppercase', color: '#6b7280', fontWeight: 600 }}>Target Date</div>
              <div style={{ fontSize: '0.8125rem', fontWeight: 600, color: '#111827', marginTop: '2px' }}>
                {extracted.cargo_ready_date || extracted.target_date}
              </div>
            </div>
          )}
        </div>
      )}

      {/* Ambiguous Parameters Alert */}
      {ambiguousFields.length > 0 && (
        <div 
          style={{
            display: 'flex',
            alignItems: 'flex-start',
            gap: '0.5rem',
            backgroundColor: '#eff6ff',
            border: '1px solid #bfdbfe',
            borderRadius: '6px',
            padding: '0.5rem 0.75rem',
            marginBottom: '0.5rem',
            fontSize: '0.75rem',
            color: '#1e40af',
          }}
          data-testid="ai-ambiguous-alert"
        >
          <HelpCircle size={15} style={{ flexShrink: 0, marginTop: '1px', color: '#2563eb' }} />
          <div>
            <strong>Ambiguous Parameters: </strong>
            {ambiguousFields.join(' • ')} (Confirm with shipper)
          </div>
        </div>
      )}

      {/* Missing Commercial Parameters Alert */}
      {missingFields.length > 0 && (
        <div 
          style={{
            display: 'flex',
            alignItems: 'flex-start',
            gap: '0.5rem',
            backgroundColor: '#fffbeb',
            border: '1px solid #fde68a',
            borderRadius: '6px',
            padding: '0.5rem 0.75rem',
            marginBottom: '0.5rem',
            fontSize: '0.75rem',
            color: '#92400e',
          }}
          data-testid="ai-missing-alert"
        >
          <AlertTriangle size={15} style={{ flexShrink: 0, marginTop: '1px', color: '#d97706' }} />
          <div>
            <strong>Missing Commercial Parameters: </strong>
            {missingFields.join(' • ')}
          </div>
        </div>
      )}

      {/* Source Evidence Expandable Drawer */}
      {sourceEvidence && (Array.isArray(sourceEvidence) ? sourceEvidence.length > 0 : Boolean(sourceEvidence)) && (
        <div style={{ marginBottom: '0.75rem' }}>
          <button
            type="button"
            onClick={() => setShowEvidence((prev) => !prev)}
            style={{
              display: 'flex',
              alignItems: 'center',
              gap: '4px',
              fontSize: '0.75rem',
              color: '#6d28d9',
              background: 'none',
              border: 'none',
              padding: '2px 0',
              cursor: 'pointer',
              fontWeight: 600,
            }}
            data-testid="toggle-evidence-btn"
          >
            {showEvidence ? <ChevronDown size={13} /> : <ChevronRight size={13} />}
            <span>AI Source Evidence ({Array.isArray(sourceEvidence) ? sourceEvidence.length : 1} cited)</span>
          </button>

          {showEvidence && (
            <div 
              style={{
                marginTop: '0.375rem',
                padding: '0.625rem 0.75rem',
                backgroundColor: '#ffffff',
                border: '1px solid #e9d5ff',
                borderRadius: '6px',
                fontSize: '0.75rem',
                color: '#475569',
                fontStyle: 'italic',
                maxHeight: '120px',
                overflowY: 'auto',
              }}
              data-testid="source-evidence-drawer"
            >
              {Array.isArray(sourceEvidence) ? (
                sourceEvidence.map((snippet, idx) => (
                  <div key={idx} style={{ marginBottom: idx < sourceEvidence.length - 1 ? '4px' : '0' }}>
                    &ldquo;{snippet}&rdquo;
                  </div>
                ))
              ) : (
                <div>&ldquo;{sourceEvidence}&rdquo;</div>
              )}
            </div>
          )}
        </div>
      )}

      {/* Action Footer */}
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginTop: '0.5rem' }}>
        <div style={{ fontSize: '0.75rem', color: '#6b7280' }}>
          Human-in-the-loop review ensures zero unintended rate commitments.
        </div>
        <div style={{ display: 'flex', gap: '0.5rem' }}>
          {missingFields.length > 0 && (
            <button
              type="button"
              className="btn btn-secondary btn-sm"
              onClick={onOpenClarificationModal}
              style={{ display: 'flex', alignItems: 'center', gap: '4px', fontSize: '0.75rem', padding: '4px 10px' }}
              data-testid="ai-clarification-btn"
            >
              <Send size={12} />
              Ask Clarification
            </button>
          )}
          <button
            type="button"
            className="btn btn-primary btn-sm"
            onClick={onOpenReviewModal}
            style={{ 
              display: 'flex', 
              alignItems: 'center', 
              gap: '4px', 
              fontSize: '0.75rem', 
              padding: '4px 10px',
              backgroundColor: '#7c3aed',
              borderColor: '#6d28d9',
            }}
            data-testid="ai-review-create-rfq-btn"
          >
            <FileSpreadsheet size={12} />
            Review &amp; Create RFQ
          </button>
        </div>
      </div>
    </div>
  );
}
