import { useState, useEffect, useMemo, useCallback } from 'react';
import { useNavigate } from 'react-router-dom';
import toast from 'react-hot-toast';
import { Download, Plus, Search } from 'lucide-react';
import { rfqService } from '../../../services/rfqService';
import RFQList from './RFQList';
import RFQBuilder from './RFQBuilder';
import RFQStatusLegend from './components/RFQStatusLegend';
import { RFQ_TABS, buildRfqQuery, normalizeStage, rfqsToCsv } from './utils/rfqListModel';
import RfqPricingOptimizationDrawer from '../../../components/autonomy/RfqPricingOptimizationDrawer';
import './RFQPage.css';

const PAGE_SIZE = 8;
const EXPORT_LIMIT = 500;

export default function RFQPage() {
  const navigate = useNavigate();
  const [rfqs, setRfqs] = useState([]);
  const [totalResults, setTotalResults] = useState(0);
  const [stageCounts, setStageCounts] = useState({});
  const [isLoading, setIsLoading] = useState(true);
  const [loadError, setLoadError] = useState(false);
  const [exporting, setExporting] = useState(false);
  const [activeTab, setActiveTab] = useState('ALL');
  const [showBuilder, setShowBuilder] = useState(false);
  const [selectedPricingRfq, setSelectedPricingRfq] = useState(null);
  const [routePrefillData, setRoutePrefillData] = useState(null);

  // Search & filters (all applied on the server)
  const [searchInput, setSearchInput] = useState('');
  const [searchQuery, setSearchQuery] = useState('');
  const [incotermFilter, setIncotermFilter] = useState('ALL');
  const [currentPage, setCurrentPage] = useState(1);

  // Ask the server only once typing pauses.
  useEffect(() => {
    if (searchInput === searchQuery) return undefined;
    const t = setTimeout(() => { setSearchQuery(searchInput); setCurrentPage(1); }, 300);
    return () => clearTimeout(t);
  }, [searchInput, searchQuery]);

  const query = useMemo(() => buildRfqQuery({
    page: currentPage, pageSize: PAGE_SIZE, tab: activeTab, search: searchQuery, incoterm: incotermFilter,
  }), [currentPage, activeTab, searchQuery, incotermFilter]);

  const fetchRFQs = useCallback(async () => {
    setIsLoading(true);
    setLoadError(false);
    try {
      const res = await rfqService.listRFQs(query);
      const items = Array.isArray(res) ? res : (res?.data || res?.rfqs || []);
      setRfqs(items);
      setTotalResults(typeof res?.total_count === 'number' ? res.total_count : items.length);
      if (res?.stage_counts) {
        setStageCounts(res.stage_counts);
      } else {
        // Older servers / demo data: count what we have.
        const counts = { all: items.length, new: 0, quoting: 0, won: 0, lost: 0 };
        items.forEach((r) => {
          const st = normalizeStage(r.stage);
          if (st === 'STAGE_RFQ_CREATED') counts.new += 1;
          else if (st === 'STAGE_WON' || st === 'STAGE_SHIPMENT_CREATED') counts.won += 1;
          else if (st === 'STAGE_LOST') counts.lost += 1;
          else counts.quoting += 1;
        });
        setStageCounts(counts);
      }
    } catch (error) {
      console.error('Failed to fetch RFQs:', error);
      setLoadError(true);
    } finally {
      setIsLoading(false);
    }
  }, [query]);

  useEffect(() => { fetchRFQs(); }, [fetchRFQs]);

  useEffect(() => {
    const searchParams = new URLSearchParams(window.location.search);
    const paramRfqId = searchParams.get('rfqId') || searchParams.get('openRfq');
    if (paramRfqId) {
      navigate(`/dashboard/rfqs/${paramRfqId}`);
    }
    const paramPricingRfq = searchParams.get('pricingRfq') || searchParams.get('openPricing');
    if (paramPricingRfq) {
      setSelectedPricingRfq({ id: parseInt(paramPricingRfq, 10), rfq_number: `RFQ-${paramPricingRfq}` });
    }
    if (searchParams.get('prefillRoute') === 'true') {
      const origin = searchParams.get('origin') || '';
      const dest = searchParams.get('destination') || '';
      const vessel = searchParams.get('vessel_name') || '';
      const voyage = searchParams.get('voyage_number') || '';
      const service = searchParams.get('service_code') || '';
      const transitDays = searchParams.get('transit_time_days') || '';
      const etd = searchParams.get('etd') || '';
      const eta = searchParams.get('eta') || '';

      setRoutePrefillData({
        origin,
        destination: dest,
        vessel,
        voyage,
        service,
        transitDays,
        etd,
        eta,
        notes: `Prefilled from MSC Commercial Schedules:\nCarrier: MSC (MSCU)\nVessel: ${vessel} | Voyage: ${voyage} | Service: ${service}\nETD: ${etd} | ETA: ${eta} | Transit: ${transitDays} days\nNotice: Indicative schedule subject to space and booking confirmation.`,
      });
      setShowBuilder(true);
    }
  }, [navigate]);

  const totalPages = Math.max(1, Math.ceil(totalResults / PAGE_SIZE));
  const hasFilters = Boolean(searchQuery) || incotermFilter !== 'ALL';
  const selectTab = (tab) => { setActiveTab(tab); setCurrentPage(1); };
  const clearFilters = () => { setSearchInput(''); setSearchQuery(''); setIncotermFilter('ALL'); setCurrentPage(1); };

  const handleExportCSV = async () => {
    try {
      setExporting(true);
      const res = await rfqService.listRFQs({ ...query, limit: EXPORT_LIMIT, offset: 0 });
      const list = Array.isArray(res) ? res : (res?.data || []);
      if (!list.length) {
        toast('No RFQs to export with these filters.');
        return;
      }
      const blob = new Blob([`\uFEFF${rfqsToCsv(list)}`], { type: 'text/csv;charset=utf-8' });
      const url = URL.createObjectURL(blob);
      const link = document.createElement('a');
      link.href = url;
      link.download = `rfqs-${new Date().toISOString().slice(0, 10)}.csv`;
      document.body.appendChild(link);
      link.click();
      link.remove();
      URL.revokeObjectURL(url);
      const total = res?.total_count ?? list.length;
      toast.success(total > list.length
        ? `Exported the first ${list.length} of ${total} RFQs. Narrow the filters to export the rest.`
        : `Exported ${list.length} RFQ${list.length === 1 ? '' : 's'}.`);
    } catch (error) {
      console.error('RFQ export failed:', error);
      toast.error("Couldn't export RFQs. Try again.");
    } finally {
      setExporting(false);
    }
  };

  return (
    <div className="rfq-page-container">
      {/* 1. Header */}
      <div className="rfq-header-row">
        <div>
          <h1 className="rfq-page-title">RFQs</h1>
          <p className="rfq-page-subtitle">Rate requests from your customers, from the first enquiry to won business.</p>
        </div>

        <div className="rfq-header-actions">
          <button
            type="button"
            className="rfq-btn rfq-btn-outline"
            onClick={handleExportCSV}
            disabled={exporting}
            title="Download the RFQs shown as a spreadsheet (CSV)"
          >
            <Download size={14} />
            <span>{exporting ? 'Exporting…' : 'Export'}</span>
          </button>
          <button
            type="button"
            className="rfq-btn rfq-btn-primary"
            onClick={() => setShowBuilder(true)}
          >
            <Plus size={15} />
            <span>New RFQ</span>
          </button>
        </div>
      </div>

      {/* 2. Stage tabs (counts cover every RFQ) */}
      <div className="rfq-tabs-row" role="tablist">
        {RFQ_TABS.map((tab) => {
          const count = tab.id === 'ALL' ? stageCounts.all : stageCounts[tab.id];
          return (
            <button
              key={tab.id}
              role="tab"
              aria-selected={activeTab === tab.id}
              className={`rfq-tab-button ${activeTab === tab.id ? 'active' : ''}`}
              onClick={() => selectTab(tab.id)}
            >
              <span>{tab.label}</span>
              <span className="rfq-tab-count">
                {count === undefined ? '···' : `(${count})`}
              </span>
            </button>
          );
        })}
      </div>

      {/* 3. Search & Filter Bar */}
      <div className="rfq-filter-bar">
        <div className="rfq-search-box">
          <Search size={15} className="rfq-search-icon" />
          <input
            type="text"
            className="rfq-search-input"
            placeholder="Search RFQ number, customer, email or port…"
            aria-label="Search RFQs"
            value={searchInput}
            onChange={(e) => setSearchInput(e.target.value)}
          />
          {searchInput && (
            <button className="rfq-search-clear" onClick={() => { setSearchInput(''); setSearchQuery(''); setCurrentPage(1); }} aria-label="Clear search">✕</button>
          )}
        </div>

        <div className="rfq-filter-controls">
          <div className="rfq-filter-select-wrapper">
            <select
              className="rfq-filter-select"
              aria-label="Filter by Incoterm"
              value={incotermFilter}
              onChange={(e) => {
                setIncotermFilter(e.target.value);
                setCurrentPage(1);
              }}
            >
              <option value="ALL">All Incoterms</option>
              {['EXW', 'FCA', 'FOB', 'CFR', 'CIF', 'CPT', 'CIP', 'DAP', 'DPU', 'DDP'].map((term) => (
                <option key={term} value={term}>{term}</option>
              ))}
            </select>
          </div>

          {hasFilters && (
            <button className="rfq-filter-toggle-btn" onClick={clearFilters}>
              <span>Clear filters</span>
            </button>
          )}
        </div>
      </div>

      {loadError && !isLoading && (
        <div className="rfq-load-error" role="alert">
          <span><strong>RFQs didn&apos;t load.</strong> Check your connection and try again.</span>
          <button type="button" className="rfq-btn rfq-btn-outline" onClick={fetchRFQs}>Try again</button>
        </div>
      )}

      {/* 4. Table */}
      <RFQList
        rfqs={loadError ? [] : rfqs}
        isLoading={isLoading}
        hasFilters={hasFilters || activeTab !== 'ALL'}
        onClearFilters={() => { clearFilters(); selectTab('ALL'); }}
        onRowClick={(rfq) => navigate(`/dashboard/rfqs/${rfq.id}`)}
        onNewRFQ={() => setShowBuilder(true)}
        onOpenPricing={setSelectedPricingRfq}
      />

      {/* 5. Pagination */}
      {!isLoading && totalResults > 0 && (
        <div className="rfq-pagination-row">
          <div className="rfq-pagination-info">
            Showing {Math.min((currentPage - 1) * PAGE_SIZE + 1, totalResults)} to{' '}
            {Math.min(currentPage * PAGE_SIZE, totalResults)} of {totalResults} RFQs
          </div>

          <div className="rfq-pagination-controls">
            <button
              className="rfq-page-nav-btn"
              disabled={currentPage <= 1}
              onClick={() => setCurrentPage(p => Math.max(1, p - 1))}
            >
              ‹
            </button>

            {Array.from({ length: totalPages }, (_, i) => i + 1).slice(0, 5).map((pg) => (
              <button
                key={pg}
                className={`rfq-page-num-btn ${currentPage === pg ? 'active' : ''}`}
                onClick={() => setCurrentPage(pg)}
              >
                {pg}
              </button>
            ))}

            {totalPages > 5 && (
              <>
                <span style={{ color: '#94A3B8', padding: '0 4px' }}>...</span>
                <button
                  className={`rfq-page-num-btn ${currentPage === totalPages ? 'active' : ''}`}
                  onClick={() => setCurrentPage(totalPages)}
                >
                  {totalPages}
                </button>
              </>
            )}

            <button
              className="rfq-page-nav-btn"
              disabled={currentPage >= totalPages}
              onClick={() => setCurrentPage(p => Math.min(totalPages, p + 1))}
            >
              ›
            </button>
          </div>
        </div>
      )}

      {/* 6. Status Legend & Workflow Intelligence */}
      <RFQStatusLegend
        counts={stageCounts}
        activeTab={activeTab}
        onSelectTab={(tabKey) => selectTab(activeTab === tabKey ? 'ALL' : tabKey)}
      />

      {/* RFQ Builder Modal */}
      {showBuilder && (
        <RFQBuilder
          initialData={routePrefillData}
          onClose={() => {
            setShowBuilder(false);
            setRoutePrefillData(null);
          }}
          onSuccess={() => {
            setShowBuilder(false);
            setRoutePrefillData(null);
            fetchRFQs();
          }}
        />
      )}

      {/* RFQ Pricing Optimization Drawer */}
      <RfqPricingOptimizationDrawer
        rfq={selectedPricingRfq}
        isOpen={!!selectedPricingRfq}
        onClose={() => setSelectedPricingRfq(null)}
        onQuotationExecuted={() => {
          fetchRFQs();
        }}
      />
    </div>
  );
}
