import React, { useState, useEffect } from 'react';
import { useSearchParams, useNavigate, Link } from 'react-router-dom';
import toast from 'react-hot-toast';
import {
  Compass,
  Anchor,
  Clock,
  Receipt,
  BookOpen,
  Search,
  Database,
  AlertCircle,
  CheckCircle2,
  HelpCircle,
  FileSpreadsheet,
  ArrowRight,
  ShieldCheck,
  RefreshCw,
  Ship,
  Layers,
  FilePlus,
} from 'lucide-react';
import { useRBAC } from '../../../context/RBACContext';
import { mscContractRatesService } from '../../../services/mscContractRatesService';
import { oneContractRatesService } from '../../../services/oneContractRatesService';
import { resolvePort } from '../Schedules/portDirectory';
import ContractRateSearchForm from './ContractRateSearchForm';
import ContractOverviewCard from './ContractOverviewCard';
import RouteApplicabilitySection from './RouteApplicabilitySection';
import EquipmentCargoSection from './EquipmentCargoSection';
import FreightAmountSection from './FreightAmountSection';
import AccessorialChargesExplorer from './AccessorialChargesExplorer';
import SavedOffersSection from './SavedOffersSection';
import OneContractRateSearchForm from './OneContractRateSearchForm';
import OneRateCard from './OneRateCard';
import OneRateDetailDrawer from './OneRateDetailDrawer';
import OneSavedRatesSection from './OneSavedRatesSection';
import './MscContractRatesPage.css';

/**
 * MscContractRatesPage.jsx / ContractRatesHub
 *
 * Unified Multi-Carrier Contract Rates Hub for LogisticsHQ.
 * Supports:
 *  - MSC Contract Rates (Rate Integration API v1.0)
 *  - ONE Contract Rates (ONE Contract Rate API v1.3.0)
 * Allows freight forwarders and procurement operators to simulate contracted ocean freight,
 * verify container profiles and trade lane rules, inspect itemized accessorial surcharges
 * (inclusive vs subject-to), and initiate instant RFQ creation.
 */
