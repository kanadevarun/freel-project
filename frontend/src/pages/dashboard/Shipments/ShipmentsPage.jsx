import { useState, useEffect, useCallback, useRef } from 'react';
import { useNavigate } from 'react-router-dom';
import toast from 'react-hot-toast';
import shipmentService from '../../../services/shipmentService';
import {
  Search, RotateCw, AlertTriangle, Ship, Package,
  MapPin, MoreVertical, ExternalLink,
  Activity, CheckCircle, Lock, X, Eye, Download,
  Plus, TrendingUp, ArrowLeft
} from 'lucide-react';
import CustomDropdown from './CustomDropdown';
import SHCBadge from '../../../components/common/SHCBadge';
import {
  buildListQuery, containerCount, daysLate, formatDate, formatDateTime, problemSummary,
  progressFor, shipmentsToCsv, statusLabel, trackingState,
} from './shipmentListModel';
import { isAir } from '../../../utils/air';
import { AIRPORTS } from '../../public/trade-intelligence/references/airport-directory/data';
import './Shipments.css';

// ─── Helpers ─────────────────────────────────────────────────────────────────
const PORT_INFO_MAP = {
  INNSA: 'Nhava Sheva', INBOM: 'Mumbai', INMAA: 'Chennai', INCOK: 'Cochin', INMUN: 'Mundra',
  NLRTM: 'Rotterdam', BEANR: 'Antwerp', DEHAM: 'Hamburg', DEBRV: 'Bremerhaven',
  CNSHA: 'Shanghai', CNNGB: 'Ningbo', CNSZX: 'Shenzhen', SGSIN: 'Singapore',
  USLAX: 'Los Angeles', USLGB: 'Long Beach', USNYC: 'New York', USSAV: 'Savannah',
  AEJEA: 'Jebel Ali', GBLON: 'London', GBFXT: 'Felixstowe', FRLEH: 'Le Havre',
  JPTYO: 'Tokyo', JPYOK: 'Yokohama', KRPUS: 'Busan',
};

const AIRPORT_BY_CODE = Object.fromEntries(AIRPORTS.map((a) => [a.iata, a]));

const parsePort = (code) => {
  if (!code) return { code: '—', name: '' };
  const clean = String(code).toUpperCase().trim();
  return { code: clean, name: PORT_INFO_MAP[clean] || AIRPORT_BY_CODE[clean]?.city || '' };
};

// ─── Row Actions Dropdown ────────────────────────────────────────────────────
function RowActions({ shipment, onNavigate }) {
  const [open, setOpen] = useState(false);
  const ref = useRef(null);

  useEffect(() => {
    const handler = (e) => { if (ref.current && !ref.current.contains(e.target)) setOpen(false); };
    document.addEventListener('mousedown', handler);
    return () => document.removeEventListener('mousedown', handler);
  }, []);

  return (
    <div className="sl-row-actions" ref={ref} onClick={(e) => e.stopPropagation()}>
      <button className="sl-actions-btn" onClick={() => setOpen(!open)} aria-label="Row actions">
        <MoreVertical size={16} />
      </button>
      {open && (
        <div className="sl-actions-dropdown">
          <button className="sl-action-item" onClick={() => { setOpen(false); onNavigate(`/dashboard/shipments/${shipment.id}`); }}>
            <Eye size={14} /> Open shipment
          </button>
          <button className="sl-action-item" onClick={() => { setOpen(false); onNavigate(`/dashboard/tracking?shipmentId=${shipment.id}`); }}>
            <Activity size={14} /> Open tracking
          </button>
          {shipment.active_exceptions_count > 0 && (
            <button className="sl-action-item sl-action-warn" onClick={() => { setOpen(false); onNavigate(`/dashboard/shipments/${shipment.id}`); }}>
              <AlertTriangle size={14} /> Review problems
            </button>
          )}
          {shipment.booking_id && (
            <>
              <div className="sl-action-divider" />
              <button className="sl-action-item" onClick={() => { setOpen(false); onNavigate(`/dashboard/bookings/${shipment.booking_id}`); }}>
                <ExternalLink size={14} /> Open booking
              </button>
            </>
          )}
        </div>
      )}
    </div>
  );
}

