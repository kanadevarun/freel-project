import React, { useState } from 'react';
import { useSearchParams, Link } from 'react-router-dom';
import {
  Clock,
  Compass,
  Anchor,
  Search,
  Send,
  FileText,
  Ship,
  MapPin,
  Layers,
  CheckCircle2,
  AlertCircle,
  Receipt,
  BookOpen,
} from 'lucide-react';
import JitEventsExplorer from './JitEventsExplorer';
import JitLatestPortEvents from './JitLatestPortEvents';
import JitSubmitTimestampForm from './JitSubmitTimestampForm';
import JitSubmissionsHistory from './JitSubmissionsHistory';
import JitEventDetailDrawer from './JitEventDetailDrawer';
import './JitEventsPage.css';

export default function JitEventsPage({ embedded = false }) {
  const [searchParams, setSearchParams] = useSearchParams();

  // Active section tab: 'events' | 'latest-port' | 'submit' | 'history'
  const initialTab = searchParams.get('tab') || 'events';
  const [activeTab, setActiveTab] = useState(initialTab);

  // Selected event for Detail Drawer
  const [selectedEvent, setSelectedEvent] = useState(null);

  const handleTabChange = (tab) => {
    setActiveTab(tab);
    setSearchParams({ tab });
  };

  return (
    <div className={`jit-page-container ${embedded ? 'embedded-mode' : ''}`} style={embedded ? { padding: 0, maxWidth: '100%' } : undefined} data-testid="jit-events-page">
      {/* ── 1. Page Header (hidden when embedded inside unified Schedules hub) ── */}
      {!embedded && (
        <div className="jit-page-header">
          <div className="jph-left">
            <div className="jph-badge-row">
              <span className="jph-tag">FREIGHT OS OPERATIONS</span>
              <span className="jph-carrier-badge">MSC MEDITERRANEAN SHIPPING COMPANY</span>
              <span className="jph-spec-tag">DCSA JUST-IN-TIME PORT CALL V1.0</span>
              <span className="jph-live-indicator">
                <span className="jph-pulse" /> Live Adapter Connected
              </span>
            </div>
            <h1 className="jph-title">MSC Just-in-Time (JIT) Port Calls</h1>
            <p className="jph-subtitle">
              Query verified port call operational milestones, monitor berth timelines, transmit operational timestamps, and inspect audit logs via direct carrier integration.
            </p>
          </div>

          {/* Navigation Switcher between Commercial, Operational & JIT */}
          <div className="jph-header-switcher">
            <Link to="/dashboard/schedules" className="switcher-btn" data-testid="link-to-commercial-schedules">
              <Compass size={15} />
              <span>Commercial Schedules</span>
            </Link>
            <Link to="/dashboard/operational-schedules" className="switcher-btn" data-testid="link-to-operational-schedules">
              <Anchor size={15} />
              <span>Operational Schedules</span>
            </Link>
            <div className="switcher-btn active" data-testid="link-to-jit-events">
              <Clock size={15} />
              <span>JIT Port Calls</span>
            </div>
            <Link to="/dashboard/rate-management?workspace=contract_rates" className="switcher-btn" data-testid="link-to-contract-rates">
              <Receipt size={15} />
              <span>Contract Rates</span>
            </Link>
            <Link to="/dashboard/referential" className="switcher-btn" data-testid="link-to-referential">
              <BookOpen size={15} />
              <span>Referential</span>
            </Link>
          </div>
        </div>
      )}

      {/* ── 2. Top Navigation Tabs ── */}
      <div className="jit-tabs-bar" role="tablist">
        <button
          type="button"
          role="tab"
          aria-selected={activeTab === 'events'}
          className={`jit-tab-btn ${activeTab === 'events' ? 'active' : ''}`}
          onClick={() => handleTabChange('events')}
          data-testid="tab-events-explorer"
        >
          <Search size={16} />
          <span>JIT Events Explorer</span>
        </button>

        <button
          type="button"
          role="tab"
          aria-selected={activeTab === 'latest-port'}
          className={`jit-tab-btn ${activeTab === 'latest-port' ? 'active' : ''}`}
          onClick={() => handleTabChange('latest-port')}
          data-testid="tab-latest-port"
        >
          <Anchor size={16} />
          <span>Latest Port Events</span>
        </button>

        <button
          type="button"
          role="tab"
          aria-selected={activeTab === 'submit'}
          className={`jit-tab-btn ${activeTab === 'submit' ? 'active' : ''}`}
          onClick={() => handleTabChange('submit')}
          data-testid="tab-submit-timestamp"
        >
          <Send size={16} />
          <span>Submit Operational Timestamp</span>
        </button>

        <button
          type="button"
          role="tab"
          aria-selected={activeTab === 'history'}
          className={`jit-tab-btn ${activeTab === 'history' ? 'active' : ''}`}
          onClick={() => handleTabChange('history')}
          data-testid="tab-submission-history"
        >
          <FileText size={16} />
          <span>Submission History</span>
        </button>
      </div>

      {/* ── 3. Active Tab Content ── */}
      <div className="jit-tab-content">
        {activeTab === 'events' && (
          <JitEventsExplorer onSelectEvent={(evt) => setSelectedEvent(evt)} />
        )}

        {activeTab === 'latest-port' && (
          <JitLatestPortEvents onSelectEvent={(evt) => setSelectedEvent(evt)} />
        )}

        {activeTab === 'submit' && (
          <JitSubmitTimestampForm onSuccess={() => handleTabChange('history')} />
        )}

        {activeTab === 'history' && (
          <JitSubmissionsHistory />
        )}
      </div>

      {/* ── 4. Shared Detail Drawer ── */}
      {selectedEvent && (
        <JitEventDetailDrawer
          event={selectedEvent}
          onClose={() => setSelectedEvent(null)}
        />
      )}
    </div>
  );
}