export default function MscContractRatesPage({ defaultCarrier, embedded = false }) {
  const { can } = useRBAC();
  const navigate = useNavigate();
  const [searchParams, setSearchParams] = useSearchParams();

  // Active carrier: 'msc' | 'one' (defaults to 'msc' unless specified in URL or prop)
  const initialCarrier = searchParams.get('carrier') || defaultCarrier || 'msc';
  const [carrier, setCarrier] = useState(initialCarrier.toLowerCase());
  const isOne = carrier === 'one';

  // Active section tab: 'explorer' | 'saved'
  const initialTab = searchParams.get('tab') || 'explorer';
  const [activeTab, setActiveTab] = useState(initialTab);

  // ── MSC State ──
  const [isMscLoading, setIsMscLoading] = useState(false);
  const [mscError, setMscError] = useState(null);
  const [hasMscSearched, setHasMscSearched] = useState(false);
  const [mscSearchResult, setMscSearchResult] = useState(null);
  const [mscSavedRecord, setMscSavedRecord] = useState(null);
  const [lastMscQueryParams, setLastMscQueryParams] = useState({
    offer_reference: '',
    rate_holder_code: '',
    reason: 'RateInquiry',
  });

  // ── ONE State ──
  const [isOneLoading, setIsOneLoading] = useState(false);
  const [oneError, setOneError] = useState(null);
  const [hasOneSearched, setHasOneSearched] = useState(false);
  const [oneSearchResult, setOneSearchResult] = useState(null);
  const [oneSavedRecords, setOneSavedRecords] = useState(null);
  const [lastOneQueryParams, setLastOneQueryParams] = useState(null);

  // ── ONE Detail Drawer State ──
  const [selectedOneRecord, setSelectedOneRecord] = useState(null);
  const [selectedOneDetail, setSelectedOneDetail] = useState(null);
  const [isOneDrawerOpen, setIsOneDrawerOpen] = useState(false);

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
    const lower = newCarrier.toLowerCase();
    setCarrier(lower);
    setSearchParams((prev) => {
      const next = new URLSearchParams(prev);
      next.set('carrier', lower);
      return next;
    });
  };

  // Perform MSC contract rate inquiry
  const executeMscSearch = async (params) => {
    setIsMscLoading(true);
    setMscError(null);
    setLastMscQueryParams(params);

    try {
      const response = await mscContractRatesService.searchRates(params);
      const payload = response?.data || response;

      const result = payload?.result;
      const saved = payload?.savedRecord;

      setMscSearchResult(result);
      setMscSavedRecord(saved);
      setHasMscSearched(true);
      setActiveTab('explorer');
    } catch (err) {
      console.error('MSC contract rate search failed:', err);
      let userMsg = err?.message || 'Carrier server rejected contract rate inquiry.';

      if (err?.code === 'CARRIER_AUTH_FAILED' || err?.status === 401) {
        userMsg = 'MSC APIM authentication failed. Please verify API subscription credentials in Carrier Settings.';
      } else if (err?.code === 'CARRIER_FORBIDDEN' || err?.status === 403) {
        userMsg = 'Your MSC account lacks permission for the Rate Integration contract rates scope.';
      } else if (err?.code === 'CARRIER_NOT_FOUND' || err?.status === 404) {
        userMsg = `No active MSC contract offer found matching reference "${params.offer_reference}" for rate holder "${params.rate_holder_code}".`;
      } else if (err?.code === 'CARRIER_RATE_LIMITED' || err?.status === 429) {
        userMsg = 'MSC rate inquiry limit exceeded. Please wait a moment before re-querying.';
      } else if (err?.code === 'CARRIER_SERVICE_UNAVAILABLE' || err?.status === 502 || err?.status === 424) {
        userMsg = 'MSC upstream pricing engine is temporarily unavailable. Please retry in a few moments.';
      }

      setMscError(userMsg);
      setMscSearchResult(null);
      setHasMscSearched(true);
    } finally {
      setIsMscLoading(false);
    }
  };

  // Perform ONE contract rate inquiry
  const executeOneSearch = async (params) => {
    setIsOneLoading(true);
    setOneError(null);
    setLastOneQueryParams(params);

    try {
      const response = await oneContractRatesService.searchRates(params);
      const payload = response?.data || response;

      const result = payload?.result;
      const saved = payload?.savedRecords;

      setOneSearchResult(result);
      setOneSavedRecords(saved);
      setHasOneSearched(true);
      setActiveTab('explorer');
    } catch (err) {
      console.error('ONE contract rate search failed:', err);
      let userMsg = err?.message || 'Carrier server rejected contract rate inquiry.';

      if (err?.code === 'CARRIER_AUTH_FAILED' || err?.status === 401) {
        userMsg = 'ONE API authentication failed. Please verify API Key, Client ID, and Secret in Carrier Settings.';
      } else if (err?.code === 'CARRIER_FORBIDDEN' || err?.status === 403) {
        userMsg = 'Your ONE developer account lacks permission for the Contract Rate API pricing simulation.';
      } else if (err?.code === 'CARRIER_NOT_FOUND' || err?.status === 404) {
        userMsg = `No active ONE contract rates found matching corridor ${params.porCode} ➔ ${params.delCode}.`;
      } else if (err?.code === 'CARRIER_RATE_LIMITED' || err?.status === 429) {
        userMsg = 'ONE API rate inquiry limit exceeded. Please wait a moment before re-querying.';
      } else if (err?.code === 'CARRIER_SERVICE_UNAVAILABLE' || err?.status === 502 || err?.status === 424) {
        userMsg = 'ONE upstream pricing engine is temporarily unavailable. Please retry in a few moments.';
      }

      setOneError(userMsg);
      setOneSearchResult(null);
      setHasOneSearched(true);
    } finally {
      setIsOneLoading(false);
    }
  };

  // Handle Opening ONE Rate Detail Drawer
  const handleOpenOneDetails = (record, detail) => {
    setSelectedOneRecord(record);
    setSelectedOneDetail(detail);
    setIsOneDrawerOpen(true);
  };

  // Handle RFQ Handoff from ONE Rate
  const handleUseOneRateInRFQ = (record, detail) => {
    if (!record || !detail) return;
    const contract = record?.contract || {};
    const route = record?.route || {};
    const originPort = resolvePort(route.placeOfReceipt);
    const destPort = resolvePort(route.delivery);

    toast.success(`Copied ONE rate (${detail.ratingUnit}) to RFQ draft.`);

    const rfqParams = new URLSearchParams({
      prefillRate: 'true',
      carrier: 'ONEY',
      carrier_name: 'Ocean Network Express (ONE)',
      origin: route.placeOfReceipt || '',
      origin_name: originPort.name,
      destination: route.delivery || '',
      destination_name: destPort.name,
      contract_number: contract.contractNumber || '',
      container_size: detail.ratingUnit || '',
      rate_amount: String(detail.oceanFreight || ''),
      currency: detail.oftCurrency || 'USD',
      payment_term: detail.freightTerm === 'P' ? 'PREPAID' : 'COLLECT',
      effective_date: detail.rateEffectiveDate || contract.contractEffectiveDate || '',
      expiration_date: detail.rateExpirationDate || contract.contractExpirationDate || '',
    });

    navigate(`/dashboard/rfqs?${rfqParams.toString()}`);
  };

  // RBAC Permission Guard
  const hasPermission = can('SETTINGS', 'READ');
  if (!hasPermission) {
    return (
      <div className="cr-unauthorized-container" data-testid="cr-unauthorized">
        <div className="cr-unauthorized-card">
          <div className="cr-unauthorized-icon">🛡️</div>
          <h2>Access Restricted</h2>
          <p>
            You do not have the required permissions (SETTINGS:READ) to view or search Contract Rates. Please contact your organization administrator.
          </p>
        </div>
      </div>
    );
  }

  // Resolve primary active MSC offer
  const primaryMscOffer = mscSearchResult?.offer || (Array.isArray(mscSearchResult?.offers) ? mscSearchResult.offers[0] : null);
  const mscAccessorialCharges = Array.isArray(primaryMscOffer?.AccessorialCharges) ? primaryMscOffer.AccessorialCharges : [];

  // Resolve flattened ONE rate records from 2D contents array
  const oneContents = Array.isArray(oneSearchResult?.contents) ? oneSearchResult.contents : [];
  const flattenedOneRecords = [];
  oneContents.forEach((group) => {
    if (Array.isArray(group)) {
      group.forEach((rec) => flattenedOneRecords.push(rec));
    } else if (group && typeof group === 'object') {
      flattenedOneRecords.push(group);
    }
  });

  return (
    <div
      className={`cr-page-container ${embedded ? 'embedded-mode' : ''}`}
      style={embedded ? { padding: 0, maxWidth: '100%', gap: '12px' } : undefined}
      data-testid={isOne ? 'one-contract-rates-page' : 'msc-contract-rates-page'}
    >
      {/* ── 1. Page Header (Clean Embedded Toolbar vs Standalone Header) ── */}
      {embedded ? (
        <div style={{
          display: 'flex',
          justifyContent: 'space-between',
          alignItems: 'center',
          flexWrap: 'wrap',
          gap: '12px',
          padding: '14px 20px',
          background: '#FFFFFF',
          border: '1px solid #E2E8F0',
          borderRadius: '10px',
          marginBottom: '8px',
          boxShadow: '0 1px 2px rgba(0,0,0,0.03)'
        }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: '16px', flexWrap: 'wrap' }}>
            <div className="carrier-switcher-pills" data-testid="carrier-switcher">
              <button
                type="button"
                className={`carrier-pill-btn msc-btn ${!isOne ? 'active' : ''}`}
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

            <div style={{ display: 'flex', gap: '4px', background: '#F8FAFC', padding: '3px', borderRadius: '8px', border: '1px solid #E2E8F0' }}>
              <button
                type="button"
                role="tab"
                aria-selected={activeTab === 'explorer'}
                className={`cr-tab-btn ${activeTab === 'explorer' ? 'active' : ''}`}
                onClick={() => handleTabChange('explorer')}
                data-testid="tab-rate-explorer"
                style={{
                  padding: '6px 14px',
                  fontSize: '12.5px',
                  borderRadius: '6px',
                  border: 'none',
                  background: activeTab === 'explorer' ? '#FFFFFF' : 'transparent',
                  color: activeTab === 'explorer' ? '#2563EB' : '#64748B',
                  fontWeight: activeTab === 'explorer' ? 700 : 500,
                  boxShadow: activeTab === 'explorer' ? '0 1px 2px rgba(0,0,0,0.06)' : 'none',
                  margin: 0
                }}
              >
                <Search size={14} />
                <span>Rate Explorer</span>
              </button>
              <button
                type="button"
                role="tab"
                aria-selected={activeTab === 'saved'}
                className={`cr-tab-btn ${activeTab === 'saved' ? 'active' : ''}`}
                onClick={() => handleTabChange('saved')}
                data-testid="tab-saved-offers"
                style={{
                  padding: '6px 14px',
                  fontSize: '12.5px',
                  borderRadius: '6px',
                  border: 'none',
                  background: activeTab === 'saved' ? '#FFFFFF' : 'transparent',
                  color: activeTab === 'saved' ? '#2563EB' : '#64748B',
                  fontWeight: activeTab === 'saved' ? 700 : 500,
                  boxShadow: activeTab === 'saved' ? '0 1px 2px rgba(0,0,0,0.06)' : 'none',
                  margin: 0
                }}
              >
                <Database size={14} />
                <span>Saved Offers & Audit</span>
              </button>
            </div>
          </div>

          <div style={{ display: 'flex', alignItems: 'center', gap: '10px' }}>
            <span className="cr-live-indicator" style={{ margin: 0 }}>
              <span className="cr-pulse" /> Live {isOne ? 'ONE' : 'MSC'} Adapter Connected
            </span>
          </div>
        </div>
      ) : (
        <div className="cr-page-header">
          <div className="cr-header-left">
            <div className="cr-badge-row">
              <span className="cr-tag">FREIGHT OS COMMERCIAL</span>
              {isOne ? (
                <>
                  <span className="cr-carrier-badge one">OCEAN NETWORK EXPRESS (ONE)</span>
                  <span className="cr-spec-tag one">CONTRACT RATE API V1.3.0</span>
                </>
              ) : (
                <>
                  <span className="cr-carrier-badge">MSC MEDITERRANEAN SHIPPING COMPANY</span>
                  <span className="cr-spec-tag">RATE INTEGRATION API V1.0</span>
                </>
              )}
              <span className="cr-live-indicator">
                <span className="cr-pulse" /> Live Adapter Connected
              </span>
            </div>

            <h1 className="cr-page-title">
              {isOne ? 'ONE Contract Rate Explorer' : 'MSC Contract Rate Explorer'}
            </h1>
            <p className="cr-page-subtitle">
              {isOne
                ? 'Query and simulate live ONE ocean freight rates across container sizes (20GP, 40GP, 40HC), verify corridor terms, and audit itemized accessorial surcharges and Demurrage & Detention concessions.'
                : 'Retrieve and inspect MSC contract rates, evaluate trade lane applicability, verify container weight thresholds, and audit itemized multi-currency accessorial surcharges.'}
            </p>
          </div>

          {/* Carrier Switcher & Navigation Modules */}
          <div className="cr-header-switcher">
            <div className="carrier-switcher-pills" data-testid="carrier-switcher">
              <button
                type="button"
                className={`carrier-pill-btn msc-btn ${!isOne ? 'active' : ''}`}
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
              className="cr-switcher-btn"
              data-testid="link-to-commercial-schedules"
              onClick={() => navigate('/dashboard/schedules?module=commercial')}
            >
              <Compass size={14} />
              <span>Commercial</span>
            </button>
            <button
              type="button"
              className="cr-switcher-btn"
              data-testid="link-to-operational-schedules"
              onClick={() => navigate('/dashboard/schedules?module=operational')}
            >
              <Anchor size={14} />
              <span>Operational</span>
            </button>
            <button
              type="button"
              className="cr-switcher-btn"
              data-testid="link-to-jit-events"
              onClick={() => navigate('/dashboard/schedules?module=jit')}
            >
              <Clock size={14} />
              <span>JIT Calls</span>
            </button>
            <button
              type="button"
              className="cr-switcher-btn active"
              data-testid="link-to-contract-rates"
            >
              <Receipt size={14} />
              <span>Contract Rates</span>
            </button>
            <button
              type="button"
              className="cr-switcher-btn"
              data-testid="link-to-referential"
              onClick={() => navigate('/dashboard/schedules?module=referential')}
            >
              <BookOpen size={14} />
              <span>Referential</span>
            </button>
          </div>
        </div>
      )}

      {/* ── 2. Top Navigation Tabs (Hidden in embedded mode since they are integrated above) ── */}
      {!embedded && (
        <div className="cr-tabs-bar" role="tablist">
          <button
            type="button"
            role="tab"
            aria-selected={activeTab === 'explorer'}
            className={`cr-tab-btn ${activeTab === 'explorer' ? 'active' : ''}`}
            onClick={() => handleTabChange('explorer')}
            data-testid="tab-rate-explorer"
          >
            <Search size={16} />
            <span>Rate Explorer</span>
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={activeTab === 'saved'}
            className={`cr-tab-btn ${activeTab === 'saved' ? 'active' : ''}`}
            onClick={() => handleTabChange('saved')}
            data-testid="tab-saved-offers"
          >
            <Database size={16} />
            <span>Saved Offers & Audit</span>
          </button>
        </div>
      )}

      {/* ── 3. Tab Body ── */}
      <div className="cr-tab-content">
        {activeTab === 'explorer' && (
          <div className="cr-explorer-tab-view">
            {/* CARRIER === ONE */}
            {isOne ? (
              <>
                <OneContractRateSearchForm
                  onSearch={executeOneSearch}
                  isLoading={isOneLoading}
                  initialValues={lastOneQueryParams || {}}
                />

                {/* ONE Error Banner */}
                {oneError && (
                  <div className="cr-error-banner" role="alert" data-testid="one-search-error">
                    <AlertCircle size={18} />
                    <div className="cr-error-text">
                      <strong>ONE Rate Inquiry Notice:</strong>
                      <span>{oneError}</span>
                    </div>
                    <button
                      type="button"
                      className="cr-btn-retry"
                      onClick={() => executeOneSearch(lastOneQueryParams)}
                      disabled={isOneLoading}
                      data-testid="btn-retry-one-search"
                    >
                      <RefreshCw size={13} />
                      <span>Retry</span>
                    </button>
                  </div>
                )}

                {/* ONE Persistence Confirmation */}
                {oneSavedRecords && oneSavedRecords.length > 0 && !oneError && (
                  <div className="cr-success-banner" data-testid="one-saved-notification">
                    <CheckCircle2 size={16} />
                    <span>
                      Retrieved <strong>{flattenedOneRecords.length} rate options</strong>; persisted{' '}
                      <strong>{oneSavedRecords.length} records</strong> to organization repository.
                    </span>
                  </div>
                )}

                {/* ONE Rate Results Cards */}
                {flattenedOneRecords.length > 0 ? (
                  <div className="cr-results-container" data-testid="one-contract-rate-results">
                    {flattenedOneRecords.map((record, rIdx) => (
                      <OneRateCard
                        key={rIdx}
                        record={record}
                        index={rIdx}
                        onOpenDetails={handleOpenOneDetails}
                        onUseInRFQ={handleUseOneRateInRFQ}
                      />
                    ))}
                  </div>
                ) : hasOneSearched && !isOneLoading && !oneError ? (
                  <div className="cr-empty-results" data-testid="one-empty-results">
                    <Receipt size={32} />
                    <h3>No Matching ONE Contract Rates Found</h3>
                    <p>
                      No active contracted ocean freight was returned by ONE pricing simulation for the specified corridor and container sizes.
                    </p>
                  </div>
                ) : !hasOneSearched && !isOneLoading ? (
                  <div className="cr-initial-placeholder" data-testid="one-initial-placeholder">
                    <Receipt size={36} />
                    <h3>Ready to Query ONE Contract Rates</h3>
                    <p>
                      Enter origin/destination ports and container sizes above or click{' '}
                      <strong>"Fill Verified Sample"</strong> to simulate rates, inspect inclusive surcharges, and audit free time concessions.
                    </p>
                  </div>
                ) : null}
              </>
            ) : (
              /* CARRIER === MSC (Existing experience preserved 100%) */
              <>
                <ContractRateSearchForm
                  onSearch={executeMscSearch}
                  isLoading={isMscLoading}
                  initialValues={lastMscQueryParams}
                />

                {/* MSC Error Banner */}
                {mscError && (
                  <div className="cr-error-banner" role="alert" data-testid="cr-search-error">
                    <AlertCircle size={18} />
                    <div className="cr-error-text">
                      <strong>Contract Rate Inquiry Notice:</strong>
                      <span>{mscError}</span>
                    </div>
                    <button
                      type="button"
                      className="cr-btn-retry"
                      onClick={() => executeMscSearch(lastMscQueryParams)}
                      disabled={isMscLoading}
                      data-testid="btn-retry-search"
                    >
                      <RefreshCw size={13} />
                      <span>Retry</span>
                    </button>
                  </div>
                )}

                {/* MSC Persistence Confirmation Notification */}
                {mscSavedRecord && !mscError && (
                  <div className="cr-success-banner" data-testid="cr-saved-notification">
                    <CheckCircle2 size={16} />
                    <span>
                      Agreement <strong>{mscSavedRecord.offer_reference}</strong> (v{mscSavedRecord.version}) persisted to organization repository (Record #{mscSavedRecord.id}).
                    </span>
                  </div>
                )}

                {/* MSC Offer Results View */}
                {primaryMscOffer ? (
                  <div className="cr-results-container" data-testid="contract-rate-results">
                    <ContractOverviewCard offer={primaryMscOffer} />
                    <RouteApplicabilitySection offer={primaryMscOffer} />
                    <EquipmentCargoSection offer={primaryMscOffer} />
                    <FreightAmountSection offer={primaryMscOffer} />
                    <AccessorialChargesExplorer charges={mscAccessorialCharges} />
                  </div>
                ) : hasMscSearched && !isMscLoading && !mscError ? (
                  <div className="cr-empty-results" data-testid="cr-empty-results">
                    <Receipt size={32} />
                    <h3>No Matching Contract Rates Found</h3>
                    <p>
                      No active rate offer was returned by the MSC APIM gateway for the provided parameters. Please verify your Offer Reference and Rate Holder Code.
                    </p>
                  </div>
                ) : !hasMscSearched && !isMscLoading ? (
                  <div className="cr-initial-placeholder" data-testid="cr-initial-placeholder">
                    <Receipt size={36} />
                    <h3>Ready to Query MSC Contract Rates</h3>
                    <p>
                      Enter an approved MSC Offer Reference, Rate Holder Code, and Reason above or click <strong>"Fill Verified Sample"</strong> to explore rate details, route rules, and accessorial fees.
                    </p>
                  </div>
                ) : null}
              </>
            )}
          </div>
        )}

        {activeTab === 'saved' && (
          <div className="cr-saved-tab-view">
            {isOne ? (
              <OneSavedRatesSection
                onSelectForInspection={(rec, detail) => {
                  setSelectedOneRecord(rec);
                  setSelectedOneDetail(detail);
                  setIsOneDrawerOpen(true);
                }}
                onUseInRFQ={handleUseOneRateInRFQ}
              />
            ) : (
              <SavedOffersSection
                onSelectForSearch={(params) => {
                  handleTabChange('explorer');
                  executeMscSearch(params);
                }}
              />
            )}
          </div>
        )}
      </div>

      {/* ONE Detail Drawer (Available across both Explorer and Saved tabs) */}
      {isOne && (
        <OneRateDetailDrawer
          isOpen={isOneDrawerOpen}
          onClose={() => setIsOneDrawerOpen(false)}
          record={selectedOneRecord}
          selectedDetail={selectedOneDetail}
          onUseInRFQ={handleUseOneRateInRFQ}
        />
      )}
    </div>
  );
}
