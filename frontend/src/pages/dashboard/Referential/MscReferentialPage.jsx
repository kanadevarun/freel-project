import React, { useState, useEffect } from 'react';
import { useSearchParams, Link } from 'react-router-dom';
import {
  Compass,
  Anchor,
  Clock,
  Receipt,
  BookOpen,
  Layers,
  Ship,
  MapPin,
  Barcode,
  LayoutDashboard,
  ShieldCheck,
  RefreshCw,
} from 'lucide-react';
import { useRBAC } from '../../../context/RBACContext';
import { mscReferentialService } from '../../../services/mscReferentialService';
import ReferentialOverviewTab from './ReferentialOverviewTab';
import EquipmentActivitiesExplorer from './EquipmentActivitiesExplorer';
import VesselsExplorer from './VesselsExplorer';
import UNLocationsExplorer from './UNLocationsExplorer';
import HSCodesExplorer from './HSCodesExplorer';
import ReferentialDetailDrawer from './ReferentialDetailDrawer';
import './MscReferentialPage.css';

/**
 * MscReferentialPage.jsx
 *
 * Dedicated React UI for MSC Referential Master Data (API v1.0).
 * Exposes 4 reference datasets for exploration, lookup, and DCSA alignment:
 *  1. Equipment Activity Codes (DCSA operational events & legacy EDI codes)
 *  2. Fleet Vessels (MSC fleet registry, IMO numbers, call signs)
 *  3. UN/LOCODE Ports (UNECE ports, terminals, and geographic locations)
 *  4. Harmonized System Codes (WCO 6-digit tariff commodity classifications)
 */
