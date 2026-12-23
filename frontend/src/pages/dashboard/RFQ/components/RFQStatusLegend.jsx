import React, { useState } from 'react';
import {
  Inbox, Calculator, Trophy, XCircle, ArrowRight, Sparkles, ChevronDown, ChevronUp, Info
} from 'lucide-react';
import './RFQStatusLegend.css';

// One card per list tab, in the order an RFQ moves through them.
const STAGE_DEFINITIONS = [
  {
    id: 'new',
    title: 'New request',
    tag: 'Step 1 • New',
    icon: Inbox,
    color: '#d97706',
    bg: '#fffbeb',
    border: '#fde68a',
    glow: 'rgba(245, 158, 11, 0.15)',
    desc: 'The customer asked for a rate. Check the route, cargo and ready date are all filled in.',
    action: 'Complete the details, then price it',
  },
  {
    id: 'quoting',
    title: 'Quoting',
    tag: 'Step 2 • Quoting',
    icon: Calculator,
    color: '#4f46e5',
    bg: '#eef2ff',
    border: '#c7d2fe',
    glow: 'rgba(99, 102, 241, 0.15)',
    desc: 'You are getting carrier rates, building the quote, or waiting for the customer to decide.',
    action: 'Send the quote and follow up',
  },
  {
    id: 'won',
    title: 'Won',
    tag: 'Step 3 • Won',
    icon: Trophy,
    color: '#059669',
    bg: '#ecfdf5',
    border: '#a7f3d0',
    glow: 'rgba(16, 185, 129, 0.15)',
    desc: 'The customer accepted your quote. Book space with the carrier to start the shipment.',
    action: 'Create the booking',
  },
  {
    id: 'lost',
    title: 'Lost',
    tag: 'Closed',
    icon: XCircle,
    color: '#dc2626',
    bg: '#fef2f2',
    border: '#fecaca',
    glow: 'rgba(239, 68, 68, 0.12)',
    desc: 'The customer went elsewhere or the request was closed. Kept here for reference.',
    action: 'Review why, then move on',
    noArrow: true,
  },
];

export default function RFQStatusLegend({
  counts = {},
  activeTab = 'ALL',
  onSelectTab
}) {
  const [isCollapsed, setIsCollapsed] = useState(() => {
    return localStorage.getItem('freel_rfq_legend_collapsed') === 'true';
  });

  const toggleCollapse = () => {
    setIsCollapsed(prev => {
      const next = !prev;
      localStorage.setItem('freel_rfq_legend_collapsed', String(next));
      return next;
    });
  };

  const total = counts.all ?? 0;

  return (
    <div className={`rfq-legend-card ${isCollapsed ? 'collapsed' : ''}`}>
      {/* Header Bar */}
      <div className="rfq-legend-header" onClick={toggleCollapse} role="button" tabIndex={0}>
        <div className="rfq-legend-header-left">
          <div className="rfq-legend-icon-badge">
            <Sparkles size={16} />
          </div>
          <div className="rfq-legend-header-text">
            <div className="rfq-legend-title-row">
              <span className="rfq-legend-main-title">How an RFQ moves</span>
              <span className="rfq-legend-count-pill">{total} {total === 1 ? 'RFQ' : 'RFQs'} in total</span>
            </div>
            <p className="rfq-legend-main-subtitle">
              Click a stage to see the RFQs in it.
            </p>
          </div>
        </div>

        <div className="rfq-legend-header-right">
          <button 
            type="button" 
            className="rfq-legend-toggle-btn"
            onClick={(e) => {
              e.stopPropagation();
              toggleCollapse();
            }}
            aria-label={isCollapsed ? 'Expand Legend' : 'Collapse Legend'}
          >
            <span className="toggle-label">{isCollapsed ? 'Show guide' : 'Hide guide'}</span>
            {isCollapsed ? <ChevronDown size={15} /> : <ChevronUp size={15} />}
          </button>
        </div>
      </div>

      {/* Expanded Content Body */}
      {!isCollapsed && (
        <div className="rfq-legend-body animate-fade-in">
          {/* Visual Progression Line */}
          <div className="rfq-stages-track">
            {STAGE_DEFINITIONS.map((stage, idx) => {
              const count = counts[stage.id] || 0;
              const isTabActive = activeTab === stage.id;

              return (
                <React.Fragment key={stage.id}>
                  <div 
                    className={`rfq-stage-item ${isTabActive ? 'active-filter' : ''}`}
                    onClick={() => onSelectTab && onSelectTab(stage.id)}
                    style={{
                      '--stage-accent': stage.color,
                      '--stage-bg': stage.bg,
                      '--stage-border': stage.border,
                      '--stage-glow': stage.glow,
                    }}
                  >
                    {/* Stage Header */}
                    <div className="stage-item-top">
                      <span className="stage-step-tag" style={{ color: stage.color, background: stage.bg, borderColor: stage.border }}>
                        {stage.tag}
                      </span>
                      <span className={`stage-count-badge ${count > 0 ? 'has-items' : ''}`} style={{ color: stage.color, borderColor: stage.border }}>
                        {count} {count === 1 ? 'RFQ' : 'RFQs'}
                      </span>
                    </div>

                    {/* Stage Identity */}
                    <div className="stage-item-identity">
                      <div className="stage-icon-wrap" style={{ background: stage.bg, color: stage.color, borderColor: stage.border }}>
                        <stage.icon size={16} />
                      </div>
                      <span className="stage-title-text" style={{ color: '#0f172a' }}>
                        {stage.title}
                      </span>
                    </div>

                    {/* Stage Description */}
                    <p className="stage-desc-text">{stage.desc}</p>

                    {/* Stage Action Target */}
                    <div className="stage-action-target">
                      <span className="action-text">{stage.action}</span>
                    </div>
                  </div>

                  {/* Connecting Arrow */}
                  {idx < STAGE_DEFINITIONS.length - 1 && !STAGE_DEFINITIONS[idx + 1].noArrow && (
                    <div className="stage-flow-arrow">
                      <ArrowRight size={16} />
                    </div>
                  )}
                </React.Fragment>
              );
            })}
          </div>

          {/* Helper Footer */}
          <div className="rfq-legend-footer">
            <div className="legend-footer-tip">
              <Info size={14} className="text-blue-500 flex-shrink-0" />
              <span>
                <strong>Tip:</strong> An RFQ with all 7 details filled in (route, Incoterm, cargo, weight, volume and ready date) can be priced straight away.
              </span>
            </div>
            {activeTab !== 'ALL' && (
              <button 
                type="button" 
                className="btn-clear-stage-filter"
                onClick={() => onSelectTab && onSelectTab('ALL')}
              >
                <span>Show all RFQs</span>
              </button>
            )}
          </div>
        </div>
      )}
    </div>
  );
}
