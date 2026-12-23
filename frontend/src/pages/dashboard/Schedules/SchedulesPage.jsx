import { useState, useEffect } from 'react';
import { useNavigate, useSearchParams } from 'react-router-dom';
import toast from 'react-hot-toast';
import {
  Compass,
  Ship,
  Anchor,
  Clock,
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
import ScheduleErrorNotice from './ScheduleErrorNotice';
import { friendlyScheduleError } from './scheduleErrors';
import './SchedulesPage.css';

const MODULES = [
  { id: 'commercial', label: 'Sailing Schedules', Icon: Compass, testId: 'link-to-commercial-schedules',
    hint: 'Find sailings between two ports and turn one into a quote request.' },
  { id: 'operational', label: 'Vessel Voyages', Icon: Anchor, testId: 'link-to-operational-schedules',
    hint: 'Look up a vessel by name or IMO number and see every port on its route.' },
  { id: 'jit', label: 'Port Call Times', Icon: Clock, testId: 'link-to-jit-events',
    hint: 'Live arrival, berthing and departure times reported for each port call.' },
  { id: 'contract_rates', label: 'Contract Rates', Icon: Receipt, testId: 'link-to-contract-rates',
    hint: 'Your agreed rates with the carrier, by route and container size.' },
  { id: 'referential', label: 'Reference Data', Icon: BookOpen, testId: 'link-to-referential',
    hint: 'Look up port codes, vessels, container event codes and HS codes.' },
];

const SYNC_STATUS_TEXT = {
  FRESH: 'Up to date',
  STALE: 'Out of date',
  SYNCING: 'Updating…',
  FAILED: 'Last update failed',
};

function formatSyncTime(value) {
  if (!value) return null;
  const d = new Date(value);
  if (Number.isNaN(d.getTime())) return null;
  return d.toLocaleString(undefined, { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' });
}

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
      } catch {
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
      toast.success(`Schedules updated from ${carrier.toUpperCase()}`);
      if (res) setSyncMetadata(res);
      if (activeTab === 'routes' && routesSearchCriteria) {
        executeRouteSearch(routesSearchCriteria);
      }
    } catch (err) {
      const e = friendlyScheduleError(err, carrier);
      toast.error(`${e.title}. ${e.message}`);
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
      setRoutesError(friendlyScheduleError(err, carrier, 'Check the port codes and dates, then try again.'));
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

  // Page title and one-line explanation for the selected tool
  const carrierName = isOne ? 'ONE' : 'MSC';
  const moduleTitles = {
    commercial: `${carrierName} sailing schedules`,
    operational: `${carrierName} vessel voyages`,
    jit: `${carrierName} port call times`,
    contract_rates: `${carrierName} contract rates`,
    referential: 'Reference data',
  };
  const moduleMeta = Object.fromEntries(
    MODULES.map((m) => [m.id, { title: moduleTitles[m.id], subtitle: m.hint }]),
  );

  const currentMeta = moduleMeta[activeModule] || moduleMeta.commercial;

  return (
    <div className="schedules-page-container">
      {/* ── 1. Page Header ── */}
      <div className="schedules-page-header">
        <div className="sph-top-row">
          <div className="sph-left">
            <span className={`sph-carrier-badge ${isOne ? 'one-carrier-badge' : ''}`}>
              {isOne ? 'ONE · Ocean Network Express' : 'MSC · Mediterranean Shipping Company'}
            </span>
            <h1 className="sph-title">{currentMeta.title}</h1>
            <p className="sph-subtitle">{currentMeta.subtitle}</p>
          </div>

          <div className="sph-carrier-picker">
            <span className="sph-carrier-label">Carrier</span>
            <div className="carrier-switch-group" role="group" aria-label="Choose carrier">
              <button
                type="button"
                className={`carrier-pill-btn ${!isOne ? 'active' : ''}`}
                onClick={() => handleCarrierChange('msc')}
                aria-pressed={!isOne}
                data-testid="carrier-select-msc"
              >
                MSC
              </button>
              <button
                type="button"
                className={`carrier-pill-btn one-btn ${isOne ? 'active' : ''}`}
                onClick={() => handleCarrierChange('one')}
                aria-pressed={isOne}
                data-testid="carrier-select-one"
              >
                ONE
              </button>
            </div>
          </div>
        </div>

        <nav className="sph-header-switcher" aria-label="Schedule tools">
          {MODULES.map(({ id, label, Icon, testId }) => (
            <button
              key={id}
              type="button"
              className={`switcher-btn ${activeModule === id ? 'active' : ''}`}
              aria-current={activeModule === id ? 'page' : undefined}
              onClick={() => {
                setActiveModule(id);
                setSearchParams((prev) => { const n = new URLSearchParams(prev); n.set('module', id); return n; });
              }}
              data-testid={testId}
            >
              <Icon size={15} />
              <span>{label}</span>
            </button>
          ))}
        </nav>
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
          {/* ── 2. Schedule data status ── */}
          <div className="schedules-sync-telemetry-bar" data-testid="schedules-sync-bar">
            <div className="stb-left">
              <span className="stb-label">Schedule data:</span>
              {syncMetadata?.sync_status ? (
                <span className={`stb-badge ${syncMetadata.sync_status.toLowerCase()}`}>
                  {SYNC_STATUS_TEXT[syncMetadata.sync_status.toUpperCase()] || syncMetadata.sync_status}
                </span>
              ) : (
                <span className="stb-badge unknown">Fetched live when you search</span>
              )}
              {formatSyncTime(syncMetadata?.fetched_at) && (
                <>
                  <span className="stb-sep">•</span>
                  <span className="stb-meta">Last updated {formatSyncTime(syncMetadata.fetched_at)}</span>
                </>
              )}
            </div>
            <div className="stb-right">
              <button
                type="button"
                className="stb-sync-btn"
                onClick={handleTriggerSync}
                disabled={isSyncing}
                data-testid="sync-now-button"
                title={`Get the latest schedules from ${carrierName}`}
              >
                <RotateCw size={13} className={isSyncing ? 'spinning' : ''} />
                <span>{isSyncing ? 'Updating…' : `Refresh from ${carrierName}`}</span>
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

          <ScheduleErrorNotice
            error={routesError}
            onRetry={routesSearchCriteria ? () => executeRouteSearch(routesSearchCriteria) : undefined}
          />

          {/* Loading State */}
          {isRoutesLoading && (
            <div className="schedules-loading-state" data-testid="routes-loading">
              <div className="loading-spinner-lg" />
              <p className="loading-title">Searching {carrierName} sailings…</p>
              <span className="loading-subtitle">Checking routes, transshipment ports and cut-off dates.</span>
            </div>
          )}

          {/* Empty State */}
          {!isRoutesLoading && routesSearched && routes.length === 0 && !routesError && (
            <div className="schedules-empty-state" data-testid="routes-empty">
              <Compass size={36} className="empty-icon" />
              <h4 className="empty-heading">No sailings found</h4>
              <p className="empty-desc">
                {carrierName} has no sailings for these ports and dates. Try a wider date range, or allow transshipment under More search options.
              </p>
            </div>
          )}

          {/* Results List */}
          {!isRoutesLoading && routes.length > 0 && (
            <div className="route-results-list" data-testid="routes-results">
              <div className="results-header-bar">
                <span className="count-txt">
                  Found <strong>{routes.length}</strong> sailing option{routes.length > 1 ? 's' : ''}
                </span>
                <span className="carrier-stamp">Live from {carrierName}</span>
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
                  itemLabel="sailing options"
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