export default function MscReferentialPage({ embedded = false }) {
  const { can, hasRole } = useRBAC();
  const [searchParams, setSearchParams] = useSearchParams();

  // Active section tab: 'overview' | 'activities' | 'vessels' | 'unlocodes' | 'hscodes'
  const initialTab = searchParams.get('tab') || 'overview';
  const [activeTab, setActiveTab] = useState(initialTab);

  // Overview stats & sync status
  const [stats, setStats] = useState({
    activitiesCount: 0,
    vesselsCount: 0,
    unlocodesCount: 0,
    hsCodesCount: 0,
    syncStatus: [],
  });
  const [isLoadingStats, setIsLoadingStats] = useState(false);

  // Detail drawer inspection state
  const [drawerRecord, setDrawerRecord] = useState(null);
  const [drawerType, setDrawerType] = useState('GENERIC');
  const [isDrawerOpen, setIsDrawerOpen] = useState(false);

  // Sync execution state
  const [isSyncing, setIsSyncing] = useState(false);
  const [syncResult, setSyncResult] = useState(null);

  const canSync = hasRole('ADMIN') || hasRole('SUPER_ADMIN') || hasRole('CARRIER_MANAGER') || hasRole('OWNER');

  const handleTabChange = (tab) => {
    setActiveTab(tab);
    setSearchParams({ tab });
  };

  const loadOverviewStats = async () => {
    setIsLoadingStats(true);
    try {
      const data = await mscReferentialService.getOverviewStats();
      setStats(data);
    } catch (err) {
      console.error('Failed to load MSC referential stats:', err);
    } finally {
      setIsLoadingStats(false);
    }
  };

  useEffect(() => {
    loadOverviewStats();
  }, []);

  const handleOpenDetail = (record, type) => {
    setDrawerRecord(record);
    setDrawerType(type);
    setIsDrawerOpen(true);
  };

  const handleCloseDetail = () => {
    setIsDrawerOpen(false);
    setDrawerRecord(null);
  };

  const handleTriggerSync = async () => {
    if (!canSync || isSyncing) return;
    setIsSyncing(true);
    setSyncResult(null);
    try {
      const res = await mscReferentialService.syncEquipmentActivities();
      setSyncResult(res);
      await loadOverviewStats();
    } catch (err) {
      setSyncResult({
        status: 'FAILED',
        message: err?.message || 'Administrative synchronization failed',
      });
    } finally {
      setIsSyncing(false);
    }
  };

  // RBAC Permission Guard
  const hasPermission = can('SETTINGS', 'READ');
  if (!hasPermission) {
    return (
      <div className="ref-unauthorized-container" data-testid="ref-unauthorized">
        <div className="ref-unauthorized-card">
          <div className="ref-unauthorized-icon">🛡️</div>
          <h2>Access Restricted</h2>
          <p>
            You do not have the required permissions (SETTINGS:READ) to view MSC Referential Master Data. Please contact your workspace administrator.
          </p>
        </div>
      </div>
    );
  }

  return (
    <div className={`ref-page-container ${embedded ? 'embedded-mode' : ''}`} style={embedded ? { padding: 0, maxWidth: '100%' } : undefined} data-testid="msc-referential-page">
      {/* ── 1. Page Header (hidden when embedded inside unified Carrier hub) ── */}
      {!embedded && (
        <div className="ref-page-header">
          <div className="ref-header-left">
            <div className="ref-badge-row">
              <span className="ref-tag">FREIGHT OS LOGISTICS</span>
              <span className="ref-carrier-badge">MSC MEDITERRANEAN SHIPPING COMPANY</span>
              <span className="ref-spec-tag">REFERENTIAL API V1.0</span>
              <span className="ref-live-indicator">
                <span className="ref-pulse" /> Live Adapter Connected
              </span>
            </div>
            <h1 className="ref-page-title">MSC Referential Master Data Explorer</h1>
            <p className="ref-page-subtitle">
              Search, inspect, and verify official MSC reference datasets including DCSA equipment activity milestones, vessel fleet registries, UN/LOCODE port codes, and 6-digit Harmonized System commodity classifications.
            </p>
          </div>

          {/* Navigation Switcher between all 5 MSC Carrier Modules */}
          <div className="ref-header-switcher">
            <Link to="/dashboard/schedules" className="ref-switcher-btn" data-testid="link-to-commercial-schedules">
              <Compass size={15} />
              <span>Commercial</span>
            </Link>
            <Link to="/dashboard/operational-schedules" className="ref-switcher-btn" data-testid="link-to-operational-schedules">
              <Anchor size={15} />
              <span>Operational</span>
            </Link>
            <Link to="/dashboard/jit-events" className="ref-switcher-btn" data-testid="link-to-jit-events">
              <Clock size={15} />
              <span>JIT Calls</span>
            </Link>
            <Link to="/dashboard/contract-rates" className="ref-switcher-btn" data-testid="link-to-contract-rates">
              <Receipt size={15} />
              <span>Contract Rates</span>
            </Link>
            <div className="ref-switcher-btn active" data-testid="link-to-referential">
              <BookOpen size={15} />
              <span>Referential</span>
            </div>
          </div>
        </div>
      )}

      {/* ── 2. Top Navigation Tabs ── */}
      <div className="ref-tabs-bar" role="tablist">
        <button
          type="button"
          role="tab"
          aria-selected={activeTab === 'overview'}
          className={`ref-tab-btn ${activeTab === 'overview' ? 'active' : ''}`}
          onClick={() => handleTabChange('overview')}
          data-testid="tab-overview"
        >
          <LayoutDashboard size={16} />
          <span>Overview</span>
        </button>

        <button
          type="button"
          role="tab"
          aria-selected={activeTab === 'activities'}
          className={`ref-tab-btn ${activeTab === 'activities' ? 'active' : ''}`}
          onClick={() => handleTabChange('activities')}
          data-testid="tab-activities"
        >
          <Layers size={16} />
          <span>Equipment Activities</span>
          {stats.activitiesCount > 0 && <span className="ref-tab-count">{stats.activitiesCount}</span>}
        </button>

        <button
          type="button"
          role="tab"
          aria-selected={activeTab === 'vessels'}
          className={`ref-tab-btn ${activeTab === 'vessels' ? 'active' : ''}`}
          onClick={() => handleTabChange('vessels')}
          data-testid="tab-vessels"
        >
          <Ship size={16} />
          <span>Fleet Vessels</span>
          {stats.vesselsCount > 0 && <span className="ref-tab-count">{stats.vesselsCount}</span>}
        </button>

        <button
          type="button"
          role="tab"
          aria-selected={activeTab === 'unlocodes'}
          className={`ref-tab-btn ${activeTab === 'unlocodes' ? 'active' : ''}`}
          onClick={() => handleTabChange('unlocodes')}
          data-testid="tab-unlocodes"
        >
          <MapPin size={16} />
          <span>UN/LOCODE Ports</span>
          {stats.unlocodesCount > 0 && <span className="ref-tab-count">{stats.unlocodesCount}</span>}
        </button>

        <button
          type="button"
          role="tab"
          aria-selected={activeTab === 'hscodes'}
          className={`ref-tab-btn ${activeTab === 'hscodes' ? 'active' : ''}`}
          onClick={() => handleTabChange('hscodes')}
          data-testid="tab-hscodes"
        >
          <Barcode size={16} />
          <span>HS Codes</span>
          {stats.hsCodesCount > 0 && <span className="ref-tab-count">{stats.hsCodesCount}</span>}
        </button>
      </div>

      {/* ── 3. Tab Body ── */}
      <div className="ref-tab-content">
        {activeTab === 'overview' && (
          <ReferentialOverviewTab
            stats={stats}
            isLoading={isLoadingStats}
            onNavigateTab={handleTabChange}
            onTriggerSync={handleTriggerSync}
            isSyncing={isSyncing}
            syncResult={syncResult}
          />
        )}

        {activeTab === 'activities' && (
          <EquipmentActivitiesExplorer
            onSelectRecord={(rec) => handleOpenDetail(rec, 'ACTIVITY')}
          />
        )}

        {activeTab === 'vessels' && (
          <VesselsExplorer
            onSelectRecord={(rec) => handleOpenDetail(rec, 'VESSEL')}
          />
        )}

        {activeTab === 'unlocodes' && (
          <UNLocationsExplorer
            onSelectRecord={(rec) => handleOpenDetail(rec, 'UNLOCODE')}
          />
        )}

        {activeTab === 'hscodes' && (
          <HSCodesExplorer
            onSelectRecord={(rec) => handleOpenDetail(rec, 'HSCODE')}
          />
        )}
      </div>

      {/* ── 4. Slide-Out Detail Inspection Drawer ── */}
      <ReferentialDetailDrawer
        isOpen={isDrawerOpen}
        onClose={handleCloseDetail}
        title={
          drawerType === 'ACTIVITY'
            ? `Activity: ${drawerRecord?.activity_code || ''}`
            : drawerType === 'VESSEL'
            ? `Vessel: ${drawerRecord?.vessel_name || ''}`
            : drawerType === 'UNLOCODE'
            ? `Location: ${drawerRecord?.un_location_code || ''}`
            : `HS Code: ${drawerRecord?.hs_code || ''}`
        }
        record={drawerRecord}
        type={drawerType}
      />
    </div>
  );
}