// ─── KPI Card ───────────────────────────────────────────────────────────────
function KpiCard({ icon, label, value, trend, trendContext, trendUp, isAlert, active, onClick, colorTheme, watermarkIcon, loading }) {
  return (
    <button
      className={`sl-kpi-card ${colorTheme ? `theme-${colorTheme}` : ''}${active ? ' sl-kpi-active' : ''}`}
      onClick={onClick}
    >
      {watermarkIcon && (
        <div className="sl-kpi-watermark">
          {watermarkIcon}
        </div>
      )}
      <div className="sl-kpi-top">
        <span className="sl-kpi-label">{label}</span>
        <div className={`sl-kpi-icon-wrap icon-${colorTheme || 'neutral'}`}>
          {icon}
        </div>
      </div>
      <div className="sl-kpi-value-row">
        {loading ? <span className="sl-kpi-skeleton-val" /> : <span className="sl-kpi-value">{value}</span>}
      </div>
      <div className="sl-kpi-bottom">
        <div className={`sl-kpi-trend-pill ${isAlert ? 'trend-alert' : trendUp ? 'trend-up' : 'trend-neutral'}`}>
          {trendUp && !isAlert && <TrendingUp size={10} />}
          {isAlert && <AlertTriangle size={10} />}
          <span className="trend-val">{trend}</span>
          {trendContext && <span className="trend-ctx">{trendContext}</span>}
        </div>
      </div>
    </button>
  );
}

// ─── Skeleton Row ────────────────────────────────────────────────────────────
function SkeletonRow() {
  return (
    <tr className="sl-skeleton-row">
      {[120, 140, 130, 120, 130, 120, 90, 40].map((w, i) => (
        <td key={i}><span className="sl-skel" style={{ width: w }} /></td>
      ))}
    </tr>
  );
}

// ─── Main Page ───────────────────────────────────────────────────────────────
const IN_TRANSIT_STATUSES = 'DEPARTED,IN_TRANSIT';

const STATUS_OPTIONS = [
  { value: 'ALL', label: 'All statuses' },
  { value: 'BOOKING_PENDING', label: 'Booking pending' },
  { value: 'BOOKED', label: 'Booked' },
  { value: IN_TRANSIT_STATUSES, label: 'In transit' },
  { value: 'ARRIVED', label: 'Arrived' },
  { value: 'DELIVERED', label: 'Delivered' },
  { value: 'EXCEPTION', label: 'On hold' },
];

const CARRIER_OPTIONS = [
  { value: 'ALL', label: 'All carriers' },
  { value: 'MAEU', label: 'Maersk (MAEU)' },
  { value: 'MSCU', label: 'MSC (MSCU)' },
  { value: 'CMDU', label: 'CMA CGM (CMDU)' },
  { value: 'COSU', label: 'COSCO (COSU)' },
  { value: 'HLCU', label: 'Hapag-Lloyd (HLCU)' },
  { value: 'HMMU', label: 'HMM (HMMU)' },
  { value: 'ONEY', label: 'ONE (ONEY)' },
];

const UPDATED_OPTIONS = [
  { value: 0, label: 'Any time' },
  { value: 1, label: 'Last 24 hours' },
  { value: 7, label: 'Last 7 days' },
  { value: 30, label: 'Last 30 days' },
];

const EXPORT_LIMIT = 500;

const pctOf = (part, total) => (total > 0 ? `${Math.round(((part || 0) / total) * 100)}%` : '0%');

