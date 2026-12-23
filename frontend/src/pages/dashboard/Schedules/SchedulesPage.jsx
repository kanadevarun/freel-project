import React, { useState, useEffect } from 'react';
import { useNavigate, useSearchParams, Link } from 'react-router-dom';
import toast from 'react-hot-toast';
import {
  Compass,
  Ship,
  MapPin,
  Anchor,
  Clock,
  Layers,
  Search,
  Filter,
  CheckCircle2,
  AlertCircle,
  FilePlus,
  ArrowRight,
  ExternalLink,
  Receipt,
  RotateCw,
  BookOpen,
} from 'lucide-react';
import mscCommercialSchedulesService from '../../../services/mscCommercialSchedulesService';
import commercialSchedulesService from '../../../services/commercialSchedulesService';
import IndicativeScheduleDisclaimer from './IndicativeScheduleDisclaimer';
import RouteSearchForm from './RouteSearchForm';
import RouteCard from './RouteCard';
import RouteDetailDrawer from './RouteDetailDrawer';
import CursorPagination from './CursorPagination';
import VesselScheduleSection from './VesselScheduleSection';
import PortScheduleSection from './PortScheduleSection';
import OperationalVesselSchedulePage from './OperationalVesselSchedulePage';
import JitEventsPage from './JitEventsPage';
import MscContractRatesPage from '../ContractRates/MscContractRatesPage';
import MscReferentialPage from '../Referential/MscReferentialPage';
import { resolvePort } from './portDirectory';
import './SchedulesPage.css';

