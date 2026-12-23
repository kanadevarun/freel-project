import React, { useState, useEffect, useCallback, useMemo } from 'react';
import { useSearchParams } from 'react-router-dom';
import {
  Activity,
  RefreshCw,
  Ship,
  Calendar,
  Filter,
  CheckCircle2,
  AlertTriangle,
  Clock,
  ShieldAlert,
  Layers,
  BarChart3,
  List,
} from 'lucide-react';
import { useRBAC } from '../../../context/RBACContext';
import { carrierConsumptionService, validateDateRange } from '../../../services/carrierConsumptionService';
import ConsumptionKpiCards from './ConsumptionKpiCards';
import CarrierConsumptionTable from './CarrierConsumptionTable';
import ApiBreakdownTable from './ApiBreakdownTable';
import ConsumptionChartsSection from './ConsumptionChartsSection';
import CarrierDetailDrawer from './CarrierDetailDrawer';
import './ApiConsumptionPage.css';

const PERIOD_OPTIONS = [
  { id: 'CURRENT_MONTH', label: 'Current Month' },
  { id: 'TODAY', label: 'Today' },
  { id: 'YESTERDAY', label: 'Yesterday' },
  { id: 'CURRENT_WEEK', label: 'Current Week' },
  { id: 'LAST_WEEK', label: 'Last Week' },
  { id: 'LAST_MONTH', label: 'Last Month' },
  { id: 'CUSTOM', label: 'Custom Range' },
];

const CARRIER_OPTIONS = [
  { id: 'ALL', label: 'All Carriers' },
  { id: 'MSC', label: 'MSC (Mediterranean Shipping Co)' },
  { id: 'MAERSK', label: 'Maersk Line' },
  { id: 'HAPAG', label: 'Hapag-Lloyd' },
  { id: 'CMA_CGM', label: 'CMA CGM' },
];

const SOURCE_OPTIONS = [
  { id: 'ALL', label: 'All Reporting Sources' },
  { id: 'PROVIDER_REPORTED', label: 'Provider Reported (APIM)' },
  { id: 'OBSERVED_INTERNAL', label: 'LogisticsHQ Observed' },
];

/**
 * ApiConsumptionPage.jsx
 *
 * Centralized administration dashboard for Carrier API Consumption & Quota Telemetry.
 * Multi-carrier architecture supporting MSC, Maersk, Hapag-Lloyd, and CMA CGM.
 */