export default function ShipmentsPage() {
  const navigate = useNavigate();

  const [shipments, setShipments] = useState([]);
  const [kpis, setKpis] = useState({ total_shipments: 0, in_transit: 0, arrived: 0, delivered: 0, exceptions: 0, ready_for_closure: 0 });
  const [pagination, setPagination] = useState({ current_page: 1, page_size: 10, total_items: 0, total_pages: 1 });
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(null);
  const [exporting, setExporting] = useState(false);

  const [searchInput, setSearchInput] = useState('');
  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState('ALL');
  const [view, setView] = useState('ALL');
  const [carrierFilter, setCarrierFilter] = useState('ALL');
  const [updatedWithinDays, setUpdatedWithinDays] = useState(0);
  const [page, setPage] = useState(1);
  const [pageSize, setPageSize] = useState(10);

  // Search as you type, but only ask the server once typing pauses.
  useEffect(() => {
    if (searchInput === search) return undefined;
    const t = setTimeout(() => { setSearch(searchInput); setPage(1); }, 300);
    return () => clearTimeout(t);
  }, [searchInput, search]);

  const hasActiveFilters = Boolean(search) || statusFilter !== 'ALL' || view !== 'ALL' || carrierFilter !== 'ALL' || updatedWithinDays > 0;

  const filterQuery = useCallback((overrides = {}) => buildListQuery({
    page, limit: pageSize, status: statusFilter, search, carrier: carrierFilter, updatedWithinDays, view, ...overrides,
  }), [page, pageSize, statusFilter, search, carrierFilter, updatedWithinDays, view]);

  const loadShipments = useCallback(async () => {
    try {
      setLoading(true);
      setError(null);
      const res = await shipmentService.getShipments(filterQuery());
      const rawList = res?.shipments || res?.data?.shipments || (Array.isArray(res?.data) ? res.data : []);
      const rawKpis = res?.kpis || res?.data?.kpis || {};
      setShipments(rawList);
      setKpis({
        total_shipments: rawKpis.total_shipments ?? rawKpis.total ?? rawList.length,
        in_transit: rawKpis.in_transit ?? 0,
        arrived: rawKpis.arrived ?? 0,
        delivered: rawKpis.delivered ?? 0,
        exceptions: rawKpis.exceptions ?? 0,
        ready_for_closure: rawKpis.ready_for_closure ?? 0,
      });
      setPagination(res?.pagination || res?.data?.pagination || {
        current_page: page,
        page_size: pageSize,
        total_items: rawList.length,
        total_pages: 1,
      });
    } catch (err) {
      console.error('Failed to load shipments:', err);
      setError("We couldn't load your shipments. Check your connection and try again.");
    } finally {
      setLoading(false);
    }
  }, [filterQuery, page, pageSize]);

  useEffect(() => { loadShipments(); }, [loadShipments]);

  // KPI cards act as quick filters; clicking the active one clears it.
  const pickStatus = (status) => { setView('ALL'); setStatusFilter((s) => (s === status ? 'ALL' : status)); setPage(1); };
  const pickView = (next) => { setStatusFilter('ALL'); setView((v) => (v === next ? 'ALL' : next)); setPage(1); };
  const handlePageChange = (p) => { if (p >= 1 && p <= pagination.total_pages) setPage(p); };
  const clearFilters = () => {
    setSearchInput(''); setSearch(''); setStatusFilter('ALL'); setView('ALL');
    setCarrierFilter('ALL'); setUpdatedWithinDays(0); setPage(1);
  };

  const handleExport = async () => {
    try {
      setExporting(true);
      const res = await shipmentService.getShipments(filterQuery({ page: 1, limit: EXPORT_LIMIT }));
      const list = res?.shipments || res?.data?.shipments || [];
      if (!list.length) {
        toast('No shipments to export with these filters.');
        return;
      }
      const blob = new Blob([`\uFEFF${shipmentsToCsv(list)}`], { type: 'text/csv;charset=utf-8' });
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = `shipments-${new Date().toISOString().slice(0, 10)}.csv`;
      document.body.appendChild(a);
      a.click();
      a.remove();
      URL.revokeObjectURL(url);
      const total = res?.pagination?.total_items ?? list.length;
      toast.success(total > list.length
        ? `Exported the first ${list.length} of ${total} shipments. Narrow the filters to export the rest.`
        : `Exported ${list.length} shipment${list.length === 1 ? '' : 's'}.`);
    } catch (err) {
      console.error('Export failed:', err);
      toast.error("Couldn't export shipments. Try again.");
    } finally {
      setExporting(false);
    }
  };

  const total = kpis.total_shipments || 0;
  const cur = pagination.current_page;
  const lastPage = pagination.total_pages;
  const pageNums = [];
  for (let i = Math.max(1, cur - 2); i <= Math.min(lastPage, cur + 2); i++) pageNums.push(i);
  const kpiLoading = loading && !shipments.length;

  return (
    <div className="sl-container">

      {/* ── 1. Page Header ── */}
      <div className="sl-header">
        <div className="sl-header-left">
          <div className="sl-breadcrumb">
            <button
              type="button"
              className="sl-back-btn"
              onClick={() => {
                if (window.history?.state && window.history.state.idx > 0) {
                  navigate(-1);
                } else {
                  navigate('/dashboard');
                }
              }}
              title="Go back to previous page"
              aria-label="Back"
            >
              <ArrowLeft size={12} strokeWidth={2.4} />
              <span>Back</span>
            </button>
            <span className="sl-breadcrumb-sep">/</span>
            <span
              className="sl-breadcrumb-link"
              onClick={() => navigate('/dashboard')}
              role="button"
              tabIndex={0}
              title="Go to Operations Dashboard"
            >
              Operations
            </span>
            <span className="sl-breadcrumb-sep">/</span>
            <span className="sl-breadcrumb-active">Shipments</span>
          </div>
          <h1 className="sl-title">Shipments</h1>
          <p className="sl-subtitle">Every shipment you&apos;re moving: where it is, when it arrives and what needs your attention.</p>
        </div>
        <div className="sl-header-actions">
          <button className="sl-btn-outline" onClick={loadShipments} title="Reload shipments">
            <RotateCw size={14} /> Refresh
          </button>
          <button className="sl-btn-outline" onClick={handleExport} disabled={exporting || loading} title="Download the shipments shown as a spreadsheet (CSV)">
            <Download size={14} /> {exporting ? 'Exporting…' : 'Export'}
          </button>
          <button className="sl-btn-primary" onClick={() => navigate('/dashboard/bookings')} title="Shipments are created from confirmed bookings">
            <Plus size={15} /> New Shipment
          </button>
        </div>
      </div>

      {/* ── 2. KPI cards (click to filter) ── */}
      <div className="sl-kpi-strip">
        <KpiCard
          icon={<Package size={16} />}
          watermarkIcon={<Package size={60} />}
          label="All Shipments"
          value={total}
          trend={total > 0 ? `${total}` : '0'}
          trendContext="in your workspace"
          colorTheme="primary"
          active={statusFilter === 'ALL' && view === 'ALL'}
          onClick={() => { setStatusFilter('ALL'); setView('ALL'); setPage(1); }}
          loading={kpiLoading}
        />
        <KpiCard
          icon={<Ship size={16} />}
          watermarkIcon={<Ship size={60} />}
          label="In Transit"
          value={kpis.in_transit}
          trend={pctOf(kpis.in_transit, total)}
          trendContext="of all shipments"
          trendUp={kpis.in_transit > 0}
          colorTheme="blue"
          active={statusFilter === IN_TRANSIT_STATUSES}
          onClick={() => pickStatus(IN_TRANSIT_STATUSES)}
          loading={kpiLoading}
        />
        <KpiCard
          icon={<MapPin size={16} />}
          watermarkIcon={<MapPin size={60} />}
          label="Arrived"
          value={kpis.arrived}
          trend={pctOf(kpis.arrived, total)}
          trendContext="at destination"
          trendUp={kpis.arrived > 0}
          colorTheme="emerald"
          active={statusFilter === 'ARRIVED'}
          onClick={() => pickStatus('ARRIVED')}
          loading={kpiLoading}
        />
        <KpiCard
          icon={<CheckCircle size={16} />}
          watermarkIcon={<CheckCircle size={60} />}
          label="Delivered"
          value={kpis.delivered}
          trend={pctOf(kpis.delivered, total)}
          trendContext="completed"
          trendUp={kpis.delivered > 0}
          colorTheme="green"
          active={statusFilter === 'DELIVERED'}
          onClick={() => pickStatus('DELIVERED')}
          loading={kpiLoading}
        />
        <KpiCard
          icon={<AlertTriangle size={16} />}
          watermarkIcon={<AlertTriangle size={60} />}
          label="Needs Attention"
          value={kpis.exceptions}
          trend={`${kpis.exceptions}`}
          trendContext={kpis.exceptions > 0 ? 'with open problems' : 'no open problems'}
          isAlert={kpis.exceptions > 0}
          colorTheme="rose"
          active={view === 'needs_attention'}
          onClick={() => pickView('needs_attention')}
          loading={kpiLoading}
        />
        <KpiCard
          icon={<Lock size={16} />}
          watermarkIcon={<Lock size={60} />}
          label="Ready to Close"
          value={kpis.ready_for_closure}
          trend={`${kpis.ready_for_closure}`}
          trendContext="all checks done"
          colorTheme="amber"
          active={view === 'ready_to_close'}
          onClick={() => pickView('ready_to_close')}
          loading={kpiLoading}
        />
      </div>

      {/* ── 3. Filter Toolbar ── */}
      <div className="sl-filter-toolbar">
        <div className="sl-search-wrap">
          <Search size={15} className="sl-search-icon" />
          <input
            type="text"
            className="sl-search-input"
            placeholder="Search shipment no., customer, booking, AWB or flight…"
            aria-label="Search shipments"
            value={searchInput}
            onChange={(e) => setSearchInput(e.target.value)}
          />
          {searchInput && (
            <button className="sl-search-clear" onClick={() => { setSearchInput(''); setSearch(''); setPage(1); }} aria-label="Clear search">
              <X size={13} />
            </button>
          )}
        </div>

        <CustomDropdown
          label="Status"
          value={statusFilter}
          onChange={(val) => { setStatusFilter(val); setView('ALL'); setPage(1); }}
          options={STATUS_OPTIONS}
        />

        <CustomDropdown
          label="Carrier"
          value={carrierFilter}
          onChange={(val) => { setCarrierFilter(val); setPage(1); }}
          options={CARRIER_OPTIONS}
        />

        <CustomDropdown
          label="Updated"
          value={updatedWithinDays}
          onChange={(val) => { setUpdatedWithinDays(Number(val)); setPage(1); }}
          options={UPDATED_OPTIONS}
        />

        {hasActiveFilters && (
          <button className="sl-reset-btn" onClick={clearFilters}>
            <RotateCw size={13} /> Clear filters
          </button>
        )}
      </div>

      {/* ── 4. Table ── */}
      {error ? (
        <div className="sl-error-banner" role="alert">
          <AlertTriangle size={16} />
          <div>
            <strong>Shipments didn&apos;t load.</strong> {error}
          </div>
          <button className="sl-btn-ghost" onClick={loadShipments}>
            <RotateCw size={13} /> Try again
          </button>
        </div>
      ) : !loading && shipments.length === 0 && !hasActiveFilters ? (
        <div className="sl-empty-hero-card">
          <div className="sl-eh-hero">
            <div className="sl-eh-radar-wrap">
              <div className="sl-eh-radar-ring ring-3" />
              <div className="sl-eh-radar-ring ring-2" />
              <div className="sl-eh-radar-ring ring-1" />
              <div className="sl-eh-radar-sweep" />
              <div className="sl-eh-icon-box">
                <Ship size={30} />
              </div>
            </div>
            <h2 className="sl-eh-title">No shipments yet</h2>
            <p className="sl-eh-desc">
              A shipment appears here as soon as a booking is confirmed with the carrier.
              Create a booking, or turn a won quote into one.
            </p>
            <div className="sl-eh-btn-row">
              <button className="sl-btn-primary" onClick={() => navigate('/dashboard/bookings')}>
                <Plus size={15} /> Create your first booking
              </button>
              <button className="sl-btn-outline" onClick={() => navigate('/dashboard/rfqs')}>
                Go to RFQs and quotes →
              </button>
            </div>
          </div>

          <div className="sl-eh-features-grid">
            <div className="sl-eh-feat-card">
              <div className="sl-eh-feat-icon" style={{ background: '#eff6ff', color: '#2563eb' }}>
                <Ship size={18} />
              </div>
              <div className="sl-eh-feat-content">
                <h4>Live tracking</h4>
                <p>Vessel position, schedule changes and container events, updated from the carrier.</p>
              </div>
            </div>

            <div className="sl-eh-feat-card">
              <div className="sl-eh-feat-icon" style={{ background: '#fef2f2', color: '#dc2626' }}>
                <AlertTriangle size={18} />
              </div>
              <div className="sl-eh-feat-content">
                <h4>Problem alerts</h4>
                <p>Customs holds, rolled cargo and late arrivals are flagged so you can act early.</p>
              </div>
            </div>

            <div className="sl-eh-feat-card">
              <div className="sl-eh-feat-icon" style={{ background: '#f5f3ff', color: '#7c3aed' }}>
                <Package size={18} />
              </div>
              <div className="sl-eh-feat-content">
                <h4>Everything in one place</h4>
                <p>Bills of lading, documents, invoices and milestones stay linked to each shipment.</p>
              </div>
            </div>
          </div>
        </div>
      ) : (
        <div className="sl-table-card">
          <table className="sl-table">
            <thead>
              <tr>
                <th>SHIPMENT</th>
                <th>CUSTOMER</th>
                <th>CARRIER / FLIGHT</th>
                <th>ROUTE</th>
                <th>DEPARTURE / ARRIVAL</th>
                <th>STATUS</th>
                <th>UPDATED</th>
                <th className="th-actions"><span className="sr-only">Actions</span></th>
              </tr>
            </thead>
            <tbody>
              {loading ? (
                [...Array(Math.min(pageSize, 10))].map((_, i) => <SkeletonRow key={i} />)
              ) : shipments.length === 0 ? (
                <tr>
                  <td colSpan={8}>
                    <div className="sl-empty-state">
                      <div className="sl-empty-icon"><Search size={22} /></div>
                      <h3 className="sl-empty-title">No shipments match these filters</h3>
                      <p className="sl-empty-sub">Try a different search, or clear the filters to see every shipment.</p>
                      <button className="sl-btn-outline" onClick={clearFilters}>Clear filters</button>
                    </div>
                  </td>
                </tr>
              ) : shipments.map((s) => {
                const state = trackingState(s);
                const late = daysLate(s);
                const progressPct = progressFor(s);
                const containers = containerCount(s);
                const origin = parsePort(s.origin_port);
                const dest = parsePort(s.destination_port);
                const open = s.active_exceptions_count ?? 0;

                return (
                  <tr key={s.id} className="sl-row" onClick={() => navigate(`/dashboard/shipments/${s.id}`)}>
                    {/* Shipment + booking */}
                    <td>
                      <div className="sl-ref-cell">
                        <div className="sl-ref-line">
                          <span className="sl-ref-id">{s.shipment_number || `SH-${s.id}`}</span>
                          <SHCBadge item={s} size="xs" variant="compact" hideGeneral />
                        </div>
                        <span className="sl-ref-sub sl-ref-booking" title={s.booking_number || ''}>{s.booking_number || 'No booking linked'}</span>
                        {containers > 0 && (
                          <span className="sl-ref-sub">{containers} container{containers === 1 ? '' : 's'}</span>
                        )}
                      </div>
                    </td>

                    {/* Customer */}
                    <td>
                      <span className="sl-customer-name" title={s.customer_name || ''}>{s.customer_name || '—'}</span>
                    </td>

                    {/* Carrier / vessel */}
                    <td>
                      <div className="sl-carrier-cell">
                        <span className="sl-vessel-name" title={s.carrier_name || ''}>{s.carrier_name || s.carrier_scac || 'Carrier not set'}</span>
                        {isAir(s.transport_mode) ? (
                          s.flight_number
                            ? <span className="sl-voyage-num" title={s.flight_number}>Flight {s.flight_number}{s.mbl_number ? ` · AWB ${s.mbl_number}` : ''}</span>
                            : <span className="sl-voyage-num sl-muted">Flight not set yet</span>
                        ) : s.vessel_name ? (
                          <span className="sl-voyage-num" title={s.vessel_name}>{s.vessel_name}{s.voyage_number ? ` · ${s.voyage_number}` : ''}</span>
                        ) : (
                          <span className="sl-voyage-num sl-muted">Vessel not assigned yet</span>
                        )}
                      </div>
                    </td>

                    {/* Route */}
                    <td>
                      <div className="sl-route-compact">
                        <div className="sl-route-codes">
                          <span className="sl-route-code">{origin.code || origin.name || '—'}</span>
                          <span className="sl-route-arrow" aria-hidden="true">→</span>
                          <span className="sl-route-code">{dest.code || dest.name || '—'}</span>
                        </div>
                        {(origin.code || dest.code) && (origin.name || dest.name) && (
                          <span className="sl-route-names" title={`${origin.name || ''} → ${dest.name || ''}`}>
                            {origin.name || origin.code} → {dest.name || dest.code}
                          </span>
                        )}
                        {s.transshipment_port && <span className="sl-route-via">via {s.transshipment_port}</span>}
                      </div>
                    </td>

                    {/* Departure and arrival */}
                    <td>
                      <div className="sl-dates">
                        <div className="sl-date-line">
                          <span className="sl-date-tag">ETD</span>
                          <span className="sl-date-planned">{formatDate(s.etd)}</span>
                        </div>
                        {s.actual_departure ? (
                          <span className="sl-date-actual sl-actual-green">Sailed {formatDate(s.actual_departure)}</span>
                        ) : (
                          <span className="sl-date-note">Planned</span>
                        )}
                        <div className="sl-date-line">
                          <span className="sl-date-tag">ETA</span>
                          <span className="sl-date-planned">{formatDate(s.eta)}</span>
                        </div>
                        {s.actual_arrival ? (
                          <span className="sl-date-actual sl-actual-green">Arrived {formatDate(s.actual_arrival)}</span>
                        ) : late > 0 ? (
                          <span className="sl-date-actual sl-actual-red">{late} day{late === 1 ? '' : 's'} late</span>
                        ) : (
                          <span className="sl-date-note">Expected</span>
                        )}
                      </div>
                    </td>

                    {/* Status */}
                    <td>
                      <div className="sl-tracking-cell">
                        <span className={`sl-track-pill track-${state.key}`}>{state.label}</span>
                        <div className="sl-prog-inline" title={`${statusLabel(s.status)}, ${progressPct}% of the journey`}>
                          <span className="sl-prog-pct">{statusLabel(s.status)}</span>
                          <div className="sl-prog-track">
                            <div className={`sl-prog-fill fill-${state.key}`} style={{ width: `${progressPct}%` }} />
                          </div>
                        </div>
                        {open > 0 && (
                          <span
                            className={`sl-problem-chip ${s.high_exceptions_count > 0 ? 'high' : ''}`}
                            title={problemSummary(s)}
                          >
                            {open} {open === 1 ? 'problem' : 'problems'}
                          </span>
                        )}
                      </div>
                    </td>

                    {/* Updated */}
                    <td>
                      <div className="sl-updated-cell">
                        <span className="sl-updated-time">{formatDateTime(s.updated_at)}</span>
                        {s.updated_by_name && <span className="sl-updated-by">by {s.updated_by_name}</span>}
                      </div>
                    </td>

                    {/* Actions */}
                    <td className="td-actions" onClick={(e) => e.stopPropagation()}>
                      <RowActions shipment={s} onNavigate={navigate} />
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>

          {/* Pagination */}
          {!loading && !error && pagination.total_items > 0 && (
            <div className="sl-pagination">
              <span className="sl-pag-info">
                Showing {Math.min((cur - 1) * pageSize + 1, pagination.total_items)} to {Math.min(cur * pageSize, pagination.total_items)} of {pagination.total_items} shipments
              </span>
              <div className="sl-pag-controls-wrap">
                <div className="sl-pag-controls">
                  <button className="sl-pag-btn" onClick={() => handlePageChange(1)} disabled={cur <= 1} title="First page">«</button>
                  <button className="sl-pag-btn" onClick={() => handlePageChange(cur - 1)} disabled={cur <= 1} title="Previous page">‹</button>
                  {pageNums.map((n) => (
                    <button key={n} className={`sl-pag-btn${n === cur ? ' sl-pag-active' : ''}`} onClick={() => handlePageChange(n)}>
                      {n}
                    </button>
                  ))}
                  <button className="sl-pag-btn" onClick={() => handlePageChange(cur + 1)} disabled={cur >= lastPage} title="Next page">›</button>
                  <button className="sl-pag-btn" onClick={() => handlePageChange(lastPage)} disabled={cur >= lastPage} title="Last page">»</button>
                </div>
                <div className="sl-rows-selector">
                  <CustomDropdown
                    label="Rows per page"
                    value={pageSize}
                    onChange={(val) => { setPageSize(Number(val)); setPage(1); }}
                    options={[
                      { value: 10, label: '10' },
                      { value: 25, label: '25' },
                      { value: 50, label: '50' },
                    ]}
                    size="small"
                  />
                </div>
              </div>
            </div>
          )}
        </div>
      )}
    </div>
  );
}