export default function SchedulesPage({ defaultModule, defaultCarrier }) {
  const navigate = useNavigate();
  const [searchParams, setSearchParams] = useSearchParams();

  // Active carrier: 'msc' | 'one' (defaults to 'msc' unless specified in URL or switched)
  const initialCarrier = searchParams.get('carrier') || defaultCarrier || 'msc';
  const [carrier, setCarrier] = useState(initialCarrier);
  const isOne = carrier.toLowerCase() === 'one';

  // Active module switcher: 'commercial' | 'operational' | 'jit' | 'contract_rates' | 'referential'
  const initialModule = searchParams.get('module') || defaultModule || 'commercial';
  const [activeModule, setActiveModule] = useState(initialModule);

  // Active section tab: 'routes' | 'vessels' | 'ports'
  const initialTab = searchParams.get('tab') || 'routes';
  const [activeTab, setActiveTab] = useState(initialTab);

  // Sync / Freshness Telemetry state
  const [syncMetadata, setSyncMetadata] = useState(null);
  const [isSyncing, setIsSyncing] = useState(false);

  // ── Routes Tab State ──
  const [routesSearchCriteria, setRoutesSearchCriteria] = useState(null);
  const [routes, setRoutes] = useState([]);
  const [isRoutesLoading, setIsRoutesLoading] = useState(false);
  const [routesError, setRoutesError] = useState(null);
  const [routesSearched, setRoutesSearched] = useState(false);

  // Cursor Pagination for Routes
  const [routeCursorHistory, setRouteCursorHistory] = useState(['']);
  const [routePageIndex, setRoutePageIndex] = useState(1);
  const [routeNextCursor, setRouteNextCursor] = useState('');
  const [routeHasMore, setRouteHasMore] = useState(false);

  // Detail Drawer
  const [selectedRoute, setSelectedRoute] = useState(null);

  // Sync tab with URL
  const handleTabChange = (tab) => {
    setActiveTab(tab);
    setSearchParams((prev) => {
      const next = new URLSearchParams(prev);
      next.set('tab', tab);
      return next;
    });
  };

  // Switch Carrier
  const handleCarrierChange = (newCarrier) => {
    setCarrier(newCarrier);
    setSearchParams((prev) => {
      const next = new URLSearchParams(prev);
      next.set('carrier', newCarrier);
      return next;
    });
    setRoutes([]);
    setRoutesSearched(false);
    setRoutesError(null);
  };

  // Fetch sync metadata on mount or when carrier/tab changes
  useEffect(() => {
    let mounted = true;
    const loadSyncStatus = async () => {
      try {
        const typeMap = {
          routes: 'POINT_TO_POINT_ROUTES',
          vessels: 'VESSEL_SCHEDULES',
          ports: 'PORT_SCHEDULES',
        };
        const meta = await commercialSchedulesService.getSyncStatus(carrier, typeMap[activeTab] || '');
        if (mounted && meta) {
          setSyncMetadata(meta);
        }
      } catch (err) {
        if (mounted) setSyncMetadata(null);
      }
    };
    loadSyncStatus();
    return () => {
      mounted = false;
    };
  }, [carrier, activeTab]);

  // Trigger on-demand sync
  const handleTriggerSync = async () => {
    if (isSyncing) return;
    setIsSyncing(true);
    try {
      const typeMap = {
        routes: 'POINT_TO_POINT_ROUTES',
        vessels: 'VESSEL_SCHEDULES',
        ports: 'PORT_SCHEDULES',
      };
      const scheduleType = typeMap[activeTab] || 'POINT_TO_POINT_ROUTES';
      const res = await commercialSchedulesService.triggerSync(carrier, { scheduleType });
      toast.success(`Commercial schedules synchronized for ${carrier.toUpperCase()}`);
      if (res) setSyncMetadata(res);
      if (activeTab === 'routes' && routesSearchCriteria) {
        executeRouteSearch(routesSearchCriteria);
      }
    } catch (err) {
      toast.error(err?.response?.data?.message || err?.message || 'Sync failed');
    } finally {
      setIsSyncing(false);
    }
  };

  // Perform Route Search
  const executeRouteSearch = async (params, cursorToken = '') => {
    setIsRoutesLoading(true);
    setRoutesError(null);
    try {
      const queryPayload = {
        ...params,
        cursor: cursorToken || undefined,
      };

      const res = carrier === 'msc'
        ? await mscCommercialSchedulesService.searchRoutes(queryPayload)
        : await commercialSchedulesService.searchRoutes(carrier, queryPayload);

      const solutions = Array.isArray(res?.solutions) ? res.solutions : [];
      setRoutes(solutions);
      setRouteNextCursor(res?.next_page_cursor || '');
      setRouteHasMore(Boolean(res?.has_more));
      setRoutesSearched(true);
    } catch (err) {
      console.error('Failed to search routes:', err);
      setRoutesError(err?.message || 'Carrier server rejected route search. Please review UN/LOCODEs and date filters.');
      setRoutes([]);
    } finally {
      setIsRoutesLoading(false);
    }
  };

  const handleRouteSearchSubmit = (criteria) => {
    setRoutesSearchCriteria(criteria);
    setRouteCursorHistory(['']);
    setRoutePageIndex(1);
    executeRouteSearch(criteria, '');
  };

  const handleRouteNextPage = (token) => {
    if (!routesSearchCriteria) return;
    const nextIdx = routePageIndex + 1;
    setRoutePageIndex(nextIdx);
    setRouteCursorHistory((prev) => [...prev, token]);
    executeRouteSearch(routesSearchCriteria, token);
  };

  const handleRoutePrevPage = () => {
    if (!routesSearchCriteria || routePageIndex <= 1) return;
    const prevIdx = routePageIndex - 1;
    const prevCursor = routeCursorHistory[prevIdx - 1] || '';
    setRoutePageIndex(prevIdx);
    setRouteCursorHistory((prev) => prev.slice(0, prevIdx));
    executeRouteSearch(routesSearchCriteria, prevCursor);
  };

  // ── RFQ Workflow Integration ("Use This Route for RFQ") ──
  const handleUseRouteForRFQ = (solution) => {
    if (!solution) return;
    const legs = Array.isArray(solution.legs) ? solution.legs : [];
    const firstLeg = legs[0];
    const lastLeg = legs[legs.length - 1];

    const originCode = solution.place_of_receipt?.location?.un_location_code ||
                       firstLeg?.transport_call?.un_location_code || '';
    const destCode = solution.place_of_delivery?.location?.un_location_code ||
                     lastLeg?.transport_call?.un_location_code || '';

    const vesselName = firstLeg?.transport_call?.vessel?.vessel_name || '';
    const voyage = firstLeg?.transport_call?.carrier_voyage_number || '';
    const service = firstLeg?.transport_call?.carrier_service_code || '';
    const departureDate = firstLeg?.transport_call?.departure?.event_date_time || '';
    const arrivalDate = lastLeg?.transport_call?.arrival?.event_date_time || '';
    const transitDays = solution.total_transit_time_days || '';

    const originPort = resolvePort(originCode);
    const destPort = resolvePort(destCode);

    toast.success(`Copied corridor ${originCode} → ${destCode} to RFQ draft.`);

    // Navigate to RFQ creation with safe prefill parameters
    const rfqParams = new URLSearchParams({
      prefillRoute: 'true',
      carrier: isOne ? 'ONEY' : 'MSCU',
      carrier_name: isOne ? 'Ocean Network Express (ONE)' : 'MSC Mediterranean Shipping Company',
      origin: originCode,
      origin_name: originPort.name,
      destination: destCode,
      destination_name: destPort.name,
      vessel_name: vesselName,
      voyage_number: voyage,
      service_code: service,
      transit_time_days: String(transitDays),
      etd: departureDate ? departureDate.split('T')[0] : '',
      eta: arrivalDate ? arrivalDate.split('T')[0] : '',
    });

    navigate(`/dashboard/rfqs?${rfqParams.toString()}`);
  };

  // Module metadata for clean dynamic headers
  const moduleMeta = {
    commercial: {
      tag: 'COMMERCIAL SCHEDULES',
      title: isOne ? 'ONE Commercial Schedules' : 'MSC Commercial Schedules',
      subtitle: isOne
        ? 'Query verified point-to-point routes, vessel voyage rotations, transshipment hubs, and port calls via direct ONE DCSA integration.'
        : 'Query verified point-to-point routes, vessel voyage rotations, transshipment hubs, and port calls via direct carrier integration.',
    },
    operational: {
      tag: 'OPERATIONAL SCHEDULES',
      title: `${isOne ? 'ONE' : 'MSC'} Operational Vessel Schedules`,
      subtitle: 'Monitor carrier-published vessel rotations, live voyaging itineraries, and port calls by IMO number or Universal Service Reference.',
    },
    jit: {
      tag: 'JIT PORT CALL OPERATIONS',
      title: `${isOne ? 'ONE' : 'MSC'} Just-in-Time (JIT) Port Calls`,
      subtitle: 'Track real-time port call timestamps, nautical event milestones (pilotage, berth, cargo ops), and terminal coordination.',
    },
    contract_rates: {
      tag: 'CONTRACT RATES',
      title: `${isOne ? 'ONE' : 'MSC'} Contract Rate Explorer`,
      subtitle: isOne
        ? 'Query and simulate live ONE ocean freight rates across container sizes (20GP, 40GP, 40HC), verify corridor terms, and audit itemized accessorial surcharges.'
        : 'Retrieve and inspect MSC contract rates, evaluate trade lane applicability, verify container weight thresholds, and audit itemized accessorial surcharges.',
    },
    referential: {
      tag: 'MASTER DATA & REFERENTIAL',
      title: 'MSC Referential Master Data Explorer',
      subtitle: 'Search, inspect, and verify official reference datasets including DCSA equipment activity milestones, vessel fleet registries, UN/LOCODE port codes, and HS codes.',
    },
  };

  const currentMeta = moduleMeta[activeModule] || moduleMeta.commercial;

  return (
    <div className="schedules-page-container">
      {/* ── 1. Page Header ── */}
      <div className="schedules-page-header">
        <div className="sph-left">
          <div className="sph-badge-row">
            <span className="sph-tag">{currentMeta.tag}</span>
            <span className={`sph-carrier-badge ${isOne ? 'one-carrier-badge' : ''}`}>
              {isOne ? 'OCEAN NETWORK EXPRESS (ONE)' : 'MSC MEDITERRANEAN SHIPPING COMPANY'}
            </span>
            <span className="sph-spec-tag">
              {isOne ? 'DCSA COMMERCIAL SCHEDULES V1.0.0' : 'DCSA COMMERCIAL SCHEDULES V1.0.3'}
            </span>
            <span className="sph-live-indicator">
              <span className="sph-pulse" /> Live Adapter Connected
            </span>
          </div>
          <h1 className="sph-title">{currentMeta.title}</h1>
          <p className="sph-subtitle">{currentMeta.subtitle}</p>
        </div>

        <div className="sph-header-switcher">
          {/* Carrier Switcher Tabs */}
          <div className="carrier-switch-group" role="group" aria-label="Carrier Switcher">
            <button
              type="button"
              className={`carrier-pill-btn ${!isOne ? 'active' : ''}`}
              onClick={() => handleCarrierChange('msc')}
              data-testid="carrier-select-msc"
            >
              MSC
            </button>
            <button
              type="button"
              className={`carrier-pill-btn one-btn ${isOne ? 'active' : ''}`}
              onClick={() => handleCarrierChange('one')}
              data-testid="carrier-select-one"
            >
              ONE
            </button>
          </div>

          <button
            type="button"
            className={`switcher-btn ${activeModule === 'commercial' ? 'active' : ''}`}
            onClick={() => {
              setActiveModule('commercial');
              setSearchParams(prev => { const n = new URLSearchParams(prev); n.set('module', 'commercial'); return n; });
            }}
            data-testid="link-to-commercial-schedules"
          >
            <Compass size={15} />
            <span>Commercial Schedules</span>
          </button>
          <button
            type="button"
            className={`switcher-btn ${activeModule === 'operational' ? 'active' : ''}`}
            onClick={() => {
              setActiveModule('operational');
              setSearchParams(prev => { const n = new URLSearchParams(prev); n.set('module', 'operational'); return n; });
            }}
            data-testid="link-to-operational-schedules"
          >
            <Anchor size={15} />
            <span>Operational Schedules</span>
          </button>
          <button
            type="button"
            className={`switcher-btn ${activeModule === 'jit' ? 'active' : ''}`}
            onClick={() => {
              setActiveModule('jit');
              setSearchParams(prev => { const n = new URLSearchParams(prev); n.set('module', 'jit'); return n; });
            }}
            data-testid="link-to-jit-events"
          >
            <Clock size={15} />
            <span>JIT Port Calls</span>
          </button>
          <button
            type="button"
            className={`switcher-btn ${activeModule === 'contract_rates' ? 'active' : ''}`}
            onClick={() => {
              setActiveModule('contract_rates');
              setSearchParams(prev => { const n = new URLSearchParams(prev); n.set('module', 'contract_rates'); return n; });
            }}
            data-testid="link-to-contract-rates"
          >
            <Receipt size={15} />
            <span>Contract Rates</span>
          </button>
          <button
            type="button"
            className={`switcher-btn ${activeModule === 'referential' ? 'active' : ''}`}
            onClick={() => {
              setActiveModule('referential');
              setSearchParams(prev => { const n = new URLSearchParams(prev); n.set('module', 'referential'); return n; });
            }}
            data-testid="link-to-referential"
          >
            <BookOpen size={15} />
            <span>Referential</span>
          </button>
        </div>
      </div>

      {/* ── Operational Schedules Module ── */}
      {activeModule === 'operational' && (
        <div style={{ marginTop: '12px' }}>
          <OperationalVesselSchedulePage embedded={true} carrier={carrier} />
        </div>
      )}

      {/* ── JIT Port Calls Module ── */}
      {activeModule === 'jit' && (
        <div style={{ marginTop: '12px' }}>
          <JitEventsPage embedded={true} carrier={carrier} />
        </div>
      )}

      {/* ── Contract Rates Module ── */}
      {activeModule === 'contract_rates' && (
        <div style={{ marginTop: '12px' }}>
          <MscContractRatesPage embedded={true} defaultCarrier={carrier} />
        </div>
      )}

      {/* ── Master Data & Referential Module ── */}
      {activeModule === 'referential' && (
        <div style={{ marginTop: '12px' }}>
          <MscReferentialPage embedded={true} />
        </div>
      )}

      {/* ── Commercial Schedules Module ── */}
      {activeModule === 'commercial' && (
        <>
          {/* ── 2. Sync Telemetry & Freshness Bar ── */}
          <div className="schedules-sync-telemetry-bar" data-testid="schedules-sync-bar">
        <div className="stb-left">
          <span className="stb-label">Carrier:</span>
          <span className={`stb-carrier-tag ${isOne ? 'one' : 'msc'}`}>{isOne ? 'ONE (ONEY)' : 'MSC (MSCU)'}</span>
          <span className="stb-sep">•</span>
          <span className="stb-label">Status:</span>
          <span className={`stb-badge ${syncMetadata?.sync_status?.toLowerCase() || 'fresh'}`}>
            {syncMetadata?.sync_status || 'FRESH'}
          </span>
          <span className="stb-sep">•</span>
          <span className="stb-meta">
            Last Synced: {syncMetadata?.fetched_at ? new Date(syncMetadata.fetched_at).toLocaleTimeString() : 'Verified (Relational Persistence)'}
          </span>
        </div>
        <div className="stb-right">
          <button
            type="button"
            className="stb-sync-btn"
            onClick={handleTriggerSync}
            disabled={isSyncing}
            data-testid="sync-now-button"
            title="Trigger an on-demand commercial schedules synchronization"
          >
            <RotateCw size={13} className={isSyncing ? 'spinning' : ''} />
            <span>{isSyncing ? 'Synchronizing...' : 'Sync Now'}</span>
          </button>
        </div>
      </div>

      {/* ── 3. Top Navigation Tabs ── */}
      <div className="schedules-tabs-bar" role="tablist">
        <button
          type="button"
          role="tab"
          aria-selected={activeTab === 'routes'}
          className={`schedules-tab-btn ${activeTab === 'routes' ? 'active' : ''}`}
          onClick={() => handleTabChange('routes')}
        >
          <Compass size={16} />
          <span>Point-to-Point Routes</span>
          {routes.length > 0 && (
            <span className="tab-badge">{routes.length}</span>
          )}
        </button>

        <button
          type="button"
          role="tab"
          aria-selected={activeTab === 'vessels'}
          className={`schedules-tab-btn ${activeTab === 'vessels' ? 'active' : ''}`}
          onClick={() => handleTabChange('vessels')}
        >
          <Ship size={16} />
          <span>Vessel Schedules</span>
        </button>

        <button
          type="button"
          role="tab"
          aria-selected={activeTab === 'ports'}
          className={`schedules-tab-btn ${activeTab === 'ports' ? 'active' : ''}`}
          onClick={() => handleTabChange('ports')}
        >
          <Anchor size={16} />
          <span>Port Schedules</span>
        </button>
      </div>

      {/* ── 4. Tab Content ── */}
      {activeTab === 'routes' && (
        <div className="routes-tab-view" data-testid="routes-tab-view">
          <IndicativeScheduleDisclaimer variant="banner" />

          {/* Search Form */}
          <RouteSearchForm
            onSearch={handleRouteSearchSubmit}
            isLoading={isRoutesLoading}
            carrier={carrier}
          />

          {/* API Error Box */}
          {routesError && (
            <div className="results-alert-box error" role="alert">
              <AlertCircle size={18} />
              <div className="msg-content">
                <strong>Schedule Query Notice:</strong>
                <p>{routesError}</p>
              </div>
            </div>
          )}

          {/* Loading State */}
          {isRoutesLoading && (
            <div className="schedules-loading-state" data-testid="routes-loading">
              <div className="loading-spinner-lg" />
              <p className="loading-title">Querying {isOne ? 'ONE' : 'MSC'} Point-to-Point Routes</p>
              <span className="loading-subtitle">Inspecting commercial corridors, transshipment hubs, and cut-off deadlines...</span>
            </div>
          )}

          {/* Empty State */}
          {!isRoutesLoading && routesSearched && routes.length === 0 && !routesError && (
            <div className="schedules-empty-state" data-testid="routes-empty">
              <Compass size={36} className="empty-icon" />
              <h4 className="empty-heading">No Commercial Routes Available</h4>
              <p className="empty-desc">
                {isOne ? 'ONE' : 'MSC'} reported no available sailings matching the selected corridor and date parameters. Try broadening your departure date window or adjusting transshipment options.
              </p>
            </div>
          )}

          {/* Results List */}
          {!isRoutesLoading && routes.length > 0 && (
            <div className="route-results-list" data-testid="routes-results">
              <div className="results-header-bar">
                <span className="count-txt">
                  Found <strong>{routes.length}</strong> Route Option{routes.length > 1 ? 's' : ''}
                </span>
                <span className="carrier-stamp">Validated {isOne ? 'ONE' : 'MSC'} DCSA Routes</span>
              </div>

              {routes.map((solution, idx) => (
                <RouteCard
                  key={idx}
                  solution={solution}
                  index={idx}
                  onSelectRoute={(sol) => setSelectedRoute(sol)}
                  onUseForRFQ={handleUseRouteForRFQ}
                  carrier={carrier}
                />
              ))}

              {/* Cursor Pagination (Rendered when supported by carrier or when cursor present) */}
              {(!isOne || routeNextCursor) && (
                <CursorPagination
                  pageIndex={routePageIndex}
                  hasMore={routeHasMore}
                  nextCursor={routeNextCursor}
                  canPrev={routePageIndex > 1}
                  onNextPage={handleRouteNextPage}
                  onPrevPage={handleRoutePrevPage}
                  isLoading={isRoutesLoading}
                  totalItems={routes.length}
                  itemLabel="route solutions"
                />
              )}
            </div>
          )}

          {/* Route Detail Drawer */}
          <RouteDetailDrawer
            solution={selectedRoute}
            isOpen={Boolean(selectedRoute)}
            onClose={() => setSelectedRoute(null)}
            onUseForRFQ={handleUseRouteForRFQ}
            carrier={carrier}
          />
        </div>
      )}

      {activeTab === 'vessels' && (
        <VesselScheduleSection carrier={carrier} />
      )}

      {activeTab === 'ports' && (
        <PortScheduleSection carrier={carrier} />
      )}
        </>
      )}
    </div>
  );
}