export default function ApiConsumptionPage() {
  const { hasRole, can } = useRBAC();
  const [searchParams, setSearchParams] = useSearchParams();

  // RBAC Permission Check
  const isAuthorized =
    hasRole('ADMIN') ||
    hasRole('SUPER_ADMIN') ||
    hasRole('CARRIER_MANAGER') ||
    hasRole('OWNER') ||
    can('SETTINGS', 'READ');

  const canSync =
    hasRole('ADMIN') ||
    hasRole('SUPER_ADMIN') ||
    hasRole('CARRIER_MANAGER') ||
    hasRole('OWNER');

  // Filter States
  const [selectedPeriod, setSelectedPeriod] = useState(searchParams.get('period') || 'CURRENT_MONTH');
  const [selectedCarrier, setSelectedCarrier] = useState(searchParams.get('carrier') || 'ALL');
  const [selectedSource, setSelectedSource] = useState(searchParams.get('source') || 'ALL');
  const [startDate, setStartDate] = useState(searchParams.get('start_date') || '');
  const [endDate, setEndDate] = useState(searchParams.get('end_date') || '');
  const [dateValidationError, setDateValidationError] = useState('');

  // Active view tab: 'overview' | 'carriers' | 'apis' | 'charts'
  const [activeTab, setActiveTab] = useState(searchParams.get('tab') || 'overview');

  // Data States
  const [overview, setOverview] = useState(null);
  const [apiItems, setApiItems] = useState([]);
  const [syncStatusList, setSyncStatusList] = useState([]);
  const [syncStatusMap, setSyncStatusMap] = useState({});
  const [isSyncingMap, setIsSyncingMap] = useState({});

  // Loading & Error States
  const [isLoading, setIsLoading] = useState(true);
  const [errorMessage, setErrorMessage] = useState('');
  const [lastRefreshedAt, setLastRefreshedAt] = useState(new Date());

  // Detail Drawer State
  const [drawerCarrier, setDrawerCarrier] = useState(null);
  const [isDrawerOpen, setIsDrawerOpen] = useState(false);

  // Sync Status index mapping
  useEffect(() => {
    const map = {};
    (syncStatusList || []).forEach((item) => {
      if (item.carrier_code) {
        map[item.carrier_code.toUpperCase()] = item;
      }
    });
    setSyncStatusMap(map);
  }, [syncStatusList]);

  // Synchronize URL search parameters
  const updateUrlParams = useCallback((params) => {
    const newParams = new URLSearchParams(searchParams);
    Object.entries(params).forEach(([key, val]) => {
      if (val && val !== 'ALL' && val !== 'CURRENT_MONTH' && val !== 'overview') {
        newParams.set(key, val);
      } else {
        newParams.delete(key);
      }
    });
    setSearchParams(newParams, { replace: true });
  }, [searchParams, setSearchParams]);

  // Main data fetcher
  const loadConsumptionData = useCallback(async () => {
    if (!isAuthorized) return;

    // Validate custom range if active
    if (selectedPeriod === 'CUSTOM') {
      const valError = validateDateRange(startDate, endDate);
      if (valError) {
        setDateValidationError(valError);
        return;
      }
    }
    setDateValidationError('');
    setIsLoading(true);
    setErrorMessage('');

    const queryParams = {
      period: selectedPeriod,
      source: selectedSource !== 'ALL' ? selectedSource : undefined,
      start_date: selectedPeriod === 'CUSTOM' ? startDate : undefined,
      end_date: selectedPeriod === 'CUSTOM' ? endDate : undefined,
      carrier: selectedCarrier !== 'ALL' ? selectedCarrier : undefined,
    };

    try {
      const [overviewData, apiBreakdownData, syncData] = await Promise.all([
        carrierConsumptionService.getOverview(queryParams),
        carrierConsumptionService.getAPIBreakdown(queryParams),
        carrierConsumptionService.getSyncStatus(selectedCarrier !== 'ALL' ? selectedCarrier : undefined),
      ]);

      setOverview(overviewData);
      setApiItems(apiBreakdownData?.items || []);
      setSyncStatusList(syncData || []);
      setLastRefreshedAt(new Date());
    } catch (err) {
      console.error('Failed to load consumption metrics:', err);
      setErrorMessage(
        err?.message || 'Failed to retrieve carrier API consumption data. Please check connection and retry.'
      );
    } finally {
      setIsLoading(false);
    }
  }, [isAuthorized, selectedPeriod, selectedSource, selectedCarrier, startDate, endDate]);

  useEffect(() => {
    loadConsumptionData();
  }, [loadConsumptionData]);

  // Handle Period Change
  const handlePeriodChange = (period) => {
    setSelectedPeriod(period);
    if (period !== 'CUSTOM') {
      setDateValidationError('');
    }
    updateUrlParams({ period, tab: activeTab, carrier: selectedCarrier, source: selectedSource });
  };

  // Handle Custom Date Apply
  const handleApplyCustomDates = () => {
    const valError = validateDateRange(startDate, endDate);
    if (valError) {
      setDateValidationError(valError);
      return;
    }
    setDateValidationError('');
    loadConsumptionData();
    updateUrlParams({
      period: 'CUSTOM',
      start_date: startDate,
      end_date: endDate,
      tab: activeTab,
      carrier: selectedCarrier,
      source: selectedSource,
    });
  };

  // Handle On-Demand Carrier Sync
  const handleTriggerSync = async (carrierCode) => {
    if (!canSync) return;
    setIsSyncingMap((prev) => ({ ...prev, [carrierCode]: true }));
    try {
      await carrierConsumptionService.syncCarrier(carrierCode, {
        period: selectedPeriod,
        start_date: selectedPeriod === 'CUSTOM' ? startDate : undefined,
        end_date: selectedPeriod === 'CUSTOM' ? endDate : undefined,
      });
      // Refresh after sync
      await loadConsumptionData();
    } catch (err) {
      console.error(`Sync failed for ${carrierCode}:`, err);
      setErrorMessage(`Failed to synchronize ${carrierCode}: ${err.message || 'Upstream gateway error'}`);
    } finally {
      setIsSyncingMap((prev) => ({ ...prev, [carrierCode]: false }));
    }
  };

  // Handle Inspect Carrier Drawer
  const handleInspectCarrier = async (carrierItem) => {
    const carrierCode = (carrierItem.carrier_code || carrierItem.carrierCode || 'MSC').toUpperCase();
    try {
      const detailed = await carrierConsumptionService.getCarrierConsumption(carrierCode, {
        period: selectedPeriod,
        start_date: selectedPeriod === 'CUSTOM' ? startDate : undefined,
        end_date: selectedPeriod === 'CUSTOM' ? endDate : undefined,
        source: selectedSource !== 'ALL' ? selectedSource : undefined,
      });
      setDrawerCarrier({ ...carrierItem, ...detailed });
    } catch {
      // Fallback to basic carrier item if detailed call fails
      setDrawerCarrier(carrierItem);
    }
    setIsDrawerOpen(true);
  };

  // If user is not authorized, render clean 403 Forbidden alert
  if (!isAuthorized) {
    return (
      <div className="consumption-page-container" data-testid="consumption-unauthorized">
        <div className="unauthorized-card">
          <div className="unauthorized-icon">
            <ShieldAlert size={48} className="text-red" />
          </div>
          <h2>Administrative Access Restricted</h2>
          <p>
            The Carrier API Consumption dashboard is restricted to authorized LogisticsHQ SuperPortal
            administrators and Carrier Managers.
          </p>
          <div className="unauthorized-footer">
            <span>Required Role: SUPER_ADMIN, ADMIN, or CARRIER_MANAGER</span>
          </div>
        </div>
      </div>
    );
  }

  // Filtered carriers for display
  const carrierList = useMemo(() => {
    const rawList = overview?.carriers || [];
    if (selectedCarrier === 'ALL') return rawList;
    return rawList.filter(
      (c) => (c.carrier_code || c.carrierCode || '').toUpperCase() === selectedCarrier.toUpperCase()
    );
  }, [overview, selectedCarrier]);

  return (
    <div className="consumption-page-container" data-testid="api-consumption-page">
      {/* ── 1. Page Header ─────────────────────────────────────────────── */}
      <div className="consumption-page-header">
        <div className="header-left">
          <div className="header-badge-row">
            <span className="header-tag blue">SuperPortal Administration</span>
            <span className="header-tag green">Carrier Independent</span>
            <span className="header-tag purple">Telemetry & Quotas</span>
          </div>
          <h1 className="header-title">Carrier API Consumption</h1>
          <p className="header-subtitle">
            Centralized visibility into API traffic volume, success rates, and quota consumption across integrated shipping carriers.
          </p>
        </div>

        <div className="header-actions">
          <div className="freshness-indicator">
            <Clock size={13} className="text-muted" />
            <span className="freshness-text">
              Last updated: {lastRefreshedAt.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}
            </span>
          </div>
          <button
            type="button"
            className="header-btn-refresh"
            onClick={loadConsumptionData}
            disabled={isLoading}
            data-testid="refresh-btn"
          >
            <RefreshCw size={14} className={isLoading ? 'spin' : ''} />
            <span>Refresh</span>
          </button>
        </div>
      </div>

      {/* ── 2. Error Banner (if error occurred) ─────────────────────────── */}
      {errorMessage && (
        <div className="consumption-error-banner" data-testid="consumption-error-banner">
          <AlertTriangle size={18} className="text-red flex-shrink-0" />
          <div className="error-content">
            <strong>Error Loading Telemetry</strong>
            <p>{errorMessage}</p>
          </div>
          <button type="button" className="error-retry-btn" onClick={loadConsumptionData}>
            Retry
          </button>
        </div>
      )}

      {/* ── 3. Filter Bar (Period, Carrier, Source, Custom Dates) ──────── */}
      <div className="consumption-filter-card" data-testid="consumption-filter-bar">
        {/* Period Selector Tabs */}
        <div className="period-tabs-row">
          <div className="period-tabs-group" role="tablist">
            {PERIOD_OPTIONS.map((opt) => (
              <button
                key={opt.id}
                type="button"
                role="tab"
                aria-selected={selectedPeriod === opt.id}
                className={`period-tab-btn ${selectedPeriod === opt.id ? 'active' : ''}`}
                onClick={() => handlePeriodChange(opt.id)}
                data-testid={`period-tab-${opt.id.toLowerCase()}`}
              >
                {opt.label}
              </button>
            ))}
          </div>

          {/* Carrier & Source Filters */}
          <div className="filter-dropdowns-group">
            {/* Carrier Filter */}
            <div className="filter-item">
              <label htmlFor="carrier-select" className="filter-label">Carrier</label>
              <select
                id="carrier-select"
                className="filter-select"
                value={selectedCarrier}
                onChange={(e) => {
                  setSelectedCarrier(e.target.value);
                  updateUrlParams({ carrier: e.target.value, period: selectedPeriod, source: selectedSource });
                }}
                data-testid="carrier-filter-select"
              >
                {CARRIER_OPTIONS.map((opt) => (
                  <option key={opt.id} value={opt.id}>
                    {opt.label}
                  </option>
                ))}
              </select>
            </div>

            {/* Source Filter */}
            <div className="filter-item">
              <label htmlFor="source-select" className="filter-label">Reporting Source</label>
              <select
                id="source-select"
                className="filter-select"
                value={selectedSource}
                onChange={(e) => {
                  setSelectedSource(e.target.value);
                  updateUrlParams({ source: e.target.value, period: selectedPeriod, carrier: selectedCarrier });
                }}
                data-testid="source-filter-select"
              >
                {SOURCE_OPTIONS.map((opt) => (
                  <option key={opt.id} value={opt.id}>
                    {opt.label}
                  </option>
                ))}
              </select>
            </div>
          </div>
        </div>

        {/* Custom Date Range Picker (rendered only when CUSTOM is active) */}
        {selectedPeriod === 'CUSTOM' && (
          <div className="custom-date-picker-row" data-testid="custom-date-picker">
            <div className="date-input-group">
              <Calendar size={14} className="date-icon" />
              <label htmlFor="start-date-input" className="date-label">Start Date</label>
              <input
                id="start-date-input"
                type="date"
                className="date-input"
                value={startDate}
                onChange={(e) => setStartDate(e.target.value)}
                data-testid="start-date-input"
              />
            </div>

            <div className="date-input-group">
              <Calendar size={14} className="date-icon" />
              <label htmlFor="end-date-input" className="date-label">End Date</label>
              <input
                id="end-date-input"
                type="date"
                className="date-input"
                value={endDate}
                onChange={(e) => setEndDate(e.target.value)}
                data-testid="end-date-input"
              />
            </div>

            <button
              type="button"
              className="apply-dates-btn"
              onClick={handleApplyCustomDates}
              data-testid="apply-custom-dates-btn"
            >
              Apply Range
            </button>
          </div>
        )}

        {/* Custom Date Validation Error */}
        {dateValidationError && (
          <div className="date-validation-alert" data-testid="date-validation-error">
            <AlertTriangle size={14} />
            <span>{dateValidationError}</span>
          </div>
        )}
      </div>

      {/* ── 4. Top KPI Cards ───────────────────────────────────────────── */}
      <ConsumptionKpiCards
        overview={overview}
        isLoading={isLoading}
        selectedPeriod={selectedPeriod}
        selectedSource={selectedSource}
      />

      {/* ── 5. Section Switcher Tabs ───────────────────────────────────── */}
      <div className="consumption-section-nav" role="tablist">
        <button
          type="button"
          className={`section-tab-btn ${activeTab === 'overview' ? 'active' : ''}`}
          onClick={() => {
            setActiveTab('overview');
            updateUrlParams({ tab: 'overview', period: selectedPeriod, carrier: selectedCarrier });
          }}
          data-testid="section-tab-overview"
        >
          <Layers size={15} />
          <span>Overview</span>
        </button>

        <button
          type="button"
          className={`section-tab-btn ${activeTab === 'carriers' ? 'active' : ''}`}
          onClick={() => {
            setActiveTab('carriers');
            updateUrlParams({ tab: 'carriers', period: selectedPeriod, carrier: selectedCarrier });
          }}
          data-testid="section-tab-carriers"
        >
          <Ship size={15} />
          <span>Carrier Summary</span>
        </button>

        <button
          type="button"
          className={`section-tab-btn ${activeTab === 'apis' ? 'active' : ''}`}
          onClick={() => {
            setActiveTab('apis');
            updateUrlParams({ tab: 'apis', period: selectedPeriod, carrier: selectedCarrier });
          }}
          data-testid="section-tab-apis"
        >
          <List size={15} />
          <span>API-Level Breakdown ({apiItems.length})</span>
        </button>

        <button
          type="button"
          className={`section-tab-btn ${activeTab === 'charts' ? 'active' : ''}`}
          onClick={() => {
            setActiveTab('charts');
            updateUrlParams({ tab: 'charts', period: selectedPeriod, carrier: selectedCarrier });
          }}
          data-testid="section-tab-charts"
        >
          <BarChart3 size={15} />
          <span>Visualizations</span>
        </button>
      </div>

      {/* ── 6. Section Content ─────────────────────────────────────────── */}
      {activeTab === 'overview' && (
        <div className="section-content-column">
          <CarrierConsumptionTable
            carriers={carrierList}
            syncStatusMap={syncStatusMap}
            isSyncingMap={isSyncingMap}
            onTriggerSync={handleTriggerSync}
            onInspectCarrier={handleInspectCarrier}
            isLoading={isLoading}
            canSync={canSync}
          />
          <ConsumptionChartsSection
            carriers={carrierList}
            apiItems={apiItems}
            totalRequests={overview?.total_requests || 0}
            successfulRequests={overview?.successful_requests || 0}
            failedRequests={overview?.failed_requests || 0}
            isLoading={isLoading}
          />
          <ApiBreakdownTable
            items={apiItems}
            isLoading={isLoading}
            selectedCarrier={selectedCarrier}
          />
        </div>
      )}

      {activeTab === 'carriers' && (
        <div className="section-content-column">
          <CarrierConsumptionTable
            carriers={carrierList}
            syncStatusMap={syncStatusMap}
            isSyncingMap={isSyncingMap}
            onTriggerSync={handleTriggerSync}
            onInspectCarrier={handleInspectCarrier}
            isLoading={isLoading}
            canSync={canSync}
          />
        </div>
      )}

      {activeTab === 'apis' && (
        <div className="section-content-column">
          <ApiBreakdownTable
            items={apiItems}
            isLoading={isLoading}
            selectedCarrier={selectedCarrier}
          />
        </div>
      )}

      {activeTab === 'charts' && (
        <div className="section-content-column">
          <ConsumptionChartsSection
            carriers={carrierList}
            apiItems={apiItems}
            totalRequests={overview?.total_requests || 0}
            successfulRequests={overview?.successful_requests || 0}
            failedRequests={overview?.failed_requests || 0}
            isLoading={isLoading}
          />
        </div>
      )}

      {/* ── 7. Slide-Out Carrier Detail Drawer ─────────────────────────── */}
      <CarrierDetailDrawer
        isOpen={isDrawerOpen}
        carrierData={drawerCarrier}
        onClose={() => {
          setIsDrawerOpen(false);
          setDrawerCarrier(null);
        }}
        canViewSensitive={canSync}
      />
    </div>
  );
}

